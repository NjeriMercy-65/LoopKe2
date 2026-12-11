<?php
namespace Database\Seeders;
use App\Models\User;
use Illuminate\Database\Seeder;

class AdminSeeder extends Seeder {
    public function run(): void {
        $email = env('ADMIN_EMAIL'); $pw = env('ADMIN_PASSWORD');
        if (!$email || !$pw || strlen($pw) < 8) { $this->command->error('Set ADMIN_EMAIL and ADMIN_PASSWORD (8+ chars) in .env, or run: php artisan ecotrack:admin email password'); return; }
        User::updateOrCreate(['email' => $email], ['name' => 'Administrator', 'password' => $pw, 'role' => 'admin', 'status' => 'active', 'consent_at' => now()]);
        $this->command->info("Administrator ready: $email");
    }
}
