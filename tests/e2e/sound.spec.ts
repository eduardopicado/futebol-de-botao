/* The sound, back from the background: iOS may have silenced it until the
   next tap, so the game says "🔇 Tap for sound", and the tap that brings the
   sound back takes the note away (src/lib/sfx.ts, src/game/sound-note.ts). */

import { expect, test, type Page } from '@playwright/test';
import { noProblems, seed, watchPage } from './helpers';

/** the app left and opened again, as when the iPad sleeps */
async function awayAndBack(page: Page): Promise<void> {
  await page.evaluate(() => {
    const hidden = (on: boolean): void => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => on });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (on ? 'hidden' : 'visible') });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    hidden(true);
    hidden(false);
  });
}

const note = (page: Page) => page.getByRole('button', { name: '🔇 Tap for sound' });

test.describe('Sound, back from the background', () => {
  test('after a tap, away and back: "Tap for sound" until the next tap, which brings it back', async ({ page }) => {
    const watch = watchPage(page);
    await page.goto('/');
    await expect(page.getByRole('link', { name: '⚽ Treino' })).toBeVisible();
    /* nothing to say before the sound has ever started */
    await awayAndBack(page);
    await expect(note(page)).toBeHidden();
    await page.mouse.click(5, 5);
    await expect(page.locator('html')).toHaveAttribute('data-sound', 'running');
    await awayAndBack(page);
    await expect(page.locator('html')).toHaveAttribute('data-sound', 'silenced');
    await expect(note(page)).toBeVisible();
    /* the tap, on the note or anywhere: a new context, and the note gone */
    await note(page).click();
    await expect(note(page)).toBeHidden();
    await expect(page.locator('html')).toHaveAttribute('data-sound', 'running');
    noProblems(watch);
  });

  test('with the sound effects and the commentator both off, there is nothing to hear and nothing said', async ({ page }) => {
    const watch = watchPage(page);
    await seed(page, { sounds: false, 'football-narration': 'off' });
    await page.goto('/');
    await expect(page.getByRole('link', { name: '⚽ Treino' })).toBeVisible();
    await page.mouse.click(5, 5);
    await awayAndBack(page);
    await expect(page.locator('html')).toHaveAttribute('data-sound', 'silenced');
    await expect(note(page)).toBeHidden();
    noProblems(watch);
  });
});
