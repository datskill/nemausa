'use strict';

/** Lit le format VDF de Valve (libraryfolders.vdf, appmanifest_*.acf, localconfig.vdf). */
function parseVdf(text) {
  const tokens = /"((?:\\.|[^"\\])*)"|([{}])|\/\/[^\n]*/g;
  const root = {};
  const stack = [root];
  let key = null;
  let match;
  while ((match = tokens.exec(text))) {
    const top = stack[stack.length - 1];
    if (match[2] === '{') {
      const child = {};
      if (key !== null) top[key] = child;
      stack.push(child);
      key = null;
    } else if (match[2] === '}') {
      if (stack.length > 1) stack.pop();
      key = null;
    } else if (match[1] !== undefined) {
      const value = match[1].replace(/\\(.)/g, (_, c) => (c === 'n' ? '\n' : c === 't' ? '\t' : c));
      if (key === null) key = value;
      else {
        top[key] = value;
        key = null;
      }
    }
  }
  return root;
}

/** Accès insensible à la casse : Steam écrit « Apps » ou « apps » selon les versions. */
function dig(node, ...path) {
  let current = node;
  for (const part of path) {
    if (!current || typeof current !== 'object') return undefined;
    const key = Object.keys(current).find((k) => k.toLowerCase() === part.toLowerCase());
    current = key === undefined ? undefined : current[key];
  }
  return current;
}

module.exports = { parseVdf, dig };
