<?php
namespace App\Console\Commands;
use App\Models\User;
use Illuminate\Console\Command;

// php artisan ecotrack:admin you@example.com 'Str0ngPassw0rd'   (creates the admin, or resets its password)
class MakeAdmin extends Command {
    protected $signature = 'ecotrack:admin {email} {password}';
    protected $description = 'Create the administrator account, or reset its password';
    public function handle(): int {
        $email = $this->argument('email'); $pw = $this->argument('password');
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) { $this->error('Enter a valid email address.'); return 1; }
        if (strlen($pw) < 8) { $this->error('Use a password of at least 8 characters.'); return 1; }
        User::updateOrCreate(['email' => $email], ['name' => 'Administrator', 'password' => $pw, 'role' => 'admin', 'status' => 'active', 'consent_at' => now()]);
        $this->info("Administrator ready. Log in with $email");
        return 0;
    }
}
