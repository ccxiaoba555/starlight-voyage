// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between screens the world itself
// implies: title, play, star map, docked, paused, game over and victory.
//
// ?seed=N fixes the galaxy. ?shot=start|play|map|end (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady
// for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_BUY, EVENT_CONTRACT, EVENT_DISCOVERY, EVENT_DOCK, EVENT_HIT, EVENT_JUMP, EVENT_MINE, EVENT_OVER, EVENT_PIRATE_DOWN, EVENT_SCAN, EVENT_SELL, EVENT_SHOOT, EVENT_WIN } from './world.js';
import { ACTION_MUTE, ACTION_PAUSE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_DOCKED, SCREEN_MAP, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WON } from './render.js';
import { stageShot } from './shots.js';
import { makeNebulae, makeStarfield } from './galaxy.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(seed);
const renderer = createRenderer(canvas);
const audio = createAudio();

// Backdrop art belongs to the world state so the title and the game share it.
const backdropRandom = createRandom(seed ^ 0x51ab);
world.state.starfield = makeStarfield(backdropRandom, 170);
world.state.nebulae = makeNebulae(backdropRandom, 4);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    const view = viewFor(world.state, scene.screen, false);
    renderer.draw(world.state, view, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

/** The view the renderer needs for a screen: live thrust, menu data, map data. */
function viewFor(state, screen, thrusting) {
  return {
    screen,
    thrust: thrusting,
    dockItems: screen === SCREEN_DOCKED ? world.dockMenu() : null,
    dockSelection: state.dockSelection,
    mapOptions: screen === SCREEN_MAP ? world.jumpOptions() : null,
  };
}

/** Which screen the world is on right now. */
function screenFor(state, started, paused) {
  if (!started) return SCREEN_TITLE;
  if (state.outcome) return state.outcome.kind === 'won' ? SCREEN_WON : SCREEN_OVER;
  if (state.docked) return SCREEN_DOCKED;
  if (state.mapOpen) return SCREEN_MAP;
  if (paused) return SCREEN_PAUSED;
  return SCREEN_PLAY;
}

function runGame() {
  const input = createInput(canvas);
  let started = false;
  let paused = false;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let lastClickAt = 0;

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    // The backdrop is rebuilt on reset's fresh state.
    world.state.starfield = makeStarfield(createRandom(seed ^ 0x51ab), 170);
    world.state.nebulae = makeNebulae(createRandom(seed ^ 0x51ab), 4);
    started = true;
    paused = false;
    accumulator = 0;
    announce('Playing. Mine ore, chart systems, reach the Beacon.');
  }

  function handleSounds(events) {
    if (events & EVENT_SHOOT) audio.shoot();
    if (events & EVENT_HIT) audio.hit();
    if (events & EVENT_MINE) audio.mine();
    if (events & EVENT_DOCK) audio.dock();
    if (events & EVENT_JUMP) audio.jump();
    if (events & (EVENT_DISCOVERY | EVENT_SCAN)) audio.discovery();
    if (events & (EVENT_BUY | EVENT_SELL | EVENT_CONTRACT)) audio.buy();
    if (events & EVENT_PIRATE_DOWN) audio.pirateDown();
    if (events & EVENT_WIN) audio.win();
  }

  function handleClick(inputState) {
    // In the star map, a click on a system jumps there; a click elsewhere closes nothing.
    if (!world.state.mapOpen) return;
    const click = input.lastClick();
    if (click.at <= lastClickAt) return;
    lastClickAt = click.at;
    const field = renderer.screenToField(click.x, click.y);
    const system = renderer.mapSystemAt(field.x, field.y, world.state);
    if (!system || system.id === world.state.systemIndex) return;
    const result = world.jumpTo(system.id);
    if (result.ok) {
      audio.jump();
      announce(`Jumped to ${world.currentSystem().name}.`);
    } else {
      announce(`Cannot jump to ${system.name}: ${result.reason}.`);
    }
    inputState.confirm = false; // the click already acted; don't double-jump
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const frameDt = Math.min((now - last) / 1000, MAX_FRAME);
    accumulator += frameDt;
    last = now;

    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    const inputState = input.read();
    if (inputState.confirm || inputState.thrust || inputState.fire || inputState.mine) audio.unlock();
    if (actions & ACTION_PAUSE) {
      if (started && !world.state.outcome && !world.state.docked && !world.state.mapOpen) {
        paused = !paused;
        announce(paused ? 'Paused.' : 'Playing.');
      } else if (world.state.mapOpen) {
        world.state.mapOpen = false;
      }
    }
    handleClick(inputState);

    const screen = screenFor(world.state, started, paused);
    if (screen === SCREEN_TITLE) {
      // The title's starfield twinkles on world time; advance it without
      // stepping the rules (no oxygen drain while nobody is playing).
      world.state.time += frameDt;
      if (inputState.confirm) startGame();
    } else if (screen === SCREEN_OVER || screen === SCREEN_WON) {
      if (inputState.confirm) {
        if (world.state.outcome) {
          const finalScore = world.state.outcome.score;
          if (finalScore > best) {
            best = finalScore;
            saveBest(best);
          }
        }
        startGame();
      }
    } else if (!paused) {
      while (accumulator >= STEP) {
        const events = world.step(STEP, inputState);
        handleSounds(events);
        accumulator -= STEP;
        // One-shot flags belong to the first step only.
        inputState.action = false;
        inputState.confirm = false;
        inputState.menuUp = false;
        inputState.menuDown = false;
        inputState.mapToggle = false;
        if (world.state.outcome) break;
      }
    } else {
      accumulator = 0;
    }

    const nextScreen = screenFor(world.state, started, paused);
    renderer.draw(world.state, viewFor(world.state, nextScreen, inputState.thrust), best);
  }

  // Leaving the tab pauses a running game rather than letting oxygen drain unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && started && !world.state.outcome && !world.state.docked && !world.state.mapOpen) {
      paused = true;
      announce('Paused.');
    }
  });

  // Live-test and debugging handle: the state, the world and a way to start.
  window.__voyage = {
    world,
    state: world.state,
    input,
    start: startGame,
    screen: () => screenFor(world.state, started, paused),
  };

  announce('Starlight Voyage. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
