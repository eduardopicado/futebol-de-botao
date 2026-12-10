/* "🔇 Tap for sound".
 *
 * iOS can stop every sound: the app away, a call, another app's audio. The
 * game tries to bring it back with no tap (src/lib/sfx.ts), and if that has
 * not worked within a moment the sound is silenced and asked: only a tap
 * brings it back. In a game against the computer that next tap could be a
 * whole turn away, heard in silence. So the game says so, over whatever is on
 * the screen, and the tap that wakes the sound (on the note or anywhere)
 * takes it away. Only when there is something to hear: the sound effects or
 * the commentator on. */

import { el } from '../lib/dom';
import { onSound } from '../lib/sfx';
import { commentatorOn, soundsOn } from './choices';

export function watchSound(): void {
  const note = el('button', { class: 'sound-note', type: 'button', hidden: '', text: '🔇 Tap for sound' });
  document.body.append(note);
  onSound((now) => {
    document.documentElement.dataset.sound = now.kind;
    note.hidden = !(now.kind === 'silenced' && now.asked && (soundsOn() || commentatorOn()));
  });
}
