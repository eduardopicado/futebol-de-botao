/* Speech, defensively.
 *
 * The family is in Australia and also speaks Portuguese, so an English word
 * read by the device's default voice comes out mangled. We hunt for en-AU,
 * fall back to en-GB, then any English voice, and never inherit the device
 * language.
 *
 * Apple ships three tiers of each voice and only the worst one is installed by
 * default. They are told apart by the identifier, not the name — Karen may be
 * com.apple.voice.compact.en-AU.Karen or ...enhanced... or ...premium... — so
 * a device can offer two voices called "Karen" that sound nothing alike. We
 * rank by tier and pick the best installed, which is the most a web page can
 * do: a voice that has not been downloaded in Settings simply is not in the
 * list, and Siri's voices are never exposed to the web at all.
 *
 * Reading `window.speechSynthesis` can itself throw in some embedded contexts,
 * which is what produced the prototypes' unattributed "Script error." — so
 * even reaching for the object is inside a try. On iOS nothing is spoken until
 * a user gesture has happened, so the first tap in the app unlocks it. */

import { hasClip, playClip, stopClips } from './audio';
import { machine } from './machine';

let cached: SpeechSynthesisVoice | null = null;

/** one thing said, and who to tell how it went */
interface Line { onEnd?: () => void; onCut?: () => void }

/**
 * The voice: saying nothing, or one line, from its recording or by the
 * device. One line at a time, whichever says it, so a line that is cut off
 * (by the next one, by leaving the game, by speech being turned off) is
 * known to have been cut, and says so; its end is never reported.
 *
 * Before, each way of saying a line kept its own "is it still mine?" (the
 * utterance being said, the recording's turn) and a line cut off simply
 * never reported anything. The commentator, waiting to follow it up, then
 * did so on a backup timer, up to four seconds late and over whatever was
 * being said by then.
 *
 * The device line holds its utterance: stopping speech makes the engine fire
 * `error` (Chrome) or `end` (Safari) on whatever it was saying, so its end
 * counts only while it is still the line being said; and held here, it is
 * not garbage-collected mid-sentence, which in some engines means its end
 * never fires at all.
 */
type Voice =
  | { kind: 'quiet' }
  | { kind: 'clip'; line: Line }
  | { kind: 'device'; line: Line; u: SpeechSynthesisUtterance };

const VOICE_MOVES = {
  quiet: ['clip', 'device'],
  /* a recording the browser refused goes to the device voice */
  clip: ['quiet', 'device'],
  device: ['quiet'],
} as const;

const talk = machine<Voice>({ kind: 'quiet' }, {
  moves: VOICE_MOVES,
  exit: {
    clip: () => stopClips(),
    device: (was) => {
      /* whatever the engine reports for it from now on is not its end:
         stopped, Safari can report `end` before cancel() has returned */
      was.u.onend = null;
      was.u.onerror = null;
      try {
        engine()?.cancel();
      } catch {
        /* ignore */
      }
    },
  },
});

/** is this the line being said now? */
const saying = (line: Line): boolean => !talk.is('quiet') && (talk.now as { line: Line }).line === line;

/** the line has been said to its end, or could not be said at all */
function ended(line: Line): void {
  if (!saying(line)) return;
  talk.go({ kind: 'quiet' });
  line.onEnd?.();
}

/** whatever is being said, stopped. Its onCut comes a moment later, never
    from inside the call that cut it, so a listener that says something then
    cannot cut the line that is starting */
function cut(): void {
  const now = talk.now;
  if (now.kind === 'quiet') return;
  talk.go({ kind: 'quiet' });
  if (now.line.onCut) queueMicrotask(now.line.onCut);
}

let unlocked = false;
let enabled = true;
/** a voice the parent chose by hand, which beats anything we would rank */
let preferredURI: string | null = null;
const voiceListeners = new Set<() => void>();
let lastSignature = '';

function engine(): SpeechSynthesis | null {
  try {
    return window.speechSynthesis ?? null;
  } catch {
    return null;
  }
}

/* accent first: an Australian child is learning Australian vowels */
const ACCENT_RANK: [RegExp, number][] = [
  [/^en[-_]AU/i, 0],
  [/^en[-_]GB/i, 1],
  [/^en[-_]NZ/i, 2],
  [/^en[-_]IE/i, 3],
  [/^en/i, 4],
];

export type Quality =
  | 'premium' | 'enhanced' | 'compact' | 'super-compact' | 'unknown' | 'retro' | 'novelty';

/**
 * Apple puts the tier in the identifier; other engines name theirs in words.
 *
 * "compact" sounds like the worst of the bunch and is not: it is the ordinary
 * Siri-family voice and the sensible baseline. The genuinely poor ones carry
 * no tier marker at all — the Eloquence set (com.apple.eloquence.*), which is
 * the retro speech engine, and the novelty voices (Bubbles, Zarvox and
 * friends) — so anything unmarked must rank below compact, never above it.
 *
 * "super-compact" is the exception that has to be tested first: it is the
 * cut-down voice iOS keeps for low memory, it sounds worse than compact, and
 * its identifier ends in the word "compact" — so a plain substring check reads
 * it as the better tier. An iPad really does offer both
 * com.apple.voice.compact.en-US.Samantha and ...super-compact..., and calling
 * them the same tier let the dedupe below drop whichever came first.
 */
export function qualityOf(voice: SpeechSynthesisVoice): Quality {
  const id = `${voice.voiceURI} ${voice.name}`.toLowerCase();
  if (id.includes('premium')) return 'premium';
  if (id.includes('enhanced') || id.includes('neural') || id.includes('natural')) return 'enhanced';
  if (id.includes('eloquence')) return 'retro';
  if (id.includes('com.apple.speech.synthesis.voice.')) return 'novelty';
  if (/super[-_ ]?compact/.test(id)) return 'super-compact';
  if (id.includes('compact')) return 'compact';
  return 'unknown';
}

const QUALITY_RANK: Record<Quality, number> = {
  premium: 0, enhanced: 1, compact: 2, 'super-compact': 3,
  unknown: 4, retro: 5, novelty: 6,
};

/** English voices this device actually has, best first */
export function englishVoices(): SpeechSynthesisVoice[] {
  const synth = engine();
  if (!synth) return [];
  try {
    const ranked = synth.getVoices()
      .filter((v) => ACCENT_RANK.some(([re]) => re.test(v.lang)))
      .sort((a, b) => score(a) - score(b));
    /* iOS lists the same voice twice — an iPad shows two Samanthas that are
       indistinguishable to a parent. Collapse anything matching in name,
       accent and tier, keeping the better-ranked one. Two tiers of the same
       name stay apart, because choosing between them is the whole point. */
    const seen = new Set<string>();
    return ranked.filter((v) => {
      const key = `${v.name}|${v.lang}|${qualityOf(v)}`.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  } catch {
    return [];
  }
}

/** every voice in a language (English by default) with the details behind
 *  it, for the diagnostics screen */
export function voiceReport(lang = 'en'): { name: string; lang: string; uri: string; local: boolean; quality: Quality }[] {
  const synth = engine();
  if (!synth) return [];
  const base = lang.split('-')[0].toLowerCase();
  try {
    return synth.getVoices()
      .filter((v) => v.lang.replace('_', '-').toLowerCase().split('-')[0] === base)
      .map((v) => ({
        name: v.name, lang: v.lang, uri: v.voiceURI,
        local: v.localService, quality: qualityOf(v),
      }));
  } catch {
    return [];
  }
}

function score(v: SpeechSynthesisVoice): number {
  const accent = ACCENT_RANK.find(([re]) => re.test(v.lang))?.[1] ?? 9;
  /* accent dominates, then how good the voice is, then whether it needs the
     network — the app has to keep working in the car with no signal */
  return accent * 100 + QUALITY_RANK[qualityOf(v)] * 10 + (v.localService ? 0 : 1);
}

function chooseVoice(): SpeechSynthesisVoice | null {
  const voices = englishVoices();
  if (!voices.length) return null;
  if (preferredURI) {
    const picked = voices.find((v) => v.voiceURI === preferredURI);
    if (picked) return picked;
  }
  return voices[0];
}

/** the parent's pick, or null to go back to choosing automatically */
export function setPreferredVoice(uri: string | null): void {
  preferredURI = uri;
  cached = null;
}

/**
 * True when nothing better than a compact voice is installed — the state of a
 * device where nobody has downloaded one.
 *
 * This asks whether any voice is enhanced or premium rather than whether every
 * voice is compact: a single Eloquence voice in the list, which iOS ships by
 * default, would otherwise silence the hint on exactly the devices that need
 * it most.
 */
export function onlyCompactVoices(): boolean {
  const voices = englishVoices();
  if (!voices.length) return false;
  return !voices.some((v) => {
    const q = qualityOf(v);
    return q === 'enhanced' || q === 'premium';
  });
}

export function setSpeechEnabled(on: boolean): void {
  enabled = on;
  if (!on) cancelSpeech();
}

/**
 * iOS stays silent until speech has been started inside a real gesture, so
 * the first tap in the app starts an empty utterance to open the gate.
 *
 * The list of voices can also arrive late, and `voiceschanged` does not fire
 * everywhere, so we re-read it a few times afterwards and tell anyone
 * listening if it changed. That is a cheap hedge against slow loading, not a
 * way to summon a downloaded voice: an iPad with Karen Enhanced installed
 * still never offered her to the page, unlock or no unlock.
 *
 * An engine that is already saying something is already open, so nothing
 * is started then. Queuing the empty utterance behind a word in progress
 * froze the whole page in WebKit's Linux build: the next word's speak()
 * never returned. Safari on the iPad has not been seen to, but there is no
 * gate left to open, so there is nothing to lose by not asking.
 */
export function unlockSpeech(): void {
  if (unlocked) return;
  const synth = engine();
  if (!synth) return;
  try {
    if (!synth.speaking && !synth.pending) {
      const u = new SpeechSynthesisUtterance('');
      u.volume = 0;
      synth.speak(u);
    }
    unlocked = true;
    for (const delay of [0, 250, 750, 2000]) window.setTimeout(rescanVoices, delay);
  } catch {
    /* stays locked; the next tap tries again */
  }
}

/** a cheap fingerprint of the voice list, to spot it growing */
function signature(): string {
  const synth = engine();
  if (!synth) return '';
  try {
    return synth.getVoices().map((v) => v.voiceURI).join('|');
  } catch {
    return '';
  }
}

/** re-reads the voice list and notifies listeners only if it actually changed */
export function rescanVoices(): void {
  const next = signature();
  if (next === lastSignature) return;
  lastSignature = next;
  cached = null;
  for (const fn of voiceListeners) {
    try { fn(); } catch { /* a listener must not break speech */ }
  }
}

/** called whenever the set of installed voices changes, including after the
 *  first tap on iOS reveals the downloaded ones */
export function onVoicesChanged(fn: () => void): () => void {
  voiceListeners.add(fn);
  return () => voiceListeners.delete(fn);
}

/** silence: the device voice and any recording. Called when a game is left.
 *  Whatever was being said is cut off, not finished: its onEnd never runs,
 *  its onCut does */
export function cancelSpeech(): void {
  cut();
  stopClips();
  try {
    engine()?.cancel();
  } catch {
    /* ignore */
  }
}

export interface SayOptions {
  /** slower, for "sound it out for me" */
  slow?: boolean;
  /**
   * Never use a recording, even where one exists.
   *
   * For anything spoken BEFORE the child has answered. Real words have clips
   * and made-up ones never will, so the two sound audibly different — and in
   * Real or Silly, "sound it out for me" speaks the word while he is still
   * deciding. He could tell real from made-up by which voice came out,
   * without reading a thing.
   *
   * After he has answered there is nothing left to give away, so the clip is
   * used there and he gets the clear voice as the reward.
   */
  deviceVoiceOnly?: boolean;
  /** speak through this exact voice instead of the chosen one, for #/voices,
   *  where every row has to be audibly itself rather than the app's pick */
  voiceURI?: string;
  /**
   * Another language, for the football narration ("Goooool do Brasil!"),
   * which is shouted in Portuguese the way it is at home. A recording of the
   * line where one was made, and otherwise the best installed voice for the
   * language, never the English voice, which would mangle it: check
   * hasClip() or canSpeak() first.
   */
  lang?: string;
  /**
   * Called once when it has been said, or at once if it cannot be said at all.
   *
   * Not called when it is stopped — by leaving the game, by turning speech
   * off, or by something else being said over it — so a game never carries
   * on from speech it did not hear the end of. Some engines never report an
   * end even for speech that finished, so anything that has to happen next
   * keeps a timer of its own as well (see narrate in src/game/narration.ts).
   */
  onEnd?: () => void;
  /**
   * Called once, a moment later, when it is stopped before its end: by
   * leaving the game, by turning speech off, or by something else being
   * said over it. Never as well as onEnd. So whatever was waiting on it
   * knows to drop what was to follow, rather than wait for a timer and say
   * it late.
   */
  onCut?: () => void;
}

function voiceByURI(uri: string): SpeechSynthesisVoice | null {
  const synth = engine();
  if (!synth) return null;
  try {
    return synth.getVoices().find((v) => v.voiceURI === uri) ?? null;
  } catch {
    return null;
  }
}

/** installed voices for a language, best first: the exact region (pt-BR)
 *  before its cousins (pt-PT), then by quality */
export function voicesFor(lang: string): SpeechSynthesisVoice[] {
  const synth = engine();
  if (!synth) return [];
  const norm = (l: string) => l.replace('_', '-').toLowerCase();
  const want = norm(lang);
  const base = want.split('-')[0];
  try {
    return synth.getVoices()
      .filter((v) => norm(v.lang).split('-')[0] === base)
      .sort((a, b) => Number(norm(b.lang) === want) - Number(norm(a.lang) === want)
        || QUALITY_RANK[qualityOf(a)] - QUALITY_RANK[qualityOf(b)]);
  } catch {
    return [];
  }
}

/** can this device say something in that language at all? */
export const canSpeak = (lang: string): boolean => voicesFor(lang).length > 0;

export function say(text: string, options: SayOptions = {}): void {
  if (!enabled || !text) { options.onEnd?.(); return; }
  /* whatever was being said is cut off by this */
  cut();
  const line: Line = { onEnd: options.onEnd, onCut: options.onCut };
  /* a recording where we shipped one (in either language), the device voice
     everywhere else. The diagnostics screen asks for a named voice, so it
     always gets the real thing rather than a clip that would sound the same
     in every row. */
  if (!options.deviceVoiceOnly && !options.voiceURI && hasClip(text)) {
    stopClips();
    try {
      engine()?.cancel();
    } catch {
      /* ignore */
    }
    talk.go({ kind: 'clip', line });
    void playClip(text, { slow: options.slow, onEnd: () => ended(line) })
      /* refused, and still the line to say: the device voice says it */
      .then((played) => { if (!played && saying(line)) speakAloud(text, options, line); });
    return;
  }
  speakAloud(text, options, line);
}

function speakAloud(text: string, options: SayOptions, line: Line): void {
  /* a recording still playing would talk over the device voice */
  stopClips();
  const synth = engine();
  /* nothing to say it with: over at once, so nothing waits on it */
  const nothing = (): void => { if (saying(line)) talk.go({ kind: 'quiet' }); line.onEnd?.(); };
  if (!synth) { nothing(); return; }
  /* a line in another language, with no voice for it, would come out of the
     English voice mangled. That only happens when its recording would not
     play, and saying nothing is better */
  if (options.lang && !options.voiceURI && !canSpeak(options.lang)) { nothing(); return; }
  try {
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    let voice: SpeechSynthesisVoice | null;
    if (options.voiceURI) {
      voice = voiceByURI(options.voiceURI);
    } else if (options.lang) {
      voice = voicesFor(options.lang)[0] ?? null;
    } else {
      cached ??= chooseVoice();
      voice = cached;
    }
    /* Setting .voice can throw on its own in some engines. Losing the voice is
       survivable — losing the whole utterance is not — so it gets its own try,
       and lang still carries the accent we want. */
    try {
      if (voice) u.voice = voice;
    } catch {
      /* fall back to lang alone */
    }
    u.lang = voice?.lang ?? options.lang ?? 'en-AU';
    /* a touch slower than normal for a beginner reader, and much slower for
       "sound it out for me". Pitch stays at 1: above it Apple's voices sound
       synthetic */
    u.rate = options.slow ? 0.45 : 0.9;
    u.pitch = 1;
    /* an error that is not a stop (no voice, the engine failing) still ends
       it, so a game waiting on it does not wait for ever; a stop has already
       made this line no longer the one being said, so it counts for nothing */
    const finished = (): void => ended(line);
    u.onend = finished;
    u.onerror = finished;
    talk.go({ kind: 'device', line, u });
    synth.speak(u);
  } catch {
    nothing();
  }
}

/** voices load asynchronously in most browsers, so re-pick when they arrive */
export function watchVoices(): void {
  const synth = engine();
  if (!synth) return;
  try {
    lastSignature = signature();
    cached = chooseVoice();
    synth.addEventListener('voiceschanged', rescanVoices);
  } catch {
    /* ignore */
  }
}

/** for the tests and the parent panel: which voice ended up being used */
export function currentVoice(): SpeechSynthesisVoice | null {
  cached ??= chooseVoice();
  return cached;
}

/* Every voice says what it is. Calling the ordinary one "basic" read as a
   warning and made the retro voices look like the better choice. */
const QUALITY_LABEL: Record<Quality, string> = {
  premium: ' — premium, clearest',
  enhanced: ' — enhanced, clearer',
  compact: ' — standard',
  'super-compact': ' — standard, lower detail',
  unknown: '',
  retro: ' — retro, robotic',
  novelty: ' — novelty, just for fun',
};

export const describeVoice = (v: SpeechSynthesisVoice): string =>
  `${v.name} (${v.lang})${QUALITY_LABEL[qualityOf(v)]}`;
