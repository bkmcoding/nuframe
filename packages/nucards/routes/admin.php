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

/*
| Refreshes are the page's only third-party work, so they are capped at 12
| requests a minute. Both routes use the same limit because a row refresh and
| a view pass cost the same allowance. The view pass is additionally bounded
| by a server-side time budget; see ArtworkController::REFRESH_BUDGET_SECONDS.
*/
Route::post('/servers/{server:uuid}/refresh', [ArtworkController::class, 'refresh'])
    ->middleware('throttle:12,1');
Route::post('/refresh', [ArtworkController::class, 'refreshMany'])
    ->middleware('throttle:12,1');
