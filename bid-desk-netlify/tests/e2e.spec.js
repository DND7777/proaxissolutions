// End-to-end: a business owner finds a live tender, records documents, fills all four forms,
// hands the bid in, and manages their data. Runs against tests/serve.mjs (mock eTenders data, real CSP).
import { test, expect } from '@playwright/test';

const watchErrors = (page) => {
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  return errors;
};
const inDays = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const pdf = (name) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') });

test('public pages load cleanly', async ({ page }) => {
  const errors = watchErrors(page);
  for (const path of ['/', '/privacy.html', '/terms.html']) {
    await page.goto(path);
    await expect(page.locator('h1')).toBeVisible();
  }
  const res = await page.goto('/no-such-page');
  expect(res.status()).toBe(404);
  await expect(page.locator('h1')).toHaveText('Page not found');
  // the browser logs the 404 status of the page itself; nothing else may error
  expect(errors.filter((e) => !/status of 404/.test(e))).toEqual([]);
});

test('find a tender, prepare the bid, hand it in, manage data', async ({ page }) => {
  const errors = watchErrors(page);

  // 1. live tenders
  await page.goto('/app/');
  await expect(page.locator('h1')).toHaveText('Open tenders');
  const rows = page.locator('#tender-results tbody tr');
  await expect(rows.first()).toBeVisible();
  await expect(page.locator('#tender-results .count')).toContainText('open tender');

  // province filter narrows the list
  const province = (await rows.first().locator('td[data-label="Province"]').innerText()).trim();
  await page.selectOption('#f-province', province);
  await expect(page).toHaveURL(new RegExp('province='));
  await expect(rows.first()).toBeVisible();
  for (const cell of await page.locator('#tender-results td[data-label="Province"]').allInnerTexts()) expect(cell.trim()).toBe(province);
  await page.selectOption('#f-province', '');

  // 2. company details and categories
  await page.click('a[href="#documents?focus=categories"]');
  await expect(page.locator('h1')).toHaveText('Your documents');
  await page.fill('#c-name', 'Test Trading (Pty) Ltd');
  await page.fill('#c-reg', '2024/123456/07');
  await page.fill('#c-csd', 'MAAA123');
  await page.fill('#c-taxPin', 'PIN123');
  await page.fill('#c-contact', 'T Tester');
  await page.fill('#c-phone', '010 000 0000');
  await page.fill('#c-email', 'tester@example.com');
  await page.click('#company button[type=submit]');
  await expect(page.locator('#company-help')).toContainText('CSD number looks wrong');
  await page.fill('#c-csd', 'MAAA1234567');
  await page.fill('#c-phone', 'call me');
  await page.click('#company button[type=submit]');
  await expect(page.locator('#company-help')).toContainText('phone number looks wrong');
  await page.fill('#c-phone', '010 000 0000');
  await page.selectOption('#c-province', province === 'National' ? 'Gauteng' : province);
  for (const box of await page.locator('#categories input[type=checkbox]').all()) await box.check();
  await page.click('#company button[type=submit]');
  await expect(page.locator('#toast')).toContainText('Company details saved');

  // 3. documents: record all six, with validity dates where needed
  for (const id of ['cipc', 'csd', 'tax', 'bbbee', 'bank', 'ids']) {
    await page.locator(`[data-upload="${id}"]`).setInputFiles(pdf(`${id}.pdf`));
    await expect(page.locator(`tr[data-doc="${id}"] .file`)).toContainText(`${id}.pdf`);
    const exp = page.locator(`#exp-${id}`);
    if (await exp.count()) { await exp.fill(inDays(90)); await exp.dispatchEvent('change'); }
  }
  await expect(page.locator('.state--missing, .state--nodate, .state--expired')).toHaveCount(0);

  // 4. open a tender and start a bid
  await page.click('[data-nav="tenders"]');
  await expect(page.locator('h1')).toHaveText('Tenders that fit');
  await page.locator('#tender-results tbody tr').first().locator('a.row-title').click();
  await expect(page.locator('#start-bid')).toBeVisible();
  await expect(page.locator('.titleblock')).toContainText('Closes');
  await page.click('#start-bid');
  await expect(page).toHaveURL(/#bid\//);
  await expect(page.locator('.progress__fig')).toContainText('6 of 10');

  // 5. the four forms
  await page.click('[data-open="sbd1"]');
  await page.check('#panel-sbd1 input[name=confirm]');
  await page.click('#panel-sbd1 button[type=submit]');
  await expect(page.locator('#toast')).toContainText('SBD 1 saved');

  await page.click('[data-open="sbd4"]');
  await page.click('#panel-sbd4 label[for="state-y"]');
  await page.check('#panel-sbd4 input[name=declare]');
  await page.click('#panel-sbd4 button[type=submit]');
  await expect(page.locator('#panel-sbd4 .help')).toContainText('give the details');
  await page.fill('#sbd4-details', 'Director is a part-time municipal councillor.');
  await page.click('#panel-sbd4 button[type=submit]');
  await expect(page.locator('#toast')).toContainText('SBD 4 saved');

  await page.click('[data-open="sbd61"]');
  await page.locator('#panel-sbd61 input[name=claim]').first().check();
  await expect(page.locator('#panel-sbd61 output')).toHaveText('10 of 20');
  await page.click('#panel-sbd61 [data-add-row]');
  await page.fill('#g-l-4', 'Located in the municipality');
  await page.fill('#g-p-4', '5');
  await page.click('#panel-sbd61 button[type=submit]');
  await expect(page.locator('#panel-sbd61 .help')).toContainText('allows 20');
  await page.click('#panel-sbd61 [data-del-row="4"]');
  await page.click('#panel-sbd61 button[type=submit]');
  await expect(page.locator('#toast')).toContainText('SBD 6.1 saved');

  await page.click('[data-open="price"]');
  await page.fill('#i-d-0', 'Laptop, 14 inch');
  await page.fill('#i-q-0', '10');
  await page.fill('#i-p-0', '12500');
  await page.click('#panel-price [data-add-row]');
  await expect(page.locator('#i-d-1')).toBeFocused();
  await expect(page.locator('#i-d-0')).toHaveValue('Laptop, 14 inch');
  await page.fill('#i-d-1', 'Installation');
  await page.fill('#i-q-1', '1');
  await page.fill('#i-p-1', '0');
  await page.click('#panel-price button[type=submit]');
  await expect(page.locator('#panel-price .help')).toContainText('unit price above R 0');
  await page.fill('#i-p-1', '2500,50');
  await expect(page.locator('#panel-price [data-sum="inc"]')).toContainText('146');
  await page.click('#panel-price button[type=submit]');
  await expect(page.locator('#toast')).toContainText('SBD 3.1 saved');

  // 6. ready, hand in, outcome
  await expect(page.locator('.progress__fig')).toContainText('10 of 10');
  await expect(page.locator('.pack')).toContainText('Laptop, 14 inch');
  await page.click('#submit-bid');
  await expect(page.locator('.progress__state')).toContainText('Submitted');
  await page.click('[data-outcome="won"]');
  await expect(page.locator('.progress__state')).toContainText('Awarded');

  // 7. survives a reload
  await page.reload();
  await expect(page.locator('.progress__state')).toContainText('Awarded');
  await page.click('[data-nav="bids"]');
  await expect(page.locator('#view tbody tr')).toHaveCount(1);
  await expect(page.locator('#bid-count')).toHaveText('(1)');

  // 8. export, then delete
  await page.click('[data-nav="account"]');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#export')]);
  expect(download.suggestedFilename()).toMatch(/^bid-desk-\d{4}-\d{2}-\d{2}\.json$/);
  const saved = JSON.parse(await (await download.createReadStream()).toArray().then((c) => Buffer.concat(c).toString('utf8')));
  expect(Object.keys(saved.bids)).toHaveLength(1);
  expect(saved.company.csd).toBe('MAAA1234567');

  await page.click('#clear');
  await page.click('#clear-yes');
  await expect(page.locator('#toast')).toContainText('deleted');
  await expect(page.locator('#bid-count')).toHaveText('');

  // 9. import brings it back
  await page.locator('#import').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(saved)) });
  await expect(page.locator('#toast')).toContainText('Imported: 1 bid');
  await page.locator('#import').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"version":1}') });
  await expect(page.locator('#import-help')).toContainText('not a Bid Desk export');

  expect(errors).toEqual([]);
});

test('unknown tender id shows a clear message', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/app/#tender/ocds-9t57fa-0');
  await expect(page.locator('h1')).toHaveText('Not found');
  await expect(page.locator('#view')).toContainText('closed or is no longer listed');
  // the 404 from the API is expected; nothing else may error
  expect(errors.filter((e) => !/404/.test(e))).toEqual([]);
});
