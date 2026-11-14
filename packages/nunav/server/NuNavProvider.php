<?php

declare(strict_types=1);

namespace NuNav;

use Pterodactyl\Extensions\ExtensionProvider;
use Pterodactyl\Services\Extensions\ExtensionSettingDefinition;
use Pterodactyl\Services\Extensions\ExtensionSettingsDefinition;

/**
 * NuNav backend.
 *
 * The switcher is client-side. This provider exposes the defaults and choices
 * that administrators can change in Admin → Extensions → NuNav.
 */
class NuNavProvider extends ExtensionProvider
{
    public function boot(): void
    {
        $this->registerSettings(new ExtensionSettingsDefinition($this->settings(), $this->definitions()));
    }

    /**
     * @return list<ExtensionSettingDefinition>
     */
    private function definitions(): array
    {
        return [
            ExtensionSettingDefinition::make('showRecents', 'showRecents', true, ['nullable', 'boolean'])
                ->label('Show recently opened servers')
                ->help('Adds a Recent section for servers opened from NuNav in this browser. Stored entries only appear while the server is still accessible.')
                ->field('toggle')
                ->frontend()
                ->frontendType('boolean'),

            ExtensionSettingDefinition::make('recentLimit', 'recentLimit', 5, ['nullable', 'integer', 'in:3,5,8'])
                ->label('Recent servers to show')
                ->help('Caps the Recent section. NuNav keeps a slightly longer browser history so changing this setting does not lose recent rows.')
                ->field('select', [
                    ['value' => 3, 'label' => '3 servers'],
                    ['value' => 5, 'label' => '5 servers'],
                    ['value' => 8, 'label' => '8 servers'],
                ])
                ->frontend()
                ->frontendType('number'),

            ExtensionSettingDefinition::make('showFavorites', 'showFavorites', true, ['nullable', 'boolean'])
                ->label('Enable favorites')
                ->help('Shows a star on every result and a Favorites section. Favorites are stored in this browser, not on the panel account.')
                ->field('toggle')
                ->frontend()
                ->frontendType('boolean'),

            ExtensionSettingDefinition::make('showOffline', 'showOffline', true, ['nullable', 'boolean'])
                ->label('Show offline servers')
                ->help('Keep known offline, suspended, and failed-install servers in the list. Unknown live state is always shown because the list API cannot prove it.')
                ->field('toggle')
                ->frontend()
                ->frontendType('boolean'),

            ExtensionSettingDefinition::make('sortOrder', 'sortOrder', 'default', ['nullable', 'in:default,name,status,recent'])
                ->label('Result order')
                ->help('Controls the All servers list and search results. Default keeps the panel API order; Recent orders by servers opened in NuNav.')
                ->field('select', [
                    ['value' => 'default', 'label' => 'Panel default'],
                    ['value' => 'name', 'label' => 'Name'],
                    ['value' => 'status', 'label' => 'Status'],
                    ['value' => 'recent', 'label' => 'Recently opened'],
                ])
                ->frontend()
                ->frontendType('string'),

            ExtensionSettingDefinition::make('shortcut', 'shortcut', 'mod+k', [
                'nullable',
                'string',
                'max:32',
                'regex:/^(?=.*(?:^|\+)(?:mod|ctrl|control|meta|cmd|command|alt|option)(?:\+|$)).+\+.+$/i',
            ])
                ->label('Keyboard shortcut')
                ->help('Use tokens such as mod+k or mod+shift+p. mod is Command on macOS and Control elsewhere. At least one of mod, ctrl, meta or alt is required.')
                ->field('text')
                ->frontend()
                ->frontendType('string'),
        ];
    }
}
