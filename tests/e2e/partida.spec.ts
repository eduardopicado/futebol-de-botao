/* Partida: two players on one iPad. Real finger drags through the table's
   viewBox; a match set up on the device (match-setup) where a test needs the
   ball somewhere in particular. */

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { expectTapTargets, noProblems, pastLineups, plays, recordPlays, recordSpeech, said, seed, watchPage } from './helpers';
import { BALL, GOLEIROS, L, LINE, MARKS, MOUTH, NET, PULL, R, VIEW, W, oneTouch, simulate, type Flick, type Point } from '../../src/content/botao';
import { onTheLine, type Match, type Side } from '../../src/content/match';
import { PT_CALL, PT_DANGER, PT_POSTS, PT_SHOTS } from '../../src/content/commentary';
import { clipId } from '../../src/lib/clip-id';

const [G3, G1] = [GOLEIROS['3'], GOLEIROS['1']];
const GREEN = 'rgb(34, 255, 102)';
const GOLD = 'rgb(243, 178, 41)';

const sel = (side: Side, i: number): string => (side === 'a' ? `.bt-btn.us.b${i}` : `.bt-btn.them.t${i}`);

/** where a table point is on the screen */
async function screen(page: Page, p: Point): Promise<{ x: number; y: number; scale: number }> {
  const box = (await page.locator('.bt-table').boundingBox())!;
  const scale = box.width / VIEW.w;
  return { x: box.x + (p.x - VIEW.x) * scale, y: box.y + (p.y - VIEW.y) * scale, scale };
}

async function where(page: Page, side: Side, i: number): Promise<Point> {
  const b = page.locator(sel(side, i));
  return { x: Number(await b.getAttribute('data-x')), y: Number(await b.getAttribute('data-y')) };
}

/** a finger on the button, pulled back the way that gives this flick (as on the screen), let go */
async function flick(page: Page, side: Side, i: number, vx: number, vy: number): Promise<void> {
  const { x, y, scale } = await screen(page, await where(page, side, i));
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - (vx / PULL) * scale, y - (vy / PULL) * scale, { steps: 6 });
  await page.mouse.up();
}

/** the same, held still at full pull for `ms` before letting go (a chip's lift builds) */
async function held(page: Page, side: Side, i: number, vx: number, vy: number, ms: number): Promise<number> {
  const { x, y, scale } = await screen(page, await where(page, side, i));
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - (vx / PULL) * scale, y - (vy / PULL) * scale, { steps: 6 });
  await page.waitForTimeout(ms);
  /* the ring's lift as the finger lets go */
  const lift = Number(await page.locator('.bt-lift').getAttribute('data-lift') ?? 0);
  await page.mouse.up();
  return lift;
}

/** far out of the way, for buttons a test does not need */
const parked = (side: Side): Point[] => [
  { x: 6, y: side === 'a' ? 92 : 6 }, { x: 58, y: side === 'a' ? 92 : 6 },
  { x: 6, y: side === 'a' ? 76 : 22 }, { x: 58, y: side === 'a' ? 76 : 22 }, { x: 58, y: side === 'a' ? 60 : 38 },
];

/** side a with the ball in front of b's goal, its button behind it, in ordinary play */
const chance = (extra: Partial<Match> = {}): Partial<Match> => ({
  turn: 'a', phase: 'play', touches: 0, used: [], attack: true, penalty: false, out: [],
  ball: { x: 32, y: 30 }, a: [{ x: 32, y: 42 }, ...parked('a').slice(1)], b: parked('b'),
  keepers: { a: 32, b: 32 }, ...extra,
});

async function open(page: Page, setup?: Partial<Match>, settings: Record<string, unknown> = {}): Promise<void> {
  if (setup) await seed(page, { 'match-setup': setup, ...settings });
  await page.goto('/#/partida');
  await expect(page.locator('.bt-btn.us')).toHaveCount(setup?.a?.length ?? 4);
}

const game = (page: Page) => page.locator('.game');

test.describe('Partida', () => {
  test('starts with a coin toss, then the kick-off: four a side, two goleiros, all of it on the screen', async ({ page }) => {
    const watch = watchPage(page);
    await page.goto('/');
    await page.getByRole('link', { name: '2 players' }).click();
    await page.getByRole('button', { name: 'Kick off' }).click();
    /* the line-ups first (their own test below), and on to the toss */
    await pastLineups(page);
    await expect(game(page)).toHaveAttribute('data-phase', 'toss');
    await expect(page.locator('.toss')).toContainText('Kick-off:');
    await expect(game(page)).toHaveAttribute('data-phase', 'kickoff', { timeout: 6000 });
    await expect(page.locator('.bt-btn.us')).toHaveCount(4);
    await expect(page.locator('.bt-btn.them')).toHaveCount(4);
    await expect(page.locator('.bt-keeper.home')).toBeVisible();
    await expect(page.locator('.bt-keeper.away')).toBeVisible();
    await expect(page.locator('.bt-say')).toContainText('Kick-off:');
    await expect(game(page)).toHaveAttribute('data-score', '0-0');
    const size = page.viewportSize()!;
    const table = (await page.locator('.bt-table').boundingBox())!;
    expect(table.y).toBeGreaterThanOrEqual(0);
    expect(table.y + table.height).toBeLessThanOrEqual(size.height);
    expect(table.x + table.width).toBeLessThanOrEqual(size.width);
    expect(await page.evaluate(() => document.scrollingElement!.scrollHeight)).toBeLessThanOrEqual(size.height);
    /* the note faces whoever kicks off: turned round for the side at the top */
    const turn = (await game(page).getAttribute('data-turn')) as Side;
    await expect(page.locator('.bt-say')).toHaveClass(turn === 'b' ? /flip/ : /^(?!.*flip)/);
    await expectTapTargets(page, '.game button');
    noProblems(watch);
  });

  test('the line-ups first, as television shows them: each team, and the goleiro and buttons on the table with their numbers; a tap anywhere goes on to the toss', async ({ page }) => {
    const watch = watchPage(page);
    /* the clock held from the start, so the card stays while it is read (on a
       slow machine it would go on by itself meanwhile), and moved on by hand */
    await page.clock.install({ time: new Date('2026-12-16T12:00:00') });
    await page.clock.pauseAt(new Date('2026-12-16T12:01:00'));
    await seed(page, { 'team-a': 'brazil', 'team-b': 'argentina', buttons: 5 });
    await page.goto('/#/partida');
    const card = page.getByRole('dialog', { name: 'Line-ups: Brazil v Argentina' });
    await expect(card).toBeVisible();
    await expect(game(page)).toHaveAttribute('data-state', 'lineups');
    await expect(card.locator('.lu-title')).toHaveText('PartidaLine-ups');
    await expect(card.locator('.lu-team.a h2')).toHaveText('🇧🇷 Brazil');
    await expect(card.locator('.lu-team.b h2')).toHaveText('🇦🇷 Argentina');
    await expect(card.locator('.lu-team.a .pk-shorts')).toHaveAttribute('fill', '#1F3FA8');
    await expect(card.locator('.lu-team.b .pk-shorts')).toHaveAttribute('fill', '#1B1B3A');
    await expect(card.locator('.lu-team.a')).toHaveCSS('border-top-color', GREEN);
    await expect(card.locator('.lu-team.b')).toHaveCSS('border-top-color', GOLD);
    const number = card.locator('.lu-team.a .lu-n').nth(1);
    await expect(number).toHaveCSS('background-color', 'rgb(255, 213, 0)');
    await expect(number).toHaveCSS('color', 'rgb(31, 63, 168)');
    await expect(card.locator('.lu-team.a .lu-name')).toHaveText(['Bento', 'Wesley', 'Gabriel Magalhães', 'Bruno Guimarães', 'João Gomes', 'Vinícius Júnior']);
    await expect(card.locator('.lu-team.b .lu-name')).toHaveText(['Emiliano Martínez', 'Lisandro Martínez', 'Nicolás Tagliafico', 'Alexis Mac Allister', 'Enzo Fernández', 'Julián Álvarez']);
    /* the goleiro's number, then each button's, as painted on its rim on the table */
    await expect(card.locator('.lu-team.a .lu-n')).toHaveText(['1', '2', '3', '8', '18', '7']);
    for (const [side, team] of [['a', '.lu-team.a'], ['b', '.lu-team.b']] as const) {
      const rims = await Promise.all([0, 1, 2, 3, 4].map((i) => page.locator(`${sel(side, i)} .bt-number`).textContent()));
      expect(await card.locator(`${team} .lu-n`).allTextContents()).toEqual([expect.any(String), ...rims]);
    }
    /* all of it on the screen, the button big enough, and nobody can flick meanwhile */
    const size = page.viewportSize()!;
    const box = (await card.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(size.height);
    expect(box.x + box.width).toBeLessThanOrEqual(size.width);
    await expectTapTargets(page, '.lineups button');
    /* read once the names have come in (they fade in, one after another) */
    await card.locator('.lu-row').evaluateAll((rows) => Promise.all(rows.flatMap((r) => r.getAnimations().map((a) => a.finished))));
    /* axe works through its rules a timer apart: the held clock moved on for
       it a little at a time, well short of the few seconds the card stays (in
       legacy mode, which opens no page of its own for the clock to tick in) */
    const scan = new AxeBuilder({ page }).setLegacyMode().include('.lineups').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    let scanned = false;
    scan.then(() => { scanned = true; }, () => { scanned = true; });
    let held = 0;
    for (; !scanned && held < 4000; held += 5) await page.clock.runFor(5);
    expect(held, 'axe done before the card would go on by itself').toBeLessThan(4000);
    const results = await scan;
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
    await expect(game(page)).toHaveAttribute('data-state', 'lineups');
    /* a tap on the table round the card goes on too */
    const table = (await page.locator('.bt-table').boundingBox())!;
    await page.mouse.click(table.x + table.width / 2, table.y + 8);
    await expect(game(page)).toHaveAttribute('data-phase', 'toss');
    await expect(card).toHaveCount(0);
    await page.clock.resume();
    await expect(game(page)).toHaveAttribute('data-phase', 'kickoff', { timeout: 6000 });
    noProblems(watch);
  });

  test('a side with numbers only: where each plays, in place of a name; and the line-ups go on by themselves', async ({ page }) => {
    /* the clock held, then moved on by hand: the card's few seconds, and no more */
    await page.clock.install({ time: new Date('2026-12-16T12:00:00') });
    await page.clock.pauseAt(new Date('2026-12-16T12:01:00'));
    await seed(page, { 'team-a': 'you', 'team-b': 'germany' });
    await page.goto('/#/partida');
    const card = page.locator('.lineups');
    await expect(card.locator('.lu-team.a .lu-name')).toHaveText(['Goleiro', 'Defender', 'Defender', 'Midfielder', 'Forward']);
    await expect(card.locator('.lu-team.b .lu-name')).toHaveText(['Marc-André ter Stegen', 'Jonathan Tah', 'Nico Schlotterbeck', 'Joshua Kimmich', 'Kai Havertz']);
    await page.clock.runFor(4000);
    await expect(game(page)).toHaveAttribute('data-state', 'lineups');
    await page.clock.runFor(600);
    await expect(game(page)).toHaveAttribute('data-phase', 'toss');
    await expect(card).toHaveCount(0);
    await page.clock.resume();
    await expect(game(page)).toHaveAttribute('data-phase', 'kickoff', { timeout: 6000 });
  });

  test('kick-off: the second flick is by another button, and a ball that did not go forward is kicked off again', async ({ page }) => {
    const watch = watchPage(page);
    await open(page);
    await pastLineups(page);
    await expect(game(page)).toHaveAttribute('data-phase', 'kickoff', { timeout: 6000 });
    const s = (await game(page).getAttribute('data-turn')) as Side;
    /* back towards its own goal: away from the ball */
    const back = s === 'a' ? 12 : -12;
    await flick(page, s, 0, 0, back);
    await expect(game(page)).toHaveAttribute('data-touches', '1', { timeout: 6000 });
    /* the button that made the first flick no longer glows; the others do */
    await expect(page.locator(sel(s, 0))).toHaveClass(/spent/);
    await expect(page.locator(sel(s, 1))).not.toHaveClass(/spent/);
    /* the same button again: not at a kick-off */
    await flick(page, s, 0, 0, back);
    await expect(page.locator('.bt-say')).toContainText('the second flick is by another button');
    await expect(game(page)).toHaveAttribute('data-touches', '1');
    await flick(page, s, 1, 0, back);
    await expect(game(page)).toHaveAttribute('data-event', 'retake', { timeout: 6000 });
    await expect(page.locator('.bt-say')).toContainText('kick off again');
    await expect(game(page)).toHaveAttribute('data-phase', 'kickoff');
    await expect(game(page)).toHaveAttribute('data-turn', s);
    await expect(game(page)).toHaveAttribute('data-touches', '0', { timeout: 6000 });
    /* kicked off again: every button may make the first flick */
    await expect(page.locator('.bt-btn.spent')).toHaveCount(0);
    noProblems(watch);
  });

  test('a penalty in a match: the camera closes in on its goal, and not in ordinary play', async ({ page }) => {
    const watch = watchPage(page);
    await open(page, chance({ phase: 'placing', penalty: true, ball: { x: 32, y: 12 } }));
    await expect(page.locator('.bt-wrap')).toHaveClass(/zoomed/);
    noProblems(watch);
  });

  test('ordinary play: the whole table, no close-up', async ({ page }) => {
    await open(page, chance());
    await expect(game(page)).toHaveAttribute('data-phase', 'play');
    await expect(page.locator('.bt-wrap')).not.toHaveClass(/zoomed/);
  });

  test('"Pro gol!": called, the goleiro slid along the line and Pronto, and the shot past him scores', async ({ page }) => {
    const watch = watchPage(page);
    await open(page, chance());
    /* each side's buttons are at its own end of the table, and only when it has one to tap */
    await expect(page.locator('.bt-dock.a .btn.call')).toBeVisible();
    await expect(page.locator('.bt-dock.b .btn')).toHaveCount(0);
    await expect(page.locator('.bt-say .btn')).toHaveCount(0);
    await page.getByRole('button', { name: '📣 Pro gol!' }).click();
    await expect(game(page)).toHaveAttribute('data-phase', 'placing');
    /* the note turns to face the defender, at the top, and Pronto is at their end */
    await expect(page.locator('.bt-say')).toHaveClass(/flip/);
    await expect(page.locator('.bt-dock.b .btn.pronto')).toBeVisible();
    await expect(page.locator('.bt-dock.a .btn')).toHaveCount(0);
    /* the corners are beside the nets: no button of theirs lies over the pitch */
    const [dock, pitch] = [(await page.locator('.bt-dock.b .btn').boundingBox())!, await screen(page, { x: 0, y: 0 })];
    expect(dock.y + dock.height).toBeLessThanOrEqual(pitch.y + 1);
    await expect(page.locator('.bt-keeper.away')).toHaveClass(/placing/);
    /* their goleiro slid to its left post */
    const from = await screen(page, { x: 32, y: (G3.y[0] + G3.y[1]) / 2 });
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x - 10 * from.scale, from.y, { steps: 6 });
    await page.mouse.up();
    const keeper = Number(await page.locator('.bt-keeper.away').getAttribute('data-x'));
    expect(keeper).toBeLessThan(26);
    await page.getByRole('button', { name: '✋ Pronto' }).click();
    await expect(game(page)).toHaveAttribute('data-phase', 'shot');
    await expect(page.locator('.bt-say')).not.toHaveClass(/flip/);
    /* a's button, aimed past him */
    const plan = oneTouch({ ball: { x: 32, y: 30 }, us: [{ x: 32, y: 42 }], them: parked('b'), keeper }, [0], false)!;
    const f: Flick = plan.flicks[0];
    await flick(page, 'a', 0, f.vx, f.vy);
    await expect(game(page)).toHaveAttribute('data-event', 'goal', { timeout: 10000 });
    await expect(game(page)).toHaveAttribute('data-score', '1-0');
    await expect(page.locator('.bt-say')).toContainText('GOL!');
    /* and the side that conceded kicks off */
    await expect(game(page)).toHaveAttribute('data-phase', 'kickoff', { timeout: 6000 });
    await expect(game(page)).toHaveAttribute('data-turn', 'b');
    noProblems(watch);
  });

  for (const reduced of [false, true]) {
    test(`a goal: slowed right down as it goes in, then GOOOL! in gold, whatever the scorer's colours${reduced ? ' (Reduce Motion: no flash, no shake)' : ' over a flash and a shaking table'}, all gone again`, async ({ page }) => {
      const watch = watchPage(page);
      if (reduced) await page.emulateMedia({ reducedMotion: 'reduce' });
      await open(page, chance(), { 'team-a': 'barcelona' });
      await page.getByRole('button', { name: '📣 Pro gol!' }).click();
      /* their goleiro slid to its left post, and a's shot past him */
      const from = await screen(page, { x: 32, y: (G3.y[0] + G3.y[1]) / 2 });
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(from.x - 10 * from.scale, from.y, { steps: 6 });
      await page.mouse.up();
      const keeper = Number(await page.locator('.bt-keeper.away').getAttribute('data-x'));
      await page.getByRole('button', { name: '✋ Pronto' }).click();
      const plan = oneTouch({ ball: { x: 32, y: 30 }, us: [{ x: 32, y: 42 }], them: parked('b'), keeper }, [0], false)!;
      /* the shake and the flash last half a second: noted as they start */
      await page.evaluate(() => {
        const w = window as unknown as { __shook: string[]; __flashed: string[]; __slowed: boolean };
        [w.__shook, w.__flashed, w.__slowed] = [[], [], false];
        const table = document.querySelector('.bt-table')!;
        new MutationObserver(() => { if (table.hasAttribute('data-slow')) w.__slowed = true; }).observe(table, { attributes: true, attributeFilter: ['data-slow'] });
        const stage = document.querySelector('.bt-stage')!;
        new MutationObserver(() => {
          if (stage.classList.contains('shake')) w.__shook.push(getComputedStyle(stage.querySelector('.bt-wrap')!).animationName);
          const flash = stage.querySelector('.bt-flash');
          if (flash) w.__flashed.push(getComputedStyle(flash).display);
        }).observe(stage, { attributes: true, attributeFilter: ['class'], childList: true });
      });
      await flick(page, 'a', 0, plan.flicks[0].vx, plan.flicks[0].vy);
      /* slowed only under the TV camera, which never turns under Reduce Motion */
      if (!reduced) await expect(page.locator('.bt-table')).toHaveAttribute('data-slow', '');
      const banner = page.locator('.bt-gooool');
      await expect(banner.locator('.gol-cry')).toHaveText('GOOOL!');
      const look = await banner.evaluate((b) => {
        const w = window as unknown as { __shook: string[]; __flashed: string[]; __slowed: boolean };
        return { colour: getComputedStyle(b.querySelector('.gol-cry')!).color, shook: w.__shook, flashed: w.__flashed, slowed: w.__slowed };
      });
      expect(look.slowed).toBe(!reduced);
      /* gold, though Barcelona's red and blue would be lost on the felt */
      expect(look.colour).toBe('rgb(255, 210, 31)');
      expect(look.shook.length).toBeGreaterThan(0);
      expect(look.flashed.length).toBeGreaterThan(0);
      if (reduced) {
        expect(new Set(look.shook)).toEqual(new Set(['none']));
        expect(new Set(look.flashed)).toEqual(new Set(['none']));
      } else {
        expect(look.shook).toContain('bt-shake');
        expect(look.flashed).toContain('block');
      }
      await expect(game(page)).toHaveAttribute('data-event', 'goal');
      /* and nothing left on the table */
      await expect(banner).toHaveCount(0, { timeout: 4000 });
      await expect(page.locator('.bt-flash')).toHaveCount(0);
      await expect(page.locator('.bt-stage')).not.toHaveClass(/shake/);
      await expect(page.locator('.bt-table')).not.toHaveAttribute('data-slow');
      noProblems(watch);
    });
  }

  test('a goal not called does not count: a goal kick to the other side', async ({ page }) => {
    const watch = watchPage(page);
    await open(page, chance({ keepers: { a: 32, b: 23 } }));
    await flick(page, 'a', 0, 0, -90);
    await expect(game(page)).toHaveAttribute('data-event', 'uncalled', { timeout: 10000 });
    await expect(page.locator('.bt-say')).toContainText('not called');
    await expect(game(page)).toHaveAttribute('data-score', '0-0');
    await expect(game(page)).toHaveAttribute('data-turn', 'b');
    noProblems(watch);
  });

  test('a foul: knocking one of theirs before the ball is a free kick to them', async ({ page }) => {
    const watch = watchPage(page);
    await open(page, chance({
      ball: { x: 32, y: 40 }, a: [{ x: 32, y: 66 }, ...parked('a').slice(1)], b: [{ x: 32, y: 54 }, ...parked('b').slice(1)], attack: false,
    }));
    await flick(page, 'a', 0, 0, -50);
    await expect(game(page)).toHaveAttribute('data-event', 'foul', { timeout: 10000 });
    await expect(page.locator('.bt-say')).toContainText('Foul! Free kick to');
    await expect(game(page)).toHaveAttribute('data-turn', 'b');
    noProblems(watch);
  });

  test('the turn passes when a flick misses the ball: the other side glows, and the note turns to face them', async ({ page }) => {
    const watch = watchPage(page);
    await open(page, chance());
    await expect(page.locator('.bt-table')).toHaveClass(/turn-a/);
    /* a's back button, nudged sideways, nowhere near the ball */
    await flick(page, 'a', 1, -15, 0);
    await expect(game(page)).toHaveAttribute('data-turn', 'b', { timeout: 8000 });
    await expect(page.locator('.bt-say')).toContainText('The ball did not move.');
    await expect(page.locator('.bt-say')).toHaveClass(/flip/);
    await expect(page.locator('.bt-table')).toHaveClass(/turn-b/, { timeout: 4000 });
    noProblems(watch);
  });

  test('a turn that starts where it may shoot: the tip to call it first is there, whatever the turn before came to', async ({ page }) => {
    const watch = watchPage(page);
    /* a's last touch misses the ball, which is by its own goal: b's to shoot with */
    await open(page, { ...chance(), touches: 2, attack: false, ball: { x: 32, y: 70 }, a: [{ x: 32, y: 50 }, ...parked('a').slice(1)] });
    await flick(page, 'a', 0, 0, -12);
    await expect(game(page)).toHaveAttribute('data-turn', 'b', { timeout: 10000 });
    await expect(page.locator('.say-words')).toContainText('The ball did not move.');
    await expect(page.locator('.btn.call')).toBeVisible();
    await expect(page.locator('.call-tip')).toBeVisible();
    noProblems(watch);
  });

  test('a free kick where it may shoot: the foul is not covered by the tip', async ({ page }) => {
    const watch = watchPage(page);
    /* a knocks b's button, and never the ball */
    await open(page, { ...chance(), attack: false, ball: { x: 50, y: 70 }, a: [{ x: 32, y: 72 }, ...parked('a').slice(1)], b: [{ x: 32, y: 62 }, ...parked('b').slice(1)] });
    await flick(page, 'a', 0, 0, -60);
    await expect(page.locator('.say-words')).toContainText('Foul! Free kick', { timeout: 10000 });
    await expect(page.locator('.btn.call')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('.say-words')).toContainText('Foul! Free kick');
    await expect(page.locator('.call-tip')).toBeHidden();
    noProblems(watch);
  });

  test('a goal on a phone: the table keeps its size as it goes in, ↺ Replay in the corner beside the net, and a long name of one word is all there', async ({ page }) => {
    const watch = watchPage(page);
    await page.setViewportSize({ width: 375, height: 667 });
    /* Brazil's first button given a name with nowhere to break it */
    const long = 'SuperCampeaoDoMundo2026';
    await seed(page, { 'team-a': 'brazil', 'team-b': 'argentina', players: { brazil: [{}, { n: 2, name: long }] }, 'match-setup': chance({ keepers: { a: 32, b: 23 } }) });
    await page.goto('/#/partida');
    await page.getByRole('button', { name: '📣 Pro gol!' }).click();
    await page.getByRole('button', { name: '✋ Pronto' }).click();
    const height = (): Promise<number> => page.locator('.bt-wrap').evaluate((n) => (n as HTMLElement).offsetHeight);
    await expect(page.locator('.say-words')).toContainText('take your shot!');
    const before = await height();
    /* ↺ Replay is there for under two seconds: looked at the moment it appears, in the page */
    await page.evaluate(() => {
      new MutationObserver((_, seen) => {
        const replay = document.querySelector<HTMLElement>('.say-actions button');
        if (!replay) return;
        seen.disconnect();
        const who = document.querySelector<HTMLElement>('.gol-who')!;
        const [r, net] = [replay, document.querySelector<HTMLElement>('.bt-wrap')!].map((n) => n.getBoundingClientRect());
        (window as unknown as { __goal: unknown }).__goal = {
          height: document.querySelector<HTMLElement>('.bt-wrap')!.offsetHeight,
          left: r.left, clear: net.left + net.width * 0.33 - r.right,
          below: r.top - document.querySelector('.icon-btn')!.getBoundingClientRect().bottom,
          name: who.textContent, cut: who.scrollWidth - who.clientWidth,
        };
      }).observe(document.body, { childList: true, subtree: true });
    });
    const keeper = Number(await page.locator('.bt-keeper.away').getAttribute('data-x'));
    const plan = oneTouch({ ball: { x: 32, y: 30 }, us: [{ x: 32, y: 42 }], them: parked('b'), keeper }, [0], false)!;
    await flick(page, 'a', 0, plan.flicks[0].vx, plan.flicks[0].vy);
    await expect(game(page)).toHaveAttribute('data-event', 'goal', { timeout: 10000 });
    await expect.poll(() => page.evaluate(() => !!(window as unknown as { __goal?: unknown }).__goal)).toBe(true);
    const goal = await page.evaluate(() => (window as unknown as { __goal: { height: number; left: number; clear: number; below: number; name: string; cut: number } }).__goal);
    /* the note put away, and Replay never in a row of its own */
    expect(goal.height).toBe(before);
    expect(goal.left).toBeGreaterThanOrEqual(0);
    expect(goal.clear).toBeGreaterThanOrEqual(0);
    expect(goal.below).toBeGreaterThanOrEqual(0);
    expect(goal.name).toBe(long);
    expect(goal.cut).toBeLessThanOrEqual(0);
    await expect(page.locator('.say-words')).toContainText('Kick-off:', { timeout: 10000 });
    /* at most one more line on the kick-off's note */
    expect(before - await height()).toBeLessThanOrEqual(18);
    noProblems(watch);
  });

  test('full time on a phone: the longest name of one word stays inside the card, and the card on the screen', async ({ page }) => {
    const watch = watchPage(page);
    await page.setViewportSize({ width: 375, height: 667 });
    const long = 'WM'.repeat(15);
    await seed(page, { 'team-a': 'brazil', 'team-b': 'argentina', players: { brazil: [{}, { n: 2, name: long }] }, 'match-setup': chance({ attack: false, ball: { x: 32, y: 88 }, a: [{ x: 32, y: 76 }, ...parked('a').slice(1)], keepers: { a: 24, b: 32 }, score: { a: 0, b: 2 } }) });
    await page.goto('/#/partida');
    await flick(page, 'a', 0, 0, 80);
    await expect(page.locator('.win-scorer')).toHaveText(`The winning goal: ${long} (2), own goal`, { timeout: 10000 });
    const card = (await page.locator('.win').boundingBox())!;
    expect(card.x).toBeGreaterThanOrEqual(0);
    expect(card.x + card.width).toBeLessThanOrEqual(375);
    expect(await page.locator('.win').evaluate((n) => n.scrollWidth - n.clientWidth)).toBeLessThanOrEqual(0);
    noProblems(watch);
  });

  test('full time: ↺ Replay the goal plays the winning goal again, the table uncovered while it plays', async ({ page }) => {
    const watch = watchPage(page);
    await open(page, chance({ score: { a: 2, b: 0 }, keepers: { a: 32, b: 23 } }));
    await page.getByRole('button', { name: '📣 Pro gol!' }).click();
    await page.getByRole('button', { name: '✋ Pronto' }).click();
    const keeper = Number(await page.locator('.bt-keeper.away').getAttribute('data-x'));
    const plan = oneTouch({ ball: { x: 32, y: 30 }, us: [{ x: 32, y: 42 }], them: parked('b'), keeper }, [0], false)!;
    await flick(page, 'a', 0, plan.flicks[0].vx, plan.flicks[0].vy);
    await expect(game(page)).toHaveAttribute('data-phase', 'over', { timeout: 10000 });
    await page.getByRole('button', { name: '↺ Replay the goal' }).click();
    await expect(game(page)).toHaveAttribute('data-replay', '');
    await expect(page.locator('.bt-overlay')).toBeHidden();
    await expect(game(page)).not.toHaveAttribute('data-replay', /.*/, { timeout: 10000 });
    await expect(page.locator('.win')).toBeVisible();
    noProblems(watch);
  });

  test('after a goal, ↺ Replay holds the kick-off until it has played', async ({ page }) => {
    const watch = watchPage(page);
    await open(page, chance({ keepers: { a: 32, b: 23 } }));
    await page.getByRole('button', { name: '📣 Pro gol!' }).click();
    await page.getByRole('button', { name: '✋ Pronto' }).click();
    const keeper = Number(await page.locator('.bt-keeper.away').getAttribute('data-x'));
    const plan = oneTouch({ ball: { x: 32, y: 30 }, us: [{ x: 32, y: 42 }], them: parked('b'), keeper }, [0], false)!;
    /* ↺ Replay is there for under two seconds after a goal: tapped the moment it
       appears, in the page, as a player's tap would be (a click from here could
       spend that time waiting for WebKit to call it still, and miss it) */
    await page.evaluate(() => {
      new MutationObserver((_, seen) => {
        const replay = [...document.querySelectorAll<HTMLButtonElement>('.say-actions button')].find((b) => b.textContent?.includes('↺ Replay'));
        if (replay) { seen.disconnect(); replay.click(); }
      }).observe(document.body, { childList: true, subtree: true });
    });
    await flick(page, 'a', 0, plan.flicks[0].vx, plan.flicks[0].vy);
    await expect(game(page)).toHaveAttribute('data-event', 'goal', { timeout: 10000 });
    /* the goal's words put away at once: the table is to be seen */
    await expect(page.locator('.say-words')).toHaveText('↺ Replay');
    await expect(page.locator('.bt-gooool')).toHaveCount(0);
    await expect(game(page)).toHaveAttribute('data-phase', 'kickoff');
    await expect(game(page)).not.toHaveAttribute('data-replay', /.*/, { timeout: 10000 });
    /* and then the side that conceded kicks off */
    await expect(page.locator('.say-words')).toContainText('Kick-off:', { timeout: 6000 });
    await expect(page.getByRole('button', { name: '↺ Replay' })).toHaveCount(0);
    noProblems(watch);
  });

  test('the last goal wins: É campeão!, and Play again starts a new match', async ({ page }) => {
    const watch = watchPage(page);
    await open(page, chance({ score: { a: 2, b: 0 }, keepers: { a: 32, b: 23 } }));
    await page.getByRole('button', { name: '📣 Pro gol!' }).click();
    await page.getByRole('button', { name: '✋ Pronto' }).click();
    const keeper = Number(await page.locator('.bt-keeper.away').getAttribute('data-x'));
    const plan = oneTouch({ ball: { x: 32, y: 30 }, us: [{ x: 32, y: 42 }], them: parked('b'), keeper }, [0], false)!;
    await flick(page, 'a', 0, plan.flicks[0].vx, plan.flicks[0].vy);
    await expect(game(page)).toHaveAttribute('data-phase', 'over', { timeout: 10000 });
    await expect(page.locator('.win')).toContainText('É campeão!');
    await expect(page.locator('.win')).toContainText('3 – 0');
    await expect(game(page)).toHaveAttribute('data-winner', 'a');
    await page.getByRole('button', { name: '🔁 Play again' }).click();
    await expect(game(page)).toHaveAttribute('data-phase', 'kickoff', { timeout: 6000 });
    await expect(game(page)).toHaveAttribute('data-score', '0-0');
    noProblems(watch);
  });

  test('1 toque: one flick a turn, and a ball left parked between your own buttons is a free kick to them', async ({ page }) => {
    const watch = watchPage(page);
    /* the ball in the gap between two of a's buttons, the note says so */
    await open(page, chance({
      rule: '1', attack: false, ball: { x: 33, y: 60 },
      a: [{ x: 26, y: 60 }, { x: 40, y: 60 }, { x: 33, y: 76 }, ...parked('a').slice(3)],
    }));
    await expect(page.locator('.bt-say')).toContainText('one flick');
    await expect(page.locator('.bt-say')).toContainText('The ball is parked between two of your buttons');
    await expect(page.locator('.bt-pip')).toHaveCount(1);
    /* a's far button, nudged: the ball is still parked */
    await flick(page, 'a', 4, 0, 15);
    await expect(game(page)).toHaveAttribute('data-event', 'parked', { timeout: 8000 });
    await expect(page.locator('.bt-say')).toContainText('Parked ball! Free kick to');
    await expect(game(page)).toHaveAttribute('data-turn', 'b');
    noProblems(watch);
  });

  test('1 toque: after a flick that moves the ball, it is the other side\'s turn', async ({ page }) => {
    const watch = watchPage(page);
    await open(page, chance({ rule: '1', attack: false, ball: { x: 32, y: 60 }, a: [{ x: 32, y: 72 }, ...parked('a').slice(1)] }));
    await flick(page, 'a', 0, 0, -40);
    await expect(game(page)).toHaveAttribute('data-turn', 'b', { timeout: 8000 });
    await expect(game(page)).toHaveAttribute('data-touches', '0');
    noProblems(watch);
  });

  test('the players: a number on each rim, the name while a button is held, and the scorer in the goal', async ({ page }) => {
    const watch = watchPage(page);
    await seed(page, { 'team-a': 'brazil', 'team-b': 'argentina', 'match-setup': chance({ keepers: { a: 32, b: 23 } }) });
    await page.goto('/#/partida');
    await expect(page.locator('.bt-btn.us')).toHaveCount(5);
    /* Brazil's first button, at the back on the left: Wesley, 2; Argentina's forward: Julián Álvarez, 9 */
    await expect(page.locator('.bt-btn.us.b0 .bt-number')).toHaveText('2');
    await expect(page.locator('.bt-btn.them.t4 .bt-number')).toHaveText('9');
    /* held, its number and name above it; let go without a pull, gone */
    const at = await screen(page, await where(page, 'a', 0));
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await expect(page.locator('.bt-tag')).toBeVisible();
    await expect(page.locator('.bt-tag-text')).toHaveText('2 · Wesley');
    await page.mouse.up();
    await expect(page.locator('.bt-tag')).toBeHidden();
    /* and when he scores, his name and his button under GOOOL!, and no note over the table */
    await page.getByRole('button', { name: '📣 Pro gol!' }).click();
    await page.getByRole('button', { name: '✋ Pronto' }).click();
    const keeper = Number(await page.locator('.bt-keeper.away').getAttribute('data-x'));
    const plan = oneTouch({ ball: { x: 32, y: 30 }, us: [{ x: 32, y: 42 }], them: parked('b'), keeper }, [0], false)!;
    await flick(page, 'a', 0, plan.flicks[0].vx, plan.flicks[0].vy);
    await expect(game(page)).toHaveAttribute('data-event', 'goal', { timeout: 10000 });
    await expect(page.locator('.gol-who')).toHaveText('Wesley');
    await expect(page.locator('.gol-button .bt-number')).toHaveText('2');
    await expect(page.locator('.gol-for')).toHaveCount(0);
    /* the words are there for a screen reader, not on the screen, and without the score, which is beside them */
    await expect(page.locator('.say-words')).toHaveText('GOL! Wesley (2), 🇧🇷 Brazil!');
    expect(await page.locator('.bt-say').evaluate((n) => [getComputedStyle(n).backgroundImage, getComputedStyle(n).boxShadow, n.querySelector<HTMLElement>('.say-words')!.offsetWidth])).toEqual(['none', 'none', 1]);
    /* and back for the kick-off */
    await expect(page.locator('.say-words')).toContainText('Kick-off:', { timeout: 10000 });
    expect(await page.locator('.bt-say').evaluate((n) => [getComputedStyle(n).backgroundImage === 'none', n.querySelector<HTMLElement>('.say-words')!.offsetWidth > 50])).toEqual([false, true]);
    noProblems(watch);
  });

  test('an own goal: GOL CONTRA!, whose goal it is, then who put it in, with his button; at full time too', async ({ page }) => {
    const watch = watchPage(page);
    await seed(page, { 'team-a': 'brazil', 'team-b': 'argentina', 'match-setup': chance({ attack: false, ball: { x: 32, y: 88 }, a: [{ x: 32, y: 76 }, ...parked('a').slice(1)], keepers: { a: 24, b: 32 } }) });
    await page.goto('/#/partida');
    await flick(page, 'a', 0, 0, 80);
    await expect(page.locator('.gol-cry')).toHaveText('GOL CONTRA!', { timeout: 10000 });
    /* Brazil's Wesley, in Brazil's green and yellow, and the goal is Argentina's */
    await expect(page.locator('.gol-who')).toHaveText('Wesley');
    await expect(page.locator('.gol-button .bt-number')).toHaveText('2');
    await expect(page.locator('.gol-button .bt-flag')).toHaveText('🇧🇷');
    await expect(page.locator('.gol-for')).toHaveText('For Argentina');
    expect(await page.locator('.gol').evaluate((g) => [...g.children].map((c) => c.classList[0]))).toEqual(['gol-cry', 'gol-for', 'gol-who', 'gol-button']);
    /* white on the table dimmed, whatever the sides' colours are */
    expect(await page.locator('.gol-cry').evaluate((n) => getComputedStyle(n).color)).toBe('rgb(255, 255, 255)');
    await expect(page.locator('.say-words')).toHaveText('Own goal! Wesley (2). GOL! 🇦🇷 Argentina!');
    await expect(game(page)).toHaveAttribute('data-score', '0-1');
    /* the same again, and it wins Argentina the match */
    const last = chance({ attack: false, ball: { x: 32, y: 88 }, a: [{ x: 32, y: 76 }, ...parked('a').slice(1)], keepers: { a: 24, b: 32 }, score: { a: 0, b: 2 } });
    await page.evaluate((set) => localStorage.setItem('fdb:match-setup', JSON.stringify(set)), last);
    await page.reload();
    await flick(page, 'a', 0, 0, 80);
    await expect(page.locator('.win-team')).toContainText('Argentina', { timeout: 10000 });
    await expect(page.locator('.win-scorer')).toHaveText('The winning goal: Wesley (2), own goal');
    noProblems(watch);
  });

  test('green rings for Brazil, gold for Spain, and only the held button keeps its ring', async ({ page }, info) => {
    const watch = watchPage(page);
    await open(page, chance({ touches: 1 }), { 'team-a': 'brazil', 'team-b': 'spain' });
    const ring = (side: Side, i: number) => page.locator(`${sel(side, i)} .bt-ring circle`).first();
    await expect(ring('a', 0)).toHaveCSS('fill', GREEN);
    await expect(ring('a', 1)).toHaveCSS('fill', GREEN);
    await expect(ring('b', 0)).toHaveCSS('fill', 'none');
    await expect(page.locator('.bt-pip.used')).toHaveCSS('background-color', GREEN);
    if (info.project.name === 'ipad-landscape') {
      await expect(page.locator('.score-title')).toHaveCSS('border-image-source', /rgb\(34, 255, 102\).*rgb\(243, 178, 41\)/);
    }
    const at = await screen(page, await where(page, 'a', 0));
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await expect(ring('a', 0)).toHaveCSS('fill', GREEN);
    await expect(ring('a', 1)).toHaveCSS('fill', 'none');
    /* let go without a pull: no flick, and the rings are back round them all */
    await page.mouse.up();
    await expect(ring('a', 1)).toHaveCSS('fill', GREEN);
    /* miss the ball and the turn passes to Spain */
    await flick(page, 'a', 1, -15, 0);
    await expect(ring('b', 0)).toHaveCSS('fill', GOLD);
    await expect(ring('a', 0)).toHaveCSS('fill', 'none');
    noProblems(watch);
  });

  test('1 toque: when a shot is called, the goleiro may come off its line, anywhere in its small area', async ({ page }) => {
    const watch = watchPage(page);
    await open(page, chance({ rule: '1' }));
    await page.getByRole('button', { name: '📣 Pro gol!' }).click();
    await expect(page.locator('.bt-say')).toContainText('move your goleiro anywhere in the small area');
    /* b's goleiro, at the top, dragged out towards the ball and across */
    const from = await screen(page, { x: 32, y: (G1.y[0] + G1.y[1]) / 2 });
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x - 4 * from.scale, from.y + 3 * from.scale, { steps: 6 });
    await page.mouse.up();
    const keeper = page.locator('.bt-keeper.away');
    expect(Number(await keeper.getAttribute('data-out'))).toBeGreaterThan(2);
    expect(Number(await keeper.getAttribute('data-x'))).toBeLessThan(30);
    await page.getByRole('button', { name: '✋ Pronto' }).click();
    await expect(game(page)).toHaveAttribute('data-phase', 'shot');
    expect(Number(await keeper.getAttribute('data-out'))).toBeGreaterThan(2);
    noProblems(watch);
  });

  test('1 toque: for a called shot the goleiro may go back into the goal, no further than its front on the line, and is out again after it', async ({ page }) => {
    const watch = watchPage(page);
    await open(page, chance({ rule: '1' }));
    await page.getByRole('button', { name: '📣 Pro gol!' }).click();
    /* b's goleiro, at the top, dragged back into its goal, further than it may go */
    const from = await screen(page, { x: 32, y: (G1.y[0] + G1.y[1]) / 2 });
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x, from.y - 8 * from.scale, { steps: 8 });
    await page.mouse.up();
    const keeper = page.locator('.bt-keeper.away');
    /* its front face on the goal line, the rest of it in the goal */
    expect(Number(await keeper.getAttribute('data-out'))).toBeCloseTo(-G1.y[1], 1);
    await page.getByRole('button', { name: '✋ Pronto' }).click();
    await expect(game(page)).toHaveAttribute('data-phase', 'shot');
    /* the shot: the button straight back down the table, nowhere near anything */
    await flick(page, 'a', 0, 0, 20);
    await expect(game(page)).toHaveAttribute('data-turn', 'b', { timeout: 10000 });
    await expect(keeper).toHaveAttribute('data-out', '0.00');
    noProblems(watch);
  });

  test('the goals are as deep as the nets the physics has, a whole button deep, and all of them on the screen', async ({ page }) => {
    await open(page, chance());
    const nets = await page.evaluate(() => {
      const board = document.querySelector<SVGSVGElement>('.bt-table')!;
      const view = board.viewBox.baseVal;
      return [...board.querySelectorAll<SVGGraphicsElement>('.bt-net-floor')].map((n) => {
        /* in the table's units, whichever end it is drawn at */
        const r = n.getBoundingClientRect();
        const b = board.getBoundingClientRect();
        const k = view.height / b.height;
        return { top: view.y + (r.top - b.top) * k, bottom: view.y + (r.bottom - b.top) * k, viewTop: view.y, viewBottom: view.y + view.height };
      });
    });
    expect(nets).toHaveLength(2);
    for (const n of nets) {
      expect(n.bottom - n.top).toBeCloseTo(NET, 1);
      expect(NET).toBeGreaterThan(2 * R);
      expect(n.top).toBeGreaterThanOrEqual(n.viewTop);
      expect(n.bottom).toBeLessThanOrEqual(n.viewBottom);
    }
    const [top, bottom] = [...nets].sort((p, q) => p.top - q.top);
    expect(top.bottom).toBeCloseTo(0, 1);
    expect(bottom.top).toBeCloseTo(L, 1);
  });

  for (const rule of ['3', '1'] as const) {
    test(`the goleiros drawn are the ones the physics has, for the rule played (${rule} Toque${rule === '1' ? '' : 's'})`, async ({ page }) => {
      await open(page, chance({ rule }));
      const blocks = await page.evaluate(() => {
        const board = document.querySelector<SVGSVGElement>('.bt-table')!;
        const view = board.viewBox.baseVal;
        const b = board.getBoundingClientRect();
        const k = view.height / b.height;
        return [...board.querySelectorAll<SVGGraphicsElement>('.bt-keeper-block')].map((n) => {
          const r = n.getBoundingClientRect();
          return { w: r.width * k, top: view.y + (r.top - b.top) * k, bottom: view.y + (r.bottom - b.top) * k };
        });
      });
      const g = GOLEIROS[rule];
      expect(blocks).toHaveLength(2);
      const [top, bottom] = [...blocks].sort((p, q) => p.top - q.top);
      for (const block of blocks) expect(block.w).toBeCloseTo(g.w, 1);
      expect(top.top).toBeCloseTo(g.y[0], 1);
      expect(top.bottom).toBeCloseTo(g.y[1], 1);
      expect(bottom.top).toBeCloseTo(L - g.y[1], 1);
      expect(bottom.bottom).toBeCloseTo(L - g.y[0], 1);
    });
  }

  test('1 toque: on your turn you may move your own goleiro before your flick', async ({ page }) => {
    const watch = watchPage(page);
    await open(page, chance({ rule: '1', attack: false, ball: { x: 32, y: 60 }, a: [{ x: 32, y: 72 }, ...parked('a').slice(1)] }));
    await expect(page.locator('.bt-say')).toContainText('you may move your goleiro first');
    const line = L - (G1.y[0] + G1.y[1]) / 2;
    const from = await screen(page, { x: 32, y: line });
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 5 * from.scale, from.y - 3 * from.scale, { steps: 6 });
    await page.mouse.up();
    const keeper = page.locator('.bt-keeper.home');
    expect(Number(await keeper.getAttribute('data-x'))).toBeGreaterThan(34);
    expect(Number(await keeper.getAttribute('data-out'))).toBeGreaterThan(2);
    /* it is still your turn, and your flick still plays */
    await expect(game(page)).toHaveAttribute('data-turn', 'a');
    await flick(page, 'a', 0, 0, -40);
    await expect(game(page)).toHaveAttribute('data-turn', 'b', { timeout: 8000 });
    noProblems(watch);
  });

  test('3 toques: your own goleiro stays put on your turn', async ({ page }) => {
    await open(page, chance({ attack: false, ball: { x: 32, y: 60 }, a: [{ x: 32, y: 72 }, ...parked('a').slice(1)] }));
    const from = await screen(page, { x: 32, y: L - (G3.y[0] + G3.y[1]) / 2 });
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 5 * from.scale, from.y - 3 * from.scale, { steps: 6 });
    await page.mouse.up();
    await expect(page.locator('.bt-keeper.home')).toHaveAttribute('data-x', '32.00');
    await expect(page.locator('.bt-keeper.home')).toHaveAttribute('data-out', '0.00');
  });

  for (const narration of ['pt', 'en', 'off'] as const) {
    test(`"Pro gol!" is shouted as it is called, in Portuguese whichever commentator speaks, and not with none (${narration})`, async ({ page }) => {
      await recordSpeech(page, ['pt-BR']);
      await recordPlays(page);
      await open(page, chance(), { 'football-narration': narration });
      const call = page.getByRole('button', { name: '📣 Pro gol!' });
      /* red, and beating (still under Reduce Motion) */
      expect(await call.evaluate((b) => getComputedStyle(b).backgroundColor)).toBe('rgb(199, 54, 26)');
      await call.click();
      await expect(game(page)).toHaveAttribute('data-phase', 'placing');
      /* the recording where it was made, the device's Portuguese voice where not */
      const shouted = async (): Promise<boolean> => (await said(page)).includes(PT_CALL)
        || (await plays(page)).some((src) => src.endsWith(`/audio/${clipId(PT_CALL)}.mp3`));
      if (narration === 'off') {
        await page.waitForTimeout(500);
        expect(await shouted()).toBe(false);
      } else {
        await expect.poll(shouted).toBe(true);
      }
    });
  }

  /** said in his Portuguese voice, or played from his recording */
  const heardOne = async (page: Page, lines: string[]): Promise<boolean> => (await said(page)).some((t) => lines.includes(t))
    || (await plays(page)).some((src) => lines.some((line) => src.endsWith(`/audio/${clipId(line)}.mp3`)));

  test('Cobertura: armed, holding still lifts the ball over the goleiro and in; not armed, the same flick held is saved', async ({ page }) => {
    const watch = watchPage(page);
    /* the ball 22 out, a's button behind it, their goleiro straight in the way */
    const ball = { x: 32, y: 22 };
    const me = { x: 32, y: 22 + R + BALL + 2 };
    const setup = chance({ ball, a: [me, ...parked('a').slice(1)], keepers: { a: 32, b: 32 } });
    /* a speed that a full chip puts in, a little off either way, and that goes to the goleiro low */
    const shot = (vy: number, lift: number) => simulate({ ball, us: [me], them: parked('b'), keeper: 32 }, { button: 0, vx: 0, vy, lift });
    const vy = [-61, -60, -62, -59].find((v) => [0.96, 1, 1.04].every((k) => shot(v * k, 1).goal && !shot(v * k, 0).goal))!;
    expect(vy).toBeDefined();
    await open(page, setup);
    await page.getByRole('button', { name: '📣 Pro gol!' }).click();
    await page.getByRole('button', { name: '✋ Pronto' }).click();
    const chip = page.getByRole('button', { name: '🌈 Cobertura' });
    await expect(chip).toHaveAttribute('aria-pressed', 'false');
    await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.bt-say')).toContainText('hold still while the ring fills');
    /* the ball noted as it goes up */
    await page.evaluate(() => {
      const w = window as unknown as { __up: boolean };
      w.__up = false;
      new MutationObserver(() => { if (document.querySelector('.bt-ball[data-up]')) w.__up = true; })
        .observe(document.querySelector('.bt-table')!, { attributes: true, subtree: true, attributeFilter: ['data-up'] });
    });
    const lift = await held(page, 'a', 0, 0, vy, 1600);
    expect(lift).toBe(1);
    await expect(game(page)).toHaveAttribute('data-event', 'goal', { timeout: 10000 });
    expect(await page.evaluate(() => (window as unknown as { __up: boolean }).__up)).toBe(true);
    /* nothing of it left on the table */
    await expect(page.locator('.bt-lift')).toBeHidden();
    await expect(page.locator('.bt-lift-dots circle')).toHaveCount(0);
    noProblems(watch);
  });

  for (const reduced of [false, true]) {
    test(`a called shot from the TV camera: the table tilted, the goals and goleiros standing, then straight above again${reduced ? ' (never under Reduce Motion)' : ''}`, async ({ page }) => {
      const watch = watchPage(page);
      if (reduced) await page.emulateMedia({ reducedMotion: 'reduce' });
      await open(page, chance());
      /* what the camera did, noted as it happened */
      await page.evaluate(() => {
        const w = window as unknown as { __tv: { tilted: boolean; posts: number; keepers: number; ball: boolean } };
        w.__tv = { tilted: false, posts: 0, keepers: 0, ball: false };
        new MutationObserver(() => {
          if (!document.querySelector('.bt-table.tv')) return;
          w.__tv.tilted = true;
          w.__tv.posts = Math.max(w.__tv.posts, document.querySelectorAll('.bt-tv .tv-post').length);
          w.__tv.keepers = Math.max(w.__tv.keepers, document.querySelectorAll('.bt-tv .tv-keeper').length);
          if (document.querySelector('.bt-tv .tv-ball')) w.__tv.ball = true;
        }).observe(document.querySelector('.bt-wrap')!, { attributes: true, childList: true, subtree: true });
      });
      /* an ordinary flick is seen from above */
      await page.getByRole('button', { name: '📣 Pro gol!' }).click();
      expect(await page.evaluate(() => (window as unknown as { __tv: { tilted: boolean } }).__tv.tilted)).toBe(false);
      await page.getByRole('button', { name: '✋ Pronto' }).click();
      const plan = oneTouch({ ball: { x: 32, y: 30 }, us: [{ x: 32, y: 42 }], them: parked('b'), keeper: 32 }, [0], false)!;
      await flick(page, 'a', 0, plan.flicks[0].vx, plan.flicks[0].vy);
      await expect(game(page)).toHaveAttribute('data-event', /./, { timeout: 10000 });
      const tv = await page.evaluate(() => (window as unknown as { __tv: { tilted: boolean; posts: number; keepers: number; ball: boolean } }).__tv);
      if (reduced) {
        expect(tv.tilted).toBe(false);
      } else {
        expect(tv.tilted).toBe(true);
        /* both goals' posts and crossbars, both goleiros' blocks, and the ball */
        expect(tv.posts).toBe(6);
        expect(tv.keepers).toBe(8);
        expect(tv.ball).toBe(true);
      }
      /* and back to straight above, nothing of it left */
      await expect(page.locator('.bt-table')).not.toHaveClass(/tv/, { timeout: 5000 });
      expect(await page.locator('.bt-table').evaluate((t) => (t as SVGSVGElement).style.transform)).toBe('');
      await expect(page.locator('.bt-tv > *')).toHaveCount(0);
      noProblems(watch);
    });
  }

  test('a called shot saved, play on: ready only once the camera is straight above, and a flick at once is taken', async ({ page }) => {
    const watch = watchPage(page);
    await open(page, chance());
    await page.getByRole('button', { name: '📣 Pro gol!' }).click();
    await page.getByRole('button', { name: '✋ Pronto' }).click();
    /* every state the screen is in, and where the camera was as it got there */
    await page.evaluate(() => {
      const w = window as unknown as { __states: string[] };
      w.__states = [];
      const g = document.querySelector<HTMLElement>('.game')!;
      new MutationObserver(() => {
        const cam = document.querySelector<HTMLElement>('.bt-wrap')!.dataset.camera;
        if (w.__states.at(-1)?.startsWith(`${g.dataset.state} `)) return;
        w.__states.push(`${g.dataset.state} ${cam}`);
      }).observe(g, { attributes: true, attributeFilter: ['data-state'] });
    });
    /* straight at the goleiro in the middle: saved */
    await flick(page, 'a', 0, 0, -60);
    await expect(page.locator('.bt-wrap')).toHaveAttribute('data-camera', 'shot');
    await expect(game(page)).toHaveAttribute('data-state', 'ready', { timeout: 10000 });
    await expect(game(page)).toHaveAttribute('data-phase', 'play');
    /* ready came with the table flat, never while it was tilted */
    await expect(page.locator('.bt-wrap')).toHaveAttribute('data-camera', 'above');
    await expect(page.locator('.bt-table')).not.toHaveClass(/tv/);
    const states = await page.evaluate(() => (window as unknown as { __states: string[] }).__states);
    expect(states.filter((x) => x.startsWith('ready '))).toEqual(['ready above']);
    /* and the first finger is a flick */
    await flick(page, 'a', 0, 0, -30);
    await expect.poll(() => page.evaluate(() => (window as unknown as { __states: string[] }).__states.filter((x) => x.startsWith('playing')).length)).toBe(2);
    noProblems(watch);
  });

  test('not armed, holding still lifts nothing: the same flick goes low, to the goleiro', async ({ page }) => {
    const ball = { x: 32, y: 22 };
    const me = { x: 32, y: 22 + R + BALL + 2 };
    await open(page, chance({ ball, a: [me, ...parked('a').slice(1)], keepers: { a: 32, b: 32 } }));
    await page.getByRole('button', { name: '📣 Pro gol!' }).click();
    await page.getByRole('button', { name: '✋ Pronto' }).click();
    await held(page, 'a', 0, 0, -60, 1600);
    await expect(game(page)).toHaveAttribute('data-event', /./, { timeout: 10000 });
    await expect(game(page)).not.toHaveAttribute('data-event', 'goal');
    await expect(page.locator('.bt-ball[data-up]')).toHaveCount(0);
  });

  test('the commentator: "Lá vem ele!" once the goleiro is placed and Pronto is tapped', async ({ page }) => {
    await recordSpeech(page, ['pt-BR']);
    await recordPlays(page);
    await open(page, chance());
    await page.getByRole('button', { name: '📣 Pro gol!' }).click();
    expect(await heardOne(page, PT_SHOTS)).toBe(false);
    await page.getByRole('button', { name: '✋ Pronto' }).click();
    await expect.poll(() => heardOne(page, PT_SHOTS)).toBe(true);
  });

  test('the commentator: "Perigo!" when a flick leaves the ball in their area, and not before', async ({ page }) => {
    const watch = watchPage(page);
    await recordSpeech(page, ['pt-BR']);
    await recordPlays(page);
    /* a's button behind the ball outside their area: a push into it, short of the goleiro, a degree or 5% either way */
    const ball = { x: 32, y: 30 };
    const me = { x: 32, y: 42 };
    const vy = [-32, -34, -36, -38, -40].find((v) => [0.95, 1, 1.05].every((k) => {
      const shot = simulate({ ball, us: [me], them: parked('b'), keeper: 32 }, { button: 0, vx: 0, vy: v * k });
      return !shot.goal && shot.end.ball.y < MARKS.penalty[1] - 1;
    }))!;
    expect(vy).toBeDefined();
    await open(page, chance({ ball, a: [me, ...parked('a').slice(1)] }));
    expect(await heardOne(page, PT_DANGER)).toBe(false);
    await flick(page, 'a', 0, 0, vy);
    await expect(game(page)).toHaveAttribute('data-event', /./, { timeout: 10000 });
    await expect.poll(() => heardOne(page, PT_DANGER)).toBe(true);
    noProblems(watch);
  });

  test('the commentator: a called shot off the post that stays out is "Na trave!"', async ({ page }) => {
    const watch = watchPage(page);
    await recordSpeech(page, ['pt-BR']);
    await recordPlays(page);
    /* the ball at the edge of the area, the button lined up behind it at the near post, the goleiro by the far one */
    const ball = { x: 32, y: 26 };
    const at = { x: MOUTH[0] - 1, y: 0 };
    const d = Math.sqrt((at.x - ball.x) ** 2 + (at.y - ball.y) ** 2);
    const dir = { x: (at.x - ball.x) / d, y: (at.y - ball.y) / d };
    const me = { x: ball.x - dir.x * (R + BALL + 4), y: ball.y - dir.y * (R + BALL + 4) };
    const keeper = MOUTH[1] - G3.w / 2;
    const f = { vx: dir.x * 80, vy: dir.y * 80 };
    /* off the post and out, and still so a degree either way and 5% harder or
       softer: a finger's drag comes out a little differently in each browser */
    for (const a of [-0.02, 0, 0.02]) for (const k of [0.95, 1, 1.05]) {
      const vx = (f.vx * Math.cos(a) - f.vy * Math.sin(a)) * k;
      const vy = (f.vx * Math.sin(a) + f.vy * Math.cos(a)) * k;
      const shot = simulate({ ball, us: [me], them: parked('b'), keeper }, { button: 0, vx, vy });
      expect(shot.goal).toBe(false);
      expect(shot.bumps.map((b) => b.what)).toContain('post');
    }
    await open(page, chance({ ball, a: [me, ...parked('a').slice(1)], keepers: { a: 32, b: keeper } }));
    await page.getByRole('button', { name: '📣 Pro gol!' }).click();
    await page.getByRole('button', { name: '✋ Pronto' }).click();
    await flick(page, 'a', 0, f.vx, f.vy);
    /* played out: whether the turn passes depends on where the ball ends up, not on the post */
    await expect(game(page)).toHaveAttribute('data-event', /./, { timeout: 10000 });
    /* his recording where one was made, and the device's Portuguese voice where not */
    const called = async (): Promise<boolean> => (await said(page)).some((t) => PT_POSTS.includes(t))
      || (await plays(page)).some((src) => PT_POSTS.some((line) => src.endsWith(`/audio/${clipId(line)}.mp3`)));
    await expect.poll(called).toBe(true);
    noProblems(watch);
  });

  test('a slow shot that stops across the line: no goal, the ball touches the line drawn, and the note says it is on the line', async ({ page }) => {
    const watch = watchPage(page);
    /* straight at the middle of the goal, just hard enough to stop across
       the line, and still so a degree either way and 5% harder or softer */
    const ball = { x: 32, y: 14 };
    const me = { x: 32, y: 14 + R + BALL + 3 };
    const keeper = MOUTH[0] + G3.w / 2;
    for (const a of [-0.02, 0, 0.02]) for (const k of [0.95, 1, 1.05]) {
      const shot = simulate({ ball, us: [me], them: parked('b'), keeper }, { button: 0, vx: 29 * Math.sin(a) * k, vy: -29 * Math.cos(a) * k });
      expect(shot.goal).toBe(false);
      expect(onTheLine(shot.end.ball)).toBe(true);
    }
    await open(page, chance({ ball, a: [me, ...parked('a').slice(1)], keepers: { a: 32, b: keeper } }));
    await flick(page, 'a', 0, 0, -29);
    await expect(page.locator('.say-words')).toContainText('On the line! The whole ball has to cross it.', { timeout: 10000 });
    await expect(page.locator('.say-words')).toContainText('Bola do goleiro!');
    await expect(game(page)).toHaveAttribute('data-score', '0-0');
    /* what is seen is what counts: the ball's edge is still on the goal line drawn */
    const { ballEdge, lineOuter, lineInner } = await page.evaluate(() => {
      const border = [...document.querySelectorAll<SVGRectElement>('.bt-table rect.bt-line')].find((r) => Number(r.getAttribute('height')) > 50)!;
      const half = parseFloat(getComputedStyle(border).strokeWidth) / 2;
      const top = Number(border.getAttribute('y'));
      const b = document.querySelector('.bt-ball-face')!.getBoundingClientRect();
      const t = document.querySelector('.bt-table')!.getBoundingClientRect();
      const view = (document.querySelector('.bt-table') as SVGSVGElement).viewBox.baseVal;
      /* the ball's bottom edge, the one nearest the pitch, in table units */
      return { ballEdge: view.y + ((b.bottom - t.top) / t.height) * view.height, lineOuter: top - half, lineInner: top + half };
    });
    expect(lineOuter).toBeCloseTo(0, 3);
    expect(ballEdge).toBeGreaterThan(lineOuter + 0.05);
    /* at the line, not out on the pitch */
    expect(ballEdge).toBeLessThan(lineInner + 2 * BALL);
    /* then it is their goleiro's: a goal kick, out in their small area */
    await expect(page.locator('.say-words')).toContainText('Goal kick to', { timeout: 6000 });
    await expect(game(page)).toHaveAttribute('data-turn', 'b');
    await expect(game(page)).toHaveAttribute('data-event', 'keeper-ball');
    noProblems(watch);
  });

  test('the lines drawn are where the rules have them: goal lines, areas, spots, as wide as the rules count them', async ({ page }) => {
    await open(page, chance());
    const drawn = await page.evaluate(() => {
      const rects = [...document.querySelectorAll<SVGRectElement>('.bt-table rect.bt-line')].map((r) => {
        const half = parseFloat(getComputedStyle(r).strokeWidth) / 2;
        const [x, y, w, h] = ['x', 'y', 'width', 'height'].map((a) => Number(r.getAttribute(a)));
        /* the outer edges of the paint: left, top, right, bottom */
        return { width: 2 * half, edges: [x - half, y - half, x + w + half, y + h + half] };
      });
      const spots = [...document.querySelectorAll<SVGCircleElement>('.bt-table circle.bt-spot')].map((c) => Number(c.getAttribute('cy')));
      return { rects, spots };
    });
    const close = (a: number[], b: number[]): boolean => a.every((n, i) => Math.abs(n - b[i]) < 0.001);
    expect(drawn.rects.every((r) => Math.abs(r.width - LINE) < 0.001)).toBe(true);
    const [penW, penD] = MARKS.penalty;
    const [boxW, boxD] = MARKS.box;
    const want = [
      /* the goal lines' outer edges on the line the posts stand on */
      ['the goal lines', (e: number[]) => Math.abs(e[1]) < 0.001 && Math.abs(e[3] - L) < 0.001],
      /* each area's outer edges where the rules end it (a foul in the area; the goleiro's small area) */
      ['the top penalty area', (e: number[]) => close(e, [(W - penW) / 2, 0, (W + penW) / 2, penD])],
      ['the bottom penalty area', (e: number[]) => close(e, [(W - penW) / 2, L - penD, (W + penW) / 2, L])],
      ['the top small area', (e: number[]) => close(e, [(W - boxW) / 2, 0, (W + boxW) / 2, boxD])],
      ['the bottom small area', (e: number[]) => close(e, [(W - boxW) / 2, L - boxD, (W + boxW) / 2, L])],
    ] as const;
    for (const [what, fits] of want) expect(drawn.rects.some((r) => fits(r.edges)), what).toBe(true);
    /* the spots where the ball is put for a penalty, and the middle */
    expect(drawn.spots.sort((a, b) => a - b)).toEqual([MARKS.spot, L / 2, L - MARKS.spot]);
  });

  test('has no accessibility violations', async ({ page }) => {
    await open(page, chance());
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });
});
