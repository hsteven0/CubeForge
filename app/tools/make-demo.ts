// Makes one HTML file with all cube styles that works without internet. Usage: node tools/make-demo.ts <file>
import { readFileSync, writeFileSync } from 'node:fs';
import { build } from 'vite';

export async function makeDemo(): Promise<string> {
  const made = await build({ configFile: false, logLevel: 'error', build: { write: false, minify: true, target: 'es2022', lib: { entry: 'tools/demo/demo.ts', formats: ['iife'], name: 'demo_' } } });
  const script = ((Array.isArray(made) ? made[0] : made) as { output: { code: string }[] }).output[0].code;
  const tokens = readFileSync('src/theme/tokens.css', 'utf8').match(/^:root[^{]*\{[^]*?\n\}/gm)!.join('\n');
  return readFileSync('tools/demo/demo.html', 'utf8').replace('/*TOKENS*/', () => tokens).replace('/*SCRIPT*/', () => script.replaceAll('</script', '<\\/script'));
}
if (process.argv[1].endsWith('make-demo.ts')) writeFileSync(process.argv[2], await makeDemo());
