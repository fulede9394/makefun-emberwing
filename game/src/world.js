// The Ember Coast: an analytic heightfield so the ground is the same on
// every visit and cheap to sample for collision, colouring and scenery.

export const RUNWAY = {
  x: 0, z: 0, heading: 0,          // strip runs north (+z is south on the compass)
  length: 620, width: 46, elevation: 14,
};

function ridge(x, z, cx, cz, sx, sz, h) {
  const dx = (x - cx) / sx, dz = (z - cz) / sz;
  return h * Math.exp(-(dx * dx + dz * dz));
}

export function groundHeight(x, z) {
  // Rolling farmland in the south, a lake basin west, ember peaks north-east.
  let h = 26
    + 16 * Math.sin(x * 0.0011 + 1.7) * Math.cos(z * 0.0009 - 0.6)
    + 9 * Math.sin(x * 0.0031 - z * 0.0022)
    + 5 * Math.sin(x * 0.011 + z * 0.007);
  h += ridge(x, z, 2600, -3400, 1500, 1100, 430);
  h += ridge(x, z, 900, -4200, 1200, 900, 330);
  h += ridge(x, z, 3800, -1600, 1100, 1400, 300);
  h += ridge(x, z, -600, -5200, 1800, 1000, 260);
  h += ridge(x, z, -3400, 1400, 1300, 1100, 150);
  // Lake basin: carve down to below the waterline.
  const lx = (x + 2300) / 1150, lz = (z + 500) / 1500;
  const lake = Math.exp(-(lx * lx + lz * lz));
  h = h * (1 - lake * 0.92) + 2 * lake;
  // Flatten a generous apron around the strip so take-off and landing read fair.
  const ax = Math.abs(x - RUNWAY.x) / 260, az = Math.abs(z - RUNWAY.z) / 620;
  const apron = Math.exp(-(ax * ax * ax * ax + az * az * az * az));
  h = h * (1 - apron) + RUNWAY.elevation * apron;
  return h;
}

export const WATER_LEVEL = 9;

// The dawn course: twelve gates that tour the coast and bring you home.
// heading is the direction you should be travelling as you thread the ring.
export const RINGS = [
  { x: 0,     y: 150, z: -950,  heading: 0 },
  { x: 520,   y: 190, z: -1650, heading: 35 },
  { x: 1250,  y: 260, z: -2150, heading: 65 },
  { x: 2050,  y: 360, z: -2500, heading: 80 },
  { x: 2650,  y: 470, z: -3150, heading: 35 },
  { x: 2150,  y: 540, z: -3950, heading: -35 },
  { x: 1150,  y: 500, z: -4350, heading: -75 },
  { x: 150,   y: 430, z: -4150, heading: -95 },
  { x: -850,  y: 340, z: -3550, heading: -125 },
  { x: -1650, y: 240, z: -2550, heading: -155 },
  { x: -1950, y: 180, z: -1400, heading: 175 },
  { x: -950,  y: 150, z: -650,  heading: 125 },
].map((r) => ({ ...r, radius: 34 }));

// Deterministic scatter: same trees and houses every flight, no stored map.
export function hash2(ix, iz) {
  let n = (ix * 374761393 + iz * 668265263) | 0;
  n = (n ^ (n >> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >> 16)) >>> 0) / 4294967296;
}

export const HOUSES = [
  [-180, 420], [-240, 300], [-310, 470], [210, 380], [290, 520], [170, 610],
  [-420, 140], [430, 210], [-160, -520], [260, -460], [-560, 620], [620, 700],
].map(([x, z], i) => ({ x, z, rot: hash2(i, 77) * Math.PI, hue: hash2(i, 31) }));

export function compassName(deg) {
  const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return names[Math.round(((deg % 360) + 360) % 360 / 45) % 8];
}
