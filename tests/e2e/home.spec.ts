import { expect, test } from '@playwright/test';
import { noProblems, seed, watchPage } from './helpers';

test('all five modes, help and settings fit together on first launch', async ({ page }) => {
  const watch = watchPage(page);
  await seed(page, { rule: '1' });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Futebol de Botão' })).toBeVisible();
  await expect(page.locator('.home-title')).not.toContainText('Three touches');
  const modes = page.getByRole('navigation', { name: 'Play' });
  await expect(modes.getByRole('link')).toHaveCount(5);
  for (const name of ['1 player', '2 players', 'Copa', 'Pênaltis', 'Treino']) {
    await expect(modes.getByRole('link', { name })).toBeVisible();
  }
  await expect(page.getByRole('link', { name: 'How to play' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const size = page.viewportSize()!;
  const controls = page.locator('.home a, .home button');
  await expect(controls).toHaveCount(7);
  for (const viewport of [size, { width: 320, height: 568 }]) {
    await page.setViewportSize(viewport);
    const missed = await controls.evaluateAll((nodes) => nodes.filter((n) => {
      const b = n.getBoundingClientRect();
      return b.top < 0 || b.left < 0 || b.bottom > innerHeight || b.right > innerWidth
        || b.height < 48 || b.width < 48 || !n.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
    }).map((n) => n.outerHTML));
    expect(missed).toEqual([]);
  }
  noProblems(watch);
});

test('large text on a small phone keeps each mode reachable by keyboard', async ({ page }) => {
  const watch = watchPage(page);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/');
  await page.addStyleTag({ content: 'html { font-size: 200% }' });
  await expect(page.getByRole('link', { name: 'How to play' })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'How to play' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Settings' })).toBeFocused();
  for (const name of ['1 player', '2 players', 'Copa', 'Pênaltis', 'Treino']) {
    await page.keyboard.press('Tab');
    const mode = page.getByRole('link', { name });
    await expect(mode).toBeFocused();
    await expect(mode).toBeInViewport();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/treino$/);
  noProblems(watch);
});
