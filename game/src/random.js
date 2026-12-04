// A small seeded random number generator (mulberry32): the same seed gives the
// same galaxy, which is what makes the game and the screenshot scenes repeatable.
export function createRandom(seed) {
  let a = seed | 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer in [min, max] from `random`. */
export function int(random, min, max) {
  return min + Math.floor(random() * (max - min + 1));
}

/** Float in [min, max) from `random`. */
export function range(random, min, max) {
  return min + random() * (max - min);
}

/** One element of `list`, from `random`. */
export function pick(random, list) {
  return list[Math.floor(random() * list.length)];
}

/** Fisher-Yates shuffle of a copy, from `random`. */
export function shuffled(random, list) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const t = out[i];
    out[i] = out[j];
    out[j] = t;
  }
  return out;
}
