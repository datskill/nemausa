'use strict';

function parse(version) {
  const m = /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?/.exec(version);
  return m && { numbers: [m[1], m[2] ?? 0, m[3] ?? 0].map(Number), pre: m[4] ? m[4].split('.') : [] };
}

/** Ordre semver ; NaN si une version est illisible. */
function compare(a, b) {
  const [x, y] = [parse(a), parse(b)];
  if (!x || !y) return NaN;
  for (let i = 0; i < 3; i++) if (x.numbers[i] !== y.numbers[i]) return x.numbers[i] - y.numbers[i];
  if (!x.pre.length || !y.pre.length) return y.pre.length - x.pre.length;
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const [p, q] = [x.pre[i], y.pre[i]];
    if (p === q) continue;
    if (p === undefined) return -1;
    if (q === undefined) return 1;
    const [np, nq] = [/^\d+$/.test(p), /^\d+$/.test(q)];
    if (np && nq) return Number(p) - Number(q);
    if (np !== nq) return np ? -1 : 1;
    return p < q ? -1 : 1;
  }
  return 0;
}

const TESTS = { '<': (c) => c < 0, '<=': (c) => c <= 0, '>': (c) => c > 0, '>=': (c) => c >= 0, '=': (c) => c === 0 };

/**
 * La version est-elle dans une plage d'alerte (« >=1.0.0 <1.2.3 || =2.0.0 ») ?
 * Dans le doute, la réponse est oui : mieux vaut une alerte de trop qu'une faille passée sous silence.
 */
function isAffected(version, range) {
  return range.split('||').some((part) => {
    const text = part.replace(/,/g, ' ').trim();
    if (text === '*' || text === '') return true;
    const comparators = [...text.matchAll(/(<=|>=|<|>|=)?\s*(v?\d[^\s]*)/g)];
    if (!comparators.length) return true;
    return comparators.every(([, op, bound]) => {
      const order = compare(version, bound);
      return Number.isNaN(order) || TESTS[op ?? '='](order);
    });
  });
}

module.exports = { compare, isAffected };
