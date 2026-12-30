'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path').win32;
const { powershellJson, asArray } = require('./powershell');

const LIST_SCRIPT = `
$keys = 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
$apps = @(Get-ItemProperty $keys | Where-Object { $_.DisplayName } | ForEach-Object { [pscustomobject]@{
  key="$($_.PSPath)"; child="$($_.PSChildName)"; name="$($_.DisplayName)"; version="$($_.DisplayVersion)"; publisher="$($_.Publisher)"
  size=[double]"0$($_.EstimatedSize)"; date="$($_.InstallDate)"; command="$($_.UninstallString)"; icon="$($_.DisplayIcon)"; dir="$($_.InstallLocation)"
  msi=($_.WindowsInstaller -eq 1); system=(($_.SystemComponent -eq 1) -or [bool]$_.ParentKeyName -or [bool]$_.ReleaseType) } })
$store = @(Get-AppxPackage | ForEach-Object { "$($_.Name)" })
$running = @(Get-Process | ForEach-Object { $_.ProcessName } | Sort-Object -Unique)
ConvertTo-Json -Compress -Depth 4 ([pscustomobject]@{ apps=$apps; store=$store; running=$running })`;

const START_SCRIPT = `
$p = @{ FilePath = $env:NEMAUSA_FILE; ErrorAction = 'Stop' }
if ($env:NEMAUSA_ARGS) { $p.ArgumentList = $env:NEMAUSA_ARGS }
try { Start-Process @p; ConvertTo-Json 'ok' } catch { ConvertTo-Json 'refus' }`;

const expand = (text, env) => text.replace(/%([^%]+)%/g, (all, name) => env[name] ?? all);

/** Sépare « programme » et « arguments » d'une commande de désinstallation du registre. */
function parseCommand(command, { env = process.env, exists = fs.existsSync } = {}) {
  const text = expand(command, env).trim();
  const quoted = /^"([^"]+)"\s*(.*)$/s.exec(text);
  let file = quoted?.[1];
  let args = quoted?.[2] ?? '';
  if (!file) {
    // Sans guillemets, un chemin avec des espaces est ambigu : on retient le premier qui existe.
    for (const match of text.matchAll(/\.exe(?=\s|$)/gi)) {
      const candidate = text.slice(0, match.index + 4);
      if (!path.isAbsolute(candidate) || exists(candidate)) {
        file = candidate;
        args = text.slice(match.index + 4).trim();
        break;
      }
    }
  }
  if (!file || !/\.exe$/i.test(file)) return null;
  if (/^(msiexec|rundll32)\.exe$/i.test(file)) file = path.join(env.SystemRoot ?? 'C:\\Windows', 'System32', file);
  // Ni chemin réseau, ni programme cherché au hasard des dossiers.
  if (file.startsWith('\\\\') || !path.isAbsolute(file) || !exists(file)) return null;
  return { file, args };
}

function uninstallerOf(app, options = {}) {
  const env = options.env ?? process.env;
  if (app.msi && /^\{[0-9A-F-]{36}\}$/i.test(app.child)) {
    return { file: path.join(env.SystemRoot ?? 'C:\\Windows', 'System32', 'msiexec.exe'), args: `/x${app.child}` };
  }
  return app.command ? parseCommand(app.command, options) : null;
}

const iconFile = (icon) => icon.replace(/^"|"$/g, '').replace(/"?,\s*-?\d+$/, '');

/** Garde ce que Windows montre dans « Applications installées », sans les composants ni les mises à jour. */
function toPrograms(apps, options = {}) {
  const seen = new Set();
  return asArray(apps)
    .filter((app) => !app.system && (app.command || app.msi) && !/^nemausa\b/i.test(app.name))
    .filter((app) => {
      const key = `${app.name}|${app.version}`.toLowerCase();
      return seen.has(key) ? false : seen.add(key);
    })
    .map((app) => ({
      id: `prog:${crypto.createHash('sha1').update(app.key).digest('hex').slice(0, 16)}`,
      name: app.name.trim(),
      version: app.version,
      publisher: app.publisher,
      size: app.size * 1024,
      installed: /^\d{8}$/.test(app.date) ? `${app.date.slice(0, 4)}-${app.date.slice(4, 6)}-${app.date.slice(6)}` : null,
      icon: iconFile(app.icon),
      uninstaller: uninstallerOf(app, options),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

/** Tout ce qui est installé ou en cours, y compris les composants : sert à ne pas croire un dossier oublié. */
async function readInstalled() {
  if (process.platform !== 'win32') return { apps: [], store: [], running: [] };
  const raw = await powershellJson(LIST_SCRIPT, 60000);
  return { apps: asArray(raw?.apps), store: asArray(raw?.store), running: asArray(raw?.running) };
}

/** Ouvre le désinstalleur du programme ; Windows demande lui-même les droits d'administrateur si besoin. */
async function startUninstaller({ file, args }) {
  const result = await powershellJson(START_SCRIPT, 120000, { NEMAUSA_FILE: file, NEMAUSA_ARGS: args });
  if (result !== 'ok') throw new Error('Désinstallation annulée, ou refusée par Windows.');
}

module.exports = { readInstalled, toPrograms, parseCommand, uninstallerOf, startUninstaller };
