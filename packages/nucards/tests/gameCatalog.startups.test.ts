import { describe, expect, it } from 'vitest';
import { GAME_CATALOG } from '../src/client/gameCatalog';
import { resolveEggIdentity } from '../src/client/theme';

/**
 * Detection sees a single haystack built from egg name, image, tags and startup,
 * so an alternative that matches inside a longer word hands the server someone
 * else's game. `redm` matched the "sha-redm-em" in `-XX:+PerfDisableSharedMem`
 * on every Fabric and Paper boot. The same class would have `ark` match
 * "parkervcp", `eco` match "decompress" and `rust` match "trusted", which is why
 * those are boundary-anchored. Each row is the image and startup line of a real
 * egg, so a new pattern meets the words it will actually see on a panel.
 */
type StartupCase = readonly [
  label: string,
  egg: string,
  image: string,
  startup: string,
  key: string | null,
];

const STARTUPS: readonly StartupCase[] = [
  /* ---------- Java: the tokens that collide with JVM flags ---------- */
  [
    'Fabric with Aikar flags',
    'Fabric',
    'ghcr.io/pterodactyl/yolks:java_21',
    'java -Xms128M -Xmx4G -XX:+UseG1GC -XX:+PerfDisableSharedMem -XX:MaxTenuringThreshold=1 -Daikars.new.flags=true -jar fabric-server-launch.jar nogui',
    'minecraft',
  ],
  [
    'Paper with the Mojang EULA flag',
    'Paper',
    'ghcr.io/pterodactyl/yolks:java_17',
    'java -Xms1G -Dcom.mojang.eula.agree=true -jar paper.jar --nogui',
    'minecraft',
  ],
  [
    'NeoForge with an argfile',
    'NeoForge',
    'ghcr.io/pterodactyl/yolks:java_21',
    'java @libraries/net/neoforged/neoforge/21.1.77/unix_args.txt nogui',
    'minecraft',
  ],
  [
    'Velocity proxy',
    'Velocity',
    'ghcr.io/pterodactyl/yolks:java_17',
    'java -Xmx512M -jar velocity.jar',
    'minecraft',
  ],

  /* ---------- Non-game eggs that resemble catalogue words ---------- */
  [
    'Node.js on a parkervcp image (ark must not match "parkervcp")',
    'Node.js',
    'ghcr.io/parkervcp/yolks:nodejs_18',
    'node index.js',
    null,
  ],
  [
    'Python bot',
    'Python 3',
    'ghcr.io/parkervcp/yolks:python_3.11',
    'python3 bot.py',
    null,
  ],
  [
    'Bare SteamCMD egg',
    'SteamCMD',
    'ghcr.io/parkervcp/steamcmd:debian',
    './steamcmd.sh +login anonymous +quit',
    null,
  ],
  [
    'Decompress step (eco must not match "decompress")',
    'Custom JVM',
    'eclipse-temurin:21-jre',
    'unzip -o server.zip && ./boot --decompress',
    null,
  ],
  [
    'Bare shared-memory flag (redm must not match "sharedmem")',
    'Custom JVM',
    'eclipse-temurin:21-jre',
    'java -XX:+PerfDisableSharedMem -jar app.jar',
    null,
  ],
  [
    'Watcher named trusted (rust must not match "trusted")',
    'Custom',
    'node:20-alpine',
    'node trusted-timer.js',
    null,
  ],

  /* ---------- The same names, typed with U+2019 ---------- */
  [
    'Garry’s Mod with a typographic apostrophe',
    'Garry’s Mod',
    'ghcr.io/parkervcp/steamcmd:debian',
    './srcds_run -console -port 27015',
    'gmod',
  ],
  [
    'No Man’s Sky with a typographic apostrophe',
    'No Man’s Sky',
    'ghcr.io/parkervcp/steamcmd:debian',
    './start_server.sh',
    'nomanssky',
  ],
  [
    'Don’t Starve Together with a typographic apostrophe',
    'Don’t Starve Together',
    'ghcr.io/parkervcp/yolks:debian',
    './start_server.sh',
    'dst',
  ],

  /* ---------- Every other catalogued game, from its own egg ---------- */
  [
    'Valheim',
    'Valheim',
    'ghcr.io/parkervcp/steamcmd:debian',
    './valheim_server.x86_64 -name public -port 2456 -world Dedicated',
    'valheim',
  ],
  [
    'Counter-Strike 2',
    'Counter-Strike 2',
    'ghcr.io/parkervcp/steamcmd:debian',
    './game/cs2/srcds_run -dedicated +map de_dust2',
    'cs2',
  ],
  [
    'Rust',
    'Rust',
    'ghcr.io/parkervcp/steamcmd:debian',
    './RustDedicated -batchmode +server.port 28015 +rcon.port 28016',
    'rust',
  ],
  [
    'RedM',
    'RedM',
    'ghcr.io/parkervcp/yolks:debian',
    './FXServer +exec server.cfg',
    'redm',
  ],
  [
    'FiveM',
    'FiveM',
    'ghcr.io/parkervcp/yolks:debian',
    './FXServer +exec server.cfg',
    'fivem',
  ],
  [
    'Garry’s Mod',
    'Garrys Mod',
    'ghcr.io/parkervcp/steamcmd:debian',
    './srcds_run -game garrysmod +map gm_construct',
    'gmod',
  ],
  [
    'ARK: Survival Evolved',
    'ARK: Survival Evolved',
    'ghcr.io/parkervcp/steamcmd:debian',
    './ShooterGameServer TheIsland?listen?SessionName=arkserver -server -log',
    'ark',
  ],
  [
    '7 Days to Die',
    '7 Days to Die',
    'ghcr.io/parkervcp/steamcmd:debian',
    './7DaysToDieServer.x86_64 -configfile=serverconfig.xml -logfile /dev/stdout',
    '7dtd',
  ],
  [
    'Terraria',
    'Terraria',
    'ghcr.io/parkervcp/yolks:mono_latest',
    'mono TerrariaServer.exe -config serverconfig.txt',
    'terraria',
  ],
  [
    'Palworld',
    'Palworld',
    'ghcr.io/parkervcp/steamcmd:debian',
    './PalServer.sh -port=8211 -players=32',
    'palworld',
  ],
  [
    'Satisfactory',
    'Satisfactory',
    'ghcr.io/parkervcp/steamcmd:debian',
    './FactoryServer.sh -multihome=0.0.0.0',
    'satisfactory',
  ],
  [
    'Don’t Starve Together',
    'Don’t Starve Together',
    'ghcr.io/parkervcp/yolks:debian',
    './dontstarve_dedicated_server_nullrenderer -console -cluster MyDediServer',
    'dst',
  ],
  [
    'Project Zomboid',
    'Project Zomboid',
    'ghcr.io/parkervcp/yolks:debian',
    'bash start-server.sh -servername pzomboid',
    'zomboid',
  ],
  [
    'Eco',
    'Eco',
    'ghcr.io/parkervcp/yolks:debian',
    './EcoServer -nogui',
    'eco',
  ],
  [
    'Space Engineers',
    'Space Engineers',
    'ghcr.io/parkervcp/yolks:debian',
    './SpaceEngineersDedicated.exe -console',
    'spaceengineers',
  ],
  [
    'Squad',
    'Squad',
    'ghcr.io/parkervcp/steamcmd:debian',
    './SquadGameServer.sh Port=7787',
    'squad',
  ],
  [
    'DayZ',
    'DayZ',
    'ghcr.io/parkervcp/steamcmd:debian',
    './DayZServer -config=serverDZ.cfg -port=2302',
    'dayz',
  ],
  [
    'Unturned',
    'Unturned',
    'ghcr.io/parkervcp/steamcmd:debian',
    './Unturned_Headless.x86_64',
    'unturned',
  ],
  [
    'No Man’s Sky',
    'No Man’s Sky',
    'ghcr.io/parkervcp/steamcmd:debian',
    './NMS.exe --server',
    'nomanssky',
  ],
  [
    'Vintage Story',
    'Vintage Story',
    'ghcr.io/parkervcp/yolks:debian',
    './VintagestoryServer --dataPath ./data',
    'vintagestory',
  ],
  [
    'Core Keeper',
    'Core Keeper',
    'ghcr.io/parkervcp/steamcmd:debian',
    './CoreKeeperServer -batchmode -logfile /dev/stdout',
    'corekeeper',
  ],
  [
    'Factorio',
    'Factorio',
    'ghcr.io/parkervcp/games:factorio',
    './factorio/bin/x64/factorio --start-server-load-latest',
    'factorio',
  ],
  [
    'Conan Exiles',
    'Conan Exiles',
    'ghcr.io/parkervcp/steamcmd:debian',
    './ConanSandboxServer.sh -log',
    'conan',
  ],
  [
    'The Forest',
    'The Forest',
    'ghcr.io/parkervcp/steamcmd:debian',
    './TheForestDedicatedServer.exe -serverip 0.0.0.0',
    'forest',
  ],
  [
    'V Rising',
    'V Rising',
    'ghcr.io/parkervcp/steamcmd:debian',
    './VRisingServer.exe -persistentDataPath ./save',
    'vrising',
  ],
  [
    'Team Fortress 2',
    'Team Fortress 2',
    'ghcr.io/parkervcp/steamcmd:debian',
    './srcds_run -game tf',
    'tf2',
  ],
  [
    'Left 4 Dead 2',
    'Left 4 Dead 2',
    'ghcr.io/parkervcp/steamcmd:debian',
    './srcds_run -game left4dead2',
    'l4d2',
  ],
  [
    'Arma 3',
    'Arma 3',
    'ghcr.io/parkervcp/steamcmd:debian',
    './arma3server_x64 -config=server.cfg',
    'arma3',
  ],
  [
    'Barotrauma',
    'Barotrauma',
    'ghcr.io/parkervcp/steamcmd:debian',
    './DedicatedServer -serverconfig config_player.xml',
    'barotrauma',
  ],
  [
    'RimWorld',
    'RimWorld',
    'ghcr.io/parkervcp/steamcmd:debian',
    './RimWorldServer -config server.json',
    'rimworld',
  ],
  [
    'Starbound',
    'Starbound',
    'ghcr.io/parkervcp/steamcmd:debian',
    './starbound_server',
    'starbound',
  ],
  [
    'Astroneer',
    'Astroneer',
    'ghcr.io/parkervcp/steamcmd:debian',
    './AstroServer.exe',
    'astroneer',
  ],
  [
    'Enshrouded',
    'Enshrouded',
    'ghcr.io/parkervcp/steamcmd:debian',
    './enshrouded_server.exe',
    'enshrouded',
  ],
  [
    'Grounded',
    'Grounded',
    'ghcr.io/parkervcp/steamcmd:debian',
    './GroundedServer.exe',
    'grounded',
  ],
  [
    'Icarus',
    'Icarus',
    'ghcr.io/parkervcp/steamcmd:debian',
    './IcarusServer.exe -PORT=17777',
    'icarus',
  ],
  [
    'Stationeers',
    'Stationeers',
    'ghcr.io/parkervcp/steamcmd:debian',
    './rocketstation_DedicatedServer.exe',
    'stationeers',
  ],
  [
    'Minecraft Bedrock',
    'Minecraft Bedrock',
    'ghcr.io/parkervcp/yolks:debian',
    './bedrock_server',
    'bedrock',
  ],
];

describe('realistic egg startup and image strings', () => {
  it('covers every catalogue key', () => {
    const covered = new Set(STARTUPS.map((row) => row[4]));
    for (const entry of GAME_CATALOG) expect(covered).toContain(entry.key);
  });

  it.each(STARTUPS)('%s → %s', (_label, egg, image, startup, key) => {
    expect(resolveEggIdentity(egg, image, undefined, startup).gameKey).toBe(key);
  });
});
