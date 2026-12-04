// The screenshot scenes behind ?shot=start|play|map|end. Each one plays the real
// rules forward from a fresh world for a fixed time, steered by a simple
// autopilot (turn toward the target, thrust when lined up, brake inside the
// stopping distance), so the frame is what a real game looks like and the same
// seed always gives the same frame. The end scene fast-forwards to a late-game
// state (see world.fastForwardToEndgame) and then flies the real rules to the
// Beacon and docks, so the victory frame is a real win.
import { SHIP, STEP } from './config.js';
import { SCREEN_MAP, SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WON } from './render.js';

const START_SECONDS = 5;
const PLAY_SECONDS = 45;
const MAP_SECONDS = 22;
const END_LIMIT_SECONDS = 240;

const EMPTY = {
  rotate: 0, thrust: false, brake: false, fire: false, mine: false,
  action: false, confirm: false, menuUp: false, menuDown: false, mapToggle: false,
};

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Steer toward (tx, ty) and stop near it: rotate, thrust, brake. */
function seekInput(state, tx, ty, arrive) {
  const ship = state.ship;
  const dx = tx - ship.x;
  const dy = ty - ship.y;
  const dist = Math.hypot(dx, dy);
  const desired = Math.atan2(dy, dx);
  const diff = angleDiff(desired, ship.angle);
  const speed = Math.hypot(ship.vx, ship.vy);
  const input = { ...EMPTY };
  if (diff > 0.12) input.rotate = 1;
  else if (diff < -0.12) input.rotate = -1;
  const stopDist = (speed * speed) / 500 + 20;
  if (dist > arrive) {
    if (Math.abs(diff) < 0.6) {
      if (dist < stopDist && speed > 60) input.brake = true;
      else input.thrust = true;
    }
  } else if (speed > 40) {
    input.brake = true;
  }
  return input;
}

/** The nearest asteroid that still holds ore. */
function nearestRock(state) {
  const ship = state.ship;
  let best = null;
  let bestDist = Infinity;
  for (const rock of state.asteroids) {
    if (rock.ore <= 0) continue;
    const dist = Math.hypot(ship.x - rock.x, ship.y - rock.y);
    if (dist < bestDist) { best = rock; bestDist = dist; }
  }
  return best;
}

/** The station planet of the current system. */
function stationPlanet(state) {
  return state.galaxy[state.systemIndex].planets.find((p) => p.hasStation) || null;
}

function mineStep(state, world) {
  const rock = nearestRock(state);
  if (!rock) return { ...EMPTY };
  const dist = Math.hypot(state.ship.x - rock.x, state.ship.y - rock.y);
  const speed = Math.hypot(state.ship.vx, state.ship.vy);
  if (dist < SHIP.mineRange && speed < SHIP.mineSpeed) {
    const input = seekInput(state, rock.x, rock.y, 60);
    input.mine = true;
    return input;
  }
  return seekInput(state, rock.x, rock.y, 70);
}

/**
 * Set `world` to the named scene (start, play, map or end; any other name is
 * start) and return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  const state = world.state;
  world.reset();
  if (name !== 'play' && name !== 'map' && name !== 'end') {
    for (let i = 0; i < START_SECONDS / STEP; i += 1) world.step(STEP, { ...EMPTY });
    return { screen: SCREEN_TITLE, best: 0 };
  }

  if (name === 'end') {
    world.fastForwardToEndgame();
    const beacon = stationPlanet(state);
    for (let i = 0; i < END_LIMIT_SECONDS / STEP; i += 1) {
      if (state.outcome) break;
      if (state.docked) break;
      const dist = Math.hypot(state.ship.x - beacon.x, state.ship.y - beacon.y);
      const speed = Math.hypot(state.ship.vx, state.ship.vy);
      const input = seekInput(state, beacon.x, beacon.y, beacon.radius + 30);
      if (dist < beacon.radius + SHIP.dockRange && speed < SHIP.dockSpeed) input.action = true;
      world.step(STEP, input);
    }
    const won = state.outcome && state.outcome.kind === 'won';
    return { screen: won ? SCREEN_WON : state.outcome ? SCREEN_OVER : SCREEN_PLAY, best: world.score() };
  }

  // play and map: mine two rocks, then drift to the station planet.
  const limit = name === 'map' ? MAP_SECONDS : PLAY_SECONDS;
  for (let i = 0; i < limit / STEP; i += 1) {
    if (state.outcome) break;
    let input;
    const station = stationPlanet(state);
    if (state.mined < 8) {
      input = mineStep(state, world);
    } else if (station) {
      input = seekInput(state, station.x, station.y, station.radius + 130);
    } else {
      input = { ...EMPTY };
    }
    world.step(STEP, input);
  }
  if (name === 'map') {
    state.mapOpen = true;
    return { screen: SCREEN_MAP, best: world.score() };
  }
  return { screen: SCREEN_PLAY, best: world.score() };
}
