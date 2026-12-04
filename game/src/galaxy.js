// The galaxy: 12 star systems on a 100x70 map, generated once from a seed.
// Each system holds its planets, asteroid field, station, anomaly and hazards;
// the world keeps mutable copies of the parts the player can change (ore left,
// anomaly scanned, pirates alive). Nothing here draws or touches the browser.
import { FIELD, GALAXY, NAME_A, NAME_B, ORES, PLANET_A, PLANET_B } from './config.js';
import { createRandom, int, pick, range, shuffled } from './random.js';

const STAR_COLORS = ['#ffd9a0', '#fff3c4', '#ffb27a', '#a8d8ff', '#ff9d7a', '#e8c8ff'];

/** Distance between two map points. */
export function mapDistance(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * Guarantee the galaxy is connected: every system reachable from home by hops
 * within jump range. Random placement can strand a system (or home itself) out
 * of range; nudge the nearest stranded system to within range of the reached
 * set until the whole graph connects. Keeps the Beacon at the far edge: it is
 * moved only as far as needed, toward the farthest reached system.
 */
function ensureConnected(random, placed) {
  const inRange = (a, b) => mapDistance(a, b) <= GALAXY.jumpRange;
  for (let iter = 0; iter < 100; iter += 1) {
    const reached = new Set([0]);
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = 0; i < placed.length; i += 1) {
        if (reached.has(i)) continue;
        for (const j of reached) {
          if (inRange(placed[i], placed[j])) { reached.add(i); changed = true; break; }
        }
      }
    }
    if (reached.size === placed.length) return;
    let bestI = -1;
    let bestD = Infinity;
    let bestJ = -1;
    for (let i = 0; i < placed.length; i += 1) {
      if (reached.has(i)) continue;
      for (const j of reached) {
        const d = mapDistance(placed[i], placed[j]);
        if (d < bestD) { bestD = d; bestI = i; bestJ = j; }
      }
    }
    const anchor = placed[bestJ];
    let placedOk = false;
    for (let attempt = 0; attempt < 12 && !placedOk; attempt += 1) {
      const angle = random() * Math.PI * 2;
      const dist = 15 + random() * 6;
      const x = Math.min(GALAXY.width - 6, Math.max(6, anchor.x + Math.cos(angle) * dist));
      const y = Math.min(GALAXY.height - 6, Math.max(6, anchor.y + Math.sin(angle) * dist));
      const clear = placed.every((p, idx) => idx === bestI || Math.hypot(p.x - x, p.y - y) >= 9);
      if (clear || attempt === 11) {
        placed[bestI] = { x, y };
        placedOk = true;
      }
    }
  }
}

/** Ore mix by distance from home: far systems hold the rich stuff. */
function oreFor(random, distanceFromHome) {
  const roll = random();
  if (distanceFromHome > 55 && roll < 0.22) return 'voidcrystal';
  if (distanceFromHome > 35 && roll < 0.3) return 'aurium';
  if (distanceFromHome > 18 && roll < 0.45) return 'titanium';
  return 'ferrite';
}

function makePlanet(random, system, index, usedNames) {
  let name = '';
  do {
    name = pick(random, PLANET_A) + pick(random, PLANET_B);
  } while (usedNames.has(name));
  usedNames.add(name);
  const angle = random() * Math.PI * 2;
  const orbit = 150 + random() * 260;
  const x = Math.min(FIELD.width - 90, Math.max(90, FIELD.width / 2 + Math.cos(angle) * orbit));
  const y = Math.min(FIELD.height - 90, Math.max(90, FIELD.height / 2 + Math.sin(angle) * orbit * 0.66));
  const radius = 26 + random() * 26;
  const hue = int(random, 0, 359);
  return {
    id: `${system.id}:p${index}`,
    name,
    x, y, radius, hue,
    hasStation: false,
    ore: oreFor(random, system.distanceFromHome),
    // A planet's surface cache: a small ore bonus for landing a scan on it.
    surfaceOre: int(random, 2, 6),
  };
}

function makeAsteroid(random, system, index) {
  const angle = random() * Math.PI * 2;
  const orbit = 120 + random() * 300;
  const x = Math.min(FIELD.width - 40, Math.max(40, FIELD.width / 2 + Math.cos(angle) * orbit));
  const y = Math.min(FIELD.height - 40, Math.max(40, FIELD.height / 2 + Math.sin(angle) * orbit * 0.66));
  return {
    id: `${system.id}:a${index}`,
    x, y,
    radius: 10 + random() * 9,
    ore: int(random, 6, 14),
    oreType: oreFor(random, system.distanceFromHome),
    spin: (random() - 0.5) * 1.2,
    rot: random() * Math.PI * 2,
    vx: (random() - 0.5) * 8,
    vy: (random() - 0.5) * 8,
  };
}

/** Three contracts a station offers, generated from the galaxy around it. */
function makeContracts(random, system, galaxy) {
  const others = galaxy.filter((s) => s.id !== system.id);
  const contracts = [];
  const oreTypes = Object.keys(ORES);
  const deliverOre = pick(random, oreTypes);
  const deliverAmount = int(random, 5, 9);
  const stationed = others.filter((s) => s.hasStation);
  const deliverTarget = pick(random, stationed.length > 0 ? stationed : others);
  contracts.push({
    id: `${system.id}:c0`,
    kind: 'deliver',
    text: `Deliver ${deliverAmount} ${ORES[deliverOre].name} to ${deliverTarget.name}`,
    ore: deliverOre,
    amount: deliverAmount,
    target: deliverTarget.id,
    targetName: deliverTarget.name,
    reward: deliverAmount * ORES[deliverOre].price * 2 + 60,
  });
  const chartTarget = pick(random, others);
  contracts.push({
    id: `${system.id}:c1`,
    kind: 'chart',
    text: `Chart the ${chartTarget.name} system`,
    target: chartTarget.id,
    targetName: chartTarget.name,
    reward: 120 + Math.round(mapDistance(system, chartTarget) * 4),
  });
  const withAnomaly = others.filter((s) => s.anomaly);
  const artifactTarget = pick(random, withAnomaly.length > 0 ? withAnomaly : others);
  contracts.push({
    id: `${system.id}:c2`,
    kind: 'artifact',
    text: `Recover an artifact from ${artifactTarget.name}`,
    target: artifactTarget.id,
    targetName: artifactTarget.name,
    reward: 380,
  });
  return contracts;
}

/**
 * Generate the whole galaxy from `seed`. System 0 is home (Solara, with a
 * station); the last is the Beacon at the far edge. Returns an array of
 * systems in map order; each system carries its map position, star colour,
 * planets, asteroids, station flag, anomaly and contracts.
 */
export function generateGalaxy(seed) {
  const random = createRandom(seed);
  const usedNames = new Set();
  const systems = [];
  // Place systems with a minimum separation so the map stays readable.
  const placed = [];
  for (let i = 0; i < GALAXY.systems; i += 1) {
    let x = 0;
    let y = 0;
    let tries = 0;
    do {
      x = i === 0 ? 8 : range(random, 6, GALAXY.width - 6);
      y = i === 0 ? GALAXY.height / 2 : range(random, 6, GALAXY.height - 6);
      tries += 1;
    } while (tries < 60 && placed.some((p) => Math.hypot(p.x - x, p.y - y) < 13));
    placed.push({ x, y });
  }
  // The Beacon goes to the far edge, away from home.
  placed[placed.length - 1] = { x: GALAXY.width - 8, y: range(random, 12, GALAXY.height - 12) };
  // No system may be stranded out of jump range from home.
  ensureConnected(random, placed);

  for (let i = 0; i < GALAXY.systems; i += 1) {
    let name = '';
    if (i === 0) name = 'Solara';
    else if (i === GALAXY.systems - 1) name = 'The Beacon';
    else {
      do {
        name = pick(random, NAME_A) + pick(random, NAME_B);
      } while (usedNames.has(name));
    }
    usedNames.add(name);
    const distanceFromHome = mapDistance(placed[i], placed[0]);
    const system = {
      id: i,
      name,
      x: placed[i].x,
      y: placed[i].y,
      starColor: pick(random, STAR_COLORS),
      distanceFromHome,
      isHome: i === 0,
      isBeacon: i === GALAXY.systems - 1,
      hasStation: false,
      flare: false,
      pirates: false,
      planets: [],
      asteroids: [],
      anomaly: null,
      contracts: [],
    };
    const planetCount = system.isBeacon ? 1 : int(random, 1, 3);
    for (let p = 0; p < planetCount; p += 1) system.planets.push(makePlanet(random, system, p, usedNames));
    const asteroidCount = system.isBeacon ? 3 : int(random, 5, 9);
    for (let a = 0; a < asteroidCount; a += 1) system.asteroids.push(makeAsteroid(random, system, a));
    // Stations: home always, the Beacon always, and about half the rest.
    system.hasStation = system.isHome || system.isBeacon || random() < 0.5;
    if (system.hasStation) {
      const host = system.planets[0];
      host.hasStation = true;
    }
    // Anomalies: derelicts and artifacts, more common far from home.
    if (!system.isBeacon && random() < (system.distanceFromHome > 30 ? 0.55 : 0.3)) {
      system.anomaly = {
        id: `${system.id}:an`,
        x: range(random, 120, FIELD.width - 120),
        y: range(random, 120, FIELD.height - 120),
        kind: random() < 0.5 ? 'derelict' : 'artifact',
        scanned: false,
      };
    }
    // Pirates haunt the middle and far systems, never home.
    system.pirates = !system.isHome && !system.isBeacon && random() < (system.distanceFromHome > 30 ? 0.5 : 0.3);
    // Solar flares scorch a few hot systems.
    system.flare = !system.isHome && random() < 0.25;
    systems.push(system);
  }
  // Contracts need the finished galaxy to point at.
  for (const system of systems) {
    if (system.hasStation) system.contracts = makeContracts(random, system, systems);
  }
  return systems;
}

/** A fresh starfield for one system's backdrop: fixed points, twinkle phases. */
export function makeStarfield(random, count) {
  const stars = [];
  for (let i = 0; i < count; i += 1) {
    stars.push({
      x: random() * FIELD.width,
      y: random() * FIELD.height,
      r: 0.5 + random() * 1.6,
      phase: random() * Math.PI * 2,
      warm: random() < 0.3,
    });
  }
  return stars;
}

/** Nebula blobs for the backdrop: soft coloured ellipses, seeded. */
export function makeNebulae(random, count) {
  const blobs = [];
  const colors = ['#1b2a55', '#3a1b55', '#0f3a3a', '#552a1b'];
  for (let i = 0; i < count; i += 1) {
    blobs.push({
      x: random() * FIELD.width,
      y: random() * FIELD.height,
      rx: 180 + random() * 260,
      ry: 90 + random() * 140,
      color: pick(random, colors),
    });
  }
  return blobs;
}

export { shuffled };
