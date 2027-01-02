import { expect, test } from '@playwright/test';
import { expectTapTargets, noProblems, seed, watchPage } from './helpers';

test('one grid changes sides, keeps its filter and discards unplayed picks on Back', async ({ page }) => {
  const watch = watchPage(page);
  await seed(page, { 'team-a': 'brazil', 'team-b': 'argentina' });
  await page.goto('/#/teams-1');
  const grid = page.locator('.pick-list');
  await expect(grid).toHaveCount(1);
  await page.getByRole('button', { name: 'Countries' }).click();
  await expect(grid.getByRole('button')).toHaveCount(10);
  await expect(grid.locator('.pick-flag:visible')).toHaveCount(10);
  await expect(grid.getByRole('button', { name: 'Argentina' })).toBeDisabled();
  await page.getByRole('button', { name: 'Clubs' }).click();
  await expect(grid.getByRole('button')).toHaveCount(12);
  await grid.getByRole('button', { name: 'Palmeiras' }).click();
  await page.getByRole('button', { name: 'Computer Argentina' }).click();
  await expect(page.getByRole('button', { name: 'Clubs' })).toHaveAttribute('aria-pressed', 'true');
  await expect(grid.getByRole('button', { name: 'Palmeiras' })).toBeDisabled();
  await page.getByRole('button', { name: 'All', exact: true }).click();
  await grid.getByRole('button', { name: /Anyone/ }).click();
  await expect(page.getByRole('button', { name: 'Computer Anyone' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Back to the start' }).click();
  await page.getByRole('link', { name: '1 player' }).click();
  await expect(page.getByRole('button', { name: 'Your team Brazil' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Computer Argentina' })).toBeVisible();
  noProblems(watch);
});

test('switching shootout players keeps both picks and the keeper rule until the match starts', async ({ page }) => {
  await page.goto('/#/pen-teams-1');
  await page.getByRole('button', { name: 'Arcade', exact: true }).click();
  await page.getByRole('button', { name: 'Brazil' }).click();
  await page.getByRole('button', { name: 'Computer Anyone' }).click();
  await page.getByRole('button', { name: 'Argentina' }).click();
  await page.getByRole('link', { name: '2 players' }).click();
  await expect(page.getByRole('button', { name: 'Bottom player Brazil' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Top player Argentina' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.pick-tip')).toContainText('Drag the keeper');
  await page.getByRole('button', { name: 'Start Arcade' }).click();
  await expect(page).toHaveURL(/#\/penaltis-2$/);
  expect(await page.evaluate(() => ['a', 'b'].map(side => localStorage.getItem('fdb:team-' + side)))).toEqual(['"brazil"', '"argentina"']);
});

test('full kits and names fit their tiles, the last team and Start stay reachable', async ({ page }) => {
  await page.goto('/#/pen-teams-2');
  await expect(page.locator('.pick-side')).toHaveCount(2);
  await page.evaluate(() => document.fonts.ready);
  await expectTapTargets(page, '.pick button, .pick a, .pick label');
  const last = page.getByRole('button', { name: 'Juventus' });
  const start = page.getByRole('button', { name: 'Start Classic' });
  for (const scale of [100, 200]) {
    await page.addStyleTag({ content: 'html { font-size: ' + scale + '% }' });
    const overflow = await page.locator('.pick-list .team:visible').evaluateAll(tiles =>
      tiles.filter(tile => tile.scrollHeight > tile.clientHeight + 1 || tile.scrollWidth > tile.clientWidth + 1)
        .map(tile => tile.getAttribute('data-team')));
    expect(overflow).toEqual([]);
    expect(await page.locator('.app').evaluate(app => app.scrollWidth - app.clientWidth)).toBe(0);
    if (scale === 100) {
      await expect(page.locator('.pick-pair')).toBeInViewport({ ratio: 1 });
      await expect(start).toBeInViewport({ ratio: 1 });
    }
    await last.focus();
    await expect(last).toBeInViewport({ ratio: 1 });
    await page.keyboard.press('Tab');
    await expect(start).toBeFocused();
    await expect(start).toBeInViewport({ ratio: 1 });
  }
});

test('the kits stay put when double tapping a team that needs an away shirt', async ({ page }) => {
  await seed(page, { 'team-a': 'liverpool' });
  for (const [width, height] of [[375, 667], [393, 852]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/#/teams-2');
    await page.getByRole('button', { name: 'Top player Anyone' }).tap();
    await page.getByRole('button', { name: 'Clubs' }).tap();
    await page.evaluate(() => document.fonts.ready);
    const united = page.locator('[data-team="man-united"]');
    await expect(united).toBeInViewport({ ratio: 1 });
    const box = (await united.boundingBox())!;
    /* Keep both taps at the same point, even if the first one moves the grid. */
    for (let i = 0; i < 2; i++) await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await expect(united).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'Top player Man United' })).toBeVisible();
    expect((await united.boundingBox())!.y).toBeCloseTo(box.y);
    await page.getByRole('button', { name: 'Back to the start' }).tap();
    await expect(page.getByRole('link', { name: '2 players' })).toBeVisible();
  }
});

test('Crest stays visible under the camera inside the phone button, even with enlarged text', async ({ page }) => {
  await page.goto('/#/teams-1');
  const button = page.locator('.pick-top .crest-btn');
  const label = button.getByText('Crest', { exact: true });
  await expect(label).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of [[320, 568], [393, 852], [667, 375]]) {
    await page.setViewportSize({ width, height });
    for (const scale of [100, 200]) {
      await page.addStyleTag({ content: `html { font-size: ${scale}% }` });
      await expect(label).toBeInViewport({ ratio: 1 });
      const box = (await button.boundingBox())!;
      const icon = (await button.locator('svg').boundingBox())!;
      const word = (await label.boundingBox())!;
      expect([box.width, box.height]).toEqual([48, 48]);
      expect(word.y).toBeGreaterThanOrEqual(icon.y + icon.height);
      expect(word.x).toBeGreaterThanOrEqual(box.x);
      expect(word.x + word.width).toBeLessThanOrEqual(box.x + box.width);
      expect(word.y + word.height).toBeLessThanOrEqual(box.y + box.height);
    }
  }
});

test('the shootout controls stay in sight when rotating a small phone', async ({ page }) => {
  await seed(page, { 'team-a': 'liverpool', 'team-b': 'man-united' });
  await page.goto('/#/pen-teams-2');
  await expect(page.locator('.pick-side').last().locator('.pk-shorts')).toHaveAttribute('fill', '#111111');
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of [[320, 568], [680, 339]]) {
    await page.setViewportSize({ width, height });
    for (const selector of ['.pick-pair', '.pick-rules', '.btn.kick']) {
      await expect(page.locator(selector)).toBeInViewport({ ratio: 1 });
    }
  }
});
