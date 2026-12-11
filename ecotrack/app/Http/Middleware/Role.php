<?php
namespace App\Http\Middleware;
use Closure;

// Use: ->middleware(Role::class.':collector,recycler')  — admin always passes.
class Role {
    public function handle($request, Closure $next, ...$roles) {
        $u = $request->user();
        abort_unless($u && ($u->role === 'admin' || in_array($u->role, $roles)), 403, 'Not allowed for your role.');
        return $next($request);
    }
}
