/* The settings behind the ⚙, and picking teams before a match. */

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { noProblems, pastLineups, recordSpeech, said, seed, watchPage } from './helpers';

/** a picture from the device: one red pixel, as a PNG */
const PICTURE = {
  name: 'crest.png', mimeType: 'image/png',
  buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64'),
};

test.describe('Settings', () => {
  test('the ⚙ opens them; goals to win and the computer level stick, and a match is played to them', async ({ page }) => {
    const watch = watchPage(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
    await page.getByRole('button', { name: '5 goals' }).click();
    await page.getByRole('button', { name: 'Hard' }).click();
    await expect(page.getByRole('button', { name: '5 goals' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: '3 goals' })).toHaveAttribute('aria-pressed', 'false');
    await page.getByRole('button', { name: 'Back to the start' }).click();
    expect(await page.evaluate(() => [localStorage.getItem('fdb:goals'), localStorage.getItem('fdb:level')])).toEqual(['5', '"hard"']);
    /* and they are there the next time */
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByRole('button', { name: '5 goals' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'Hard' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Back to the start' }).click();
    await page.getByRole('link', { name: '2 players' }).click();
    await page.getByRole('button', { name: 'Kick off' }).click();
    await pastLineups(page);
    await expect(page.locator('.toss')).toContainText('First to 5 goals');
    noProblems(watch);
  });

  test('on the clock instead of to goals: one choice of the two, kept, and a match is played in two halves', async ({ page }) => {
    const watch = watchPage(page);
    await page.goto('/#/settings');
    await expect(page.getByRole('button', { name: '3 goals' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: '⏱ 2 × 6 turns' }).click();
    await expect(page.getByRole('button', { name: '⏱ 2 × 6 turns' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: '3 goals' })).toHaveAttribute('aria-pressed', 'false');
    expect(await page.evaluate(() => localStorage.getItem('fdb:half'))).toBe('6');
    await page.getByRole('button', { name: 'Back to the start' }).click();
    await page.getByRole('link', { name: '2 players' }).click();
    await page.getByRole('button', { name: 'Kick off' }).click();
    await pastLineups(page);
    await expect(page.locator('.toss')).toContainText('Two halves of 6 turns each');
    await expect(page.locator('.bt-clock')).toHaveText('⏱ 1st half · 12 turns left', { timeout: 8000 });
    /* and back to goals */
    await page.goto('/#/settings');
    await expect(page.getByRole('button', { name: '⏱ 2 × 6 turns' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: '5 goals' }).click();
    expect(await page.evaluate(() => [localStorage.getItem('fdb:goals'), localStorage.getItem('fdb:half')])).toEqual(['5', '0']);
    noProblems(watch);
  });

  test('buttons a side: four unless five is picked, and a match is played with them', async ({ page }) => {
    const watch = watchPage(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByRole('button', { name: '4 and a goleiro' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: '5 and a goleiro' }).click();
    expect(await page.evaluate(() => localStorage.getItem('fdb:buttons'))).toBe('5');
    await page.getByRole('button', { name: 'Back to the start' }).click();
    await page.getByRole('link', { name: '2 players' }).click();
    await page.getByRole('button', { name: 'Kick off' }).click();
    await pastLineups(page);
    await expect(page.locator('.game')).toHaveAttribute('data-phase', 'kickoff', { timeout: 6000 });
    await expect(page.locator('.bt-btn.us')).toHaveCount(5);
    await expect(page.locator('.bt-btn.them')).toHaveCount(5);
    noProblems(watch);
  });

  test('the rule: 3 toques unless 1 toque is picked, and the match says which', async ({ page }) => {
    const watch = watchPage(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByRole('button', { name: '3 toques' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: '1 toque' }).click();
    expect(await page.evaluate(() => localStorage.getItem('fdb:rule'))).toBe('"1"');
    await page.getByRole('button', { name: 'Back to the start' }).click();
    await page.getByRole('link', { name: '2 players' }).click();
    await page.getByRole('button', { name: 'Kick off' }).click();
    await pastLineups(page);
    await expect(page.locator('.toss')).toContainText('1 toque');
    noProblems(watch);
  });

  test('the words are read aloud, unless that is turned off', async ({ page }) => {
    await recordSpeech(page);
    await page.goto('/#/treino');
    await expect(page.locator('.bt-say')).toContainText('Pull back a button');
    await expect.poll(async () => (await said(page)).join(' ')).toContain('Pull back a button');
  });

  test('turned off, the words are not read aloud', async ({ page }) => {
    await recordSpeech(page);
    await seed(page, { 'read-aloud': false, 'football-narration': 'off' });
    await page.goto('/#/treino');
    await expect(page.locator('.bt-say')).toContainText('Pull back a button');
    await page.waitForTimeout(500);
    expect(await said(page)).toEqual([]);
  });

  test('a crest for any team: tap its shirt, add a picture, and remove it again', async ({ page }) => {
    const watch = watchPage(page);
    await page.goto('/#/settings');
    const crests = page.getByRole('group', { name: 'Team for a crest' });
    await crests.getByRole('button', { name: 'Brazil' }).click();
    await expect(crests.getByRole('button', { name: 'Brazil' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.settings .crest .none')).toHaveText('No crest');
    await page.locator('.settings .crest-btn input[type="file"]').setInputFiles(PICTURE);
    await expect(page.locator('.settings .crest-said')).toHaveText('Crest saved for Brazil, on this device.');
    await expect(page.getByRole('img', { name: 'The crest for Brazil' })).toBeVisible();
    await expect(page.locator('.settings .crest-btn')).toHaveText('📷 Change crest: Brazil');
    await expect(crests.locator('.team[data-team="brazil"] .pk-crest')).toHaveCount(1);
    /* the crest button opens the photo picker; the button beside it is not under it */
    const chooser = page.waitForEvent('filechooser');
    await page.locator('.settings .crest-btn').click();
    await chooser;
    await page.getByRole('button', { name: 'Remove' }).click();
    await expect(page.locator('.settings .crest-said')).toHaveText('Removed.');
    await expect(crests.locator('.team[data-team="brazil"] .pk-crest')).toHaveCount(0);
    noProblems(watch);
  });

  test("a club with no crest wears its initials on a plain shield, on its shirt, its buttons and its goleiro; a crest added goes on instead", async ({ page }) => {
    const watch = watchPage(page);
    await seed(page, { 'team-a': 'real-madrid', 'team-b': 'barcelona' });
    await page.goto('/#/settings');
    const crests = page.getByRole('group', { name: 'Team for a crest' });
    /* a club's shirt: its initials; a country's: nothing on the chest, its flag is by its name */
    await expect(crests.locator('.team[data-team="real-madrid"] .pk-plain')).toHaveAttribute('data-initials', 'RM');
    await expect(crests.locator('.team[data-team="psg"] .pk-plain')).toHaveAttribute('data-initials', 'PSG');
    await expect(crests.locator('.team[data-team="brazil"] .pk-plain')).toHaveCount(0);
    /* on the table: every button of each club, and its goleiro */
    await page.goto('/#/partida');
    await pastLineups(page);
    await expect(page.locator('.bt-btn.us')).toHaveCount(4);
    const initials = (sel: string) => page.locator(sel).evaluateAll((gs) => gs.map((g) => g.getAttribute('data-initials')));
    expect(await initials('.bt-table .bt-btn.us .bt-plain')).toEqual(['RM', 'RM', 'RM', 'RM']);
    expect(await initials('.bt-table .bt-btn.them .bt-plain')).toEqual(['B', 'B', 'B', 'B']);
    await expect(page.locator('.bt-keeper.home .bt-keeper-plain')).toHaveAttribute('data-initials', 'RM');
    await expect(page.locator('.bt-keeper.away .bt-keeper-plain')).toHaveAttribute('data-initials', 'B');
    /* the letters drawn once each, out of sight, and shown on every shield */
    await expect(page.locator('#crest-letters')).toHaveCount(1);
    await expect(page.locator('#crest-letters-RM')).toHaveText('RM');
    await expect(page.locator('.bt-table .bt-btn.us use[href="#crest-letters-RM"]')).toHaveCount(4);
    /* a crest added for Real Madrid: worn instead, and Barcelona keep theirs */
    await page.goto('/#/settings');
    await crests.getByRole('button', { name: 'Real Madrid' }).click();
    await page.locator('.settings .crest-btn input[type="file"]').setInputFiles(PICTURE);
    await expect(page.locator('.settings .crest-said')).toHaveText('Crest saved for Real Madrid, on this device.');
    await expect(crests.locator('.team[data-team="real-madrid"] .pk-crest')).toHaveCount(1);
    await expect(crests.locator('.team[data-team="real-madrid"] .pk-plain')).toHaveCount(0);
    await page.goto('/#/partida');
    await pastLineups(page);
    await expect(page.locator('.bt-table .bt-btn.us .bt-crest')).toHaveCount(4);
    await expect(page.locator('.bt-table .bt-btn.us .bt-plain')).toHaveCount(0);
    await expect(page.locator('.bt-keeper.home .bt-keeper-crest')).toHaveCount(1);
    await expect(page.locator('.bt-table .bt-btn.them .bt-plain')).toHaveCount(4);
    noProblems(watch);
  });

  test("a team's players: a number and a name changed, kept, and back to the real squad", async ({ page }) => {
    const watch = watchPage(page);
    await page.goto('/#/settings');
    await page.getByRole('group', { name: 'Team for a crest' }).getByRole('button', { name: 'Brazil' }).click();
    const name = page.getByRole('textbox', { name: 'Forward 1: name' });
    await expect(name).toHaveValue('Vinícius Júnior');
    await name.fill('Pelé');
    await name.press('Tab');
    const number = page.getByRole('spinbutton', { name: 'Forward 1: number' });
    await number.fill('10');
    await number.press('Tab');
    await expect(page.locator('.settings .players-said')).toContainText('Saved');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('fdb:players') ?? '{}').brazil[5])).toEqual({ name: 'Pelé', n: 10 });
    /* and they are there the next time */
    await page.reload();
    await page.getByRole('group', { name: 'Team for a crest' }).getByRole('button', { name: 'Brazil' }).click();
    await expect(page.getByRole('textbox', { name: 'Forward 1: name' })).toHaveValue('Pelé');
    await page.getByRole('button', { name: '↺ Back to the real squad' }).click();
    await expect(page.getByRole('textbox', { name: 'Forward 1: name' })).toHaveValue('Vinícius Júnior');
    await expect(page.getByRole('spinbutton', { name: 'Forward 1: number' })).toHaveValue('7');
    noProblems(watch);
  });

  test("who plays: Pelé ticked in for a midfielder, kept, and he is on the table", async ({ page }) => {
    const watch = watchPage(page);
    await page.goto('/#/settings');
    await page.getByRole('group', { name: 'Team for a crest' }).getByRole('button', { name: 'Brazil' }).click();
    const pele = page.getByRole('button', { name: 'Midfielder 3, Pelé: plays' });
    await expect(pele).toHaveAttribute('aria-pressed', 'false');
    await pele.click();
    await expect(page.locator('.settings .players-said')).toHaveText('Five outfield players already play: take one off first.');
    await page.getByRole('button', { name: 'Midfielder 2, João Gomes: plays' }).click();
    await pele.click();
    await expect(pele).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.settings .players-said')).toHaveText('Pelé plays.');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('fdb:lineup') ?? '{}').brazil)).toEqual([0, 1, 2, 3, 5, 8]);
    /* kept for next time; and the first six come back with one tap */
    await page.reload();
    await page.getByRole('group', { name: 'Team for a crest' }).getByRole('button', { name: 'Brazil' }).click();
    await expect(page.getByRole('button', { name: 'Midfielder 3, Pelé: plays' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: '↺ The first six play' }).click();
    await expect(page.getByRole('button', { name: 'Midfielder 3, Pelé: plays' })).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByRole('button', { name: 'Midfielder 2, João Gomes: plays' })).toHaveAttribute('aria-pressed', 'true');
    noProblems(watch);
  });

  test('has no accessibility violations', async ({ page }) => {
    await page.goto('/#/settings');
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });
});

async function expectButton(page: Page, side: 'us' | 'them', outside: string, centre: string): Promise<void> {
  const button = page.locator(`.bt-btn.${side}`).first();
  await expect(button.locator('.bt-rim')).toHaveAttribute('fill', outside);
  await expect(button.locator('.bt-side')).toHaveAttribute('fill', outside);
  await expect(button.locator('.bt-face')).toHaveAttribute('fill', centre);
}

test.describe('Picking teams', () => {
  test('1 player: your team and the computer\'s, kept for next time, and the match plays in their colours', async ({ page }) => {
    const watch = watchPage(page);
    await page.goto('/');
    await page.getByRole('link', { name: '1 player' }).click();
    const yours = page.getByRole('group', { name: 'Your team' });
    const theirs = page.getByRole('group', { name: 'Computer' });
    await expect(yours.locator('[data-team="brazil"] .pk-shorts')).toHaveAttribute('fill', '#1F3FA8');
    await expect(yours.locator('[data-team="australia"] .pk-shorts')).toHaveAttribute('fill', '#00843D');
    await expect(yours.getByRole('button')).toHaveCount(24);
    const list = (await page.locator('.pick-list').boundingBox())!;
    const kick = (await page.locator('.btn.kick').boundingBox())!;
    expect(list.y + list.height <= kick.y || kick.x + kick.width <= list.x).toBe(true);
    expect(kick.y + kick.height).toBeLessThanOrEqual(page.viewportSize()!.height);
    await yours.getByRole('button', { name: 'Brazil' }).click();
    await expect(yours.getByRole('button', { name: 'Brazil' })).toHaveAttribute('aria-pressed', 'true');
    /* the computer cannot play as Brazil too */
    await page.getByRole('button', { name: /^Computer/ }).click();
    await expect(theirs.locator('[data-team="any"]')).toBeVisible();
    await expect(theirs.locator('[data-team="any"] .pk-kit')).toHaveCount(0);
    await expect(theirs.getByRole('button', { name: 'Brazil' })).toBeDisabled();
    await theirs.getByRole('button', { name: 'Argentina' }).click();
    await page.getByRole('button', { name: 'Kick off' }).click();
    await expect(page).toHaveURL(/#\/computador$/);
    const score = page.locator('.match-score');
    await expect(score).toHaveAccessibleName('Brazil 0, Argentina 0');
    await expect(score.locator('.team-flag[data-country="brazil"]')).toBeVisible();
    await expect(score.locator('.team-flag[data-country="argentina"]')).toBeVisible();
    await expect(score.locator('.pk-kit')).toHaveCount(0);
    await expectButton(page, 'us', '#FFD500', '#1F3FA8');
    await expectButton(page, 'them', '#75AADB', '#1B1B3A');
    /* kept: the same picks next time */
    await page.goto('/#/teams-1');
    await expect(yours.getByRole('button', { name: 'Brazil' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: /^Computer/ }).click();
    await expect(theirs.getByRole('button', { name: 'Argentina' })).toHaveAttribute('aria-pressed', 'true');
    noProblems(watch);
  });

  test('only the top card changes kits, and the visiting team wears it on the table', async ({ page }) => {
    const watch = watchPage(page);
    await page.goto('/#/teams-2');
    const [bottom, top] = [page.getByRole('group', { name: 'Bottom player' }), page.getByRole('group', { name: 'Top player' })];
    await bottom.getByRole('button', { name: 'Liverpool' }).click();
    await page.getByRole('button', { name: /^Top player/ }).click();
    await top.getByRole('button', { name: 'Manchester United' }).click();
    const visiting = page.locator('.pick-side').last();
    const shirt = '.pk-kit g[clip-path] > rect:first-child';
    await expect(visiting.locator(shirt)).toHaveAttribute('fill', '#FFFFFF');
    await expect(visiting.locator('.pk-shorts')).toHaveAttribute('fill', '#111111');
    await expect(top.locator('[data-team="man-united"]').locator(shirt)).toHaveAttribute('fill', '#DA291C');
    await page.getByRole('button', { name: /^Bottom player/ }).click();
    await expect(bottom.getByRole('button', { name: 'Manchester United' })).toBeDisabled();
    await bottom.getByRole('button', { name: 'Brazil' }).click();
    await expect(visiting.locator(shirt)).toHaveAttribute('fill', '#DA291C');
    await bottom.getByRole('button', { name: 'Liverpool' }).click();
    await page.getByRole('button', { name: 'Kick off' }).click();
    /* Liverpool's shorts match the shirt, so the centre uses the white trim.
       United's away button has a black centre, but the goleiro keeps red bands. */
    await expectButton(page, 'us', '#C8102E', '#FFFFFF');
    await expectButton(page, 'them', '#FFFFFF', '#111111');
    await expect(page.locator('.bt-keeper.away .bt-keeper-block')).toHaveAttribute('fill', '#FFFFFF');
    await expect(page.locator('.bt-keeper.away .bt-keeper-band').first()).toHaveAttribute('fill', '#DA291C');
    await expect(page.locator('.score-side').last().locator(shirt)).toHaveAttribute('fill', '#FFFFFF');
    noProblems(watch);
  });

  test('the flags distinguish Brazil and Australia so both keep their yellow shirts', async ({ page }) => {
    await seed(page, { 'team-a': 'brazil' });
    await page.goto('/#/teams-2');
    await page.getByRole('button', { name: /^Top player/ }).click();
    await page.getByRole('button', { name: 'Australia' }).click();
    const shirts = page.locator('.pick-side .pk-kit g[clip-path] > rect:first-child');
    await expect(shirts.first()).toHaveAttribute('fill', '#FFD500');
    await expect(shirts.last()).toHaveAttribute('fill', '#FFCD00');
    await page.getByRole('button', { name: 'Kick off' }).click();
    await expectButton(page, 'us', '#FFD500', '#1F3FA8');
    await expectButton(page, 'them', '#FFCD00', '#00843D');
  });

  test('"Change teams" at full time goes back to picking them', async ({ page }) => {
    /* side a one goal from winning, the ball in front of b's goal and b's goleiro aside */
    const parked = (side: 'a' | 'b'): { x: number; y: number }[] => [
      { x: 6, y: side === 'a' ? 92 : 6 }, { x: 58, y: side === 'a' ? 92 : 6 },
      { x: 6, y: side === 'a' ? 76 : 22 }, { x: 58, y: side === 'a' ? 76 : 22 }, { x: 58, y: side === 'a' ? 60 : 38 },
    ];
    await seed(page, { 'match-setup': {
      turn: 'a', phase: 'play', touches: 0, used: [], attack: true, penalty: false, out: [], score: { a: 2, b: 0 },
      ball: { x: 32, y: 30 }, a: [{ x: 32, y: 42 }, ...parked('a').slice(1)], b: parked('b'), keepers: { a: 32, b: 23 },
    } });
    await page.goto('/#/partida');
    await page.getByRole('button', { name: '📣 Pro gol!' }).click();
    await page.getByRole('button', { name: '✋ Pronto' }).click();
    /* straight up the middle, past the goleiro standing at the post */
    const box = (await page.locator('.bt-table').boundingBox())!;
    const { VIEW, PULL } = await import('../../src/content/botao');
    const scale = box.width / VIEW.w;
    const [x, y] = [box.x + (32 - VIEW.x) * scale, box.y + (42 - VIEW.y) * scale];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + (90 / PULL) * scale, { steps: 6 });
    await page.mouse.up();
    await expect(page.locator('.win')).toContainText('É campeão!', { timeout: 10000 });
    await page.getByRole('button', { name: 'Change teams' }).click();
    await expect(page).toHaveURL(/#\/teams-2$/);
    await expect(page.getByRole('button', { name: 'Kick off' })).toBeVisible();
  });

  test('a crest for the team picked, from a picture: every shirt of that team wears it', async ({ page }) => {
    const watch = watchPage(page);
    await page.goto('/#/teams-2');
    await page.getByRole('group', { name: 'Bottom player' }).getByRole('button', { name: 'Palmeiras' }).click();
    const add = page.locator('.crest-btn');
    await expect(add.locator('input')).toHaveAccessibleName('Add a crest for Palmeiras');
    await add.locator('input[type="file"]').setInputFiles(PICTURE);
    await expect(page.locator('.pick-said')).toHaveText('Crest saved for Palmeiras, on this device.');
    await expect(add.locator('input')).toHaveAccessibleName('Change crest for Palmeiras');
    for (const kit of [page.locator('.team[data-team="palmeiras"]'), page.locator('.pick-side[aria-pressed=true]')]) {
      await expect(kit.locator('.pk-crest')).toHaveCount(1);
      await expect(kit.locator('.pk-shorts')).toHaveCount(1);
    }
    expect(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('fdb:crests') ?? '{}')))).toEqual(['palmeiras']);
    /* Anyone, at the top, has no crest to add */
    await page.getByRole('button', { name: /^Top player/ }).click();
    await expect(add).toBeHidden();
    await page.getByRole('group', { name: 'Top player' }).getByRole('button', { name: 'Flamengo' }).click();
    await page.getByRole('button', { name: 'Kick off' }).click();
    const sides = page.locator('.score-side');
    await expect(sides.first().locator('.team-crest')).toBeVisible();
    await expect(sides.first().locator('.pk-kit')).toHaveCount(0);
    await expect(sides.last().locator('.pk-kit')).toBeVisible();
    await expect(sides.last().locator('.pk-shorts')).toHaveCount(0);
    await expect(page.locator('.match-score')).toHaveAccessibleName('Palmeiras 0, Flamengo 0');
    noProblems(watch);
  });

  test('a crest confirmation does not move the next team out from under a double tap', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/#/teams-2');
    await page.locator('.crest-btn input').setInputFiles(PICTURE);
    await expect(page.locator('.pick-said')).toContainText('Crest saved');
    await page.evaluate(() => document.fonts.ready);
    const brazil = page.locator('[data-team="brazil"]');
    const box = (await brazil.boundingBox())!;
    for (let i = 0; i < 2; i++) await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height - 10);
    await expect(brazil).toHaveAttribute('aria-pressed', 'true');
    expect((await brazil.boundingBox())!.y).toBeCloseTo(box.y);
    await page.getByRole('button', { name: /^Top player/ }).click();
    await expect(page.locator('.pick-said')).toBeEmpty();
  });

  test('includes the opponent badge in the accessible kit name and has no accessibility violations', async ({ page }) => {
    await seed(page, { 'team-b': 'psg' });
    await page.goto('/#/teams-1');
    await expect(page.getByRole('button', { name: 'Kick off' })).toBeVisible();
    await expect(page.locator('[data-team="psg"]')).toHaveAccessibleName('PSG CPU, Paris Saint-Germain');
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });
});
