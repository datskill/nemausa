// Choisit la version à publier : celle de package.json si elle est nouvelle, sinon le correctif suivant.
// Ne donne rien si le dernier commit est déjà publié.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');

/** @param {string} current version de package.json @param {string[]} published versions déjà publiées */
function nextVersion(current, published) {
  const parse = (v) => v.split('.').map(Number);
  const compare = (a, b) => parse(a).reduce((r, n, i) => r || n - parse(b)[i], 0);
  const latest = published.filter((v) => /^\d+\.\d+\.\d+$/.test(v)).sort(compare).pop();
  if (!latest || compare(current, latest) > 0) return current;
  const [major, minor, patch] = parse(latest);
  return `${major}.${minor}.${patch + 1}`;
}

if (require.main === module) {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).split('\n').filter(Boolean);
  if (git('tag', '--points-at', 'HEAD', '--list', 'v*').length) {
    console.log('Ce commit est déjà publié.');
  } else {
    const version = nextVersion(require('../package.json').version, git('tag', '--list', 'v*').map((t) => t.slice(1)));
    for (const file of ['package.json', 'package-lock.json']) {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      data.version = version;
      if (data.packages) data.packages[''].version = version;
      fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
    }
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `version=${version}\n`);
    console.log(`Version à publier : ${version}`);
  }
}

module.exports = { nextVersion };
