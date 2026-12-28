// Turns the MySQL files prathriadb_*.sql into data.sql for D1. The passwords are hashed on the way.
import { readFileSync, writeFileSync } from 'node:fs';
import { hashPassword } from './src/password.js';

const here = (file) => new URL(file, import.meta.url);

/** The rows of an INSERT statement as arrays of texts, numbers and nulls. */
export function readRows(sql) {
  const rows = [];
  for (const [, values] of sql.matchAll(/^INSERT INTO `\w+` VALUES (.*);\r?$/gm)) {
    let row = null;
    for (const [token, text] of values.matchAll(/'((?:[^'\\]|\\.|'')*)'|[(),]|[^(),']+/g)) {
      if (token === '(' && !row) row = [];
      else if (token === ')') { rows.push(row); row = null; }
      else if (token === ',') continue;
      else if (text !== undefined) row.push(text.replace(/\\(.)|''/g, (_, c) => (c === undefined ? "'" : { n: '\n', r: '\r', t: '\t', 0: '' }[c] ?? c)));
      else if (token === 'NULL') row.push(null);
      else if (Number.isFinite(Number(token))) row.push(Number(token));
      else throw new Error(`Cannot read ${token}`);
    }
  }
  return rows;
}

const write = (value) => (value === null ? 'NULL' : typeof value === 'number' ? String(value) : `'${value.replaceAll("'", "''")}'`);

const out = [readFileSync(here('schema.sql'), 'utf8')];
for (const table of ['users', 'gasstations', 'pricedata', 'orders']) {
  const rows = readRows(readFileSync(here(`../prathriadb_${table}.sql`), 'utf8'));
  if (rows.length === 0 || rows.some((r) => r.length !== rows[0].length)) throw new Error(`Cannot read the rows of ${table}`);
  if (table === 'users') for (const row of rows) row[1] = await hashPassword(row[1]);
  // In parts, because D1 does not accept very long statements
  for (let i = 0; i < rows.length; i += 50) out.push(`INSERT INTO ${table} VALUES\n${rows.slice(i, i + 50).map((r) => `(${r.map(write).join(',')})`).join(',\n')};\n`);
  console.log(`${table}: ${rows.length} rows`);
}
writeFileSync(here('data.sql'), out.join('\n'));
