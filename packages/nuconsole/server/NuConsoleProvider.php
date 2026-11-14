<?php

declare(strict_types=1);

namespace NuConsole;

use Pterodactyl\Extensions\ExtensionProvider;
use Pterodactyl\Services\Extensions\ExtensionSettingDefinition;
use Pterodactyl\Services\Extensions\ExtensionSettingsDefinition;

/**
 * NuConsole backend.
 *
 * The log viewer stays entirely client-side. This provider only registers the
 * display defaults that the Panel exposes in Admin → Extensions → NuConsole.
 */
class NuConsoleProvider extends ExtensionProvider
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
            ExtensionSettingDefinition::make('defaultTab', 'defaultTab', 'terminal', ['nullable', 'in:terminal,logs'])
                ->label('Default tab')
                ->help('Which view opens first. The stock Terminal remains the fallback without console-log permission.')
                ->field('select', [
                    ['value' => 'terminal', 'label' => 'Terminal'],
                    ['value' => 'logs', 'label' => 'Logs'],
                ])
                ->frontend()
                ->frontendType('string'),

            ExtensionSettingDefinition::make('bufferSize', 'bufferSize', 500, ['nullable', 'integer', 'in:100,250,500,1000'])
                ->label('Session buffer size')
                ->help('Maximum log lines kept in this browser tab. The buffer resets when the server changes or the page reloads.')
                ->field('select', [
                    ['value' => 100, 'label' => '100 lines'],
                    ['value' => 250, 'label' => '250 lines'],
                    ['value' => 500, 'label' => '500 lines'],
                    ['value' => 1000, 'label' => '1000 lines'],
                ])
                ->frontend()
                ->frontendType('number'),

            ExtensionSettingDefinition::make('autoFollow', 'autoFollow', true, ['nullable', 'boolean'])
                ->label('Follow new output')
                ->help('Keep the log list scrolled to the newest line. Operators can pause and resume this from the log toolbar.')
                ->field('toggle')
                ->frontend()
                ->frontendType('boolean'),

            ExtensionSettingDefinition::make('showTimestamps', 'showTimestamps', false, ['nullable', 'boolean'])
                ->label('Show timestamps')
                ->help('Show timestamp prefixes already printed by the server in a separate column. Lines without one keep their full text.')
                ->field('toggle')
                ->frontend()
                ->frontendType('boolean'),

            ExtensionSettingDefinition::make('density', 'density', 'comfortable', ['nullable', 'in:comfortable,compact'])
                ->label('Log row density')
                ->help('Comfortable rows are the current layout. Compact rows fit more lines without hiding metadata.')
                ->field('select', [
                    ['value' => 'comfortable', 'label' => 'Comfortable'],
                    ['value' => 'compact', 'label' => 'Compact'],
                ])
                ->frontend()
                ->frontendType('string'),

            ExtensionSettingDefinition::make('copyFormat', 'copyFormat', 'report', ['nullable', 'in:report,lines,markdown'])
                ->label('Copy format')
                ->help('Incident report keeps the existing debug header. Visible lines copies the filtered feed only. Markdown wraps the report in a code block.')
                ->field('select', [
                    ['value' => 'report', 'label' => 'Incident report'],
                    ['value' => 'lines', 'label' => 'Visible lines only'],
                    ['value' => 'markdown', 'label' => 'Markdown report'],
                ])
                ->frontend()
                ->frontendType('string'),
        ];
    }
}
