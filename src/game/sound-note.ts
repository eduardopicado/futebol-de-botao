/* "🔇 Tap for sound".
 *
 * Back from the background, iOS may have silenced every sound until the
 * next tap (src/lib/sfx.ts: the sound is then silenced, why: away). In a
 * game against the computer that next tap could be a whole turn away, heard
 * in silence. So the game says so, over whatever is on the screen, and the
 * tap that wakes the sound (on the note or anywhere) takes it away. Only when
 * there is something to hear: the sound effects or the commentator on. */

import { el } from '../lib/dom';
import { onSound } from '../lib/sfx';
import { commentatorOn, soundsOn } from './choices';

export function watchSound(): void {
  const note = el('button', { class: 'sound-note', type: 'button', hidden: '', text: '🔇 Tap for sound' });
  document.body.append(note);
  onSound((now) => {
    document.documentElement.dataset.sound = now.kind;
    note.hidden = !(now.kind === 'silenced' && now.why === 'away' && (soundsOn() || commentatorOn()));
  });
}
