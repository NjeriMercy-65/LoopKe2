<?php
namespace App\Http\Controllers;
use App\Mail\EcoMail;
use App\Services\MpesaService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\{DB, Mail};

class LotController extends Controller {
    // Phone numbers are shown only to the two parties of a reserved lot (and admin).
    public function contact(Request $r, int $id) {
        $l = DB::table('lots')->find($id); abort_if(!$l || !$l->recycler_id, 404);
        $me = $r->user(); abort_unless($me->role === 'admin' || in_array($me->id, [$l->collector_id, $l->recycler_id]), 403);
        $p = fn($i) => DB::table('users')->where('id', $i)->first(['name', 'business', 'phone']);
        return ['collector' => $p($l->collector_id), 'recycler' => $p($l->recycler_id)];
    }
    public function pay(Request $r, int $id) {
        $d = $r->validate(['phone' => ['required', 'regex:/^(\+?254|0)[17][0-9]{8}$/']]);
        $l = DB::table('lots')->where('id', $id)->when($r->user()->role !== 'admin', fn($q) => $q->where('recycler_id', $r->user()->id))->first();
        abort_if(!$l || $l->status !== 'delivered', 409, 'Lot is not ready for payment.');
        abort_if(DB::table('disputes')->where('lot_id', $id)->where('status', 'open')->exists(), 409, 'Lot has an open dispute.');
        $res = app(MpesaService::class)->stk('254' . substr(preg_replace('/\D/', '', $d['phone']), -9), (float) $l->total, 'LOT' . $id);
        DB::table('payments')->insert(['lot_id' => $id, 'checkout_id' => $res['CheckoutRequestID'], 'amount' => $l->total, 'created_at' => now(), 'updated_at' => now()]);
        return ['message' => 'Check your phone and enter your M-Pesa PIN.'];
    }
    // Safaricom calls this. Protected by a secret in the URL and by matching the checkout id.
    public function callback(Request $r) {
        abort_unless(hash_equals((string) config('ecotrack.mpesa.callback_key'), (string) $r->query('k')), 403);
        $cb = $r->input('Body.stkCallback', []); $ok = ['ResultCode' => 0, 'ResultDesc' => 'Accepted'];
        $pay = DB::table('payments')->where('checkout_id', $cb['CheckoutRequestID'] ?? '')->where('status', 'pending')->first();
        if (!$pay) return $ok;
        $items = collect($cb['CallbackMetadata']['Item'] ?? []);
        $paid = (float) ($items->firstWhere('Name', 'Amount')['Value'] ?? 0);
        if ((int) ($cb['ResultCode'] ?? 1) !== 0 || $paid < floor($pay->amount)) {
            DB::table('payments')->where('id', $pay->id)->update(['status' => 'failed', 'updated_at' => now()]); return $ok;
        }
        DB::transaction(function () use ($pay, $items) {
            DB::table('payments')->where('id', $pay->id)->update(['status' => 'paid', 'receipt' => $items->firstWhere('Name', 'MpesaReceiptNumber')['Value'] ?? null, 'updated_at' => now()]);
            $l = DB::table('lots')->find($pay->lot_id);
            DB::table('lots')->where('id', $l->id)->update(['status' => 'paid', 'updated_at' => now()]);
            DB::table('payouts')->insert(['lot_id' => $l->id, 'collector_id' => $l->collector_id, 'amount' => round($l->total - $l->commission, 2), 'created_at' => now(), 'updated_at' => now()]);
        });
        return $ok;
    }
    public function dispute(Request $r, int $id) {
        $d = $r->validate(['reason' => 'required|string|min:10|max:500']);
        $l = DB::table('lots')->where('id', $id)->when($r->user()->role !== 'admin', fn($q) => $q->where('collector_id', $r->user()->id))->whereIn('status', ['delivered', 'paid'])->where('dispute_until', '>', now())->first();
        abort_if(!$l, 409, 'This lot cannot be disputed (not delivered, or the 48-hour window has passed).');
        abort_if(DB::table('disputes')->where('lot_id', $id)->where('status', 'open')->exists(), 409, 'A dispute is already open.');
        DB::table('disputes')->insert(['lot_id' => $id, 'reason' => $d['reason'], 'created_at' => now(), 'updated_at' => now()]);
        if (config('ecotrack.admin_email')) Mail::to(config('ecotrack.admin_email'))->queue(new EcoMail('Dispute on lot #' . $id, $d['reason']));
        return response()->json(['status' => 'open'], 201);
    }
    public function disputes() {
        return DB::table('disputes')->join('lots', 'lots.id', '=', 'disputes.lot_id')->where('disputes.status', 'open')
            ->get(['disputes.id', 'disputes.reason', 'lots.id as lot_id', 'lots.material', 'lots.final_kg', 'lots.price']);
    }
    public function resolve(Request $r, int $id) {
        $d = $r->validate(['final_kg' => 'required|numeric|min:0.1', 'price' => 'required|numeric|min:0', 'note' => 'nullable|string|max:300']);
        $x = DB::table('disputes')->where('id', $id)->where('status', 'open')->first(); abort_if(!$x, 404);
        $total = round($d['final_kg'] * $d['price'], 2); $comm = round($total * config('ecotrack.commission'), 2);
        DB::transaction(function () use ($x, $d, $total, $comm) {
            DB::table('lots')->where('id', $x->lot_id)->update(['final_kg' => $d['final_kg'], 'price' => $d['price'], 'total' => $total, 'commission' => $comm, 'updated_at' => now()]);
            DB::table('payouts')->where('lot_id', $x->lot_id)->where('status', 'pending')->update(['amount' => round($total - $comm, 2), 'updated_at' => now()]);
            DB::table('disputes')->where('id', $x->id)->update(['status' => 'resolved', 'resolution' => $d['note'] ?? 'Adjusted by admin', 'updated_at' => now()]);
        });
        $paid = DB::table('payments')->where('lot_id', $x->lot_id)->where('status', 'paid')->value('amount');
        return ['total' => $total, 'note' => $paid !== null && (float) $paid !== $total ? 'Recycler already paid KES ' . $paid . '; settle the difference manually.' : null];
    }
    public function payouts() {
        return DB::table('payouts')->join('users', 'users.id', '=', 'payouts.collector_id')->where('payouts.status', 'pending')
            ->get(['payouts.id', 'payouts.lot_id', 'payouts.amount', 'users.name', 'users.phone']);
    }
    // After you send the collector's money (M-Pesa B2C needs Safaricom approval; send manually until then).
    public function markPaid(Request $r, int $id) {
        $d = $r->validate(['reference' => 'required|string|max:60']);
        $p = DB::table('payouts')->where('id', $id)->where('status', 'pending')->first(); abort_if(!$p, 404);
        abort_if(DB::table('disputes')->where('lot_id', $p->lot_id)->where('status', 'open')->exists(), 409, 'Resolve the open dispute first.');
        DB::table('payouts')->where('id', $id)->update(['status' => 'paid', 'reference' => $d['reference'], 'updated_at' => now()]);
        $c = DB::table('users')->find($p->collector_id);
        Mail::to($c->email)->queue(new EcoMail('Payout sent', "KES {$p->amount} for lot #{$p->lot_id} was sent. Ref: {$d['reference']}"));
        return ['status' => 'paid'];
    }
}
