/* Pênaltis: a penalty shootout, two players on one iPad or one against the
   computer. Real finger drags through the table's viewBox; a shootout put on
   the device part-way through (shootout-setup) where a test needs one kick
   to decide it. */

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { expectTapTargets, heard, inOrder, noProblems, pastLineups, plays, recordPlays, recordSpeech, said, seed, watchPage } from './helpers';
import { GOLEIROS, L, MARKS, PULL, VIEW, W, oneTouch, type Point } from '../../src/content/botao';
import type { Shootout, Side } from '../../src/content/match';
import { PT_CHAMPIONS, PT_GOAL_CRIES, enGoal, ptGoals } from '../../src/content/commentary';

/** what he may shout for Brazil's goal: Brazil's own, or now and then one of the old radio cries */
const brazilGoal = [...ptGoals('do Brasil'), ...PT_GOAL_CRIES];
import { clipId } from '../../src/lib/clip-id';
import { SQUADS } from '../../src/game/squads';

const G3 = GOLEIROS['3'];

async function screen(page: Page, p: Point): Promise<{ x: number; y: number; scale: number }> {
  const box = (await page.locator('.bt-table').boundingBox())!;
  const scale = box.width / VIEW.w;
  return { x: box.x + (p.x - VIEW.x) * scale, y: box.y + (p.y - VIEW.y) * scale, scale };
}

const game = (page: Page) => page.locator('.game');
/** the close-up on the goal settled: a shootout opens zooming in (half a
    second), and a drag made while it does lands on a table still growing
    under the finger, so the goleiro goes only part of the way */
async function closedIn(page: Page): Promise<void> {
  let last = -1;
  await expect.poll(async () => {
    const h = (await page.locator('.bt-table').boundingBox())?.height ?? -1;
    const still = h === last;
    last = h;
    return still;
  }, { intervals: [150] }).toBe(true);
}
const turned = (p: Point): Point => ({ x: W - p.x, y: L - p.y });
/** the taker's button on the screen */
const taker = (side: Side): string => (side === 'a' ? '.bt-btn.us.b0' : '.bt-btn.them.t0');

/** a finger on the taker, pulled back the way that gives this flick (as on the screen), let go */
async function kick(page: Page, side: Side, vx: number, vy: number): Promise<void> {
  const b = page.locator(taker(side));
  const { x, y, scale } = await screen(page, { x: Number(await b.getAttribute('data-x')), y: Number(await b.getAttribute('data-y')) });
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - (vx / PULL) * scale, y - (vy / PULL) * scale, { steps: 6 });
  await page.mouse.up();
}

/** the flick that scores past the goleiro where it stands, as on the screen */
async function aimed(page: Page, side: Side): Promise<{ vx: number; vy: number }> {
  const at = async (sel: string): Promise<Point> => {
    const l = page.locator(sel);
    return { x: Number(await l.getAttribute('data-x')), y: Number(await l.getAttribute('data-y')) };
  };
  /* the spot in front of the goal it kicks at */
  const ball = { x: W / 2, y: side === 'a' ? MARKS.spot : L - MARKS.spot };
  const me = await at(taker(side));
  /* hidden from the taker on the screen: where it stands, as the game knows it */
  const keeper = Number(await game(page).getAttribute('data-keeper'));
  const put = side === 'a' ? (p: Point): Point => p : turned;
  const plan = oneTouch({ ball: put(ball), us: [put(me)], them: [], keeper: side === 'a' ? keeper : W - keeper }, [0], false)!;
  const f = plan.flicks[0];
  return side === 'a' ? { vx: f.vx, vy: f.vy } : { vx: -f.vx, vy: -f.vy };
}

/** `first` kicked first, and so far these kicks, in turn */
const partWay = (first: Side, scored: boolean[]): Partial<Shootout> => ({
  first, turn: scored.length % 2 === 0 ? first : first === 'a' ? 'b' : 'a',
  kicks: scored.map((k, i) => ({ side: i % 2 === 0 ? first : first === 'a' ? 'b' : 'a', scored: k })), winner: null,
});

test.describe('Pênaltis', () => {
  test('the line-ups first: each goleiro, then the five takers in the order they kick; a tap on its button goes on to the toss', async ({ page }) => {
    const watch = watchPage(page);
    /* the clock held from the start, so the card stays while it is read, and moved on by hand */
    await page.clock.install({ time: new Date('2026-12-17T12:00:00') });
    await page.clock.pauseAt(new Date('2026-12-17T12:01:00'));
    await seed(page, { 'team-a': 'brazil', 'team-b': 'argentina' });
    await page.goto('/#/penaltis-2');
    const card = page.getByRole('dialog', { name: 'Line-ups: Brazil v Argentina' });
    await expect(card).toBeVisible();
    await expect(game(page)).toHaveAttribute('data-state', 'lineups');
    await expect(card.locator('.lu-title')).toHaveText('PênaltisLine-ups');
    await expect(card.locator('.lu-note')).toHaveText('The goleiro, then the takers in order');
    await expect(card.locator('.lu-team.a .lu-name')).toHaveText(['Bento', 'Vinícius Júnior', 'João Gomes', 'Bruno Guimarães', 'Gabriel Magalhães', 'Wesley']);
    await expect(card.locator('.lu-team.b .lu-name')).toHaveText(['Emiliano Martínez', 'Julián Álvarez', 'Enzo Fernández', 'Alexis Mac Allister', 'Nicolás Tagliafico', 'Lisandro Martínez']);
    await expect(card.locator('.lu-team.a .lu-n')).toHaveText(['1', '7', '18', '8', '3', '2']);
    const size = page.viewportSize()!;
    const box = (await card.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(size.height);
    expect(box.x + box.width).toBeLessThanOrEqual(size.width);
    await expectTapTargets(page, '.lineups button');
    await card.locator('.lu-row').evaluateAll((rows) => Promise.all(rows.flatMap((r) => r.getAnimations().map((a) => a.finished))));
    /* axe given the held clock a little at a time, in legacy mode (no page of its own) */
    const scan = new AxeBuilder({ page }).setLegacyMode().include('.lineups').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    let scanned = false;
    scan.then(() => { scanned = true; }, () => { scanned = true; });
    let held = 0;
    for (; !scanned && held < 4000; held += 5) await page.clock.runFor(5);
    expect(held, 'axe done before the card would go on by itself').toBeLessThan(4000);
    const results = await scan;
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
    /* a finger on Coin toss */
    const go = (await card.locator('.lu-go').boundingBox())!;
    await page.mouse.click(go.x + go.width / 2, go.y + go.height / 2);
    await expect(game(page)).toHaveAttribute('data-phase', 'toss');
    await expect(card).toHaveCount(0);
    await page.clock.resume();
    await expect(game(page)).toHaveAttribute('data-phase', 'placing', { timeout: 6000 });
    noProblems(watch);
  });

  test('from the start screen: two players, a toss, the goleiro placed and Pronto, and a goal counted', async ({ page }) => {
    const watch = watchPage(page);
    await page.goto('/');
    await page.getByRole('link', { name: 'Pênaltis' }).click();
    await expect(page.getByRole('heading', { name: 'Pênaltis' })).toBeVisible();
    await page.getByRole('link', { name: '2 players' }).click();
    await page.getByRole('button', { name: 'Start Classic' }).click();
    await pastLineups(page);
    await expect(page.locator('.toss')).toContainText('First kick:');
    await expect(game(page)).toHaveAttribute('data-phase', 'placing', { timeout: 6000 });
    await expect(page.locator('.pen-mark')).toHaveCount(10);
    await expectTapTargets(page, '.game button');
    const side = (await game(page).getAttribute('data-turn')) as Side;
    /* the defender, the other side: slides their goleiro, the note facing them */
    await expect(page.locator('.bt-say')).toHaveClass(side === 'a' ? /flip/ : /^(?!.*flip)/);
    const line = side === 'a' ? (G3.y[0] + G3.y[1]) / 2 : L - (G3.y[0] + G3.y[1]) / 2;
    const from = await screen(page, { x: 32, y: line });
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x - 8 * from.scale, from.y, { steps: 6 });
    await page.mouse.up();
    await page.getByRole('button', { name: '✋ Pronto' }).click();
    await expect(game(page)).toHaveAttribute('data-phase', 'penalty');
    const f = await aimed(page, side);
    await kick(page, side, f.vx, f.vy);
    await expect(game(page)).toHaveAttribute('data-kick', 'goal', { timeout: 10000 });
    await expect(game(page)).toHaveAttribute('data-score', side === 'a' ? '1-0' : '0-1');
    await expect(page.locator('.pen-mark.goal')).toHaveCount(1);
    /* and then the other side's kick */
    await expect(game(page)).toHaveAttribute('data-turn', side === 'a' ? 'b' : 'a', { timeout: 6000 });
    noProblems(watch);
  });

  test('the goleiro is hidden from the taker once set, and seen again as the ball is struck; the taker is told to look away while it is placed', async ({ page }) => {
    const watch = watchPage(page);
    await seed(page, { 'shootout-setup': partWay('a', []) });
    await page.goto('/#/penaltis-2');
    await expect(page.locator('.say-words')).toContainText('look away!');
    const keeper = page.locator('.bt-keeper.away');
    await expect(keeper).not.toHaveAttribute('hidden');
    await page.getByRole('button', { name: '✋ Pronto' }).click();
    await expect(game(page)).toHaveAttribute('data-phase', 'penalty');
    await expect(keeper).toHaveAttribute('hidden', '');
    await expect(page.locator('.say-words')).toContainText('the goleiro is hidden');
    /* the kick: he is there again for the ball to meet */
    await page.evaluate(() => {
      const w = window as unknown as { __seen: boolean };
      w.__seen = false;
      const k = document.querySelector('.bt-keeper.away')!;
      new MutationObserver(() => { if (!k.hasAttribute('hidden')) w.__seen = true; }).observe(k, { attributes: true });
    });
    await kick(page, 'a', 0, -60);
    await expect(game(page)).toHaveAttribute('data-kick', /goal|saved|missed/, { timeout: 10000 });
    expect(await page.evaluate(() => (window as unknown as { __seen: boolean }).__seen)).toBe(true);
    noProblems(watch);
  });

  test('the shot clock: six seconds once the goleiro is set, stopped by a finger on the button; time up, the kick is lost', async ({ page }) => {
    const watch = watchPage(page);
    /* A busy runner can miss the first second between the tap and the assertion. */
    await page.clock.install({ time: new Date('2026-12-17T12:00:00') });
    await page.clock.pauseAt(new Date('2026-12-17T12:01:00'));
    await seed(page, { 'shootout-setup': partWay('a', []) });
    await page.goto('/#/penaltis-2');
    await page.getByRole('button', { name: '✋ Pronto' }).click();
    await expect(page.locator('.pen-clock')).toHaveText('⏱ 6');
    await page.clock.runFor(1000);
    await expect(page.locator('.pen-clock')).toHaveText('⏱ 5');
    await page.clock.runFor(5000);
    await expect(game(page)).toHaveAttribute('data-kick', 'time');
    await expect(page.locator('.say-words')).toContainText('Time!');
    await expect(page.locator('.pen-mark.miss')).toHaveCount(1);
    await page.clock.runFor(2000);
    await expect(game(page)).toHaveAttribute('data-turn', 'b');
    /* the next kick: a finger on the button stops it */
    await page.getByRole('button', { name: '✋ Pronto' }).click();
    await expect(page.locator('.pen-clock')).toHaveText('⏱ 6');
    const b = page.locator(taker('b'));
    const { x, y } = await screen(page, { x: Number(await b.getAttribute('data-x')), y: Number(await b.getAttribute('data-y')) });
    await page.mouse.move(x, y);
    await page.mouse.down();
    await expect(page.locator('.pen-clock')).toHaveText('');
    await page.clock.runFor(6500);
    await expect(game(page)).toHaveAttribute('data-phase', 'penalty');
    await page.mouse.up();
    noProblems(watch);
  });

  test('Cobertura is the taker\'s own: armed, and the kick lost on time, the next taker starts without it', async ({ page }) => {
    const watch = watchPage(page);
    await seed(page, { 'shootout-setup': partWay('a', []) });
    await page.goto('/#/penaltis-2');
    await page.getByRole('button', { name: '✋ Pronto' }).click();
    const chip = page.getByRole('button', { name: '🌈 Cobertura' });
    await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
    /* armed, the clock goes on */
    await expect(page.locator('.pen-clock')).toHaveText('⏱ 5', { timeout: 2000 });
    await expect(game(page)).toHaveAttribute('data-kick', 'time', { timeout: 8000 });
    await expect(game(page)).toHaveAttribute('data-turn', 'b', { timeout: 6000 });
    await page.getByRole('button', { name: '✋ Pronto' }).click();
    await expect(game(page)).toHaveAttribute('data-phase', 'penalty');
    await expect(page.getByRole('button', { name: '🌈 Cobertura' })).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.say-words')).not.toContainText('Cobertura');
    await expect(page.locator('.pen-clock')).toHaveText('⏱ 6');
    noProblems(watch);
  });

  test('the shot clock can be turned off in the settings', async ({ page }) => {
    await seed(page, { 'shot-clock': false, 'shootout-setup': partWay('a', []) });
    await page.goto('/#/penaltis-2');
    await page.getByRole('button', { name: '✋ Pronto' }).click();
    await page.waitForTimeout(7000);
    await expect(page.locator('.pen-clock')).toHaveText('');
    await expect(game(page)).toHaveAttribute('data-phase', 'penalty');
  });

  test('at 1 Toque, the goleiro may come off its line for a penalty, and is the bigger one', async ({ page }) => {
    const watch = watchPage(page);
    await seed(page, { rule: '1', 'shootout-setup': partWay('a', []) });
    await page.goto('/#/penaltis-2');
    await expect(page.locator('.say-words')).toContainText('anywhere in the small area');
    const G1 = GOLEIROS['1'];
    const from = await screen(page, { x: 32, y: (G1.y[0] + G1.y[1]) / 2 });
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x, from.y + 3 * from.scale, { steps: 6 });
    await page.mouse.up();
    await page.getByRole('button', { name: '✋ Pronto' }).click();
    await expect(game(page)).toHaveAttribute('data-phase', 'penalty');
    noProblems(watch);
  });

  test('arcade, chosen on the picker: the goleiro seen, and as the ball comes the one defending drags him (no further than a dive)', async ({ page }) => {
    const watch = watchPage(page);
    await page.clock.install();
    await page.goto('/#/pen-teams-2');
    await expect(page.getByRole('button', { name: 'Classic', exact: true })).toHaveAttribute('aria-pressed', 'true');
    const arcade = page.getByRole('button', { name: 'Arcade', exact: true });
    await arcade.click();
    await expect(arcade).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'Start Arcade' })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('fdb:pen-arcade'))).toBe('true');
    await page.evaluate((setup) => localStorage.setItem('fdb:shootout-setup', JSON.stringify(setup)), partWay('a', []));
    await page.goto('/#/penaltis-2');
    await page.getByRole('button', { name: '✋ Pronto' }).click();
    await expect(game(page)).toHaveAttribute('data-phase', 'penalty');
    /* seen, not hidden, and the defender told to save it */
    const keeper = page.locator('.bt-keeper.away');
    await expect(keeper).not.toHaveAttribute('hidden');
    await expect(page.locator('.say-words')).toContainText('drag your goleiro to save it');
    const from = Number(await keeper.getAttribute('data-x'));
    /* the kick, and while it comes, a long drag to the right. The slow part
       lasts 900 ms, and a busy machine can hold a finger back past it: the
       clock is held from here (a second on, with nothing moving) and moved
       on by hand until the ball comes */
    await page.clock.pauseAt(await page.evaluate(() => Date.now()) + 1000);
    await kick(page, 'a', 8, -70);
    for (let i = 0; i < 60 && !(await game(page).evaluate((g) => 'dive' in (g as HTMLElement).dataset)); i += 1) await page.clock.runFor(16);
    await expect(game(page)).toHaveAttribute('data-dive', '');
    const at = await screen(page, { x: from, y: (G3.y[0] + G3.y[1]) / 2 });
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x + 30 * at.scale, at.y, { steps: 4 });
    await page.mouse.up();
    await page.clock.resume();
    await expect(game(page)).toHaveAttribute('data-kick', /goal|saved|missed/, { timeout: 10000 });
    const to = Number(await keeper.getAttribute('data-x'));
    expect(to).toBeGreaterThan(from + 4);
    expect(to).toBeLessThanOrEqual(from + 8 + 0.01);
    noProblems(watch);
  });

  test('arcade against the computer: its goleiro dives as the ball comes', async ({ page }) => {
    const watch = watchPage(page);
    await page.addInitScript(() => { Math.random = () => 0.5; });
    await seed(page, { 'pen-arcade': true, 'shootout-setup': partWay('a', []) });
    await page.goto('/#/penaltis-1');
    await expect(game(page)).toHaveAttribute('data-phase', 'penalty', { timeout: 8000 });
    const keeper = page.locator('.bt-keeper.away');
    /* seen before the kick, as in every arcade kick */
    await expect(keeper).not.toHaveAttribute('hidden');
    const from = Number(await keeper.getAttribute('data-x'));
    expect(from).toBeGreaterThan(0);
    await kick(page, 'a', 12, -70);
    await expect(game(page)).toHaveAttribute('data-dive', '', { timeout: 3000 });
    await expect(game(page)).toHaveAttribute('data-kick', /goal|saved|missed/, { timeout: 10000 });
    const to = Number(await keeper.getAttribute('data-x'));
    expect(Math.abs(to - from)).toBeGreaterThan(0.5);
    expect(Math.abs(to - from)).toBeLessThanOrEqual(8 + 0.01);
    noProblems(watch);
  });

  test('the camera closes in on the goal each kick is at, at either end, and a finger still lands where it is drawn', async ({ page }) => {
    const watch = watchPage(page);
    await seed(page, { 'shootout-setup': partWay('a', []) });
    await page.goto('/#/penaltis-2');
    const wrap = page.locator('.bt-wrap');
    await expect(wrap).toHaveClass(/zoomed/);
    /* closed in on the top goal: the table drawn bigger than its frame, its top edge kept */
    await expect.poll(async () => {
      const [t, w] = [(await page.locator('.bt-table').boundingBox())!, (await wrap.boundingBox())!];
      return t.height / w.height;
    }).toBeGreaterThan(1.8);
    const [t, w] = [(await page.locator('.bt-table').boundingBox())!, (await wrap.boundingBox())!];
    expect(Math.abs(t.y - w.y)).toBeLessThan(2);
    /* the goleiro slid with a finger where he is drawn */
    const line = (G3.y[0] + G3.y[1]) / 2;
    const from = await screen(page, { x: 32, y: line });
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x - 6 * from.scale, from.y, { steps: 6 });
    await page.mouse.up();
    expect(Number(await page.locator('.bt-keeper.away').getAttribute('data-x'))).toBeCloseTo(26, 0);
    await page.getByRole('button', { name: '✋ Pronto' }).click();
    await kick(page, 'a', 0, 30);
    /* the next kick, at the bottom goal: closed in on that end */
    await expect(game(page)).toHaveAttribute('data-turn', 'b', { timeout: 8000 });
    const bottomGap = async (): Promise<number> => {
      const [t2, w2] = [(await page.locator('.bt-table').boundingBox())!, (await wrap.boundingBox())!];
      return Math.abs(t2.y + t2.height - (w2.y + w2.height));
    };
    await expect.poll(bottomGap).toBeLessThan(2);
    /* the iPad turned while closed in, and back: worked out again for the new size, the bottom edge kept */
    const size = page.viewportSize()!;
    await page.setViewportSize({ width: size.height, height: size.width });
    await expect.poll(bottomGap).toBeLessThan(2);
    await page.setViewportSize(size);
    await expect.poll(bottomGap).toBeLessThan(2);
    noProblems(watch);
  });

  test('a miss is marked, and the turn passes', async ({ page }) => {
    const watch = watchPage(page);
    await seed(page, { 'shootout-setup': partWay('a', []) });
    await page.goto('/#/penaltis-2');
    await page.getByRole('button', { name: '✋ Pronto' }).click();
    /* straight back towards its own end */
    await kick(page, 'a', 0, 30);
    await expect(game(page)).toHaveAttribute('data-kick', 'missed', { timeout: 10000 });
    await expect(page.locator('.pen-mark.miss')).toHaveCount(1);
    await expect(game(page)).toHaveAttribute('data-score', '0-0');
    await expect(game(page)).toHaveAttribute('data-turn', 'b', { timeout: 6000 });
    noProblems(watch);
  });

  test('against the computer: it places its goleiro, and the kick that cannot be caught wins', async ({ page }) => {
    const watch = watchPage(page);
    /* four kicks each, you 3 – 1: scoring your fifth puts it out of reach. Its
       guess the same every time: near its left post */
    await page.addInitScript(() => { Math.random = () => 0.1; });
    await seed(page, { 'shootout-setup': partWay('a', [true, false, true, true, false, false, true, false]) });
    /* every note shown, as the computer's is there only while it places its goleiro */
    await page.addInitScript(() => {
      const notes: string[] = [];
      (window as unknown as { __notes: string[] }).__notes = notes;
      new MutationObserver(() => {
        const words = document.querySelector('.say-words')?.textContent ?? '';
        if (words && notes.at(-1) !== words) notes.push(words);
      }).observe(document, { childList: true, characterData: true, subtree: true });
    });
    await page.goto('/#/penaltis-1');
    await expect(game(page)).toHaveAttribute('data-score', '3-1');
    await expect.poll(() => page.evaluate(() => (window as unknown as { __notes: string[] }).__notes.join(' | ')))
      .toContain('places its goleiro');
    await expect(game(page)).toHaveAttribute('data-phase', 'penalty', { timeout: 8000 });
    const f = await aimed(page, 'a');
    await kick(page, 'a', f.vx, f.vy);
    await expect(game(page)).toHaveAttribute('data-phase', 'over', { timeout: 10000 });
    await expect(game(page)).toHaveAttribute('data-winner', 'a');
    await expect(page.locator('.win')).toContainText('É campeão!');
    await expect(page.locator('.win')).toContainText('4 – 1');
    /* and Play again starts a new one */
    await page.getByRole('button', { name: '🔁 Play again' }).click();
    await expect(game(page)).toHaveAttribute('data-score', '0-0', { timeout: 6000 });
    noProblems(watch);
  });

  test('a Copa tie level after extra time: its penalties against the round\'s opponent, and the result kept with them', async ({ page }) => {
    const watch = watchPage(page);
    await page.addInitScript(() => { Math.random = () => 0.1; });
    await seed(page, {
      cup: { team: 'brazil', opponents: ['spain', 'italy', 'france'], results: [] },
      'cup-tie': { kind: 'penalties', team: 'brazil', round: 0, us: 1, them: 1 },
      'shootout-setup': partWay('a', [true, false, true, true, false, false, true, false]),
    });
    await page.goto('/#/copa-penaltis');
    await expect(page.getByRole('heading', { name: 'Quarter-final: pênaltis' })).toBeVisible();
    await expect(game(page)).toHaveAttribute('data-phase', 'penalty', { timeout: 8000 });
    const f = await aimed(page, 'a');
    await kick(page, 'a', f.vx, f.vy);
    await expect(game(page)).toHaveAttribute('data-winner', 'a', { timeout: 10000 });
    await expect(page.locator('.win')).toContainText('Through to the semi-final!');
    await expect(page.locator('.win')).toContainText('1 – 1');
    await expect(page.locator('.win')).toContainText('4 – 1');
    await page.getByRole('button', { name: '🏆 Back to the Copa' }).click();
    await expect(page.locator('.copa-round').first()).toContainText('Won 1 – 1 (4 – 1 on penalties)');
    await expect(page.locator('.copa-round').nth(1)).toHaveClass(/next/);
    /* and with none waiting, the penalties' address goes back to the Copa */
    await page.goto('/#/copa-penaltis');
    await expect(page.locator('.copa')).toBeVisible();
    noProblems(watch);
  });

  test('a goal: the taker\'s name and his button under GOOOL!, no note over it, and the next kick\'s note does not say it again', async ({ page }) => {
    const watch = watchPage(page);
    await seed(page, { 'team-a': 'brazil', 'team-b': 'argentina', 'shot-clock': false, 'shootout-setup': partWay('a', []) });
    await page.goto('/#/penaltis-2');
    await closedIn(page);
    const from = await screen(page, { x: 32, y: (G3.y[0] + G3.y[1]) / 2 });
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x - 8 * from.scale, from.y, { steps: 6 });
    await page.mouse.up();
    await page.getByRole('button', { name: '✋ Pronto' }).click();
    const f = await aimed(page, 'a');
    await kick(page, 'a', f.vx, f.vy);
    await expect(page.locator('.gol-who')).toHaveText('Vinícius Júnior', { timeout: 10000 });
    await expect(page.locator('.gol-button .bt-number')).toHaveText('7');
    expect(await page.locator('.bt-say').evaluate((n) => [getComputedStyle(n).backgroundImage, n.querySelector<HTMLElement>('.say-words')!.offsetWidth])).toEqual(['none', 1]);
    await expect(game(page)).toHaveAttribute('data-turn', 'b', { timeout: 6000 });
    await expect(page.locator('.say-words')).toHaveText(/^Kick 1 for/);
    await expect(page.locator('.bt-gooool')).toHaveCount(0);
    expect(await page.locator('.bt-say').evaluate((n) => getComputedStyle(n).backgroundImage)).not.toBe('none');
    noProblems(watch);
  });

  test('the scoreboard: a tenth kick that settles it is not sudden death; five each and level is', async ({ page }) => {
    const watch = watchPage(page);
    const info = page.locator('.score-info');
    /* a has all five, b four of four: b's fifth goes back towards the middle */
    await seed(page, { 'shot-clock': false, 'shootout-setup': partWay('a', Array<boolean>(9).fill(true)) });
    await page.goto('/#/penaltis-2');
    await expect(info).toContainText('5 kicks each');
    await closedIn(page);
    await page.getByRole('button', { name: '✋ Pronto' }).click();
    await kick(page, 'b', 0, -30);
    await expect(game(page)).toHaveAttribute('data-winner', 'a', { timeout: 10000 });
    await expect(info).toContainText('5 kicks each');
    await expect(info).not.toContainText('Sudden death');
    await page.evaluate((s) => localStorage.setItem('fdb:shootout-setup', JSON.stringify(s)), partWay('a', Array<boolean>(10).fill(true)));
    await page.reload();
    await expect(game(page)).toHaveAttribute('data-score', '5-5');
    await expect(info).toContainText('Sudden death');
    noProblems(watch);
  });

  test('against the computer: it takes its own kick', async ({ page }) => {
    const watch = watchPage(page);
    await seed(page, { 'shootout-setup': partWay('a', [true]) });
    await page.goto('/#/penaltis-1');
    await expect(game(page)).toHaveAttribute('data-turn', 'b');
    await page.getByRole('button', { name: '✋ Pronto' }).click();
    await expect(page.locator('.say-words')).toContainText('steps up');
    await expect(game(page)).toHaveAttribute('data-kick', /goal|saved|missed/, { timeout: 10000 });
    await expect(game(page)).toHaveAttribute('data-turn', 'a', { timeout: 6000 });
    noProblems(watch);
  });

  test('has no accessibility violations', async ({ page }) => {
    await seed(page, { 'shootout-setup': partWay('a', [true, false]) });
    await page.goto('/#/penaltis-2');
    await expect(game(page)).toHaveAttribute('data-phase', 'placing');
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });

  test.describe('the commentator', () => {
    /** Brazil's first kick, against Argentina, scored; with these settings too */
    async function brazilScores(page: Page, settings: Record<string, unknown> = {}): Promise<void> {
      await seed(page, { 'team-a': 'brazil', 'team-b': 'argentina', 'shootout-setup': partWay('a', []), ...settings });
      await page.goto('/#/penaltis-2');
      await closedIn(page);
      /* Argentina's goleiro off to one side, to leave room for a shot */
      const from = await screen(page, { x: 32, y: (G3.y[0] + G3.y[1]) / 2 });
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(from.x - 8 * from.scale, from.y, { steps: 6 });
      await page.mouse.up();
      await page.getByRole('button', { name: '✋ Pronto' }).click();
      const f = await aimed(page, 'a');
      await kick(page, 'a', f.vx, f.vy);
      await expect(game(page)).toHaveAttribute('data-kick', 'goal', { timeout: 10000 });
    }
    /** the recordings played of these lines (the silent one iOS needs first is none of them) */
    const played = async (page: Page, lines: string[]): Promise<string[]> =>
      (await plays(page)).filter((src) => lines.some((line) => src.endsWith(`/audio/${clipId(line)}.mp3`)));
    /** the scorer's name, as it was said */
    const name = async (page: Page): Promise<{ text: string; lang: string } | undefined> =>
      (await heard(page)).find((s) => SQUADS.brazil.some((p) => s.text === `${p.name}!`));

    test('shouts the goal in his own recorded voice, then the scorer\'s name in Portuguese', async ({ page }) => {
      const watch = watchPage(page);
      const asked: string[] = [];
      page.on('request', (r) => asked.push(new URL(r.url()).pathname));
      await recordSpeech(page, ['pt-BR']);
      await recordPlays(page);
      await brazilScores(page);
      await expect.poll(() => played(page, brazilGoal)).toHaveLength(1);
      await expect.poll(() => name(page)).toEqual({ text: expect.any(String), lang: 'pt-BR' });
      /* the call is the recording, never the device voice as well */
      expect((await said(page)).filter((t) => brazilGoal.includes(t))).toEqual([]);
      /* and the words are read aloud once he has finished, not over him */
      const { text } = (await name(page))!;
      await expect.poll(async () => (await said(page)).slice(-2)).toEqual([text, `GOL! ${text.slice(0, -1)} scores for 🇧🇷 Brazil.`]);
      /* and the whistle and the cheer are the recorded ones */
      expect(asked).toEqual(expect.arrayContaining(['/audio/sfx/sfx.json', '/audio/sfx/whistle.mp3', '/audio/sfx/cheer.mp3']));
      noProblems(watch);
    });

    test('with no Portuguese voice on the device: still the recording, then the name in the voice it has', async ({ page }) => {
      const watch = watchPage(page);
      await recordSpeech(page);
      await recordPlays(page);
      await brazilScores(page);
      await expect.poll(() => played(page, brazilGoal)).toHaveLength(1);
      await expect.poll(() => name(page)).toEqual({ text: expect.any(String), lang: 'en-AU' });
      noProblems(watch);
    });

    test('in English: "Goooal for Brazil!" recorded, then the name', async ({ page }) => {
      const watch = watchPage(page);
      await recordSpeech(page, ['pt-BR']);
      await recordPlays(page);
      await brazilScores(page, { 'football-narration': 'en' });
      await expect.poll(() => played(page, [enGoal('Brazil')])).toHaveLength(1);
      await expect.poll(() => name(page)).toEqual({ text: expect.any(String), lang: 'en-AU' });
      noProblems(watch);
    });

    test('on the deciding kick: his goal, the name, and then "É campeão!", none cut short', async ({ page }) => {
      const watch = watchPage(page);
      await recordSpeech(page, ['pt-BR']);
      /* each recording as long as a real goal, longer than the pause after a kick */
      await recordPlays(page, 2500);
      /* as above: 3 – 1 after four each, the computer's goleiro by its left post */
      await page.addInitScript(() => { Math.random = () => 0.1; });
      await seed(page, { 'team-a': 'brazil', 'team-b': 'argentina', 'shootout-setup': partWay('a', [true, false, true, true, false, false, true, false]) });
      await page.goto('/#/penaltis-1');
      await expect(game(page)).toHaveAttribute('data-phase', 'penalty', { timeout: 8000 });
      const f = await aimed(page, 'a');
      await kick(page, 'a', f.vx, f.vy);
      await expect(game(page)).toHaveAttribute('data-winner', 'a', { timeout: 10000 });
      await expect.poll(() => played(page, brazilGoal)).toHaveLength(1);
      const { text } = (await name(page))!;
      /* "É campeão!" recorded where it was, and said where not; after the
         name, with nothing in between */
      const champion = (s: string): boolean => PT_CHAMPIONS.some((line) => s === line || s.endsWith(`/audio/${clipId(line)}.mp3`));
      await expect.poll(async () => champion((await inOrder(page)).at(-1) ?? '')).toBe(true);
      const all = await inOrder(page);
      expect(all.at(-2)).toBe(text);
      expect(brazilGoal.some((line) => all.at(-3)?.endsWith(`/audio/${clipId(line)}.mp3`))).toBe(true);
      noProblems(watch);
    });

    test('his recording plays through the sound effects, so they stay awake after it; after the app was away, the next tap starts them afresh', async ({ page }) => {
      const watch = watchPage(page);
      /* how many audio contexts the sound effects have made */
      await page.addInitScript(() => {
        const w = window as unknown as { __contexts: number };
        w.__contexts = 0;
        const Real = window.AudioContext;
        window.AudioContext = class extends Real {
          constructor(options?: AudioContextOptions) { super(options); w.__contexts += 1; }
        };
      });
      const contexts = (): Promise<number> => page.evaluate(() => (window as unknown as { __contexts: number }).__contexts);
      /* a tap on the desk, clear of everything */
      const tap = (): Promise<void> => page.mouse.click(3, 3);
      await recordSpeech(page, ['pt-BR']);
      await recordPlays(page);
      await brazilScores(page);
      await expect.poll(() => played(page, brazilGoal)).toHaveLength(1);
      const before = await contexts();
      expect(before).toBeGreaterThan(0);
      /* one way out for every sound: nothing for iOS to silence, so no new context is needed */
      await tap();
      expect(await contexts()).toBe(before);
      /* away and back, as when the iPad sleeps or another app is opened */
      await page.evaluate(() => {
        for (const hidden of [true, false]) {
          Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
          document.dispatchEvent(new Event('visibilitychange'));
        }
      });
      await tap();
      expect(await contexts()).toBe(before + 1);
      /* once is enough */
      await tap();
      expect(await contexts()).toBe(before + 1);
      noProblems(watch);
    });
  });
});
