'use strict';
const { compare, isAffected } = require('./versions');

const NPM = 'https://registry.npmjs.org';
const OSV = 'https://api.osv.dev/v1/vulns';
const GHSA = /GHSA(-[23456789cfghjmpqrvwx]{4}){3}/;
const LEVELS = ['critical', 'high', 'moderate', 'low'];

async function json(fetch, url, options = {}) {
  const response = await fetch(url, { signal: AbortSignal.timeout(20000), ...options });
  if (!response.ok) throw new Error(`${new URL(url).host} a répondu ${response.status}`);
  return response.json();
}

/** Numéro CVE et première version corrigée. Sans réponse d'OSV, l'alerte reste affichée sans ces détails. */
async function details(fetch, ghsa, name, version, fallback) {
  try {
    const vuln = await json(fetch, `${OSV}/${ghsa}`);
    const fixes = (vuln.affected ?? [])
      .filter((a) => a.package?.ecosystem === 'npm' && a.package.name === name)
      .flatMap((a) => a.ranges ?? [])
      .flatMap((r) => r.events ?? [])
      .map((e) => e.fixed)
      .filter((fixed) => fixed && compare(fixed, version) > 0)
      .sort(compare);
    return { cve: (vuln.aliases ?? []).find((a) => a.startsWith('CVE-')) ?? null, fixed: fixes[0] ?? fallback };
  } catch {
    return { cve: null, fixed: fallback };
  }
}

/** Première version corrigée déduite de la plage d'alerte : « >=4.0.0 <4.17.21 » donne 4.17.21. */
function fixedFromRange(version, range) {
  const part = range.split('||').find((p) => isAffected(version, p));
  return /<\s*(\d\S*)/.exec(part ?? '')?.[1] ?? null;
}

/** Les failles de Chromium et Node se corrigent par les mises à jour d'Electron : on vérifie donc aussi son retard. */
function electronStatus(version, tags) {
  const major = Number(version.split('.')[0]);
  const latestMajor = Number(String(tags.latest).split('.')[0]);
  const latest = tags[`${major}-x-y`] ?? version;
  return {
    version,
    latest,
    outdated: compare(version, latest) < 0,
    // Electron maintient ses trois dernières versions majeures.
    supported: major > latestMajor - 3,
    latestMajor,
  };
}

/** Compare les bibliothèques aux alertes npm (base GitHub Advisory, celle de `npm audit`). */
async function checkLibraries({ fetch, inventory, electronVersion, previous = [], now = Date.now() }) {
  if (!inventory?.length) throw new Error('La liste des bibliothèques est absente. Relance « npm start ».');
  const libraries = inventory.map((l) => (l.name === 'electron' ? { ...l, version: electronVersion } : l));
  const versions = {};
  for (const l of libraries) (versions[l.name] ??= new Set()).add(l.version);

  const [advisories, tags] = await Promise.all([
    json(fetch, `${NPM}/-/npm/v1/security/advisories/bulk`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(Object.entries(versions).map(([name, set]) => [name, [...set]]))),
    }),
    json(fetch, `${NPM}/-/package/electron/dist-tags`),
  ]);

  const matches = libraries.flatMap((library) =>
    (advisories[library.name] ?? [])
      .filter((a) => isAffected(library.version, a.vulnerable_versions))
      .map((a) => ({ library, advisory: a, ghsa: GHSA.exec(a.url)?.[0] ?? null })),
  );
  const findings = await Promise.all(
    matches.map(async ({ library, advisory, ghsa }) => {
      const id = `${ghsa ?? advisory.id}:${library.name}@${library.version}`;
      const fallback = fixedFromRange(library.version, advisory.vulnerable_versions);
      // Un numéro CVE ne change pas : inutile de le redemander chaque jour.
      const known = previous.find((f) => f.id === id && f.cve);
      return {
        id,
        ghsa,
        name: library.name,
        version: library.version,
        runtime: library.runtime,
        title: advisory.title,
        severity: LEVELS.includes(advisory.severity) ? advisory.severity : 'moderate',
        score: advisory.cvss?.score || null,
        ...(known
          ? { cve: known.cve, fixed: known.fixed }
          : ghsa
            ? await details(fetch, ghsa, library.name, library.version, fallback)
            : { cve: null, fixed: fallback }),
      };
    }),
  );
  findings.sort((a, b) => LEVELS.indexOf(a.severity) - LEVELS.indexOf(b.severity) || (b.score ?? 0) - (a.score ?? 0) || a.name.localeCompare(b.name));
  return { checkedAt: now, count: libraries.length, findings, electron: electronStatus(electronVersion, tags) };
}

/** Alertes jamais signalées qui méritent une notification : l'app elle-même, ou un outil en gravité critique. */
const worthNotifying = (findings, seen) => findings.filter((f) => !seen.includes(f.id) && (f.runtime || f.severity === 'critical'));

module.exports = { checkLibraries, electronStatus, worthNotifying };
