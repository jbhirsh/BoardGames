import { test, expect } from './fixtures';

// The content security policy in vercel.json must block nothing the
// pages use. The rules page is the hardest: pdf.js's worker and WebAssembly, pictures and the chat.

test('the home and rules pages run under the content security policy, with nothing blocked', async ({ page }) => {
  await page.addInitScript(() => {
    const blocked: string[] = [];
    Object.assign(window, { blocked });
    document.addEventListener('securitypolicyviolation', (e) => {
      blocked.push(`${e.effectiveDirective} ${e.blockedURI}`);
    });
  });
  const blocked = () => page.evaluate(() => (window as unknown as { blocked: string[] }).blocked);

  const response = await page.goto('/');
  expect(response!.headers()['content-security-policy']).toContain("default-src 'self'");
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  expect(await blocked()).toEqual([]);

  await page.goto('/rules/azul');
  // The rulebook's own words, so the worker has read the PDF.
  const reader = page.getByRole('region', { name: 'Azul rules' });
  await expect(reader.getByText('Factory').first()).toBeAttached({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Ask AI' }).click();
  await expect(page.getByPlaceholder('Ask a question')).toBeVisible();
  expect(await blocked()).toEqual([]);
});
