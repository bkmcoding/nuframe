<?php

declare(strict_types=1);

namespace NuCards;

use NuCards\Console\WarmVisualsCommand;
use NuCards\Visuals\CurseForgeManifestReader;
use NuCards\Visuals\PluginManifestReader;
use Pterodactyl\Events\Server\OperationCompleted;
use Pterodactyl\Extensions\ExtensionProvider;
use Pterodactyl\Services\Extensions\ExtensionSettingDefinition;
use Pterodactyl\Services\Extensions\ExtensionSettingsDefinition;

/**
 * NuCards backend.
 *
 * Owns typed settings, the admin artwork page, manifest warming and the
 * cache-first batch visuals endpoint shared by NuCards and NuNav.
 */
class NuCardsProvider extends ExtensionProvider
{
    public function boot(): void
    {
        $this->registerApiRoutes();
        $this->registerSettings(new ExtensionSettingsDefinition($this->settings(), $this->definitions()));
        $this->registerCommands([WarmVisualsCommand::class]);
        $this->listenToServerOperations(static function (OperationCompleted $event): void {
            if (! $event->successful) {
                return;
            }

            if (in_array($event->operation, ['install', 'reinstall', 'delete'], true)) {
                PluginManifestReader::forget($event->serverUuid);
                CurseForgeManifestReader::forget($event->serverUuid);
            }
        });
    }

    /**
     * @return list<ExtensionSettingDefinition>
     */
    private function definitions(): array
    {
        return [
            ExtensionSettingDefinition::make('tone', 'tone', 'rosy', ['nullable', 'in:rosy,ebony,taupe,indigo,lavender'])
                ->label('Tone')
                ->help('Mellow pastel palette for card surfaces. Status colours are never affected.')
                ->field('select', [
                    ['value' => 'rosy', 'label' => 'Rosy'],
                    ['value' => 'ebony', 'label' => 'Ebony'],
                    ['value' => 'taupe', 'label' => 'Taupe'],
                    ['value' => 'indigo', 'label' => 'Indigo'],
                    ['value' => 'lavender', 'label' => 'Lavender'],
                ])
                ->frontend()
                ->frontendType('string'),

            ExtensionSettingDefinition::make('artSource', 'artSource', ['preset'], ['nullable', 'array'])
                ->label('Artwork sources')
                ->help('Preset motifs are local and always available. Steam, Modrinth and CurseForge make third-party requests from the viewer\'s browser.')
                ->field('multiselect', [
                    ['value' => 'preset', 'label' => 'Procedural motifs'],
                    ['value' => 'steam', 'label' => 'Steam key art'],
                    ['value' => 'modrinth', 'label' => 'Modrinth modpack art'],
                    ['value' => 'curseforge', 'label' => 'CurseForge modpack art (manifest-first)'],
                ])
                ->frontend()
                ->frontendType('array'),

            ExtensionSettingDefinition::make('detectByName', 'detectByName', false, ['nullable', 'boolean'])
                ->label('Detect packs from server names')
                ->help('Off by default. After explicit and egg detection fail, searches the enabled modpack catalogues for the server name and accepts only one strong match. Short single-word names are rejected.')
                ->field('toggle')
                ->frontend()
                ->frontendType('boolean'),

            $this->jsonMap('art', 'Custom backgrounds', 'Server UUID => https image URL. The NuCards admin page edits this map.'),
            $this->jsonMap('artByEgg', 'Backgrounds by game', 'Game key => https image URL, used when a server has no URL of its own.'),
            $this->jsonMap('providerArt', 'Provider default backgrounds', 'Provider key (modrinth, curseforge) => https image URL. Used after a resolved pack\'s own screenshot and before the generated cover, so packs that publish no screenshots still get real art. Per-server and per-game backgrounds still win.'),
            $this->jsonMap('game', 'Game overrides', 'Server UUID or egg name => catalogue game key (e.g. minecraft) or Steam app id (730, or steam:730). A UUID entry wins over an egg-name rule. The NuCards admin page edits this map.'),
            $this->jsonMap('modpack', 'Modrinth modpacks', 'Server UUID => Modrinth slug or 8-character project id. The NuCards admin page edits this map.'),
            $this->jsonMap('curseforge', 'CurseForge modpacks', 'Server UUID => CurseForge slug or numeric project id. The NuCards admin page edits this map. Explicit values win over manifest detection.'),
            $this->jsonMap('playersHosts', 'Player count hosts', 'Server UUID => host:port for the external player count lookup.'),

            ExtensionSettingDefinition::make('playersProvider', 'playersProvider', 'none', ['nullable', 'in:none,mcsrvstat'])
                ->label('Player count provider')
                ->help('Off by default. mcsrvstat asks a third party for the online player count.')
                ->field('select', [
                    ['value' => 'none', 'label' => 'None'],
                    ['value' => 'mcsrvstat', 'label' => 'mcsrvstat.us'],
                ])
                ->frontend()
                ->frontendType('string'),

            ExtensionSettingDefinition::make('playersMaxAge', 'playersMaxAge', 300, ['nullable', 'integer', 'min:300', 'max:86400'])
                ->label('Player count cache (seconds)')
                ->help('mcsrvstat caches a lookup for about five minutes, so 300 is the useful minimum: a shorter interval returns the same reading and only adds requests. A lower value saved by an older version is used as 300 and left untouched.')
                ->field('number')
                ->frontend()
                ->frontendType('number'),

            ExtensionSettingDefinition::make('readPlayersTag', 'readPlayersTag', false, ['nullable', 'boolean'])
                ->label('Read [players: …] tag')
                ->help('Trust a manually maintained player count written in the server description.')
                ->field('toggle')
                ->frontend()
                ->frontendType('boolean'),

            ExtensionSettingDefinition::make('showAddress', 'showAddress', false, ['nullable', 'boolean'])
                ->label('Show connection address')
                ->help('Print the server allocation under the telemetry well.')
                ->field('toggle')
                ->frontend()
                ->frontendType('boolean'),
        ];
    }

    /**
     * A map stored as JSON text, which is exactly what a textarea edits.
     *
     * Storing an array and declaring frontendType('object') looks natural but
     * fails on a real panel: ExtensionSettingValueGuard::assertFrontendType()
     * only accepts a non-empty PHP array for "object", so an empty map throws
     * during config assembly. JSON text is also the form control's value type.
     */
    private function jsonMap(string $key, string $label, string $help): ExtensionSettingDefinition
    {
        return ExtensionSettingDefinition::make($key, $key, '{}', ['nullable', 'string'])
            ->label($label)
            ->help($help)
            ->field('textarea')
            ->normalizeUsing(static function (mixed $value): string {
                $map = is_string($value) ? json_decode($value, true) : null;

                return is_array($map) && ! array_is_list($map)
                    ? json_encode($map, JSON_THROW_ON_ERROR)
                    : '{}';
            })
            ->frontend()
            ->frontendType('string');
    }
}
