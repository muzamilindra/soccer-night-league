// The four staged scenes behind ?shot=cover|goal|pass|fulltime. Each one starts from a real match,
// plays the simulation forward with the AI driving both teams, and then scripts only the small
// thing the frame is about — a pass in flight, a shot already in the net, a team walking off.
// Because the seed fixes the random source, a URL always paints the same picture.

import { PITCH, GOAL, STEP } from './config.js';
import { createRandom } from './math.js';
import { PHASE, HOME, AWAY } from './match.js';
import { placeBall, attachBall, passBall, shootBall } from './ball.js';
import { SCREEN_PLAY, SCREEN_FULLTIME } from './render.js';

/** Run the real match forward without letting the clock move: the shape comes from the AI. */
function runSteps(match, seconds) {
  const steps = Math.max(1, Math.round(seconds / STEP));
  for (let i = 0; i < steps; i += 1) match.step(STEP, null, { freezeClock: true });
}

function setStage(state, { time, half, score, possession, shots, passes, saves, onTarget }) {
  state.time = time;
  state.half = half;
  state.score = [score[0], score[1]];
  state.phase = PHASE.PLAY;
  state.aim = null;
  state.human.charging = null;
  state.human.passCharge = 0;
  state.human.shotCharge = 0;
  state.fx.shake = 0;
  state.fx.flash = 0;
  state.fx.goalTeam = -1;
  state.fx.concedingTeam = -1;
  state.fx.confetti = [];
  state.fx.crowd = 0.45;
  state.fx.crowdTarget = 0.45;
  state.banner = null;
  state.stats.possession = [possession[0], possession[1]];
  state.stats.shots = [shots[0], shots[1]];
  state.stats.passes = [passes[0], passes[1]];
  state.stats.saves = [saves[0], saves[1]];
  state.stats.onTarget = [onTarget[0], onTarget[1]];
}

/**
 * Stage the named scene on `match` and return the screen to paint plus a line for the page's
 * status element. Unknown names fall back to the cover.
 */
export function stageShot(name, match, seed) {
  match.reset();
  const state = match.state;
  state.rng = createRandom(seed ^ 0x9e3779b9);
  state.controlled = null;
  state.manualTarget = null;
  state.controlLock = 0;

  if (name === 'goal') return stageGoal(match, state);
  if (name === 'pass') return stagePass(match, state);
  if (name === 'fulltime') return stageFullTime(match, state);
  return stageCover(match, state);
}

/** Kickoff, 12:34: Northside's midfield has just slipped a pass forward and the shapes are set. */
function stageCover(match, state) {
  runSteps(match, 1.9);
  const home = state.teams[HOME];
  const passer = home.players[7];
  const striker = home.players[9];

  passer.x = PITCH.x + PITCH.width * 0.395;
  passer.y = PITCH.centreY + 62;
  passer.facing = -0.6;
  passer.stamina = 0.92;
  passer.vx = 40;
  passer.vy = -20;

  striker.x = PITCH.x + PITCH.width * 0.545;
  striker.y = PITCH.centreY - 54;
  striker.facing = -0.2;
  striker.vx = 110;
  striker.vy = -32;
  striker.stamina = 0.84;

  // keep an opponent goal-side of the runner so the picture reads as an attack
  const chase = state.teams[AWAY].players[4];
  chase.x = PITCH.x + PITCH.width * 0.62;
  chase.y = PITCH.centreY - 26;

  placeBall(state.ball, passer.x + 15, passer.y - 9);
  attachBall(state.ball, passer);
  passBall(state.ball, passer, striker, 0.64);
  runSteps(match, 0.28);

  state.phase = PHASE.PLAY;
  state.controlled = striker;
  state.manualTarget = striker;
  state.controlLock = 8;
  state.banner = null;
  state.aim = null;
  setStage(state, {
    time: 12 * 60 + 34,
    half: 1,
    score: [0, 0],
    possession: [42, 36],
    shots: [4, 3],
    passes: [58, 47],
    saves: [1, 1],
    onTarget: [2, 2],
  });
  state.controlled = striker;
  state.manualTarget = striker;
  state.controlLock = 8;
  state.animTime = 26.5;
  state.fx.crowd = 0.5;
  state.fx.crowdTarget = 0.5;
  return { screen: SCREEN_PLAY, description: 'Cover shot: Northside FC attack at 12:34, first half.' };
}

/** 78:44, second half, 2-1: the ball is in the Riverside net and the stand is on its feet. */
function stageGoal(match, state) {
  runSteps(match, 1.7);
  const home = state.teams[HOME];
  const away = state.teams[AWAY];
  const rightLine = PITCH.x + PITCH.width;
  const cy = PITCH.centreY;

  state.phase = PHASE.PLAY;
  state.half = 2;

  const shooter = home.players[10];
  shooter.x = rightLine - 88;
  shooter.y = cy + 46;
  shooter.facing = -0.2;
  shooter.stamina = 0.7;

  const striker = home.players[9];
  striker.x = rightLine - 62;
  striker.y = cy - 34;
  const midfielder = home.players[7];
  midfielder.x = rightLine - 128;
  midfielder.y = cy + 96;

  // the beaten keeper: wrong side of his goal, and not allowed to pinch this one
  const keeper = away.players[0];
  keeper.x = rightLine - 14;
  keeper.y = cy - 24;
  keeper.touchCooldown = 6;

  away.players[4].x = rightLine - 40;
  away.players[4].y = cy + 96;
  away.players[5].x = rightLine - 54;
  away.players[5].y = cy - 92;
  away.players[6].x = rightLine - 104;
  away.players[6].y = cy - 4;

  placeBall(state.ball, shooter.x + 10, shooter.y - 2);
  attachBall(state.ball, shooter);
  shootBall(state.ball, shooter, rightLine + 8, cy + 24, 0.88);
  state.stats.shots[HOME] += 1;
  state.lastShotBy = shooter;

  for (let i = 0; i < 80 && state.phase !== PHASE.CELEBRATE; i += 1) {
    match.step(STEP, null, { freezeClock: true });
  }
  for (let i = 0; i < 26; i += 1) match.step(STEP, null, { freezeClock: true });

  // if the keeper got a fingertip to it, the frame still wants the net bulging
  if (state.phase !== PHASE.CELEBRATE) {
    state.score[HOME] = Math.max(2, state.score[HOME]);
    state.score[AWAY] = 1;
    state.phase = PHASE.CELEBRATE;
    state.fx.goalTeam = HOME;
    state.fx.concedingTeam = AWAY;
    state.fx.shake = 0.7;
    state.fx.flash = 0.5;
    state.fx.crowd = 0.95;
    state.fx.crowdTarget = 0.95;
    state.ball.trail = [];
    for (let i = 0; i < 180; i += 1) {
      state.fx.confetti.push({
        x: 250 + (state.rng.next() * 780),
        y: 140 + state.rng.next() * 180,
        vx: (state.rng.next() - 0.5) * 170,
        vy: 30 + state.rng.next() * 80,
        rot: state.rng.next() * 6.2,
        vr: (state.rng.next() - 0.5) * 10,
        w: 4 + state.rng.next() * 5,
        h: 7 + state.rng.next() * 6,
        life: 2.4 + state.rng.next() * 2,
        color: ['#ffd15c', '#57e2d1', '#ff6b6b', '#f5f8fb'][i % 4],
      });
    }
  }

  const scorer = state.ball.lastKicker ?? shooter;
  state.score[AWAY] = 1;
  state.score[HOME] = 2;
  state.phase = PHASE.CELEBRATE;
  state.phaseTimer = 3.05;
  state.fx.goalTeam = HOME;
  state.fx.concedingTeam = AWAY;
  state.time = 78 * 60 + 44;
  state.half = 2;
  state.controlled = striker;
  state.manualTarget = striker;
  state.controlLock = 8;
  state.aim = null;
  state.human.charging = null;
  state.fx.shake = Math.max(state.fx.shake, 0.72);
  state.fx.crowd = 1;
  state.fx.crowdTarget = 1;
  state.fx.wave = 1;
  state.banner = {
    kind: 'goal',
    title: 'GOAL!',
    scorer: `${scorer.number} ${scorer.name}`,
    detail: 'Northside FC  2 – 1  Riverside United',
    team: HOME,
    time: state.time,
  };
  state.stats.possession = [37, 28];
  state.stats.shots = [9, 5];
  state.stats.passes = [104, 88];
  state.stats.saves = [2, 4];
  state.stats.onTarget = [5, 2];

  // the ball sits in the side netting, the keeper is still going the wrong way
  state.ball.owner = null;
  state.ball.x = rightLine + GOAL.depth * 0.62;
  state.ball.y = cy + 22;
  state.ball.z = 0;
  state.ball.vz = 0;
  state.ball.vx = 0;
  state.ball.vy = 0;
  state.ball.trail = [];
  keeper.x = rightLine - 15;
  keeper.y = cy - 26;
  keeper.diveTime = 0.6;
  keeper.diveDir = -1;
  keeper.vy = -150;
  keeper.vx = 0;
  state.animTime = 31.4;

  return { screen: SCREEN_PLAY, description: 'Goal shot: Northside FC 2 – 1 Riverside United, 78:44, second half.' };
}

/** 34:10, first half: your playmaker has the ball in the left half-space with a lane open. */
function stagePass(match, state) {
  runSteps(match, 1.9);
  const home = state.teams[HOME];
  const away = state.teams[AWAY];
  const cy = PITCH.centreY;

  const passer = home.players[7];
  const runner = home.players[9];

  passer.x = PITCH.x + PITCH.width * 0.335;
  passer.y = cy + 74;
  passer.facing = -0.52;
  passer.stamina = 0.56;
  passer.vx = 74;
  passer.vy = -30;
  passer.sprinting = true;
  passer.intent = { x: 0.8, y: -0.5, sprint: true };

  runner.x = PITCH.x + PITCH.width * 0.62;
  runner.y = cy - 48;
  runner.facing = -0.1;
  runner.vx = 128;
  runner.vy = -34;
  runner.stamina = 0.74;

  // two opponents closing the passer down
  const presser = away.players[5];
  presser.x = passer.x + 44;
  presser.y = passer.y - 30;
  const cover = away.players[6];
  cover.x = passer.x - 16;
  cover.y = passer.y + 58;

  placeBall(state.ball, passer.x + Math.cos(passer.facing) * 18, passer.y + Math.sin(passer.facing) * 18);
  attachBall(state.ball, passer);

  state.phase = PHASE.PLAY;
  setStage(state, {
    time: 34 * 60 + 10,
    half: 1,
    score: [0, 0],
    possession: [31, 24],
    shots: [5, 3],
    passes: [44, 37],
    saves: [1, 2],
    onTarget: [2, 1],
  });
  state.controlled = passer;
  state.manualTarget = passer;
  state.controlLock = 9;
  state.human.charging = 'pass';
  state.human.passCharge = 0.62;
  state.human.hasAim = true;
  state.human.aimX = runner.x;
  state.human.aimY = runner.y;
  state.aim = { type: 'pass', x: runner.x, y: runner.y, power: 0.62, receiver: runner };
  state.animTime = 19.2;
  state.fx.crowd = 0.48;
  state.fx.crowdTarget = 0.48;
  return { screen: SCREEN_PLAY, description: 'Pass shot: Northside build-up at 34:10, first half.' };
}

/** Full time: 3-2 to Northside, the stats panel up, both sides walking off. */
function stageFullTime(match, state) {
  runSteps(match, 1.2);
  const home = state.teams[HOME];
  const away = state.teams[AWAY];
  const leftLine = PITCH.x;
  const rightLine = PITCH.x + PITCH.width;

  for (let i = 0; i < home.players.length; i += 1) {
    const player = home.players[i];
    player.x = leftLine + 16 + (i % 2) * 17;
    player.y = 176 + i * 40;
    player.facing = Math.PI + (i % 3) * 0.12;
    player.vx = 0;
    player.vy = 0;
    player.celebrate = 0;
    player.stamina = 0.35 + (i % 4) * 0.05;
  }
  for (let i = 0; i < away.players.length; i += 1) {
    const player = away.players[i];
    player.x = rightLine - 16 - (i % 2) * 17;
    player.y = 176 + i * 40;
    player.facing = (i % 3) * 0.12;
    player.vx = 0;
    player.vy = 0;
    player.celebrate = 0;
    player.stamina = 0.3 + (i % 4) * 0.05;
  }

  state.time = 90 * 60;
  state.half = 2;
  state.score = [3, 2];
  state.phase = PHASE.FULLTIME;
  state.phaseTimer = 0;
  state.banner = { kind: 'fulltime' };
  state.aim = null;
  state.human.charging = null;
  state.controlled = home.players[9];
  state.manualTarget = null;
  state.controlLock = 0;
  state.stats.possession = [58, 47];
  state.stats.shots = [15, 10];
  state.stats.passes = [412, 348];
  state.stats.saves = [4, 7];
  state.stats.onTarget = [8, 5];
  state.fx.shake = 0;
  state.fx.flash = 0;
  state.fx.crowd = 0.9;
  state.fx.crowdTarget = 0.9;
  state.fx.wave = 1;
  state.fx.confetti = [];
  state.fx.goalTeam = -1;
  state.fx.concedingTeam = -1;
  state.animTime = 47.5;
  placeBall(state.ball, PITCH.centreX, PITCH.centreY);
  return { screen: SCREEN_FULLTIME, description: 'Full time: Northside FC 3 – 2 Riverside United.' };
}
