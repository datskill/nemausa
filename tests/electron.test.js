'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseVdf, dig } = require('../electron/vdf');
const { merge, scanKnown, localSteamArt } = require('../electron/hub');
const { getWeather, normalize } = require('../electron/weather');
const { cpuName, parseNvidia, SystemMonitor } = require('../electron/system');
const { Store } = require('../electron/store');

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nemausa-'));
const write = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};

const vdf = (file) => file.replaceAll('\\', '\\\\');

function fakePc() {
  const root = temp();
  const steam = path.join(root, 'Steam');
  const second = path.join(root, 'Jeux');
  write(path.join(steam, 'steam.exe'), '');
  write(path.join(steam, 'steamapps', 'libraryfolders.vdf'), `"libraryfolders"\n{\n "0"\n {\n "path" "${vdf(steam)}"\n }\n "1"\n {\n "path" "${vdf(second)}"\n "apps" { "1158310" "1" }\n }\n}`);
  write(path.join(steam, 'steamapps', 'appmanifest_228980.acf'), '"AppState" { "appid" "228980" "name" "Steamworks Common Redistributables" }');
  write(path.join(steam, 'steamapps', 'appmanifest_2694490.acf'), '"AppState" { "appid" "2694490" "name" "Path of Exile 2" "LastPlayed" "1765000000" }');
  write(path.join(second, 'steamapps', 'appmanifest_1158310.acf'), '"AppState" { "appid" "1158310" "name" "Crusader Kings III" }');
  write(path.join(steam, 'userdata', '42', 'config', 'localconfig.vdf'), '"UserLocalConfigStore" { "Software" { "Valve" { "Steam" { "Apps" { "1158310" { "LastPlayed" "1766000000" "Playtime" "1290" } } } } } }');
  write(path.join(steam, 'appcache', 'librarycache', '1158310', 'abc123', 'library_600x900.jpg'), 'jpg');
  const manifests = path.join(root, 'ProgramData', 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests');
  write(path.join(manifests, 'a.item'), JSON.stringify({ AppName: 'Calluna', DisplayName: 'Control', CatalogNamespace: 'ns', CatalogItemId: 'it', AppCategories: ['public', 'games'], InstallLocation: root, LaunchExecutable: 'c.exe' }));
  write(path.join(manifests, 'b.item'), '{ incomplet');
  return { root, steam, env: { ProgramData: path.join(root, 'ProgramData'), 'ProgramFiles(x86)': 'C:\\Program Files (x86)', ProgramFiles: 'C:\\Program Files', SystemDrive: 'C:', LOCALAPPDATA: 'C:\\L' } };
}

test('VDF : échappements et casse', () => {
  const v = parseVdf('"A" { "Path" "D:\\\\Jeux\\\\Steam" "b" { "c" "1" } }');
  assert.equal(dig(v, 'a', 'path'), 'D:\\Jeux\\Steam');
  assert.equal(dig(v, 'a', 'B', 'c'), '1');
  assert.equal(dig(v, 'a', 'x', 'y'), undefined);
});

test('bibliothèque : Steam multi-disques, Epic, sans doublon ni outil', () => {
  const { steam, env } = fakePc();
  const poe = 'E:\\GGG\\Path of Exile 2\\PathOfExile.exe';
  const bnet = 'C:\\Program Files (x86)\\Battle.net\\Battle.net Launcher.exe';
  const list = merge({
    registry: { steam, gog: { id: '7', name: 'Gwent', exe: 'C:\\g.exe', dependsOn: '' }, apps: [{ name: 'Path of Exile 2', dir: 'E:\\GGG\\Path of Exile 2', icon: '' }] },
    env,
    exists: (f) => [poe, bnet].includes(f),
  });
  assert.deepEqual(list.map((e) => e.name).sort(), ['Battle.net', 'Control', 'Crusader Kings III', 'Gwent', 'Path of Exile 2', 'Steam']);
  const ck3 = list.find((e) => e.name === 'Crusader Kings III');
  assert.equal(ck3.minutes, 1290);
  assert.equal(ck3.lastPlayed, 1766000000000);
  assert.equal(ck3.launch.target, 'steam://rungameid/1158310');
  assert.match(localSteamArt(ck3.cover, 'cover'), /abc123/);
  assert.equal(list.find((e) => e.name === 'Control').launch.target, 'com.epicgames.launcher://apps/ns%3Ait%3ACalluna?action=launch&silent=true');
});

test('jeu connu retrouvé sur un autre disque par son icône', () => {
  const target = 'D:\\MMO\\FFXIV\\boot\\ffxivboot.exe';
  const found = scanKnown([{ name: 'FINAL FANTASY XIV ONLINE', dir: '', icon: '"D:\\MMO\\FFXIV\\boot\\ffxivboot.exe",0' }], {}, (f) => f === target);
  assert.equal(found[0].launch.target, target);
});

const raw = () => {
  const time = Array.from({ length: 144 }, (_, i) => `2026-12-${22 + Math.floor(i / 24)}T${String(i % 24).padStart(2, '0')}:00`);
  const six = (v) => Array(6).fill(v);
  return {
    current: { time: '2026-12-22T19:30', temperature_2m: 9.4, apparent_temperature: 5, relative_humidity_2m: 60, precipitation: 0, weather_code: 0, is_day: 0, wind_speed_10m: 30, wind_direction_10m: 350, wind_gusts_10m: 60 },
    hourly: { time, temperature_2m: time.map((_, i) => i), precipitation_probability: time.map(() => null) },
    daily: { time: six('2026-12-22'), weather_code: six(0), temperature_2m_max: six(11), temperature_2m_min: six(4), sunrise: six('2026-12-22T08:12'), sunset: six('2026-12-22T17:08'), precipitation_sum: six(0), precipitation_probability_max: six(0), wind_gusts_10m_max: six(70), uv_index_max: six(1) },
  };
};

test("météo : les 24 h commencent à l'heure courante", () => {
  const w = normalize(raw());
  assert.equal(w.hours.length, 25);
  assert.equal(w.hours[0].time, '2026-12-22T19:00');
  assert.equal(w.hours[0].temperature, 19);
  assert.equal(w.hours[0].rainChance, 0);
});

test('météo : cache, puis dernier relevé hors ligne', async () => {
  const store = new Store(path.join(temp(), 's.json'));
  let calls = 0;
  const ok = async () => (calls++, { ok: true, json: async () => raw() });
  const down = async () => { throw new Error('réseau'); };
  await assert.rejects(getWeather({ fetch: down, store }));
  await getWeather({ fetch: ok, store, now: 1e6 });
  await getWeather({ fetch: ok, store, now: 1e6 + 1000 });
  assert.equal(calls, 1);
  assert.equal((await getWeather({ fetch: down, store, now: 1e9 })).stale, true);
});

test('ressources : NVIDIA et mesures du système', async () => {
  assert.deepEqual(parseNvidia('NVIDIA GeForce RTX 4060, 22, 1900, 8192, 47\r\n'), { name: 'RTX 4060', load: 22, used: 1900 * 1048576, total: 8192 * 1048576, temperature: 47 });
  assert.equal(cpuName('AMD Ryzen 7 7700X 8-Core Processor             '), 'Ryzen 7 7700X');
  assert.equal(cpuName('Intel(R) Core(TM) i7-9700K CPU @ 3.60GHz'), 'i7-9700K');
  const s = await new SystemMonitor().read();
  assert.ok(s.memory.used > 0 && s.memory.used < s.memory.total);
  assert.ok(s.cpu.load >= 0 && s.cpu.load <= 100);
});

test('réglages : un fichier abîmé est mis de côté', () => {
  const file = path.join(temp(), 's.json');
  fs.writeFileSync(file, '{oups');
  assert.deepEqual(new Store(file).data.favorites, []);
  assert.ok(fs.existsSync(`${file}.abime`));
});
module.exports = { fakePc, raw };

const { compare, isAffected } = require('../electron/versions');
const { checkLibraries, electronStatus, worthNotifying } = require('../electron/security');
const { PlaytimeTracker, buildIndex, parseTasklist, dayKey } = require('../electron/playtime');

test('versions : ordre et plages', () => {
  assert.ok(compare('1.0.0-beta.2', '1.0.0') < 0);
  assert.ok(compare('1.10.0', '1.9.9') > 0);
  assert.ok(isAffected('4.17.20', '>=4.0.0 <4.17.21'));
  assert.ok(!isAffected('4.17.21', '>=4.0.0 <4.17.21'));
  assert.ok(isAffected('2.0.0', '<1.0.0 || >= 2.0.0, < 2.1.0'));
  assert.ok(isAffected('1.0.0', 'illisible'));
});

const advisory = { id: 1, url: 'https://github.com/advisories/GHSA-35jh-r3h4-6jhm', title: 'Injection', severity: 'high', vulnerable_versions: '<4.17.21', cvss: { score: 7.2 } };
const reply = (body) => ({ ok: true, json: async () => body });
const web = (osv) => async (url) => {
  if (url.includes('bulk')) return reply({ lodash: [advisory] });
  if (url.includes('dist-tags')) return reply({ latest: '46.0.0', '45-x-y': '45.9.0' });
  if (!osv) throw new Error('hors ligne');
  return reply({ aliases: ['CVE-2021-23337'], affected: [{ package: { ecosystem: 'npm', name: 'lodash' }, ranges: [{ events: [{ introduced: '0' }, { fixed: '4.17.21' }] }] }] });
};
const inventory = [{ name: 'lodash', version: '4.17.10', runtime: true }, { name: 'lodash', version: '4.17.21', runtime: true }, { name: 'electron', version: '1.0.0', runtime: true }];

test('sécurité : seule la version vulnérable est signalée, avec son CVE', async () => {
  const r = await checkLibraries({ fetch: web(true), inventory, electronVersion: '45.8.2' });
  assert.equal(r.findings.length, 1);
  assert.equal(r.findings[0].cve, 'CVE-2021-23337');
  assert.equal(r.findings[0].fixed, '4.17.21');
  assert.equal(r.electron.outdated, true);
  assert.equal(worthNotifying(r.findings, []).length, 1);
  assert.equal(worthNotifying(r.findings, [r.findings[0].id]).length, 0);
});

test("sécurité : sans OSV l'alerte reste ; sans npm le contrôle échoue franchement", async () => {
  const r = await checkLibraries({ fetch: web(false), inventory, electronVersion: '45.8.2' });
  assert.equal(r.findings[0].cve, null);
  assert.equal(r.findings[0].fixed, '4.17.21');
  await assert.rejects(checkLibraries({ fetch: async () => ({ ok: false, status: 503 }), inventory, electronVersion: '45.8.2' }), /503/);
  await assert.rejects(checkLibraries({ fetch: web(true), inventory: [], electronVersion: '45.8.2' }), /absente/);
  assert.equal(electronStatus('42.1.0', { latest: '45.0.0' }).supported, false);
});

test('temps de jeu : reconnaît le jeu, pas son lanceur, et ignore la veille', async () => {
  const root = temp();
  write(path.join(root, 'BDO', 'BlackDesertLauncher.exe'), '');
  write(path.join(root, 'BDO', 'bin64', 'BlackDesert64.exe'), '');
  write(path.join(root, 'P1', 'PathOfExile.exe'), '');
  write(path.join(root, 'P2', 'PathOfExile.exe'), '');
  const store = new Store(path.join(root, 's.json'));
  const tracker = new PlaytimeTracker(store);
  await tracker.setGames(['BDO', 'P1', 'P2'].map((id) => ({ id, name: id, dir: path.join(root, id) })));
  const list = parseTasklist('"System","4","Services","0","144 Ko"\r\n"BlackDesert64.exe","912","Console","1","9 000 Ko"\r\n');
  const t0 = new Date(2026, 11, 22, 20).getTime();
  assert.equal(tracker.identify(new Set(['blackdesertlauncher.exe'])).length, 0);
  assert.deepEqual(tracker.identify(new Set(['pathofexile.exe'])), []); // ambigu
  store.data.lastPlayed.P2 = 5;
  assert.deepEqual(tracker.identify(new Set(['pathofexile.exe'])), ['P2']);
  tracker.record(list, t0);
  tracker.record(list, t0 + 60000);
  tracker.record(list, t0 + 120000);
  tracker.record(list, t0 + 8 * 3600000); // sortie de veille
  tracker.record(new Set(), t0 + 8 * 3600000 + 60000);
  assert.equal(store.data.playtime.days[dayKey(t0)].BDO, 120);
  assert.equal(new Store(store.file).data.playtime.totals.BDO, 120);
});

test('temps de jeu : un dossier trop large se limite au programme choisi', async () => {
  const index = await buildIndex([{ id: 'a', name: 'a', dir: 'C:\\Games', exe: 'C:\\Games\\monjeu.exe' }]);
  assert.deepEqual([...index.keys()], ['monjeu.exe']);
});

test('jeu connu : le dossier surveillé couvre « boot » et « game »', () => {
  const [found] = scanKnown([], { 'ProgramFiles(x86)': 'C:\\PF' }, (f) => f.endsWith('ffxivboot.exe'));
  assert.equal(found.dir, 'C:\\PF\\SquareEnix\\FINAL FANTASY XIV - A Realm Reborn');
});

const { EventEmitter } = require('node:events');
const { Updater } = require('../electron/updater');
const { nextVersion } = require('../scripts/next-version');

test('mise à jour : téléchargée, elle attend un accord et survit à une panne', async () => {
  const auto = Object.assign(new EventEmitter(), { installs: 0, checkForUpdates: async () => { throw new Error('réseau'); }, quitAndInstall() { this.installs++; } });
  const seen = [];
  const updater = new Updater({ autoUpdater: auto, enabled: true, onChange: (s) => seen.push(s.status) });
  assert.equal((await updater.check()).status, 'error');
  updater.install();
  assert.equal(auto.installs, 0);
  auto.emit('update-available', { version: '2.0.0' });
  auto.emit('update-downloaded', { version: '2.0.0' });
  auto.emit('error', new Error('réseau'));
  assert.deepEqual(updater.state, { status: 'ready', version: '2.0.0' });
  updater.install();
  assert.equal(auto.installs, 1);
  assert.deepEqual(seen, ['error', 'downloading', 'ready']);
  assert.equal(new Updater({ autoUpdater: null, enabled: false }).state.status, 'disabled');
});

test('publication : numéro de version suivant', () => {
  assert.equal(nextVersion('1.3.0', []), '1.3.0');
  assert.equal(nextVersion('1.3.0', ['1.3.0', '1.2.9']), '1.3.1');
  assert.equal(nextVersion('1.3.0', ['1.3.9', '1.3.10']), '1.3.11');
  assert.equal(nextVersion('1.4.0', ['1.3.10']), '1.4.0');
});

const { isTheme, themeOf } = require('../electron/themes');

test('thèmes : choix conservé, valeur inconnue ramenée au thème normal', () => {
  const file = path.join(temp(), 's.json');
  fs.writeFileSync(file, JSON.stringify({ settings: { closeToTray: false } }));
  const store = new Store(file); // réglages d'une version sans thème
  assert.equal(themeOf(store.data.settings), 'normal');
  assert.equal(store.data.settings.closeToTray, false);
  store.data.settings.theme = 'noel';
  store.save();
  assert.equal(themeOf(new Store(file).data.settings), 'noel');
  assert.equal(themeOf({ theme: 'inconnu' }), 'normal');
  assert.ok(!isTheme('toString'));
});
