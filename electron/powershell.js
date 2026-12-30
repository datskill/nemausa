'use strict';
const { execFile } = require('node:child_process');

/**
 * Exécute un script PowerShell fixe et renvoie son JSON (UTF-8, pour garder les accents).
 * Les valeurs variables passent par `env`, jamais dans le texte du script.
 */
function powershellJson(script, timeout = 20000, env = {}) {
  const full = `$ErrorActionPreference='SilentlyContinue';$ProgressPreference='SilentlyContinue';[Console]::OutputEncoding=[Text.Encoding]::UTF8;${script}`;
  const encoded = Buffer.from(full, 'utf16le').toString('base64');
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
      { windowsHide: true, timeout, env: { ...process.env, ...env }, maxBuffer: 16 * 1024 * 1024 },
      (error, stdout) => {
        const text = String(stdout || '').replace(/^\uFEFF/, '').trim();
        if (!text) return error ? reject(error) : resolve(null);
        try {
          resolve(JSON.parse(text));
        } catch (e) {
          reject(e);
        }
      },
    );
  });
}

/** ConvertTo-Json renvoie un objet seul au lieu d'un tableau à un élément. */
const asArray = (value) => (value == null ? [] : Array.isArray(value) ? value : [value]);

module.exports = { powershellJson, asArray };
