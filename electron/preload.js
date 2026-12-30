'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const call = (channel) => (...args) => ipcRenderer.invoke(channel, ...args);

const listen = (channel) => (listener) => {
  const handler = (_event, value) => listener(value);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.off(channel, handler);
};

const THEME = '--nemausa-theme=';

contextBridge.exposeInMainWorld('nemausa', {
  theme: process.argv.find((arg) => arg.startsWith(THEME))?.slice(THEME.length) ?? 'normal',
  weather: call('weather:get'),
  processes: call('system:processes'),
  onSystem: listen('system:tick'),
  library: call('hub:list'),
  scan: call('hub:scan'),
  launch: call('hub:launch'),
  pickGames: call('hub:pick'),
  addFiles: (files) => ipcRenderer.invoke('hub:add', files.map((file) => webUtils.getPathForFile(file))),
  toggleFavorite: call('hub:favorite'),
  pickCover: call('hub:cover'),
  removeGame: call('hub:remove'),
  restoreHidden: call('hub:restore'),
  playtime: call('playtime:get'),
  onPlaytime: listen('playtime:changed'),
  security: call('security:get'),
  checkSecurity: call('security:check'),
  onSecurity: listen('security:changed'),
  openAdvisory: call('security:open'),
  onOpenTab: listen('app:tab'),
  programs: call('programs:list'),
  uninstall: call('programs:uninstall'),
  openWindowsApps: call('programs:windows'),
  scanCleanup: call('cleanup:scan'),
  cleanTemp: call('cleanup:temp'),
  trashForgotten: call('cleanup:trash'),
  showForgotten: call('cleanup:show'),
  update: call('update:get'),
  checkUpdate: call('update:check'),
  installUpdate: call('update:install'),
  onUpdate: listen('update:changed'),
  settings: call('settings:get'),
  updateSettings: call('settings:set'),
});
