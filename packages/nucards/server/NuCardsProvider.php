<?php

declare(strict_types=1);

namespace NuCards;

use Pterodactyl\Extensions\ExtensionProvider;
use Pterodactyl\Services\Extensions\ExtensionSettingDefinition;
use Pterodactyl\Services\Extensions\ExtensionSettingsDefinition;

/**
 * NuCards backend.
 *
 * Its only job is to make the card's configuration real and to let the
 * NuCards admin page manage per-server artwork. The frontend still does all
 * artwork resolution; nothing here is consulted at render time on the server.
 */
class NuCardsProvider extends ExtensionProvider
{
    public function boot(): void
    {
        $this->registerApiRoutes();
        $this->registerSettings(new ExtensionSettingsDefinition($this->settings(), $this->definitions()));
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

            ExtensionSettingDefinition::make('background', 'background', 'wash', ['nullable', 'in:wash,grid,weave,glow,none'])
                ->label('Card background')
                ->help('Procedural preset drawn under the card content.')
                ->field('select', [
                    ['value' => 'wash', 'label' => 'Wash'],
                    ['value' => 'grid', 'label' => 'Grid'],
                    ['value' => 'weave', 'label' => 'Weave'],
                    ['value' => 'glow', 'label' => 'Glow'],
                    ['value' => 'none', 'label' => 'None'],
                ])
                ->frontend()
                ->frontendType('string'),

            ExtensionSettingDefinition::make('artSource', 'artSource', ['preset'], ['nullable', 'array'])
                ->label('Artwork sources')
                ->help('Preset motifs are local and always available. Steam and Modrinth make third-party requests from the viewer\'s browser.')
                ->field('multiselect', [
                    ['value' => 'preset', 'label' => 'Procedural motifs'],
                    ['value' => 'steam', 'label' => 'Steam key art'],
                    ['value' => 'modrinth', 'label' => 'Modrinth modpack art'],
                ])
                ->frontend()
                ->frontendType('array'),

            $this->jsonMap('art', 'Custom backgrounds', 'Server UUID => https image URL. The NuCards admin page edits this map.'),
            $this->jsonMap('artByEgg', 'Backgrounds by game', 'Game key => https image URL, used when a server has no URL of its own.'),
            $this->jsonMap('modpack', 'Modrinth modpacks', 'Server UUID => Modrinth slug or 8-character project id. The NuCards admin page edits this map.'),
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

            ExtensionSettingDefinition::make('playersMaxAge', 'playersMaxAge', 300, ['nullable', 'integer', 'min:30', 'max:86400'])
                ->label('Player count cache (seconds)')
                ->help('How long a card may reuse a player count before asking again.')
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
                if (is_string($value)) {
                    $value = json_decode($value, true);
                }
                if ($value instanceof \stdClass) {
                    $value = (array) $value;
                }

                return is_array($value) && ! array_is_list($value)
                    ? json_encode($value, JSON_THROW_ON_ERROR)
                    : '{}';
            })
            ->frontend()
            ->frontendType('string');
    }
}
