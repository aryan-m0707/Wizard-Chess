import * as T from 'three';
import { Hall, pi, tau, type XYZ, type Concept, type Library, type Quality } from './kit';

const signs = [-1, 1];
const flat: XYZ = [-pi / 2, 0, 0];
const upright: XYZ = [pi / 2, 0, 0];

function foundation(h: Hall, concept: Concept, expanded: boolean) {
  const celestial = concept === 'B';
  const sides = concept === 'C' ? 8 : celestial ? 64 : 12;
  h.section = 'Dais';
  for (let i = 0; i < 5; i++) {
    const radius = expanded ? 11.5 + i * 0.48 : 8.47 + i * 0.31;
    const y = -0.43 - i * 0.32;
    h.drum(i % 2 ? 'wall' : 'limestone', [0, y, 0], radius, 0.335, sides, 1, [0, pi / sides, 0]);
    h.drum('bronze', [0, y + 0.085, 0], radius + 0.017, 0.042, sides, 1, [0, pi / sides, 0]);
  }
  h.box('iron', [0, -0.46, 0], [12.18, 0.36, 12.18]);
  h.plane('dial', [0, -0.255, 0], 15.44, 15.44, flat);
  for (const s of signs) {
    for (const t of signs) {
      const x = (expanded ? 8.45 : 6.47) * s,
        z = (expanded ? 8.45 : 6.47) * t;
      h.drum('limestone', [x, -1.07, z], 0.78, 1.6, 8, 0.78);
      h.drum('bronze', [x, -0.31, z], 0.67, 0.1, 8);
      h.lamp([x, -0.26, z], 0.83);
    }
  }
  if (!celestial) {
    h.box('floor', [0, -2, 0], [120, 0.46, 120]);
    if (expanded) return;
    for (const r of [10.02, 10.21, 11.17]) h.ring('bronze', [0, -1.773, 0], r, 0.033, flat);
    for (const side of signs) {
      for (const offset of [-2.48, 2.48]) {
        h.box('bronze', [offset, -1.761, side * 13.8], [0.056, 0.018, 5.85]);
      }
      h.plane('dial', [0, -1.756, side * 12.82], 3.12, 3.12, flat);
    }
  } else {
    h.drum('iron', [0, -3.66, 0], 7.94, 3.75, 16, 1.23);
    for (let i = 0; i < 4; i++)
      h.local([0, 0, 0], (i * pi) / 2, () => {
        h.box('floor', [0, -2, -14.8], [4.9, 0.5, 11.6]);
        for (const side of signs) h.box('bronze', [side * 2.25, -1.727, -14.8], [0.055, 0.05, 11.6]);
      });
  }
}

// A quadripartite web is the upper envelope of two intersecting barrels.
// The diagonal ribs follow the exact crease between the four webs.
function vault(
  h: Hall,
  width: number,
  depth: number,
  spring: number,
  rise: number,
  z: number,
  first: boolean
) {
  h.section = 'Groin vault';
  const crown = (t: number) => spring + rise * Math.sqrt(Math.max(0, 1 - t * t));
  const web = h.shape('web', () => {
    const n = h.quality === 'low' ? 16 : h.quality === 'medium' ? 24 : 32;
    const geometry = new T.PlaneGeometry(2, 2, n, n);
    const pos = geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i),
        v = pos.getY(i);
      pos.setXYZ(i, u * width, crown(Math.min(Math.abs(u), Math.abs(v))) + 0.05, v * depth);
    }
    geometry.computeVertexNormals();
    return geometry;
  });
  h.add(web, 'wall', [0, 0, z]);
  for (const a of signs)
    for (const b of signs) {
      const path: XYZ[] = [];
      for (let i = 0; i <= 16; i++) {
        const t = Math.cos((i * pi) / 32);
        path.push([width * a * t, crown(t) - 0.13, depth * b * t]);
      }
      h.rib('diagonal' + a + b, path, 0.25, 'limestone', [0, 0, z]);
      h.rib('gilt' + a + b, path, 0.043, 'bronze', [0, -0.24, z]);
    }
  for (const side of signs) {
    const transverse: XYZ[] = [],
      longitudinal: XYZ[] = [];
    for (let i = 0; i <= 24; i++) {
      const t = Math.cos((i * pi) / 24);
      transverse.push([width * t, crown(t) - 0.12, 0]);
      longitudinal.push([0, crown(t) - 0.12, depth * t]);
    }
    if (side === 1 || first) h.rib('arch', transverse, 0.28, 'limestone', [0, 0, z + depth * side]);
    h.rib('aisle', longitudinal, 0.3, 'limestone', [width * side, 0, z]);
  }
  h.drum('bronze', [0, spring + rise - 0.42, z], 0.68, 0.42, 8, 0.73);
  h.drum('astral', [0, spring + rise - 0.72, z], 0.24, 0.25, 8, 1.5);
}

function light(h: Hall, x: number, y: number, z: number, scale: number) {
  h.model('vesper', [x, y, z], [scale, scale, scale]);
  h.radiance([x, y + 4.4 * scale, z + 0.42 * scale], 9 * scale);
  // The luminous insert sits inside the rebated opening, behind the leadwork.
  const shape = h.shape('pointed glass', () => {
    const s = new T.Shape();
    s.moveTo(-2.16, 0);
    s.lineTo(2.16, 0);
    s.lineTo(2.16, 5);
    s.quadraticCurveTo(2.05, 7.15, 0, 8.46);
    s.quadraticCurveTo(-2.05, 7.15, -2.16, 5);
    s.closePath();
    const geometry = new T.ShapeGeometry(s);
    const p = geometry.attributes.position;
    for (let i = 0; i < p.count; i++) geometry.attributes.uv.setXY(i, p.getX(i) / 5.3 + 0.5, p.getY(i) / 9);
    return geometry;
  });
  h.add(shape, 'glass', [x, y, z - 0.17 * scale], [scale, scale, scale]);
}

function rose(h: Hall, at: XYZ, r: number) {
  h.local(at, 0, () => {
    h.plane('rose', [0, 0, 0], r * 2, r * 2);
    h.radiance([0, 0, 0.36], r * 4.1);
    h.ring('limestone', [0, 0, -0.04], r * 1.04, r * 0.086);
    h.ring('bronze', [0, 0, 0.2], r * 1.025, r * 0.022);
    h.ring('iron', [0, 0, 0.08], r * 0.366, r * 0.029);
    for (let i = 0; i < 16; i++) {
      const a = (i * tau) / 16;
      h.box(
        'iron',
        [-Math.sin(a) * r * 0.61, Math.cos(a) * r * 0.61, 0.064],
        [0.07, r * 0.73, 0.12],
        [0, 0, a]
      );
      h.drum(
        'bronze',
        [-Math.sin(a) * r * 1.04, Math.cos(a) * r * 1.04, 0.27],
        r * 0.045,
        0.18,
        6,
        0.6,
        upright
      );
    }
  });
}

function banner(h: Hall, x: number, y: number, z: number, w: number, height: number) {
  const cloth = h.shape('silk', () => {
    // Four folds across the width. Vertical phase changes by only one radian.
    const geo = h.quality === 'high' ? new T.PlaneGeometry(1, 1, 32, 10)
      : new T.PlaneGeometry(1, 1, h.quality === 'low' ? 20 : 24, 5);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i),
        v = p.getY(i);
      p.setXYZ(i, u, v - Math.max(0, 0.5 - Math.abs(u)) * 0.48 * (0.5 - v), 0.042 * Math.cos(8 * pi * u + v));
    }
    geo.computeVertexNormals();
    return geo;
  });
  h.add(cloth, 'velvet', [x, y, z], [w, height, w]);
  h.box('bronze', [x, y + height / 2, z], [w + 0.6, 0.1, 0.12]);
}

function royal(h: Hall, grand: boolean) {
  const bays = grand ? 3 : 2;
  const extra = grand ? 8.6 : 0;
  for (let i = -bays; i <= bays; i++) vault(h, 10.4, 4.3, 8.2, 10, i * 8.6, i === -bays);
  for (const side of signs) {
    h.local([0, 0, 0], (side * pi) / 2, () => {
      h.section = 'Enclosure';
      // The nave opens into a second aisle, then a row of raised chapels.
      const span = 44 + 2 * extra;
      h.box('wall', [0, 18, -20.66], [span, 40, 0.9]);
      h.section = 'Choir aisles';
      h.box('limestone', [0, 15.4, -19.65], [span, 0.66, 1.37]);
      h.section = 'Groin vault';
      h.box('wall', [0, 18.57, -15.47], [span, 0.66, 10.38]);
      h.section = 'Choir aisles';
      h.box('limestone', [0, 0.44, -19.76], [span, 0.4, 1.16]);
      for (let step = 0; step < 4; step++) {
        h.box('wall', [0, -1.62 + step * 0.29, -18.07 - step * 0.36], [span - 1, 0.3, 4.78 - step * 0.72]);
      }
      for (let i = -bays; i <= bays; i++) {
        const x = i * 8.6;
        light(h, x, 0.7, -19.49, 1.38);
        light(h, x, 15.68, -19.49, 1.19);
        h.model('gothic_arch', [x, -1.78, -15.1], [2.04, 2.12, 1.48]);
        for (const s of signs) {
          h.model('cathedral_pillar', [x + 3.28 * s, -0.62, -18.78], [0.85, 1.53, 0.85]);
          h.lamp([x + s * 2.74, -0.61, -17.98], 0.86);
        }
        h.model('gothic_arch', [x, -1.78, -10.4], [2.11, 2.37, 1.73]);
      }
      for (let i = -bays - 1; i < bays; i++) {
        const x = (i + 0.5) * 8.6;
        h.model('spur', [x, -1.76, -15.07], [1, 1.17, 1], [0, -pi / 2, 0]);
        h.model('cathedral_pillar', [x, -1.78, -10.4], [1.52, 1.41, 1.52]);
        if (Math.abs(x) > 6) h.lamp([x, -1.77, -8.94], 1.48);
        if (i !== -1 && i !== 0) banner(h, x, 7.75, -9.43, 2.1, 6.4);
        if (Math.abs(x) < 19) {
          // A pierced iron sanctuary lantern hangs from the pier's cantilever.
          h.box('bronze', [x, 7.7, -9.09], [0.11, 0.13, 2.49]);
          h.box('iron', [x, 6.58, -7.88], [0.053, 2.27, 0.053]);
          h.drum('bronze', [x, 5.31, -7.88], 0.49, 0.52, 8, 0.09);
          // Open cage around a hot core, with gold reflectors above and below.
          h.drum('bronze', [x, 4.24, -7.88], 0.31, 0.13, 8, 0.64);
          h.drum('honey', [x, 4.48, -7.88], 0.066, 0.37, 8, 2.8);
          h.drum('wick', [x, 4.77, -7.88], 0.187, 0.4, 8, 0.045);
          h.drum('wick', [x, 4.54, -7.88], 0.106, 0.22, 8, 1.78);
          h.ring('honey', [x, 4.23, -7.88], 0.345, 0.023, flat);
          h.ring('honey', [x, 5.035, -7.88], 0.395, 0.025, flat);
          h.lampGlow([x, 4.67, -7.88], 3.85);
          h.lamps.push(new T.Vector3(x, 4.67, -7.88).applyMatrix4(h.frame));
          h.drum('bronze', [x, 4.01, -7.88], 0.12, 0.39, 8, 3.6);
          for (let k = 0; k < 6; k++) {
            const angle = (k * pi) / 3;
            h.box(
              'iron',
              [x + 0.33 * Math.cos(angle), 4.63, -7.88 + 0.33 * Math.sin(angle)],
              [0.048, 0.9, 0.048]
            );
          }
        }
      }
    });
    h.local([0, 0, -side * extra], side > 0 ? 0 : pi, () => {
      h.section = 'Enclosure';
      h.box('wall', [0, 18, -22.05], [42, 40, 1]);
      h.section = 'Royal apse';
      h.model('gothic_arch', [0, -1.74, -21.12], [3.16, 3.53, 1.43]);
      for (const sx of signs) {
        h.model('cathedral_pillar', [sx * 6.1, -1.78, -20.7], [1.8, 2.45, 1.8]);
        banner(h, sx * 7.87, 9, -19.8, 2.4, 8.4);
        light(h, 11.96 * sx, 1, -21, 1.06);
        h.drum('limestone', [sx * 5.7, -0.69, -16.35], 1.14, 1.43, 8, 0.86);
        h.lamp([sx * 5.7, 0, -16.35], 1.74);
      }
      rose(h, [0, 11.42, -21.05], 4.97);
      for (let i = -1; i <= 1; i++) light(h, i * 3.24, 0.24, -20.8, 0.604);
      for (let i = 0; i < 7; i++)
        h.box('limestone', [0, -1.66 + 0.26 * i, -18.52 - 0.42 * i], [14 - i * 0.44, 0.28, 7.9 - i * 0.84]);
      h.box('bronze', [0, 0.08, -20.1], [11.8, 0.13, 2.89]);
      h.model('shrine', [0, 0.16, -19.88], [1.3, 0.82, 1]);
    });
  }
}

function observatory(h: Hall) {
  const radius = 17.4;
  const span = radius / 15.8;
  for (let i = 0; i < 12; i++)
    h.local([0, 0, 0], (tau * i) / 12, () => {
      h.section = 'Open ambulatory';
      const half = radius * Math.tan(pi / 12);
      h.box('floor', [0, -2.26, -radius], [8.96 * span, 1, 4.75]);
      h.model('cathedral_pillar', [-half, -1.76, -radius], [1.6, 1.47, 1.6]);
      h.model('gothic_arch', [0, -1.75, -radius], [2.13 * span, 2.51, 1.65]);
      h.model('spur', [-half, -1.8, -radius - 2.1], [0.69, 1.2, 0.85], [0, -pi / 2, 0]);
      h.lamp([-half, -1.76, -radius + 1.64], 1.36);
      if (i % 3 !== 0) {
        h.box('wall', [0, -1.27, -radius - 1.16], [6.32, 1.11, 1.34]);
        h.box('bronze', [0, -0.82, -radius - 1.16], [6.39, 0.09, 1.39]);
        light(h, 0, -0.72, -radius - 1.16, 0.94);
      }
      h.box('bronze', [0, -1.74, -radius + 2.24], [8.3 * span, 0.075, 0.18]);
      h.box('limestone', [0, -2.82, -radius + 2.23], [8.81 * span, 1.96, 0.34]);
      h.section = 'Star canopy';
      const path: XYZ[] = [];
      for (let j = 0; j <= 16; j++) {
        const theta = (j * pi) / 32;
        path.push([
          -half * (1 - 0.64 * Math.sin(theta)),
          8.43 + 12.11 * Math.sin(theta),
          -5.47 - (radius - 5.47) * Math.cos(theta),
        ]);
      }
      h.rib('canopy', path, 0.22);
      h.rib('canopy edge', path, 0.055, 'bronze', [0, -0.195, 0.12]);
    });
  h.model('meridian', [0, 20.5, 0], [1.72, 1.72, 1.72]);
  h.ring('astral', [0, 20.47, 0], 5.24, 0.045, flat);
  h.section = 'Armillary';
  h.local([0, 6.44, -14.52], 0, () => {
    h.model('meridian', [0, 0, 0], [1.32, 1.32, 1.32], upright);
    h.model('meridian', [0, 0, 0], [1.13, 1.13, 1.13], [0.59, 0.29, 0.36]);
    h.model('meridian', [0, 0, 0], [0.93, 0.93, 0.93], [1.26, 1.12, -0.88]);
    const orb = h.shape('orb', () => new T.SphereGeometry(1, 40, 24));
    h.add(orb, 'eclipse', [0, 0, 0], [1.77, 1.77, 1.77]);
    h.ring('astral', [0, 0, 0], 1.79, 0.064);
    h.ring('bronze', [0, 0, 0], 2.03, 0.039);
    h.plane('dial', [0, 0, 0.1], 5.92, 5.92);
    // The eight satellites are a tenth of the eclipse diameter.
    const satellite = h.quality === 'high' ? orb : h.shape('satellite',
      () => new T.SphereGeometry(1, h.quality === 'low' ? 12 : 20, h.quality === 'low' ? 8 : 12));
    for (let i = 0; i < 8; i++) {
      const t = (i * pi) / 4;
      h.add(
        satellite,
        i % 2 ? 'bronze' : 'astral',
        [4.48 * Math.cos(t), 4.48 * Math.sin(t), 0],
        [0.18, 0.18, 0.18]
      );
    }
  });
  h.section = 'Suspended rings';
  for (let i = 0; i < 3; i++)
    h.ring(i === 1 ? 'astral' : 'bronze', [0, -2.9 - i * 0.45, 0], 10.6 + 0.86 * i, 0.072, flat);
}

function reliquary(h: Hall, x: number, center: boolean) {
  // Nested arches draw the eye through the tombs into a second, colder bay.
  h.local([x, 0, 0], 0, () => {
    h.model('gothic_arch', [0, -1.78, -10.78], [2.49, 1.87, 1.7]);
    h.model('gothic_arch', [0, -1.78, -14.3], [1.91, 1.57, 1.12]);
    for (const side of signs) {
      h.box('wall', [side * 4.77, 3.6, -15.06], [0.85, 11.1, 8.42]);
      h.model('cathedral_pillar', [side * 3.76, -1.77, -13.57], [1.06, 0.97, 1.06]);
      h.model('spur', [side * 4.47, -1.78, -16.32], [0.8, 0.99, 0.72], [0, -pi / 2, 0]);
      h.lamp([side * 2.83, -1.77, -12.04], 1.05);
    }
    h.box('recess', [0, 3.6, -18.94], [10.5, 11.16, 0.64]);
    for (let i = 0; i < 4; i++)
      h.box('limestone', [0, -1.66 + 0.22 * i, -16.36 - 0.29 * i], [6.2 - 0.35 * i, 0.24, 4.64 - 0.58 * i]);
    h.plane('dial', [0, 3.53, -18.53], 6.24, 6.24);
    h.ring('bronze', [0, 3.53, -18.38], 2.36, 0.071);
    h.ring('limestone', [0, 3.53, -18.52], 3.27, 0.24);
    h.model('hourglass', [0, -0.875, -16.66], [1.67, 1.96, 1.67]);
    const gem = h.shape('oath stone', () => new T.OctahedronGeometry());
    h.add(gem, 'amethyst', [0, 3.55, -16.66], [0.85, 1.55, 0.85], [0, pi / 4, 0]);
    h.add(gem, 'astral', [0, 3.55, -16.66], [0.693, 1.74, 0.693]);
    h.ring('bronze', [0, 3.55, -16.66], 1.72, 0.056, [0, 0.42, 0]);
    h.ring('bronze', [0, 3.55, -16.66], 1.38, 0.039, [1.08, -0.46, 0]);
    h.radiance([0, 3.55, -15.99], 6.63);
    if (center) {
      h.model('shrine', [0, -1.76, -11.5], [1.25, 1.17, 1]);
      h.plane('dial', [0, 0.225, -11.5], 1.69, 1.69, flat);
    }
  });
}

function sanctuary(h: Hall, grand: boolean) {
  const bays = grand ? 2 : 1;
  const extra = grand ? 10.4 : 0;
  const span = 39 + 2 * extra;
  for (let i = -bays; i <= bays; i++) vault(h, 10.6, 5.2, grand ? 12.4 : 3.12, 6.58, i * 10.4, i === -bays);
  for (const side of signs) {
    h.local([0, 0, 0], (side * pi) / 2, () => {
      h.section = 'Groin vault';
      h.box('wall', [0, 10.03, -14.85], [span, 0.66, 8.78]);
      h.section = 'Enclosure';
      h.box('wall', [0, 18, -19.52], [span, 40, 0.7]);
      h.section = 'Oath chapels';
      h.box('limestone', [0, 9.63, -14.35], [span - 0.32, 0.45, 8.53]);
      h.box('bronze', [0, 9.46, -10.42], [span - 0.32, 0.06, 0.12]);
      for (let i = -bays; i <= bays; i++) {
        h.model('gothic_arch', [10.4 * i, 9.71, -10.75], [2.5, 2.68, 1.47]);
        light(h, 10.4 * i, 10.15, -18.67, 1.22);
      }
      for (const end of signs) {
        h.box('wall', [(17.5 + extra) * end, 4.1, -11.57], [4.06, 12, 1.97]);
        h.model('cathedral_pillar', [(18.2 + extra) * end, -1.77, -10.6], [1.21, 1.58, 1.21]);
      }
      for (let i = -bays - 1; i <= bays; i++) {
        h.model('cathedral_pillar', [(i + 0.5) * 10.4, -1.77, -10.6], [1.68, 0.72, 1.68]);
      }
      for (let i = -bays; i <= bays; i++) reliquary(h, i * 10.4, i === 0);
    });
    h.local([0, 0, -(3.6 + extra) * side], side > 0 ? 0 : pi, () => {
      h.section = 'Groin vault';
      h.box('wall', [0, 10, -13.82], [21.2, 0.68, 3.68]);
      h.section = 'Enclosure';
      h.box('wall', [0, 18, -16.1], [40, 40, 1]);
      h.section = 'Sealed gate';
      h.box('limestone', [0, 9.24, -15.18], [39.4, 0.55, 1.2]);
      h.box('bronze', [0, 9.05, -14.54], [39.4, 0.07, 0.15]);
      for (let i = -2; i <= 2; i++) {
        h.model('gothic_arch', [i * 6.83, 9.38, -15.11], [1.69, 2.39, 1.6]);
        light(h, i * 6.83, 10.01, -14.99, 0.88);
      }
      for (const sx of signs) {
        h.model('cathedral_pillar', [sx * 5.18, -1.77, -14.7], [1.37, 1.41, 1.37]);
        light(h, sx * 7.61, -0.3, -15.12, 0.79);
        h.model('shrine', [sx * 7.44, -1.77, -12.8]);
        h.drum('limestone', [4.27 * sx, -1.37, -12.26], 0.93, 0.83, 8, 0.85);
        h.lamp([4.27 * sx, -0.95, -12.26], 1.49);
      }
      for (let i = 0; i < 6; i++)
        h.box('wall', [0, -1.63 + i * 0.23, -13.72 - i * 0.35], [9.34 - i * 0.21, 0.24, 4.66 - i * 0.7]);
      h.drum('iron', [0, 3.6, -15.21], 4.22, 0.73, 48, 1, upright);
      h.ring('limestone', [0, 3.6, -14.96], 4.25, 0.46);
      h.ring('bronze', [0, 3.6, -14.52], 4.25, 0.09);
      h.plane('dial', [0, 3.6, -14.71], 7.77, 7.77);
      for (let j = 0; j < 12; j++) {
        const a = (j * pi) / 6;
        h.box(
          'bronze',
          [Math.sin(a) * 1.98, 3.6 + Math.cos(a) * 1.98, -14.76],
          [0.11, 1.6, 0.16],
          [0, 0, -a]
        );
        h.box(
          'limestone',
          [Math.sin(a) * 4.32, 3.6 + Math.cos(a) * 4.32, -14.6],
          [0.58, 1.13, 0.67],
          [0, 0, -a]
        );
      }
      rose(h, [0, 3.6, -14.38], 1.54);
      if (grand) {
        h.radiance([0, 3.6, -14.1], 15);
        for (const sx of signs) {
          h.lampGlow([sx*2.48, -.55, -12.25], 8.5);
          h.lamps.push(new T.Vector3(sx*2.48, -.55, -12.25).applyMatrix4(h.frame));
        }
      }
      for (const sx of signs)
        for (let i = 0; i < 12; i++) {
          const x = sx * (1.36 + 0.205 * i),
            y = -1.49 + (i % 3) * 0.23,
            z = -11.72 - (i % 3) * 0.7;
          const height = 0.25 + 0.064 * ((i * 3) % 7);
          h.drum('wax', [x, y + height / 2, z], 0.087, height, 8);
          h.drum('flame', [x, y + height + 0.11, z], 0.059, 0.22, 6, 0.02);
        }
    });
  }
}

export function buildHall(kit: Library, concept: Concept, quality: Quality, grand = false) {
  const hall = new Hall(kit, quality);
  foundation(hall, concept, grand && concept !== 'B');
  if (grand && concept !== 'B') {
    // Continue the processional paths from the fixed chess court to the new steps.
    const royal = concept === 'A';
    const end = royal ? 39 : 37;
    // Inlaid crossing and two torch-lined approaches emphasize the longer axis.
    for (const r of [10.45, 10.64, 11.16]) hall.ring('bronze', [0, -0.26, 0], r, 0.028, flat);
    for (const sign of signs) {
      hall.plane('dial', [0, -1.756, sign * 22], 6.6, 6.6, flat);
      for (const side of signs) {
        for (const x of [3.8, 4.16])
          hall.box('bronze', [side * x, -1.761, sign * (13 + end) / 2], [0.064, 0.018, end - 13]);
        for (const z of [18, 27, 36]) {
          hall.drum('limestone', [side * 6, -1.55, sign * z], 1.07, 0.46, 8);
          hall.lamp([side * 6, -1.32, sign * z], royal ? 1.28 : 1.06);
        }
        hall.plane('dial', [sign * 16, -1.756, side * 6], 3.5, 3.5, flat);
      }
    }
    for (const r of [14, 14.25, 15.7]) hall.ring('bronze', [0, -1.773, 0], r, 0.03, flat);
    // Scale only the surrounding architecture, about the pavement elevation.
    const height = royal ? 2.28 : 2.08;
    hall.frame.makeScale(royal ? 2.1 : 2, height, royal ? 1.72 : 1.62)
      .setPosition(0, 1.77 * (height - 1), 0);
  }
  if (concept === 'A') royal(hall, grand);
  if (concept === 'B') observatory(hall);
  if (concept === 'C') sanctuary(hall, grand);
  return hall.finish();
}
