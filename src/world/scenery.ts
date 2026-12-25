import * as THREE from "three";
import { Builder } from "./builder";
import { at, halfWidth, heading, height, level, nearest, noise, rng, coastX } from "./terrain";
import { POS } from "../sim/model";

/** Décor fixe de toutes les zones. */
export function buildScenery() {
  const b = new Builder();
  const r = rng(12345);
  forests(b, r);
  mountainSource(b, r);
  industry(b, r);
  city(b, r);
  farm(b);
  marsh(b, r);
  coast(b, r);
  stations(b);
  roads(b);
  riverbanks(b, rng(555));
  return b.mesh();
}

export const pine = (b: Builder, p: THREE.Vector3, k: number, tone: string) => {
  b.cyl(0.07 * k, 0.1 * k, 0.35 * k, "#6b4a32", p.x, p.y - 0.05, p.z, 5);
  b.cone(0.5 * k, 0.8 * k, tone, p.x, p.y + 0.22 * k, p.z, 6);
  b.cone(0.38 * k, 0.7 * k, tone, p.x, p.y + 0.6 * k, p.z, 6);
};
export const leafy = (b: Builder, p: THREE.Vector3, k: number, tone: string) => {
  b.cyl(0.07 * k, 0.1 * k, 0.6 * k, "#73513a", p.x, p.y - 0.05, p.z, 5);
  b.ball(0.48 * k, tone, p.x, p.y + 0.85 * k, p.z);
  b.ball(0.32 * k, tone, p.x + 0.25 * k, p.y + 0.65 * k, p.z + 0.1 * k);
};

function forests(b: Builder, r: () => number) {
  let placed = 0;
  for (let i = 0; i < 3200 && placed < 900; i++) {
    const x = -61 + r() * 108, z = -33 + r() * 66;
    const { d, s } = nearest(x, z);
    if (d < halfWidth(s) + 1.8) continue;
    const y = height(x, z);
    if (y > 9.8 || x > coastX(z) - 5) continue;
    // zones aménagées dégagées
    if (s > 0.24 && s < 0.71 && d < 15) continue;
    if (s >= 0.71 && s < 0.83 && d < 8) continue;
    if (x > -28 && noise(x * 0.16, z * 0.16) < 0.52) continue;
    const p = new THREE.Vector3(x, y, z);
    const k = 0.7 + r() * 0.7;
    if (x < -20 || r() < 0.25) pine(b, p, k, r() < 0.5 ? "#2f6b45" : "#3b7d4a");
    else leafy(b, p, k, ["#5b9a46", "#78ad48", "#498a45", "#94b84e"][Math.floor(r() * 4)]);
    placed++;
  }
}

function mountainSource(b: Builder, r: () => number) {
  for (let i = 0; i < 26; i++) {
    const s = r() * 0.12;
    const off = (r() < 0.5 ? -1 : 1) * (halfWidth(s) + 0.1 + r() * 0.8);
    const p = at(s, off);
    b.ball(0.2 + r() * 0.5, r() < 0.5 ? "#8d8b84" : "#a3a097", p.x, p.y, p.z);
  }
  const src = at(0.0, 0);
  b.ball(1.3, "#77756f", src.x - 1.1, src.y - 0.2, src.z - 0.7);
  b.ball(1.0, "#8b8982", src.x - 0.6, src.y - 0.3, src.z + 1.1);
  // refuge de montagne
  const h = at(0.11, 5);
  b.group(h, 0.4, () => {
    b.box(1.6, 0.9, 1.1, "#9a6a43");
    b.roof(1.8, 0.7, 1.4, "#5d3b2e", 0, 0.9, 0);
    b.box(0.3, 0.5, 0.05, "#3c2a20", 0.2, 0, 0.56);
  });
}

function factoryHall(b: Builder, w: number, d: number, h: number, wall: string, roof: string) {
  b.box(w, h, d, wall);
  const n = Math.max(2, Math.round(w / 0.9));
  for (let i = 0; i < n; i++) b.roof(d, 0.42, w / n, roof, -w / 2 + (i + 0.5) * (w / n), h, 0);
  for (let i = 0; i < n; i++) b.box(0.4, 0.35, 0.05, "#335c78", -w / 2 + (i + 0.5) * (w / n), h * 0.45, d / 2);
  b.box(0.55, 0.65, 0.06, "#44403c", w / 2 - 0.5, 0, d / 2 + 0.01);
}

export const chimneyTops: THREE.Vector3[] = [];
function chimney(b: Builder, p: THREE.Vector3, h: number) {
  b.cyl(0.24, 0.36, h, "#c9c2b8", p.x, p.y, p.z);
  b.cyl(0.27, 0.28, 0.35, "#c2412f", p.x, p.y + h - 0.7, p.z);
  b.cyl(0.29, 0.3, 0.3, "#c2412f", p.x, p.y + h - 1.6, p.z);
  chimneyTops.push(new THREE.Vector3(p.x, p.y + h + 0.1, p.z));
}

function industry(b: Builder, r: () => number) {
  chimneyTops.length = 0;
  const hall = (s: number, off: number, w: number, d: number, h: number, wall: string, roof: string) => {
    b.group(at(s, off), heading(s), () => factoryHall(b, w, d, h, wall, roof));
  };
  // bâtiments à l'origine des rejets
  hall(POS.thermal, 7.6, 3.2, 2.2, 1.9, "#b9b4ac", "#6f7780");
  hall(POS.wastewater + 0.004, 7.0, 3.0, 2.4, 1.4, "#d9c5a1", "#a4533c");
  hall(POS.metals + 0.006, 6.6, 2.4, 2.0, 1.2, "#a9b6b4", "#56707a");
  hall(0.315, 11.8, 4.2, 2.4, 1.3, "#cbbfae", "#7c6a5e");
  hall(0.39, 10.5, 3.4, 2.2, 1.5, "#c4b59b", "#8a5a45");
  chimney(b, at(0.26, 10.3), 5.2);
  chimney(b, at(0.282, 10.6), 4.4);
  chimney(b, at(0.35, 10.0), 4.8);
  // parc de stockage
  for (const [s, off] of [[0.366, 6.4], [0.385, 6.3], [0.368, 8.8]] as const) {
    const p = at(s, off);
    b.cyl(0.75, 0.75, 1.5, "#e4e0d6", p.x, p.y, p.z, 14);
    b.cone(0.78, 0.25, "#bdb8ac", p.x, p.y + 1.5, p.z, 14);
    b.cyl(0.77, 0.77, 0.14, "#b0553a", p.x, p.y + 1.0, p.z, 14);
  }
  // rack de tuyaux
  for (let s = 0.27; s < 0.395; s += 0.012) {
    const p = at(s, 9.1), q = at(s + 0.012, 9.1);
    b.box(0.12, 0.9, 0.12, "#6b6f73", p.x, p.y, p.z);
    b.pipe(p.clone().add(new THREE.Vector3(0, 0.95, 0)), q.clone().add(new THREE.Vector3(0, 0.95, 0)), 0.09, "#c9a23b");
    b.pipe(p.clone().add(new THREE.Vector3(0, 0.75, 0)), q.clone().add(new THREE.Vector3(0, 0.75, 0)), 0.07, "#8aa0a8");
  }
  // clôture et conteneurs
  for (let s = 0.252; s < 0.42; s += 0.006) {
    const p = at(s, 13.6);
    b.box(0.07, 0.45, 0.07, "#5e5a52", p.x, p.y, p.z);
  }
  const cols = ["#3b7ea1", "#b8543b", "#d9a441", "#4f7d5a"];
  for (let i = 0; i < 16; i++) {
    const s = 0.27 + r() * 0.13;
    b.group(at(s, 12.9 + r() * 0.4), heading(s), () => b.box(0.9, 0.42, 0.45, cols[i % 4]));
  }

  details(b, r);

  // ── Exutoires ──
  const W = (s: number) => halfWidth(s);
  // canal de refroidissement
  {
    const s = POS.thermal;
    const a = at(s, 6.5), e = at(s, W(s) + 0.15);
    const yTop = level(s) + 0.55;
    const len = Math.hypot(a.x - e.x, a.z - e.z);
    b.group(new THREE.Vector3((a.x + e.x) / 2, yTop - 0.3, (a.z + e.z) / 2), heading(s), () => {
      b.box(0.9, 0.14, len, "#a7a39a");
      b.box(0.14, 0.45, len, "#c4c0b6", -0.45, 0, 0);
      b.box(0.14, 0.45, len, "#c4c0b6", 0.45, 0, 0);
      b.box(0.72, 0.1, len, "#8fc7d6", 0, 0.14, 0);
    });
  }
  const outfall = (s: number, from: number, radius: number, color: string) => {
    const a = at(s, from), e = at(s, W(s) + 0.45);
    a.y = e.y = level(s) + 0.55;
    b.pipe(a, e, radius, color);
    b.group(e, heading(s), () => {
      b.box(radius * 3, 0.55, 0.3, "#8d8a83", 0, -0.7, -0.1);
      b.add(new THREE.TorusGeometry(radius, radius * 0.28, 6, 12), "#3f3b36", 0, 0, 0.05);
    });
  };
  outfall(POS.wastewater, 6.0, 0.3, "#8b9097");
  outfall(POS.metals, 5.8, 0.14, "#9a5a32");
  // bassin et cuve à fioul au bord de l'eau
  {
    const s = POS.oil;
    const p = at(s, W(s) + 2.1);
    b.cyl(1.05, 1.05, 0.12, "#77736a", p.x, p.y - 0.02, p.z, 16);
    b.cyl(0.9, 0.9, 1.6, "#d8d3c6", p.x, p.y, p.z, 16);
    b.cone(0.93, 0.3, "#a9a498", p.x, p.y + 1.6, p.z, 16);
    b.cyl(0.92, 0.92, 0.18, "#3c3c54", p.x, p.y + 0.55, p.z, 16);
    b.pipe(new THREE.Vector3(p.x, p.y + 0.3, p.z), new THREE.Vector3(p.x, p.y + 0.3, p.z).lerp(at(0.366, 6.4).add(new THREE.Vector3(0, 0.3, 0)), 1), 0.08, "#6b6f73");
  }
}

/** détails d'usine : voie de service, quais, échelles, passerelles, palettes, lampadaires, ouvriers */
function details(b: Builder, r: () => number) {
  // voie de service
  for (let s = 0.258; s < 0.414; s += 0.006) {
    b.group(at(s, 14.8), heading(s), () => {
      b.box(0.85, 0.06, 1.5, "#5c5f62", 0, 0.0, 0);
      b.box(0.35, 0.02, 0.06, "#f4e7a1", 0, 0.06, 0);
    });
  }
  // bâtiment administratif vitré
  b.group(at(0.405, 7.2), heading(0.405), () => {
    b.box(1.9, 1.7, 1.2, "#dfe6ea");
    b.box(2.0, 0.1, 1.3, "#4b5a66", 0, 1.7, 0);
    for (let y = 0.25; y < 1.5; y += 0.45) for (let x = -0.7; x <= 0.71; x += 0.35) b.box(0.24, 0.26, 0.03, "#3d7ea6", x, y, 0.61);
    b.box(0.3, 0.3, 0.3, "#8d9399", 0.5, 1.8, 0);
  });
  // cuves verticales avec échelles et passerelle
  for (const [k, s] of [0.296, 0.303, 0.31].entries()) {
    const p = at(s, 9.9);
    b.cyl(0.38, 0.38, 2.2 + k * 0.15, "#cdd5da", p.x, p.y, p.z, 12);
    b.ball(0.38, "#b7c0c7", p.x, p.y + 2.2 + k * 0.15, p.z);
    for (let y = 0.2; y < 2.1; y += 0.22) b.box(0.22, 0.03, 0.03, "#5a5f66", p.x, p.y + y, p.z + 0.42);
    b.cyl(0.41, 0.41, 0.08, "#3f7f95", p.x, p.y + 1.4, p.z, 12);
  }
  b.pipe(at(0.296, 9.9).add(new THREE.Vector3(0, 2.3, 0)), at(0.31, 9.9).add(new THREE.Vector3(0, 2.3, 0)), 0.05, "#e0a526");
  // quais de chargement, palettes et fûts
  for (let i = 0; i < 26; i++) {
    const s = 0.265 + r() * 0.14;
    const off = 12 + r() * 0.3;
    const p = at(s, off);
    if (i % 3) {
      b.box(0.35, 0.07, 0.35, "#a9774a", p.x, p.y, p.z);
      b.box(0.3, 0.25 + r() * 0.2, 0.3, "#c9a26b", p.x, p.y + 0.07, p.z);
    } else for (let k = 0; k < 3; k++) b.cyl(0.11, 0.11, 0.32, ["#2f6f9f", "#d9462f", "#3f8f5a"][(i + k) % 3], p.x + k * 0.24, p.y, p.z + (k % 2) * 0.12, 8);
  }
  // lampadaires le long de la voie
  for (let s = 0.262; s < 0.415; s += 0.022) {
    const p = at(s, 13.95);
    b.cyl(0.035, 0.05, 1.5, "#4a4f55", p.x, p.y, p.z, 5);
    b.box(0.22, 0.09, 0.14, "#ffe9a8", p.x, p.y + 1.48, p.z);
  }
  // personnel en gilet
  for (const [s, off] of [[0.3, 5.2], [0.306, 5.4], [0.343, 4.8], [0.376, 4.7], [0.27, 5.0], [0.4, 8.6]] as const) {
    const p = at(s, off);
    b.cyl(0.08, 0.1, 0.32, "#ff8c1a", p.x, p.y, p.z, 6);
    b.ball(0.09, "#f1c7a0", p.x, p.y + 0.41, p.z);
    b.ball(0.095, "#ffd23f", p.x, p.y + 0.46, p.z);
  }
}

/** herbes, fleurs et rochers qui habillent les berges */
function riverbanks(b: Builder, r: () => number) {
  for (let i = 0; i < 1100; i++) {
    const s = 0.09 + r() * 0.85;
    if (s > 0.47 && s < 0.58) continue;
    const off = (r() < 0.5 ? -1 : 1) * (halfWidth(s) + 0.55 + r() * r() * 3.5);
    const p = at(s, off);
    if (p.x > coastX(p.z) - 5) continue;
    if (i % 9 === 0) b.ball(0.08 + r() * 0.14, "#9a978d", p.x, p.y, p.z);
    else if (i % 4 === 0) b.ball(0.06, ["#ffd23f", "#ffffff", "#e879a6", "#9b8cf0"][i % 3 + (r() < 0.3 ? 1 : 0)], p.x, p.y + 0.09, p.z);
    else b.cone(0.07, 0.22 + r() * 0.2, r() < 0.5 ? "#5f9e3f" : "#86b84c", p.x, p.y - 0.03, p.z, 3);
  }
}

function house(b: Builder, p: THREE.Vector3, ry: number, wall: string, roof: string, k: number) {
  b.group(p, ry, () => {
    b.box(1.0, 0.75, 0.85, wall);
    b.roof(1.15, 0.5, 1.05, roof, 0, 0.75, 0);
    b.box(0.2, 0.35, 0.04, "#5a3f2e", 0.2, 0, 0.43);
    b.box(0.2, 0.2, 0.04, "#3f6d8c", -0.22, 0.3, 0.43);
  }, k);
}

function city(b: Builder, r: () => number) {
  const walls = ["#f1e3c8", "#e9b98d", "#f3d6b0", "#dbe3ea", "#f5f0e4"];
  const roofs = ["#b9533f", "#8f3f35", "#c9704a", "#546a86"];
  for (let s = 0.478; s < 0.575; s += 0.0135) {
    for (const side of [1, -1]) {
      for (let row = 0; row < (side > 0 ? 4 : 2); row++) {
        const off = side * (halfWidth(s) + 2.4 + row * 2.1 + r() * 0.3);
        if (Math.abs(s - 0.548) < 0.008) continue;
        const p = at(s, off);
        if (side > 0 && row > 1 && r() < 0.45) {
          const h = 1.5 + r() * 1.6;
          b.group(p, heading(s), () => {
            b.box(1.05, h, 0.95, walls[Math.floor(r() * 5)]);
            b.box(1.15, 0.12, 1.05, "#6d6a66", 0, h, 0);
            for (let y = 0.3; y < h - 0.2; y += 0.45) b.box(0.85, 0.2, 0.03, "#4c7896", 0, y, 0.49);
          });
        } else house(b, p, heading(s) + (side > 0 ? 0 : Math.PI), walls[Math.floor(r() * 5)], roofs[Math.floor(r() * 4)], 0.9 + r() * 0.25);
      }
    }
  }
  // église
  b.group(at(0.515, 11.5), heading(0.515), () => {
    b.box(2.2, 1.4, 1.2, "#e8dcc4");
    b.roof(2.3, 0.7, 1.35, "#71453a", 0, 1.4, 0);
    b.box(0.8, 3, 0.8, "#e8dcc4", -1.4, 0, 0);
    b.cone(0.65, 1.5, "#4d5e78", -1.4, 3, 0, 4);
  });
  // quais
  for (let s = 0.48; s < 0.575; s += 0.006) {
    for (const side of [1, -1]) {
      const p = at(s, side * (halfWidth(s) + 0.85));
      b.group(p, heading(s), () => {
        b.box(0.78, 0.5, 0.45, "#b9ad97", 0, -0.4, 0);
        b.box(0.06, 0.3, 0.06, "#4a4a4a", 0, 0.1, 0);
      });
    }
  }
  // pont
  {
    const s = 0.548, w = halfWidth(s);
    const a = at(s, w + 1.4), c = at(s, -w - 1.4);
    const y = level(s) + 1.0;
    b.group(new THREE.Vector3((a.x + c.x) / 2, y, (a.z + c.z) / 2), heading(s), () => {
      b.box(1.2, 0.18, 2 * w + 3.2, "#c8bba2");
      b.box(0.1, 0.25, 2 * w + 3.2, "#8b7e69", -0.55, 0.18, 0);
      b.box(0.1, 0.25, 2 * w + 3.2, "#8b7e69", 0.55, 0.18, 0);
      for (const z of [-w * 0.55, w * 0.55]) b.box(1.0, 1.4, 0.35, "#a99c85", 0, -1.4, z);
    });
  }
  // prise d'eau potable
  b.group(at(0.505, -(halfWidth(0.505) + 0.9)), heading(0.505), () => {
    b.box(0.9, 0.7, 0.8, "#7fb3d5", 0, 0.1, 0.3);
    b.box(1.0, 0.12, 0.9, "#2f5d80", 0, 0.8, 0.3);
    b.pipe(new THREE.Vector3(0, 0.3, 0), new THREE.Vector3(0, -0.35, -0.9), 0.1, "#2f5d80");
  });
}

export const FIELDS = [
  { s: 0.6, off: -5.2 }, { s: 0.632, off: -5.4 }, { s: 0.664, off: -5.4 }, { s: 0.692, off: -5.6 },
  { s: 0.605, off: -9.4 }, { s: 0.638, off: -9.6 }, { s: 0.67, off: -9.8 }, { s: 0.62, off: 6.2 }, { s: 0.657, off: 6.4 },
];

function farm(b: Builder) {
  for (const fd of FIELDS) {
    const p = at(fd.s, fd.off);
    b.group(p, heading(fd.s), () => b.box(3.4, 0.14, 3.2, "#8a6642", 0, -0.06, 0));
  }
  // canal d'irrigation
  const s = 0.615;
  b.pipe(at(s, -(halfWidth(s) + 0.1)).add(new THREE.Vector3(0, 0.12, 0)), at(s, -11).add(new THREE.Vector3(0, 0.1, 0)), 0.13, "#5da9c9");
  b.group(at(0.615, -(halfWidth(0.615) + 0.7)), heading(0.615), () => b.box(0.5, 0.55, 0.5, "#c0563f"));
  b.group(at(0.68, -13), heading(0.68), () => {
    b.box(2.4, 1.2, 1.6, "#b3452f");
    b.roof(2.6, 0.8, 1.9, "#5a5654", 0, 1.2, 0);
    b.box(0.7, 0.8, 0.05, "#f0e6d2", 0, 0, 0.81);
    b.cyl(0.55, 0.55, 2.4, "#cfd4d6", 2.0, 0, 0, 12);
    b.ball(0.55, "#aab2b6", 2.0, 2.4, 0, 1);
  });
  house(b, at(0.595, -13.2), heading(0.595), "#f3e6c9", "#a9503c", 1.3);
}

function marsh(b: Builder, r: () => number) {
  for (let i = 0; i < 14; i++) {
    const s = 0.715 + r() * 0.095;
    const off = (r() < 0.5 ? -1 : 1) * (halfWidth(s) + 1.2 + r() * 4);
    const p = at(s, off);
    const k = 0.6 + r() * 1.1;
    // mare irrégulière : contour boueux, eau sombre, joncs sur la rive
    for (let j = 0; j < 4; j++) {
      const dx = (r() - 0.5) * k * 1.1, dz = (r() - 0.5) * k * 0.8, q = k * (0.45 + r() * 0.3);
      b.cyl(q * 1.16, q * 1.2, 0.04, "#6f7a48", p.x + dx, p.y, p.z + dz, 9);
      b.cyl(q, q, 0.05, j % 2 ? "#2f6a68" : "#356f66", p.x + dx, p.y + 0.012 + j * 0.001, p.z + dz, 9);
    }
    for (let j = 0; j < 12; j++) {
      const a = r() * Math.PI * 2;
      b.cone(0.05, 0.35 + r() * 0.35, j % 3 ? "#6f9a3c" : "#a8a24e", p.x + Math.cos(a) * k * 0.95, p.y, p.z + Math.sin(a) * k * 0.75, 3);
    }
    if (r() < 0.6) b.cyl(0.18, 0.18, 0.04, "#6fae52", p.x + k * 0.3, p.y + 0.05, p.z, 7);
  }
  // passerelle et observatoire
  for (let i = 0; i < 16; i++) {
    const p = at(0.775, -(halfWidth(0.775) + 0.6 + i * 0.36));
    b.group(p, heading(0.775), () => b.box(0.7, 0.1, 0.3, "#a07b52", 0, 0.22, 0));
  }
  b.group(at(0.775, -(halfWidth(0.775) + 6.8)), heading(0.775), () => {
    for (const x of [-0.5, 0.5]) for (const z of [-0.4, 0.4]) b.box(0.1, 1, 0.1, "#6b4e34", x, 0, z);
    b.box(1.3, 0.6, 1.1, "#a07b52", 0, 1, 0);
    b.roof(1.5, 0.45, 1.35, "#5b4a3a", 0, 1.6, 0);
  });
}

function coast(b: Builder, r: () => number) {
  // village de pêcheurs
  const walls = ["#fff4e0", "#8fc3d9", "#f2a68a", "#f7d774"];
  for (let i = 0; i < 9; i++) {
    const z = -8 - (i % 3) * 3.2 - r();
    const x = 40 + Math.floor(i / 3) * 2.2 + r() * 0.6;
    house(b, new THREE.Vector3(x, height(x, z), z), r() * 0.5 - 0.25, walls[i % 4], "#a24c3c", 0.95);
  }
  // jetée
  for (let i = 0; i < 11; i++) {
    const x = coastX(-9) - 2 + i * 0.8;
    b.box(0.8, 0.14, 1.1, "#9b7a55", x, 0.34, -9);
    b.box(0.12, 1.1, 0.12, "#66503a", x, -0.7, -9.45);
    b.box(0.12, 1.1, 0.12, "#66503a", x, -0.7, -8.55);
  }
  // phare
  const lx = coastX(-22) - 1.6;
  const ly = height(lx, -22);
  b.cyl(1.2, 1.5, 0.5, "#8f8a80", lx, ly - 0.2, -22);
  for (let i = 0; i < 4; i++) b.cyl(0.62 - i * 0.07, 0.69 - i * 0.07, 0.9, i % 2 ? "#d0453a" : "#f7f4ee", lx, ly + 0.25 + i * 0.9, -22, 12);
  b.cyl(0.38, 0.38, 0.45, "#ffe27a", lx, ly + 3.85, -22, 10);
  b.cone(0.55, 0.5, "#b13a30", lx, ly + 4.3, -22, 10);
}

function stations(b: Builder) {
  for (const s of [POS.stationA, POS.stationB, POS.stationC]) {
    const off = -(halfWidth(s) + 0.55);
    b.group(at(s, off), heading(s), () => {
      b.box(0.8, 0.14, 0.8, "#8e8e88", 0, -0.04, 0);
      b.box(0.12, 1.5, 0.12, "#e7e7e2", 0, 0, 0);
      b.box(0.55, 0.45, 0.35, "#f6b63b", 0, 0.65, 0);
      b.add(new THREE.BoxGeometry(0.75, 0.05, 0.5), "#24466e", 0, 1.55, 0, 0.45, 0, 0);
      b.pipe(new THREE.Vector3(0, 0.65, 0), new THREE.Vector3(0, -0.45, -1.0), 0.04, "#333");
    });
  }
}

function roads(b: Builder) {
  for (let s = 0.22; s < 0.7; s += 0.0045) {
    const p = at(s, 15);
    b.group(p, heading(s), () => {
      b.box(0.62, 0.12, 1.1, "#55585c", 0, -0.02, 0);
      if (Math.round(s * 222) % 2) b.box(0.3, 0.02, 0.08, "#f2efe2", 0, 0.1, 0);
    });
  }
}
