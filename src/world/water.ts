import * as THREE from "three";
import { at, halfWidth, level, tangentAt, curve } from "./terrain";
import { N, Sim } from "../sim/model";
import type { Lens } from "../sim/content";

const ROWS = 2;
const LENS_INDEX: Record<Lens, number> = { natural: 0, dox: 1, bod: 2, temp: 3, metal: 4, oil: 5, waste: 6 };

const NOISE = /* glsl */ `
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
`;

const FRAG_COMMON = /* glsl */ `
uniform sampler2D uData;
uniform float uTime;
uniform int uLens;
${NOISE}
vec3 heat(float t){
  t = clamp(t,0.,1.);
  vec3 a=vec3(.10,.55,.93), b=vec3(.20,.85,.55), c=vec3(1.,.82,.15), d=vec3(.86,.12,.22);
  return t<.33 ? mix(a,b,t/.33) : t<.66 ? mix(b,c,(t-.33)/.33) : mix(c,d,(t-.66)/.34);
}
// p : coordonnées dans le courant, u : position 0..1 de la source à la mer
vec4 waterColor(vec2 p, float u, float edge){
  vec4 A = texture2D(uData, vec2(u, .25));
  vec4 B = texture2D(uData, vec2(u, .75));
  float org=A.r, met=A.g, oil=A.b, dt=A.a, path=B.r, dox=B.g, waste=B.b, sed=B.a;
  float t = uTime;
  float rip = n2(p*vec2(1.0,2.2)+vec2(-t*1.8, t*.2))*.6 + n2(p*vec2(2.6,4.0)+vec2(-t*3.0, -t*.3))*.4;
  vec3 col = mix(vec3(.04,.42,.62), vec3(.12,.68,.76), smoothstep(.25,1.,edge));
  col += (rip-.5)*.13;
  col += vec3(.7,.9,1.)*smoothstep(.73,.86,rip)*.35;
  float alpha = .88;
  if(uLens==0){
    // matière organique : eau brune et trouble, mousse
    float murk = smoothstep(.02,.55,org);
    col = mix(col, vec3(.36,.27,.12)+(rip-.5)*.1, murk*.93);
    float foam = smoothstep(.72,.8, n2(p*3.2+vec2(-t*2.4,0.))) * smoothstep(.12,.7,org);
    col = mix(col, vec3(.88,.84,.68), foam*.85);
    float lowO = smoothstep(.55,.2,dox);
    col = mix(col, vec3(.20,.22,.13), lowO*.55);
    // métaux dissous : presque invisibles à l'œil nu
    col = mix(col, vec3(.30,.55,.34), smoothstep(.05,.9,met)*.22);
    // eau chaude : pas de couleur ; seulement de légères algues
    float algae = smoothstep(.62,.8,n2(p*1.7-vec2(t*.4,0.))) * smoothstep(.2,.7,dt);
    col = mix(col, vec3(.35,.62,.22), algae*.55);
    // hydrocarbures : nappes flottantes irisées
    float patchN = n2(p*vec2(.55,1.3)+vec2(-t*.9,0.))*.65 + n2(p*2.1+vec2(-t*1.1,t*.1))*.35;
    float cover = clamp(oil*1.25,0.,1.);
    float slick = smoothstep(1.0-cover*.92, 1.08-cover*.92, patchN+.12) * step(.015,oil);
    if(slick>0.){
      float ph = n2(p*1.4+vec2(-t*.7,0.))*14. + patchN*9.;
      vec3 irid = .5+.5*cos(ph+vec3(0.,2.1,4.2));
      float thick = smoothstep(.25,.8,cover*patchN*1.4);
      vec3 oilCol = mix(mix(vec3(.12,.1,.14), irid, .55), vec3(.035,.025,.035), thick);
      col = mix(col, oilCol, slick*.95);
      alpha = mix(alpha,.98,slick);
    }
  } else {
    float v = 0.;
    if(uLens==1) v = clamp((.75-dox)/.58,0.,1.);
    if(uLens==2) v = org;
    if(uLens==3) v = dt*1.2;
    if(uLens==4) v = max(met*1.7, sed*.9);
    if(uLens==5) v = oil*1.4;
    if(uLens==6) v = waste*1.4;
    col = heat(v) + (rip-.5)*.16;
    alpha = .95;
  }
  return vec4(col, alpha);
}
`;

export class Water {
  group = new THREE.Group();
  private data = new Uint8Array(N * ROWS * 4);
  private tex: THREE.DataTexture;
  private uniforms: { uData: { value: THREE.Texture }; uTime: { value: number }; uLens: { value: number } };

  constructor() {
    this.tex = new THREE.DataTexture(this.data, N, ROWS, THREE.RGBAFormat);
    this.tex.magFilter = THREE.LinearFilter;
    this.tex.minFilter = THREE.LinearFilter;
    this.uniforms = { uData: { value: this.tex }, uTime: { value: 0 }, uLens: { value: 0 } };
    this.group.add(this.river(), this.sea());
  }

  private river() {
    const SEG = 420, ACROSS = 8;
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let i = 0; i <= SEG; i++) {
      const s = i / SEG;
      const p = curve.getPointAt(s), t = tangentAt(s);
      const w = halfWidth(s) + 0.22;
      for (let j = 0; j <= ACROSS; j++) {
        const v = (j / ACROSS) * 2 - 1;
        pos.push(p.x + t.z * v * w, level(s), p.z - t.x * v * w);
        uv.push(s, v);
      }
    }
    const row = ACROSS + 1;
    for (let i = 0; i < SEG; i++)
      for (let j = 0; j < ACROSS; j++) {
        const a = i * row + j, b = a + row;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        varying vec2 vUv; varying vec3 vW; uniform float uTime;
        void main(){
          vUv=uv; vec3 p=position;
          p.y += sin(uv.x*520.-uTime*3.5+uv.y*3.)*.028;
          vW=p; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; varying vec3 vW;
        ${FRAG_COMMON}
        void main(){
          vec2 p = vec2(vUv.x*115., vUv.y*(.8+vUv.x*1.7));
          vec4 c = waterColor(p, vUv.x, abs(vUv.y));
          // écume de la cascade et berges
          float fall = smoothstep(.038,.05,vUv.x)*(1.-smoothstep(.085,.105,vUv.x));
          float f = n2(vec2(vUv.x*900.-uTime*9., vUv.y*7.));
          c.rgb = mix(c.rgb, vec3(.94,.98,1.), fall*smoothstep(.25,.7,f));
          c.rgb = mix(c.rgb, vec3(.9,.97,.98), smoothstep(.76,.9,abs(vUv.y))*smoothstep(.45,.8,n2(p*4.-uTime))*.4*float(uLens==0));
          c.a *= 1.0 - smoothstep(.955, .998, vUv.x);
          gl_FragColor = c;
        }`,
    });
    const mesh = new THREE.Mesh(g, mat);
    mesh.renderOrder = 1;
    return mesh;
  }

  /** la mer, avec le panache qui s'étale depuis l'embouchure */
  private sea() {
    const g = new THREE.PlaneGeometry(24, 67.8, 40, 90);
    g.rotateX(-Math.PI / 2);
    g.translate(50, 0.08, 0);
    const mouth = at(0.965, 0);
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...this.uniforms, uMouth: { value: new THREE.Vector2(mouth.x, mouth.z) } },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vW; uniform float uTime;
        void main(){
          vec3 p=position; p.y += sin(p.x*1.3-uTime*1.6+p.z*.6)*.035;
          vW=p; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vW; uniform vec2 uMouth;
        ${FRAG_COMMON}
        void main(){
          float t=uTime;
          float rip = n2(vW.xz*.9+vec2(t*.3,t*.5))*.6+n2(vW.xz*2.3-vec2(t*.8,0.))*.4;
          vec3 sea = vec3(.03,.36,.57)+(rip-.5)*.14 + smoothstep(.74,.88,rip)*.18;
          vec2 d = (vW.xz-uMouth)*vec2(.8,1.);
          float plume = 1.-smoothstep(2., 12.+n2(vW.xz*.4-t*.2)*5., length(d));
          plume *= smoothstep(-4.,1., vW.x-uMouth.x);
          vec4 river = waterColor(vec2(vW.x, vW.z), .985, .5);
          vec3 col = mix(sea, river.rgb, plume*.82);
          float shore = smoothstep(.8,.95, n2(vW.xz*3.+vec2(-t,t*.4))) * (1.-smoothstep(38.,53.,vW.x));
          col = mix(col, vec3(.95), shore*.4);
          gl_FragColor = vec4(col, .9);
        }`,
    });
    const mesh = new THREE.Mesh(g, mat);
    mesh.renderOrder = 0;
    return mesh;
  }

  update(sim: Sim, time: number, lens: Lens) {
    const f = sim.f, d = this.data;
    const q = (v: number) => Math.max(0, Math.min(255, v * 255));
    for (let i = 0; i < N; i++) {
      const a = i * 4, b = (N + i) * 4;
      d[a] = q((f.bod[i] - 1.5) / 25);
      d[a + 1] = q(f.metal[i] / 200);
      d[a + 2] = q(f.oil[i] / 70);
      d[a + 3] = q(f.dT[i] / 9);
      d[b] = q(Math.log10(Math.max(50, f.path[i]) / 50) / 3);
      d[b + 1] = q(f.dox[i] / 13);
      d[b + 2] = q((f.wasteF[i] + f.wasteB[i]) / 80);
      d[b + 3] = q(f.sed[i] / 80);
    }
    this.tex.needsUpdate = true;
    this.uniforms.uTime.value = time;
    this.uniforms.uLens.value = LENS_INDEX[lens];
  }
}
