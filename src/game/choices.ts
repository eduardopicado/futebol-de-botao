/* What has been chosen in the settings (src/game/settings.ts), read where a
   game needs it. Each falls back to its default for anything saved that it
   does not know. */

import { say } from '../lib/speech';
import { read } from '../lib/storage';
import { LEVELS, type Level } from '../content/computer';
import { GOALS, HALVES, RULES, SIZES, type Rule } from '../content/match';

/** how many goals win a match */
export const goalsToWin = (): number => {
  const n = read<number>('goals', GOALS[0]);
  return (GOALS as readonly number[]).includes(n) ? n : GOALS[0];
};

/** against the clock instead: the turns a side in each half, or 0 for a match to goals */
export const matchHalf = (): number => {
  const n = read<number>('half', 0);
  return (HALVES as readonly number[]).includes(n) ? n : 0;
};

/** buttons a side, besides the goleiro */
export const buttonsPerSide = (): number => {
  const n = read<number>('buttons', SIZES[0]);
  return (SIZES as readonly number[]).includes(n) ? n : SIZES[0];
};

/** the rule a match is played to: 3 Toques or 1 Toque */
export const matchRule = (): Rule => {
  const r = read<string>('rule', RULES[0]);
  return (RULES as readonly string[]).includes(r) ? (r as Rule) : RULES[0];
};

/** a rule's name, as a player says it */
export const RULE_NAMES: Record<Rule, string> = { 3: '3 toques', 1: '1 toque' };

/** a computer level's name, as the settings and the Copa show it */
export const LEVEL_NAMES: Record<Level, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

/** how well the computer plays */
export const computerLevel = (): Level => {
  const l = read<string>('level', 'medium');
  return (LEVELS as readonly string[]).includes(l) ? (l as Level) : 'medium';
};

/** are the words above the table read aloud? */
export const readAloud = (): boolean => read<boolean>('read-aloud', true);

/** the words, said aloud, if that is chosen */
export const speak = (words: string): void => { if (readAloud()) say(words); };

/** the supporters heard all match long, not only as the ball nears a goal? */
export const supportersOn = (): boolean => read<boolean>('supporters', false);

/** Pênaltis on its own (not a Copa's): the arcade way, the goleiro moved as the ball comes? */
export const penArcade = (): boolean => read<boolean>('pen-arcade', false);

/** Pênaltis: a few seconds to kick once the goleiro is set? */
export const shotClockOn = (): boolean => read<boolean>('shot-clock', true);

/** are the sound effects on? */
export const soundsOn = (): boolean => read<boolean>('sounds', true);
/** where the commentator's choice is kept (src/game/narration.ts reads and writes it) */
export const NARRATION_KEY = 'football-narration';
/** is the commentator on, in either language? */
export const commentatorOn = (): boolean => read<string>(NARRATION_KEY, 'pt') !== 'off';
