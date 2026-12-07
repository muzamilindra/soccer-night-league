// The ball: rolling drag, height and gravity for lofted shots, bounces, the trail the renderer
// draws, and the dribble that keeps it just ahead of whoever owns it. Kicking is centralised here
// so a pass from the AI, a shot from the keyboard and a clearance from a keeper are one action.

import { BALL, PITCH, PLAYER } from './config.js';
import { clamp, dist, lerp, normalize } from './math.js';

export function createBall() {
  return {
    x: PITCH.centreX,
    y: PITCH.centreY,
    vx: 0,
    vy: 0,
    z: 0,
    vz: 0,
    owner: null,
    lastTouch: -1,
    lastKicker: null,
    shot: false,
    trail: [],
    spin: 0,
    trailClock: 0,
    kickSerial: 0,
    kickPower: 0,
  };
}

export function placeBall(ball, x, y) {
  ball.x = x;
  ball.y = y;
  ball.vx = 0;
  ball.vy = 0;
  ball.z = 0;
  ball.vz = 0;
  ball.owner = null;
  ball.shot = false;
  ball.trail.length = 0;
}

/** Give the ball to a player: dribbling is handled by stepBall until they kick it away. */
export function attachBall(ball, player) {
  ball.owner = player;
  ball.lastTouch = player.team;
  ball.z = 0;
  ball.vz = 0;
  ball.shot = false;
}

export function ballSpeed(ball) {
  return Math.hypot(ball.vx, ball.vy);
}

/**
 * Strike the ball from `player` toward a direction: `speed` in px/s and `lift` as upward z speed.
 * Speed at or above BALL.shotSpeed marks it a shot, which the keeper and the stats read.
 */
export function kickBall(ball, player, dirX, dirY, speed, lift = 0) {
  const n = normalize(dirX, dirY);
  const capped = clamp(speed, 60, BALL.maxSpeed);
  ball.owner = null;
  ball.lastTouch = player.team;
  ball.lastKicker = player;
  ball.vx = n.x * capped;
  ball.vy = n.y * capped;
  ball.vz = lift;
  ball.shot = capped >= BALL.shotSpeed;
  ball.kickSerial += 1;
  ball.kickPower = capped;
  player.touchCooldown = PLAYER.kickCooldown;
  player.kickAnim = 0.18;
  if (ball.z > 0.5) ball.vz = Math.max(ball.vz, lift);
}

/** A pass leads its receiver a little and scales speed with the distance, so it arrives. */
export function passBall(ball, from, to, power = 0.6) {
  const lead = 0.2;
  const targetX = to.x + to.vx * lead;
  const targetY = to.y + to.vy * lead;
  const distance = dist(from.x, from.y, targetX, targetY);
  const speed = clamp(150 + distance * 1.05, 210, 640) * (0.82 + clamp(power, 0, 1) * 0.35);
  const lift = distance > 240 ? 48 : 14;
  kickBall(ball, from, targetX - from.x, targetY - from.y, speed, lift);
  return { x: targetX, y: targetY, speed };
}

/** A shot toward an aim point; power 0..1 drives both speed and how high it rises. */
export function shootBall(ball, from, aimX, aimY, power = 0.7) {
  const p = clamp(power, 0, 1);
  const speed = 430 + 400 * p;
  const lift = 34 + 190 * p;
  kickBall(ball, from, aimX - from.x, aimY - from.y, speed, lift);
  return { speed, lift };
}

/** Where a rolling ball will be in `t` seconds, drag included: the AI's interception aid. */
export function predictBall(ball, t) {
  const k = Math.exp(-BALL.drag * t);
  const travel = (1 - k) / BALL.drag;
  return {
    x: ball.x + ball.vx * travel,
    y: ball.y + ball.vy * travel,
    z: Math.max(0, ball.z + ball.vz * t - BALL.gravity * t * t * 0.5),
  };
}

/** Ball against a post: push it out of the post and reflect the velocity about the contact. */
export function bounceOffPost(ball, postX, postY, radius) {
  const dx = ball.x - postX;
  const dy = ball.y - postY;
  const d = Math.hypot(dx, dy);
  const reach = radius + BALL.radius;
  if (d > reach || d < 0.001) return false;
  const nx = dx / d;
  const ny = dy / d;
  ball.x = postX + nx * reach;
  ball.y = postY + ny * reach;
  const dot = ball.vx * nx + ball.vy * ny;
  if (dot < 0) {
    ball.vx = (ball.vx - 2 * dot * nx) * 0.68;
    ball.vy = (ball.vy - 2 * dot * ny) * 0.68;
    ball.shot = false;
    ball.spin += 1;
  }
  return true;
}

export function stepBall(ball, dt) {
  if (ball.owner) {
    const owner = ball.owner;
    const ahead = PLAYER.radius + BALL.radius + 1.5;
    const targetX = owner.x + Math.cos(owner.facing) * ahead;
    const targetY = owner.y + Math.sin(owner.facing) * ahead;
    const follow = 1 - Math.exp(-26 * dt);
    ball.x = lerp(ball.x, targetX, follow);
    ball.y = lerp(ball.y, targetY, follow);
    ball.vx = owner.vx;
    ball.vy = owner.vy;
    ball.z = 0;
    ball.vz = 0;
    recordTrail(ball, dt);
    return;
  }

  const speed = ballSpeed(ball);
  if (speed > 0.5) {
    const damp = Math.exp(-BALL.drag * dt);
    ball.vx *= damp;
    ball.vy *= damp;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.spin += (speed * dt) / 60;
  }

  if (ball.z > 0 || ball.vz > 0) {
    ball.vz -= BALL.gravity * dt;
    ball.z += ball.vz * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      ball.vz = ball.vz < -55 ? -ball.vz * BALL.bounce : 0;
      if (ball.vz > 4) ball.spin += 0.4;
    }
  }

  recordTrail(ball, dt);
}

function recordTrail(ball, dt) {
  ball.trailClock += dt;
  if (ball.trailClock < 1 / 60) return;
  ball.trailClock = 0;
  ball.trail.push({ x: ball.x, y: ball.y, z: ball.z });
  if (ball.trail.length > BALL.trail) ball.trail.shift();
}
