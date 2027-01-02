/* The flick on the start screen as the app opens (src/game/intro.ts): your
 * button flicks the ball along the line under "Botão" to its end; nothing
 * waits for it; and only then: not on coming back to the start screen, not
 * when the app opened on another screen, not under Reduce Motion. */

import { expect, test, type Page } from '@playwright/test';
import { noProblems, watchPage } from './helpers';

const intro = (page: Page) => page.locator('.home-title .intro');

test.describe('The flick as the app opens', () => {
  test('your button flicks the ball along the line under Botão, and it stops at the end', async ({ page }) => {
    const watch = watchPage(page);
    await page.goto('/');
    await expect(intro(page)).toBeAttached();
    const end = await intro(page).evaluate(async (layer) => {
      await Promise.all(layer.getAnimations({ subtree: true }).map((a) => a.finished));
      const ball = layer.querySelector('.home-ball')!.getBoundingClientRect();
      const disc = layer.querySelector('.home-disc')!.getBoundingClientRect();
      const logo = layer.getBoundingClientRect();
      return { x: (ball.left + ball.width / 2 - logo.left) / logo.width, gap: ball.left - disc.right };
    });
    expect(end.x).toBeCloseTo(308 / 356, 2);
    expect(end.gap).toBeGreaterThan(0);
    noProblems(watch);
  });

  test('nothing waits for it: a way to play can be tapped while it plays', async ({ page }) => {
    const watch = watchPage(page);
    await page.goto('/');
    await expect(intro(page).locator('g')).toHaveCount(1);
    await page.getByRole('link', { name: '1 player' }).click();
    await expect(page.getByRole('heading', { name: 'Pick teams' })).toBeVisible();
    noProblems(watch);
  });

  test('not again on coming back to the start screen', async ({ page }) => {
    const watch = watchPage(page);
    await page.goto('/');
    await expect(intro(page)).toBeAttached();
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'Back to the start' }).click();
    await expect(page.getByRole('link', { name: '1 player' })).toBeVisible();
    await expect(intro(page)).toHaveCount(0);
    noProblems(watch);
  });

  test('not when the app opened on another screen', async ({ page }) => {
    const watch = watchPage(page);
    await page.goto('/#/treino');
    await page.getByRole('button', { name: 'Back to the start' }).click();
    await expect(page.getByRole('link', { name: '1 player' })).toBeVisible();
    await expect(intro(page)).toHaveCount(0);
    noProblems(watch);
  });

  test.describe('under Reduce Motion', () => {
    test.use({ reducedMotion: 'reduce' });
    test('not at all', async ({ page }) => {
      const watch = watchPage(page);
      await page.goto('/');
      await expect(page.getByRole('link', { name: '1 player' })).toBeVisible();
      await expect(intro(page)).toHaveCount(0);
      await expect(page.locator('.home-ball')).toBeVisible();
      noProblems(watch);
    });
  });
});
