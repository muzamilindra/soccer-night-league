// Boot and the one loop. The URL decides what happens: ?shot=cover|goal|pass|fulltime stages a
// deterministic still for a screenshot, otherwise the game opens on its title screen and runs a
// fixed 1/60 s simulation, reading the keyboard and mouse once a frame. Screens: title, play,
// paused and full time; the match itself lives in match.js.

import { STEP, MATCH } from './config.js';
import { createRandom } from './math.js';
import { createMatch, PHASE } from './match.js';
import { createRenderer, SCREEN_TITLE, SCREEN_PLAY, SCREEN_PAUSED, SCREEN_FULLTIME } from './render.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const rawSeed = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(rawSeed) ? rawSeed : 20261207;

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const renderer = createRenderer(canvas);
const match = createMatch(seed);

if (shotName) runShot(shotName);
else runGame();

/** ?shot=NAME: stage the scene, paint it twice so fonts and paths settle, then flag it ready. */
function runShot(name) {
  const scene = stageShot(name, match, seed);
  let painted = 0;
  function paint() {
    renderer.draw(match.state, scene.screen);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
  if (statusEl) statusEl.textContent = scene.description;
}

function runGame() {
  const input = createInput(canvas);
  const audio = createAudio();
  input.onFirstGesture(() => audio.unlock());

  let screen = SCREEN_TITLE;
  let accumulator = 0;
  let lastTime = performance.now();
  let lastKickSerial = match.state.ball.kickSerial;
  let announced = '';

  function announce(text) {
    if (!text || text === announced) return;
    announced = text;
    if (statusEl) statusEl.textContent = text;
  }

  function beginMatch() {
    match.reset();
    match.state.rng = createRandom(seed);
    lastKickSerial = match.state.ball.kickSerial;
    match.state.events = [];
    accumulator = 0;
    screen = SCREEN_PLAY;
    audio.unlock();
    announce('Kick off. Northside FC to start.');
  }

  function inputCommand() {
    const pointer = input.pointer;
    return {
      mx: input.axisX(),
      my: input.axisY(),
      sprint: input.isDown('sprint'),
      switchPressed: input.wasPressed('switch'),
      passDown: input.wasPressed('pass'),
      passUp: input.wasReleased('pass'),
      shootDown: input.wasPressed('shoot'),
      shootUp: input.wasReleased('shoot'),
      hasAim: pointer.used,
      aimX: pointer.x,
      aimY: pointer.y,
    };
  }

  function handleScreens() {
    if (screen === SCREEN_TITLE) {
      if (input.wasPressed('confirm')) beginMatch();
    } else if (screen === SCREEN_PLAY) {
      if (input.wasPressed('pause')) {
        screen = SCREEN_PAUSED;
        match.state.human.charging = null;
        match.state.aim = null;
        announce('Paused.');
      }
    } else if (screen === SCREEN_PAUSED) {
      if (input.wasPressed('pause') || input.wasPressed('confirm')) {
        screen = SCREEN_PLAY;
        accumulator = 0;
        announce('Playing.');
      }
    } else if (screen === SCREEN_FULLTIME) {
      if (input.wasPressed('confirm')) beginMatch();
    }
  }

  function reactToMatch(speak) {
    const state = match.state;
    if (state.ball.kickSerial !== lastKickSerial) {
      lastKickSerial = state.ball.kickSerial;
      audio.kick(Math.min(1, state.ball.kickPower / 760));
    }
    audio.setCrowd(state.fx.crowd);
    while (state.events.length > 0) {
      const event = state.events.shift();
      if (!speak) continue;
      if (event.type === 'goal') {
        audio.goalRoar();
        announce(event.text);
      } else if (event.type === 'kickoff') {
        audio.whistle(1);
        announce(event.text);
      } else if (event.type === 'halftime') {
        audio.whistle(2);
        announce(event.text);
      } else if (event.type === 'fulltime') {
        audio.whistle(2);
        announce(event.text);
      } else if (event.type === 'restart') {
        announce(event.text);
      }
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const delta = Math.min((now - lastTime) / 1000, MATCH.maxFrame);
    lastTime = now;
    handleScreens();

    if (screen === SCREEN_PLAY) {
      accumulator += delta;
      let steps = 0;
      while (accumulator >= STEP && steps < 8 && screen === SCREEN_PLAY) {
        match.step(STEP, inputCommand());
        accumulator -= STEP;
        steps += 1;
        if (match.state.phase === PHASE.FULLTIME) screen = SCREEN_FULLTIME;
      }
      reactToMatch(true);
    } else if (screen === SCREEN_TITLE) {
      // attract mode: the AI plays itself behind the title card, with the clock held at 0:00
      accumulator += delta;
      let steps = 0;
      while (accumulator >= STEP && steps < 4) {
        match.step(STEP, null, { freezeClock: true });
        accumulator -= STEP;
        steps += 1;
      }
      reactToMatch(false);
    } else {
      accumulator = 0;
    }

    renderer.draw(match.state, screen);
    input.endFrame();
  }

  // Leaving the tab pauses a running match rather than letting the AI play on unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      match.state.human.charging = null;
      match.state.aim = null;
      announce('Paused.');
    }
  });

  announce('Night League. Press Enter to kick off.');
  requestAnimationFrame(frame);
}
