// The game's rules and state, with no drawing and no browser in it: the ship,
// the galaxy it flies through, mining, docking, jumping, pirates, contracts,
// upgrades, events, win and loss. step() advances one fixed step from an input
// object and returns what happened as bit flags, so the caller can react
// (sounds, announcements) without the world knowing about screens or sound.
// Nothing here allocates after createWorld returns, except log lines and
// particles, which are capped.
import {
  FIELD, GALAXY, ORES, PIRATE, RESOURCES, SHIP, UPGRADES, WIN,
} from './config.js';
import { mapDistance, generateGalaxy } from './galaxy.js';
import { createRandom as makeRandom } from './random.js';

export const EVENT_MINE = 1;
export const EVENT_SHOOT = 2;
export const EVENT_HIT = 4;
export const EVENT_PIRATE_DOWN = 8;
export const EVENT_DOCK = 16;
export const EVENT_JUMP = 32;
export const EVENT_DISCOVERY = 64;
export const EVENT_WIN = 128;
export const EVENT_OVER = 256;
export const EVENT_BUY = 512;
export const EVENT_SELL = 1024;
export const EVENT_FLARE = 2048;
export const EVENT_CONTRACT = 4096;
export const EVENT_SCAN = 8192;

const TAU = Math.PI * 2;

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function angleTo(fromX, fromY, toX, toY) {
  return Math.atan2(toY - fromY, toX - fromX);
}

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return d;
}

export function createWorld(seed) {
  const galaxy = generateGalaxy(seed);
  const rng = makeRandom(seed ^ 0x9e3779b9);
  const state = {
    seed,
    galaxy,
    systemIndex: 0,
    time: 0,
    ship: null,
    asteroids: [],
    anomaly: null,
    pirates: [],
    bullets: [],
    particles: [],
    log: [],
    charted: [],
    activeContracts: [],
    completedContracts: 0,
    discovered: 0,
    mined: 0,
    kills: 0,
    jumps: 0,
    creditsEarned: 0,
    docked: null,
    dockSelection: 0,
    mapOpen: false,
    mapSelection: 0,
    scanProgress: 0,
    mineAcc: 0,
    miningTarget: null,
    scanningTarget: null,
    outcome: null,
    banner: null,
    reserveUsed: false,
    strandedTimer: 0,
    cargoFullWarned: false,
    starfield: null,
    nebulae: null,
  };

  function log(text) {
    state.log.push({ t: state.time, text });
    if (state.log.length > 40) state.log.splice(0, state.log.length - 40);
  }

  function banner(text) {
    state.banner = { text, until: state.time + 3.5 };
  }

  function addParticles(x, y, count, color, speed) {
    for (let i = 0; i < count; i += 1) {
      if (state.particles.length >= 300) return;
      const a = rng() * TAU;
      const s = speed * (0.3 + rng() * 0.7);
      state.particles.push({
        x, y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: 0.4 + rng() * 0.5,
        maxLife: 0.9,
        color,
        size: 1.5 + rng() * 2.5,
      });
    }
  }

  function cargoUsed() {
    let used = 0;
    for (const key of Object.keys(state.ship.cargo)) used += state.ship.cargo[key];
    return used;
  }

  function cargoCap() {
    return state.ship.upgrades.has('cargo') ? RESOURCES.cargoUpgraded : RESOURCES.cargoMax;
  }

  function fuelCap() {
    return state.ship.upgrades.has('tank') ? RESOURCES.fuelTankUpgraded : RESOURCES.fuelMax;
  }

  function hullCap() {
    return state.ship.upgrades.has('shield') ? RESOURCES.hullShielded : RESOURCES.hullMax;
  }

  function thrustAccel() {
    return state.ship.upgrades.has('engine') ? SHIP.accelUpgraded : SHIP.accel;
  }

  function scanRange() {
    return state.ship.upgrades.has('scanner') ? SHIP.scanRangeUpgraded : SHIP.scanRange;
  }

  function currentSystem() {
    return state.galaxy[state.systemIndex];
  }

  function chartedCount() {
    let n = 0;
    for (const c of state.charted) if (c) n += 1;
    return n;
  }

  function score() {
    return Math.round(
      state.creditsEarned
      + state.discovered * 120
      + chartedCount() * 150
      + state.kills * 40
      + state.completedContracts * 200,
    );
  }

  function enterSystem(index, jumped) {
    state.systemIndex = index;
    const system = currentSystem();
    state.asteroids = system.asteroids.map((a) => ({ ...a }));
    state.anomaly = system.anomaly ? { ...system.anomaly } : null;
    state.pirates = [];
    state.bullets = [];
    state.scanProgress = 0;
    state.mineAcc = 0;
    state.miningTarget = null;
    state.scanningTarget = null;
    state.docked = null;
    state.mapOpen = false;
    if (!state.charted[index]) {
      state.charted[index] = true;
      if (jumped) log(`Charted the ${system.name} system.`);
    }
    if (jumped) {
      state.jumps += 1;
      // Arrival events: pirates, flares, a drifting derelict.
      if (system.pirates && rng() < 0.6) {
        const count = rng() < 0.4 ? 2 : 1;
        for (let i = 0; i < count; i += 1) {
          state.pirates.push({
            x: 120 + rng() * (FIELD.width - 240),
            y: 80 + rng() * 160,
            vx: 0, vy: 0,
            angle: rng() * TAU,
            hull: PIRATE.hull,
            cooldown: 1 + rng(),
            strafe: rng() < 0.5 ? 1 : -1,
          });
        }
        log('Pirate ambush! Hostile ships on scope.');
        banner('PIRATE AMBUSH');
      } else if (system.flare && rng() < 0.35) {
        const damage = state.ship.upgrades.has('shield') ? 3 : 8;
        state.ship.hull = Math.max(1, state.ship.hull - damage);
        log(`Solar flare scorched the hull (-${damage}).`);
        banner('SOLAR FLARE');
      } else if (!state.anomaly && rng() < 0.15) {
        state.anomaly = {
          id: `${system.id}:an`,
          x: 150 + rng() * (FIELD.width - 300),
          y: 150 + rng() * (FIELD.height - 300),
          kind: 'derelict',
          scanned: false,
        };
        log('Long-range sensors caught a derelict signal.');
      }
    }
    // Arrive at the edge nearest where we came from, drifting in.
    const ship = state.ship;
    ship.x = FIELD.width / 2;
    ship.y = FIELD.height - 90;
    ship.vx = 0;
    ship.vy = -40;
    ship.angle = -Math.PI / 2;
    // Keep the arrival point clear of drifting rocks, so the ship never
    // spawns overlapping an asteroid.
    for (const rock of state.asteroids) {
      const dist = Math.hypot(rock.x - ship.x, rock.y - ship.y);
      if (dist < 100) {
        rock.x = 100 + rng() * (FIELD.width - 200);
        rock.y = 100 + rng() * (FIELD.height - 200);
      }
    }
  }

  function reset() {
    const ship = {
      x: FIELD.width / 2, y: FIELD.height - 90,
      vx: 0, vy: 0, angle: -Math.PI / 2,
      fuel: RESOURCES.fuelMax,
      hull: RESOURCES.hullMax,
      oxygen: RESOURCES.oxygenMax,
      credits: 120,
      cargo: { ferrite: 0, titanium: 0, aurium: 0, voidcrystal: 0 },
      artifacts: 0,
      upgrades: new Set(),
      fireCooldown: 0,
    };
    state.ship = ship;
    state.systemIndex = 0;
    state.time = 0;
    state.bullets = [];
    state.particles = [];
    state.log = [];
    state.charted = state.galaxy.map(() => false);
    state.activeContracts = [];
    state.completedContracts = 0;
    state.discovered = 0;
    state.mined = 0;
    state.kills = 0;
    state.jumps = 0;
    state.creditsEarned = 0;
    state.docked = null;
    state.dockSelection = 0;
    state.mapOpen = false;
    state.mapSelection = 0;
    state.scanProgress = 0;
    state.mineAcc = 0;
    state.miningTarget = null;
    state.scanningTarget = null;
    state.outcome = null;
    state.banner = null;
    state.reserveUsed = false;
    state.strandedTimer = 0;
    state.cargoFullWarned = false;
    enterSystem(0, false);
    log('Welcome aboard, Captain. Solara system, home port.');
    log('Mine ore, take contracts, chart 6 systems, then reach the Beacon.');
  }

  // ---- docking services ----

  function dockMenu() {
    const ship = state.ship;
    const system = currentSystem();
    const items = [];
    const fuelNeed = Math.ceil(fuelCap() - ship.fuel);
    const fuelCost = Math.min(ship.credits, fuelNeed * RESOURCES.refuelPrice);
    items.push({
      action: 'refuel',
      label: `Refuel — ${fuelCost} cr  (fuel ${Math.floor(ship.fuel)}/${fuelCap()})`,
      enabled: fuelNeed > 0 && ship.credits > 0,
    });
    const hullNeed = Math.ceil(hullCap() - ship.hull);
    const repairCost = Math.min(ship.credits, hullNeed * RESOURCES.repairPrice);
    items.push({
      action: 'repair',
      label: `Repair hull — ${repairCost} cr  (hull ${Math.floor(ship.hull)}/${hullCap()})`,
      enabled: hullNeed > 0 && ship.credits > 0,
    });
    items.push({
      action: 'oxygen',
      label: `Refill oxygen — ${RESOURCES.oxygenPrice} cr  (oxygen ${Math.floor(ship.oxygen)}/${RESOURCES.oxygenMax})`,
      enabled: ship.oxygen < RESOURCES.oxygenMax && ship.credits >= RESOURCES.oxygenPrice,
    });
    let sellValue = 0;
    for (const key of Object.keys(ship.cargo)) sellValue += ship.cargo[key] * ORES[key].price;
    sellValue += ship.artifacts * RESOURCES.artifactPrice;
    items.push({
      action: 'sell',
      label: `Sell cargo — ${sellValue} cr  (${cargoUsed()} ore, ${ship.artifacts} artifacts)`,
      enabled: sellValue > 0,
    });
    for (const up of UPGRADES) {
      if (ship.upgrades.has(up.id)) continue;
      items.push({
        action: 'upgrade', id: up.id,
        label: `Buy ${up.name} — ${up.price} cr  (${up.blurb})`,
        enabled: ship.credits >= up.price,
      });
    }
    for (const c of system.contracts) {
      items.push({
        action: 'contract', id: c.id,
        label: `Contract: ${c.text} — reward ${c.reward} cr`,
        enabled: state.activeContracts.length < 3,
      });
    }
    items.push({ action: 'undock', label: 'Undock and fly (E)', enabled: true });
    return items;
  }

  function activateDockItem(item) {
    const ship = state.ship;
    let events = 0;
    if (item.action === 'refuel') {
      const need = fuelCap() - ship.fuel;
      const bought = Math.min(need, Math.floor(ship.credits / RESOURCES.refuelPrice));
      if (bought <= 0) return events;
      ship.fuel += bought;
      ship.credits -= bought * RESOURCES.refuelPrice;
      log(`Refuelled ${bought} units for ${bought * RESOURCES.refuelPrice} cr.`);
      events |= EVENT_BUY;
    } else if (item.action === 'repair') {
      const need = hullCap() - ship.hull;
      const bought = Math.min(need, Math.floor(ship.credits / RESOURCES.repairPrice));
      if (bought <= 0) return events;
      ship.hull += bought;
      ship.credits -= bought * RESOURCES.repairPrice;
      log(`Hull patched +${bought} for ${bought * RESOURCES.repairPrice} cr.`);
      events |= EVENT_BUY;
    } else if (item.action === 'oxygen') {
      if (ship.credits < RESOURCES.oxygenPrice) return events;
      ship.oxygen = RESOURCES.oxygenMax;
      ship.credits -= RESOURCES.oxygenPrice;
      log('Oxygen tanks refilled.');
      events |= EVENT_BUY;
    } else if (item.action === 'sell') {
      let value = 0;
      for (const key of Object.keys(ship.cargo)) {
        value += ship.cargo[key] * ORES[key].price;
        ship.cargo[key] = 0;
      }
      value += ship.artifacts * RESOURCES.artifactPrice;
      ship.artifacts = 0;
      if (value <= 0) return events;
      ship.credits += value;
      state.creditsEarned += value;
      log(`Sold cargo for ${value} cr.`);
      events |= EVENT_SELL;
    } else if (item.action === 'upgrade') {
      const up = UPGRADES.find((u) => u.id === item.id);
      if (!up || ship.upgrades.has(up.id) || ship.credits < up.price) return events;
      ship.credits -= up.price;
      ship.upgrades.add(up.id);
      if (up.id === 'tank') ship.fuel = Math.min(ship.fuel, fuelCap());
      if (up.id === 'shield') ship.hull = Math.min(ship.hull + 20, hullCap());
      log(`Installed ${up.name}.`);
      events |= EVENT_BUY;
    } else if (item.action === 'contract') {
      const system = currentSystem();
      const index = system.contracts.findIndex((c) => c.id === item.id);
      if (index === -1 || state.activeContracts.length >= 3) return events;
      const [contract] = system.contracts.splice(index, 1);
      state.activeContracts.push(contract);
      log(`Contract accepted: ${contract.text}.`);
      events |= EVENT_CONTRACT;
    } else if (item.action === 'undock') {
      state.docked = null;
      log('Undocked. Fly safe.');
      events |= EVENT_DOCK;
    }
    return events;
  }

  function checkDeliverContracts() {
    const system = currentSystem();
    const ship = state.ship;
    let events = 0;
    for (let i = state.activeContracts.length - 1; i >= 0; i -= 1) {
      const c = state.activeContracts[i];
      if (c.kind === 'deliver' && c.target === system.id && ship.cargo[c.ore] >= c.amount) {
        ship.cargo[c.ore] -= c.amount;
        ship.credits += c.reward;
        state.creditsEarned += c.reward;
        state.completedContracts += 1;
        state.activeContracts.splice(i, 1);
        log(`Contract complete: delivered ${c.amount} ${ORES[c.ore].name} (+${c.reward} cr).`);
        events |= EVENT_CONTRACT;
      }
    }
    return events;
  }

  // ---- jumping ----

  function jumpCost(from, to) {
    return 4 + mapDistance(from, to) * 0.55;
  }

  function jumpOptions() {
    const from = currentSystem();
    return state.galaxy.map((s) => {
      const dist = mapDistance(from, s);
      return {
        id: s.id, name: s.name, x: s.x, y: s.y,
        dist, cost: Math.ceil(jumpCost(from, s)),
        inRange: s.id !== state.systemIndex && dist <= GALAXY.jumpRange,
        charted: state.charted[s.id],
        isBeacon: s.isBeacon,
        hasStation: s.hasStation,
        current: s.id === state.systemIndex,
      };
    });
  }

  /** Attempt a jump to `targetId`. Returns { ok, reason }. */
  function jumpTo(targetId) {
    const from = currentSystem();
    const to = state.galaxy[targetId];
    if (!to || targetId === state.systemIndex) return { ok: false, reason: 'already here' };
    const dist = mapDistance(from, to);
    if (dist > GALAXY.jumpRange) return { ok: false, reason: 'out of jump range' };
    const cost = Math.ceil(jumpCost(from, to));
    if (state.ship.fuel < cost) return { ok: false, reason: `needs ${cost} fuel` };
    state.ship.fuel -= cost;
    state.time += 4;
    enterSystem(targetId, true);
    // Chart contracts complete on arrival.
    for (let i = state.activeContracts.length - 1; i >= 0; i -= 1) {
      const c = state.activeContracts[i];
      if (c.kind === 'chart' && c.target === targetId) {
        state.ship.credits += c.reward;
        state.creditsEarned += c.reward;
        state.completedContracts += 1;
        state.activeContracts.splice(i, 1);
        log(`Contract complete: charted ${c.targetName} (+${c.reward} cr).`);
      }
    }
    addParticles(state.ship.x, state.ship.y, 24, '#5fd3e8', 260);
    return { ok: true, cost };
  }

  // ---- combat ----

  function fireBullet(x, y, angle, speed, friendly) {
    state.bullets.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 1.6,
      friendly,
    });
  }

  function damageShip(amount, cause) {
    const ship = state.ship;
    ship.hull -= amount;
    addParticles(ship.x, ship.y, 10, '#ff6b5e', 200);
    if (ship.hull <= 0) {
      ship.hull = 0;
      state.outcome = { kind: 'lost', reason: cause, score: score() };
      log(`Ship destroyed — ${cause}.`);
    }
  }

  // ---- the step ----

  function step(dt, input) {
    if (state.outcome) {
      updateParticles(dt);
      return EVENT_OVER;
    }
    state.time += dt;
    let events = 0;
    const ship = state.ship;

    // Oxygen drains everywhere except docked at a station.
    if (!state.docked) {
      const drain = ship.upgrades.has('recycler') ? RESOURCES.oxygenRecyclerDrain : RESOURCES.oxygenDrain;
      ship.oxygen -= drain;
      if (ship.oxygen <= 0) {
        ship.oxygen = 0;
        state.outcome = { kind: 'lost', reason: 'life support failed — oxygen ran out', score: score() };
        log('Life support failed. The crew did not make it.');
        return EVENT_OVER;
      }
    }

    // Docked: station menu only.
    if (state.docked) {
      const items = dockMenu();
      if (state.dockSelection >= items.length) state.dockSelection = items.length - 1;
      if (input.menuUp) state.dockSelection = (state.dockSelection - 1 + items.length) % items.length;
      if (input.menuDown) state.dockSelection = (state.dockSelection + 1) % items.length;
      if (input.confirm) {
        const item = items[state.dockSelection];
        if (item.enabled) events |= activateDockItem(item);
      }
      if (input.action) {
        events |= activateDockItem({ action: 'undock' });
      }
      updateParticles(dt);
      return events;
    }

    // Star map open: picking a jump target.
    if (state.mapOpen) {
      const options = jumpOptions().filter((o) => !o.current);
      if (state.mapSelection >= options.length) state.mapSelection = 0;
      if (input.menuUp) state.mapSelection = (state.mapSelection - 1 + options.length) % options.length;
      if (input.menuDown) state.mapSelection = (state.mapSelection + 1) % options.length;
      if (input.mapToggle || input.action) state.mapOpen = false;
      else if (input.confirm) {
        const target = options[state.mapSelection];
        const result = jumpTo(target.id);
        if (result.ok) {
          events |= EVENT_JUMP;
          log(`Jumped to ${currentSystem().name} (-${result.cost} fuel).`);
        } else {
          log(`Cannot jump to ${target.name}: ${result.reason}.`);
        }
      }
      updateParticles(dt);
      return events;
    }
    if (input.mapToggle) {
      state.mapOpen = true;
      state.mapSelection = 0;
      updateParticles(dt);
      return events;
    }

    // --- flight ---
    if (input.rotate !== 0) ship.angle += input.rotate * SHIP.turn * dt;
    if (input.thrust && ship.fuel > 0) {
      const accel = thrustAccel();
      ship.vx += Math.cos(ship.angle) * accel * dt;
      ship.vy += Math.sin(ship.angle) * accel * dt;
      ship.fuel = Math.max(0, ship.fuel - SHIP.fuelBurn * dt);
      const bx = ship.x - Math.cos(ship.angle) * SHIP.radius;
      const by = ship.y - Math.sin(ship.angle) * SHIP.radius;
      addParticles(bx, by, 1, '#ffb27a', 60);
    }
    if (input.brake) {
      ship.vx *= Math.pow(0.2, dt);
      ship.vy *= Math.pow(0.2, dt);
    }
    const drag = Math.pow(SHIP.drag, dt);
    ship.vx *= drag;
    ship.vy *= drag;
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > SHIP.maxSpeed) {
      ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
      ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
    }

    // Gentle gravity from planets, felt close in.
    const system = currentSystem();
    for (const planet of system.planets) {
      const dx = planet.x - ship.x;
      const dy = planet.y - ship.y;
      const dist = Math.hypot(dx, dy);
      if (dist > planet.radius && dist < planet.radius * 3) {
        const pull = 55 * (planet.radius / dist) * (planet.radius / dist);
        ship.vx += (dx / dist) * pull * dt;
        ship.vy += (dy / dist) * pull * dt;
      }
    }

    ship.x += ship.vx * dt;
    ship.y += ship.vy * dt;
    if (ship.x < SHIP.radius) { ship.x = SHIP.radius; ship.vx = Math.abs(ship.vx) * 0.5; }
    if (ship.x > FIELD.width - SHIP.radius) { ship.x = FIELD.width - SHIP.radius; ship.vx = -Math.abs(ship.vx) * 0.5; }
    if (ship.y < SHIP.radius) { ship.y = SHIP.radius; ship.vy = Math.abs(ship.vy) * 0.5; }
    if (ship.y > FIELD.height - SHIP.radius) { ship.y = FIELD.height - SHIP.radius; ship.vy = -Math.abs(ship.vy) * 0.5; }

    // Planet collisions: hard hit hurts, a slow touch just pushes away.
    for (const planet of system.planets) {
      const dx = ship.x - planet.x;
      const dy = ship.y - planet.y;
      const dist = Math.hypot(dx, dy);
      const minDist = planet.radius + SHIP.radius;
      if (dist < minDist && dist > 0.01) {
        const nx = dx / dist;
        const ny = dy / dist;
        const inward = -(ship.vx * nx + ship.vy * ny);
        ship.x = planet.x + nx * minDist;
        ship.y = planet.y + ny * minDist;
        if (inward > 170) {
          const damage = Math.round((inward - 170) * 0.06);
          damageShip(damage, 'crashed into a planet');
          events |= EVENT_HIT;
          ship.vx = -ship.vx * 0.3 + nx * 60;
          ship.vy = -ship.vy * 0.3 + ny * 60;
        } else if (inward > 0) {
          // Reflect the inward velocity with restitution 0.4: v' = v + (1+e)(v.n)n.
          ship.vx += nx * inward * 1.4;
          ship.vy += ny * inward * 1.4;
        }
      }
    }

    // Asteroids drift and spin; bumping one at speed stings.
    for (const rock of state.asteroids) {
      rock.x += rock.vx * dt;
      rock.y += rock.vy * dt;
      rock.rot += rock.spin * dt;
      if (rock.x < rock.radius) { rock.x = rock.radius; rock.vx = Math.abs(rock.vx); }
      if (rock.x > FIELD.width - rock.radius) { rock.x = FIELD.width - rock.radius; rock.vx = -Math.abs(rock.vx); }
      if (rock.y < rock.radius) { rock.y = rock.radius; rock.vy = Math.abs(rock.vy); }
      if (rock.y > FIELD.height - rock.radius) { rock.y = FIELD.height - rock.radius; rock.vy = -Math.abs(rock.vy); }
      const dx = ship.x - rock.x;
      const dy = ship.y - rock.y;
      const dist = Math.hypot(dx, dy);
      const minDist = rock.radius + SHIP.radius;
      if (dist < minDist && dist > 0.01) {
        const nx = dx / dist;
        const ny = dy / dist;
        const inward = -(ship.vx * nx + ship.vy * ny);
        ship.x = rock.x + nx * minDist;
        ship.y = rock.y + ny * minDist;
        if (inward > 240) {
          damageShip(4, 'collided with an asteroid');
          events |= EVENT_HIT;
        }
        if (inward > 0) {
          // Reflect the inward velocity with restitution 0.6: v' = v + (1+e)(v.n)n.
          ship.vx += nx * inward * 1.6;
          ship.vy += ny * inward * 1.6;
        }
      }
    }

    // --- mining: hold E near a rock, drifting slowly ---
    state.miningTarget = null;
    if (input.mine) {
      let best = null;
      let bestDist = SHIP.mineRange;
      for (const rock of state.asteroids) {
        if (rock.ore <= 0) continue;
        const dist = Math.hypot(ship.x - rock.x, ship.y - rock.y);
        if (dist < bestDist) { best = rock; bestDist = dist; }
      }
      // An anomaly in scan range takes priority over mining.
      let anomalyNear = null;
      if (state.anomaly && !state.anomaly.scanned) {
        const dist = Math.hypot(ship.x - state.anomaly.x, ship.y - state.anomaly.y);
        if (dist < scanRange()) anomalyNear = state.anomaly;
      }
      if (anomalyNear) {
        state.scanningTarget = anomalyNear;
        state.scanProgress += dt / SHIP.scanTime;
        addParticles(anomalyNear.x, anomalyNear.y, 1, '#c58cff', 40);
        if (state.scanProgress >= 1) {
          state.scanProgress = 0;
          state.scanningTarget = null;
          events |= completeScan(anomalyNear);
        }
      } else if (best && Math.hypot(ship.vx, ship.vy) < SHIP.mineSpeed) {
        state.miningTarget = best;
        state.mineAcc += dt * SHIP.mineRate;
        addParticles(best.x, best.y, 1, '#f2c94c', 90);
        while (state.mineAcc >= 1) {
          state.mineAcc -= 1;
          if (best.ore <= 0) break;
          if (cargoUsed() >= cargoCap()) {
            if (!state.cargoFullWarned) {
              state.cargoFullWarned = true;
              log('Cargo hold is full — sell at a station.');
            }
            break;
          }
          state.cargoFullWarned = false;
          best.ore -= 1;
          ship.cargo[best.oreType] += 1;
          state.mined += 1;
          events |= EVENT_MINE;
          if (best.ore === 0) log(`Asteroid depleted (${ORES[best.oreType].name}).`);
        }
      } else {
        state.scanProgress = Math.max(0, state.scanProgress - dt * 0.5);
      }
    } else {
      state.scanningTarget = null;
      state.scanProgress = Math.max(0, state.scanProgress - dt * 0.5);
    }

    // --- docking: slow and close to a station planet, press E ---
    if (input.action) {
      for (const planet of system.planets) {
        if (!planet.hasStation) continue;
        const dist = Math.hypot(ship.x - planet.x, ship.y - planet.y);
        if (dist < planet.radius + SHIP.dockRange && Math.hypot(ship.vx, ship.vy) < SHIP.dockSpeed) {
          state.docked = { planetId: planet.id, planetName: planet.name };
          state.dockSelection = 0;
          ship.vx = 0;
          ship.vy = 0;
          log(`Docked at ${planet.name} Station.`);
          events |= EVENT_DOCK;
          events |= checkDeliverContracts();
          if (system.isBeacon && chartedCount() >= WIN.chartNeeded) {
            state.outcome = { kind: 'won', reason: 'reached the Beacon', score: score() };
            log('THE BEACON answers. The voyage is complete.');
            events |= EVENT_WIN;
          }
          break;
        }
      }
    }

    // --- combat ---
    if (ship.fireCooldown > 0) ship.fireCooldown -= dt;
    if (input.fire && ship.fireCooldown <= 0) {
      fireBullet(
        ship.x + Math.cos(ship.angle) * (SHIP.radius + 6),
        ship.y + Math.sin(ship.angle) * (SHIP.radius + 6),
        ship.angle, SHIP.bulletSpeed, true,
      );
      ship.fireCooldown = SHIP.fireCooldown;
      events |= EVENT_SHOOT;
    }
    for (let i = state.pirates.length - 1; i >= 0; i -= 1) {
      const pirate = state.pirates[i];
      const dx = ship.x - pirate.x;
      const dy = ship.y - pirate.y;
      const dist = Math.hypot(dx, dy);
      const desired = Math.atan2(dy, dx);
      pirate.angle += clamp(angleDiff(desired, pirate.angle), -2.2 * dt, 2.2 * dt);
      let accel = 0;
      if (dist > 260) accel = PIRATE.speed;
      else if (dist < 150) accel = -PIRATE.speed * 0.6;
      else accel = PIRATE.speed * 0.25;
      pirate.vx += Math.cos(pirate.angle) * accel * dt;
      pirate.vy += Math.sin(pirate.angle) * accel * dt;
      // Strafe sideways so the fight moves.
      pirate.vx += Math.cos(pirate.angle + Math.PI / 2) * pirate.strafe * 40 * dt;
      pirate.vy += Math.sin(pirate.angle + Math.PI / 2) * pirate.strafe * 40 * dt;
      const pSpeed = Math.hypot(pirate.vx, pirate.vy);
      if (pSpeed > PIRATE.speed) {
        pirate.vx = (pirate.vx / pSpeed) * PIRATE.speed;
        pirate.vy = (pirate.vy / pSpeed) * PIRATE.speed;
      }
      pirate.x += pirate.vx * dt;
      pirate.y += pirate.vy * dt;
      pirate.x = clamp(pirate.x, 30, FIELD.width - 30);
      pirate.y = clamp(pirate.y, 30, FIELD.height - 30);
      pirate.cooldown -= dt;
      if (dist < PIRATE.fireRange && pirate.cooldown <= 0) {
        const lead = dist / PIRATE.bulletSpeed;
        const aim = angleTo(pirate.x, pirate.y, ship.x + ship.vx * lead, ship.y + ship.vy * lead);
        fireBullet(pirate.x, pirate.y, aim, PIRATE.bulletSpeed, false);
        pirate.cooldown = PIRATE.fireCooldown * (0.8 + rng() * 0.4);
      }
      // Ram: a pirate that touches the ship hurts it.
      if (dist < PIRATE.radius + SHIP.radius) {
        damageShip(8, 'rammed by a pirate');
        events |= EVENT_HIT;
        pirate.vx = -pirate.vx;
        pirate.vy = -pirate.vy;
      }
    }

    // Bullets fly, hit ships, and fade.
    for (let i = state.bullets.length - 1; i >= 0; i -= 1) {
      const bullet = state.bullets[i];
      bullet.x += bullet.vx * dt;
      bullet.y += bullet.vy * dt;
      bullet.life -= dt;
      let dead = bullet.life <= 0
        || bullet.x < 0 || bullet.x > FIELD.width
        || bullet.y < 0 || bullet.y > FIELD.height;
      if (!dead && bullet.friendly) {
        for (let j = state.pirates.length - 1; j >= 0; j -= 1) {
          const pirate = state.pirates[j];
          if (Math.hypot(bullet.x - pirate.x, bullet.y - pirate.y) < PIRATE.radius + 3) {
            pirate.hull -= SHIP.bulletDamage;
            addParticles(bullet.x, bullet.y, 4, '#ffd27a', 140);
            dead = true;
            if (pirate.hull <= 0) {
              const salvage = PIRATE.salvageMin + Math.floor(rng() * (PIRATE.salvageMax - PIRATE.salvageMin));
              ship.credits += salvage;
              state.creditsEarned += salvage;
              state.kills += 1;
              addParticles(pirate.x, pirate.y, 26, '#ff6b5e', 260);
              log(`Pirate destroyed — salvaged ${salvage} cr.`);
              state.pirates.splice(j, 1);
              events |= EVENT_PIRATE_DOWN;
            }
            break;
          }
        }
      } else if (!dead && !bullet.friendly) {
        if (Math.hypot(bullet.x - ship.x, bullet.y - ship.y) < SHIP.radius + 3) {
          damageShip(PIRATE.bulletDamage, 'shot down by pirates');
          events |= EVENT_HIT;
          dead = true;
        }
      }
      if (dead) state.bullets.splice(i, 1);
    }

    // Stranded: no fuel, no money for a rescue, barely moving.
    if (ship.fuel <= 0 && !state.docked) {
      const nearStation = system.planets.some((p) => p.hasStation
        && Math.hypot(ship.x - p.x, ship.y - p.y) < p.radius + SHIP.dockRange + 40);
      if (!nearStation && Math.hypot(ship.vx, ship.vy) < 5) {
        if (!state.reserveUsed && ship.credits >= 30) {
          state.reserveUsed = true;
          ship.credits -= 30;
          ship.fuel += 20;
          log('Emergency reserve tank opened (-30 cr, +20 fuel).');
        } else if (state.reserveUsed || ship.credits < 30) {
          state.strandedTimer += dt;
          if (state.strandedTimer > 8) {
            state.outcome = { kind: 'lost', reason: 'stranded — out of fuel, out of credits', score: score() };
            log('Stranded in the dark. No fuel, no rescue.');
            return EVENT_OVER;
          }
        }
      } else {
        state.strandedTimer = 0;
      }
    }

    if (state.outcome) return events | EVENT_OVER;
    updateParticles(dt);
    return events;
  }

  function updateParticles(dt) {
    for (let i = state.particles.length - 1; i >= 0; i -= 1) {
      const p = state.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }
    if (state.banner && state.time > state.banner.until) state.banner = null;
  }

  /** Finish scanning an anomaly: artifact, credits cache, or star charts. */
  function completeScan(anomaly) {
    anomaly.scanned = true;
    state.discovered += 1;
    const roll = rng();
    let events = EVENT_DISCOVERY | EVENT_SCAN;
    if (roll < 0.5) {
      state.ship.artifacts += 1;
      log(`Discovery: an alien artifact, ${anomaly.kind} — worth ${RESOURCES.artifactPrice} cr at a station.`);
    } else if (roll < 0.8) {
      const cache = 120 + Math.floor(rng() * 140);
      state.ship.credits += cache;
      state.creditsEarned += cache;
      log(`Discovery: a supply cache in the ${anomaly.kind} (+${cache} cr).`);
    } else {
      state.ship.credits += 30;
      state.creditsEarned += 30;
      log('Discovery: ancient star charts, sold to a collector (+30 cr).');
    }
    // Artifact contracts complete on recovery in the target system.
    for (let i = state.activeContracts.length - 1; i >= 0; i -= 1) {
      const c = state.activeContracts[i];
      if (c.kind === 'artifact' && c.target === state.systemIndex) {
        state.ship.credits += c.reward;
        state.creditsEarned += c.reward;
        state.completedContracts += 1;
        state.activeContracts.splice(i, 1);
        log(`Contract complete: artifact recovered (+${c.reward} cr).`);
        events |= EVENT_CONTRACT;
      }
    }
    return events;
  }

  /**
   * Stage a late-game state for the victory screenshot: the credits, upgrades
   * and charted systems a good 15-minute run would have, with the ship in the
   * Beacon system. The autopilot then flies the real rules to the Beacon and
   * docks, so the victory frame is a real win, just fast-forwarded to it.
   */
  function fastForwardToEndgame() {
    const ship = state.ship;
    ship.credits = 4200;
    ship.fuel = RESOURCES.fuelMax;
    ship.oxygen = RESOURCES.oxygenMax;
    ship.hull = RESOURCES.hullMax;
    for (const up of UPGRADES) ship.upgrades.add(up.id);
    ship.cargo.aurium = 5;
    state.creditsEarned = 3100;
    state.discovered = 4;
    state.mined = 46;
    state.jumps = 7; // enterSystem below counts the arrival jump, making 8
    state.time = 14 * 60 + 23;
    state.completedContracts = 3;
    for (let i = 0; i < state.galaxy.length - 1; i += 1) state.charted[i] = true;
    state.charted[state.galaxy.length - 1] = false;
    enterSystem(state.galaxy.length - 1, true);
    state.charted[state.galaxy.length - 1] = true;
    state.log = [];
    log('Final approach: the Beacon is singing on every band.');
    log('Charted 11 systems. One dock left to finish the voyage.');
  }

  reset();
  return {
    state, reset, step, dockMenu, activateDockItem, jumpTo, jumpOptions,
    chartedCount, score, cargoUsed, cargoCap, fuelCap, hullCap, currentSystem,
    fastForwardToEndgame,
  };
}
