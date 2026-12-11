<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void {
        Schema::table('users', function (Blueprint $t) {
            $t->string('role')->default('household')->index();
            $t->string('status')->default('active');
            $t->string('phone')->nullable();
            $t->string('address')->nullable();
            $t->string('business')->nullable();
            $t->text('id_number')->nullable();        // encrypted by the model cast
            $t->timestamp('consent_at')->nullable();  // Data Protection Act consent
        });
        Schema::create('bookings', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->foreignId('collector_id')->nullable()->constrained('users');
            $t->date('date')->index();
            $t->string('slot');
            $t->string('estate')->nullable();
            $t->string('status')->default('booked');
            $t->timestamps();
        });
        Schema::create('bags', function (Blueprint $t) {
            $t->id();
            $t->foreignId('booking_id')->constrained()->cascadeOnDelete();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->string('category');
            $t->string('token', 32)->unique();       // the only thing inside the QR
            $t->string('status')->default('booked'); // booked | collected | flagged
            $t->timestamp('collected_at')->nullable();
            $t->timestamps();
        });
        Schema::create('wants', function (Blueprint $t) {
            $t->id();
            $t->foreignId('recycler_id')->constrained('users')->cascadeOnDelete();
            $t->string('material');
            $t->unsignedInteger('kg');
            $t->decimal('price', 10, 2);
            $t->decimal('lat', 9, 6);
            $t->decimal('lng', 9, 6);
            $t->boolean('active')->default(true);
            $t->timestamps();
        });
        Schema::create('lots', function (Blueprint $t) {
            $t->id();
            $t->foreignId('collector_id')->constrained('users');
            $t->foreignId('recycler_id')->nullable()->constrained('users');
            $t->string('material');
            $t->unsignedInteger('est_kg');
            $t->string('status')->default('listed'); // listed | reserved | delivered
            $t->decimal('final_kg', 10, 2)->nullable();
            $t->decimal('price', 10, 2)->nullable();
            $t->decimal('commission', 10, 2)->default(0);
            $t->timestamp('delivered_at')->nullable();
            $t->timestamps();
        });
        Schema::create('point_ledger', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->integer('delta');
            $t->string('reason');
            $t->foreignId('bag_id')->nullable()->unique()->constrained(); // a bag pays once, ever
            $t->timestamps();
        });
    }
};
