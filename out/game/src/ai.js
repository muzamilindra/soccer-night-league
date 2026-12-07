// Team brains. Every player who is not the person's current footballer is steered here: the side
// with the ball keeps its 4-3-3 shape, sends runners in behind and passes out of trouble; the side
// without it presses with the nearest man, covers behind him and picks up markers; both keepers
// narrow the angle, come for loose balls and dive when a shot is heading in.

import { PITCH, GOAL, FORMATION, PLAYER } from './config.js';
import { clamp, dist, normalize, attackDir } from './math.js';
import { passBall, shootBall, predictBall, ballSpeed } from './ball.js';
import { setIntent, startDive } from './player.js';

/** Where a formation slot lands on the pitch for a team, mirrored for the side that attacks left. */
export function formationPoint(team, nx, ny) {
  const fx = team === 0 ? nx : 1 - nx;
  const fy = team === 0 ? ny : 1 - ny;
  return {
    x: PITCH.x + clamp(fx, 0.01, 0.99) * PITCH.width,
    y: PITCH.y + clamp(fy, 0.02, 0.98) * PITCH.height,
  };
}

/** How far a team has moved the ball toward the goal it attacks: 0 own line, 1 opponent line. */
export function ballAdvance(state, team) {
  const raw = (state.ball.x - PITCH.x) / PITCH.width;
  return clamp(team === 0 ? raw : 1 - raw, 0, 1);
}

export function attackingGoal(team) {
  return {
    x: team === 0 ? PITCH.x + PITCH.width : PITCH.x,
    y: PITCH.centreY,
  };
}

export function ownGoal(team) {
  return {
    x: team === 0 ? PITCH.x : PITCH.x + PITCH.width,
    y: PITCH.centreY,
  };
}

function nearestOpponent(opponents, x, y, excludeGK = true) {
  let best = null;
  let bestD = Infinity;
  for (const player of opponents.players) {
    if (excludeGK && player.isGK) continue;
    const d = dist(player.x, player.y, x, y);
    if (d < bestD) {
      bestD = d;
      best = player;
    }
  }
  return { player: best, distance: bestD };
}

function nearestOutfield(team, x, y, exclude = null) {
  let best = null;
  let bestD = Infinity;
  for (const player of team.players) {
    if (player.isGK || player === exclude) continue;
    const d = dist(player.x, player.y, x, y);
    if (d < bestD) {
      bestD = d;
      best = player;
    }
  }
  return best;
}

/** Greedy marking: defenders take the nearest unclaimed opponent, goal-side of him. */
function assignMarks(team, opponents, presser) {
  const defenders = team.players.filter((p) => !p.isGK && p !== presser);
  const targets = opponents.players.filter((p) => !p.isGK);
  const claimed = new Set();
  const goal = ownGoal(team);
  for (const defender of defenders) {
    let best = -1;
    let bestCost = Infinity;
    for (const target of targets) {
      if (claimed.has(target.index)) continue;
      const cost =
        dist(defender.x, defender.y, target.x, target.y) +
        dist(target.x, target.y, goal.x, goal.y) * 0.25;
      if (cost < bestCost) {
        bestCost = cost;
        best = target.index;
      }
    }
    if (best !== -1 && bestCost < 420) {
      defender.markIndex = best;
      claimed.add(best);
    } else {
      defender.markIndex = -1;
    }
  }
}

/** The whole team, one tick: shape, pressing, marking, dribbling, passing and shooting. */
export function updateAI(state, dt) {
  const ball = state.ball;
  const owner = ball.owner;

  for (const team of state.teams) {
    const opponents = state.teams[1 - team.index];
    const attacking = owner !== null && owner.team === team.index;
    const presser = attacking ? null : nearestOutfield(team, ball.x, ball.y);
    assignMarks(team, opponents, presser);

    for (const player of team.players) {
      if (player === state.controlled && !state.aiControlAll) {
        player.thinkTimer = Math.max(player.thinkTimer, 0.04);
        continue;
      }
      if (player.isGK) {
        keeperIntent(state, player, dt);
        continue;
      }
      if (owner === player) {
        onBallIntent(state, player, dt);
        continue;
      }
      if (attacking) {
        supportIntent(state, player, dt);
      } else {
        defendIntent(state, player, dt, presser);
      }
    }
  }

  separatePlayers(state);
}

/** Off the ball, in possession: hold width, push up with the ball and make runs in behind. */
function supportIntent(state, player, dt) {
  const team = player.team;
  const advance = ballAdvance(state, team);
  const slot = FORMATION[player.index];
  const ball = state.ball;
  const cy = PITCH.centreY;
  const lift = Math.sin(player.runPhase + state.animTime * 1.1) * 0.035;

  let nx = slot.nx;
  let ny = slot.ny + lift;

  if (player.role === 'ST') {
    nx = 0.5 + advance * 0.26;
    ny = 0.5 + clamp((ball.y - cy) / PITCH.height, -0.22, 0.22) * 0.5 + lift * 0.6;
  } else if (player.role === 'LW' || player.role === 'RW') {
    nx = 0.46 + advance * 0.3;
    ny = slot.ny + (slot.ny < 0.5 ? -0.015 : 0.015);
  } else if (player.role === 'CM' || player.role === 'DM') {
    nx = 0.3 + advance * 0.26;
    ny = slot.ny + clamp((ball.y - cy) / PITCH.height, -0.3, 0.3) * 0.18;
  } else {
    nx = 0.15 + advance * 0.24;
    ny = slot.ny * 0.92 + 0.04 + clamp((ball.y - cy) / PITCH.height, -0.3, 0.3) * 0.1;
  }

  // a forward checks back to the ball if it is behind him, and spins in behind when it is ahead
  const target = formationPoint(team, nx, ny);
  const sprint = player.role !== 'CB' && advance > 0.55 && player.stamina > 0.3;
  setIntent(player, target.x - player.x, target.y - player.y, sprint && dist(player.x, player.y, target.x, target.y) > 30);
}

/** Off the ball, out of possession: press, cover, or mark a man goal-side. */
function defendIntent(state, player, dt, presser) {
  const team = player.team;
  const ball = state.ball;
  const advance = ballAdvance(state, team);
  const slot = FORMATION[player.index];
  const cy = PITCH.centreY;

  if (player === presser) {
    const aim = predictBall(ball, 0.18);
    const dx = aim.x - player.x;
    const dy = aim.y - player.y;
    const chase = ownerOfBall(state) !== null;
    setIntent(player, dx, dy, chase && player.stamina > 0.18 && dist(player.x, player.y, aim.x, aim.y) > 24);
    return;
  }

  // the second man covers the space between ball and goal
  const goal = ownGoal(team);
  if (player.role === 'DM' && dist(player.x, player.y, ball.x, ball.y) < 170) {
    const coverX = (ball.x + goal.x) / 2;
    const coverY = (ball.y + goal.y) / 2;
    setIntent(player, coverX - player.x, coverY - player.y, false);
    return;
  }

  if (player.markIndex >= 0 && (player.role === 'CB' || player.role === 'LB' || player.role === 'RB')) {
    const mark = state.teams[1 - team].players[player.markIndex];
    if (mark) {
      const offset = normalize(goal.x - mark.x, goal.y - mark.y);
      const targetX = mark.x + offset.x * 18 - (mark.vx ?? 0) * 0.05;
      const targetY = mark.y + offset.y * 18 - (mark.vy ?? 0) * 0.05;
      setIntent(player, targetX - player.x, targetY - player.y, dist(player.x, player.y, targetX, targetY) > 50);
      return;
    }
  }

  // zonal shape: a compact block that slides toward the ball and drops with it
  let nx;
  let ny;
  if (player.role === 'CB' || player.role === 'LB' || player.role === 'RB') {
    nx = 0.09 + advance * 0.3;
    ny = slot.ny * 0.9 + 0.05 + clamp((ball.y - cy) / PITCH.height, -0.4, 0.4) * 0.13;
  } else if (player.role === 'DM' || player.role === 'CM') {
    nx = 0.2 + advance * 0.34;
    ny = slot.ny + clamp((ball.y - cy) / PITCH.height, -0.4, 0.4) * 0.14;
  } else {
    nx = 0.38 + advance * 0.3;
    ny = slot.ny * 0.95 + 0.02;
  }

  const target = formationPoint(team, nx, ny);
  setIntent(player, target.x - player.x, target.y - player.y, dist(player.x, player.y, target.x, target.y) > 90);
}

function ownerOfBall(state) {
  return state.ball.owner;
}

/** On the ball: carry it toward goal, shrug off pressure, then pass or shoot. */
function onBallIntent(state, player, dt) {
  const ball = state.ball;
  const team = player.team;
  const goal = attackingGoal(team);
  const opponents = state.teams[1 - team];
  const threat = nearestOpponent(opponents, player.x, player.y);
  const toGoal = dist(player.x, player.y, goal.x, goal.y);
  const pressure = threat.distance;
  const rng = state.rng;

  if (player.thinkTimer <= 0) {
    player.thinkTimer = 0.14 + rng.next() * 0.12;

    const inRange = toGoal < 265 && Math.abs(player.y - PITCH.centreY) < 170;
    const shootChance = inRange ? 0.5 : 0.015;
    if (player.shootCooldown <= 0 && rng.chance(shootChance)) {
      const spread = (rng.next() - 0.5) * 96;
      const power = clamp(0.5 + toGoal / 520 + rng.next() * 0.2, 0.45, 1);
      shootBall(ball, player, goal.x + attackDir(team) * 10, goal.y + spread, power);
      state.stats.shots[team] += 1;
      state.lastShotBy = player;
      player.shootCooldown = 3.2 + rng.next() * 1.8;
      return;
    }

    if (player.passCooldown <= 0 && (pressure < 62 || rng.chance(0.06))) {
      const target = bestPassTarget(state, player);
      if (target) {
        passBall(ball, player, target, 0.45 + rng.next() * 0.5);
        state.stats.passes[team] += 1;
        player.lastPassTo = target.index;
        player.passCooldown = 0.9 + rng.next() * 0.7;
        return;
      }
    }
  }

  // carry: head for goal, but bend away from the nearest defender and the touchline
  const toGoalVector = normalize(goal.x - player.x, goal.y - player.y);
  let steerX = toGoalVector.x;
  let steerY = toGoalVector.y;
  if (threat.player && pressure < 90) {
    const away = normalize(player.x - threat.player.x, player.y - threat.player.y);
    steerX += away.x * 0.9;
    steerY += away.y * 0.9;
  }
  const edge = PITCH.y + 34;
  if (player.y < edge) steerY += (edge - player.y) / 40;
  if (player.y > PITCH.y + PITCH.height - 34) steerY -= (player.y - (PITCH.y + PITCH.height - 34)) / 40;
  const sprint = pressure < 80 && player.stamina > 0.28;
  setIntent(player, steerX, steerY, sprint);
}

/** The pass the AI likes: forward, open, and not straight into a crowd. */
function bestPassTarget(state, player) {
  const team = player.team;
  const mates = state.teams[team].players;
  const opponents = state.teams[1 - team];
  const rng = state.rng;
  const forwardSign = attackDir(team);
  let best = null;
  let bestScore = -Infinity;

  for (const mate of mates) {
    if (mate === player || mate.isGK) continue;
    const d = dist(player.x, player.y, mate.x, mate.y);
    if (d < 46 || d > 430) continue;
    const progress = (mate.x - player.x) * forwardSign;
    const space = nearestOpponent(opponents, mate.x, mate.y).distance;
    const laneBlocked = laneIsBlocked(state, player, mate, opponents);
    const score = progress * 0.62 + Math.min(space, 90) * 1.1 - d * 0.2 + (laneBlocked ? -120 : 0) + rng.next() * 24;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

/** Is an opponent standing on the passing line? */
function laneIsBlocked(state, from, to, opponents) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  if (length < 1) return false;
  const nx = dx / length;
  const ny = dy / length;
  for (const opponent of opponents.players) {
    if (opponent.isGK) continue;
    const relX = opponent.x - from.x;
    const relY = opponent.y - from.y;
    const along = relX * nx + relY * ny;
    if (along < 10 || along > length - 8) continue;
    const across = Math.abs(relX * -ny + relY * nx);
    if (across < 16) return true;
  }
  return false;
}

/** Keepers: hold the line between ball and goal, narrow the angle, dive at shots, sweep loose balls. */
function keeperIntent(state, gk, dt) {
  const team = gk.team;
  const ball = state.ball;
  const goalX = team === 0 ? PITCH.x : PITCH.x + PITCH.width;
  const inward = team === 0 ? 1 : -1;
  const cy = PITCH.centreY;

  // holding the ball: a beat to settle, then a throw or a long kick upfield
  if (ball.owner === gk) {
    if (!gk.wasOwner) {
      gk.wasOwner = true;
      gk.thinkTimer = 0.65;
    }
    if (gk.thinkTimer > 0) {
      setIntent(gk, inward * 0.4, 0, false);
      return;
    }
    const target = bestPassTarget(state, gk) ?? state.teams[team].players[6];
    passBall(ball, gk, target, 0.85);
    state.stats.passes[team] += 1;
    gk.thinkTimer = 1.5;
    return;
  }
  gk.wasOwner = false;

  const ballDistance = dist(gk.x, gk.y, ball.x, ball.y);
  const speed = ballSpeed(ball);
  const comingAtGoal = inward === 1 ? ball.vx < -60 : ball.vx > 60;

  let targetX = goalX + inward * clamp(16 + ballDistance * 0.02, 16, 30);
  let targetY = clamp(cy + (ball.y - cy) * 0.38, cy - GOAL.halfMouth - 14, cy + GOAL.halfMouth + 14);
  let urgent = false;

  if (!ball.owner && comingAtGoal && speed > 260) {
    const timeToLine = (goalX - ball.x) / ball.vx;
    if (timeToLine > 0 && timeToLine < 1.4) {
      const crossingY = ball.y + ball.vy * timeToLine;
      if (Math.abs(crossingY - cy) < GOAL.halfMouth + 40) {
        targetY = crossingY;
        targetX = goalX + inward * 10;
        urgent = true;
        if (ballDistance < 150 && gk.diveTime <= 0 && Math.abs(crossingY - gk.y) > 8) {
          startDive(gk, crossingY - gk.y, 1);
        }
      }
    }
  }

  // come off the line for a ball rolling loose in the six-yard box
  if (!ball.owner && !ball.shot && ballDistance < 110 && Math.abs(ball.y - cy) < 80 && Math.abs(ball.x - goalX) < 90) {
    targetX = ball.x;
    targetY = ball.y;
    urgent = true;
  }

  const dx = targetX - gk.x;
  const dy = targetY - gk.y;
  setIntent(gk, dx, dy, urgent);
}

/** Nudge overlapping players apart so the shirt numbers stay legible. */
function separatePlayers(state) {
  const players = [...state.teams[0].players, ...state.teams[1].players];
  const min = PLAYER.radius * 1.55;
  for (let i = 0; i < players.length; i += 1) {
    for (let j = i + 1; j < players.length; j += 1) {
      const a = players[i];
      const b = players[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d > min || d < 0.0001) continue;
      const push = (min - d) * 0.5;
      const nx = dx / d;
      const ny = dy / d;
      a.x -= nx * push;
      a.y -= ny * push;
      b.x += nx * push;
      b.y += ny * push;
    }
  }
}
