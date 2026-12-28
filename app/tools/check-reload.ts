// Looks at every picture Chrome draws while the website reloads on a slow connection. None may be in the other theme or white.
// Usage: node tools/check-reload.ts <website folder>
import { chromium } from 'playwright-core';
import { serveSite } from './serve-site.ts';

const site = await serveSite(process.argv[2], 4390);
const browser = await chromium.launch({ channel: 'chrome' });
const reader = await browser.newPage();
/** The color of three empty spots of the page. */
const spots = (image: string) => reader.evaluate(async (data) => {
  const i = new Image(); i.src = `data:image/png;base64,${data}`; await i.decode();
  const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d')!; g.drawImage(i, 0, 0);
  return [[300, 8], [48, 420], [600, i.height - 6]].map(([x, y]) => [...g.getImageData(x, y, 1, 1).data.slice(0, 3)].join());
}, image);
for (const [theme, device, expected] of [['light', 'dark', '198,203,211'], ['dark', 'light', '0,0,0'], ['system', 'light', '198,203,211'], ['system', 'dark', '0,0,0']] as const) {
  const context = await browser.newContext({ viewport: { width: 1100, height: 700 }, colorScheme: device }); const page = await context.newPage();
  await page.goto(site.url); await page.locator('.case-row').first().waitFor();
  await page.locator('.sidebar button', { hasText: 'Settings' }).click(); await page.getByRole('tab', { name: 'Appearance' }).click();
  await page.getByRole('button', { name: { light: 'Light', dark: 'Dark', system: 'Same as your device' }[theme], exact: true }).click(); await page.waitForTimeout(300);
  const cdp = await context.newCDPSession(page); const pictures: string[] = [];
  cdp.on('Page.screencastFrame', (e) => { pictures.push(e.data); void cdp.send('Page.screencastFrameAck', { sessionId: e.sessionId }); });
  await cdp.send('Network.enable'); await cdp.send('Network.setCacheDisabled', { cacheDisabled: true }); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 60, downloadThroughput: 400e3, uploadThroughput: 400e3 });
  await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
  await page.reload(); await page.locator('.case-row').first().waitFor(); await page.waitForTimeout(500);
  const seen = new Set<string>(); for (const p of pictures) for (const s of await spots(p)) seen.add(s);
  const isRight = [...seen].every((s) => s === expected) && pictures.length > 1; if (!isRight) process.exitCode = 1;
  console.log(`${isRight ? 'ok ' : 'WRONG'} ${theme} on a ${device} device: ${pictures.length} pictures, colors ${[...seen].join(' and ')}`);
  await context.close();
}
await browser.close(); site.close(); process.exit();
