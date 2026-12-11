<?php
namespace App\Http\Controllers;
use App\Mail\EcoMail;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\{DB, Mail};

class AdminController extends Controller {
    public function pending() { return User::where('status', 'pending')->get(['id', 'name', 'email', 'role', 'phone', 'business']); }
    public function approve(User $user) {
        $user->update(['status' => 'active']);
        Mail::to($user)->queue(new EcoMail('Approved', "Hi {$user->name}, your profile is approved. You can now log in."));
        return ['status' => 'active'];
    }
    // Your income: commission by month, and the points you still owe households (in KES).
    public function revenue() {
        $by = DB::table('lots')->where('status', 'delivered')->get(['commission', 'delivered_at'])
            ->groupBy(fn($l) => substr($l->delivered_at, 0, 7))->map(fn($g) => round($g->sum('commission'), 2))->sortKeys();
        $owed = (int) DB::table('point_ledger')->sum('delta');
        return ['commission_by_month_kes' => $by, 'points_outstanding' => $owed, 'points_liability_kes' => round($owed * config('ecotrack.point_value_kes'), 2)];
    }

    // Everything in one place for the admin dashboard.
    public function overview() {
        $n = fn($role) => DB::table('users')->where('role', $role)->count();
        return [
            'stats' => [
                'households' => $n('household'), 'collectors' => $n('collector'), 'recyclers' => $n('recycler'),
                'awaiting_approval' => DB::table('users')->where('status', 'pending')->count(),
                'pickups_today' => DB::table('bookings')->where('date', now()->toDateString())->count(),
                'bags_collected' => DB::table('bags')->where('status', 'collected')->count(),
                'bags_flagged' => DB::table('bags')->where('status', 'flagged')->count(),
                'open_lots' => DB::table('lots')->whereIn('status', ['listed', 'reserved'])->count(),
                'open_disputes' => DB::table('disputes')->where('status', 'open')->count(),
                'received_kes' => round(DB::table('payments')->where('status', 'paid')->sum('amount'), 2),
                'your_commission_kes' => round(DB::table('lots')->whereIn('status', ['delivered', 'paid'])->sum('commission'), 2),
            ],
            'users' => DB::table('users')->orderByDesc('id')->limit(300)->get(['id', 'name', 'email', 'phone', 'role', 'status']),
            'bookings' => DB::table('bookings')->join('users as h', 'h.id', '=', 'bookings.user_id')->leftJoin('users as c', 'c.id', '=', 'bookings.collector_id')
                ->orderByDesc('bookings.date')->limit(300)->get(['bookings.id', 'bookings.date', 'bookings.slot', 'bookings.estate', 'bookings.status', 'h.name as household', 'c.name as collector']),
            'lots' => DB::table('lots')->orderByDesc('id')->limit(300)->get(['id', 'material', 'est_kg', 'status', 'total', 'commission']),
            'payments' => DB::table('payments')->orderByDesc('id')->limit(200)->get(['lot_id', 'amount', 'status', 'receipt']),
        ];
    }
    public function setStatus(Request $r, User $user) {
        $d = $r->validate(['status' => 'required|in:active,suspended']);
        abort_if($user->role === 'admin', 403, 'An administrator cannot be changed here.');
        $user->update(['status' => $d['status']]);
        if ($d['status'] === 'suspended') $user->tokens()->delete();
        return ['status' => $user->status];
    }
    public function resetPassword(Request $r, User $user) {
        $d = $r->validate(['password' => ['required', 'min:8', 'regex:/\d/']]);
        abort_if($user->role === 'admin', 403, 'Use php artisan ecotrack:admin to change an administrator password.');
        $user->update(['password' => $d['password']]);
        $user->tokens()->delete();
        return ['status' => 'password reset'];
    }
}
