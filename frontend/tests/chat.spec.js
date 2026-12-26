const { test, expect } = require('@playwright/test');
const admin = { Authorization: 'Bearer e2e' };
let chat;

// A fresh shipment and phone per test, so an earlier STOP cannot affect it.
test.beforeEach(async ({ request, page }) => {
  const awb = `E2E-${Date.now()}`;
  await request.post('/api/admin/mock-ndr', { headers: admin, data: { ndr_id: awb, awb, reason_code: 'COD_NOT_READY', phone: String(Date.now()).slice(-10) } });
  chat = (await (await request.get('/api/admin/chats', { headers: admin })).json()).chats.find(c => c.awb === awb).id;
  await page.goto(`/chat?id=${chat}`);
});
const sent = async (request, text) => (await (await request.get(`/api/chat/${chat}`)).json()).log.filter(m => m.from === 'customer' && m.text === text).length;

test('repeated presses store one message', async ({ page, request }) => {
  const input = page.getByLabel('Message', { exact: true });
  await input.fill('hello');
  for (let i = 0; i < 3; i++) await input.press('Enter');
  await expect(input).toHaveValue('');
  expect(await sent(request, 'hello')).toBe(1);
});
test('lost response survives reload', async ({ page, request }) => {
  let drop = true;
  await page.route(`**/api/chat/${chat}`, async route => {
    if (route.request().method() !== 'POST' || !drop) return route.continue();
    drop = false;
    await route.fetch();
    await route.abort();
  });
  const input = page.getByLabel('Message', { exact: true });
  await input.fill('prepaid');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByText('Checking status')).toBeVisible();
  await page.reload();
  await expect(input).toHaveValue('', { timeout: 10000 });
  expect(await sent(request, 'prepaid')).toBe(1);
});
test('STOP needs two taps and is confirmed', async ({ page }) => {
  await page.getByRole('button', { name: 'Stop messages (STOP)' }).click();
  await page.getByRole('button', { name: 'Tap again to stop messages' }).click();
  await expect(page.getByRole('button', { name: 'Messages stopped' })).toBeDisabled();
});
