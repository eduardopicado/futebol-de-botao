/* Treino: pull a button back, let go, and score in three touches. Real finger
   drags through the table's viewBox. */

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { expectTapTargets, noProblems, watchPage } from './helpers';
import { PULL, VIEW, type Flick } from '../../src/content/botao';

async function start(page: Page): Promise<void> {
  await page.goto('/#/treino');
  await expect(page.locator('.bt-btn.us')).toHaveCount(3);
}

/** where a button is on the screen, from where it is on the table */
async function onScreen(page: Page, button: number): Promise<{ x: number; y: number; scale: number }> {
  const box = (await page.locator('.bt-table').boundingBox())!;
  const scale = box.width / VIEW.w;
  const b = page.locator(`.bt-btn.b${button}`);
  const x = Number(await b.getAttribute('data-x'));
  const y = Number(await b.getAttribute('data-y'));
  return { x: box.x + (x - VIEW.x) * scale, y: box.y + (y - VIEW.y) * scale, scale };
}

/** a finger on the button, pulled back the way that gives this flick, let go:
    on whole pixels, as WebKit drops a finger's fractions of a pixel, so every
    browser gets the same flick */
async function flick(page: Page, f: Flick): Promise<void> {
  const { x, y, scale } = await onScreen(page, f.button);
  const [x0, y0] = [Math.round(x), Math.round(y)];
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move(Math.round(x0 - (f.vx / PULL) * scale), Math.round(y0 - (f.vy / PULL) * scale), { steps: 6 });
  await page.mouse.up();
}

/** the same set-up every time: Math.random made repeatable from this seed. A
    set-up's way to score may go in off the goleiro or a post, where the
    pixel a drag is rounded to can turn a goal into a miss */
async function sameSetUp(page: Page, seed: number): Promise<void> {
  await page.addInitScript((first) => {
    let s = first;
    Math.random = () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }, seed);
}

const plan = async (page: Page): Promise<Flick[]> => JSON.parse((await page.locator('.game').getAttribute('data-plan'))!);

/** nothing guide-like on the table */
async function clearTable(page: Page): Promise<void> {
  await expect(page.locator('.bt-arrow')).toHaveAttribute('points', '');
  await expect(page.locator('.bt-path')).toHaveAttribute('points', '');
  await expect(page.locator('.bt-trail')).toHaveAttribute('points', '');
  await expect(page.locator('.bt-ghost')).toBeHidden();
}

test.describe('Treino', () => {
  test('from the start screen onto the table: it all fits, with nothing to scroll, the words above the table or beside it', async ({ page }) => {
    const watch = watchPage(page);
    await page.goto('/');
    await page.getByRole('link', { name: '⚽ Treino' }).click();
    await expect(page.locator('.bt-btn.us')).toHaveCount(3);
    await expect(page.locator('.bt-btn.them')).toHaveCount(3);
    await expect(page.locator('.bt-keeper.away')).toBeVisible();
    await expectTapTargets(page, '.game button');
    const size = page.viewportSize()!;
    const table = (await page.locator('.bt-table').boundingBox())!;
    expect(table.y).toBeGreaterThanOrEqual(0);
    expect(table.y + table.height).toBeLessThanOrEqual(size.height);
    expect(table.x).toBeGreaterThanOrEqual(0);
    expect(table.x + table.width).toBeLessThanOrEqual(size.width);
    /* big enough to play on */
    expect(table.height).toBeGreaterThan(size.height * 0.5);
    const showMe = (await page.getByRole('button', { name: '👀 Show me' }).boundingBox())!;
    expect(showMe.y + showMe.height).toBeLessThanOrEqual(size.height);
    const words = (await page.locator('.bt-say').boundingBox())!;
    /* held sideways, the words are in a column to the left of the table */
    if (size.width / size.height >= 5 / 4) expect(words.x + words.width).toBeLessThanOrEqual(table.x);
    else expect(words.y + words.height).toBeLessThanOrEqual(table.y);
    await expect(page.locator('.bt-say')).toContainText('Three touches to score!');
    expect(await page.evaluate(() => document.scrollingElement!.scrollHeight)).toBeLessThanOrEqual(size.height);
    noProblems(watch);
  });

  test('pull back, let go, and the ball goes in: GOL!', async ({ page }) => {
    const watch = watchPage(page);
    await sameSetUp(page, 1);
    await start(page);
    const flicks = await plan(page);
    for (const [i, f] of flicks.entries()) {
      await flick(page, f);
      if (i < flicks.length - 1) await expect(page.locator('.bt-say')).toContainText('touches left', { timeout: 10000 });
    }
    await expect(page.locator('.game')).toHaveAttribute('data-goal', 'scored', { timeout: 10000 });
    await expect(page.locator('.say-words')).toHaveText(flicks.length === 1 ? 'GOL! In one touch!' : `GOL! In ${flicks.length} touches.`);
    await expect(page.locator('.score')).toContainText('1');
    await clearTable(page);
    /* and a new one is set up */
    await expect(page.locator('.game')).not.toHaveAttribute('data-goal', /./, { timeout: 6000 });
    await expect(page.locator('.game')).toHaveAttribute('data-touches', '0');
    noProblems(watch);
  });

  /* the pull counts from where the finger came down: one resting on the
     edge of a button is no pull, and lifting it is no flick */
  test('a finger resting on a button, anywhere on it, sends nothing anywhere', async ({ page }) => {
    const watch = watchPage(page);
    await start(page);
    const { x, y, scale } = await onScreen(page, 1);
    const edge = y + 3.5 * scale;
    await page.mouse.move(x, edge);
    await page.mouse.down();
    await page.mouse.move(x + 0.5, edge + 0.5);
    await expect(page.locator('.bt-arrow')).toHaveAttribute('points', '');
    await page.mouse.up();
    await page.waitForTimeout(300);
    await expect(page.locator('.game')).toHaveAttribute('data-touches', '0');
    /* pulled back from there, the arrow and the start of the ball's way
       show; brought back and let go, still nothing, and nothing left drawn */
    await page.mouse.move(x, edge);
    await page.mouse.down();
    await page.mouse.move(x, edge + 8 * scale, { steps: 4 });
    await expect(page.locator('.bt-arrow')).not.toHaveAttribute('points', '');
    await page.mouse.move(x, edge, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    await expect(page.locator('.game')).toHaveAttribute('data-touches', '0');
    await clearTable(page);
    noProblems(watch);
  });

  test('a finger the system takes away (pointercancel) is no flick', async ({ page }) => {
    await start(page);
    const { x, y, scale } = await onScreen(page, 0);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 12 * scale, { steps: 4 });
    await expect(page.locator('.bt-arrow')).not.toHaveAttribute('points', '');
    await page.locator('.bt-table').dispatchEvent('pointercancel', { pointerId: 1, isPrimary: true, pointerType: 'mouse' });
    await clearTable(page);
    await page.mouse.up();
    await page.waitForTimeout(300);
    await expect(page.locator('.game')).toHaveAttribute('data-touches', '0');
  });

  test('three touches, with any button, the same one too; then a new one is set up', async ({ page }) => {
    const watch = watchPage(page);
    await start(page);
    const game = page.locator('.game');
    /* the back button, nudged back towards its own end, away from the ball, three times */
    for (const n of [1, 2]) {
      await flick(page, { button: 1, vx: 0, vy: 20 });
      await expect(game).toHaveAttribute('data-touches', String(n));
      await expect(page.locator('.bt-say')).toContainText(`${3 - n} touch`, { timeout: 8000 });
    }
    await expect(page.locator('.bt-say')).toContainText('You missed the ball.');
    await flick(page, { button: 1, vx: 0, vy: 20 });
    await expect(page.locator('.bt-say')).toContainText('No touches left.', { timeout: 8000 });
    await expect(game).toHaveAttribute('data-touches', '0', { timeout: 6000 });
    noProblems(watch);
  });

  test('Show me plays a way to score, then clears the table and sets up a new one, with Cobertura off again', async ({ page }) => {
    const watch = watchPage(page);
    await start(page);
    /* armed, then Show me: the new set-up starts with it off, as the note says */
    const chip = page.getByRole('button', { name: '🌈 Cobertura' });
    await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: '👀 Show me' }).click();
    await expect(page.locator('.say-words')).toHaveText('Watch: here is one way.');
    await expect(page.locator('.bt-ghost')).toBeVisible({ timeout: 4000 });
    await expect(page.locator('.bt-path')).not.toHaveAttribute('points', '');
    await expect(page.locator('.game')).toHaveAttribute('data-goal', 'shown', { timeout: 20000 });
    await clearTable(page);
    await expect(page.locator('.score')).toContainText('0');
    await expect(page.locator('.game')).not.toHaveAttribute('data-goal', /./, { timeout: 8000 });
    await expect(chip).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.say-words')).not.toContainText('Cobertura');
    noProblems(watch);
  });

  test('Cobertura to practise a chip: the ring fills while the finger holds still, and goes after the flick', async ({ page }) => {
    const watch = watchPage(page);
    await start(page);
    const chip = page.getByRole('button', { name: '🌈 Cobertura' });
    await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.say-words')).toContainText('hold still while the ring fills');
    const { x, y, scale } = await onScreen(page, 0);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + (40 / PULL) * scale, { steps: 6 });
    /* empty at first, then filling while the finger is still */
    await expect(page.locator('.bt-lift')).toBeVisible();
    await expect.poll(async () => Number(await page.locator('.bt-lift').getAttribute('data-lift'))).toBeGreaterThan(0.5);
    /* moving the finger to aim again starts it again */
    await page.mouse.move(x + 3 * scale, y + (40 / PULL) * scale, { steps: 2 });
    expect(Number(await page.locator('.bt-lift').getAttribute('data-lift'))).toBeLessThan(0.2);
    await page.mouse.up();
    await expect(page.locator('.bt-lift')).toBeHidden();
    await expect(chip).toHaveAttribute('aria-pressed', 'false');
    noProblems(watch);
  });

  test('has no accessibility violations', async ({ page }) => {
    await start(page);
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });
});
