// Makes the setup files. The app has to be built with every version, because it has its version inside.
// Usage: node tools/make-setup.ts <folder> [version for a test] [name for a test product, which can never touch the real data]
// Without a version it's the real one, from package.json.
import { execFileSync } from 'node:child_process'; import { copyFileSync, mkdirSync, readFileSync, statSync, utimesSync, writeFileSync } from 'node:fs'; import { join } from 'node:path';
const [out, version, product] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const before = readFileSync('package.json', 'utf8'); const real = JSON.parse(before).version as string; const now = version || real;
const config: Record<string, unknown> = {}; if (product) Object.assign(config, { productName: product, identifier: 'io.github.hsteven0.cubeforge.test' });
const run = (...args: string[]) => execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'lowprio.ps1', 'npx', 'tauri', ...args], { stdio: 'inherit' });
try {
  if (version) writeFileSync('package.json', before.replace(`"version": "${real}"`, `"version": "${version}"`));
  // Cargo doesn't notice a new version in package.json, and the program would keep the old one in its details.
  const today = new Date(); utimesSync('src-tauri/build.rs', today, today); utimesSync('src-tauri/tauri.conf.json', today, today);
  if (Object.keys(config).length) { writeFileSync('src-tauri/target/test-setup.json', JSON.stringify(config)); run('build', '--config', 'src-tauri/target/test-setup.json'); } else run('build');
  const inside = execFileSync('powershell', ['-NoProfile', '-Command', "(Get-Item 'src-tauri/target/release/CubeForge.exe').VersionInfo.ProductVersion"], { encoding: 'utf8' }).trim(); if (inside !== now) throw new Error(`The program says ${inside} instead of ${now}`);
  const name = `${product ?? 'CubeForge'}_${now}_x64-setup.exe`; copyFileSync(join('src-tauri/target/release/bundle/nsis', name), join(out, name)); console.log(`${join(out, name)}: ${(statSync(join(out, name)).size / 1e6).toFixed(1)} MB`);
} finally { writeFileSync('package.json', before); }
