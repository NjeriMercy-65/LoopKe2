<?php
namespace App\Http\Controllers;
use App\Mail\EcoMail;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\{DB, Mail};
use Illuminate\Support\Str;

class PickupController extends Controller {
    public function book(Request $r) {
        $d = $r->validate([
            'date' => 'required|date|after_or_equal:today',
            'slot' => 'required|in:' . implode(',', config('ecotrack.slots')),
            'estate' => 'nullable|string|max:120',
            'categories' => 'required|array|min:1',
            'categories.*' => 'distinct|in:' . implode(',', config('ecotrack.categories')),
        ]);
        $u = $r->user();
        $out = DB::transaction(function () use ($d, $u) {
            $taken = DB::table('bookings')->where('date', $d['date'])->where('slot', $d['slot'])->lockForUpdate()->pluck('id')->count();
            abort_if($taken >= config('ecotrack.slot_capacity'), 422, 'That slot is full. Choose another.');
            $cid = DB::table('users')->where('role', 'collector')->where('status', 'active')
                ->orderByRaw('(select count(*) from bookings b where b.collector_id = users.id and b.date = ?)', [$d['date']])->value('id');
            $bid = DB::table('bookings')->insertGetId([
                'user_id' => $u->id, 'collector_id' => $cid, 'date' => $d['date'], 'slot' => $d['slot'],
                'estate' => $d['estate'] ?? null, 'created_at' => now(), 'updated_at' => now(),
            ]);
            $bags = [];
            foreach ($d['categories'] as $c) {
                $t = Str::random(32);
                DB::table('bags')->insert(['booking_id' => $bid, 'user_id' => $u->id, 'category' => $c, 'token' => $t, 'created_at' => now(), 'updated_at' => now()]);
                $bags[] = ['category' => $c, 'qr_url' => url('/b/' . $t)];
            }
            return ['booking_id' => $bid, 'bags' => $bags];
        });
        Mail::to($u)->queue(new EcoMail('Pickup booked', "Hi {$u->name}, your pickup on {$d['date']} ({$d['slot']}) is booked."));
        return response()->json($out, 201);
    }
    public function mine(Request $r) {
        $rows = DB::table('bookings')->when($r->user()->role !== 'admin', fn($q) => $q->where('user_id', $r->user()->id))->orderByDesc('date')->get();
        $bags = DB::table('bags')->whereIn('booking_id', $rows->pluck('id'))->get(['booking_id', 'category', 'token', 'status'])->groupBy('booking_id');
        return $rows->map(fn($b) => (array) $b + ['bags' => ($bags[$b->id] ?? collect())->map(fn($g) => ['category' => $g->category, 'status' => $g->status, 'qr_url' => url('/b/' . $g->token)])]);
    }
    public function scan(Request $r, string $token) {
        $b = DB::table('bags')->join('bookings', 'bags.booking_id', '=', 'bookings.id')->join('users', 'users.id', '=', 'bags.user_id')
            ->where('bags.token', $token)
            ->select('bags.id', 'bags.category', 'bags.user_id', 'bookings.collector_id', 'bookings.date', 'users.name', 'users.email')->first();
        abort_if(!$b, 404, 'Bag not found.');
        $me = $r->user();
        abort_if($me->role !== 'admin' && (int) $b->collector_id !== $me->id, 403, 'This bag is not assigned to you.');
        abort_if($b->date !== now()->toDateString(), 422, 'This bag is booked for ' . $b->date . '.');
        $bad = $r->boolean('contaminated');
        $done = DB::transaction(function () use ($b, $bad) {
            $n = DB::table('bags')->where('id', $b->id)->where('status', 'booked')
                ->update(['status' => $bad ? 'flagged' : 'collected', 'collected_at' => now(), 'updated_at' => now()]);
            if (!$n) return false;
            if (!$bad) DB::table('point_ledger')->insert(['user_id' => $b->user_id, 'delta' => config('ecotrack.points.' . $b->category), 'reason' => 'Verified pickup', 'bag_id' => $b->id, 'created_at' => now(), 'updated_at' => now()]);
            return true;
        });
        abort_if(!$done, 409, 'This bag was already scanned.');
        if (!$bad) Mail::to($b->email)->queue(new EcoMail('Points earned', 'Your ' . $b->category . ' bag was collected. +' . config('ecotrack.points.' . $b->category) . ' points.'));
        return ['category' => $b->category, 'household' => Str::before($b->name, ' '), 'flagged' => $bad];
    }
}
