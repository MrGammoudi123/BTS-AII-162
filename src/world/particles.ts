import * as THREE from "three";

type P = { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number };

export type EmitterOpts = {
  color: string; max: number; size: number; life: number; rate: number;
  pos: THREE.Vector3; vel: THREE.Vector3; spread?: number; gravity?: number; grow?: number;
  opacity?: number; jitter?: number; floor?: number;
};

/** Petit système de particules instanciées : fumée, vapeur, jets de rejets, bulles… */
export class Emitter {
  mesh: THREE.InstancedMesh;
  strength = 0;
  private ps: P[] = [];
  private acc = 0;
  private m = new THREE.Matrix4();

  constructor(private o: EmitterOpts) {
    this.mesh = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1, 0),
      new THREE.MeshLambertMaterial({ color: o.color, transparent: true, opacity: o.opacity ?? 0.9, depthWrite: (o.opacity ?? 0.9) > 0.8 }),
      o.max,
    );
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = 3;
  }

  update(dt: number) {
    const o = this.o;
    this.acc += dt * o.rate * Math.min(1.6, this.strength);
    const sp = o.spread ?? 0.2, j = o.jitter ?? 0.1;
    while (this.acc > 1) {
      this.acc -= 1;
      if (this.ps.length >= o.max) continue;
      const r = () => Math.random() - 0.5;
      this.ps.push({
        x: o.pos.x + r() * j, y: o.pos.y + r() * j * 0.5, z: o.pos.z + r() * j,
        vx: o.vel.x + r() * sp, vy: o.vel.y + r() * sp, vz: o.vel.z + r() * sp,
        age: 0, life: o.life * (0.7 + Math.random() * 0.6),
      });
    }
    let n = 0;
    for (let i = this.ps.length - 1; i >= 0; i--) {
      const p = this.ps[i];
      p.age += dt;
      if (p.age > p.life) { this.ps.splice(i, 1); continue; }
      p.vy -= (o.gravity ?? 0) * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (o.floor !== undefined && p.y < o.floor) { p.y = o.floor; p.vy = 0; p.vx *= 0.92; p.vz *= 0.92; }
      const k = p.age / p.life;
      const s = o.size * (1 + (o.grow ?? 0) * k) * Math.min(1, k * 6) * (1 - k * k * k);
      this.m.makeScale(s, s, s).setPosition(p.x, p.y, p.z);
      this.mesh.setMatrixAt(n++, this.m);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
