// A footballer: where they stand, how fast they can run, which way they face and how much fuel is
// left. The simulation only ever nudges an intent (a direction and a sprint flag) into a player;
// stepPlayer turns that into velocity, position, facing and stamina, so the AI, the scripted
// scenes and the person at the keyboard all drive the same body.

import { PLAYER, PITCH } from './config.js';
import { angleLerp, approach, clamp, normalize } from './math.js';

/**
 * Builds one player from a squad entry. x and y are filled in by placePlayer, which the formation
 * and every restart call; baseX/baseY remember the formation slot the AI drifts back toward.
 */
export function createPlayer(teamIndex, spec, index) {
  return {
    team: teamIndex,
    index,
    number: spec.number,
    name: spec.name,
    role: spec.role,
    isGK: spec.role === 'GK',
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    facing: teamIndex === 0 ? 0 : Math.PI,
    stamina: 1,
    sprinting: false,
    speed: 0,
    intent: { x: 0, y: 0, sprint: false },
    touchCooldown: 0,
    kickAnim: 0,
    diveTime: 0,
    diveDir: 0,
    celebrate: 0,
    baseX: 0,
    baseY: 0,
    runPhase: (index * 0.73 + teamIndex * 1.9) % (Math.PI * 2),
    thinkTimer: 0,
    decision: null,
    markIndex: -1,
    lastPassTo: -1,
    wasOwner: false,
    shootCooldown: 0,
    passCooldown: 0,
  };
}

export function placePlayer(player, x, y, facing) {
  player.x = x;
  player.y = y;
  player.vx = 0;
  player.vy = 0;
  player.facing = facing;
  player.diveTime = 0;
  player.celebrate = 0;
}

/** Ask a player to move in a direction this tick, optionally at a sprint. */
export function setIntent(player, dx, dy, sprint) {
  const n = normalize(dx, dy);
  player.intent.x = n.x;
  player.intent.y = n.y;
  player.intent.sprint = Boolean(sprint);
}

export function stopPlayer(player) {
  player.intent.x = 0;
  player.intent.y = 0;
  player.intent.sprint = false;
}

/** A tired player is slower: full stamina runs at 100%, empty at PLAYER.tiredFloor. */
export function staminaFactor(player) {
  return PLAYER.tiredFloor + (1 - PLAYER.tiredFloor) * clamp(player.stamina, 0, 1);
}

export function playerSpeed(player) {
  return Math.hypot(player.vx, player.vy);
}

/** A diving keeper leaves his feet: a short lateral lunge that overrides normal movement. */
export function startDive(player, direction, strength = 1) {
  if (player.diveTime > 0) return;
  player.diveTime = 0.7;
  player.diveDir = direction < 0 ? -1 : 1;
  player.vy = player.diveDir * 235 * strength;
  player.vx *= 0.3;
  player.stamina = Math.max(0.08, player.stamina - 0.02);
}

export function stepPlayer(player, dt) {
  player.touchCooldown = Math.max(0, player.touchCooldown - dt);
  player.kickAnim = Math.max(0, player.kickAnim - dt);
  player.thinkTimer -= dt;
  player.shootCooldown = Math.max(0, player.shootCooldown - dt);
  player.passCooldown = Math.max(0, player.passCooldown - dt);

  if (player.diveTime > 0) {
    player.diveTime = Math.max(0, player.diveTime - dt);
    player.x += player.vx * dt;
    player.y += player.vy * dt;
    player.vx *= 0.9;
    player.stamina = Math.max(0.05, player.stamina - 0.02 * dt);
    clampToPitch(player);
    return;
  }

  const intent = player.intent;
  const moving = intent.x !== 0 || intent.y !== 0;
  const canSprint = intent.sprint && player.stamina > 0.05;
  player.sprinting = canSprint && moving;

  const top = (canSprint ? PLAYER.sprint : PLAYER.walk) * staminaFactor(player);
  const targetX = intent.x * top;
  const targetY = intent.y * top;
  player.vx = approach(player.vx, targetX, PLAYER.accel, dt);
  player.vy = approach(player.vy, targetY, PLAYER.accel, dt);

  player.x += player.vx * dt;
  player.y += player.vy * dt;
  player.speed = Math.hypot(player.vx, player.vy);

  if (player.speed > 18) {
    player.facing = angleLerp(player.facing, Math.atan2(player.vy, player.vx), PLAYER.turn * dt);
  } else if (moving) {
    player.facing = angleLerp(player.facing, Math.atan2(intent.y, intent.x), PLAYER.turn * dt);
  }

  if (player.sprinting && player.speed > PLAYER.walk * 0.7) {
    player.stamina = clamp(player.stamina - PLAYER.staminaDrain * dt, 0.02, 1);
  } else {
    player.stamina = clamp(player.stamina + PLAYER.staminaRecover * dt, 0.02, 1);
  }

  clampToPitch(player);
}

/** Players may stand on the paint but not wander off into the stands. */
function clampToPitch(player) {
  const margin = 3;
  player.x = clamp(player.x, PITCH.x + margin, PITCH.x + PITCH.width - margin);
  player.y = clamp(player.y, PITCH.y + margin, PITCH.y + PITCH.height - margin);
}
