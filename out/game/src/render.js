// Everything the eye sees on top of the pitch: the 22 players with shadows, kits and numbers, the
// ball with its trail and lifted shadow, the pass and shot aim lines, confetti, and the whole HUD —
// scoreboard, clock, controlled-player card, possession and shots, the GOAL banner, the half-time
// toast and the full-time stats panel.

import { VIEW, PITCH, GOAL, COLORS, FONT, PLAYER } from './config.js';
import { clamp, easeOutCubic } from './math.js';
import { createPitchArt, drawStadiumLife } from './pitch.js';
import { PHASE } from './match.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_FULLTIME = 'fulltime';

/** A rounded panel with a dark glass fill and a one-pixel light edge: the HUD's building block. */
function panel(ctx, x, y, w, h, radius = 12, fill = COLORS.panel) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = COLORS.border;
  ctx.lineWidth = 1;
  ctx.stroke();
}

function lettered(ctx, spacing) {
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`;
}

function resetLettering(ctx) {
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is unavailable in this browser');
  const pitchArt = createPitchArt();

  function draw(state, screen = SCREEN_PLAY) {
    const time = state.animTime;
    ctx.save();
    ctx.clearRect(0, 0, VIEW.width, VIEW.height);

    const shake = screen === SCREEN_TITLE ? 0 : state.fx.shake;
    if (shake > 0.01) {
      ctx.translate(Math.sin(time * 91) * shake * 8, Math.cos(time * 107) * shake * 5);
    }

    ctx.drawImage(pitchArt.canvas, 0, 0);
    drawStadiumLife(ctx, time, state.fx.crowd * 0.8 + state.fx.wave * 0.5);

    drawAimUnder(ctx, state);
    drawPlayers(ctx, state, screen, time);
    drawBall(ctx, state);
    drawAimOver(ctx, state, time);
    drawConfetti(ctx, state.fx.confetti);

    if (state.fx.flash > 0.01) {
      ctx.fillStyle = `rgba(255,247,220,${state.fx.flash * 0.28})`;
      ctx.fillRect(-20, -20, VIEW.width + 40, VIEW.height + 40);
    }
    ctx.restore();

    if (screen !== SCREEN_TITLE) drawHud(ctx, state, time);
    drawBanner(ctx, state, time);
    if (screen === SCREEN_PAUSED) drawPauseOverlay(ctx);
    if (screen === SCREEN_TITLE) drawTitle(ctx, state, time);
    else if (screen === SCREEN_FULLTIME || state.phase === PHASE.FULLTIME) drawFullTime(ctx, state, time);
  }

  return { draw };
}

// ---------------------------------------------------------------------------------------------
// players

function kitOf(state, player) {
  const kit = state.teams[player.team].kit;
  return {
    shirt: player.isGK ? kit.gk : kit.shirt,
    shirtDark: kit.shirtDark,
    shorts: kit.shorts,
    trim: player.isGK ? kit.gk : kit.trim,
    number: player.isGK ? kit.gkNumber : kit.number,
    stripes: !player.isGK && player.team === 1,
    stripeColor: player.team === 0 ? 'rgba(47,214,195,0.28)' : 'rgba(242,231,213,0.35)',
  };
}

function drawPlayers(ctx, state, screen, time) {
  const players = [...state.teams[0].players, ...state.teams[1].players];
  players.sort((a, b) => a.y - b.y);
  for (const player of players) {
    if (player === state.ball.owner) {
      ctx.strokeStyle = player.team === 0 ? 'rgba(47,214,195,0.6)' : 'rgba(255,207,106,0.6)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(player.x, player.y + 3, 14, 7.5, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    drawPlayer(ctx, player, state, player === state.controlled && screen !== SCREEN_TITLE, time);
  }
}

function drawPlayer(ctx, player, state, controlled, time) {
  const kit = kitOf(state, player);
  const r = PLAYER.radius;
  const jumping =
    player.celebrate > 0 ? Math.abs(Math.sin(time * 7.5 + player.index * 0.8)) * 7 * player.celebrate : 0;
  const x = player.x;
  const y = player.y - jumping;
  const diving = player.diveTime > 0;

  // shadow stays on the ground while the body jumps
  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  ctx.beginPath();
  ctx.ellipse(x + 2.4, player.y + 4.6, r * (diving ? 1.35 : 1.05), r * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();

  // sprint trails
  if (player.sprinting && player.speed > 60) {
    const speed = Math.hypot(player.vx, player.vy) || 1;
    const nx = -player.vx / speed;
    const ny = -player.vy / speed;
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 2; i += 1) {
      ctx.beginPath();
      ctx.moveTo(x + nx * (r + 3) + i * 3 - 2, y + ny * (r + 3) + i * 2);
      ctx.lineTo(x + nx * (r + 14) + i * 3 - 2, y + ny * (r + 14) + i * 2);
      ctx.stroke();
    }
  }

  ctx.save();
  ctx.translate(x, y);
  if (diving) ctx.scale(0.58, 1.8);

  // body
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = kit.shirt;
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(6,12,18,0.75)';
  ctx.stroke();
  // kit stripes, clipped to the shirt
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r - 0.8, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = kit.stripeColor;
  if (kit.stripes) {
    for (let i = -1; i <= 1; i += 1) ctx.fillRect(i * 6 - 1.6, -r, 3.2, r * 2);
  } else {
    ctx.fillRect(-1.4, -r, 2.8, r * 2);
  }
  // shoulder highlight
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath();
  ctx.ellipse(-2, -4.4, r * 0.62, r * 0.36, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // shorts band at the back of the shirt
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r - 1, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = kit.shorts;
  ctx.fillRect(-r, r - 3.4, r * 2, 4.4);
  ctx.restore();

  // shirt number
  ctx.fillStyle = kit.number;
  ctx.font = `800 10px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(player.number), 0, 0.5);

  // facing chevron: a bright wedge showing which way the shirt is pointed
  const fx = Math.cos(player.facing);
  const fy = Math.sin(player.facing);
  ctx.fillStyle = kit.trim;
  ctx.beginPath();
  ctx.moveTo(fx * (r + 5.5), fy * (r + 5.5));
  ctx.lineTo(fx * (r + 0.5) - fy * 4.2, fy * (r + 0.5) + fx * 4.2);
  ctx.lineTo(fx * (r + 0.5) + fy * 4.2, fy * (r + 0.5) - fx * 4.2);
  ctx.closePath();
  ctx.fill();

  ctx.restore();

  if (diving) {
    // a keeper at full stretch: a long smear, two gloves and a puff of turf
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(x, player.y, r * 0.72, r * 2.9, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(220,235,245,0.35)';
    ctx.beginPath();
    ctx.arc(x, player.y - player.diveDir * r * 2.2, 6, 0, Math.PI * 2);
    ctx.fill();
    const gloveY = player.y + player.diveDir * r * 2.8;
    ctx.fillStyle = '#f7fbff';
    ctx.beginPath();
    ctx.arc(x + 2, gloveY, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x - 5, gloveY - player.diveDir * 5, 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(6,12,18,0.4)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x + 2, gloveY, 4.2, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (controlled) drawControlRing(ctx, player, kit, time);
}

function drawControlRing(ctx, player, kit, time) {
  const pulse = 0.5 + 0.5 * Math.sin(time * 5);
  ctx.save();
  ctx.strokeStyle = `rgba(255,255,255,${0.55 + pulse * 0.25})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(player.x, player.y + 2, 17 + pulse * 1.5, 11 + pulse, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = kit.trim;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.ellipse(player.x, player.y + 2, 20 + pulse * 1.5, 13 + pulse, 0, 0, Math.PI * 2);
  ctx.stroke();

  // stamina arc over the head
  const stamina = clamp(player.stamina, 0, 1);
  const colour = stamina > 0.5 ? '#7ef0a8' : stamina > 0.25 ? '#ffd15c' : '#ff6b6b';
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.arc(player.x, player.y - 24, 9, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();
  ctx.strokeStyle = colour;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(player.x, player.y - 24, 9, Math.PI * 1.15, Math.PI * 1.15 + Math.PI * 0.7 * stamina);
  ctx.stroke();

  // name tag
  const label = `${player.number} · ${player.name}`;
  ctx.font = `700 11.5px ${FONT}`;
  const width = Math.max(92, ctx.measureText(label).width + 16);
  const tagY = player.y - 43;
  panel(ctx, player.x - width / 2, tagY, width, 20, 6, 'rgba(5,12,19,0.8)');
  ctx.fillStyle = kit.shirt;
  ctx.fillRect(player.x - width / 2 + 3, tagY + 4, 3, 12);
  ctx.fillStyle = COLORS.text;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, player.x + 1.5, tagY + 10.5);
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------
// ball and aiming

function drawBall(ctx, state) {
  const ball = state.ball;
  const lift = ball.z;
  const bx = ball.x;
  const by = ball.y - lift * 0.55;

  // trail: a single tapered streak, so a moving ball reads at a glance
  const trail = ball.trail;
  if (trail.length > 2) {
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 1; i < trail.length; i += 1) {
      const t = i / trail.length;
      ctx.strokeStyle = `rgba(235,245,255,${0.03 + t * 0.3})`;
      ctx.lineWidth = 1.4 + t * 9;
      ctx.beginPath();
      ctx.moveTo(trail[i - 1].x, trail[i - 1].y - trail[i - 1].z * 0.55);
      ctx.lineTo(trail[i].x, trail[i].y - trail[i].z * 0.55);
      ctx.stroke();
    }
    ctx.restore();
  }

  // shadow on the turf, separated by the ball's height
  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  ctx.beginPath();
  ctx.ellipse(
    bx + 2 + lift * 0.12,
    ball.y + 5.5,
    8.6 - Math.min(2, lift * 0.02),
    5.2 - Math.min(1.2, lift * 0.012),
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  // ball body, with a soft white halo so it reads against both kits
  ctx.save();
  ctx.translate(bx, by);
  const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, 16);
  halo.addColorStop(0, 'rgba(255,255,255,0.26)');
  halo.addColorStop(0.55, 'rgba(255,255,255,0.09)');
  halo.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, 16, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.arc(0, 0, 8.2, 0, Math.PI * 2);
  ctx.fillStyle = COLORS.ball;
  ctx.fill();
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = 'rgba(14,22,30,0.7)';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, 7, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = COLORS.ballDark;
  const spin = ball.spin;
  for (let i = 0; i < 3; i += 1) {
    const angle = spin + (i * Math.PI * 2) / 3;
    const px = Math.cos(angle) * 3.8;
    const py = Math.sin(angle) * 3.8;
    ctx.beginPath();
    ctx.arc(px, py, 1.7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.arc(bx - 2.5, by - 2.7, 1.6, 0, Math.PI * 2);
  ctx.fill();

  // a goal is being celebrated: halo the ball so it is easy to find in the net
  if (state.phase === PHASE.CELEBRATE) {
    const pulse = 0.5 + 0.5 * Math.sin(state.animTime * 6);
    ctx.strokeStyle = `rgba(255,240,190,${0.35 + pulse * 0.35})`;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(bx, by, 13 + pulse * 3, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawAimUnder(ctx, state) {
  const aim = state.aim;
  const player = state.controlled;
  if (!aim || !player || aim.type !== 'pass') return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.setLineDash([8, 7]);
  ctx.lineDashOffset = -state.animTime * 30;
  // a dark underlay keeps the lane readable over the stripes
  ctx.strokeStyle = 'rgba(0,0,0,0.42)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(player.x, player.y);
  ctx.lineTo(aim.x, aim.y);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(235,255,250,0.95)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(player.x, player.y);
  ctx.lineTo(aim.x, aim.y);
  ctx.stroke();
  ctx.restore();
}

function drawAimOver(ctx, state, time) {
  const aim = state.aim;
  const player = state.controlled;
  if (!aim || !player) return;

  if (aim.type === 'pass') {
    const angle = Math.atan2(aim.y - player.y, aim.x - player.x);
    arrowHead(ctx, aim.x, aim.y, angle, 11 + aim.power * 6, 'rgba(255,255,255,0.92)');

    if (aim.receiver) {
      ctx.strokeStyle = 'rgba(87,226,209,0.9)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(aim.receiver.x, aim.receiver.y, 19, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(87,226,209,0.25)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(aim.receiver.x, aim.receiver.y, 19, 0, Math.PI * 2);
      ctx.stroke();

      // the man the pass is meant for: his shirt and name, so the picture tells the story
      const target = `${aim.receiver.number}  ${aim.receiver.name}`;
      ctx.font = `700 11px ${FONT}`;
      const tagWidth = ctx.measureText(target).width + 16;
      panel(ctx, aim.receiver.x - tagWidth / 2, aim.receiver.y - 42, tagWidth, 18, 5, 'rgba(5,20,22,0.86)');
      ctx.fillStyle = '#9ff5ea';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(target, aim.receiver.x, aim.receiver.y - 33);

      const speed = Math.hypot(aim.receiver.vx, aim.receiver.vy);
      if (speed > 30) {
        arrowHead(
          ctx,
          aim.receiver.x + aim.receiver.vx * 0.18,
          aim.receiver.y + aim.receiver.vy * 0.18,
          Math.atan2(aim.receiver.vy, aim.receiver.vx),
          8,
          'rgba(87,226,209,0.85)',
        );
      }
    }
    drawPowerBar(ctx, player.x, player.y + 22, aim.power, COLORS.cyan);
  } else if (aim.type === 'shoot') {
    const angle = Math.atan2(aim.y - player.y, aim.x - player.x);
    const length = 44 + aim.power * 46;
    ctx.save();
    const grad = ctx.createLinearGradient(
      player.x,
      player.y,
      player.x + Math.cos(angle) * length,
      player.y + Math.sin(angle) * length,
    );
    grad.addColorStop(0, 'rgba(255,209,92,0.15)');
    grad.addColorStop(1, `rgba(255,209,92,${0.55 + 0.35 * Math.sin(time * 12)})`);
    ctx.strokeStyle = grad;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(player.x + Math.cos(angle) * 14, player.y + Math.sin(angle) * 14);
    ctx.lineTo(player.x + Math.cos(angle) * length, player.y + Math.sin(angle) * length);
    ctx.stroke();
    ctx.restore();
    arrowHead(
      ctx,
      player.x + Math.cos(angle) * length,
      player.y + Math.sin(angle) * length,
      angle,
      10 + aim.power * 8,
      '#ffd15c',
    );
    ctx.strokeStyle = 'rgba(255,209,92,0.9)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(aim.x, aim.y, 9, 0, Math.PI * 2);
    ctx.moveTo(aim.x - 14, aim.y);
    ctx.lineTo(aim.x - 5, aim.y);
    ctx.moveTo(aim.x + 5, aim.y);
    ctx.lineTo(aim.x + 14, aim.y);
    ctx.moveTo(aim.x, aim.y - 14);
    ctx.lineTo(aim.x, aim.y - 5);
    ctx.moveTo(aim.x, aim.y + 5);
    ctx.lineTo(aim.x, aim.y + 14);
    ctx.stroke();
    drawPowerBar(ctx, player.x, player.y + 22, aim.power, COLORS.gold);
  }
}

function arrowHead(ctx, x, y, angle, size, colour) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(size, 0);
  ctx.lineTo(-size * 0.7, size * 0.62);
  ctx.lineTo(-size * 0.35, 0);
  ctx.lineTo(-size * 0.7, -size * 0.62);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawPowerBar(ctx, x, y, power, colour) {
  const width = 42;
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(x - width / 2 - 1, y - 3.5, width + 2, 6);
  ctx.fillStyle = colour;
  ctx.fillRect(x - width / 2, y - 2.5, width * clamp(power, 0, 1), 4);
}

function drawConfetti(ctx, pieces) {
  for (const piece of pieces) {
    ctx.save();
    ctx.translate(piece.x, piece.y);
    ctx.rotate(piece.rot);
    ctx.globalAlpha = clamp(piece.life, 0, 1);
    ctx.fillStyle = piece.color;
    ctx.fillRect(-piece.w / 2, -piece.h / 2, piece.w, piece.h);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------------------------------------
// HUD

function clockText(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function drawHud(ctx, state, time) {
  drawScoreboard(ctx, state);
  drawPlayerCard(ctx, state, time);
  drawStatsPanel(ctx, state);
}

function drawScoreboard(ctx, state) {
  const x = 424;
  const y = 6;
  const w = 432;
  const h = 66;
  panel(ctx, x, y, w, h, 14);

  const home = state.teams[0];
  const away = state.teams[1];
  const centre = x + w / 2;
  const rowOne = y + 30;

  ctx.fillStyle = home.kit.shirt;
  ctx.fillRect(x + 15, y + 13, 4, 26);
  ctx.fillStyle = away.kit.shirt;
  ctx.fillRect(x + w - 19, y + 13, 4, 26);

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.text;
  ctx.font = `800 20px ${FONT}`;
  ctx.fillText(home.short, x + 27, rowOne);
  ctx.textAlign = 'right';
  ctx.fillText(away.short, x + w - 31, rowOne);

  ctx.textAlign = 'center';
  ctx.font = `900 32px ${FONT}`;
  ctx.fillStyle = COLORS.white;
  ctx.fillText(`${state.score[0]}`, centre - 44, rowOne);
  ctx.fillStyle = COLORS.dim;
  ctx.font = `700 22px ${FONT}`;
  ctx.fillText('–', centre, rowOne - 1);
  ctx.fillStyle = COLORS.white;
  ctx.font = `900 32px ${FONT}`;
  ctx.fillText(`${state.score[1]}`, centre + 44, rowOne);

  ctx.font = `800 21px ${FONT}`;
  ctx.fillStyle = COLORS.gold;
  ctx.fillText(clockText(state.time), centre - 34, y + 52);
  ctx.font = `700 14px ${FONT}`;
  ctx.fillStyle = COLORS.muted;
  lettered(ctx, 1.4);
  ctx.textAlign = 'left';
  const half = state.phase === PHASE.HALFTIME ? 'HALF TIME' : state.half === 1 ? '1ST HALF' : '2ND HALF';
  ctx.fillText(half, centre + 14, y + 53);
  resetLettering(ctx);

  // possession tick under the score, home left to right
  const totalPossession = state.stats.possession[0] + state.stats.possession[1];
  const homeShare = totalPossession > 0 ? state.stats.possession[0] / totalPossession : 0.5;
  const barX = x + 60;
  const barW = w - 120;
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(barX, y + h - 5, barW, 2);
  ctx.fillStyle = home.kit.trim;
  ctx.fillRect(barX, y + h - 5, barW * homeShare, 2);
  ctx.fillStyle = away.kit.shirt;
  ctx.fillRect(barX + barW * homeShare, y + h - 5, barW * (1 - homeShare), 2);
}

function drawPlayerCard(ctx, state, time) {
  const player = state.controlled;
  if (!player) return;
  const team = state.teams[player.team];
  const kit = team.kit;
  const x = 22;
  const y = 634;
  const w = 320;
  const h = 74;
  panel(ctx, x, y, w, h, 12);

  ctx.fillStyle = kit.shirt;
  ctx.fillRect(x + 2, y + 10, 5, h - 20);
  ctx.fillStyle = kit.trim;
  ctx.fillRect(x + 2, y + 10, 5, 3);

  ctx.beginPath();
  ctx.arc(x + 42, y + 32, 20, 0, Math.PI * 2);
  ctx.fillStyle = kit.shirt;
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.4)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = kit.number;
  ctx.font = `900 21px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(player.number), x + 42, y + 33);

  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.text;
  ctx.font = `800 20px ${FONT}`;
  ctx.fillText(player.name, x + 72, y + 25);
  ctx.fillStyle = COLORS.muted;
  ctx.font = `700 14px ${FONT}`;
  ctx.fillText(`${player.role} · ${team.short} · YOU`, x + 72, y + 45);

  const stamina = clamp(player.stamina, 0, 1);
  const staminaColour = stamina > 0.5 ? '#7ef0a8' : stamina > 0.25 ? COLORS.gold : '#ff6b6b';
  ctx.fillStyle = COLORS.muted;
  ctx.font = `700 12px ${FONT}`;
  lettered(ctx, 1);
  ctx.fillText('STAMINA', x + 72, y + 60);
  resetLettering(ctx);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(x + 128, y + 55, 156, 7);
  ctx.fillStyle = staminaColour;
  ctx.fillRect(x + 128, y + 55, 156 * stamina, 7);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(x + 128 + 156 * stamina - 1, y + 55, 1, 7);

  if (player.sprinting) {
    const pulse = 0.6 + 0.4 * Math.sin(time * 10);
    panel(ctx, x + w - 66, y + 8, 52, 18, 6, `rgba(255,209,92,${0.16 + pulse * 0.12})`);
    ctx.fillStyle = COLORS.gold;
    ctx.font = `800 11px ${FONT}`;
    ctx.textAlign = 'center';
    lettered(ctx, 1.2);
    ctx.fillText('SPRINT', x + w - 40, y + 17.5);
    resetLettering(ctx);
  }
}

function drawStatsPanel(ctx, state) {
  const x = 938;
  const y = 634;
  const w = 320;
  const h = 74;
  panel(ctx, x, y, w, h, 12);

  const home = state.teams[0];
  const away = state.teams[1];
  const total = state.stats.possession[0] + state.stats.possession[1];
  const homeShare = total > 0 ? state.stats.possession[0] / total : 0.5;
  const homePct = Math.round(homeShare * 100);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = COLORS.muted;
  ctx.font = `700 12px ${FONT}`;
  lettered(ctx, 1.2);
  ctx.fillText('POSSESSION', x + 14, y + 18);
  resetLettering(ctx);

  ctx.textAlign = 'right';
  ctx.font = `800 15px ${FONT}`;
  ctx.fillStyle = COLORS.text;
  ctx.fillText(`${home.short} ${homePct}%   ·   ${100 - homePct}% ${away.short}`, x + w - 14, y + 18);

  const barX = x + 14;
  const barW = w - 28;
  ctx.fillStyle = 'rgba(255,255,255,0.1)';
  ctx.fillRect(barX, y + 27, barW, 5);
  ctx.fillStyle = home.kit.trim;
  ctx.fillRect(barX, y + 27, barW * homeShare, 5);
  ctx.fillStyle = away.kit.shirt;
  ctx.fillRect(barX + barW * homeShare, y + 27, barW * (1 - homeShare), 5);
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(barX + barW * homeShare - 1, y + 27, 2, 5);

  const line = y + 45;
  ctx.textAlign = 'left';
  ctx.fillStyle = home.kit.trim;
  ctx.fillRect(x + 14, line - 4, 3, 8);
  ctx.fillStyle = COLORS.muted;
  ctx.font = `700 12px ${FONT}`;
  lettered(ctx, 1);
  ctx.fillText('SHOTS', x + 23, line);
  resetLettering(ctx);
  ctx.fillStyle = COLORS.text;
  ctx.font = `800 16px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText(`${state.stats.shots[0]} – ${state.stats.shots[1]}`, x + 128, line);

  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.muted;
  ctx.font = `700 12px ${FONT}`;
  lettered(ctx, 1);
  ctx.fillText('PASSES', x + 152, line);
  resetLettering(ctx);
  ctx.fillStyle = COLORS.text;
  ctx.font = `800 16px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText(`${state.stats.passes[0]} – ${state.stats.passes[1]}`, x + w - 14, line);

  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.muted;
  ctx.font = `700 12px ${FONT}`;
  lettered(ctx, 1);
  ctx.fillText('SAVES', x + 14, y + 62);
  resetLettering(ctx);
  ctx.fillStyle = COLORS.text;
  ctx.font = `800 16px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText(`${state.stats.saves[0]} – ${state.stats.saves[1]}`, x + 128, y + 62);

  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.muted;
  ctx.font = `700 12px ${FONT}`;
  lettered(ctx, 1);
  ctx.fillText('ON TARGET', x + 152, y + 62);
  resetLettering(ctx);
  ctx.fillStyle = COLORS.text;
  ctx.font = `800 16px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText(`${state.stats.onTarget[0]} – ${state.stats.onTarget[1]}`, x + w - 14, y + 62);
}

// ---------------------------------------------------------------------------------------------
// banners and overlays

function drawBanner(ctx, state, time) {
  if (state.phase === PHASE.CELEBRATE && state.banner?.kind === 'goal') drawGoalBanner(ctx, state, time);
  else if (state.banner?.kind === 'toast') drawToast(ctx, state.banner);
}

function drawGoalBanner(ctx, state, time) {
  const banner = state.banner;
  const elapsed = 1 - state.phaseTimer / 3.8;
  const grow = easeOutCubic(clamp(elapsed * 4, 0, 1));
  const team = state.teams[banner.team];
  const cx = VIEW.width / 2;

  ctx.save();
  const glow = ctx.createRadialGradient(cx, 292, 30, cx, 292, 430);
  glow.addColorStop(0, 'rgba(255,225,140,0.28)');
  glow.addColorStop(0.5, 'rgba(255,225,140,0.08)');
  glow.addColorStop(1, 'rgba(255,225,140,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 80, VIEW.width, 440);

  ctx.translate(cx, 290);
  ctx.scale(0.82 + grow * 0.18, 0.82 + grow * 0.18);
  ctx.rotate(-0.025);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // a soft dark band behind the scorer line so confetti cannot swallow it
  const backing = ctx.createLinearGradient(-330, 0, 330, 0);
  backing.addColorStop(0, 'rgba(4,10,16,0)');
  backing.addColorStop(0.18, 'rgba(4,10,16,0.52)');
  backing.addColorStop(0.82, 'rgba(4,10,16,0.52)');
  backing.addColorStop(1, 'rgba(4,10,16,0)');
  ctx.fillStyle = backing;
  ctx.fillRect(-330, 48, 660, 76);

  ctx.font = `900 104px ${FONT}`;
  lettered(ctx, -2);
  ctx.lineWidth = 12;
  ctx.strokeStyle = 'rgba(4,10,16,0.85)';
  ctx.strokeText('GOAL!', 0, 0);
  const shine = ctx.createLinearGradient(0, -50, 0, 50);
  shine.addColorStop(0, '#fffdf4');
  shine.addColorStop(0.55, '#ffe08a');
  shine.addColorStop(1, '#ffb648');
  ctx.fillStyle = shine;
  ctx.fillText('GOAL!', 0, 0);
  resetLettering(ctx);

  ctx.font = `800 26px ${FONT}`;
  ctx.fillStyle = COLORS.white;
  ctx.lineWidth = 5;
  ctx.strokeStyle = 'rgba(4,10,16,0.7)';
  const scorer = banner.scorer ? `${banner.scorer}  ·  ${team.name}` : team.name;
  ctx.strokeText(scorer, 0, 72);
  ctx.fillText(scorer, 0, 72);

  ctx.font = `700 18px ${FONT}`;
  ctx.fillStyle = 'rgba(255,245,220,0.82)';
  ctx.fillText(banner.detail, 0, 104);
  ctx.restore();

  // side flags in club colour
  const wave = Math.sin(time * 5) * 4;
  ctx.fillStyle = team.kit.trim;
  ctx.fillRect(96, 214 + wave, 6, 120);
  ctx.fillRect(VIEW.width - 102, 214 - wave, 6, 120);
}

function drawToast(ctx, banner) {
  const cx = VIEW.width / 2;
  ctx.save();
  ctx.translate(cx, 250);
  panel(ctx, -170, -38, 340, 76, 14, 'rgba(5,12,19,0.9)');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = COLORS.gold;
  ctx.font = `900 26px ${FONT}`;
  lettered(ctx, 3);
  ctx.fillText(banner.title, 0, -9);
  resetLettering(ctx);
  ctx.fillStyle = COLORS.text;
  ctx.font = `700 16px ${FONT}`;
  ctx.fillText(banner.detail, 0, 20);
  ctx.restore();
}

function drawPauseOverlay(ctx) {
  ctx.fillStyle = 'rgba(3,8,14,0.62)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.save();
  ctx.translate(VIEW.width / 2, VIEW.height / 2);
  panel(ctx, -190, -90, 380, 180, 18, 'rgba(6,14,22,0.94)');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = COLORS.text;
  ctx.font = `900 38px ${FONT}`;
  lettered(ctx, 5);
  ctx.fillText('PAUSED', 0, -30);
  resetLettering(ctx);
  ctx.fillStyle = COLORS.muted;
  ctx.font = `600 16px ${FONT}`;
  ctx.fillText('P or Enter to resume', 0, 22);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.font = `600 14px ${FONT}`;
  ctx.fillText('WASD move · SHIFT sprint · SPACE pass · J shoot', 0, 52);
  ctx.restore();
}

function drawTitle(ctx, state, time) {
  const cx = VIEW.width / 2;
  ctx.fillStyle = 'rgba(2,7,12,0.42)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const band = ctx.createLinearGradient(0, 120, 0, 640);
  band.addColorStop(0, 'rgba(2,7,12,0)');
  band.addColorStop(0.5, 'rgba(2,7,12,0.55)');
  band.addColorStop(1, 'rgba(2,7,12,0)');
  ctx.fillStyle = band;
  ctx.fillRect(0, 120, VIEW.width, 520);

  ctx.save();
  ctx.translate(cx, 232);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = COLORS.cyan;
  ctx.font = `800 14px ${FONT}`;
  lettered(ctx, 7);
  ctx.fillText('MAKEFUN PRESENTS', 0, -84);
  resetLettering(ctx);

  ctx.font = `900 82px ${FONT}`;
  lettered(ctx, 2);
  ctx.lineWidth = 10;
  ctx.strokeStyle = 'rgba(3,9,14,0.8)';
  ctx.strokeText('NIGHT LEAGUE', 0, -12);
  const fill = ctx.createLinearGradient(0, -50, 0, 30);
  fill.addColorStop(0, '#ffffff');
  fill.addColorStop(1, '#b9d9e8');
  ctx.fillStyle = fill;
  ctx.fillText('NIGHT LEAGUE', 0, -12);
  resetLettering(ctx);

  ctx.fillStyle = COLORS.gold;
  ctx.font = `800 26px ${FONT}`;
  lettered(ctx, 11);
  ctx.fillText('SOCCER', 0, 46);
  resetLettering(ctx);

  ctx.fillStyle = 'rgba(235,245,250,0.7)';
  ctx.font = `600 16px ${FONT}`;
  ctx.fillText('11 v 11 · 90 minutes · one floodlit pitch', 0, 82);
  ctx.restore();

  drawClubBadge(ctx, cx - 210, 424, state.teams[0]);
  drawClubBadge(ctx, cx + 210, 424, state.teams[1]);

  const pulse = 0.55 + 0.45 * Math.sin(time * 3);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = `rgba(255,255,255,${0.65 + pulse * 0.35})`;
  ctx.font = `800 20px ${FONT}`;
  lettered(ctx, 3);
  ctx.fillText('PRESS ENTER TO KICK OFF', cx, 530);
  resetLettering(ctx);

  panel(ctx, cx - 452, 552, 904, 52, 10, 'rgba(3,9,14,0.5)');
  ctx.fillStyle = 'rgba(210,225,235,0.62)';
  ctx.font = `600 14px ${FONT}`;
  ctx.fillText(
    'WASD / ARROWS move   ·   SHIFT sprint   ·   SPACE pass   ·   J or CLICK shoot   ·   Q switch   ·   P pause',
    cx,
    568,
  );
  ctx.fillStyle = 'rgba(210,225,235,0.4)';
  ctx.fillText('Hold SPACE to weight a pass · hold J to charge a shot · the clock runs to 90:00', cx, 590);
}

function drawClubBadge(ctx, x, y, team) {
  const w = 168;
  const h = 74;
  ctx.save();
  ctx.translate(x, y);
  panel(ctx, -w / 2, -h / 2, w, h, 12, 'rgba(6,13,21,0.8)');
  ctx.beginPath();
  ctx.arc(-w / 2 + 28, 0, 16, 0, Math.PI * 2);
  ctx.fillStyle = team.kit.shirt;
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.4)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = team.kit.number;
  ctx.font = `900 13px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(team.short, -w / 2 + 28, 1);
  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.text;
  ctx.font = `800 16px ${FONT}`;
  ctx.fillText(team.name, -w / 2 + 54, -10);
  ctx.fillStyle = COLORS.muted;
  ctx.font = `600 12px ${FONT}`;
  ctx.fillText(team.nickname, -w / 2 + 54, 10);
  ctx.fillStyle = team.kit.trim;
  ctx.fillRect(-w / 2 + 54, 22, 90, 2);
  ctx.restore();
}

function drawFullTime(ctx, state, time) {
  ctx.fillStyle = 'rgba(2,6,11,0.74)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);

  const x = 322;
  const y = 108;
  const w = 636;
  const h = 486;
  panel(ctx, x, y, w, h, 20, 'rgba(5,12,20,0.95)');

  const cx = x + w / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = COLORS.gold;
  ctx.font = `800 16px ${FONT}`;
  lettered(ctx, 8);
  ctx.fillText('NIGHT LEAGUE', cx, y + 30);
  resetLettering(ctx);

  ctx.fillStyle = COLORS.text;
  ctx.font = `900 42px ${FONT}`;
  lettered(ctx, 3);
  ctx.fillText('FULL TIME', cx, y + 70);
  resetLettering(ctx);

  const [home, away] = state.score;
  const homeTeam = state.teams[0];
  const awayTeam = state.teams[1];

  ctx.textAlign = 'right';
  ctx.fillStyle = homeTeam.kit.shirt;
  ctx.font = `800 20px ${FONT}`;
  ctx.fillText(homeTeam.name, cx - 108, y + 138);
  ctx.textAlign = 'left';
  ctx.fillStyle = awayTeam.kit.shirt;
  ctx.fillText(awayTeam.name, cx + 108, y + 138);

  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.white;
  ctx.font = `900 58px ${FONT}`;
  ctx.fillText(`${home} – ${away}`, cx, y + 140);

  const winner = home > away ? homeTeam : away > home ? awayTeam : null;
  ctx.font = `800 17px ${FONT}`;
  if (winner) {
    ctx.fillStyle = winner.kit.trim;
    ctx.fillText(`${winner.name.toUpperCase()} WIN`, cx, y + 178);
  } else {
    ctx.fillStyle = COLORS.muted;
    ctx.fillText('HONOURS EVEN', cx, y + 178);
  }

  const total = state.stats.possession[0] + state.stats.possession[1];
  const homeShare = total > 0 ? state.stats.possession[0] / total : 0.5;
  const rows = [
    ['POSSESSION', `${Math.round(homeShare * 100)}%`, `${Math.round((1 - homeShare) * 100)}%`],
    ['SHOTS', state.stats.shots[0], state.stats.shots[1]],
    ['ON TARGET', state.stats.onTarget[0], state.stats.onTarget[1]],
    ['PASSES', state.stats.passes[0], state.stats.passes[1]],
    ['SAVES', state.stats.saves[0], state.stats.saves[1]],
  ];

  const tableX = cx - 210;
  const tableW = 420;
  ctx.textAlign = 'left';
  ctx.fillStyle = homeTeam.kit.shirt;
  ctx.font = `800 13px ${FONT}`;
  lettered(ctx, 1.6);
  ctx.fillText(homeTeam.short, tableX, y + 202);
  ctx.textAlign = 'right';
  ctx.fillStyle = awayTeam.kit.shirt;
  ctx.fillText(awayTeam.short, tableX + tableW, y + 202);
  resetLettering(ctx);
  let rowY = y + 224;
  for (const [label, left, right] of rows) {
    ctx.textAlign = 'left';
    ctx.fillStyle = COLORS.muted;
    ctx.font = `700 13px ${FONT}`;
    lettered(ctx, 1.6);
    ctx.fillText(label, tableX, rowY);
    resetLettering(ctx);
    ctx.fillStyle = COLORS.text;
    ctx.font = `800 17px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(String(left), cx - 18, rowY);
    ctx.textAlign = 'left';
    ctx.fillText(String(right), cx + 18, rowY);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(tableX, rowY + 14, tableW, 1);
    rowY += 38;
  }

  const barY = y + 412;
  ctx.fillStyle = 'rgba(255,255,255,0.09)';
  ctx.fillRect(cx - 210, barY, 420, 6);
  ctx.fillStyle = homeTeam.kit.trim;
  ctx.fillRect(cx - 210, barY, 420 * homeShare, 6);
  ctx.fillStyle = awayTeam.kit.shirt;
  ctx.fillRect(cx - 210 + 420 * homeShare, barY, 420 * (1 - homeShare), 6);

  const pulse = 0.55 + 0.45 * Math.sin(time * 3.2);
  ctx.textAlign = 'center';
  ctx.fillStyle = `rgba(255,255,255,${0.5 + pulse * 0.4})`;
  ctx.font = `800 16px ${FONT}`;
  lettered(ctx, 2.5);
  ctx.fillText('PRESS ENTER TO PLAY AGAIN', cx, y + h - 28);
  resetLettering(ctx);
}
