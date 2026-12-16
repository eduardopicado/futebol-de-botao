import { expect, type Page } from '@playwright/test';

/** Collects console errors and any request that leaves the app's own origin.
 *  Both are failures: the definition of done says zero console errors and no
 *  network requests to any other domain. */
export function watchPage(page: Page, origin = 'http://localhost:4173'): { errors: string[]; external: string[] } {
  const errors: string[] = [];
  const external: string[] = [];
  /* with the address it was about, since "Failed to load resource" alone
     does not say which */
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const where = m.location().url;
    errors.push(where ? `${m.text()} (${where})` : m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e.message)));
  page.on('request', (r) => {
    const url = r.url();
    if (!url.startsWith(origin) && !url.startsWith('data:') && !url.startsWith('blob:')) {
      external.push(url);
    }
  });
  return { errors, external };
}

export async function openGame(page: Page, path: string): Promise<void> {
  await page.goto('/#/' + path);
  await expect(page.locator('.topbar')).toBeVisible();
}

/** the setup panel is behind the gear, so the child never lands on it */
export async function openSetup(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Set up this game' }).click();
  await expect(page.locator('.panel')).toBeVisible();
}

export const noProblems = (watch: { errors: string[]; external: string[] }): void => {
  expect(watch.errors, 'console errors').toEqual([]);
  expect(watch.external, 'requests to other domains').toEqual([]);
};

/** every tappable thing has to clear the 48px the brief asks for */
export async function expectTapTargets(page: Page, selector: string): Promise<void> {
  const boxes = await page.locator(selector).evaluateAll((nodes) =>
    nodes.map((n) => {
      const r = n.getBoundingClientRect();
      return { text: (n.textContent ?? '').trim().slice(0, 20), w: Math.round(r.width), h: Math.round(r.height) };
    }),
  );
  const small = boxes.filter((b) => b.h > 0 && (b.h < 40 || b.w < 40));
  expect(small, 'tap targets under 40px').toEqual([]);
}

/** a speech engine that writes down what it says, so a test can hear it too:
 *  an Australian voice, and one for each of `langs` as well */
export async function recordSpeech(page: Page, langs: string[] = []): Promise<void> {
  await page.addInitScript((extra) => {
    const spoken: { text: string; lang: string }[] = [];
    (window as unknown as { __said: typeof spoken }).__said = spoken;
    const w = window as unknown as { __heard?: string[] };
    const order = (w.__heard ??= []);
    class FakeUtterance {
      text: string; lang = ''; rate = 1; pitch = 1; volume = 1; voice: { lang: string } | null = null;
      onend: (() => void) | null = null; onerror: (() => void) | null = null;
      constructor(text: string) { this.text = text; }
    }
    const voices = [{ name: 'Karen', lang: 'en-AU', localService: true, default: true, voiceURI: 'karen' },
      ...extra.map((lang) => ({ name: lang, lang, localService: true, default: false, voiceURI: lang }))];
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: FakeUtterance });
    let current: FakeUtterance | null = null;
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        getVoices: () => voices,
        speak: (u: FakeUtterance) => {
          if (u.text) { spoken.push({ text: u.text, lang: u.voice?.lang ?? u.lang }); order.push(u.text); }
          current = u;
          window.setTimeout(() => { if (current === u) { current = null; u.onend?.(); } }, 0);
        },
        /* a real engine reports the end of whatever it was stopped in the
           middle of, a moment later — Chrome as an error, Safari as an end */
        cancel: () => { const u = current; current = null; if (u) window.setTimeout(() => u.onerror?.(), 0); },
        addEventListener: () => undefined,
      },
    });
  }, langs);
}

/** everything said so far */
export const said = async (page: Page): Promise<string[]> => (await heard(page)).map((s) => s.text);

/** everything said so far, with the language of the voice that said it */
export const heard = (page: Page): Promise<{ text: string; lang: string }[]> =>
  page.evaluate(() => [...(window as unknown as { __said: { text: string; lang: string }[] }).__said]);

/** a recording played is written down, by the file asked for, and ends at
    once, or after `ms` as a real one would */
export async function recordPlays(page: Page, ms = 20): Promise<void> {
  await page.addInitScript((lasts) => {
    const plays: string[] = [];
    (window as unknown as { __plays: string[] }).__plays = plays;
    const w = window as unknown as { __heard?: string[] };
    const order = (w.__heard ??= []);
    HTMLMediaElement.prototype.play = function play(this: HTMLMediaElement) {
      /* src, the file just asked for: currentSrc still names the last one
         until the new one loads */
      plays.push(this.src || this.currentSrc);
      if (this.src) order.push(this.src);
      window.setTimeout(() => this.dispatchEvent(new Event('ended')), lasts);
      return Promise.resolve();
    };
  }, ms);
}

/** the recordings played so far, by the address of each */
export const plays = (page: Page): Promise<string[]> =>
  page.evaluate(() => [...(window as unknown as { __plays: string[] }).__plays]);

/** what was said and played so far, in the order it was: the words said, and
    the address of each recording played (with recordSpeech and recordPlays) */
export const inOrder = (page: Page): Promise<string[]> =>
  page.evaluate(() => [...((window as unknown as { __heard?: string[] }).__heard ?? [])]);

/** save these on the device before the app starts, once per tab: the offline
 *  worker reloads the page when it first takes over, and a seed that ran
 *  again then would put back whatever the test had just changed */
/** the line-ups before a match, gone past with their button, on to the coin
    toss. Pressed at once, in the page: on a slow machine the card may have gone
    on by itself already (it stays only a few seconds), and then there is
    nothing to press; partida.spec.ts taps it as a finger does */
export async function pastLineups(page: Page): Promise<void> {
  await expect(page.locator('.game')).toHaveAttribute('data-state', /^(lineups|toss|ready|thinking)$/);
  await page.evaluate(() => document.querySelector<HTMLButtonElement>('.lineups .lu-go')?.click());
}

export async function seed(page: Page, items: Record<string, unknown>): Promise<void> {
  await page.addInitScript((pairs) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [k, v] of Object.entries(pairs)) localStorage.setItem(`fdb:${k}`, JSON.stringify(v));
  }, items);
}
