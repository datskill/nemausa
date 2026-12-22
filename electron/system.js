'use strict';
const os = require('node:os');
const fs = require('node:fs/promises');
const { execFile } = require('node:child_process');
const { powershellJson, asArray } = require('./powershell');

const DISKS_EVERY = 30000;

const cpuTimes = () =>
  os.cpus().reduce(
    (sum, { times }) => {
      const total = times.user + times.nice + times.sys + times.idle + times.irq;
      return { total: sum.total + total, idle: sum.idle + times.idle };
    },
    { total: 0, idle: 0 },
  );

/** « AMD Ryzen 7 7700X 8-Core Processor » devient « Ryzen 7 7700X ». */
const cpuName = (model = 'Processeur') =>
  model
    .replace(/\s+\d+-Core Processor.*$/, '')
    .replace(/\((R|TM)\)| CPU @.*$/g, '')
    .replace(/^(AMD|Intel) (Core )?/, '')
    .trim();

const withTimeout = (promise, ms) =>
  Promise.race([promise, new Promise((_, no) => setTimeout(() => no(new Error('délai')), ms))]);

async function readDisks(platform = process.platform) {
  const roots =
    platform === 'win32'
      ? [...'CDEFGHIJKLMNOPQRSTUVWXYZ'].map((letter) => `${letter}:\\`)
      : ['/'];
  const disks = await Promise.all(
    roots.map(async (root) => {
      try {
        const s = await withTimeout(fs.statfs(root), 2000);
        const total = s.blocks * s.bsize;
        return total ? { name: root.replace('\\', ''), total, used: total - s.bfree * s.bsize } : null;
      } catch {
        return null; // lecteur absent, vide ou réseau injoignable
      }
    }),
  );
  return disks.filter(Boolean);
}

function parseNvidia(stdout) {
  const [name, load, used, total, temperature] = stdout.trim().split('\n')[0].split(',').map((v) => v.trim());
  if (!name || !Number.isFinite(Number(load))) return null;
  const MiB = 1024 * 1024;
  return {
    name: name.replace(/^NVIDIA (GeForce )?/, ''),
    load: Number(load),
    used: Number(used) * MiB,
    total: Number(total) * MiB,
    temperature: Number(temperature),
  };
}

const readGpu = () =>
  new Promise((resolve) => {
    execFile(
      'nvidia-smi',
      ['--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu', '--format=csv,noheader,nounits'],
      { windowsHide: true, timeout: 4000 },
      (error, stdout) => resolve(error ? null : parseNvidia(stdout)),
    );
  });

class SystemMonitor {
  constructor() {
    this.previous = cpuTimes();
    this.disks = [];
    this.disksAt = 0;
    this.gpuFailures = 0;
  }

  async read() {
    const now = cpuTimes();
    const total = now.total - this.previous.total;
    const idle = now.idle - this.previous.idle;
    this.previous = now;

    if (Date.now() - this.disksAt > DISKS_EVERY) {
      this.disksAt = Date.now();
      this.disks = await readDisks();
    }
    // Sans carte NVIDIA, inutile de réessayer toutes les deux secondes.
    const gpu = this.gpuFailures < 3 ? await readGpu() : null;
    this.gpuFailures = gpu ? 0 : this.gpuFailures + 1;

    return {
      cpu: {
        name: cpuName(os.cpus()[0]?.model),
        load: total > 0 ? Math.round((1 - idle / total) * 100) : 0,
        threads: os.cpus().length,
      },
      memory: { total: os.totalmem(), used: os.totalmem() - os.freemem() },
      gpu,
      disks: this.disks,
      uptime: os.uptime(),
    };
  }
}

/** Applications qui occupent le plus de mémoire, processus regroupés par nom. */
async function topProcesses() {
  if (process.platform !== 'win32') return [];
  const rows = await powershellJson(
    `ConvertTo-Json -Compress @(Get-Process | Group-Object ProcessName | ForEach-Object { [pscustomobject]@{ name=$_.Name; count=$_.Count; memory=[double]($_.Group | Measure-Object WorkingSet64 -Sum).Sum } } | Sort-Object memory -Descending | Select-Object -First 8)`,
  );
  return asArray(rows);
}

module.exports = { SystemMonitor, cpuName, topProcesses, parseNvidia, readDisks };
