// Keyboard and pointer input. Held keys give a flight direction; one-shot
// presses (dock, fire is held, menu moves, map) are queued as flags and taken
// once by the loop, so a press between two frames is never lost or counted twice.
//
// The loop reads a fresh input object every step:
//   { rotate, thrust, brake, fire, mine, action, confirm, menuUp, menuDown, mapToggle }
// One-shot flags live on that object for one step only; main.js builds it from
// the held state plus the queued presses.
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const FIRE = new Set(['Space']);
const MINE = new Set(['KeyE']);
const CONFIRM = new Set(['Enter']);
const MAP = new Set(['KeyM', 'Tab']);
const PAUSE = new Set(['KeyP', 'Escape']);
const MUTE = new Set(['KeyN']);

export const ACTION_PAUSE = 1;
export const ACTION_MUTE = 2;

export function createInput(canvas) {
  const held = {
    left: false, right: false, up: false, down: false,
    fire: false, mine: false,
  };
  let actions = 0; // one-shot ACTION_* flags (pause, mute)
  let pressed = {
    action: false, confirm: false, menuUp: false, menuDown: false, mapToggle: false,
  };

  window.addEventListener('keydown', (event) => {
    if (event.repeat) {
      if (LEFT.has(event.code) || RIGHT.has(event.code) || UP.has(event.code) || DOWN.has(event.code)) event.preventDefault();
      return;
    }
    if (LEFT.has(event.code)) { held.left = true; event.preventDefault(); }
    else if (RIGHT.has(event.code)) { held.right = true; event.preventDefault(); }
    else if (UP.has(event.code)) { held.up = true; pressed.menuUp = true; event.preventDefault(); }
    else if (DOWN.has(event.code)) { held.down = true; pressed.menuDown = true; event.preventDefault(); }
    else if (FIRE.has(event.code)) { held.fire = true; event.preventDefault(); }
    else if (MINE.has(event.code)) { held.mine = true; pressed.action = true; event.preventDefault(); }
    else if (CONFIRM.has(event.code)) { pressed.confirm = true; event.preventDefault(); }
    else if (MAP.has(event.code)) { pressed.mapToggle = true; event.preventDefault(); }
    else if (PAUSE.has(event.code)) { actions |= ACTION_PAUSE; event.preventDefault(); }
    else if (MUTE.has(event.code)) { actions |= ACTION_MUTE; }
    else return;
  });
  window.addEventListener('keyup', (event) => {
    if (LEFT.has(event.code)) held.left = false;
    else if (RIGHT.has(event.code)) held.right = false;
    else if (UP.has(event.code)) held.up = false;
    else if (DOWN.has(event.code)) held.down = false;
    else if (FIRE.has(event.code)) held.fire = false;
    else if (MINE.has(event.code)) held.mine = false;
  });
  window.addEventListener('blur', () => {
    held.left = held.right = held.up = held.down = held.fire = held.mine = false;
  });
  // Clicking the canvas is the same as pressing Enter (start / confirm).
  canvas.addEventListener('pointerdown', (event) => {
    pressed.confirm = true;
    // Remember where, so the star map can take a click to jump.
    lastClick.x = event.clientX;
    lastClick.y = event.clientY;
    lastClick.at = performance.now();
  });

  const lastClick = { x: 0, y: 0, at: 0 };

  return {
    /** The input object for this step; one-shot flags are cleared by reading. */
    read() {
      const out = {
        rotate: (held.right ? 1 : 0) - (held.left ? 1 : 0),
        thrust: held.up,
        brake: held.down,
        fire: held.fire,
        mine: held.mine,
        action: pressed.action,
        confirm: pressed.confirm,
        menuUp: pressed.menuUp,
        menuDown: pressed.menuDown,
        mapToggle: pressed.mapToggle,
      };
      pressed = { action: false, confirm: false, menuUp: false, menuDown: false, mapToggle: false };
      return out;
    },
    /** Queue a one-shot press from outside the keyboard (used by tests). */
    press(name) {
      if (name === 'action') pressed.action = true;
      else if (name === 'confirm') pressed.confirm = true;
      else if (name === 'menuUp') pressed.menuUp = true;
      else if (name === 'menuDown') pressed.menuDown = true;
      else if (name === 'mapToggle') pressed.mapToggle = true;
    },
    /** Hold a key down from outside the keyboard (used by tests). */
    hold(name, down) {
      if (name in held) held[name] = down;
    },
    /** ACTION_* flags since the last call. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** The most recent canvas click, for the star map. */
    lastClick() {
      return lastClick;
    },
  };
}
