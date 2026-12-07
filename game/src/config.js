// Night League — Soccer. Every tuning number, colour and name lives here: the pitch geometry,
// the two squads and their kits, the match rules and clock scale, and the physics of players and
// ball. The game draws into a fixed 1280 x 720 canvas which the page scales to the window, so all
// distances below are canvas pixels (one metre of a real pitch is roughly 9.5 px).

/** One simulation tick: sixty a second, whatever the display's refresh rate. */
export const STEP = 1 / 60;

export const VIEW = { width: 1280, height: 720 };

/**
 * The playing field, in canvas pixels. The touchlines are the rectangle x..x+width, y..y+height;
 * a grass run-off of PITCH.runoff surrounds them, and the goals stand in that run-off.
 */
export const PITCH = {
  x: 142,
  y: 102,
  width: 996,
  height: 564,
  centreX: 640,
  centreY: 384,
  runoff: 26,
  penaltyDepth: 154,
  penaltyHalf: 190,
  sixDepth: 54,
  sixHalf: 96,
  centreRadius: 84,
  penaltySpot: 104,
  arcRadius: 84,
  cornerRadius: 12,
};

/** Goal mouth, net depth, post thickness and the height (in ball z units) of the crossbar. */
export const GOAL = {
  mouth: 78,
  halfMouth: 39,
  depth: 28,
  postRadius: 4,
  crossbar: 52,
  netRows: 7,
};

/** The 4-3-3 both teams start from: nx runs from a team's own goal (0) to the other (1). */
export const FORMATION = [
  { role: 'GK', nx: 0.045, ny: 0.5 },
  { role: 'LB', nx: 0.175, ny: 0.14 },
  { role: 'CB', nx: 0.145, ny: 0.38 },
  { role: 'CB', nx: 0.145, ny: 0.62 },
  { role: 'RB', nx: 0.175, ny: 0.86 },
  { role: 'CM', nx: 0.31, ny: 0.28 },
  { role: 'DM', nx: 0.27, ny: 0.5 },
  { role: 'CM', nx: 0.31, ny: 0.72 },
  { role: 'LW', nx: 0.45, ny: 0.16 },
  { role: 'ST', nx: 0.47, ny: 0.5 },
  { role: 'RW', nx: 0.45, ny: 0.84 },
];

/**
 * The two clubs. `attack` is the direction they score in (home shoots to the right); the squad is
 * listed in FORMATION order and each shirt keeps its number, name and role all match.
 */
export const TEAMS = [
  {
    id: 'northside',
    name: 'Northside FC',
    short: 'NOR',
    nickname: 'The Night Owls',
    attack: 1,
    kit: {
      shirt: '#eef4f8',
      shirtDark: '#c9d6e2',
      shorts: '#16325f',
      trim: '#2fd6c3',
      number: '#142c53',
      gk: '#c6ff45',
      gkNumber: '#26400d',
    },
    squad: [
      { number: 1, name: 'P. Halloran', role: 'GK' },
      { number: 3, name: 'T. Mensah', role: 'LB' },
      { number: 5, name: 'R. Kovac', role: 'CB' },
      { number: 4, name: 'D. Osei', role: 'CB' },
      { number: 2, name: 'J. Lindqvist', role: 'RB' },
      { number: 8, name: 'M. Ferreira', role: 'CM' },
      { number: 6, name: 'S. Aydin', role: 'DM' },
      { number: 10, name: 'L. Moreau', role: 'CM' },
      { number: 11, name: 'K. Nakamura', role: 'LW' },
      { number: 9, name: 'A. Whitlock', role: 'ST' },
      { number: 7, name: 'C. Duarte', role: 'RW' },
    ],
  },
  {
    id: 'riverside',
    name: 'Riverside United',
    short: 'RIV',
    nickname: 'The Dockers',
    attack: -1,
    kit: {
      shirt: '#d8433c',
      shirtDark: '#a52d2a',
      shorts: '#f2e7d5',
      trim: '#ffcf6a',
      number: '#fff4e6',
      gk: '#b58bff',
      gkNumber: '#2a1548',
    },
    squad: [
      { number: 1, name: 'B. Novak', role: 'GK' },
      { number: 3, name: 'E. Sorensen', role: 'LB' },
      { number: 5, name: 'M. Diallo', role: 'CB' },
      { number: 4, name: 'P. Vasquez', role: 'CB' },
      { number: 2, name: 'H. Ibrahim', role: 'RB' },
      { number: 8, name: 'F. Rossi', role: 'CM' },
      { number: 6, name: 'T. Kobayashi', role: 'DM' },
      { number: 10, name: 'O. Adeyemi', role: 'CM' },
      { number: 11, name: 'J. Mbeki', role: 'LW' },
      { number: 9, name: 'V. Petrov', role: 'ST' },
      { number: 7, name: 'N. Haddad', role: 'RW' },
    ],
  },
];

/**
 * Match rules: ninety minutes at eighteen match seconds a real second, so a full game is five
 * real minutes, half time at 45:00.
 */
export const MATCH = {
  clockScale: 18,
  halfLength: 45 * 60,
  fullTime: 90 * 60,
  kickoffPause: 1.3,
  restartPause: 0.75,
  halftimePause: 2.8,
  celebration: 3.8,
  maxFrame: 0.2,
};

/** Movement, stamina and control of an outfield player. Speeds are pixels per second. */
export const PLAYER = {
  radius: 10,
  walk: 142,
  sprint: 212,
  accel: 8.5,
  turn: 9,
  staminaDrain: 0.062,
  staminaRecover: 0.1,
  tiredFloor: 0.62,
  controlRadius: 14,
  kickCooldown: 0.3,
  gkReach: 26,
  gkDiveReach: 35,
};

/** Ball physics: rolling drag, gravity for lofted balls, bounce and the trail memory. */
export const BALL = {
  radius: 7,
  drag: 0.92,
  gravity: 820,
  bounce: 0.52,
  maxSpeed: 940,
  trail: 20,
  trailEvery: 2,
  controlHeight: 20,
  shotSpeed: 430,
};

export const COLORS = {
  night: '#040a10',
  skyGlow: '#0e2230',
  stand: '#0a141f',
  standRiser: '#101d2b',
  standFence: '#16283a',
  grassA: '#1b5e35',
  grassB: '#15502c',
  grassC: '#0f4526',
  grassEdge: '#0b3a20',
  line: '#f2f7f3',
  lineSoft: 'rgba(242,247,243,0.55)',
  white: '#f5f8fb',
  text: '#f2f6fb',
  muted: '#93a6b8',
  dim: '#5d7183',
  gold: '#ffd15c',
  cyan: '#57e2d1',
  panel: 'rgba(6,13,21,0.88)',
  panelLight: 'rgba(14,26,38,0.9)',
  border: 'rgba(255,255,255,0.16)',
  ball: '#f8f8f2',
  ballDark: '#20272f',
  post: '#ffffff',
  net: 'rgba(228,240,250,0.45)',
  goalGlow: 'rgba(255,225,140,0.35)',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", sans-serif';

/** Confetti colours for celebrations and the final whistle. */
export const CONFETTI = ['#ffd15c', '#57e2d1', '#ff6b6b', '#f5f8fb', '#7ea6ff', '#b9ff6b'];
