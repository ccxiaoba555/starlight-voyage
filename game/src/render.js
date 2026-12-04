// Drawing only: the world's state and the current screen in, pixels out. The
// 1280x720 playfield is scaled to fit the window and centred, the margin filled
// with the backdrop colour. Canvas shapes and text; nothing here knows the rules.
import { FIELD, FONT, GALAXY, ORES, PALETTE, SHIP, WIN } from './config.js';
import { mapDistance } from './galaxy.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_MAP = 'map';
export const SCREEN_DOCKED = 'docked';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';
export const SCREEN_WON = 'won';

const MAP_PANEL = { x: 90, y: 56, width: 1100, height: 608, pad: 46 };
const LOG_LINES = 6;

const fonts = new Map();
function font(size) {
  if (!fonts.has(size)) fonts.set(size, `${size}px ${FONT}`);
  return fonts.get(size);
}

function hashId(id) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i += 1) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align, baseline) {
    context.font = font(size);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.textBaseline = baseline || 'alphabetic';
    context.fillText(value, x, y);
  }

  function bar(x, y, width, height, fraction, color, label, valueText) {
    context.fillStyle = 'rgba(255,255,255,0.12)';
    context.fillRect(x, y, width, height);
    context.fillStyle = color;
    context.fillRect(x, y, width * Math.max(0, Math.min(1, fraction)), height);
    context.strokeStyle = 'rgba(255,255,255,0.35)';
    context.lineWidth = 1;
    context.strokeRect(x + 0.5, y + 0.5, width, height);
    text(label, x, y - 6, 12, PALETTE.muted, 'left', 'alphabetic');
    text(valueText, x + width, y - 6, 12, PALETTE.text, 'right', 'alphabetic');
  }

  function drawBackdrop(state, time) {
    const g = context.createLinearGradient(0, 0, 0, FIELD.height);
    g.addColorStop(0, '#070b1a');
    g.addColorStop(1, '#04050c');
    context.fillStyle = g;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    for (const blob of state.nebulae) {
      const rg = context.createRadialGradient(blob.x, blob.y, 10, blob.x, blob.y, blob.rx);
      rg.addColorStop(0, blob.color);
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      context.fillStyle = rg;
      context.save();
      context.translate(blob.x, blob.y);
      context.scale(1, blob.ry / blob.rx);
      context.translate(-blob.x, -blob.y);
      context.beginPath();
      context.arc(blob.x, blob.y, blob.rx, 0, Math.PI * 2);
      context.fill();
      context.restore();
    }
    for (const star of state.starfield) {
      const twinkle = 0.55 + 0.45 * Math.sin(time * 1.7 + star.phase);
      context.globalAlpha = twinkle;
      context.fillStyle = star.warm ? '#ffe9c4' : '#cfe4ff';
      context.beginPath();
      context.arc(star.x, star.y, star.r, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function drawPlanet(planet, scanner) {
    const hue = planet.hue;
    const g = context.createRadialGradient(
      planet.x - planet.radius * 0.35, planet.y - planet.radius * 0.35, planet.radius * 0.1,
      planet.x, planet.y, planet.radius,
    );
    g.addColorStop(0, `hsl(${hue}, 55%, 62%)`);
    g.addColorStop(0.7, `hsl(${hue}, 50%, 38%)`);
    g.addColorStop(1, `hsl(${hue}, 55%, 20%)`);
    context.fillStyle = g;
    context.beginPath();
    context.arc(planet.x, planet.y, planet.radius, 0, Math.PI * 2);
    context.fill();
    // Bands and a crater or two, for a surface that reads as a place.
    context.save();
    context.beginPath();
    context.arc(planet.x, planet.y, planet.radius, 0, Math.PI * 2);
    context.clip();
    context.fillStyle = `hsla(${hue}, 45%, 28%, 0.55)`;
    context.fillRect(planet.x - planet.radius, planet.y - planet.radius * 0.25, planet.radius * 2, planet.radius * 0.28);
    context.fillRect(planet.x - planet.radius, planet.y + planet.radius * 0.35, planet.radius * 2, planet.radius * 0.2);
    context.fillStyle = `hsla(${hue}, 40%, 70%, 0.5)`;
    context.beginPath();
    context.arc(planet.x + planet.radius * 0.3, planet.y - planet.radius * 0.4, planet.radius * 0.12, 0, Math.PI * 2);
    context.fill();
    context.restore();
    if (planet.hasStation) {
      context.strokeStyle = PALETTE.gold;
      context.lineWidth = 2;
      context.beginPath();
      context.arc(planet.x, planet.y, planet.radius + 12, 0, Math.PI * 2);
      context.stroke();
      context.fillStyle = PALETTE.gold;
      context.beginPath();
      context.arc(planet.x + planet.radius + 12, planet.y, 4, 0, Math.PI * 2);
      context.fill();
      text('◈ STATION', planet.x, planet.y - planet.radius - 18, 13, PALETTE.gold, 'center');
    }
    text(planet.name, planet.x, planet.y + planet.radius + 22, 14, PALETTE.text, 'center');
    if (scanner) text(ORES[planet.ore].name, planet.x, planet.y + planet.radius + 40, 12, ORES[planet.ore].color, 'center');
  }

  function drawAsteroid(rock) {
    const seed = hashId(rock.id);
    context.save();
    context.translate(rock.x, rock.y);
    context.rotate(rock.rot);
    context.fillStyle = rock.ore > 0 ? '#8a7f6d' : '#4a443c';
    context.beginPath();
    for (let i = 0; i < 7; i += 1) {
      const a = (i / 7) * Math.PI * 2;
      const r = rock.radius * (0.75 + 0.25 * Math.abs(Math.sin(seed * 91 + i * 2.7)));
      if (i === 0) context.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else context.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    context.closePath();
    context.fill();
    context.strokeStyle = 'rgba(0,0,0,0.4)';
    context.lineWidth = 1;
    context.stroke();
    context.restore();
    if (rock.ore > 0) {
      context.fillStyle = ORES[rock.oreType].color;
      context.beginPath();
      context.arc(rock.x - rock.radius * 0.3, rock.y - rock.radius * 0.2, 2.5, 0, Math.PI * 2);
      context.arc(rock.x + rock.radius * 0.25, rock.y + rock.radius * 0.3, 2, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawAnomaly(anomaly, time, scanning, progress) {
    const pulse = 1 + 0.12 * Math.sin(time * 3);
    context.save();
    context.translate(anomaly.x, anomaly.y);
    context.rotate(time * 0.4);
    context.scale(pulse, pulse);
    context.strokeStyle = anomaly.scanned ? '#5a5470' : PALETTE.violet;
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(0, -16);
    context.lineTo(12, 0);
    context.lineTo(0, 16);
    context.lineTo(-12, 0);
    context.closePath();
    context.stroke();
    context.restore();
    if (!anomaly.scanned) {
      text(anomaly.kind === 'derelict' ? 'DERELICT' : 'ARTIFACT SIGNAL', anomaly.x, anomaly.y - 26, 12, PALETTE.violet, 'center');
      if (scanning) {
        context.strokeStyle = PALETTE.violet;
        context.lineWidth = 3;
        context.beginPath();
        context.arc(anomaly.x, anomaly.y, 26, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
        context.stroke();
        text('SCANNING…', anomaly.x, anomaly.y + 40, 12, PALETTE.violet, 'center');
      } else {
        text('hold E to scan', anomaly.x, anomaly.y + 40, 11, PALETTE.muted, 'center');
      }
    }
  }

  function drawShip(ship, thrusting, time) {
    context.save();
    context.translate(ship.x, ship.y);
    context.rotate(ship.angle);
    if (thrusting) {
      const flicker = 14 + Math.sin(time * 40) * 5;
      context.fillStyle = '#ffb27a';
      context.beginPath();
      context.moveTo(-12, -6);
      context.lineTo(-12 - flicker, 0);
      context.lineTo(-12, 6);
      context.closePath();
      context.fill();
    }
    context.fillStyle = '#dfe9ff';
    context.beginPath();
    context.moveTo(20, 0);
    context.lineTo(-12, -11);
    context.lineTo(-7, 0);
    context.lineTo(-12, 11);
    context.closePath();
    context.fill();
    context.fillStyle = '#2c4a7a';
    context.beginPath();
    context.moveTo(10, 0);
    context.lineTo(-4, -6);
    context.lineTo(-4, 6);
    context.closePath();
    context.fill();
    context.fillStyle = '#5fd3e8';
    context.beginPath();
    context.arc(4, 0, 3, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  function drawPirate(pirate) {
    context.save();
    context.translate(pirate.x, pirate.y);
    context.rotate(pirate.angle);
    context.fillStyle = '#ff6b5e';
    context.beginPath();
    context.moveTo(16, 0);
    context.lineTo(-10, -10);
    context.lineTo(-5, 0);
    context.lineTo(-10, 10);
    context.closePath();
    context.fill();
    context.restore();
    context.fillStyle = 'rgba(255,255,255,0.15)';
    context.fillRect(pirate.x - 16, pirate.y - 26, 32, 4);
    context.fillStyle = '#ff6b5e';
    context.fillRect(pirate.x - 16, pirate.y - 26, 32 * Math.max(0, pirate.hull / 30), 4);
  }

  function drawHud(state, screen) {
    const ship = state.ship;
    const system = state.galaxy[state.systemIndex];
    context.fillStyle = 'rgba(4, 7, 16, 0.72)';
    context.fillRect(0, 0, FIELD.width, 64);
    context.fillStyle = PALETTE.panelEdge;
    context.fillRect(0, 64, FIELD.width, 1);
    bar(16, 30, 150, 10, ship.fuel / 150, PALETTE.fuel, 'FUEL', `${Math.floor(ship.fuel)}`);
    bar(186, 30, 150, 10, ship.hull / 140, PALETTE.hull, 'HULL', `${Math.floor(ship.hull)}`);
    bar(356, 30, 150, 10, ship.oxygen / 100, PALETTE.oxygen, 'OXYGEN', `${Math.floor(ship.oxygen)}`);
    text(`◈ ${ship.credits} cr`, 530, 40, 20, PALETTE.gold, 'left', 'middle');
    let cargoUsed = 0;
    for (const key of Object.keys(ship.cargo)) cargoUsed += ship.cargo[key];
    const cap = ship.upgrades.has('cargo') ? 30 : 12;
    text(`Cargo ${cargoUsed}/${cap} · Artifacts ${ship.artifacts}`, 700, 40, 16, PALETTE.text, 'left', 'middle');
    text(system.name, FIELD.width - 16, 26, 20, PALETTE.text, 'right', 'middle');
    let charted = 0;
    for (const c of state.charted) if (c) charted += 1;
    text(`Charted ${charted}/${state.galaxy.length}`, FIELD.width - 16, 50, 14, PALETTE.muted, 'right', 'middle');
    const objective = charted >= WIN.chartNeeded
      ? 'Objective: dock at the Beacon!'
      : `Objective: chart ${WIN.chartNeeded} systems, then dock at the Beacon (${charted}/${WIN.chartNeeded})`;
    if (screen !== SCREEN_MAP) {
      text(objective, 16, 88, 14, charted >= WIN.chartNeeded ? PALETTE.gold : PALETTE.muted, 'left', 'middle');
    }
    if (screen === SCREEN_PLAY) {
      text('M map · E dock / mine / scan · Space fire · P pause · N sound', FIELD.width - 16, FIELD.height - 14, 12, PALETTE.muted, 'right', 'alphabetic');
    }
    if (state.banner) {
      text(state.banner.text, FIELD.width / 2, 130, 30, PALETTE.red, 'center', 'middle');
    }
  }

  function drawLog(state) {
    const lines = state.log.slice(-LOG_LINES);
    const height = 12 + lines.length * 19 + 10;
    context.fillStyle = 'rgba(4, 7, 16, 0.66)';
    context.fillRect(16, FIELD.height - height - 16, 470, height);
    context.fillStyle = PALETTE.panelEdge;
    context.fillRect(16, FIELD.height - height - 16, 470, 1);
    text('SHIP LOG', 28, FIELD.height - height - 16 + 20, 12, PALETTE.muted, 'left', 'alphabetic');
    for (let i = 0; i < lines.length; i += 1) {
      const entry = lines[i];
      const minutes = Math.floor(entry.t / 60);
      const seconds = Math.floor(entry.t % 60);
      const stamp = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
      text(`${stamp}  ${entry.text}`, 28, FIELD.height - height - 16 + 40 + i * 19, 13, PALETTE.text, 'left', 'alphabetic');
    }
  }

  function drawField(state, view, time) {
    drawBackdrop(state, time);
    const scanner = state.ship.upgrades.has('scanner');
    for (const planet of state.galaxy[state.systemIndex].planets) drawPlanet(planet, scanner);
    for (const rock of state.asteroids) drawAsteroid(rock);
    if (state.anomaly) {
      drawAnomaly(state.anomaly, time, state.scanningTarget === state.anomaly, state.scanProgress);
    }
    for (const pirate of state.pirates) drawPirate(pirate);
    for (const bullet of state.bullets) {
      context.fillStyle = bullet.friendly ? '#ffe9a8' : '#ff8a7a';
      context.beginPath();
      context.arc(bullet.x, bullet.y, 3, 0, Math.PI * 2);
      context.fill();
    }
    if (state.miningTarget) {
      context.strokeStyle = '#f2c94c';
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(state.ship.x, state.ship.y);
      context.lineTo(state.miningTarget.x, state.miningTarget.y);
      context.stroke();
    }
    for (const p of state.particles) {
      context.globalAlpha = Math.max(0, p.life / p.maxLife);
      context.fillStyle = p.color;
      context.beginPath();
      context.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
    drawShip(state.ship, view.thrust, time);
  }

  function drawPanel(title, lines, prompt, promptColor) {
    const width = 680;
    const height = 150 + lines.length * 32 + 56;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x + 1, y + 1, width - 2, height - 2);
    text(title, FIELD.width / 2, y + 64, 40, PALETTE.text, 'center', 'alphabetic');
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], FIELD.width / 2, y + 118 + i * 32, 18, PALETTE.muted, 'center', 'alphabetic');
    }
    if (prompt) text(prompt, FIELD.width / 2, y + height - 30, 20, promptColor || PALETTE.gold, 'center', 'alphabetic');
  }

  function drawDock(state, items, selection) {
    context.fillStyle = 'rgba(2, 4, 10, 0.55)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    const width = 820;
    const height = 130 + items.length * 34 + 60;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x + 1, y + 1, width - 2, height - 2);
    const stationName = state.docked ? state.docked.planetName : 'Station';
    text(`${stationName} Station — ${state.galaxy[state.systemIndex].name}`, FIELD.width / 2, y + 52, 28, PALETTE.text, 'center', 'alphabetic');
    text(`◈ ${state.ship.credits} cr   ·   Fuel ${Math.floor(state.ship.fuel)}   ·   Hull ${Math.floor(state.ship.hull)}   ·   Oxygen ${Math.floor(state.ship.oxygen)}`, FIELD.width / 2, y + 84, 16, PALETTE.muted, 'center', 'alphabetic');
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      const rowY = y + 118 + i * 34;
      if (i === selection) {
        context.fillStyle = 'rgba(95, 211, 232, 0.18)';
        context.fillRect(x + 16, rowY - 22, width - 32, 30);
      }
      text(item.enabled ? '▸' : '·', x + 34, rowY, 16, item.enabled ? PALETTE.cyan : PALETTE.muted, 'left', 'alphabetic');
      text(item.label, x + 60, rowY, 16, item.enabled ? PALETTE.text : PALETTE.muted, 'left', 'alphabetic');
    }
    text('↑ ↓ choose · Enter confirm · E undock', FIELD.width / 2, y + height - 22, 15, PALETTE.muted, 'center', 'alphabetic');
  }

  function mapPoint(system) {
    const px = MAP_PANEL.x + MAP_PANEL.pad + (system.x / GALAXY.width) * (MAP_PANEL.width - MAP_PANEL.pad * 2);
    const py = MAP_PANEL.y + MAP_PANEL.pad + (system.y / GALAXY.height) * (MAP_PANEL.height - MAP_PANEL.pad * 2);
    return { x: px, y: py };
  }

  function drawMap(state, options) {
    context.fillStyle = 'rgba(2, 4, 10, 0.6)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    context.fillStyle = PALETTE.panel;
    context.fillRect(MAP_PANEL.x, MAP_PANEL.y, MAP_PANEL.width, MAP_PANEL.height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(MAP_PANEL.x + 1, MAP_PANEL.y + 1, MAP_PANEL.width - 2, MAP_PANEL.height - 2);
    text('STAR MAP', FIELD.width / 2, MAP_PANEL.y + 34, 26, PALETTE.text, 'center', 'alphabetic');
    text('Click a system in range to jump · ↑ ↓ choose · Enter jump · M close', FIELD.width / 2, MAP_PANEL.y + 58, 14, PALETTE.muted, 'center', 'alphabetic');
    const current = state.galaxy[state.systemIndex];
    const centre = mapPoint(current);
    // The world's map branch cycles the systems other than the current one,
    // so the highlight follows that same filtered list.
    const selectable = options.filter((o) => !o.current);
    const selectedId = selectable[state.mapSelection] ? selectable[state.mapSelection].id : null;
    // Jump range ring around the current system.
    const rangePx = (GALAXY.jumpRange / GALAXY.width) * (MAP_PANEL.width - MAP_PANEL.pad * 2);
    context.strokeStyle = 'rgba(95, 211, 232, 0.35)';
    context.lineWidth = 1;
    context.beginPath();
    context.arc(centre.x, centre.y, rangePx, 0, Math.PI * 2);
    context.stroke();
    for (const option of options) {
      const system = state.galaxy[option.id];
      const p = mapPoint(system);
      const selected = option.id === selectedId && state.mapOpen;
      if (option.current) {
        context.fillStyle = PALETTE.cyan;
        context.beginPath();
        context.arc(p.x, p.y, 11, 0, Math.PI * 2);
        context.fill();
        context.strokeStyle = PALETTE.cyan;
        context.lineWidth = 2;
        context.beginPath();
        context.arc(p.x, p.y, 17, 0, Math.PI * 2);
        context.stroke();
      } else if (option.isBeacon) {
        context.fillStyle = option.charted ? PALETTE.violet : 'rgba(197, 140, 255, 0.35)';
        context.beginPath();
        context.arc(p.x, p.y, 10, 0, Math.PI * 2);
        context.fill();
        context.strokeStyle = PALETTE.violet;
        context.lineWidth = selected ? 3 : 1;
        context.beginPath();
        context.arc(p.x, p.y, 15, 0, Math.PI * 2);
        context.stroke();
      } else {
        context.fillStyle = option.charted ? '#ffd9a0' : 'rgba(232, 238, 252, 0.4)';
        context.beginPath();
        context.arc(p.x, p.y, option.charted ? 8 : 7, 0, Math.PI * 2);
        context.fill();
        if (selected) {
          context.strokeStyle = PALETTE.cyan;
          context.lineWidth = 2;
          context.beginPath();
          context.arc(p.x, p.y, 14, 0, Math.PI * 2);
          context.stroke();
        }
      }
      const label = option.current ? `${system.name} (you)` : system.name;
      text(label, p.x, p.y - 20, 13, option.current ? PALETTE.cyan : PALETTE.text, 'center', 'alphabetic');
      const statusLine = option.current ? 'current system' : option.inRange ? `${option.cost} fuel` : 'out of range';
      text(statusLine, p.x, p.y + 24, 11, option.current ? PALETTE.cyan : option.inRange ? PALETTE.gold : PALETTE.muted, 'center', 'alphabetic');
      if (system.hasStation) text('◈', p.x + 16, p.y + 5, 11, PALETTE.gold, 'left', 'alphabetic');
    }
    text(`Fuel ${Math.floor(state.ship.fuel)} · jump range ${GALAXY.jumpRange} units`, FIELD.width / 2, MAP_PANEL.y + MAP_PANEL.height - 18, 14, PALETTE.muted, 'center', 'alphabetic');
  }

  function statLines(state) {
    let charted = 0;
    for (const c of state.charted) if (c) charted += 1;
    const minutes = Math.floor(state.time / 60);
    const seconds = Math.floor(state.time % 60);
    return [
      `Systems charted: ${charted} of ${state.galaxy.length}`,
      `Discoveries: ${state.discovered} · Ore mined: ${state.mined} · Pirates destroyed: ${state.kills}`,
      `Contracts completed: ${state.completedContracts} · Jumps: ${state.jumps}`,
      `Time: ${minutes}:${String(seconds).padStart(2, '0')} · Score: ${state.outcome ? state.outcome.score : 0}`,
    ];
  }

  /** Paint one frame. `view` carries the screen, the live thrust flag, the best score and the menu data. */
  function draw(state, view, best) {
    const time = state.time;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    if (view.screen === SCREEN_TITLE) {
      drawBackdrop(state, time);
      for (const planet of state.galaxy[state.systemIndex].planets) drawPlanet(planet, false);
      drawShip(state.ship, false, time);
      drawPanel('STARLIGHT VOYAGE', [
        'A survey ship, a galaxy of twelve systems, and one ancient signal.',
        'Mine ore · take contracts · chart 6 systems · dock at the Beacon.',
        '← → steer · ↑ thrust · ↓ brake · Space fire · E dock / mine / scan · M star map',
        `Best score: ${best}`,
      ], 'Press Space or click to start');
      return;
    }
    drawField(state, view, time);
    drawHud(state, view.screen);
    if (view.screen !== SCREEN_MAP) drawLog(state);
    if (view.screen === SCREEN_MAP) drawMap(state, view.mapOptions);
    else if (view.screen === SCREEN_DOCKED) drawDock(state, view.dockItems, view.dockSelection);
    else if (view.screen === SCREEN_PAUSED) {
      context.fillStyle = 'rgba(2, 4, 10, 0.55)';
      context.fillRect(0, 0, FIELD.width, FIELD.height);
      drawPanel('Paused', ['The stars will wait for you.'], 'Press P to resume');
    } else if (view.screen === SCREEN_OVER) {
      context.fillStyle = 'rgba(10, 2, 4, 0.45)';
      context.fillRect(0, 0, FIELD.width, FIELD.height);
      drawPanel(`Ship lost — ${state.outcome ? state.outcome.reason : ''}`, statLines(state), 'Press Space or click to fly again');
    } else if (view.screen === SCREEN_WON) {
      context.fillStyle = 'rgba(2, 8, 4, 0.4)';
      context.fillRect(0, 0, FIELD.width, FIELD.height);
      drawPanel('THE BEACON ANSWERS', [
        'The signal was a greeting, not a warning. The voyage is complete.',
        ...statLines(state),
      ], 'Press Space or click to voyage again');
    }
  }

  /** Field coordinates of a canvas pixel (after the view transform). */
  function screenToField(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const px = (clientX - rect.left) * (canvas.width / rect.width);
    const py = (clientY - rect.top) * (canvas.height / rect.height);
    return { x: (px - view.x) / view.scale, y: (py - view.y) / view.scale };
  }

  /** The system whose map node is within 18 field px of a field point, or null. */
  function mapSystemAt(fieldX, fieldY, state) {
    let best = null;
    let bestDist = 20;
    for (const system of state.galaxy) {
      const p = mapPoint(system);
      const dist = Math.hypot(fieldX - p.x, fieldY - p.y);
      if (dist < bestDist) { best = system; bestDist = dist; }
    }
    return best;
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, screenToField, mapSystemAt, view };
}
