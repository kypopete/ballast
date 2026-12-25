// Low-poly models for the demo, made in code so there is nothing to download.
import { THREE, Materials, mergeGeometries, paint } from './ballast.js';

const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

/** Merge [geometry, colour] pairs into one mesh that needs one material. */
export function mergePainted(parts) {
  return mergeGeometries(parts.map(([g, c]) => {
    const flat = g.index ? g.toNonIndexed() : g;
    flat.deleteAttribute('uv');
    return paint(flat, c);
  }));
}

// ---- road ---------------------------------------------------------------

function roundedRect(hx, hz, r) {
  const s = new THREE.Shape();
  s.moveTo(-hx + r, -hz);
  s.lineTo(hx - r, -hz).absarc(hx - r, -hz + r, r, -Math.PI / 2, 0);
  s.lineTo(hx, hz - r).absarc(hx - r, hz - r, r, 0, Math.PI / 2);
  s.lineTo(-hx + r, hz).absarc(-hx + r, hz - r, r, Math.PI / 2, Math.PI);
  s.lineTo(-hx, -hz + r).absarc(-hx + r, -hz + r, r, Math.PI, Math.PI * 1.5);
  return s;
}

export function roadRing({ x, z, r }, width) {
  const h = width / 2;
  const s = roundedRect(x + h, z + h, r + h);
  s.holes.push(new THREE.Path(roundedRect(x - h, z - h, Math.max(0.5, r - h)).getPoints(14).reverse()));
  return new THREE.ShapeGeometry(s, 14).rotateX(-Math.PI / 2);
}

export function dashes({ x, z, r }, mesh) {
  const path = roundedRect(x, z, r);
  const n = Math.floor(path.getLength() / 5.5);
  const m = new THREE.Matrix4();
  for (let i = 0; i < n; i++) {
    const p = path.getPointAt(i / n);
    const t = path.getTangentAt(i / n);
    m.makeRotationY(Math.atan2(t.x, -t.y)).setPosition(p.x, 0, -p.y);
    mesh.setMatrixAt(i, m);
  }
  return n;
}

// ---- town ---------------------------------------------------------------

const cityMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
cityMaterial.userData.shared = true;

export function buildingMesh(w, d, floors, color, rng) {
  const fh = 3.1;
  const h = floors * fh + 0.8;
  const base = new THREE.Color(color);
  const dark = base.clone().multiplyScalar(0.72);
  const glass = rng.pick(['#3d5a66', '#47636b', '#345058']);
  const parts = [[box(w, h, d, 0, h / 2), base], [box(w + 0.3, 0.45, d + 0.3, 0, h - 0.2), dark], [box(w + 0.2, 0.9, d + 0.2, 0, 0.45), dark]];
  const windows = (along, depth, turn) => {
    const n = Math.max(2, Math.floor(along / 2.7));
    for (let f = 0; f < floors; f++) {
      for (let i = 0; i < n; i++) {
        for (const s of [-1, 1]) {
          const lit = rng.chance(0.08);
          const g = box(1.25, 1.55, 0.12, (i - (n - 1) / 2) * (along / n), f * fh + 2.05, s * (depth / 2 + 0.01));
          if (turn) g.rotateY(Math.PI / 2);
          parts.push([g, lit ? '#ffd98a' : glass]);
        }
      }
    }
  };
  windows(w, d, false);
  windows(d, w, true);
  if (rng.chance(0.6)) parts.push([box(2.4, 1.5, 2.2, rng.range(-w / 5, w / 5), h + 0.6, rng.range(-d / 5, d / 5)), '#a9a59b']);
  const m = new THREE.Mesh(mergePainted(parts), cityMaterial);
  m.castShadow = m.receiveShadow = true;
  m.userData.height = h;
  return m;
}

export function treeLods([near, far]) {
  const make = (detail, sides) =>
    mergePainted([
      [new THREE.CylinderGeometry(0.13, 0.2, 2, sides).translate(0, 1, 0), '#7b5a3e'],
      [new THREE.IcosahedronGeometry(1.35, detail).scale(1, 1.1, 1).translate(0, 2.9, 0), '#6f8f45'],
      [new THREE.IcosahedronGeometry(0.95, detail).translate(0.75, 2.35, 0.35), '#5f8040'],
      [new THREE.IcosahedronGeometry(0.85, detail).translate(-0.6, 3.55, -0.3), '#86a351'],
    ]);
  return [{ geometry: make(1, 7), distance: near }, { geometry: make(0, 4), distance: far }];
}

export function crane() {
  const y = '#efb021';
  const parts = [[box(3, 0.6, 3, 0, 0.3), '#8b8f92'], [box(1.7, 1.7, 1.7, 0, 11), '#2f6f78'], [box(8.6, 0.28, 0.28, -3.6, 12.4, 0.5), y], [box(8.6, 0.28, 0.28, -3.6, 12.4, -0.5), y], [box(3.4, 0.5, 1.2, 1.9, 12.1), y], [box(1.4, 1.4, 1.5, 3, 11.4), '#6b6f73'], [box(0.7, 0.5, 1.4, -7, 12), '#3b434c']];
  for (const x of [-0.42, 0.42]) for (const z of [-0.42, 0.42]) parts.push([box(0.16, 12, 0.16, x, 6, z), y]);
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) {
    parts.push([box(1.05, 0.1, 0.1).rotateZ(i % 2 ? 0.7 : -0.7).translate(0, 1.2 + i * 1.15, s * 0.42), y]);
    parts.push([box(0.1, 0.1, 1.05).rotateX(i % 2 ? 0.7 : -0.7).translate(s * 0.42, 1.2 + i * 1.15, 0), y]);
  }
  const m = new THREE.Mesh(mergePainted(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }));
  m.castShadow = m.receiveShadow = true;
  return m;
}

// ---- breakable buildings ----------------------------------------------------

/** Facade panel with a painted band, centred like a plain box. */
function panel(w, h, d, main, band) {
  return mergePainted([[box(w, h, d), main], [box(w * 1.002, h * 0.22, d * 1.25, 0, h * 0.39), band]]);
}

/**
 * Floors of columns, slabs, wall panels and glass. The ground floor has only
 * columns and glass, which makes it the place to put charges.
 */
function block({ nx, nz, bay, floors, fh, wall, band, slab, column, surface }) {
  const out = [];
  const W = nx * bay;
  const D = nz * bay;
  const T = 0.3;
  const wx = panel(bay - 0.04, 1.1, 0.24, wall, band);
  const wz = panel(bay - 0.04, 1.1, 0.24, wall, band).rotateY(Math.PI / 2);
  for (let f = 0; f < floors; f++) {
    const y = f * fh;
    const ch = fh - T;
    for (let i = 0; i <= nx; i++) for (let k = 0; k <= nz; k++) {
      if (i > 0 && i < nx && k > 0 && k < nz) continue;
      out.push({ size: [0.5, ch, 0.5], position: [i * bay - W / 2, y + ch / 2, k * bay - D / 2], anchored: f === 0, color: column, shatter: 5 });
    }
    for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
      // Edge slabs reach out to cover the columns.
      const ex = [i === 0 ? 0.35 : 0, i === nx - 1 ? 0.35 : 0];
      const ez = [k === 0 ? 0.35 : 0, k === nz - 1 ? 0.35 : 0];
      out.push({ size: [bay + ex[0] + ex[1], T, bay + ez[0] + ez[1]], position: [(i + 0.5) * bay - W / 2 + (ex[1] - ex[0]) / 2, y + fh - T / 2, (k + 0.5) * bay - D / 2 + (ez[1] - ez[0]) / 2], color: slab, shatter: 7 });
    }
    const face = (along, at, turned) => {
      const len = bay - 0.5;
      const size = (h, t) => (turned ? [t, h, len] : [len, h, t]);
      const pos = (yy) => (turned ? [at, yy, along] : [along, yy, at]);
      if (f > 0) {
        out.push({ size: size(1.1, 0.24), position: pos(y + 0.55), surface, color: '#ffffff', chunkColor: wall, geometry: (turned ? wz : wx).clone().scale(turned ? 1 : len / (bay - 0.04), 1, turned ? len / (bay - 0.04) : 1), shatter: 5 });
        out.push({ size: size(ch - 1.1, 0.08), position: pos(y + 1.1 + (ch - 1.1) / 2), surface: 'glass', color: '#7fb4bd', shatter: 7 });
      } else out.push({ size: size(ch, 0.08), position: pos(y + ch / 2), surface: 'glass', color: '#7fb4bd', shatter: 7 });
    };
    for (let i = 0; i < nx; i++) for (const s of [-1, 1]) face((i + 0.5) * bay - W / 2, (s * D) / 2, false);
    for (let k = 0; k < nz; k++) for (const s of [-1, 1]) face((k + 0.5) * bay - D / 2, (s * W) / 2, true);
  }
  return out;
}

export const tower = () => block({ nx: 2, nz: 2, bay: 4.2, floors: 7, fh: 3.1, wall: '#e9dcc3', band: '#d8664a', slab: '#c9c1b2', column: '#b5ad9e', surface: 'concrete' });
export const offices = () => block({ nx: 2, nz: 3, bay: 4, floors: 4, fh: 3.1, wall: '#c8694c', band: '#f3e6cd', slab: '#cfc6b6', column: '#a55a42', surface: 'brick' });

// ---- car and person ---------------------------------------------------------

/** Turn a side view (z forward, y up) into a solid as wide as `w`. */
function profile(points, w, bevel) {
  const s = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: w - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 4 });
  return g.translate(0, 0, -(w - bevel * 2) / 2).rotateY(-Math.PI / 2);
}

export function carMesh() {
  const red = '#e2442b';
  const root = new THREE.Group();
  const shell = mergePainted([
    [profile([[-1.78, 0.12], [1.72, 0.12], [1.82, 0.34], [1.66, 0.52], [0.86, 0.6], [-1.72, 0.66], [-1.84, 0.4]], 1.72, 0.07), red],
    [profile([[-1.32, 0.66], [0.72, 0.62], [0.2, 1.1], [-0.96, 1.12]], 1.4, 0.06), '#26333b'],
    [profile([[-1.02, 1.1], [0.18, 1.1], [0.1, 1.17], [-0.94, 1.19]], 1.34, 0.03), red],
    [box(0.34, 0.015, 1.35, -0.32, 1.225, -0.42), '#fff3dc'], [box(0.34, 0.015, 1.35, 0.32, 1.225, -0.42), '#fff3dc'],
    [box(1.8, 0.16, 3.3, 0, 0.12), '#2a2d32'], [box(1.5, 0.05, 0.3, 0, 0.86, -1.74), '#2a2d32'], [box(0.06, 0.2, 0.2, 0.5, 0.76, -1.72), '#2a2d32'], [box(0.06, 0.2, 0.2, -0.5, 0.76, -1.72), '#2a2d32'],
    [box(0.9, 0.16, 0.06, 0, 0.28, 1.84), '#2a2d32'], [box(1.62, 0.19, 0.06, 0, 0.5, -1.9), '#2a2d32'], [box(0.42, 0.14, 0.04, 0, 0.29, -1.92), '#f4ead2'],
  ]);
  const body = new THREE.Mesh(shell, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.15 }));
  const lamps = new THREE.Mesh(mergeGeometries([box(0.34, 0.13, 0.08, 0.6, 0.42, 1.8), box(0.34, 0.13, 0.08, -0.6, 0.42, 1.8)]), Materials.glow('#fff0c8', 2.2));
  const tail = new THREE.Mesh(mergeGeometries([box(0.42, 0.11, 0.06, 0.56, 0.5, -1.92), box(0.42, 0.11, 0.06, -0.56, 0.5, -1.92)]), Materials.glow('#e01408', 1.5));
  root.add(body, lamps, tail);

  const R = 0.36;
  const tyre = mergePainted([
    [new THREE.CylinderGeometry(R, R, 0.27, 18).rotateZ(Math.PI / 2), '#222327'],
    [new THREE.CylinderGeometry(R * 0.62, R * 0.62, 0.285, 10).rotateZ(Math.PI / 2), '#eadfc9'],
    [box(0.295, R * 1.0, 0.09), '#8b8578'], [box(0.295, 0.09, R * 1.0), '#8b8578'],
  ]);
  const rubber = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
  const wheels = [[0.8, 1.16], [-0.8, 1.16], [0.8, -1.16], [-0.8, -1.16]].map(([x, z]) => {
    const object = new THREE.Mesh(tyre, rubber);
    root.add(object);
    return { position: [x, 0.28, z], radius: R, steers: z > 0, drives: true, object };
  });
  root.traverse((o) => (o.castShadow = o.receiveShadow = !!o.isMesh));
  return { root, wheels };
}

export function personMesh() {
  const root = new THREE.Group();
  const m = new THREE.Mesh(
    mergePainted([
      [new THREE.CapsuleGeometry(0.27, 0.42, 4, 12).translate(0, 0.98, 0), '#ee8b2d'],
      [box(0.56, 0.09, 0.5, 0, 1.05), '#fbf0c8'],
      [new THREE.CapsuleGeometry(0.11, 0.42, 3, 8).translate(0.14, 0.32, 0), '#2f4a5c'],
      [new THREE.CapsuleGeometry(0.11, 0.42, 3, 8).translate(-0.14, 0.32, 0), '#2f4a5c'],
      [new THREE.SphereGeometry(0.2, 14, 10).translate(0, 1.55, 0), '#c98a64'],
      [new THREE.SphereGeometry(0.235, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 1.58, 0), '#ffd23f'],
      [box(0.36, 0.035, 0.24, 0, 1.6, 0.18), '#ffd23f'],
      [new THREE.CapsuleGeometry(0.075, 0.42, 3, 8).rotateZ(0.22).translate(0.36, 1, 0), '#ee8b2d'],
      [new THREE.CapsuleGeometry(0.075, 0.42, 3, 8).rotateZ(-0.22).translate(-0.36, 1, 0), '#ee8b2d'],
    ]),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }),
  );
  m.castShadow = true;
  root.add(m);
  return root;
}
