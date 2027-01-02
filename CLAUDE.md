# CLAUDE.md

Futebol de botão, the Brazilian table-football game, for players of all ages:
one against the computer, or two on one iPad. It is played on an iPad from the
home screen (Safari, added as an app), and on phones. It grew out of the
Futebol de Botão angles game in `eduardopicado/sounds-of-reading`, which stays
there as a lesson; the first brief was `docs/HANDOVER.md`, and the match's
rules are the simple ones agreed from the CBFM 3 Toques rulebook, or by
choice from its 1 Toque rulebook (`src/content/match.ts` lists them).

## Rules

- No accounts, analytics, ads, or network requests. Fonts are self-hosted.
  Nothing leaves the device. The built page carries a Content-Security-Policy
  (`vite.config.ts`) that makes the browser refuse any other origin; a new
  kind of resource has to be allowed there.
- Static site, offline-capable PWA on GitHub Pages. State in `localStorage`
  only, through `src/lib/storage.ts`, which guards every call and returns the
  fallback for a saved value of the wrong kind.
- The physics (`src/content/botao.ts`) uses only + − × ÷ and square roots, at
  240 steps a second, so a flick does exactly the same thing on every device
  and in the tests. Keep it that way: replays, the computer opponent and the
  tests depend on it. No `Math.sin`, `atan2` or randomness inside `simulate`.
  A chip (a flick's `lift`, Cobertura) gives the ball a height: it flies
  over buttons and a goleiro, in under the crossbar, off it or over it; with
  no lift a flick is exactly what it was.
- The pull counts from where the finger lands, not from the middle of the
  button; under 1.5 units of movement is no flick. A `pointercancel` drops the
  drag, and a finger still down when a shot starts is no flick.
- A game controller (`src/lib/pad.ts`) flicks through the finger's own hold
  in `board.ts` (`src/game/hold.ts`: idle, picked, aiming by finger or pad,
  sliding the goleiro; each state draws what it holds and clears it on the
  way out): the same band, arrow, lift and `flickFor`, so the physics never
  knows which it was. The left stick points where the button goes,
  south flicks; buttons are named by where they sit (south is ✕ on a
  DualSense, B on an 8BitDo). Off the table the d-pad moves through the
  screen's buttons. A touch takes over at once.
- Nothing guide-like stays on the table when no button is held. Say what
  happened in words, above the table, or animate it and then clear it.
- A portrait match has one row for Back, the note and the score. The first
  shooting reminder for each player shares the note's space; it waits while
  the note says why the whistle went (a foul, a parked ball, a goal that did
  not count), not for how the last turn ended. A goal says it all on the
  table (GOOOL!, the scorer's name and his button), so the note is put away
  while it does, its words left for a screen reader, and nothing repeats the
  score; on a phone ↺ Replay hangs in the corner beside the net. In landscape
  on iPad, the scoreboard beside the table adds team names, rules
  and the goal target or clock. The turn and touches and each side's own
  buttons ("Pro gol!", Pronto, Cobertura) stay beside the nets.
- iPhone play is portrait only. The rotation prompt keeps the current
  screen mounted and pauses game time. Matches and shootouts show the
  score and both line-ups above the prompt. Use `life.later` for game
  timers and `playTime()` for elapsed time across frames.
- A goal or a near miss is slowed only under the TV camera.
- A penalty (a shootout's kicks, or one in a match) is played with the camera
  closed in on its goal (`board.zoom`): the table only scaled, so a finger
  still lands where things are drawn.
- The TV camera (`src/game/camera.ts`) is presentation only: it tilts the
  table for a called shot or a penalty while nothing can be flicked, draws
  what stands up (goals, goleiros, the ball) on a flat layer from the same
  camera, and is back to straight above before a finger can land. Never
  under Reduce Motion. It is a machine in `board.ts` (above, shot, holding,
  returning: `CAMERA_MOVES`, `data-camera`): a screen turns it on for the
  shot and off after it, the camera holds on the goal or the miss
  (`PACE.tvHold`) and turns back by itself, and the screen waits for
  `board.flat()` before anyone may flick. The camera and the close-up are
  worked out in pixels, so again whenever the table resizes.
- The rules of a match live in `src/content/match.ts` and nowhere else, pure
  and unit-tested; a screen asks it what a flick led to. Side a plays up the
  table from the bottom, side b down it; the physics always sees the side
  playing attacking the top, so side b's table is turned round for it.
- The game screen fits the screen with no scrolling: the table has
  `touch-action: none`, so on a phone a swipe that starts on a button is a
  flick, not a scroll.
- No filters in the SVG: shading is gradients only, so it stays at 60 fps on
  an iPad; a botão's light and shade is one picture, a botão modelled in 3D
  and lit (`src/assets/botao.webp`, made by `npm run make:botao`), laid over
  its team's colours. Motion stops under Reduce Motion.
- The app never ships a club's crest (a trademark). Clubs come as kit colours,
  countries with their flag; a player can add a crest from the device's own
  photos (`src/lib/crests.ts`). Until then a club wears a plain crest, the
  app's own: its initials (RM, PSG) on a shield, the same plain shape for
  every club (`plainCrest` in `teams.ts`), on its shirt, its buttons and its
  goleiro. The picker and pre-match line-ups show the shirt with matching
  shorts. The score, shootout rows and rotation prompt use a country's flag
  or a club or custom team's saved crest, falling back to a shirt.
- Keep the home kits in `TEAMS` and the picker grid. When `clash` finds
  two similar unmarked buttons, `awayKitFor` gives side b a plain away
  kit on its card and throughout play. Side a keeps its home kit. Store
  only the ids and compare rivals by id, since an away kit is a copy.
  Treino keeps a chosen opponent between drills. With Anyone, the next
  draw skips the previous opponent. Random opponents and Copa draws
  still avoid clashes.
- Draw the button from the kit being worn. `buttonTeam` puts the shirt
  on the rim and side and the shorts in the centre. Use the trim in the
  centre if the shirt and shorts are less than 160 apart by `gap`. Use
  this copy for the table, goal, desk, title and line-up numbers. Keep
  the actual kit for the goleiro, shirts and clash checks.
- Choose the turn rings once from the two worn shirts. Within a gap of
  less than 160, check gold first (red ring), then red (gold ring).
  An unforced side takes the other colour. With neither forced, side a
  gets gold and b red. Brazil alone uses bright green (#22FF66) in
  place of red. Its opponent keeps the usual colour on either side.
  Touch dots, line-ups and score stripes follow the rings, including in
  the separate iPhone pause dialog. The stripes use a lighter red.
- Andika for anything a player reads (its single-storey a and g read well at
  any age); Baloo 2 for the big titles.
- Speech: every call wrapped in try/catch; unlocked on the first tap for iOS.
  The commentator is Portuguese by default, English or off by choice. His
  lines are recorded (`public/audio/README.md`): a line added to
  `src/content/commentary.ts` is said by the device voice until
  `npm run make:audio` has recorded it, in the same voice. The scorer's
  name after a goal is never recorded: it can be changed on the device.
  One line at a time, recorded or not: the voice is a machine in
  `src/lib/speech.ts` (quiet, a recording, the device voice). A line cut
  off, by the next one or by leaving, says so (`onCut`), never that it
  ended; the commentator's `then` is told whether his call was heard, and
  words that were to follow it are dropped (`ifHeard`), not said late over
  whatever is happening by then.
- The first tap fetches nothing. The recorded sound effects are fetched as
  the app starts and only decoded on the tap; in Chrome, a tap that also
  asks the offline worker for files can leave a new version waiting for
  good, and that tap may be the one on "New version".
- The commentator's recordings play through the sound effects' own audio
  context (`src/lib/audio.ts` joins its element to it), one way out for every
  sound: played on their own, they made iOS silence the sound effects until
  the next tap. iOS can still silence them after the app has been in the
  background; the next tap then gives them a new audio context
  (`src/lib/sfx.ts`), and the recordings a new element joined to it. The
  sound's state is a machine there (locked, running, silenced). While the
  app is in view the context is looked at twice a second: stopped, or its
  clock stuck, it is silenced and resumed with no tap (iOS allows that for a
  context a tap started once), and it runs again when its clock goes. Not
  back within a moment, the game says "🔇 Tap for sound" until a tap; and
  back with no tap after the app was away, the next tap still makes a new
  context, as iOS can keep one silent while its clock goes. Every tap comes
  in one way (`main.ts`).
- A game screen's own state is a machine (`src/lib/machine.ts`), apart from
  the rules' `m.phase`: line-ups (a few seconds, or until a tap), toss,
  ready, thinking (the computer, asked once on the way in), playing, after,
  over (Treino and Goleiro have their own few).
  Only ready lets a finger or a button act; what a state needs (the
  computer's move, the shot clock) starts on the way in and stops on the
  way out, never in `render()`; and a flick always leaves playing, even on
  an error, so a match never freezes. `data-state` shows it. What belongs to
  one kick is ready's own data (Cobertura armed, the shot clock's seconds),
  changed with `update`, which leaves nothing; any way out of ready forgets
  it, so the next taker never inherits it.
- A screen schedules its timers through `lifetime()` (`src/lib/life.ts`) and
  ends it on unmount, so nothing it planned happens after it has been left. The
  router also cancels speech and stops sound effects on the way out.
- Test at iPad Safari sizes (820×1180 both ways) and 375px wide. Zero console
  errors.
- The launch images (what iOS shows while the app starts) are the start
  screen with nothing to tap. Change the start screen and make them again:
  `npm run build && npm run make:launch`; the launch test fails until then.

## Commands

```
npm run dev        # local dev server
npm run build      # typecheck, then build to dist/
npm run test:unit  # physics, planner, the match's rules, set-ups, shared code
npm test           # unit tests, then the Playwright suite
npm run make:launch  # by hand: the launch images, from the built app, into public/launch/
npm run make:audio   # by hand, with ELEVENLABS_API_KEY: the commentator's lines, into public/audio/
npm run make:sfx     # by hand, with ELEVENLABS_API_KEY: the sound effects, into public/audio/sfx/
npm run make:botao   # by hand, python3 with numpy and Pillow: the botão's light and shade, into src/assets/
```

CI runs all of these but make:launch, make:audio, make:sfx and make:botao on
every pull request and push, the browser tests as one job per device (WebKit
too).
GitHub Pages deploys only after CI has passed on a push to `main`
(`.github/workflows/deploy.yml`).

In a cloud session whose Playwright browser does not match the installed
`@playwright/test`, point it at the pre-installed one:
`PLAYWRIGHT_CHROMIUM=/opt/pw-browsers/chromium npx playwright test`.

## Layout

```
src/content/botao.ts      the table, the physics of a flick, the three-touch rule,
                          the goleiro (each rulebook's shape, at seven tenths of
                          its size so goals still come; on its line, or off it
                          at 1 Toque), a chip's flight (over buttons and the
                          goleiro, under or over the crossbar), and the planner
                          (aimAt, oneTouch, passPlan, robust) that finds a way
                          to score
src/content/match.ts      a match: turns (three free touches, or one at 1 Toque),
                          "Pro gol!" and the goleiro, fouls and penalties, the
                          parked ball (1 Toque), kick-off, buttons in a net,
                          winning, or the clock (halves, extra time, then
                          penalties, for the Copa); a penalty shootout; and
                          what a shot that missed was (saved, off the post,
                          close), its moment for slow motion, and the
                          commentator's other moments
src/content/computer.ts   the computer: its moves, when it calls "Pro gol!", when it
                          chips, where it stands its goleiro (off its line at 1
                          Toque; a guess, in a shootout), and how far off it is at
                          each level
src/content/treino.ts     Treino's set-ups, each with a way to score from it
src/content/guide.ts      How to play: the steps, for the rule chosen, each with a
                          little match played through the rules to show it
src/content/commentary.ts what the commentator shouts, both languages
src/game/table.ts         the table drawn: tray, felt, lines, goals, buttons (their
                          colours, a number painted on the rim, the modelled
                          light and shade over them, and the ring close round
                          the side to play, green for Brazil, otherwise gold or red,
                          only round the held one while one is held)
src/game/board.ts         the table on the screen, shared: both sides, both
                          goleiros, a flick played out (a chip's ball rising off
                          its shadow), the finger (and a chip's lift, held for)
src/game/hold.ts          who holds what on the table, finger or controller, as
                          states, and the pure parts of it (the unit tests')
src/game/orientation.ts   the iPhone rotation prompt and pause
src/game/score.ts         the match and shootout scoreboard in either orientation
src/game/flags.ts         small flags drawn locally for the score and pause screen
src/game/partida.ts       a match on the screen, two players or one against the
                          computer (a round of the Copa too): the line-ups, the
                          toss, the note that turns to face whoever has to act,
                          "Pro gol!" and Pronto, the goal replayed, full time
src/game/lineups.ts       the line-ups before a match or shootout and when paused
                          on iPhone, with each team's name and its goleiro
                          and buttons (onTheTable in squads.ts), or its goleiro
                          and takers in order (theTakers), with the numbers on
                          their rims; a match's penalties go without
src/game/cup.ts           the Copa: three opponents drawn, a level for each round,
                          ties against the clock (penalties if still level), the
                          results kept, the cups won; and where the tie being
                          played stands (match, penalties, won, celebrated: one
                          stored key, so a reload loses none of it)
src/game/copa.ts          the Copa's page: the rounds, the next match (or its
                          penalties, if a shootout was left), the trophy
src/game/penaltis.ts      Pênaltis: a penalty shootout, two players or one
                          against the computer, or a Copa tie's penalties; the
                          line-ups (not for a match's penalties), the
                          goleiro placed as the rule says and hidden from the
                          taker until the kick, and the shot clock; or arcade
                          (Pênaltis on its own only): the goleiro dragged as the
                          ball comes, the kick then worked out again with him
                          there (diveFrame and dived in match.ts)
src/game/treino.ts        Treino: three touches, free shooting, Show me
src/game/goleiro.ts       Treino: Goleiro, ten shots by the computer to save
src/game/guide.ts         How to play: the steps to tap through, each demo played
                          on its own table
src/game/choices.ts       what the settings chose, read where a game needs it
src/game/scene.ts         the desk round the table (the pictures in src/assets/)
src/game/home.ts          the start screen: 1 player, 2 players, Copa, Pênaltis,
                          Treino, How to play and Settings
src/game/icons.ts         the menu’s symbols, drawn on a 24-unit grid
src/game/intro.ts         draws the title and the selected team's button, with
                          one opening flick unless Reduce Motion is on
src/game/pick.ts          one kit grid for matches, Pênaltis and Copa. Tap a
                          side to edit it. Starting saves the teams.
src/styles/pick.css       picker layout, with separate space for the start button
src/game/shirts.ts        a team as a shirt to tap, and the button that gives a
                          team its crest (the picker and the settings share them)
src/game/settings.ts      the settings: goals to win or halves on the clock, the rule, buttons a side,
                          computer level, commentator, sound effects, reading
                          aloud, crests and players
src/game/teams.ts         home and away kits, flags, opponent selection,
                          buttonTeam for button colours, turnRings for each side,
                          numberColour, a kit colour that stands out on the rim;
                          plainCrest, a club's initials on a shield until a crest
                          is added for it
src/game/squads.ts        the players: each real team's twelve (six of its men's squad,
                          November 2026, then famous and classic ones), the six
                          picked to play, numbers and names, changed by anyone
                          on the device, and who of them is on the table
src/game/narration.ts     the commentator ("Goooool do Brasil!", "Na trave!")
src/game/confetti.ts      confetti in the winners' colours, over a win
src/game/moment.ts        a goal felt: a flash, the table shaking, GOOOL! in gold
                          for every team, his name and his button under it;
                          GOL CONTRA! in white and red, and whose goal it is
src/game/camera.ts        the TV camera for a called shot: its states (above, shot,
                          holding, returning), the tilt, and the goals,
                          goleiros and ball standing where it puts them
src/game/pace.ts          how long the game waits between things, in one place
src/game/sound-note.ts    "🔇 Tap for sound", when iOS has stopped it and it has not
                          come back by itself
src/lib/                  speech, sfx, audio (the commentator's recorded lines),
                          storage, crests, life, router, dom, machine (a
                          state machine: one named state and its data, the
                          moves allowed, what happens on the way in and out,
                          and `update` for its data in place), update and
                          update-flow (the "new version, tap to update" button
                          and its states), pad (game
                          controllers: the sticks, the d-pad through a
                          screen's buttons, the aim kept when a stick is let go)
src/assets/wordmark.svg   the home screen lettering and underline
src/assets/tray.webp      the wooden tray, cut from the design handoff, its rim
                          as deep at the bottom as at the top
src/assets/botao.webp     a botão's light and shade, modelled in 3D and lit
                          (tools/make-botao.py), over any team's colours
tests/unit/               physics, planner, the match's rules, the computer, set-ups, teams,
                          squads, the Copa, the guide's demos, storage, sfx, speech, crests,
                          the recordings, the controller's sticks, the state machines, who holds what
tests/e2e/                Playwright, real finger drags through the table's viewBox
                          (and a pretend controller, pad.spec.ts);
                          a screen that will not open (router), and a new version
                          found and swapped in by the real offline worker (update)
tools/launch.ts           the launch images: each iPad's and iPhone's screen, and
                          the links to them (the build puts them in index.html)
tools/make-launch.ts      renders them from the built app into public/launch/
tools/make-audio.ts       records the commentator's lines with ElevenLabs into
                          public/audio/ (its README says what is there)
tools/make-sfx.ts         records the sound effects (the crowd's roar and groan
                          among them) with ElevenLabs into public/audio/sfx/
tools/make-botao.py       models a botão in 3D, lights it, and bakes its light and
                          shade into src/assets/botao.webp
tools/ts-imports.ts       lets node run a tool that imports from src/
.claude/skills/           grill-me and grilling (mattpocock/skills, MIT)
```
