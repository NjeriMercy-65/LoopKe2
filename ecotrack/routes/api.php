<?php
use App\Http\Controllers\{AdminController, AuthController, LocationController, LotController, MarketController, PickupController, RewardController};
use App\Http\Middleware\Role;
use Illuminate\Support\Facades\Route;

Route::get('health', fn() => ['ok' => true, 'admin_exists' => \Illuminate\Support\Facades\DB::table('users')->where('role', 'admin')->exists()]);
Route::post('register', [AuthController::class, 'register'])->middleware('throttle:10,1');
Route::post('mpesa/callback', [LotController::class, 'callback']); // verified by secret key
Route::post('login', [AuthController::class, 'login'])->middleware('throttle:6,1');

Route::middleware('auth:sanctum')->group(function () {
    Route::get('me', [AuthController::class, 'me']);
    Route::post('logout', [AuthController::class, 'logout']);

    Route::middleware(Role::class . ':household')->group(function () {
        Route::get('bookings', [PickupController::class, 'mine']);
        Route::post('bookings', [PickupController::class, 'book']);
        Route::get('points', [RewardController::class, 'show']);
        Route::post('points/redeem', [RewardController::class, 'redeem']);
    });
    Route::middleware(Role::class . ':collector')->group(function () {
        Route::post('scan/{token}', [PickupController::class, 'scan']);
        Route::post('location', [LocationController::class, 'update'])->middleware('throttle:30,1');
        Route::post('lots', [MarketController::class, 'addLot']);
    });
    Route::middleware(Role::class . ':collector,recycler')->group(function () {
        Route::get('wants', [MarketController::class, 'wants']);
        Route::get('lots', [MarketController::class, 'lots']);
    });
    Route::middleware(Role::class . ':recycler')->group(function () {
        Route::post('wants', [MarketController::class, 'addWant']);
        Route::post('lots/{id}/reserve', [MarketController::class, 'reserve']);
        Route::post('lots/{id}/deliver', [MarketController::class, 'deliver']);
    });
    Route::get('collectors/{id}/location', [LocationController::class, 'show']);
    Route::get('lots/{id}/contact', [LotController::class, 'contact']);
    Route::post('lots/{id}/dispute', [LotController::class, 'dispute'])->middleware(Role::class . ':collector');
    Route::post('lots/{id}/pay', [LotController::class, 'pay'])->middleware(Role::class . ':recycler');
    Route::middleware(Role::class . ':admin')->prefix('admin')->group(function () {
        Route::get('overview', [AdminController::class, 'overview']);
        Route::post('users/{user}/password', [AdminController::class, 'resetPassword']);
        Route::post('users/{user}/status', [AdminController::class, 'setStatus']);
        Route::get('disputes', [LotController::class, 'disputes']);
        Route::post('disputes/{id}/resolve', [LotController::class, 'resolve']);
        Route::get('payouts', [LotController::class, 'payouts']);
        Route::post('payouts/{id}/paid', [LotController::class, 'markPaid']);
        Route::get('pending', [AdminController::class, 'pending']);
        Route::post('approve/{user}', [AdminController::class, 'approve']);
        Route::get('revenue', [AdminController::class, 'revenue']);
    });
});
