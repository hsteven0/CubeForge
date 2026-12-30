// Searches everything that would go on GitHub for personal data. It reads .gitignore itself, so it needs no git.
// With COPY_TO=<folder> it also copies exactly those files there, to try whether the app can be built from them.
// Usage: node tools/check-private.ts [JSON list of texts from the real data to look for] [folder to search instead, like an unpacked setup]
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs'; import { userInfo } from 'node:os'; import { join, relative } from 'node:path';
const [list, other] = process.argv.slice(2); const root = other ?? join(process.cwd(), '..');
/** The few kinds of rules our files use: names, *.kind, folder/, /from the top, and ! for an exception. */
const rules = (folder: string) => { const f = join(folder, '.gitignore'); return !existsSync(f) || other ? [] : readFileSync(f, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((l) => { const no = l.startsWith('!'); let t = no ? l.slice(1) : l; const dir = t.endsWith('/'); if (dir) t = t.slice(0, -1); const top = t.includes('/'); t = t.replace(/^\//, ''); return { folder, no, dir, top, match: new RegExp(`^${t.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '\0').replace(/\*/g, '[^/]*').replace(/\?/g, '[^/]').replace(/\0/g, '.*')}$`, 'i') }; }); };
// Git's own folder isn't one of the files. It is the only thing that is left out without a rule.
const files: string[] = []; const ignored: string[] = [];
(function walk(folder: string, known: ReturnType<typeof rules>) {
  const all = [...known, ...rules(folder)];
  for (const e of readdirSync(folder, { withFileTypes: true })) { const path = join(folder, e.name); let out = false; for (const r of all) if ((!r.dir || e.isDirectory()) && r.match.test(r.top ? relative(r.folder, path).replaceAll('\\', '/') : e.name)) out = !r.no; if (e.name === '.git') continue; if (out) { ignored.push(relative(root, path)); continue; } if (e.isDirectory()) walk(path, all); else files.push(path); }
})(root, []);
const user = userInfo().username; const wanted: [string, RegExp][] = [
  ['a path with a Windows user name', new RegExp(`[\\\\/]Users[\\\\/]+(?!(?:A|B|Public|name|you)[\\\\/])[A-Za-z0-9._-]+|\\b${user}\\b`, 'gi')], ['an email address', /[\w.+-]+@[\w-]+\.(?:com|net|org|de|io|edu)\b/gi], ['a Bluetooth address', /\b(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}\b/gi],
  ['a key or password', /(?:api[_-]?key|secret|password|token)\s*[:=]\s*['"][^'"]{8,}/gi], ['a real data folder', /B:[\\/]+Roaming/gi],
];
if (list) { const real = JSON.parse(readFileSync(list, 'utf8')) as string[]; if (real.length) wanted.push(['something from the real data', new RegExp(real.map((r) => r.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g')]); }
const found = new Map<string, Map<string, Set<string>>>();
for (const f of files) { if (statSync(f).size > 4e8) continue; const bytes = readFileSync(f); for (const text of [bytes.toString('latin1'), ...(other || /\.(exe|dll)$/.test(f) ? [bytes.toString('utf16le')] : [])]) for (const [what, r] of wanted) for (const m of text.matchAll(r)) { const at = found.get(what) ?? new Map(); found.set(what, at); const name = relative(root, f).replaceAll('\\', '/'); at.set(name, (at.get(name) ?? new Set()).add(what === 'something from the real data' ? '(not shown)' : m[0].slice(0, 90))); } }
console.log(`${files.length} files would be uploaded, ${(files.reduce((n, f) => n + statSync(f).size, 0) / 1e6).toFixed(1)} MB. Left out: ${ignored.join(', ').replaceAll('\\', '/')}`);
for (const [what, at] of found) { console.log(`\n${what}: in ${at.size} files`); for (const [f, t] of at) console.log(`   ${f}: ${[...t].slice(0, 6).join(' | ')}${t.size > 6 ? ` and ${t.size - 6} more` : ''}`); }
if (!found.size) console.log('ok    nothing personal in them'); if (process.env.COPY_TO) for (const f of files) { const to = join(process.env.COPY_TO, relative(root, f)); mkdirSync(join(to, '..'), { recursive: true }); copyFileSync(f, to); }
const odd = files.filter((f) => /\.(db|sqlite|log|csv|env|jsonl|png|jpe?g|txt|bin)$/i.test(f)); console.log(`\nWorth a look by hand: ${odd.map((f) => relative(root, f).replaceAll('\\', '/')).join(', ')}`);
