<?php
namespace App\Models;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable {
    use HasApiTokens, Notifiable;
    protected $fillable = ['name','email','password','role','status','phone','address','business','id_number','consent_at'];
    protected $hidden = ['password','remember_token','id_number'];
    protected function casts(): array {
        return ['password' => 'hashed', 'id_number' => 'encrypted', 'consent_at' => 'datetime'];
    }
}
