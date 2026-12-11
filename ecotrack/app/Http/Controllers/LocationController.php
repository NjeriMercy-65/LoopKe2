<?php
namespace App\Http\Controllers;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\{Cache, DB};

class LocationController extends Controller {
    // Collector's phone posts every ~10 s. Kept for 2 minutes only, never written to the database.
    public function update(Request $r) {
        $d = $r->validate(['lat' => 'required|numeric|between:-90,90', 'lng' => 'required|numeric|between:-180,180']);
        Cache::put('loc.' . $r->user()->id, ['lat' => (float) $d['lat'], 'lng' => (float) $d['lng'], 'at' => now()->toIso8601String()], 120);
        return response()->noContent();
    }
    // A household may see only the collector serving them today. Admin sees all.
    public function show(Request $r, int $id) {
        $u = $r->user();
        abort_unless($u->role === 'admin' || DB::table('bookings')->where('user_id', $u->id)->where('collector_id', $id)->where('date', now()->toDateString())->exists(), 403);
        $p = Cache::get("loc.$id"); abort_if(!$p, 404, 'Collector is not sharing location yet.');
        return $p;
    }
}
