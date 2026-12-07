// The referee and the scoreboard: match state, the clock (1.5 match seconds per real second,
// half time at 45:00), kickoffs, throw-ins, corners and goal kicks, goal detection against the
// posts and the crossbar, possession and shot stats, celebrations and the final whistle. The
// simulation's step order lives here too: input, AI, bodies, ball, then the laws of the game.

import { PITCH, GOAL, MATCH, PLAYER, BALL, TEAMS, FORMATION } from './config.js';
import { clamp, dist, normalize, angleTo, wrapAngle, attackDir, createRandom } from './math.js';
import { createPlayer, placePlayer, stepPlayer, setIntent, stopPlayer } from './player.js';
import {
  createBall,
  placeBall,
  attachBall,
  passBall,
  shootBall,
  stepBall,
  bounceOffPost,
  ballSpeed,
  predictBall,
} from './ball.js';
import { updateAI, formationPoint, attackingGoal } from './ai.js';

export const PHASE = {
  KICKOFF: 'kickoff',
  PLAY: 'play',
  RESTART: 'restart',
  CELEBRATE: 'celebrate',
  HALFTIME: 'halftime',
  FULLTIME: 'fulltime',
};

export const HOME = 0;
export const AWAY = 1;

/** Builds a match and returns the state plus the functions a loop or a staged scene needs. */
export function createMatch(seed) {
  const state = {
    seed,
    rng: createRandom(seed),
    animTime: 0,
    time: 0,
    half: 1,
    phase: PHASE.KICKOFF,
    phaseTimer: 0,
    score: [0, 0],
    teams: [],
    ball: createBall(),
    stats: { possession: [0, 0], shots: [0, 0], passes: [0, 0], saves: [0, 0], onTarget: [0, 0] },
    controlled: null,
    manualTarget: null,
    controlLock: 0,
    human: { charging: null, passCharge: 0, shotCharge: 0, aimX: PITCH.centreX, aimY: PITCH.centreY, hasAim: false },
    aim: null,
    banner: null,
    events: [],
    lastShotBy: null,
    restart: { type: 'kickoff', team: 0, taker: null },
    fx: {
      shake: 0,
      flash: 0,
      crowd: 0.4,
      crowdTarget: 0.4,
      goalTeam: -1,
      concedingTeam: -1,
      confetti: [],
      wave: 0,
    },
    aiControlAll: false,
  };

  state.teams = TEAMS.map((definition, index) => ({
    index,
    id: definition.id,
    name: definition.name,
    short: definition.short,
    nickname: definition.nickname,
    attack: definition.attack,
    kit: definition.kit,
    players: definition.squad.map((spec, i) => createPlayer(index, spec, i)),
  }));

  resetMatch(state);
  return {
    state,
    step: (dt, command, options) => stepMatch(state, dt, command, options),
    reset: () => resetMatch(state),
    kickoff: (team) => startKickoff(state, team),
    restartAt: (type, team, x, y) => startRestart(state, type, team, x, y),
    scoreGoal: (team) => scoreGoal(state, team),
    chooseControlled: () => chooseControlled(state),
  };
}

/** A fresh match: 0-0, the 4-3-3 shapes, the ball on the centre spot and Northside to kick off. */
export function resetMatch(state) {
  state.time = 0;
  state.half = 1;
  state.score = [0, 0];
  state.animTime = 0;
  state.stats = { possession: [0, 0], shots: [0, 0], passes: [0, 0], saves: [0, 0], onTarget: [0, 0] };
  state.controlled = null;
  state.manualTarget = null;
  state.controlLock = 0;
  state.human.charging = null;
  state.human.passCharge = 0;
  state.human.shotCharge = 0;
  state.aim = null;
  state.banner = null;
  state.events = [];
  state.lastShotBy = null;
  state.fx.shake = 0;
  state.fx.flash = 0;
  state.fx.crowd = 0.4;
  state.fx.crowdTarget = 0.4;
  state.fx.goalTeam = -1;
  state.fx.concedingTeam = -1;
  state.fx.confetti = [];
  state.fx.wave = 0;
  placeTeams(state);
  startKickoff(state, HOME);
}

/** Every player to their formation slot, facing the right way, optionally with a full tank. */
export function placeTeams(state, restoreStamina = false) {
  for (const team of state.teams) {
    const facing = team.index === HOME ? 0 : Math.PI;
    for (const player of team.players) {
      const slot = FORMATION[player.index];
      const point = formationPoint(team.index, slot.nx, slot.ny);
      placePlayer(player, point.x, point.y, facing);
      player.baseX = point.x;
      player.baseY = point.y;
      if (restoreStamina) player.stamina = 1;
      player.markIndex = -1;
      player.touchCooldown = 0;
      stopPlayer(player);
    }
  }
}

/** Kickoff: the shapes, the taker and a partner on the spot, then a short countdown. */
export function startKickoff(state, teamIndex) {
  // a fresh tank at the opening whistle and after half time; goals keep the legs as they were
  placeTeams(state, state.time < 1 || (state.half === 2 && state.time <= MATCH.halfLength + 1));
  const centreX = PITCH.centreX;
  const centreY = PITCH.centreY;
  const dir = attackDir(teamIndex);
  const team = state.teams[teamIndex];
  const taker = team.players[9];
  const partner = team.players[7];
  taker.x = centreX - dir * 9;
  taker.y = centreY + 2;
  partner.x = centreX - dir * 34;
  partner.y = centreY + 22;
  // the opponents must stand outside the circle
  const opponent = state.teams[1 - teamIndex].players[9];
  opponent.x = centreX + dir * 46;
  opponent.y = centreY - 14;

  placeBall(state.ball, centreX, centreY);
  attachBall(state.ball, taker);
  taker.touchCooldown = 0.6;

  state.phase = PHASE.KICKOFF;
  state.phaseTimer = MATCH.kickoffPause;
  state.restart = { type: 'kickoff', team: teamIndex, taker };
  state.ball.lastTouch = teamIndex;
  state.ball.lastKicker = null;
  state.aim = null;
  state.human.charging = null;
  state.human.passCharge = 0;
  state.human.shotCharge = 0;
  state.banner = null;
  state.fx.goalTeam = -1;
  state.controlled = chooseControlled(state);
  state.events.push({
    type: 'kickoff',
    text: `Kick off. ${state.teams[teamIndex].name} start${teamIndex === HOME ? '' : 's'} the ${state.half === 1 ? 'first' : 'second'} half.`,
  });
}

/** Throw-ins, corners and goal kicks: the ball to a sensible taker, a short pause, play on. */
export function startRestart(state, type, teamIndex, x, y) {
  state.phase = PHASE.RESTART;
  state.phaseTimer = MATCH.restartPause;
  state.aim = null;
  state.human.charging = null;
  state.human.passCharge = 0;
  state.human.shotCharge = 0;

  const spotX = clamp(x, PITCH.x + 8, PITCH.x + PITCH.width - 8);
  const spotY = clamp(y, PITCH.y + 6, PITCH.y + PITCH.height - 6);
  const team = state.teams[teamIndex];

  let taker = null;
  if (type === 'goalKick') {
    taker = team.players[0];
  } else if (type === 'corner') {
    let bestD = Infinity;
    for (const player of team.players) {
      if (player.isGK) continue;
      const d = dist(player.x, player.y, spotX, spotY);
      if (d < bestD) {
        bestD = d;
        taker = player;
      }
    }
  } else {
    let bestD = Infinity;
    for (const player of team.players) {
      if (player.isGK) continue;
      const d = dist(player.x, player.y, spotX, spotY);
      if (d < bestD) {
        bestD = d;
        taker = player;
      }
    }
  }
  if (!taker) taker = team.players[9];

  placeBall(state.ball, spotX, spotY);
  taker.x = spotX;
  taker.y = spotY;
  taker.touchCooldown = 0.7;
  attachBall(state.ball, taker);
  state.ball.lastTouch = teamIndex;

  state.restart = { type, team: teamIndex, taker };
  state.controlled = chooseControlled(state);
  const label = type === 'goalKick' ? 'Goal kick' : type === 'corner' ? 'Corner' : 'Throw-in';
  state.events.push({ type: 'restart', text: `${label} to ${team.name}.` });
}

/** One fixed step of the match. command is the person's input, or null for an all-AI game. */
export function stepMatch(state, dt, command = null, options = {}) {
  state.animTime += dt;
  // With no command the whole team is on autopilot, the controlled shirt included (attract mode
  // and the staged scenes); with a command the person drives the controlled shirt.
  state.aiControlAll = command === null;
  updateEffects(state, dt);
  state.controlLock = Math.max(0, state.controlLock - dt);

  if (state.phase === PHASE.FULLTIME) {
    return;
  }

  if (state.phase === PHASE.HALFTIME) {
    state.phaseTimer -= dt;
    for (const team of state.teams) for (const player of team.players) stopPlayer(player);
    if (state.phaseTimer <= 0) {
      state.half = 2;
      startKickoff(state, AWAY);
    }
    return;
  }

  if (state.phase === PHASE.KICKOFF) {
    state.phaseTimer -= dt;
    state.ball.owner = state.restart.taker;
    if (state.ball.owner) attachBall(state.ball, state.ball.owner);
    if (state.phaseTimer <= 0) state.phase = PHASE.PLAY;
    updateClock(state, dt, options);
    return;
  }

  if (state.phase === PHASE.CELEBRATE) {
    state.phaseTimer -= dt;
    celebrateIntents(state, dt);
    for (const team of state.teams) for (const player of team.players) stepPlayer(player, dt);
    stepBall(state.ball, dt);
    holdBallInNet(state);
    updateClock(state, dt, options);
    if (state.phaseTimer <= 0) startKickoff(state, state.fx.concedingTeam === -1 ? HOME : state.fx.concedingTeam);
    return;
  }

  if (state.phase === PHASE.RESTART) {
    state.phaseTimer -= dt;
    if (state.ball.owner) attachBall(state.ball, state.ball.owner);
    if (state.phaseTimer <= 0) state.phase = PHASE.PLAY;
    updateClock(state, dt, options);
    return;
  }

  // ---- open play ----
  applyHumanCommand(state, command, dt);
  updateAI(state, dt);
  for (const team of state.teams) for (const player of team.players) stepPlayer(player, dt);
  stepBall(state.ball, dt);
  bouncePosts(state);

  if (!checkBounds(state)) {
    resolveBallControl(state);
    accumulatePossession(state, dt);
  }

  state.controlled = chooseControlled(state);
  updateClock(state, dt, options);
}

/** The match clock, and the two moments it stops for: half time and the final whistle. */
function updateClock(state, dt, options) {
  if (options.freezeClock) return;
  if (state.phase === PHASE.PLAY || state.phase === PHASE.RESTART || state.phase === PHASE.CELEBRATE) {
    state.time += dt * MATCH.clockScale;
  }
  if (state.time >= MATCH.fullTime) {
    endMatch(state);
    return;
  }
  if (state.half === 1 && state.time >= MATCH.halfLength && state.phase !== PHASE.HALFTIME) {
    startHalfTime(state);
  }
}

function startHalfTime(state) {
  state.phase = PHASE.HALFTIME;
  state.phaseTimer = MATCH.halftimePause;
  state.half = 1;
  const [home, away] = state.score;
  state.banner = {
    kind: 'toast',
    title: 'HALF TIME',
    detail: `${state.teams[HOME].short} ${home} – ${away} ${state.teams[AWAY].short}`,
  };
  state.fx.crowdTarget = 0.6;
  state.fx.wave = 1;
  state.events.push({
    type: 'halftime',
    text: `Half time. ${state.teams[HOME].name} ${home}, ${state.teams[AWAY].name} ${away}.`,
  });
}

function endMatch(state) {
  state.phase = PHASE.FULLTIME;
  state.time = MATCH.fullTime;
  state.human.charging = null;
  state.aim = null;
  state.banner = { kind: 'fulltime' };
  state.fx.crowdTarget = 0.85;
  state.fx.wave = 1;
  state.fx.shake = Math.max(state.fx.shake, 0.35);
  spawnConfetti(state, 90);
  const [home, away] = state.score;
  state.events.push({
    type: 'fulltime',
    text: `Full time. ${state.teams[HOME].name} ${home}, ${state.teams[AWAY].name} ${away}.`,
  });
}

/** Input: the person's footballer takes their intent, builds pass and shot power, fires on release. */
function applyHumanCommand(state, command, dt) {
  const player = state.controlled;
  const ball = state.ball;
  state.human.hasAim = Boolean(command && command.hasAim);
  if (command && command.hasAim) {
    state.human.aimX = command.aimX;
    state.human.aimY = command.aimY;
  }

  if (!command || !player) {
    state.human.charging = null;
    state.aim = null;
    return;
  }

  if (command.switchPressed) cycleControl(state);

  setIntent(player, command.mx, command.my, command.sprint);

  const owns = ball.owner === player;

  if (command.passUp && state.human.charging === 'pass') {
    fireHumanPass(state);
  } else if (command.passDown && state.human.charging === null && owns) {
    state.human.charging = 'pass';
    state.human.passCharge = 0.12;
  }

  if (command.shootUp && state.human.charging === 'shoot') {
    fireHumanShot(state);
  } else if (command.shootDown && state.human.charging === null && owns) {
    state.human.charging = 'shoot';
    state.human.shotCharge = 0.14;
  }

  if (!owns) {
    state.human.charging = null;
    state.aim = null;
    return;
  }

  if (state.human.charging === 'pass') {
    state.human.passCharge = clamp(state.human.passCharge + dt / 0.55, 0, 1);
    const target = bestHumanPassTarget(state, player);
    state.aim = {
      type: 'pass',
      x: target.x,
      y: target.y,
      power: state.human.passCharge,
      receiver: target.player,
    };
  } else if (state.human.charging === 'shoot') {
    state.human.shotCharge = clamp(state.human.shotCharge + dt / 0.7, 0, 1);
    const aim = shotAimPoint(state, player);
    state.aim = { type: 'shoot', x: aim.x, y: aim.y, power: state.human.shotCharge };
  } else {
    state.aim = null;
  }
}

function shotAimPoint(state, player) {
  if (state.human.hasAim) {
    return { x: clamp(state.human.aimX, PITCH.x - 20, PITCH.x + PITCH.width + 20), y: clamp(state.human.aimY, PITCH.y - 20, PITCH.y + PITCH.height + 20) };
  }
  const goal = attackingGoal(player.team);
  return { x: goal.x + attackDir(player.team) * 12, y: goal.y + clamp((player.y - goal.y) * 0.25, -26, 26) };
}

/** The pass the person is most likely to mean: near the aim line, forward, and not into a crowd. */
function bestHumanPassTarget(state, player) {
  const team = state.teams[player.team];
  const opponents = state.teams[1 - player.team];
  const dir = state.human.hasAim
    ? angleTo(player.x, player.y, state.human.aimX, state.human.aimY)
    : player.facing;
  let best = null;
  let bestScore = -Infinity;
  for (const mate of team.players) {
    if (mate === player || mate.isGK) continue;
    const d = dist(player.x, player.y, mate.x, mate.y);
    if (d < 34) continue;
    const angle = angleTo(player.x, player.y, mate.x, mate.y);
    const difference = Math.abs(wrapAngle(angle - dir));
    if (difference > 1.15) continue;
    let space = 90;
    for (const opponent of opponents.players) {
      if (opponent.isGK) continue;
      space = Math.min(space, dist(opponent.x, opponent.y, mate.x, mate.y));
    }
    const forward = (mate.x - player.x) * attackDir(player.team);
    const score = (1 - difference / 1.15) * 55 + forward * 0.22 - d * 0.12 + Math.min(space, 70) * 0.35;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  if (best) return { x: best.x, y: best.y, player: best };
  const distance = 150 + state.human.passCharge * 130;
  return {
    x: clamp(player.x + Math.cos(dir) * distance, PITCH.x + 8, PITCH.x + PITCH.width - 8),
    y: clamp(player.y + Math.sin(dir) * distance, PITCH.y + 8, PITCH.y + PITCH.height - 8),
    player: null,
  };
}

function fireHumanPass(state) {
  const player = state.controlled;
  const ball = state.ball;
  if (!player || ball.owner !== player) {
    state.human.charging = null;
    return;
  }
  const target = bestHumanPassTarget(state, player);
  const power = state.human.passCharge;
  const receiver = target.player;
  if (receiver) {
    passBall(ball, player, receiver, 0.4 + power * 0.55);
    state.manualTarget = receiver;
    state.controlLock = 1.2;
  } else {
    passBall(ball, player, { x: target.x, y: target.y, vx: 0, vy: 0 }, 0.4 + power * 0.55);
    state.manualTarget = null;
    state.controlLock = 0.5;
  }
  state.stats.passes[player.team] += 1;
  state.human.charging = null;
  state.human.passCharge = 0;
  state.aim = null;
}

function fireHumanShot(state) {
  const player = state.controlled;
  const ball = state.ball;
  if (!player || ball.owner !== player) {
    state.human.charging = null;
    return;
  }
  const aim = shotAimPoint(state, player);
  shootBall(ball, player, aim.x, aim.y, state.human.shotCharge);
  state.stats.shots[player.team] += 1;
  state.lastShotBy = player;
  state.human.charging = null;
  state.human.shotCharge = 0;
  state.aim = null;
  state.manualTarget = null;
  state.controlLock = 0.45;
}

/** Control: your man when you have the ball, otherwise the nearest of yours to where it is going. */
export function chooseControlled(state) {
  const ball = state.ball;
  if (ball.owner && ball.owner.team === HOME) return ball.owner;
  if (state.controlLock > 0 && state.manualTarget && state.manualTarget.team === HOME) {
    return state.manualTarget;
  }
  if (state.phase === PHASE.CELEBRATE || state.phase === PHASE.FULLTIME) {
    if (state.controlled && state.controlled.team === HOME) return state.controlled;
  }
  const aim = predictBall(ball, 0.22);
  const home = state.teams[HOME];
  let best = null;
  let bestD = Infinity;
  for (const player of home.players) {
    if (player.isGK) continue;
    const d = dist(player.x, player.y, aim.x, aim.y) - player.index * 0.01;
    if (d < bestD) {
      bestD = d;
      best = player;
    }
  }
  return best ?? home.players[9];
}

/** Q: take the next-closest outfield player, and keep hold of him for a couple of seconds. */
export function cycleControl(state) {
  const ball = state.ball;
  if (ball.owner && ball.owner.team === HOME) return;
  const home = state.teams[HOME];
  const aim = predictBall(ball, 0.25);
  const ordered = home.players
    .filter((player) => !player.isGK)
    .sort((a, b) => dist(a.x, a.y, aim.x, aim.y) - dist(b.x, b.y, aim.x, aim.y));
  const current = ordered.indexOf(state.controlled);
  const next = ordered[(current + 1) % ordered.length] ?? ordered[0];
  state.manualTarget = next;
  state.controlLock = 2.4;
  state.controlled = next;
}

/** Posts and crossbar: a round post deflects a ball that hits it. */
function bouncePosts(state) {
  const ball = state.ball;
  if (ball.z > GOAL.crossbar) return;
  const cy = PITCH.centreY;
  const left = PITCH.x;
  const right = PITCH.x + PITCH.width;
  bounceOffPost(ball, left, cy - GOAL.halfMouth, GOAL.postRadius);
  bounceOffPost(ball, left, cy + GOAL.halfMouth, GOAL.postRadius);
  bounceOffPost(ball, right, cy - GOAL.halfMouth, GOAL.postRadius);
  bounceOffPost(ball, right, cy + GOAL.halfMouth, GOAL.postRadius);
}

/** Goals, throw-ins, corners and goal kicks. Returns true when the phase changed. */
function checkBounds(state) {
  const ball = state.ball;
  const cy = PITCH.centreY;
  const leftLine = PITCH.x;
  const rightLine = PITCH.x + PITCH.width;
  const topLine = PITCH.y;
  const bottomLine = PITCH.y + PITCH.height;
  const inMouth = ball.y > cy - GOAL.halfMouth && ball.y < cy + GOAL.halfMouth;

  if (ball.x < leftLine - 1) {
    if (inMouth && ball.z < GOAL.crossbar) {
      scoreGoal(state, AWAY);
      return true;
    }
    if (ball.lastTouch === AWAY) startRestart(state, 'goalKick', HOME, leftLine + PITCH.sixDepth * 0.55, cy + (state.rng.next() - 0.5) * 46);
    else startRestart(state, 'corner', AWAY, leftLine + 8, ball.y < cy ? topLine + 8 : bottomLine - 8);
    return true;
  }

  if (ball.x > rightLine + 1) {
    if (inMouth && ball.z < GOAL.crossbar) {
      scoreGoal(state, HOME);
      return true;
    }
    if (ball.lastTouch === HOME) startRestart(state, 'goalKick', AWAY, rightLine - PITCH.sixDepth * 0.55, cy + (state.rng.next() - 0.5) * 46);
    else startRestart(state, 'corner', HOME, rightLine - 8, ball.y < cy ? topLine + 8 : bottomLine - 8);
    return true;
  }

  if (ball.y < topLine - 1) {
    startRestart(state, 'throwIn', 1 - Math.max(ball.lastTouch, 0), ball.x, topLine + 4);
    return true;
  }
  if (ball.y > bottomLine + 1) {
    startRestart(state, 'throwIn', 1 - Math.max(ball.lastTouch, 0), ball.x, bottomLine - 4);
    return true;
  }
  return false;
}

/** A goal: score it, shake the stand, throw the confetti, let the celebration run, then restart. */
export function scoreGoal(state, teamIndex) {
  state.score[teamIndex] += 1;
  state.stats.onTarget[teamIndex] += 1;
  state.phase = PHASE.CELEBRATE;
  state.phaseTimer = MATCH.celebration;
  state.fx.goalTeam = teamIndex;
  state.fx.concedingTeam = 1 - teamIndex;
  state.fx.shake = 1;
  state.fx.flash = 0.85;
  state.fx.crowd = 1;
  state.fx.crowdTarget = 1;
  state.fx.wave = 1;
  state.aim = null;
  state.human.charging = null;
  spawnConfetti(state, 170);

  const scorer = state.ball.lastKicker;
  const scorerName = scorer ? scorer.name : 'a scramble';
  state.banner = {
    kind: 'goal',
    title: 'GOAL!',
    scorer: scorer ? `${scorer.number} ${scorer.name}` : '',
    detail: `${state.teams[teamIndex].name}  ${state.score[teamIndex]} – ${state.score[1 - teamIndex]}  ${state.teams[1 - teamIndex].name}`,
    team: teamIndex,
    time: state.time,
  };
  state.events.push({
    type: 'goal',
    text: `GOAL! ${scorerName} scores for ${state.teams[teamIndex].name}. ${state.score[0]} – ${state.score[1]}.`,
  });
}

/** While the celebration runs the ball is in the net: keep it there. */
function holdBallInNet(state) {
  const ball = state.ball;
  const cy = PITCH.centreY;
  const inMouth = ball.y > cy - GOAL.halfMouth && ball.y < cy + GOAL.halfMouth;
  if (!inMouth) return;
  const lineX = state.fx.goalTeam === HOME ? PITCH.x + PITCH.width : PITCH.x;
  const dir = state.fx.goalTeam === HOME ? 1 : -1;
  ball.vx *= 0.82;
  ball.vy *= 0.82;
  ball.z = 0;
  ball.vz = 0;
  const back = lineX + dir * (GOAL.depth - BALL.radius - 2);
  ball.x = dir === 1 ? Math.min(ball.x, back) : Math.max(ball.x, back);
  ball.y = clamp(ball.y, cy - GOAL.halfMouth + BALL.radius, cy + GOAL.halfMouth - BALL.radius);
}

/** Who touches the ball next: a clean pick-up, a keeper save, or a deflection off a leg. */
function resolveBallControl(state) {
  const ball = state.ball;

  if (ball.owner) {
    const owner = ball.owner;
    if (owner.isGK || owner.touchCooldown > 0) return;
    for (const team of state.teams) {
      if (team.index === owner.team) continue;
      for (const opponent of team.players) {
        if (opponent.isGK || opponent.touchCooldown > 0) continue;
        if (dist(opponent.x, opponent.y, owner.x, owner.y) > 15) continue;
        if (state.rng.chance(0.014 + (opponent.sprinting ? 0.01 : 0))) {
          const stolen = attachBall(ball, opponent);
          owner.touchCooldown = 0.45;
          opponent.touchCooldown = 0.12;
          state.events.push({ type: 'tackle', text: `${opponent.name} wins the ball.` });
          void stolen;
          return;
        }
      }
    }
    return;
  }

  if (ball.z > BALL.controlHeight) return;
  let best = null;
  let bestD = Infinity;
  for (const team of state.teams) {
    for (const player of team.players) {
      if (player.touchCooldown > 0) continue;
      const reach = player.isGK ? (player.diveTime > 0 ? PLAYER.gkDiveReach : PLAYER.gkReach) : PLAYER.controlRadius;
      const d = dist(player.x, player.y, ball.x, ball.y) - BALL.radius;
      if (d < reach && d < bestD) {
        bestD = d;
        best = player;
      }
    }
  }
  if (!best) return;

  const speed = ballSpeed(ball);
  if (speed > 330 && !best.isGK) {
    const n = normalize(ball.x - best.x, ball.y - best.y);
    if (n.length > 0) {
      const dot = ball.vx * n.x + ball.vy * n.y;
      if (dot < 0) {
        ball.vx = (ball.vx - 1.35 * dot * n.x) * 0.5;
        ball.vy = (ball.vy - 1.35 * dot * n.y) * 0.5;
        ball.z = Math.max(ball.z, 4);
        ball.shot = false;
        ball.lastTouch = best.team;
        best.touchCooldown = 0.24;
      }
    }
    return;
  }

  if (best.isGK && ball.shot) {
    state.stats.saves[best.team] += 1;
    state.events.push({ type: 'save', text: `Save by ${best.name}.` });
  }
  attachBall(ball, best);
  best.touchCooldown = 0.12;
}

function accumulatePossession(state, dt) {
  const team = state.ball.owner ? state.ball.owner.team : state.ball.lastTouch;
  if (team === 0 || team === 1) state.stats.possession[team] += dt;
}

/** The celebration: the scorers converge on the corner, the conceding side trudges back. */
function celebrateIntents(state, dt) {
  const scorerTeam = state.fx.goalTeam;
  const scorer = state.ball.lastKicker;
  for (const team of state.teams) {
    for (const player of team.players) {
      if (player.isGK) {
        stopPlayer(player);
        player.celebrate = 0;
        continue;
      }
      if (team.index === scorerTeam) {
        player.celebrate = Math.min(1, player.celebrate + dt * 3);
        const angle = player.index * 0.9;
        const targetX = scorer ? scorer.x + Math.cos(angle) * (34 + player.index * 3) : PITCH.centreX;
        const targetY = scorer ? scorer.y + Math.sin(angle) * (30 + player.index * 2) : PITCH.centreY;
        setIntent(player, targetX - player.x, targetY - player.y, false);
      } else {
        player.celebrate = 0;
        const goal = attackingGoal(team.index);
        setIntent(player, (goal.x - player.x) * 0.05, (goal.y - player.y) * 0.02, false);
      }
    }
  }
}

/** Confetti and the reaction of the stands, stepped every tick so a staged frame is reproducible. */
function updateEffects(state, dt) {
  const fx = state.fx;
  fx.shake = Math.max(0, fx.shake - dt * 1.15);
  fx.flash = Math.max(0, fx.flash - dt * 1.8);
  fx.crowd = fx.crowd + (fx.crowdTarget - fx.crowd) * Math.min(1, dt * 2.2);
  if (state.phase !== PHASE.CELEBRATE && state.phase !== PHASE.HALFTIME) {
    fx.crowdTarget = 0.4;
    fx.wave = Math.max(0, fx.wave - dt * 0.4);
  }
  const alive = [];
  for (const piece of fx.confetti) {
    piece.life -= dt;
    if (piece.life <= 0 || piece.y > 740) continue;
    piece.vy = Math.min(310, piece.vy + 210 * dt);
    piece.vx += Math.sin(piece.life * 7 + piece.x * 0.06) * 16 * dt;
    piece.x += piece.vx * dt;
    piece.y += piece.vy * dt;
    piece.rot += piece.vr * dt;
    alive.push(piece);
  }
  fx.confetti = alive;
}

function spawnConfetti(state, count) {
  const rng = state.rng;
  const palette = ['#ffd15c', '#57e2d1', '#ff6b6b', '#f5f8fb', '#7ea6ff', '#b9ff6b'];
  for (let i = 0; i < count; i += 1) {
    state.fx.confetti.push({
      x: 240 + rng.next() * 800,
      y: 120 + rng.next() * 160,
      vx: (rng.next() - 0.5) * 190,
      vy: 20 + rng.next() * 90,
      rot: rng.next() * Math.PI * 2,
      vr: (rng.next() - 0.5) * 11,
      w: 4 + rng.next() * 5,
      h: 7 + rng.next() * 7,
      life: 2.2 + rng.next() * 2.6,
      color: palette[Math.floor(rng.next() * palette.length)],
    });
  }
}
