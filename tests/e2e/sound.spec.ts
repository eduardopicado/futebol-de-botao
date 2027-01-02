/* The sound, when iOS stops it: back from the background, or in view (a
   call, another app's audio). The game brings it back with no tap when it
   can; when it cannot, it says "🔇 Tap for sound", and the tap that brings
   the sound back takes the note away (src/lib/sfx.ts, src/game/sound-note.ts).

   The page's audio contexts here have a clock the test can stop: a stopped
   one says it is running and its clock stays still, as iOS has left one.
   The rest of the time their clock goes, in every browser, sound device or
   not. */

import { expect, test, type Page } from '@playwright/test';
import { noProblems, seed, watchPage } from './helpers';

async function audioWeCanStop(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const Real = window.AudioContext;
    const made: AudioContext[] = [];
    const stopped = new Set<AudioContext>();
    class Ctx extends Real {
      born = performance.now() / 1000;
      constructor(options?: AudioContextOptions) { super(options); made.push(this); }
      override get currentTime(): number { return stopped.has(this) ? 1 : performance.now() / 1000 - this.born; }
      override get state(): AudioContextState { return 'running'; }
    }
    window.AudioContext = Ctx;
    const w = window as unknown as { __stopAudio: () => void; __contexts: () => number };
    w.__stopAudio = () => { for (const c of made) stopped.add(c); };
    w.__contexts = () => made.length;
  });
}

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
const contexts = (page: Page) => page.evaluate(() => (window as unknown as { __contexts: () => number }).__contexts());
const stopAudio = (page: Page) => page.evaluate(() => (window as unknown as { __stopAudio: () => void }).__stopAudio());

/** opened, tapped, and the sound heard going for a moment */
async function soundGoing(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Treino' })).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(page.locator('html')).toHaveAttribute('data-sound', 'running');
  await page.waitForTimeout(1200);
}

test.describe('Sound, when iOS stops it', () => {
  test.beforeEach(async ({ page }) => { await audioWeCanStop(page); });

  test('away and back: the sound comes back with no tap, and nothing is said', async ({ page }) => {
    const watch = watchPage(page);
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'Treino' })).toBeVisible();
    /* nothing to say before the sound has ever started */
    await awayAndBack(page);
    await expect(note(page)).toBeHidden();
    await page.mouse.click(5, 5);
    await page.waitForTimeout(1200);
    await awayAndBack(page);
    await expect(page.locator('html')).toHaveAttribute('data-sound', 'running');
    await page.waitForTimeout(2000);
    await expect(note(page)).toBeHidden();
    expect(await contexts(page)).toBe(1);
    noProblems(watch);
  });

  test('away and back, and iOS keeps it silent: "Tap for sound" after a moment, and the tap brings it back', async ({ page }) => {
    const watch = watchPage(page);
    await soundGoing(page);
    await stopAudio(page);
    await awayAndBack(page);
    await expect(page.locator('html')).toHaveAttribute('data-sound', 'silenced');
    await expect(note(page)).toBeVisible();
    /* The notice already clears the notch. Don't pay that inset a second time. */
    await page.addStyleTag({ content: ':root { --safe-top: 59px }' });
    const prompt = (await note(page).boundingBox())!;
    const tools = (await page.locator('.home-tools').boundingBox())!;
    expect(prompt.y).toBeGreaterThanOrEqual(59);
    expect(tools.y - prompt.y - prompt.height).toBeCloseTo(10);
    /* the tap, on the note or anywhere: a new context, and the note gone */
    await note(page).click();
    await expect(note(page)).toBeHidden();
    await expect(page.locator('html')).toHaveAttribute('data-sound', 'running');
    expect(await contexts(page)).toBe(2);
    noProblems(watch);
  });

  test('in view, the sound stops (a call, another app\'s audio): "Tap for sound" once it has not come back by itself', async ({ page }) => {
    const watch = watchPage(page);
    await soundGoing(page);
    await stopAudio(page);
    await expect(page.locator('html')).toHaveAttribute('data-sound', 'silenced');
    await expect(note(page)).toBeVisible();
    await page.mouse.click(5, 5);
    await expect(note(page)).toBeHidden();
    await expect(page.locator('html')).toHaveAttribute('data-sound', 'running');
    noProblems(watch);
  });

  test('with the sound effects and the commentator both off, there is nothing to hear and nothing said', async ({ page }) => {
    const watch = watchPage(page);
    await seed(page, { sounds: false, 'football-narration': 'off' });
    await soundGoing(page);
    await stopAudio(page);
    await awayAndBack(page);
    await expect(page.locator('html')).toHaveAttribute('data-sound', 'silenced');
    await page.waitForTimeout(2500);
    await expect(note(page)).toBeHidden();
    noProblems(watch);
  });
});
