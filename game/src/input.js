// Keyboard and mouse for one footballer. Keys are mapped to actions (move, sprint, pass, shoot,
// switch, pause, confirm) and the module keeps three sets: what is held now, and the presses and
// releases that happened since the last frame, so a tap between two frames is never lost and is
// only acted on once. The pointer is converted into the game's 1280x720 coordinates.

import { VIEW } from './config.js';

const BINDINGS = {
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  pass: ['Space'],
  shoot: ['KeyJ'],
  switch: ['KeyQ'],
  pause: ['KeyP', 'Escape'],
  confirm: ['Enter'],
};

const CODE_TO_ACTION = new Map();
for (const [action, codes] of Object.entries(BINDINGS)) {
  for (const code of codes) CODE_TO_ACTION.set(code, action);
}

/** Codes whose browser default (scrolling, quick-find) would fight the game. */
const SWALLOW = new Set(['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Tab']);

export function createInput(canvas) {
  const held = new Set();
  const pressed = new Set();
  const released = new Set();
  const pointer = { x: VIEW.width / 2, y: VIEW.height / 2, down: false, used: false };
  let firstGesture = null;

  function press(action) {
    if (!action || held.has(action)) return;
    held.add(action);
    pressed.add(action);
  }

  function release(action) {
    if (!action || !held.has(action)) return;
    held.delete(action);
    released.add(action);
  }

  function toWorld(event) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * VIEW.width;
    pointer.y = ((event.clientY - rect.top) / rect.height) * VIEW.height;
    pointer.used = true;
  }

  window.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const action = CODE_TO_ACTION.get(event.code);
    if (!action) return;
    if (!event.repeat) press(action);
    if (SWALLOW.has(event.code)) event.preventDefault();
    if (firstGesture) {
      firstGesture();
      firstGesture = null;
    }
  });

  window.addEventListener('keyup', (event) => {
    const action = CODE_TO_ACTION.get(event.code);
    if (action) release(action);
    if (SWALLOW.has(event.code)) event.preventDefault();
  });

  // A key let go while the window is hidden never sends keyup: drop everything.
  window.addEventListener('blur', () => {
    for (const action of [...held]) release(action);
    pointer.down = false;
  });

  canvas.addEventListener('pointermove', (event) => {
    toWorld(event);
  });

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    toWorld(event);
    pointer.down = true;
    press('shoot');
    press('confirm');
    canvas.focus();
    if (firstGesture) {
      firstGesture();
      firstGesture = null;
    }
  });

  window.addEventListener('pointerup', (event) => {
    if (event.button !== 0) return;
    pointer.down = false;
    release('shoot');
  });

  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    isDown(action) {
      return held.has(action);
    },
    wasPressed(action) {
      return pressed.has(action);
    },
    wasReleased(action) {
      return released.has(action);
    },
    /** -1..1 across the pitch, from the arrow keys or WASD. */
    axisX() {
      return (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0);
    },
    axisY() {
      return (held.has('down') ? 1 : 0) - (held.has('up') ? 1 : 0);
    },
    pointer,
    /** Called once, on the first key or click, so sound may start (browsers require a gesture). */
    onFirstGesture(callback) {
      firstGesture = callback;
    },
    /** Drops the one-frame press and release edges; the loop calls it after its fixed steps. */
    endFrame() {
      pressed.clear();
      released.clear();
    },
  };
}
