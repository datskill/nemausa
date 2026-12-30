export interface WeatherDay {
  date: string;
  code: number;
  min: number;
  max: number;
  rain: number;
  rainChance: number;
  gusts: number;
  uv: number;
  sunrise: string;
  sunset: string;
}
export interface WeatherHour {
  time: string;
  temperature: number;
  rainChance: number;
}
export interface Weather {
  fetchedAt: number;
  stale: boolean;
  current: {
    temperature: number;
    feelsLike: number;
    humidity: number;
    precipitation: number;
    code: number;
    isDay: boolean;
    windSpeed: number;
    windDirection: number;
    windGusts: number;
  };
  hours: WeatherHour[];
  days: WeatherDay[];
}
export interface SystemSnapshot {
  cpu: { name: string; load: number; threads: number };
  memory: { total: number; used: number };
  gpu: { name: string; load: number; used: number; total: number; temperature: number } | null;
  disks: { name: string; total: number; used: number }[];
  uptime: number;
}
export interface ProcessGroup {
  name: string;
  count: number;
  memory: number;
}
export interface Entry {
  id: string;
  name: string;
  source: string;
  minutes: number;
  running: boolean;
  lastPlayed: number;
  favorite: boolean;
  hasCover: boolean;
  coverVersion: number;
}
export interface Library {
  scanned: boolean;
  launchers: Entry[];
  games: Entry[];
  hiddenCount: number;
}
export type ThemeName = 'normal' | 'noel';
export interface Settings {
  theme: ThemeName;
  closeToTray: boolean;
  minimizeOnLaunch: boolean;
  autostart: boolean;
  autostartAvailable: boolean;
  version: string;
  shortcut: string;
  shortcutActive: boolean;
}

export interface Playtime {
  /** Secondes par jour (AAAA-MM-JJ) puis par jeu. */
  days: Record<string, Record<string, number>>;
  names: Record<string, string>;
  running: string[];
}
export type Severity = 'critical' | 'high' | 'moderate' | 'low';
export interface Finding {
  id: string;
  ghsa: string | null;
  cve: string | null;
  name: string;
  version: string;
  fixed: string | null;
  runtime: boolean;
  title: string;
  severity: Severity;
  score: number | null;
}
export interface Security {
  checking: boolean;
  error: string | null;
  result: {
    checkedAt: number;
    count: number;
    findings: Finding[];
    electron: { version: string; latest: string; outdated: boolean; supported: boolean; latestMajor: number };
  } | null;
}
export interface Update {
  status: 'disabled' | 'idle' | 'checking' | 'current' | 'downloading' | 'ready' | 'error';
  version: string | null;
}
export interface Program {
  id: string;
  name: string;
  version: string;
  publisher: string;
  /** Octets, 0 si le programme ne l'indique pas. */
  size: number;
  installed: string | null;
  hasIcon: boolean;
  canUninstall: boolean;
}
export interface TempCategory {
  id: string;
  name: string;
  detail: string;
  checked: boolean;
  size: number;
}
export interface ForgottenFolder {
  id: string;
  name: string;
  place: string;
  size: number;
  modified: number;
  saves: boolean;
  /** Programme désinstallé depuis Nemausa qui a laissé ce dossier. */
  from: string | null;
}
export type Tab = 'jeux' | 'temps' | 'nettoyage' | 'securite';

/** API exposée par electron/preload.js. */
export interface Bridge {
  /** Thème enregistré au moment de l'ouverture de la fenêtre. */
  theme: ThemeName;
  weather(force?: boolean): Promise<Weather>;
  processes(): Promise<ProcessGroup[]>;
  onSystem(listener: (snapshot: SystemSnapshot) => void): () => void;
  library(): Promise<Library>;
  scan(): Promise<Library>;
  launch(id: string): Promise<Library>;
  pickGames(): Promise<{ added: number; library: Library }>;
  addFiles(files: File[]): Promise<{ added: number; library: Library }>;
  toggleFavorite(id: string): Promise<Library>;
  pickCover(id: string): Promise<Library>;
  removeGame(id: string): Promise<Library>;
  restoreHidden(): Promise<Library>;
  playtime(): Promise<Playtime>;
  onPlaytime(listener: (playtime: Playtime) => void): () => void;
  security(): Promise<Security>;
  checkSecurity(): Promise<Security>;
  onSecurity(listener: (security: Security) => void): () => void;
  openAdvisory(ghsa: string): Promise<void>;
  onOpenTab(listener: (tab: Tab) => void): () => void;
  programs(): Promise<{ programs: Program[]; removed: string[] }>;
  /** Faux si la personne a annulé. */
  uninstall(id: string): Promise<boolean>;
  openWindowsApps(): Promise<void>;
  scanCleanup(): Promise<{ temp: TempCategory[]; forgotten: ForgottenFolder[] }>;
  /** Null si la personne a annulé. */
  cleanTemp(ids: string[]): Promise<{ freed: number; kept: number } | null>;
  trashForgotten(ids: string[]): Promise<{ moved: number; size: number; failed: number; forgotten: ForgottenFolder[] } | null>;
  showForgotten(id: string): Promise<void>;
  update(): Promise<Update>;
  checkUpdate(): Promise<Update>;
  installUpdate(): Promise<void>;
  onUpdate(listener: (update: Update) => void): () => void;
  settings(): Promise<Settings>;
  updateSettings(change: Partial<Settings>): Promise<Settings>;
}

declare global {
  interface Window {
    nemausa?: Bridge;
  }
}

/** Ouverte dans un simple navigateur (`ng serve`), l'interface tourne sur des données fictives. */
export const isDemo = !window.nemausa;
export const bridge: Promise<Bridge> = window.nemausa
  ? Promise.resolve(window.nemausa)
  : import('./demo').then((m) => m.demoBridge);

/** Retire le préfixe technique qu'Electron ajoute aux erreurs du processus principal. */
export const errorMessage = (error: unknown): string =>
  (error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
