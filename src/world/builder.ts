import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * Fusionne des centaines de formes simples en un seul maillage à couleurs par sommet :
 * un seul appel de dessin, donc fluide même sur téléphone.
 */
export class Builder {
  private parts: THREE.BufferGeometry[] = [];
  private stack: THREE.Matrix4[] = [new THREE.Matrix4()];

  /** place un sous-ensemble dans un repère local */
  group(p: THREE.Vector3, ry: number, fn: () => void, scale = 1) {
    const m = new THREE.Matrix4().compose(
      p, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(scale, scale, scale),
    );
    this.stack.push(this.top.clone().multiply(m));
    fn();
    this.stack.pop();
  }

  private get top() {
    return this.stack[this.stack.length - 1];
  }

  add(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.deleteAttribute("uv");
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1),
    );
    g.applyMatrix4(this.top.clone().multiply(m));
    const c = new THREE.Color(color);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(arr, i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
    this.parts.push(g);
  }

  /** boîte posée sur sa base */
  box(w: number, h: number, d: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0, ry = 0) {
    this.add(new THREE.BoxGeometry(w, h, d), color, x, y + h / 2, z, 0, ry, 0);
  }

  cyl(rt: number, rb: number, h: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0, seg = 10) {
    this.add(new THREE.CylinderGeometry(rt, rb, h, seg), color, x, y + h / 2, z);
  }

  /** tuyau entre deux points */
  pipe(a: THREE.Vector3, b: THREE.Vector3, r: number, color: THREE.ColorRepresentation) {
    const dir = b.clone().sub(a);
    const g = new THREE.CylinderGeometry(r, r, dir.length(), 8);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()));
    const mid = a.clone().add(b).multiplyScalar(0.5);
    this.add(g, color, mid.x, mid.y, mid.z);
  }

  cone(r: number, h: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0, seg = 7) {
    this.add(new THREE.ConeGeometry(r, h, seg), color, x, y + h / 2, z);
  }

  ball(r: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0, detail = 0) {
    this.add(new THREE.IcosahedronGeometry(r, detail), color, x, y, z);
  }

  /** toit à deux pans */
  roof(w: number, h: number, d: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0) {
    const shape = new THREE.Shape();
    shape.moveTo(-d / 2, 0);
    shape.lineTo(d / 2, 0);
    shape.lineTo(0, h);
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false });
    g.translate(0, 0, -w / 2);
    this.add(g, color, x, y, z, 0, Math.PI / 2, 0);
  }

  geometry() {
    const merged = mergeGeometries(this.parts, false)!;
    this.parts = [];
    merged.computeVertexNormals();
    return merged;
  }

  mesh(shadow = true) {
    if (!this.parts.length) return new THREE.Mesh();
    const mesh = new THREE.Mesh(
      this.geometry(),
      new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.82 }),
    );
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    return mesh;
  }
}
