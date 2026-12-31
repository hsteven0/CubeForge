// The same few actions in Chrome, Edge and the installed Firefox. Each has a new, empty profile that is deleted afterwards.
import './exit-code.ts';
import { spawn } from 'node:child_process'; import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { chromium } from 'playwright-core';
export interface Tab { goto(url: string): Promise<void>; /** Runs in the page. It can wait for something. */ js<T = unknown>(code: string): Promise<T>; down(key: string): Promise<void>; up(key: string): Promise<void>; picture(path: string): Promise<void>; /** Presses at the first point, moves along the others and lets go. With `finger` it's a touch, only in Chrome. */ drag(points: readonly (readonly [x: number, y: number])[], finger?: boolean): Promise<void>; close(): Promise<void>; problems: string[] }
export interface AnyBrowser { name: string; tab(): Promise<Tab>; close(): Promise<void> }
const SIZE = { width: 1280, height: 760 };
const KEYS: Record<string, string> = { Space: ' ', Enter: '\uE007', ArrowRight: '\uE014', Escape: '\uE00C' };
export async function openBrowser(name: 'chrome' | 'msedge' | 'firefox', phone = false): Promise<AnyBrowser> {
  if (name !== 'firefox') {
    const b = await chromium.launch({ channel: name }); const c = await b.newContext(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } : { viewport: SIZE, acceptDownloads: true });
    return { name, close: () => b.close(), async tab() { const p = await c.newPage(); const problems: string[] = []; p.on('pageerror', (e) => problems.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); }); p.on('request', (r) => { if (!r.url().startsWith('http://localhost:') && !/^(blob|data):/.test(r.url())) problems.push(`asked ${r.url()}`); });
      return { problems, goto: async (url) => void (await p.goto(url)), js: (code) => p.evaluate(code) as never, down: (k) => p.keyboard.down(k), up: (k) => p.keyboard.up(k), picture: async (path) => void (await p.screenshot({ path })), close: () => p.close(),
        async drag(points, finger) {
          const [[x, y], ...way] = points;
          if (!finger) { await p.mouse.move(x, y); await p.mouse.down(); for (const [a, b] of way) { await p.mouse.move(a, b); await p.waitForTimeout(12); } await p.mouse.up(); return; }
          const cdp = await c.newCDPSession(p); const touch = (type: string, at: readonly (readonly [number, number])[]) => cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: at.map(([a, b]) => ({ x: a, y: b })) });
          await touch('touchStart', [[x, y]]); for (const at of way) { await touch('touchMove', [at]); await p.waitForTimeout(12); } await touch('touchEnd', []); await cdp.detach();
        } }; } };
  }
  const profile = mkdtempSync(join(tmpdir(), 'cubeforge-firefox-')); const port = 9700 + Math.floor(Math.random() * 200);
  writeFileSync(join(profile, 'user.js'), ['browser.shell.checkDefaultBrowser', 'datareporting.policy.dataSubmissionEnabled', 'app.update.enabled', 'browser.startup.homepage_override.mstone'].map((k) => `user_pref("${k}", ${k.endsWith('mstone') ? '"ignore"' : 'false'});`).concat(
    // Files go into the profile, and not into the Downloads folder of whoever runs this.
    'user_pref("browser.download.folderList", 2);', `user_pref("browser.download.dir", ${JSON.stringify(profile)});`).join('\n'));
  const child = spawn('C:/Program Files/Mozilla Firefox/firefox.exe', ['--headless', '--no-remote', '--profile', profile, `--remote-debugging-port=${port}`, 'about:blank'], { stdio: 'ignore' });
  let socket: WebSocket | null = null; for (let i = 0; !socket && i < 100; i++) { await new Promise((r) => setTimeout(r, 200)); socket = await new Promise<WebSocket | null>((r) => { const s = new WebSocket(`ws://127.0.0.1:${port}/session`); s.onopen = () => r(s); s.onerror = () => r(null); }); }
  if (!socket) throw new Error('Firefox did not start.');
  let id = 0; const waiting = new Map<number, { ok: (v: any) => void; no: (e: Error) => void }>(); const listeners: ((m: any) => void)[] = [];
  socket.onmessage = ({ data }) => { const m = JSON.parse(String(data)); if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); if (m.type === 'error') w?.no(new Error(m.message)); else w?.ok(m.result); } else listeners.forEach((l) => l(m)); };
  const send = <T = any>(method: string, params: object) => new Promise<T>((ok, no) => { waiting.set(++id, { ok, no }); socket!.send(JSON.stringify({ id, method, params })); });
  await send('session.new', { capabilities: {} }); await send('session.subscribe', { events: ['log.entryAdded', 'network.beforeRequestSent'] });
  return {
    name,
    async close() { await send('browser.close', {}).catch(() => {}); await new Promise((r) => { child.once('exit', r); setTimeout(r, 5000); }); if (child.exitCode === null) child.kill(); await new Promise((r) => setTimeout(r, 500)); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); },
    async tab() {
      const { context } = await send('browsingContext.create', { type: 'tab' }); await send('browsingContext.setViewport', { context, viewport: SIZE }).catch(() => {}); const problems: string[] = [];
      listeners.push((m) => { const at = m.params?.source?.context ?? m.params?.context; if (at !== context) return; if (m.method === 'log.entryAdded' && m.params.level === 'error') problems.push(m.params.text); if (m.method === 'network.beforeRequestSent' && !/^(http:\/\/localhost:|blob:|data:|about:)/.test(m.params.request.url)) problems.push(`asked ${m.params.request.url}`); });
      const key = (type: string, k: string) => send('input.performActions', { context, actions: [{ type: 'key', id: 'keys', actions: [{ type, value: KEYS[k] ?? k }] }] }).then(() => {});
      return {
        problems, goto: async (url) => void (await send('browsingContext.navigate', { context, url, wait: 'complete' })), down: (k) => key('keyDown', k), up: (k) => key('keyUp', k),
        async js(code) { const r = await send('script.evaluate', { target: { context }, awaitPromise: true, expression: `(async () => JSON.stringify(await (${code})) ?? 'null')()` }); if (r.type === 'exception') throw new Error(r.exceptionDetails.text); return JSON.parse(r.result.value); },
        async picture(path) { const { data } = await send('browsingContext.captureScreenshot', { context }); writeFileSync(path, Buffer.from(data, 'base64')); },
        drag: ([[x, y], ...way]) => send('input.performActions', { context, actions: [{ type: 'pointer', id: 'mouse', parameters: { pointerType: 'mouse' }, actions: [{ type: 'pointerMove', x: Math.round(x), y: Math.round(y) }, { type: 'pointerDown', button: 0 }, ...way.map(([a, b]) => ({ type: 'pointerMove', x: Math.round(a), y: Math.round(b), duration: 16 })), { type: 'pointerUp', button: 0 }] }] }).then(() => {}),
        close: () => send('browsingContext.close', { context }).then(() => {}),
      };
    },
  };
}
