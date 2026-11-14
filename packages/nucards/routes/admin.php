<?php

declare(strict_types=1);

use Illuminate\Support\Facades\Route;
use NuCards\Http\Controllers\ArtworkController;

/*
| Mounted at /api/admin/extensions/nucards by NuCardsProvider::boot().
| Root administrators only; the Panel's admin middleware stack applies.
| The path segment "settings" is reserved by the Panel, hence /preferences.
*/
Route::get('/servers', [ArtworkController::class, 'index']);
Route::put('/servers/{server:uuid}', [ArtworkController::class, 'update']);
Route::put('/preferences', [ArtworkController::class, 'updatePreferences']);
