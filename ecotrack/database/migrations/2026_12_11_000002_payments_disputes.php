<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void {
        Schema::table('lots', function (Blueprint $t) {
            $t->decimal('total', 10, 2)->nullable();
            $t->timestamp('dispute_until')->nullable();
        });
        Schema::create('payments', function (Blueprint $t) {      // recycler -> you (STK push)
            $t->id(); $t->foreignId('lot_id')->constrained();
            $t->string('checkout_id')->unique(); $t->decimal('amount', 10, 2);
            $t->string('status')->default('pending'); $t->string('receipt')->nullable(); $t->timestamps();
        });
        Schema::create('payouts', function (Blueprint $t) {       // you -> collector (lot total minus commission)
            $t->id(); $t->foreignId('lot_id')->constrained(); $t->foreignId('collector_id')->constrained('users');
            $t->decimal('amount', 10, 2); $t->string('status')->default('pending'); $t->string('reference')->nullable(); $t->timestamps();
        });
        Schema::create('disputes', function (Blueprint $t) {
            $t->id(); $t->foreignId('lot_id')->constrained(); $t->text('reason');
            $t->string('status')->default('open'); $t->text('resolution')->nullable(); $t->timestamps();
        });
    }
};
