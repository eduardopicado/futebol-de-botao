import './styles/app.css';

import { startRouter, type Route } from './lib/router';
import { unlockSpeech, watchVoices } from './lib/speech';
import { loadClips, unlockClips } from './lib/audio';
import { backSfx, loadSfx, setSfxEnabled, staleSfx, unlockSfx, wakeSfx } from './lib/sfx';
import { watchForUpdates } from './lib/update';
import { startPads } from './lib/pad';
import { soundsOn } from './game/choices';
import * as home from './game/home';
import { mountScene } from './game/scene';
import { watchSound } from './game/sound-note';
import { watchOrientation } from './game/orientation';

const routes: Route[] = [
  { path: 'home', mount: home.mount },
  { path: 'treino', title: 'Treino', load: () => import('./game/treino') },
  { path: 'goleiro', title: 'Treino: goleiro', load: () => import('./game/goleiro') },
  { path: 'partida', title: 'Partida', load: () => import('./game/partida') },
  { path: 'computador', title: 'Partida', load: () => import('./game/partida').then((g) => ({ mount: g.mountComputer })) },
  /* picking the teams before a match */
  { path: 'teams-1', title: '1 player', load: () => import('./game/pick').then((g) => ({ mount: g.mountOne })) },
  { path: 'teams-2', title: '2 players', load: () => import('./game/pick').then((g) => ({ mount: g.mountTwo })) },
  { path: 'pen-teams-1', title: 'Pênaltis', load: () => import('./game/pick').then((g) => ({ mount: g.mountPenaltiesOne })) },
  { path: 'pen-teams-2', title: 'Pênaltis', load: () => import('./game/pick').then((g) => ({ mount: g.mountPenaltiesTwo })) },
  { path: 'penaltis-1', title: 'Pênaltis', load: () => import('./game/penaltis').then((g) => ({ mount: g.mountComputer })) },
  { path: 'penaltis-2', title: 'Pênaltis', load: () => import('./game/penaltis') },
  { path: 'copa', title: 'Copa', load: () => import('./game/copa') },
  { path: 'copa-team', title: 'Copa', load: () => import('./game/pick').then((g) => ({ mount: g.mountCup })) },
  { path: 'copa-jogo', title: 'Copa', load: () => import('./game/partida').then((g) => ({ mount: g.mountCup })) },
  { path: 'copa-penaltis', title: 'Copa', load: () => import('./game/penaltis').then((g) => ({ mount: g.mountCup })) },
  { path: 'settings', title: 'Settings', load: () => import('./game/settings') },
  { path: 'how-to-play', title: 'How to play', load: () => import('./game/guide') },
];

/* iOS keeps speech and audio locked until they are started inside a real
   gesture, so the very first tap anywhere unlocks the device voice and the
   sound effects. */
function listenForTaps(): void {
  let first = true;
  /* every tap, one way in. Safari may count a touch as a tap only when the
     finger lifts, so the recordings and the sound effects are woken then too,
     and on every tap: iOS silences sound again whenever the iPad sleeps or
     the app is left and reopened, and a silenced sound comes back only in a
     tap (src/lib/sfx.ts). All cheap to ask */
  const tapped = (e: Event): void => {
    if (first && e.type !== 'pointerup') {
      first = false;
      unlockSpeech();
      void unlockSfx();
    }
    unlockClips();
    if (e.type !== 'keydown') wakeSfx();
  };
  for (const type of ['pointerdown', 'pointerup', 'keydown']) document.addEventListener(type, tapped);
  /* away, iOS may silence them: back in view, they are tried again with no
     tap, and if they do not come back the game asks for one (sound-note.ts) */
  document.addEventListener('visibilitychange', () => { if (document.hidden) staleSfx('away'); else backSfx(); });
  window.addEventListener('pageshow', () => { if (!document.hidden) backSfx(); });
}

setSfxEnabled(soundsOn());
watchVoices();
/* recorded lines and sounds if this build shipped any; harmless and silent
   if not. Fetched now, not on the first tap (src/lib/sfx.ts says why) */
void loadClips();
void loadSfx();
listenForTaps();
watchSound();
watchForUpdates();
/* a game controller, if one is paired (src/lib/pad.ts) */
startPads();

mountScene();
watchOrientation();

const app = document.querySelector<HTMLElement>('main#app');
if (app) startRouter(app, routes);
