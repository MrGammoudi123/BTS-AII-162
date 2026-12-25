import * as THREE from "three";

/** Géographie de la vallée : tout est placé en coordonnées « rivière » (s, décalage). */
const PTS: [number, number][] = [
  [-52, -17], [-43, -10], [-33, -13], [-24, -6], [-14, -2], [-5, -6],
  [4, -3], [13, 4], [23, 3], [32, -2], [41, 2], [49, 3], [56, 3],
];
export const curve = new THREE.CatmullRomCurve3(PTS.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, "catmullrom", 0.5);
curve.arcLengthDivisions = 600;

export const BOUNDS = { x0: -62, x1: 62, z0: -34, z1: 34, bottom: -6 };

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export { smooth };

/** altitude de la surface de l'eau */
export const level = (s: number) => 0.14 + 3.6 * Math.pow(1 - s, 2.4) + 3.2 * (1 - smooth(0.045, 0.085, s));

/** demi-largeur du lit */
export const halfWidth = (s: number) =>
  0.65 + 1.7 * s + 1.0 * smooth(0.7, 0.76, s) * (1 - smooth(0.8, 0.86, s)) + 2.8 * smooth(0.91, 1, s);

function hash(x: number, z: number) {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return n - Math.floor(n);
}
export function noise(x: number, z: number) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** générateur pseudo-aléatoire déterministe */
export function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

const SAMPLES = 500;
const samples = Array.from({ length: SAMPLES + 1 }, (_, i) => curve.getPointAt(i / SAMPLES));

export function nearest(x: number, z: number) {
  let best = 1e9, bi = 0;
  for (let i = 0; i <= SAMPLES; i++) {
    const dx = samples[i].x - x, dz = samples[i].z - z;
    const d = dx * dx + dz * dz;
    if (d < best) { best = d; bi = i; }
  }
  return { d: Math.sqrt(best), s: bi / SAMPLES };
}

const gauss = (x: number, z: number, cx: number, cz: number, r: number) =>
  Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (r * r));

export const coastX = (z: number) => 48.5 + Math.sin(z * 0.21) * 2.2 + Math.sin(z * 0.07 + 2) * 2;

/** altitude du fond de vallée, lissée pour éviter les « coutures » loin des méandres */
function floorLevel(x: number, z: number, dmin: number) {
  let sum = 0, weight = 0;
  for (let i = 0; i <= SAMPLES; i += 5) {
    const d = Math.hypot(samples[i].x - x, samples[i].z - z);
    const k = Math.exp(-(d - dmin) / 3.5);
    sum += level(i / SAMPLES) * k;
    weight += k;
  }
  return sum / weight;
}

export function height(x: number, z: number): number {
  const { d, s } = nearest(x, z);
  const yw = level(s), w = halfWidth(s);
  const floor = THREE.MathUtils.lerp(yw, floorLevel(x, z, d), smooth(w + 1.5, w + 7, d)) + 0.42;
  const n = noise(x * 0.11, z * 0.11) * 0.7 + noise(x * 0.29, z * 0.29) * 0.3;
  // collines éloignées de la rivière
  const far = smooth(w + 9, w + 22, d);
  let h = floor + far * (n * 4.2 - 0.6) + smooth(w + 2, w + 8, d) * (noise(x * 0.4, z * 0.4) - 0.5) * 0.18;
  // massif montagneux à l'ouest
  const west = smooth(-24, -46, x);
  if (west > 0) {
    const peaks =
      15 * gauss(x, z, -52, -29, 10) + 11 * gauss(x, z, -59, -4, 8) + 10 * gauss(x, z, -38, -29, 8) +
      9 * gauss(x, z, -53, 16, 10) + 6 * gauss(x, z, -36, 14, 9) + 7 * gauss(x, z, -61, -20, 7);
    const crag = Math.abs(noise(x * 0.23, z * 0.23) - 0.5) * 7 + (noise(x * 0.6, z * 0.6) - 0.5) * 1.8;
    h += (peaks + n * 3 * west + crag * smooth(3, 9, peaks)) * smooth(w + 0.5, w + 9, d);
    h += west * 2.2 * smooth(w, w + 3, d) * smooth(-40, -48, x);
  }
  // lit de la rivière
  if (d < w + 1.3) {
    const bed = yw - 0.25 - 0.75 * Math.max(0, 1 - (d / w) ** 2);
    const bank = d < w ? bed : THREE.MathUtils.lerp(yw - 0.25, h, smooth(w, w + 1.3, d));
    h = bank;
  }
  // littoral et mer
  const cx = coastX(z);
  const sea = smooth(cx - 1.5, cx + 3.5, x);
  if (sea > 0) {
    const target = d < w + 0.5 ? Math.min(h, -0.7) : -1.8;
    h = THREE.MathUtils.lerp(h, target, sea);
  }
  if (x > cx - 8 && d > w + 1.3) h = THREE.MathUtils.lerp(h, Math.min(h, 0.45), smooth(cx - 8, cx - 3, x));
  return h;
}

export function tangentAt(s: number) {
  return curve.getTangentAt(Math.max(0, Math.min(1, s))).setY(0).normalize();
}

/** point à la position s, décalé de `off` (positif = rive nord, au fond) */
export function at(s: number, off = 0): THREE.Vector3 {
  const p = curve.getPointAt(Math.max(0, Math.min(1, s)));
  const t = tangentAt(s);
  const x = p.x + t.z * off, z = p.z - t.x * off;
  const y = Math.abs(off) < halfWidth(s) ? level(s) : height(x, z);
  return new THREE.Vector3(x, y, z);
}

/** rotation Y pour aligner l'axe X local sur le courant (l'axe +Z local pointe alors au sud) */
export const heading = (s: number) => {
  const t = tangentAt(s);
  return Math.atan2(-t.z, t.x);
};

function terrainColor(x: number, z: number, y: number, c: THREE.Color) {
  const { d, s } = nearest(x, z);
  const w = halfWidth(s), yw = level(s);
  const n = noise(x * 0.22, z * 0.22), m = noise(x * 0.9, z * 0.9);
  c.set("#7fae4f").lerp(new THREE.Color("#a9c25a"), n).lerp(new THREE.Color("#5d9148"), m * 0.45);
  const off = Math.abs(d);
  // zone industrielle
  if (s > 0.245 && s < 0.425 && off < 15 && off > w + 1.1 && sideOf(x, z, s) > 0) {
    c.set("#b5a993").lerp(new THREE.Color("#9d9486"), m);
  }
  // ville
  if (s > 0.47 && s < 0.575 && off < 12 && off > w + 0.9) c.set("#cfc6b4").lerp(new THREE.Color("#b9b3a4"), m);
  if (y > 6.5) c.lerp(new THREE.Color("#8d8270").lerp(new THREE.Color("#5f6468"), noise(x * 0.55, z * 0.55)), smooth(6.5, 9, y + n * 2));
  if (y > 13.5) c.lerp(new THREE.Color("#f4f7fb"), smooth(13.5, 14.8, y + (noise(x * 0.5, z * 0.5) - 0.5) * 4));
  if (x > coastX(z) - 6 && d > w) c.lerp(new THREE.Color("#ead7a1"), smooth(coastX(z) - 6, coastX(z) - 3, x));
  if (d < w + 0.9 && y < yw + 0.3) c.set("#a89a76").lerp(new THREE.Color("#7d7458"), m);
  if (y < -0.4) c.set("#b8a878").lerp(new THREE.Color("#31606a"), smooth(-0.4, -1.8, y));
  return c;
}

export function sideOf(x: number, z: number, s: number) {
  const p = curve.getPointAt(s), t = tangentAt(s);
  return Math.sign((x - p.x) * t.z - (z - p.z) * t.x);
}

export function buildTerrain(): THREE.Group {
  const group = new THREE.Group();
  const nx = 248, nz = 136;
  const { x0, x1, z0, z1, bottom } = BOUNDS;
  const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0, nx, nz);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const y = height(x, z);
    pos.setY(i, y);
    terrainColor(x, z, y, c).toArray(colors, i * 3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  group.add(mesh);

  // tranches du « diorama » (strates géologiques)
  const sideMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, side: THREE.DoubleSide });
  const edge = (ax: number, az: number, bx: number, bz: number, steps: number) => {
    const p: number[] = [], col: number[] = [];
    const layers = ["#8b6b47", "#6f523a", "#4c3a2d"];
    for (let i = 0; i < steps; i++) {
      const q = [i / steps, (i + 1) / steps].map((k) => {
        const x = ax + (bx - ax) * k, z = az + (bz - az) * k;
        return { x, z, y: height(x, z) };
      });
      for (let L = 0; L < 3; L++) {
        const yy = (top: number, k: number) => THREE.MathUtils.lerp(top, bottom, k / 3);
        const [a, b] = q;
        const v = [
          [a.x, yy(a.y, L), a.z], [b.x, yy(b.y, L), b.z], [b.x, yy(b.y, L + 1), b.z],
          [a.x, yy(a.y, L), a.z], [b.x, yy(b.y, L + 1), b.z], [a.x, yy(a.y, L + 1), a.z],
        ];
        c.set(layers[L]);
        v.forEach((pt) => { p.push(...pt); col.push(c.r, c.g, c.b); });
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    group.add(new THREE.Mesh(g, sideMat));
  };
  edge(x0, z1, x1, z1, 200);
  edge(x0, z0, x1, z0, 200);
  edge(x0, z0, x0, z1, 110);
  edge(x1, z0, x1, z1, 110);
  return group;
}
