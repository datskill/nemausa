import type { Bridge, Entry, Library, Playtime, Security, Settings, SystemSnapshot, Weather } from './bridge';

const GB = 1024 ** 3;
const pad = (n: number) => String(n).padStart(2, '0');
const day = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const entry = (id: string, name: string, source: string, minutes = 0, daysAgo = 0, favorite = false): Entry => ({
  id, name, source, minutes, favorite,
  lastPlayed: daysAgo ? Date.now() - daysAgo * 86400000 : 0,
  hasCover: false,
  coverVersion: 0,
  running: false,
});

let library: Library = {
  scanned: true,
  hiddenCount: 0,
  launchers: ['Steam', 'Battle.net', 'Epic Games', 'Jagex Launcher'].map((n) => entry(`l:${n}`, n, '')),
  games: [
    entry('1', 'Path of Exile 2', 'Steam', 8460, 1, true),
    entry('2', 'Crusader Kings III', 'Steam', 1290, 3, true),
    entry('3', 'Black Desert Online', 'PC', 1140, 1),
    entry('4', 'Final Fantasy XIV', 'PC', 0, 40),
    entry('5', 'Guild Wars 2', 'PC'),
    entry('6', 'RuneLite', 'PC'),
  ],
};
let settings: Settings = {
  theme: 'normal',
  closeToTray: true, minimizeOnLaunch: true, autostart: false, autostartAvailable: true,
  version: '1.5.0', shortcut: 'Ctrl + Alt + N', shortcutActive: true,
};

function weather(): Weather {
  const start = new Date().getHours();
  return {
    fetchedAt: Date.now(),
    stale: false,
    current: { temperature: 9.4, feelsLike: 5.1, humidity: 58, precipitation: 0, code: 1, isDay: start > 7 && start < 17, windSpeed: 38, windDirection: 345, windGusts: 74 },
    hours: Array.from({ length: 25 }, (_, i) => {
      const hour = (start + i) % 24;
      return {
        time: `${day(start + i >= 24 ? 1 : 0)}T${pad(hour)}:00`,
        temperature: 8.5 + 4.5 * Math.cos(((hour - 15) / 24) * 2 * Math.PI),
        rainChance: hour >= 13 && hour <= 18 ? 20 + (hour - 13) * 9 : 5,
      };
    }),
    days: [1, 3, 61, 2, 0, 45].map((code, i) => ({
      date: day(i), code, min: 4 + (i % 3), max: 11 + (i % 4), rain: code === 61 ? 7.2 : 0,
      rainChance: code === 61 ? 80 : 10, gusts: i ? 35 : 74, uv: 1.4,
      sunrise: `${day(i)}T08:12`, sunset: `${day(i)}T17:08`,
    })),
  };
}

function playtime(): Playtime {
  const today = (new Date().getDay() + 6) % 7;
  const days: Playtime['days'] = {};
  const hours = [[1.5, 0], [0, 2.2], [1, 0.7], [0, 0], [2.5, 1], [3, 2.4], [1.2, 3]];
  for (let i = 0; i <= today + 7; i++) {
    const [poe, bdo] = hours[(((today - i) % 7) + 7) % 7];
    days[day(-i)] = { ...(poe && { '1': poe * 3600 }), ...(bdo && { '3': bdo * 3600 }), ...(i % 4 === 1 && { '4': 2400 }) };
  }
  return { days, names: { '1': 'Path of Exile 2', '3': 'Black Desert Online', '4': 'Final Fantasy XIV' }, running: [] };
}

const security: Security = {
  checking: false,
  error: null,
  result: {
    checkedAt: Date.now() - 600000,
    count: 645,
    electron: { version: '45.8.2', latest: '45.8.4', outdated: true, supported: true, latestMajor: 45 },
    findings: [
      { id: 'a', ghsa: 'GHSA-xxxx-xxxx-xxx2', cve: 'CVE-0000-00001', name: 'exemple-moteur', version: '2.1.0', fixed: '2.1.3', runtime: true, title: 'Exemple de faille dans une bibliothèque embarquée', severity: 'high', score: 8.1 },
      { id: 'b', ghsa: 'GHSA-xxxx-xxxx-xxx3', cve: 'CVE-0000-00002', name: 'exemple-outil', version: '1.5.0', fixed: '1.4.2', runtime: false, title: 'Exemple de faille dans un outil de compilation', severity: 'moderate', score: 5.3 },
      { id: 'c', ghsa: 'GHSA-xxxx-xxxx-xxx4', cve: null, name: 'exemple-outil', version: '1.5.0', fixed: null, runtime: false, title: 'Autre exemple, sans correctif publié', severity: 'low', score: null },
    ],
  },
};
const never = () => () => undefined;

const update = (change: (e: Entry) => Entry) => {
  library = { ...library, games: library.games.map(change) };
  return Promise.resolve(library);
};

export const demoBridge: Bridge = {
  theme: 'normal',
  weather: async () => weather(),
  processes: async () => [
    { name: 'chrome', count: 24, memory: 2.9 * GB },
    { name: 'Discord', count: 6, memory: 0.7 * GB },
    { name: 'steamwebhelper', count: 7, memory: 0.6 * GB },
  ],
  onSystem(listener) {
    const send = () => {
      const snapshot: SystemSnapshot = {
        cpu: { name: 'Processeur fictif', load: 14 + Math.round(Math.random() * 12), threads: 8 },
        memory: { total: 16 * GB, used: 7.4 * GB },
        gpu: { name: 'Carte fictive', load: 22, used: 1.9 * GB, total: 12 * GB, temperature: 47 },
        disks: [{ name: 'C:', total: 1000 * GB, used: 640 * GB }],
        uptime: 4 * 3600 + 720,
      };
      listener(snapshot);
    };
    send();
    const timer = setInterval(send, 2000);
    return () => clearInterval(timer);
  },
  library: async () => library,
  scan: async () => library,
  launch: async () => library,
  pickGames: async () => ({ added: 0, library }),
  addFiles: async () => ({ added: 0, library }),
  toggleFavorite: (id) => update((e) => (e.id === id ? { ...e, favorite: !e.favorite } : e)),
  pickCover: async () => library,
  removeGame: async (id) => {
    library = { ...library, games: library.games.filter((e) => e.id !== id), hiddenCount: library.hiddenCount + 1 };
    return library;
  },
  restoreHidden: async () => library,
  playtime: async () => playtime(),
  onPlaytime: never,
  security: async () => security,
  checkSecurity: async () => security,
  onSecurity: never,
  openAdvisory: async () => undefined,
  onOpenTab: never,
  programs: async () => ({
    removed: [],
    programs: [
      ['Atelier Photo', '12.4', 'Studio Exemple', 3.4, '2025-02-11'], ['Bloc-notes Plus', '8.7', 'Exemple Libre', 0.02, '2024-09-30'], ['Éditeur vidéo', '20.1', 'Studio Exemple', 6.8, '2025-11-02'],
      ['Lecteur multimédia', '3.0.21', 'Exemple Libre', 0.18, '2023-05-17'], ['Outil de clavier', '1.9', 'Marque Exemple', 0.42, null], ['Suite bureautique', '26.2', 'Exemple Libre', 1.6, '2026-08-20'], ['Vieux jeu de course', '1.0', 'Jeux Exemple', 41.5, '2022-12-26'],
    ].map(([name, version, publisher, gb, installed], i) => ({ id: `p${i}`, name: String(name), version: String(version), publisher: String(publisher), size: Number(gb) * GB, installed: installed as string | null, hasIcon: false, canUninstall: i !== 4 })),
  }),
  uninstall: async () => false,
  openWindowsApps: async () => undefined,
  scanCleanup: async () => ({
    temp: [
      { id: 'temp', name: 'Fichiers temporaires', detail: "Restes d'installations et de programmes, inutilisés depuis au moins 2 jours", checked: true, size: 4.7 * GB },
      { id: 'rapports', name: 'Rapports de plantage', detail: 'Enregistrés par Windows quand un programme se ferme brutalement', checked: true, size: 0.6 * GB },
      { id: 'shaders', name: 'Cache graphique ancien', detail: 'Inutilisé depuis 30 jours. Un vieux jeu relancé peut saccader un peu, le temps de le recréer', checked: false, size: 1.9 * GB },
      { id: 'corbeille', name: 'Corbeille', detail: 'Tout son contenu sera perdu, y compris les dossiers que Nemausa y a mis', checked: false, size: 0 },
    ],
    forgotten: [
      { id: 'a', name: 'AncienneMessagerie', place: 'Roaming', size: 1.3 * GB, modified: Date.now() - 420 * 86400000, saves: false, from: null },
      { id: 'b', name: 'PetitJeuIndé', place: 'LocalLow', size: 0.24 * GB, modified: Date.now() - 800 * 86400000, saves: true, from: null },
      { id: 'c', name: 'LecteurAudio', place: 'Local', size: 0.09 * GB, modified: Date.now() - 3 * 86400000, saves: false, from: 'Lecteur Audio' },
    ],
  }),
  cleanTemp: async () => null,
  trashForgotten: async () => null,
  showForgotten: async () => undefined,
  update: async () => ({ status: 'ready', version: '1.5.1' }),
  checkUpdate: async () => ({ status: 'ready', version: '1.5.1' }),
  installUpdate: async () => undefined,
  onUpdate: never,
  settings: async () => settings,
  updateSettings: async (change) => (settings = { ...settings, ...change }),
};
