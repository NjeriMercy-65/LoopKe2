<?php
namespace App\Services;
use Illuminate\Support\Facades\{Cache, Http};

class MpesaService {
    private function base(): string { return config('ecotrack.mpesa.env') === 'live' ? 'https://api.safaricom.co.ke' : 'https://sandbox.safaricom.co.ke'; }
    private function token(): string {
        return Cache::remember('mpesa_token', 3000, fn() => Http::withBasicAuth(config('ecotrack.mpesa.key'), config('ecotrack.mpesa.secret'))
            ->get($this->base() . '/oauth/v1/generate?grant_type=client_credentials')->throw()->json('access_token'));
    }
    // Customer-to-business STK push: the recycler pays YOU, then you pay the collector.
    public function stk(string $phone, float $amount, string $ref): array {
        $ts = now()->format('YmdHis'); $sc = config('ecotrack.mpesa.shortcode');
        return Http::withToken($this->token())->post($this->base() . '/mpesa/stkpush/v1/processrequest', [
            'BusinessShortCode' => $sc, 'Password' => base64_encode($sc . config('ecotrack.mpesa.passkey') . $ts), 'Timestamp' => $ts,
            'TransactionType' => 'CustomerPayBillOnline', 'Amount' => (int) ceil($amount), 'PartyA' => $phone, 'PartyB' => $sc, 'PhoneNumber' => $phone,
            'CallBackURL' => url('/api/mpesa/callback') . '?k=' . config('ecotrack.mpesa.callback_key'),
            'AccountReference' => $ref, 'TransactionDesc' => 'EcoTrack lot',
        ])->throw()->json();
    }
}
