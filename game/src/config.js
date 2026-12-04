// Every tuning number, colour and name in one place. The playfield is a fixed
// 1280x720 logical area per star system; the renderer scales it to the window,
// so no rule below depends on the screen size.
export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Galaxy map units: the star map is 100 by 70, jumps reach 26 units. */
export const GALAXY = { width: 100, height: 70, systems: 12, jumpRange: 26 };

export const SHIP = {
  radius: 13,
  accel: 270,
  accelUpgraded: 350,
  turn: 3.6,
  drag: 0.85, // per-second velocity retention factor, exp decay
  maxSpeed: 380,
  fuelBurn: 1.15, // fuel per second of thrust
  fireCooldown: 0.25,
  bulletSpeed: 640,
  bulletDamage: 12,
  dockSpeed: 70, // must be slower than this to dock
  dockRange: 52, // beyond the planet's radius
  mineRange: 95,
  mineSpeed: 130, // must drift slower than this to mine
  mineRate: 1.25, // ore per second
  scanRange: 150,
  scanRangeUpgraded: 220,
  scanTime: 2.5, // seconds of holding E on an anomaly
};

export const RESOURCES = {
  fuelMax: 100,
  fuelTankUpgraded: 150,
  hullMax: 100,
  hullShielded: 140,
  oxygenMax: 100,
  oxygenDrain: 0.0035, // per step: 100 oxygen lasts about 8 minutes
  oxygenRecyclerDrain: 0.0018,
  cargoMax: 12,
  cargoUpgraded: 30,
  refuelPrice: 2, // credits per fuel unit
  repairPrice: 3, // credits per hull point
  oxygenPrice: 10, // flat refill
  artifactPrice: 180,
};

/** Ore types: price per unit and where they are found. */
export const ORES = {
  ferrite: { name: 'Ferrite', price: 6, color: '#b8a88f' },
  titanium: { name: 'Titanium', price: 12, color: '#9fc4d8' },
  aurium: { name: 'Aurium', price: 25, color: '#f2c94c' },
  voidcrystal: { name: 'Void Crystal', price: 60, color: '#c58cff' },
};

/** Upgrades sold at stations: id, name, price, what it does. */
export const UPGRADES = [
  { id: 'engine', name: 'Ion Engine Mk II', price: 220, blurb: '+30% thrust' },
  { id: 'tank', name: 'Extended Fuel Tank', price: 180, blurb: 'fuel capacity 100 -> 150' },
  { id: 'cargo', name: 'Cargo Hold Expansion', price: 160, blurb: 'cargo 12 -> 30 ore' },
  { id: 'shield', name: 'Shield Plating', price: 260, blurb: 'max hull 100 -> 140, flares hurt less' },
  { id: 'scanner', name: 'Deep Scanner', price: 200, blurb: 'scan range 150 -> 220, see ore richness' },
  { id: 'recycler', name: 'O2 Recycler', price: 150, blurb: 'oxygen drains half as fast' },
];

export const PIRATE = {
  radius: 14,
  hull: 30,
  speed: 210,
  fireRange: 340,
  fireCooldown: 1.7,
  bulletSpeed: 430,
  bulletDamage: 6,
  salvageMin: 40,
  salvageMax: 90,
};

export const WIN = { chartNeeded: 6 };

export const PALETTE = {
  backdrop: '#05070f',
  panel: 'rgba(10, 16, 32, 0.88)',
  panelEdge: '#2c3a5e',
  text: '#e8eefc',
  muted: '#93a1c0',
  gold: '#f2c94c',
  cyan: '#5fd3e8',
  green: '#7ddc8a',
  red: '#ff6b5e',
  orange: '#ff9a3d',
  violet: '#c58cff',
  fuel: '#ff9a3d',
  hull: '#7ddc8a',
  oxygen: '#5fd3e8',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'starlight-voyage.best';

/** Star-system name parts: every name is invented for this game. */
export const NAME_A = ['Sol', 'Vel', 'Kor', 'Thal', 'Mir', 'Zan', 'Oph', 'Bel', 'Nyx', 'Cal', 'Dru', 'Ael', 'Rho', 'Sen', 'Umb', 'Xan'];
export const NAME_B = ['ara', 'eth', 'ion', ' Prime', ' Minor', 'os', 'ia', 'ara', 'en', 'oth', 'is', 'ur', 'aan', 'ex', 'il', 'or'];
export const PLANET_A = ['Ke', 'Tha', 'Mor', 'Il', 'Ven', 'Os', 'Tal', 'Ru', 'Ze', 'Hal', 'Cor', 'Ny'];
export const PLANET_B = ['ra', 'los', 'dune', 'mar', 'thos', 'pia', 'nor', 'beth', 'qar', 'lith', 'gath', 'mere'];
