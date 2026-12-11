<?php
namespace App\Http\Controllers;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class RewardController extends Controller {
    public function show(Request $r) {
        return ['points' => (int) DB::table('point_ledger')->where('user_id', $r->user()->id)->sum('delta'), 'rewards' => config('ecotrack.rewards')];
    }
    public function redeem(Request $r) {
        $key = $r->validate(['reward' => 'required|in:' . implode(',', array_keys(config('ecotrack.rewards')))])['reward'];
        $rw = config("ecotrack.rewards.$key"); $u = $r->user();
        DB::transaction(function () use ($u, $rw) {
            DB::table('users')->where('id', $u->id)->lockForUpdate()->first();
            abort_if((int) DB::table('point_ledger')->where('user_id', $u->id)->sum('delta') < $rw['points'], 422, 'Not enough points.');
            DB::table('point_ledger')->insert(['user_id' => $u->id, 'delta' => -$rw['points'], 'reason' => 'Redeemed: ' . $rw['label'], 'created_at' => now(), 'updated_at' => now()]);
        });
        return ['redeemed' => $rw['label'], 'note' => 'Payout is manual until M-Pesa/airtime APIs are connected.'];
    }
}
