import { readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

const migrationDirectory = 'supabase/migrations';
const baseRef = process.argv[2] || 'HEAD';
const migrationRoot = resolve(migrationDirectory);
const files = readdirSync(migrationRoot)
  .filter((name) => name.endsWith('.sql'))
  .sort();

const errors = [];
const versionsToFiles = new Map();
for (const name of files) {
  const separator = name.indexOf('_');
  if (separator < 1) {
    errors.push(`${name}: expected a version prefix followed by an underscore`);
    continue;
  }
  const version = name.slice(0, separator);
  const matches = versionsToFiles.get(version) || [];
  matches.push(name);
  versionsToFiles.set(version, matches);
}

for (const [version, names] of versionsToFiles) {
  if (names.length > 1) errors.push(`duplicate version ${version}: ${names.join(', ')}`);
}

let baseFiles;
try {
  baseFiles = new Set(execFileSync('git', ['ls-tree', '-r', '--name-only', baseRef, '--', migrationDirectory], { encoding: 'utf8' })
    .split(/\r?\n/)
    .filter(Boolean));
} catch (error) {
  console.error(`Could not read migration baseline "${baseRef}" from Git.`);
  process.exit(2);
}

const newFiles = files.filter((name) => !baseFiles.has(`${migrationDirectory}/${name}`));
for (const name of newFiles) {
  const version = name.slice(0, name.indexOf('_'));
  if (!/^\d{14}$/.test(version)) {
    errors.push(`${name}: new migrations must use a 14-digit timestamp prefix (YYYYMMDDHHMMSS)`);
  }
}

if (errors.length) {
  console.error('Supabase migration validation failed:');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log(`Validated ${files.length} Supabase migrations; versions are unique and ${newFiles.length} new migration(s) use timestamp prefixes.`);
