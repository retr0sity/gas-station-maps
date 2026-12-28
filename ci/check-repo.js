// Finds mistakes that no other test sees. Run from anywhere: node ci/check-repo.js
// Problems that are known and not fixed yet are listed in ci/known-problems.txt, one per line.
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
process.chdir(path.join(__dirname, '..'));

const files = execFileSync('git', ['-c', `safe.directory=${process.cwd().replaceAll('\\', '/')}`, 'ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8', maxBuffer: 1e8 })
  .split('\0').filter((f) => f && fs.existsSync(f) && fs.statSync(f).isFile());
const names = new Set(files);
for (const file of files)
  for (let dir = path.posix.dirname(file); dir !== '.'; dir = path.posix.dirname(dir)) names.add(dir);

const secrets = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'a private key'],
  [/\bgh[pousr]_[A-Za-z0-9]{36,}|\bgithub_pat_\w{50,}/, 'a GitHub token'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'an AWS key'],
  [/\bAIza[\w-]{35}/, 'a Google key'],
];
const problems = [];

for (const file of files) {
  if (/(^|\/)(node_modules|vendor)\//.test(file)) continue; // code of others
  const report = (text) => problems.push(`${file}: ${text}`);
  if (fs.statSync(file).size > 50 * 1024 * 1024) report('is larger than 50 MB');
  if (/(^|\/)\.env$|\.(pem|key|keystore|jks|p12)$/i.test(file)) report('looks like a file with secrets');

  const bytes = fs.readFileSync(file);
  if (bytes.subarray(0, 8000).includes(0)) continue; // not a text file
  let text = bytes.toString('utf8');
  if (/^(<<<<<<< |>>>>>>> )/m.test(text)) report('contains an unresolved merge conflict');
  for (const [pattern, name] of secrets) if (pattern.test(text)) report(`contains ${name}`);

  // Links to files of this repository. Upper and lower case count, as they do on the web server.
  let links = [];
  if (/\.html?$/i.test(file)) {
    text = text.replace(/<!--[\s\S]*?-->/g, '').replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/gi, '$1');
    links = [...text.matchAll(/\s(?:href|src)\s*=\s*["']([^"']*)["']/gi)].map((m) => m[1]);
  } else if (/\.md$/i.test(file)) {
    text = text.replace(/```[\s\S]*?```|`[^`\n]*`/g, '');
    links = [...text.matchAll(/\]\(\s*<?([^)\s>]+)/g)].map((m) => m[1]);
  }
  for (const link of new Set(links)) {
    if (!link || /^([a-z][a-z0-9+.-]*:|\/|#)/i.test(link)) continue;
    let target = link.split(/[?#]/)[0];
    try { target = decodeURIComponent(target); } catch { /* keep it as written */ }
    target = path.posix.join(path.posix.dirname(file), target).replace(/\/$/, '');
    if (target !== '.' && !names.has(target)) report(`links to ${link}, which does not exist`);
  }
}

const list = 'ci/known-problems.txt';
const known = fs.existsSync(list) ? fs.readFileSync(list, 'utf8').split(/\r?\n/).filter((l) => l && !l.startsWith('#')) : [];
const fresh = problems.filter((p) => !known.includes(p));
for (const line of known) {
  if (problems.includes(line)) console.log(`known: ${line}`);
  else fresh.push(`${list}: "${line}" is solved, remove it from the list`);
}
for (const text of fresh) console.log(process.env.GITHUB_ACTIONS ? `::error::${text}` : text);
console.log(fresh.length ? `${fresh.length} problem(s)` : `OK: ${files.length} files`);
process.exit(fresh.length ? 1 : 0);
