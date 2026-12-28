// PLL, F2L and own algorithms in the real app, and whether all of it is still there after reopening.
// Usage: node tools/check-desktop-own.ts <empty folder> [exe]
import assert from 'node:assert/strict';
import { cpSync } from 'node:fs';
import { EXE, startApp } from './desktop.ts';
import { algorithmMenu, openPage, useOwnAlgorithms } from './use-own.ts';

const [folder, exe = EXE] = process.argv.slice(2);
let app = await startApp(folder, exe);
app.page.setDefaultTimeout(6000);
console.log((await useOwnAlgorithms(app.page)).join('\n'));

const own = (page = app.page) => page.locator('.algorithm-row', { hasText: 'dded by you' });
const toOwn = async () => {
  await openPage(app.page, 'F2L');
  await app.page.locator('.slots button', { hasText: 'BL' }).click();
  await app.page.locator('.case-row .open').filter({ hasText: /^F2L 17/ }).click();
  await algorithmMenu(app.page);
};
await toOwn();
assert.equal(await own().locator('small').innerText(), 'Main, added by you');
const text = await own().locator('.moves').innerText();
await app.page.keyboard.press('Escape');
await app.close();

app = await startApp(folder, exe);
await toOwn();
assert.equal(await own().locator('.moves').innerText(), text);
await app.page.keyboard.press('Escape');
await openPage(app.page, 'OLL');
await app.page.locator('.case-row .open').filter({ hasText: /^OLL 44/ }).click();
assert.match(await app.page.locator('.case-title p').innerText(), /your algorithm$/);
console.log('ok    own algorithms and stars are there after reopening');

await toOwn();
await own().getByRole('button', { name: 'Delete' }).click();
await app.page.keyboard.press('Escape');
await app.close();
app = await startApp(folder, exe);
await toOwn();
assert.equal(await own().count(), 0);
await app.page.locator('.algorithm-row.deleted').getByRole('button', { name: 'Undo' }).click();
assert.equal(await own().locator('.moves').innerText(), text);
await app.page.keyboard.press('Escape');
await app.close();
app = await startApp(folder, exe);
await toOwn();
assert.equal(await own().locator('.moves').innerText(), text);
assert.equal(await own().locator('small').innerText(), 'Main, added by you');
assert.equal(await app.page.locator('.algorithm-row.deleted').count(), 0);
console.log('ok    a deletion can be undone after reopening, star included');
await app.page.keyboard.press('Escape');
await app.close();

// Data written by the app from step 1, if there is any to try.
if (process.argv[4]) {
  const copy = `${folder}-from-step-1`;
  cpSync(process.argv[4], copy, { recursive: true, filter: (f) => !f.endsWith('web') });
  app = await startApp(copy, exe);
  assert.equal(await app.page.locator('.case-row .known[aria-pressed=true]').count(), 3);
  assert.equal(await app.page.locator('.group-head .name').first().innerText(), 'Punkte "é" & co');
  await app.close();
  console.log('ok    data from the step 1 app opens unchanged');
}
process.exit(0);
