// Collects the licenses of everything that ends up in the app into public/licenses/other-software.txt.
// Usage: node tools/make-notices.ts, after adding or updating a package
import { execFileSync } from 'node:child_process'; import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'; import { join } from 'node:path';
interface Part { name: string; version: string; license: string; folder: string }
const env = { ...process.env, CARGO_HOME: join(process.cwd(), '.cargo-home') };
const cargo = (...args: string[]) => execFileSync('cargo', args, { cwd: 'src-tauri', env, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] });
// Only what is built into the Windows program, so nothing that is only needed for building.
const used = new Set(cargo('tree', '--target', 'x86_64-pc-windows-msvc', '-e', 'normal,no-proc-macro', '--prefix', 'none', '--format', '{p}', '--offline').split('\n').map((l) => l.trim().split(' ').slice(0, 2).join(' ')).filter(Boolean));
const rust: Part[] = JSON.parse(cargo('metadata', '--format-version', '1', '--offline', '--filter-platform', 'x86_64-pc-windows-msvc')).packages.filter((p: any) => used.has(`${p.name} v${p.version}`) && p.name !== 'cubeforge').map((p: any) => ({ name: p.name, version: p.version, license: p.license ?? 'see below', folder: join(p.manifest_path, '..') }));
const npm: Part[] = Object.entries(JSON.parse(readFileSync('package-lock.json', 'utf8')).packages as Record<string, any>).filter(([path, p]) => path && !p.dev && !p.optional).map(([path, p]) => ({ name: path.replace(/^.*node_modules\//, ''), version: p.version, license: p.license ?? JSON.parse(readFileSync(join(path, 'package.json'), 'utf8')).license, folder: path }));
const texts = new Map<string, string[]>(); const without: string[] = [];
const all = [...npm, ...rust].sort((a, b) => a.name.localeCompare(b.name));
for (const p of all) {
  const files = readdirSync(p.folder).filter((f) => /^(licen[sc]e|copying|copyright|notice|unlicense)/i.test(f) && !/\.(rs|js|ts|toml)$/i.test(f)); let found = false;
  for (const f of files) { const path = join(p.folder, f); let text = ''; try { text = readFileSync(path, 'utf8').replace(/\r/g, '').trim(); } catch { continue; } if (!text) continue; found = true; texts.set(text, [...(texts.get(text) ?? []), `${p.name} ${p.version}`]); }
  if (!found) without.push(`${p.name} ${p.version} (${p.license})`);
}
const line = '-'.repeat(100);
// Code that was copied into the app and changed, so it's in no list of packages.
const algSpeed = ['', line, 'For algSpeed by trangium, which rates the solutions on the Cross page. It was translated to TypeScript and changed: src/cross/algSpeed.ts', '', readFileSync('tools/algSpeed-LICENSE.txt', 'utf8').replace(/\r/g, '').trim(), ''];
// The setup file is a program too, with parts of NSIS and a plugin inside. Building it once brings both here.
const tools = 'src-tauri/target/.tauri'; const nsis = readdirSync(tools).find((f) => f.startsWith('NSIS-3'))!; const plugin = readdirSync(join(tools, 'NSIS-plugins')).find((f) => f.startsWith('nsis_tauri_utils'))!; const clean = (path: string) => readFileSync(path, 'utf8').replace(/\r/g, '').trim();
const setup = ['', line, 'The setup file for Windows', '', `It is made with ${nsis.replace('-', ' ')} (zlib/libpng license) and has its plugin ${plugin.replace('-', ' ')} by the Tauri Programme inside (Apache-2.0 OR MIT).`, 'Its script and texts are a changed copy of the ones in the Tauri bundler (Apache-2.0 OR MIT). The changed parts are marked with "CubeForge:".', "It also brings Microsoft's own WebView2 installer, unchanged, for computers without WebView2.", '', line, 'For NSIS:', '', clean(join(tools, nsis, 'COPYING')), '', line, `For the plugin ${plugin.replace('-', ' ')} and the script:`, '', clean(join(tools, 'NSIS-plugins', plugin, 'LICENSE_MIT')), ''];
writeFileSync('public/licenses/other-software.txt', [`CubeForge is made with the software below. Thank you to everyone who wrote it.`, 'The source code of each part is on crates.io or npmjs.com, under its name. None of the ones in this list were changed.', '', ...all.map((p) => `${p.name} ${p.version} (${p.license})`), '', ...(without.length ? ['These come without a license file of their own. Their license is the one named above:', ...without, ''] : []), ...[...texts].flatMap(([text, names]) => [line, `For ${names.join(', ')}:`, '', text, '']), ...algSpeed, ...setup].join('\n'));
console.log(`${npm.length} npm packages, ${rust.length} Rust packages, ${texts.size} different texts, ${without.length} without a file`); console.log([...new Set(all.map((p) => p.license))].join('\n'));
if (!existsSync('public/licenses/smart-cube.txt')) throw new Error('smart-cube.txt is missing');
