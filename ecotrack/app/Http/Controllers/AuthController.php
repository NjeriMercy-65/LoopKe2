<?php
namespace App\Http\Controllers;
use App\Mail\EcoMail;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\{Hash, Mail};

class AuthController extends Controller {
    public function register(Request $r) {
        $d = $r->validate([
            'role' => 'required|in:household,collector,recycler',
            'name' => 'required_unless:role,recycler|nullable|string|min:2|max:100',
            'business' => 'required_if:role,recycler|nullable|string|max:120',
            'email' => 'required|email|max:150|unique:users',
            'phone' => ['required', 'regex:/^\+?[0-9\s-]{9,15}$/'],
            'password' => ['required', 'min:8', 'regex:/\d/', 'confirmed'],
            'address' => 'required_if:role,household|nullable|string|max:200',
            'id_number' => 'required_if:role,collector|nullable|string|max:30',
            'terms' => 'accepted',
        ]);
        unset($d['terms']);
        $d['name'] = $d['name'] ?? $d['business'];
        $pending = $d['role'] !== 'household';
        $u = User::create($d + ['status' => $pending ? 'pending' : 'active', 'consent_at' => now()]);
        Mail::to($u)->queue(new EcoMail('Welcome', $pending
            ? "Hi {$u->name}, we received your application. An administrator will review it before you can log in."
            : "Hi {$u->name}, your EcoTrack account is ready."));
        return response()->json(['status' => $u->status], 201);
    }
    public function login(Request $r) {
        $r->validate(['email' => 'required|email', 'password' => 'required']);
        $u = User::where('email', $r->email)->first();
        if (!$u || !Hash::check($r->password, $u->password)) return response()->json(['message' => 'Email or password is incorrect.'], 422);
        if ($u->status !== 'active') return response()->json(['message' => $u->status === 'suspended' ? 'Your account is suspended. Contact the administrator.' : 'Your profile is awaiting administrator approval.'], 403);
        return ['token' => $u->createToken('web')->plainTextToken, 'user' => $u->only('id', 'name', 'email', 'role')];
    }
    public function me(Request $r) { return $r->user()->only('id', 'name', 'email', 'role'); }
    public function logout(Request $r) { $r->user()->currentAccessToken()->delete(); return response()->noContent(); }
}
