<?php

declare(strict_types=1);

use Illuminate\Support\Facades\Route;
use NuCards\Http\Controllers\VisualsController;

/*
| Mounted at /api/client/extensions/nucards by NuCardsProvider::boot().
| The Panel applies session/API-key auth, 2FA and the client throttle. The
| controller filters the requested UUIDs through User::accessibleServers().
*/
Route::get('/visuals', VisualsController::class);
