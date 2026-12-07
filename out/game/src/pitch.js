// The stadium, drawn once into an offscreen canvas: night sky, three tiers of crowd with scarves
// and flags, advertising boards along the far touchline, the mown pitch with every marking, and
// both goals with posts, side netting and sagging nets. drawStadiumLife() adds the moving parts
// (a crowd wave, raised arms, floodlight shimmer) on top of that still image each frame.

import { VIEW, PITCH, GOAL, COLORS, TEAMS, FONT } from './config.js';
import { clamp, mulberry32 } from './math.js';

const STAND = {
  top: { x0: 0, y0: 0, x1: VIEW.width, y1: 74 },
  bottom: { x0: 0, y0: 694, x1: VIEW.width, y1: VIEW.height },
  left: { x0: 0, y0: 0, x1: 114, y1: VIEW.height },
  right: { x0: 1166, y0: 0, x1: VIEW.width, y1: VIEW.height },
};

const SKIN = ['#e8b48c', '#c98d63', '#8d5a3b', '#f0c9a6', '#6f4429', '#d9a072'];
const NEUTRAL = ['#8ea3b5', '#c8d4de', '#5f7488', '#e0e6ec'];

/** One row of spectators: heads, shoulders and a scarf in a club colour, with the odd flag. */
function crowdRow(ctx, rand, x0, x1, y, step, scale, vertical) {
  for (let along = x0; along < x1; along += step) {
    if (rand() < 0.08) continue;
    const jitter = (rand() - 0.5) * 3.2;
    const x = vertical ? y + jitter : along + jitter;
    const yy = vertical ? along + (rand() - 0.5) * 3 : y + (rand() - 0.5) * 2.4;
    const pick = rand();
    const scarf =
      pick < 0.42 ? TEAMS[0].kit.trim : pick < 0.8 ? TEAMS[1].kit.shirt : NEUTRAL[Math.floor(rand() * NEUTRAL.length)];
    const skin = SKIN[Math.floor(rand() * SKIN.length)];
    const head = 2.5 * scale;
    // shoulders
    ctx.fillStyle = 'rgba(8,16,24,0.85)';
    ctx.beginPath();
    ctx.ellipse(x, yy + head * 1.25, head * 1.35, head * 0.85, 0, 0, Math.PI * 2);
    ctx.fill();
    // scarf
    ctx.fillStyle = scarf;
    ctx.fillRect(x - head * 1.25, yy + head * 0.55, head * 2.5, Math.max(1, head * 0.5));
    // head
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.arc(x, yy, head, 0, Math.PI * 2);
    ctx.fill();
    // hair cap
    ctx.fillStyle = rand() < 0.5 ? 'rgba(20,20,24,0.85)' : 'rgba(70,48,32,0.8)';
    ctx.beginPath();
    ctx.arc(x, yy - head * 0.22, head * 0.92, Math.PI * 1.02, Math.PI * 2.02);
    ctx.fill();
    if (rand() < 0.02) {
      // a raised flag on a stick
      ctx.strokeStyle = 'rgba(210,220,230,0.5)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + 3, yy - 2);
      ctx.lineTo(x + (rand() < 0.5 ? 5 : -5), yy - 13);
      ctx.stroke();
      ctx.fillStyle = scarf;
      ctx.beginPath();
      ctx.moveTo(x + 3, yy - 12);
      ctx.lineTo(x + 13, yy - 15);
      ctx.lineTo(x + 12, yy - 7);
      ctx.closePath();
      ctx.fill();
    }
  }
}

/** A banner slung over the front of a stand, with a club name lettered on it. */
function drawBanner(ctx, x, y, w, h, text, color, textColor) {
  ctx.save();
  ctx.fillStyle = 'rgba(5,10,16,0.55)';
  ctx.fillRect(x + 2, y + 3, w, h);
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, color);
  grad.addColorStop(1, 'rgba(0,0,0,0.35)');
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = textColor;
  ctx.font = `800 ${Math.round(h * 0.56)}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if ('letterSpacing' in ctx) ctx.letterSpacing = '2px';
  ctx.fillText(text, x + w / 2, y + h / 2 + 1);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.restore();
}

/** The advertising hoardings along the far touchline, and one board in the near gap. */
function drawAdBoards(ctx) {
  const ads = [
    { text: 'NIGHT LEAGUE', bg: '#0f2f4a', fg: '#8ff5e6' },
    { text: 'MAKEFUN', bg: '#f2c14e', fg: '#201a08' },
    { text: 'NORTHSIDE FC', bg: '#16325f', fg: '#eef4f8' },
    { text: 'RIVERSIDE UTD', bg: '#b8342f', fg: '#fff4e6' },
  ];
  const top = 72;
  const height = 22;
  const left = 116;
  const right = 1164;
  const width = (right - left) / ads.length;
  for (let i = 0; i < ads.length; i += 1) {
    const ad = ads[i];
    const x = left + i * width;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(x + 2, top + 4, width - 4, height);
    const grad = ctx.createLinearGradient(0, top, 0, top + height);
    grad.addColorStop(0, ad.bg);
    grad.addColorStop(0.55, ad.bg);
    grad.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = grad;
    ctx.fillRect(x + 1, top, width - 2, height);
    ctx.fillStyle = ad.fg;
    ctx.font = `800 14px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if ('letterSpacing' in ctx) ctx.letterSpacing = '2px';
    ctx.fillText(ad.text, x + width / 2, top + height / 2 + 0.5, width - 16);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(x + 2, top + 2, width - 4, 2);
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.fillRect(x + 2, top + height - 3, width - 4, 1);
  }
  ctx.fillStyle = '#060c13';
  ctx.fillRect(left, top + height, right - left, 3);

  // one wide board in the near gap between the two HUD cards
  const bx = VIEW.width / 2 - 298;
  const by = 672;
  const bw = 596;
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(bx + 2, by + 4, bw, 22);
  const near = ctx.createLinearGradient(0, by, 0, by + 22);
  near.addColorStop(0, '#0c2236');
  near.addColorStop(1, '#06131f');
  ctx.fillStyle = near;
  ctx.fillRect(bx, by, bw, 22);
  ctx.fillStyle = '#cfe6f2';
  ctx.font = `800 13px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if ('letterSpacing' in ctx) ctx.letterSpacing = '2.2px';
  ctx.fillText('NIGHT LEAGUE  ·  MAKEFUN  ·  KICK OFF 20:45', VIEW.width / 2, by + 11.5);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  ctx.fillStyle = 'rgba(87,226,209,0.5)';
  ctx.fillRect(bx + 12, by + 2, bw - 24, 1);
}

/** The stands themselves: concrete tiers, rows of spectators, fences and tifo banners. */
function drawStands(ctx) {
  const rand = mulberry32(0x51cce7);
  // roof over the far side
  const roof = ctx.createLinearGradient(0, 0, 0, 74);
  roof.addColorStop(0, '#03070b');
  roof.addColorStop(0.45, '#0a1520');
  roof.addColorStop(1, '#111f2d');
  ctx.fillStyle = roof;
  ctx.fillRect(0, 0, VIEW.width, 74);

  // side stands, drawn as vertical tiers
  for (const side of [STAND.left, STAND.right]) {
    const grad = ctx.createLinearGradient(side.x0, 0, side.x1, 0);
    grad.addColorStop(0, '#050b11');
    grad.addColorStop(0.5, '#101d2b');
    grad.addColorStop(1, '#0a141f');
    ctx.fillStyle = grad;
    ctx.fillRect(side.x0, side.y0, side.x1 - side.x0, side.y1 - side.y0);
    for (let x = side.x0 + 8; x < side.x1 - 4; x += 9) {
      ctx.fillStyle = 'rgba(255,255,255,0.03)';
      ctx.fillRect(x, 0, 1, VIEW.height);
    }
  }

  // crowd, side stands: columns of heads facing the pitch
  const columns = 11;
  for (let i = 0; i < columns; i += 1) {
    crowdRow(ctx, rand, 20, 700, 14 + i * 9.1, 8.4, 0.9, true);
    crowdRow(ctx, rand, 20, 700, 1172 + i * 9.1, 8.4, 0.9, true);
  }
  // crowd, far and near ends: rows across the pitch
  for (let row = 0; row < 4; row += 1) {
    crowdRow(ctx, rand, 8, VIEW.width - 8, 10 + row * 14.5, 8.2, 0.95, false);
  }
  for (let row = 0; row < 2; row += 1) {
    crowdRow(ctx, rand, 8, VIEW.width - 8, 699 + row * 10, 8.2, 0.85, false);
  }

  // concrete ledges / stairs
  ctx.fillStyle = 'rgba(6,12,19,0.55)';
  for (let row = 0; row < 5; row += 1) ctx.fillRect(0, 4 + row * 15, VIEW.width, 1.5);
  ctx.fillStyle = 'rgba(6,12,19,0.6)';
  ctx.fillRect(0, 68, VIEW.width, 6);
  ctx.fillStyle = '#0d1b28';
  ctx.fillRect(0, 66, VIEW.width, 3);
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.fillRect(0, 66, VIEW.width, 1);

  // aisles break the rows into blocks, the way a real stand is stepped
  ctx.fillStyle = 'rgba(3,7,11,0.72)';
  for (let x = 104; x < VIEW.width - 40; x += 112) ctx.fillRect(x, 0, 5, 62);
  for (let y = 118; y < VIEW.height - 40; y += 104) {
    ctx.fillRect(0, y, 114, 4);
    ctx.fillRect(1166, y, VIEW.width - 1166, 4);
  }
  ctx.fillStyle = 'rgba(190,205,220,0.07)';
  for (let x = 104; x < VIEW.width - 40; x += 112) ctx.fillRect(x + 5, 0, 1, 62);

  // front fence and its rail
  ctx.fillStyle = '#0a141f';
  ctx.fillRect(0, 62, VIEW.width, 12);
  ctx.strokeStyle = 'rgba(150,180,205,0.22)';
  ctx.lineWidth = 1;
  for (let x = 4; x < VIEW.width; x += 14) {
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 63);
    ctx.lineTo(x + 0.5, 73);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(180,205,225,0.4)';
  ctx.beginPath();
  ctx.moveTo(0, 63.5);
  ctx.lineTo(VIEW.width, 63.5);
  ctx.stroke();

  drawBanner(ctx, 168, 58, 196, 16, 'NORTHSIDE FC', '#16325f', '#eef4f8');
  drawBanner(ctx, 916, 58, 196, 16, 'RIVERSIDE UTD', '#a52d2a', '#fff4e6');

  // bottom barrier behind the near touchline
  ctx.fillStyle = '#081019';
  ctx.fillRect(0, 692, VIEW.width, 28);
  ctx.fillStyle = 'rgba(255,255,255,0.04)';
  ctx.fillRect(0, 692, VIEW.width, 2);
  ctx.strokeStyle = 'rgba(150,180,205,0.14)';
  for (let x = 0; x < VIEW.width; x += 12) {
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 694);
    ctx.lineTo(x + 0.5, 718);
    ctx.stroke();
  }

  // push the stands back in the night: the pitch should be the brightest thing on screen
  ctx.fillStyle = 'rgba(2,6,10,0.30)';
  ctx.fillRect(0, 0, VIEW.width, 74);
  ctx.fillStyle = 'rgba(2,6,10,0.22)';
  ctx.fillRect(0, 694, VIEW.width, 26);
  ctx.fillStyle = 'rgba(2,6,10,0.26)';
  ctx.fillRect(0, 0, 114, VIEW.height);
  ctx.fillRect(1166, 0, VIEW.width - 1166, VIEW.height);
}

/** The mown turf: alternating bands, a darker apron, light pools and a little grass grain. */
function drawGrass(ctx) {
  const rand = mulberry32(0xb10550);
  const g = {
    x: PITCH.x - PITCH.runoff,
    y: PITCH.y - PITCH.runoff,
    w: PITCH.width + PITCH.runoff * 2,
    h: PITCH.height + PITCH.runoff * 2,
  };
  ctx.fillStyle = COLORS.grassEdge;
  ctx.fillRect(g.x, g.y, g.w, g.h);

  const bands = 16;
  const bandWidth = g.w / bands;
  for (let i = 0; i < bands; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? COLORS.grassA : COLORS.grassB;
    ctx.fillRect(g.x + i * bandWidth, g.y, bandWidth + 0.6, g.h);
  }

  // grain
  ctx.fillStyle = 'rgba(0,0,0,0.05)';
  for (let i = 0; i < 900; i += 1) {
    const x = g.x + rand() * g.w;
    const y = g.y + rand() * g.h;
    ctx.fillRect(x, y, 1.1, 1.1);
  }

  // floodlight pools
  const pools = [
    [330, 170, 380],
    [950, 170, 380],
    [330, 600, 380],
    [950, 600, 380],
  ];
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const [x, y, radius] of pools) {
    const glow = ctx.createRadialGradient(x, y, 10, x, y, radius);
    glow.addColorStop(0, 'rgba(215,255,225,0.14)');
    glow.addColorStop(0.5, 'rgba(180,235,200,0.06)');
    glow.addColorStop(1, 'rgba(160,220,180,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  ctx.restore();

  // touchline apron
  ctx.strokeStyle = 'rgba(0,0,0,0.20)';
  ctx.lineWidth = 2;
  ctx.strokeRect(g.x + 1, g.y + 1, g.w - 2, g.h - 2);

  // the stands cast a soft shadow onto the near grass
  const shadow = 26;
  const topShade = ctx.createLinearGradient(0, g.y, 0, g.y + shadow);
  topShade.addColorStop(0, 'rgba(0,0,0,0.42)');
  topShade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = topShade;
  ctx.fillRect(g.x, g.y, g.w, shadow);
  const bottomShade = ctx.createLinearGradient(0, g.y + g.h, 0, g.y + g.h - shadow);
  bottomShade.addColorStop(0, 'rgba(0,0,0,0.34)');
  bottomShade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = bottomShade;
  ctx.fillRect(g.x, g.y + g.h - shadow, g.w, shadow);
  const leftShade = ctx.createLinearGradient(g.x, 0, g.x + 34, 0);
  leftShade.addColorStop(0, 'rgba(0,0,0,0.38)');
  leftShade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = leftShade;
  ctx.fillRect(g.x, g.y, 34, g.h);
  const rightShade = ctx.createLinearGradient(g.x + g.w, 0, g.x + g.w - 34, 0);
  rightShade.addColorStop(0, 'rgba(0,0,0,0.38)');
  rightShade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rightShade;
  ctx.fillRect(g.x + g.w - 34, g.y, 34, g.h);
}

/** Every white line of the field, drawn crisp at a consistent two-pixel weight. */
function drawMarkings(ctx) {
  const left = PITCH.x;
  const right = PITCH.x + PITCH.width;
  const top = PITCH.y;
  const bottom = PITCH.y + PITCH.height;
  const cx = PITCH.centreX;
  const cy = PITCH.centreY;

  ctx.save();
  ctx.strokeStyle = COLORS.line;
  ctx.fillStyle = COLORS.line;
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'butt';

  // touchlines
  ctx.strokeRect(left, top, PITCH.width, PITCH.height);

  // halfway line and centre circle
  ctx.beginPath();
  ctx.moveTo(cx, top);
  ctx.lineTo(cx, bottom);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, PITCH.centreRadius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 4, 0, Math.PI * 2);
  ctx.fill();

  // penalty areas and six-yard boxes
  for (const dir of [1, -1]) {
    const baseX = dir === 1 ? left : right;
    ctx.strokeRect(
      dir === 1 ? baseX : baseX - PITCH.penaltyDepth,
      cy - PITCH.penaltyHalf,
      PITCH.penaltyDepth,
      PITCH.penaltyHalf * 2,
    );
    ctx.strokeRect(
      dir === 1 ? baseX : baseX - PITCH.sixDepth,
      cy - PITCH.sixHalf,
      PITCH.sixDepth,
      PITCH.sixHalf * 2,
    );
    // penalty spot
    const spotX = baseX + dir * PITCH.penaltySpot;
    ctx.beginPath();
    ctx.arc(spotX, cy, 3.4, 0, Math.PI * 2);
    ctx.fill();
    // the arc outside the penalty area
    const spread = Math.acos(clamp((PITCH.penaltyDepth - PITCH.penaltySpot) / PITCH.arcRadius, -1, 1));
    ctx.beginPath();
    if (dir === 1) ctx.arc(spotX, cy, PITCH.arcRadius, -spread, spread);
    else ctx.arc(spotX, cy, PITCH.arcRadius, Math.PI - spread, Math.PI + spread);
    ctx.stroke();
  }

  // corner arcs
  const corners = [
    [left, top, 0, Math.PI / 2],
    [right, top, Math.PI / 2, Math.PI],
    [right, bottom, Math.PI, Math.PI * 1.5],
    [left, bottom, Math.PI * 1.5, Math.PI * 2],
  ];
  for (const [x, y, start, end] of corners) {
    ctx.beginPath();
    ctx.arc(x, y, PITCH.cornerRadius, start, end);
    ctx.stroke();
  }

  // goal lines get a little extra light so the mouth reads at a glance
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 3;
  for (const dir of [1, -1]) {
    const x = dir === 1 ? right : left;
    ctx.beginPath();
    ctx.moveTo(x, cy - GOAL.halfMouth);
    ctx.lineTo(x, cy + GOAL.halfMouth);
    ctx.stroke();
  }
  ctx.restore();
}

/** One goal: net mesh with a slight sag, side netting, posts and a warm glow inside. */
function drawGoal(ctx, side) {
  const dir = side === 'left' ? -1 : 1;
  const lineX = side === 'left' ? PITCH.x : PITCH.x + PITCH.width;
  const backX = lineX + dir * GOAL.depth;
  const topY = PITCH.centreY - GOAL.halfMouth;
  const bottomY = PITCH.centreY + GOAL.halfMouth;
  const x0 = Math.min(lineX, backX);
  const x1 = Math.max(lineX, backX);

  ctx.save();

  // glow inside the goal mouth
  const glow = ctx.createLinearGradient(lineX, 0, backX, 0);
  glow.addColorStop(0, 'rgba(255,240,190,0.20)');
  glow.addColorStop(1, 'rgba(255,240,190,0.02)');
  ctx.fillStyle = glow;
  ctx.fillRect(x0, topY, x1 - x0, bottomY - topY);

  // net backing
  ctx.fillStyle = 'rgba(6,12,18,0.55)';
  ctx.fillRect(x0, topY, x1 - x0, bottomY - topY);

  // mesh: vertical and horizontal threads, bowed toward the middle of the net
  ctx.strokeStyle = 'rgba(232,242,252,0.55)';
  ctx.lineWidth = 1;
  for (let y = topY + 4; y < bottomY; y += 4.5) {
    const bow = Math.sin(((y - topY) / (bottomY - topY)) * Math.PI) * dir * 1.4;
    ctx.beginPath();
    ctx.moveTo(lineX, y);
    ctx.quadraticCurveTo((lineX + backX) / 2 + bow, y, backX, y);
    ctx.stroke();
  }
  for (let x = lineX + dir * 4; Math.abs(x - lineX) < GOAL.depth; x += dir * 4) {
    ctx.beginPath();
    ctx.moveTo(x, topY);
    ctx.lineTo(x, bottomY);
    ctx.stroke();
  }

  // side netting, read as short diagonals
  ctx.strokeStyle = 'rgba(225,238,248,0.34)';
  for (let i = 0; i < 6; i += 1) {
    const t = i / 6;
    const yTop = topY + t * 8;
    const yBottom = bottomY - t * 8;
    ctx.beginPath();
    ctx.moveTo(lineX, yTop);
    ctx.lineTo(backX, topY + 4 + t * 6);
    ctx.moveTo(lineX, yBottom);
    ctx.lineTo(backX, bottomY - 4 - t * 6);
    ctx.stroke();
  }

  // the frame: back bar, posts and their shadows
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 3;
  ctx.shadowOffsetY = 2;
  ctx.strokeStyle = COLORS.post;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(backX, topY);
  ctx.lineTo(backX, bottomY);
  ctx.stroke();
  ctx.shadowColor = 'transparent';

  for (const y of [topY, bottomY]) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.arc(lineX + 1, y + 2, GOAL.postRadius + 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = COLORS.post;
    ctx.beginPath();
    ctx.arc(lineX, y, GOAL.postRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(lineX - 1, y - 1, GOAL.postRadius * 0.45, 0, Math.PI * 2);
    ctx.fill();
  }

  // goal line glow strip on the turf
  const strip = ctx.createLinearGradient(lineX, 0, lineX + dir * 14, 0);
  strip.addColorStop(0, 'rgba(255,240,190,0.22)');
  strip.addColorStop(1, 'rgba(255,240,190,0)');
  ctx.fillStyle = strip;
  ctx.fillRect(dir === 1 ? lineX : lineX - 14, topY - 10, 14, bottomY - topY + 20);

  ctx.restore();
}

/** Draws the still stadium and returns the canvas plus the bands the crowd-wave effect uses. */
export function createPitchArt() {
  const canvas = document.createElement('canvas');
  canvas.width = VIEW.width;
  canvas.height = VIEW.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is unavailable in this browser');

  ctx.fillStyle = COLORS.night;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);

  drawStands(ctx);
  drawGrass(ctx);
  drawMarkings(ctx);
  drawGoal(ctx, 'left');
  drawGoal(ctx, 'right');
  drawAdBoards(ctx);

  // a soft dark rim so the eye settles on the pitch
  const rim = ctx.createRadialGradient(VIEW.width / 2, VIEW.height / 2, 300, VIEW.width / 2, VIEW.height / 2, 760);
  rim.addColorStop(0, 'rgba(0,0,0,0)');
  rim.addColorStop(0.72, 'rgba(0,0,0,0.18)');
  rim.addColorStop(1, 'rgba(0,0,0,0.62)');
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);

  return { canvas, stands: STAND };
}

/**
 * The moving part of the stadium: a crowd wave rolling around the top tier, raised arms when the
 * noise peaks, and a faint shimmer from the floodlights.
 */
export function drawStadiumLife(ctx, time, intensity) {
  const wave = clamp(intensity, 0, 1);
  if (wave > 0.01) {
    const phase = (time * 0.55) % 1;
    const centre = -120 + phase * (VIEW.width + 240);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const glow = ctx.createRadialGradient(centre, 30, 4, centre, 30, 210);
    glow.addColorStop(0, `rgba(220,245,255,${0.10 * wave})`);
    glow.addColorStop(0.5, `rgba(190,230,255,${0.05 * wave})`);
    glow.addColorStop(1, 'rgba(190,230,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, VIEW.width, 74);
    // raised arms: little bright strokes punching up from the front rows
    ctx.strokeStyle = `rgba(255,240,200,${0.35 * wave})`;
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 48; i += 1) {
      const x = (i * 37 + 19) % VIEW.width;
      const bob = Math.sin(time * 7 + i * 1.7) * 4;
      const baseY = 46 + (i % 3) * 5 + bob * 0.4;
      ctx.beginPath();
      ctx.moveTo(x, baseY);
      ctx.lineTo(x + (i % 2 === 0 ? 2 : -2), baseY - 8 - bob);
      ctx.stroke();
    }
    ctx.restore();
  }

  // floodlight bloom: four soft cones standing over the corners
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const shimmer = 0.03 + 0.012 * Math.sin(time * 1.3);
  for (const [x, y] of [
    [44, 10],
    [1236, 10],
    [44, 706],
    [1236, 706],
  ]) {
    const cone = ctx.createRadialGradient(x, y, 2, x, y, 320);
    cone.addColorStop(0, `rgba(220,245,255,${shimmer})`);
    cone.addColorStop(1, 'rgba(220,245,255,0)');
    ctx.fillStyle = cone;
    ctx.fillRect(x - 320, y - 320, 640, 640);
  }
  ctx.restore();
}
