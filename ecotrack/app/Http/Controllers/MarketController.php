<?php
namespace App\Http\Controllers;
use Illuminate\Http\Request;
use App\Mail\EcoMail;
use Illuminate\Support\Facades\{DB, Mail};

class MarketController extends Controller {
    // Collectors: what recyclers want, nearest first. ?lat=&lng=
    public function wants(Request $r) {
        $lat = (float) $r->query('lat', -0.4833); $lng = (float) $r->query('lng', 37.1275);
        return DB::table('wants')->join('users', 'users.id', '=', 'wants.recycler_id')->where('wants.active', true)
            ->get(['wants.id', 'wants.material', 'wants.kg', 'wants.price', 'wants.lat', 'wants.lng', 'users.business as recycler'])
            ->map(function ($w) use ($lat, $lng) {
                $a = deg2rad($w->lat - $lat) / 2; $b = deg2rad($w->lng - $lng) / 2;
                $h = sin($a) ** 2 + cos(deg2rad($lat)) * cos(deg2rad($w->lat)) * sin($b) ** 2;
                $w->km = round(12742 * asin(sqrt($h)), 1);
                return $w;
            })->sortBy('km')->values();
    }
    public function addWant(Request $r) {
        $d = $r->validate(['material' => 'required|string|max:80', 'kg' => 'required|integer|min:1', 'price' => 'required|numeric|min:0', 'lat' => 'required|numeric|between:-90,90', 'lng' => 'required|numeric|between:-180,180']);
        $id = DB::table('wants')->insertGetId($d + ['recycler_id' => $r->user()->id, 'created_at' => now(), 'updated_at' => now()]);
        foreach (DB::table('users')->where('role', 'collector')->where('status', 'active')->pluck('email') as $e)
            Mail::to($e)->queue(new EcoMail('Recycler wants ' . $d['material'], ($r->user()->business ?? 'A recycler') . " wants {$d['kg']} kg of {$d['material']} at KES {$d['price']}/kg. Open EcoTrack to see the location."));
        return response()->json(['id' => $id], 201);
    }
    public function lots(Request $r) {
        $u = $r->user();
        return DB::table('lots')->when($u->role === 'collector', fn($q) => $q->where('collector_id', $u->id))
            ->when($u->role === 'recycler', fn($q) => $q->where(fn($w) => $w->where('status', 'listed')->orWhere('recycler_id', $u->id)))
            ->orderByDesc('id')->get();
    }
    public function addLot(Request $r) {
        $d = $r->validate(['material' => 'required|string|max:80', 'est_kg' => 'required|integer|min:1']);
        $id = DB::table('lots')->insertGetId($d + ['collector_id' => $r->user()->id, 'created_at' => now(), 'updated_at' => now()]);
        // Matching: alert only recyclers whose active wanted list mentions this material
        $emails = DB::table('wants')->join('users', 'users.id', '=', 'wants.recycler_id')->where('wants.active', true)
            ->whereRaw('lower(wants.material) like ?', ['%' . strtolower($d['material']) . '%'])->distinct()->pluck('users.email');
        foreach ($emails as $e) Mail::to($e)->queue(new EcoMail('New lot: ' . $d['material'], "A collector listed about {$d['est_kg']} kg of {$d['material']}. Open EcoTrack to reserve it."));
        return response()->json(['id' => $id], 201);
    }
    public function reserve(Request $r, int $id) {
        $n = DB::table('lots')->where('id', $id)->where('status', 'listed')->update(['status' => 'reserved', 'recycler_id' => $r->user()->id, 'updated_at' => now()]);
        abort_if(!$n, 409, 'Lot is no longer available.');
        $l = DB::table('lots')->find($id); $rc = $r->user(); $c = DB::table('users')->find($l->collector_id);
        Mail::to($c->email)->queue(new EcoMail('Your lot was reserved', ($rc->business ?? $rc->name) . " reserved your {$l->material} lot. Call {$rc->phone} to arrange delivery."));
        return ['status' => 'reserved', 'recycler' => ['name' => $rc->business ?? $rc->name, 'phone' => $rc->phone]];
    }
    // The recycler weighs and grades on delivery; your commission is calculated here.
    public function deliver(Request $r, int $id) {
        $d = $r->validate(['final_kg' => 'required|numeric|min:0.1', 'price' => 'required|numeric|min:0']);
        $commission = round($d['final_kg'] * $d['price'] * config('ecotrack.commission'), 2);
        $n = DB::table('lots')->where('id', $id)->where('status', 'reserved')->when($r->user()->role !== 'admin', fn($q) => $q->where('recycler_id', $r->user()->id))
            ->update($d + ['status' => 'delivered', 'commission' => $commission, 'total' => round($d['final_kg'] * $d['price'], 2), 'dispute_until' => now()->addHours(48), 'delivered_at' => now(), 'updated_at' => now()]);
        abort_if(!$n, 409, 'Lot not found or not reserved by you.');
        return ['commission' => $commission];
    }
}
