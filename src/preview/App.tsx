import React, { useState, useEffect } from 'react';
import ServerCard from '../client/ServerCard';
import FileDetails from '../client/FileDetails';
import type { ServerCardModel, FileDetailsModel } from '@pterodactyl/sdk';

interface ServerMock extends ServerCardModel {
  cpu: number;
  memoryUsed: number;
  memoryTotal: number;
  diskUsed: number;
  diskTotal: number;
  ip: string;
  port: number;
  status: 'running' | 'starting' | 'stopping' | 'offline';
}

const MOCK_SERVERS: ServerMock[] = [
  {
    uuid: 'a1b2c3d4-0001',
    name: 'Survival SMP (Paper 1.21.3)',
    description: 'Community survival world with custom plugins and Dynmap.',
    node: 'US-East-Node-01',
    ip: 'play.examplecraft.net',
    port: 25565,
    status: 'running',
    cpu: 38,
    memoryUsed: 5.4,
    memoryTotal: 8.0,
    diskUsed: 14.2,
    diskTotal: 50.0,
  },
  {
    uuid: 'a1b2c3d4-0002',
    name: 'Rust Vanilla Bi-Weekly',
    description: 'High-tickrate PvP vanilla server, wipes every other Thursday.',
    node: 'US-Central-Node-04',
    ip: '198.51.100.42',
    port: 28015,
    status: 'running',
    cpu: 72,
    memoryUsed: 11.2,
    memoryTotal: 16.0,
    diskUsed: 31.8,
    diskTotal: 80.0,
  },
  {
    uuid: 'a1b2c3d4-0003',
    name: 'Production Discord Bot & Worker',
    description: 'Node.js 22 clustering runtime with Redis queue.',
    node: 'EU-West-Node-02',
    ip: '198.51.100.89',
    port: 3000,
    status: 'starting',
    cpu: 18,
    memoryUsed: 0.8,
    memoryTotal: 2.0,
    diskUsed: 2.1,
    diskTotal: 10.0,
  },
  {
    uuid: 'a1b2c3d4-0004',
    name: 'Valheim Dedicated Ashlands',
    description: 'Private co-op adventure server with daily backups.',
    node: 'US-East-Node-01',
    ip: '198.51.100.95',
    port: 2456,
    status: 'offline',
    cpu: 0,
    memoryUsed: 0.0,
    memoryTotal: 8.0,
    diskUsed: 6.4,
    diskTotal: 30.0,
  },
];

const MOCK_FILES: FileDetailsModel[] = [
  {
    name: 'server.properties',
    size: 1420,
    isEditable: true,
    isFile: true,
    isSymlink: false,
    mimetype: 'text/plain',
    createdAt: '2026-11-01',
    modifiedAt: '2026-11-11 22:30',
  },
  {
    name: 'paper-global.yml',
    size: 4890,
    isEditable: true,
    isFile: true,
    isSymlink: false,
    mimetype: 'application/x-yaml',
    createdAt: '2026-11-01',
    modifiedAt: '2026-11-10 14:15',
  },
  {
    name: 'spigot.yml',
    size: 3200,
    isEditable: true,
    isFile: true,
    isSymlink: false,
    mimetype: 'application/x-yaml',
    createdAt: '2026-11-01',
    modifiedAt: '2026-11-09 11:20',
  },
  {
    name: 'plugins',
    size: 0,
    isEditable: false,
    isFile: false,
    isSymlink: false,
    mimetype: 'directory',
    createdAt: '2026-11-01',
    modifiedAt: '2026-11-11 19:40',
  },
  {
    name: 'eula.txt',
    size: 180,
    isEditable: true,
    isFile: true,
    isSymlink: false,
    mimetype: 'text/plain',
    createdAt: '2026-11-01',
    modifiedAt: '2026-11-01 10:00',
  },
];

export default function App() {
  const [extensionEnabled, setExtensionEnabled] = useState(true);
  const [blurIntensity, setBlurIntensity] = useState('16px');
  const [borderRadius, setBorderRadius] = useState('0.875rem');
  const [accentColor, setAccentColor] = useState('#3b82f6');
  const [activeTab, setActiveTab] = useState<'servers' | 'files' | 'console'>('servers');
  const [consoleCommand, setConsoleCommand] = useState('');
  const [consoleLogs, setConsoleLogs] = useState<string[]>([
    '[14:22:01 INFO] [NuFrame] Extension v0.1.0 loaded successfully.',
    '[14:22:02 INFO] [Paper] Starting minecraft server version 1.21.3',
    '[14:22:05 INFO] [Paper] Loading recipes, advancements, and world data...',
    '[14:22:08 INFO] [Paper] Done (6.12s)! For help, type "help"',
    '[14:22:15 INFO] [ServerListPing] Ping from play.examplecraft.net (12ms)',
  ]);

  // Synchronize CSS custom properties with live experimentation controls
  useEffect(() => {
    document.documentElement.style.setProperty('--nf-glass-blur', blurIntensity);
    document.documentElement.style.setProperty('--nf-radius-lg', borderRadius);
    document.documentElement.style.setProperty('--nf-card-border-hover', accentColor + '66');
  }, [blurIntensity, borderRadius, accentColor]);

  const handleSendConsole = (e: React.FormEvent) => {
    e.preventDefault();
    if (!consoleCommand.trim()) return;
    const now = new Date().toTimeString().slice(0, 8);
    setConsoleLogs((prev) => [...prev, `[${now} USER] > ${consoleCommand}`]);
    setConsoleCommand('');
  };

  // Mock Native Pterodactyl 2.0 Default Server Card
  const renderDefaultServerCard = (server: ServerMock, extraClass?: string) => (
    <div
      key={server.uuid}
      className={`p-5 bg-[#171e2e] border border-gray-700/60 rounded-lg text-gray-200 transition-all ${extraClass || ''}`}
    >
      <div className="flex items-start justify-between mb-3">
        <div>
          <div className="flex items-center gap-2">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                server.status === 'running'
                  ? 'bg-emerald-500 shadow-sm'
                  : server.status === 'starting'
                  ? 'bg-amber-500 animate-pulse'
                  : 'bg-red-500'
              }`}
            />
            <h3 className="font-semibold text-lg text-white">{server.name}</h3>
          </div>
          <p className="text-xs text-gray-400 mt-0.5">{server.description}</p>
        </div>
        <span className="text-xs px-2.5 py-1 rounded bg-gray-800 text-gray-300 font-mono">
          {server.node}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-3 pt-3 border-t border-gray-700/40 text-xs">
        <div>
          <span className="text-gray-400 block mb-0.5">Address</span>
          <span className="font-mono text-gray-200">{server.ip}:{server.port}</span>
        </div>
        <div>
          <span className="text-gray-400 block mb-0.5">CPU</span>
          <span className="font-mono text-gray-200">{server.cpu}%</span>
        </div>
        <div>
          <span className="text-gray-400 block mb-0.5">Memory</span>
          <span className="font-mono text-gray-200">{server.memoryUsed} / {server.memoryTotal} GiB</span>
        </div>
      </div>
    </div>
  );

  // Native File Row Component
  const renderDefaultFileRow = (file: FileDetailsModel, extraClass?: string) => (
    <tr key={file.name} className={`border-b border-gray-800/80 hover:bg-gray-800/30 ${extraClass || ''}`}>
      <td className="py-3 px-4 flex items-center gap-2 font-mono text-sm text-gray-200">
        <span>{file.isFile ? '📄' : '📁'}</span>
        <span>{file.name}</span>
      </td>
      <td className="py-3 px-4 text-xs text-gray-400">
        {file.isFile ? `${(file.size / 1024).toFixed(1)} KiB` : '—'}
      </td>
      <td className="py-3 px-4 text-xs text-gray-400">{file.modifiedAt}</td>
    </tr>
  );

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Header Bar */}
      <header className="border-b border-gray-800/80 bg-[#0d1322]/80 backdrop-blur sticky top-0 z-30 px-6 py-3.5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-500/20 font-bold text-white tracking-wider">
            NF
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-bold text-white text-base tracking-tight">NuFrame Playground</h1>
              <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-400 border border-blue-500/30">
                Pterodactyl 2.0
              </span>
            </div>
            <p className="text-xs text-gray-400">Live Extension Styling & UX Experimentation Environment</p>
          </div>
        </div>

        {/* Global Extension Toggle (Admin -> Extension simulator) */}
        <div className="flex items-center gap-4 bg-gray-900/90 border border-gray-800 rounded-xl px-4 py-2">
          <span className="text-xs text-gray-400 font-medium">
            Extension State:
          </span>
          <button
            onClick={() => setExtensionEnabled(!extensionEnabled)}
            className={`relative inline-flex h-6 w-12 items-center rounded-full transition-colors focus:outline-none ${
              extensionEnabled ? 'bg-blue-600' : 'bg-gray-700'
            }`}
            title="Toggle NuFrame extension enable/disable"
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                extensionEnabled ? 'translate-x-7' : 'translate-x-1'
              }`}
            />
          </button>
          <span className={`text-xs font-semibold ${extensionEnabled ? 'text-blue-400' : 'text-gray-400'}`}>
            {extensionEnabled ? 'Active (NuFrame)' : 'Disabled (Native Panel)'}
          </span>
        </div>
      </header>

      {/* Experimentation Controls Bar */}
      <aside className="bg-[#111827]/70 border-b border-gray-800/80 px-6 py-3 text-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-6">
          {/* Glassmorphism Blur Slider */}
          <div className="flex items-center gap-2">
            <span className="text-gray-400 font-medium">Glass Blur:</span>
            <div className="flex gap-1.5">
              {['0px', '8px', '16px', '24px'].map((b) => (
                <button
                  key={b}
                  onClick={() => setBlurIntensity(b)}
                  className={`px-2.5 py-1 rounded text-[11px] font-mono transition ${
                    blurIntensity === b
                      ? 'bg-blue-600 text-white font-semibold'
                      : 'bg-gray-800 text-gray-400 hover:text-white'
                  }`}
                >
                  {b === '0px' ? 'None' : b}
                </button>
              ))}
            </div>
          </div>

          {/* Border Radius */}
          <div className="flex items-center gap-2">
            <span className="text-gray-400 font-medium">Corner Radius:</span>
            <div className="flex gap-1.5">
              {[
                { label: '6px', val: '0.375rem' },
                { label: '10px', val: '0.625rem' },
                { label: '14px', val: '0.875rem' },
                { label: '18px', val: '1.125rem' },
              ].map((r) => (
                <button
                  key={r.label}
                  onClick={() => setBorderRadius(r.val)}
                  className={`px-2.5 py-1 rounded text-[11px] font-mono transition ${
                    borderRadius === r.val
                      ? 'bg-blue-600 text-white font-semibold'
                      : 'bg-gray-800 text-gray-400 hover:text-white'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          {/* Accent Color Palette */}
          <div className="flex items-center gap-2">
            <span className="text-gray-400 font-medium">Hover Accent:</span>
            <div className="flex gap-2">
              {[
                { name: 'Blue', color: '#3b82f6' },
                { name: 'Emerald', color: '#10b981' },
                { name: 'Violet', color: '#8b5cf6' },
                { name: 'Amber', color: '#f59e0b' },
                { name: 'Rose', color: '#f43f5e' },
              ].map((c) => (
                <button
                  key={c.name}
                  onClick={() => setAccentColor(c.color)}
                  style={{ backgroundColor: c.color }}
                  className={`w-5 h-5 rounded-full transition-transform hover:scale-110 ${
                    accentColor === c.color ? 'ring-2 ring-white ring-offset-2 ring-offset-gray-900 scale-110' : ''
                  }`}
                  title={c.name}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="text-[11px] text-gray-400 flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
          HMR Active — changes persist to <code className="text-blue-300">src/client/styles.css</code>
        </div>
      </aside>

      {/* Main Preview Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-6 space-y-8">
        {/* Navigation Tabs */}
        <div className="flex items-center justify-between border-b border-gray-800 pb-3">
          <div className="flex gap-3">
            {[
              { id: 'servers', label: 'Server Dashboard', icon: '🖥️' },
              { id: 'files', label: 'File Manager Details', icon: '📁' },
              { id: 'console', label: 'Terminal / Console', icon: '⚡' },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition ${
                  activeTab === tab.id
                    ? 'bg-blue-600/20 text-blue-400 border border-blue-500/30'
                    : 'text-gray-400 hover:text-white hover:bg-gray-800/40'
                }`}
              >
                <span>{tab.icon}</span>
                <span>{tab.label}</span>
              </button>
            ))}
          </div>

          <div className="text-xs text-gray-400 font-mono">
            Showing: <strong className="text-white">{extensionEnabled ? 'NuFrame Component Replacement' : 'Native Panel View'}</strong>
          </div>
        </div>

        {/* TAB 1: Servers Dashboard */}
        {activeTab === 'servers' && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-white">Your Game Servers</h2>
                <p className="text-xs text-gray-400">Simulating dashboard server cards rendered via Pterodactyl 2.0 SDK</p>
              </div>
              <span className="text-xs px-3 py-1 bg-gray-800 rounded-full text-gray-300 font-medium">
                {MOCK_SERVERS.length} Instances
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {MOCK_SERVERS.map((server) => {
                if (!extensionEnabled) {
                  // Render unstyled / native panel default card
                  return renderDefaultServerCard(server);
                }

                // Render NuFrame Replaced ServerCard Component
                return (
                  <ServerCard
                    key={server.uuid}
                    model={server}
                    Default={({ className }) => renderDefaultServerCard(server, className)}
                    parts={{} as any}
                  />
                );
              })}
            </div>
          </section>
        )}

        {/* TAB 2: File Manager */}
        {activeTab === 'files' && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-white">File Manager Overview</h2>
                <p className="text-xs text-gray-400">Simulating file details row replacement (<code>server.files.details</code>)</p>
              </div>
            </div>

            <div className="border border-gray-800 rounded-xl overflow-hidden bg-[#121826]/70 backdrop-blur">
              <table className="w-full text-left text-sm">
                <thead className="bg-gray-900/60 text-xs uppercase text-gray-400 font-medium border-b border-gray-800">
                  <tr>
                    <th className="py-3 px-4">Name</th>
                    <th className="py-3 px-4">Size</th>
                    <th className="py-3 px-4">Last Modified</th>
                  </tr>
                </thead>
                <tbody>
                  {MOCK_FILES.map((file) => {
                    if (!extensionEnabled) {
                      return renderDefaultFileRow(file);
                    }
                    return (
                      <FileDetails
                        key={file.name}
                        model={file}
                        Default={({ className, parts }) => renderDefaultFileRow(file, className)}
                        parts={{} as any}
                      />
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* TAB 3: Terminal & Console */}
        {activeTab === 'console' && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-white">Console & Custom Scrollbar</h2>
                <p className="text-xs text-gray-400">Testing smooth scrolling, font hierarchy, and command inputs</p>
              </div>
            </div>

            <div className="border border-gray-800 rounded-xl overflow-hidden bg-[#0c101b] font-mono shadow-2xl">
              <div className="px-4 py-2.5 bg-gray-900/80 border-b border-gray-800/80 flex items-center justify-between text-xs text-gray-400">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-red-500/80 inline-block" />
                  <span className="w-3 h-3 rounded-full bg-yellow-500/80 inline-block" />
                  <span className="w-3 h-3 rounded-full bg-green-500/80 inline-block" />
                  <span className="ml-2 font-semibold text-gray-300">pterodactyl@daemon:~# console</span>
                </div>
                <span className="text-emerald-400 text-[11px] font-bold">CONNECTED</span>
              </div>

              <div className="p-4 h-64 overflow-y-auto nf-scrollbar space-y-1.5 text-xs text-gray-300">
                {consoleLogs.map((log, i) => (
                  <div key={i} className="leading-relaxed">{log}</div>
                ))}
              </div>

              <form onSubmit={handleSendConsole} className="p-2.5 bg-gray-900/50 border-t border-gray-800 flex gap-2">
                <input
                  type="text"
                  value={consoleCommand}
                  onChange={(e) => setConsoleCommand(e.target.value)}
                  placeholder="Type a command (e.g. say Hello World, op player)..."
                  className="flex-1 bg-gray-950/80 border border-gray-800 rounded-lg px-3.5 py-1.5 text-xs text-white focus:outline-none focus:border-blue-500 font-mono"
                />
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-lg text-xs transition"
                >
                  Send
                </button>
              </form>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
