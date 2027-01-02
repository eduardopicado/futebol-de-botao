import AxeBuilder from '@axe-core/playwright';
import { devices, expect, test, type Page } from '@playwright/test';
import { noProblems, seed, watchPage } from './helpers';

const phone = { width: 375, height: 667 };
const sideways = { width: phone.height, height: phone.width };
const tablet = { width: 820, height: 1180 };
const match = { phase: 'play', turn: 'a', touches: 1, attack: true, score: { a: 2, b: 1 } };
const teams = { 'team-a': 'brazil', 'team-b': 'argentina' };

async function stopTime(page: Page): Promise<void> {
  await page.clock.install({ time: new Date('2026-12-16T12:00:00') });
  await page.clock.pauseAt(new Date('2026-12-16T12:01:00'));
}

test.use({ isMobile: true, reducedMotion: 'reduce', serviceWorkers: 'block' });

test.describe('iPhone', () => {
  test.beforeEach(({ browserName }, info) => {
    test.skip(browserName === 'chromium' && info.project.name !== 'phone');
  });
  test.use({ viewport: phone, userAgent: devices['iPhone 13'].userAgent });

  test('the Pro gol reminder uses the existing header and times out without moving the table', async ({ page }) => {
    const watch = watchPage(page);
    await stopTime(page);
    await seed(page, { 'match-setup': match });
    await page.goto('/#/partida');
    const tip = page.locator('.call-tip');
    await expect(tip).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const table = page.locator('.bt-wrap');
    const before = (await table.boundingBox())!;
    expect(before.height).toBeGreaterThan(590);
    expect(before.y + before.height).toBeLessThanOrEqual(phone.height);
    const note = (await tip.boundingBox())!;
    expect(note.y + note.height).toBeLessThanOrEqual(before.y);
    await page.clock.runFor(3600);
    await expect(tip).toBeHidden();
    await expect(page.locator('.say-words')).toContainText('2 touches left');
    expect(await table.boundingBox()).toEqual(before);
    await page.locator('.btn.call').tap();
    await expect(page.locator('.game')).toHaveAttribute('data-phase', 'placing');
    noProblems(watch);
  });

  test('landscape launch and turning during a pull leave the same turn playable', async ({ page }) => {
    const watch = watchPage(page);
    await stopTime(page);
    await page.setViewportSize(sideways);
    await seed(page, { ...teams, 'match-setup': match });
    await page.goto('/#/partida');
    const prompt = page.getByRole('dialog', { name: 'Turn your iPhone upright to resume play' });
    await expect(prompt).toBeVisible();
    await expect(prompt.locator('.pause-score strong')).toHaveText('2 – 1');
    /* The dialog sits outside the game. It still needs Brazil's green and Argentina's gold. */
    await expect(prompt.locator('.pause-score')).toHaveCSS('background-image', /rgb\(34, 255, 102\).*rgb\(243, 178, 41\)/);
    await expect(prompt.locator('.team-flag[data-country="brazil"]')).toBeVisible();
    await expect(prompt.locator('.team-flag[data-country="argentina"]')).toBeVisible();
    await expect(prompt.locator('.pk-kit')).toHaveCount(0);
    await expect(prompt.locator('.lu-team.a .lu-name')).toHaveText(['Bento', 'Wesley', 'Gabriel Magalhães', 'Bruno Guimarães', 'Vinícius Júnior']);
    await expect(prompt.locator('.lu-team.b .lu-name')).toHaveText(['Emiliano Martínez', 'Lisandro Martínez', 'Nicolás Tagliafico', 'Alexis Mac Allister', 'Julián Álvarez']);
    await expect(prompt.locator('.lu-team.a .lu-role')).toHaveText(['Goleiro', 'Defender', 'Defender', 'Midfielder', 'Forward']);
    await expect(prompt.locator('button')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(prompt).toBeVisible();
    await expect(page.locator('.bt-table')).toBeHidden();
    await page.setViewportSize(phone);
    await expect(prompt).toBeHidden();
    await expect(page.locator('.turn-panel')).toBeEmpty();
    await expect(page.locator('.call-tip')).toBeVisible();
    const button = (await page.locator('.bt-btn.us.b0').boundingBox())!;
    const x = button.x + button.width / 2;
    const y = button.y + button.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 25);
    await expect(page.locator('.bt-table')).toHaveClass(/holding/);
    await expect(page.locator('.call-tip')).toBeHidden();
    await page.setViewportSize(sideways);
    await expect(prompt).toBeVisible();
    await expect(prompt.locator('.lu-team.a .lu-n')).toHaveText(['1', '2', '3', '8', '7']);
    await expect(page.locator('.bt-table')).not.toHaveClass(/holding/);
    await page.setViewportSize(phone);
    await expect(prompt).toBeHidden();
    await page.mouse.up();
    await expect(page.locator('.game')).toHaveAttribute('data-touches', '1');
    await expect(page.locator('.game')).toHaveAttribute('data-score', '2-1');
    await page.locator('.btn.call').tap();
    await expect(page.locator('.btn.pronto')).toBeVisible();
    noProblems(watch);
  });

  test('a saved crest replaces the shirt on the scoreboard and the paused team sheet', async ({ page }) => {
    const watch = watchPage(page);
    const crest = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';
    await seed(page, { 'team-a': 'you', 'team-b': 'psg', crests: { you: crest }, 'match-setup': match });
    await page.goto('/#/partida');
    await expect(page.locator('.match-score img')).toHaveAttribute('src', crest);
    await page.setViewportSize(sideways);
    const sides = page.locator('.pause-team');
    await expect(sides.first().locator('.team-crest')).toBeVisible();
    await expect(sides.last().locator('.pk-kit')).toBeVisible();
    await expect(sides.locator('.pk-shorts')).toHaveCount(0);
    noProblems(watch);
  });

  test('long custom line-ups scroll between the score and the rotation instruction', async ({ page }) => {
    const watch = watchPage(page);
    await page.setViewportSize({ width: 568, height: 280 });
    const brazil = Array.from({ length: 6 }, (_, i) => ({ n: 91 + i, name: 'A really long custom name here' }));
    await seed(page, { ...teams, 'match-setup': match, players: { brazil }, buttons: 5 });
    await page.goto('/#/partida');
    const panel = page.locator('.turn-panel');
    await expect(panel.locator('.lu-team.a .lu-n')).toHaveText(['91', '92', '93', '94', '95', '96']);
    await expect(panel.locator('.lu-team.a .lu-name').last()).toHaveText(brazil[5].name);
    await page.evaluate(() => document.fonts.ready);
    const score = panel.locator('.pause-score');
    const note = page.locator('.turn-note h2');
    const before = await score.boundingBox();
    await expect(note).toBeInViewport({ ratio: 1 });
    const scroll = await panel.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
      return { down: el.scrollTop, across: el.scrollWidth - el.clientWidth };
    });
    expect(scroll.down).toBeGreaterThan(0);
    expect(scroll.across).toBe(0);
    expect(await score.boundingBox()).toEqual(before);
    await expect(note).toBeInViewport({ ratio: 1 });
    await expect(panel.locator('.lu-team.a .lu-name').last()).toBeInViewport({ ratio: 1 });
    const scan = await new AxeBuilder({ page }).include('.turn-phone').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(scan.violations).toEqual([]);
    await page.goto('/#/home');
    await expect(panel).toBeEmpty();
    await expect(page.locator('#turn-help')).toBeVisible();
    noProblems(watch);
  });

  test('both lines of the reminder fit beside two club shirts on a narrow phone', async ({ page }) => {
    await stopTime(page);
    await page.setViewportSize({ width: 320, height: 568 });
    await seed(page, { 'team-a': 'psg', 'team-b': 'man-united', half: 10,
      'match-setup': { ...match, turn: 'b', score: { a: 10, b: 9 } } });
    await page.goto('/#/partida');
    const tip = page.locator('.call-tip');
    await expect(tip).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect(await tip.evaluate((el) => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth)).toBe(true);
    await expect(page.locator('.bt-say')).toHaveClass(/flip/);
    expect((await page.locator('.bt-wrap').boundingBox())!.height).toBeGreaterThan(490);
  });

  test('the penalty clock keeps even the fraction of a second left when turning', async ({ page }) => {
    const watch = watchPage(page);
    await stopTime(page);
    await seed(page, { ...teams, 'shootout-setup': { first: 'a', turn: 'a', kicks: [], winner: null } });
    await page.goto('/#/penaltis-2');
    await expect(page.locator('.pen-row .team-flag')).toHaveCount(2);
    await page.locator('.pronto').tap();
    const game = page.locator('.game');
    await expect(game).toHaveAttribute('data-clock', '6');
    await page.clock.runFor(400);
    await page.setViewportSize(sideways);
    await expect(page.locator('.turn-phone')).toBeVisible();
    const kickers = page.locator('.turn-phone .lu-team.a');
    await expect(kickers.locator('.lu-role')).toHaveText(['Goleiro', '1st kick', '2nd kick', '3rd kick', '4th kick', '5th kick']);
    await expect(kickers.locator('.lu-name')).toHaveText(['Bento', 'Vinícius Júnior', 'João Gomes', 'Bruno Guimarães', 'Gabriel Magalhães', 'Wesley']);
    await page.clock.runFor(7000);
    await expect(game).toHaveAttribute('data-clock', '6');
    await page.setViewportSize(phone);
    await expect(page.locator('.turn-phone')).toBeHidden();
    await page.clock.runFor(550);
    await expect(game).toHaveAttribute('data-clock', '6');
    await page.clock.runFor(100);
    await expect(game).toHaveAttribute('data-clock', '5');
    noProblems(watch);
  });
});

test.describe('iPad', () => {
  test.beforeEach(({ browserName }, info) => {
    test.skip(browserName === 'chromium' && info.project.name !== 'ipad-portrait');
  });
  test.use({ viewport: tablet, userAgent: devices['iPad (gen 7)'].userAgent });

  test('turning adds team and clock details and keeps the second player’s turn', async ({ page }) => {
    const watch = watchPage(page);
    await stopTime(page);
    await seed(page, { 'match-setup': { ...match, turn: 'b' }, 'team-a': 'psg', 'team-b': 'man-united', half: 6 });
    await page.goto('/#/partida');
    const info = page.locator('.score-info');
    await expect(page.locator('.bt-clock')).toBeVisible();
    await expect(info).toBeHidden();
    await page.setViewportSize({ width: tablet.height, height: tablet.width });
    await expect(page.locator('.turn-phone')).toBeHidden();
    await expect(info).toBeVisible();
    await expect(info).toContainText('1st half');
    await expect(info).toContainText('3 toques');
    await expect(page.locator('.score-name')).toHaveText(['Paris Saint-Germain', 'Manchester United']);
    await expect(page.locator('.score-side .pk-kit')).toHaveCount(2);
    await expect(page.locator('.bt-say')).toHaveClass(/flip/);
    const card = (await page.locator('.scoreboard').boundingBox())!;
    const tip = (await page.locator('.call-tip').boundingBox())!;
    expect(tip.y).toBeGreaterThan(card.y + card.height);
    await expect(page.locator('.bt-dock.b .call')).toBeVisible();
    await page.setViewportSize(tablet);
    await expect(info).toBeHidden();
    await expect(page.locator('.game')).toHaveAttribute('data-score', '2-1');
    await page.locator('.bt-dock.b .call').tap();
    await expect(page.locator('.bt-dock.a .pronto')).toBeVisible();
    noProblems(watch);
  });
});
