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
uniform float uFlow;
uniform int uLens;
uniform vec3 uSunDir, uSunCol, uSkyCol, uFogCol;
uniform float uFogNear, uFogFar, uDetail;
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
  // t suit le courant : tout ce qui est transporté avance à la vitesse simulée
  float t = uFlow;
  float rip = n2(p*vec2(1.0,2.2)+vec2(-t*1.8, uTime*.2))*.6 + n2(p*vec2(2.6,4.0)+vec2(-t*3.0, -uTime*.3))*.4;
  // eau profonde au milieu, hauts-fonds turquoise près des berges
  vec3 col = mix(vec3(.015,.27,.45), vec3(.05,.50,.66), smoothstep(.0,.6,edge));
  col = mix(col, vec3(.22,.68,.66), smoothstep(.55,1.,edge));
  col += (rip-.5)*.11;
  // caustiques
  float ca = 1.-abs(n2(p*vec2(2.2,3.1)+vec2(-t*1.4, uTime*.25))*2.-1.);
  col += vec3(.25,.55,.55)*pow(ca,8.)*smoothstep(.45,1.,edge)*.5;
  float alpha = .88;
  if(uLens==0){
    // eau claire : les hauts-fonds laissent deviner le lit (transparent ne veut pas dire sain)
    alpha = mix(.9, .66, smoothstep(.55,.95,edge));
    // matière organique : eau brune et trouble, mousse
    float murk = smoothstep(.015,.3,org);
    col = mix(col, vec3(.40,.26,.08)+(rip-.5)*.16, murk*.95);
    alpha = mix(alpha,.97,murk);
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
      vec3 oilCol = mix(mix(vec3(.12,.1,.14), irid, .36), vec3(.035,.025,.035), thick);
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
    // lignes de courant : le sens d'écoulement reste lisible sur les vues capteurs
    float streak = smoothstep(.72,.9, n2(p*vec2(.45,5.)+vec2(-t*1.6,0.)));
    col += streak*.16;
    alpha = .95;
  }
  return vec4(col, alpha);
}

// reflet du ciel, éclats du soleil et brume, calculés à partir d'une normale ondulante
vec3 surface(vec3 col, vec3 w, vec2 p, float slick){
  float t = uFlow;
  vec2 q = p*vec2(1.7,3.2);
  float e = .12;
  vec2 o1 = vec2(-t*3.1, uTime*.35), o2 = vec2(-t*4.6, -uTime*.5);
  // appareils modestes : surface plane, sans calcul de vaguelettes
  vec3 N = vec3(0.,1.,0.);
  if(uDetail > .5){ /* vaguelettes */
    float h0 = n2(q+o1);
    float hx = n2(q+vec2(e,0.)+o1), hz = n2(q+vec2(0.,e)+o1);
    float ripple = n2(q*2.3+o2)-.5;
    N = normalize(vec3((h0-hx)*1.7 + ripple*.12, 1., (h0-hz)*1.7 + ripple*.1));
  }
  vec3 V = normalize(cameraPosition - w);
  float natural = uLens==0 ? 1. : .25;
  float fres = pow(1.-max(dot(N,V),0.), 3.);
  col = mix(col, uSkyCol, clamp(fres*.85 + .04, 0., .6)*natural);
  float spec = pow(max(dot(reflect(-uSunDir,N), V),0.), 90.);
  col += uSunCol*spec*(1.1 + slick*1.5)*natural;
  if(uDetail > 1.5){
    // profil Cinéma : scintillement du soleil sur les rides
    float glint = smoothstep(.83,.97, n2(p*7. + vec2(-t*4., uTime*1.3))) * smoothstep(.45,.95, n2(p*3.1 - vec2(t*2., uTime*.7)));
    col += uSunCol*glint*.5*natural*(1.-slick);
  }
  return col;
}
vec3 haze(vec3 col, vec3 w){
  return mix(col, uFogCol, smoothstep(uFogNear, uFogFar, distance(cameraPosition, w)));
}
`;

export class Water {
  group = new THREE.Group();
  private data = new Uint8Array(N * ROWS * 4);
  private tex: THREE.DataTexture;
  uniforms: {
    uData: { value: THREE.Texture }; uTime: { value: number }; uFlow: { value: number }; uLens: { value: number };
    uSunDir: { value: THREE.Vector3 }; uSunCol: { value: THREE.Color }; uSkyCol: { value: THREE.Color };
    uFogCol: { value: THREE.Color }; uFogNear: { value: number }; uFogFar: { value: number }; uDetail: { value: number };
  };

  constructor() {
    this.tex = new THREE.DataTexture(this.data, N, ROWS, THREE.RGBAFormat);
    this.tex.magFilter = THREE.LinearFilter;
    this.tex.minFilter = THREE.LinearFilter;
    this.uniforms = {
      uData: { value: this.tex }, uTime: { value: 0 }, uFlow: { value: 0 }, uLens: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color("#fff0d6") },
      uSkyCol: { value: new THREE.Color("#d9f0f4") }, uFogCol: { value: new THREE.Color("#b9d6e2") },
      uFogNear: { value: 200 }, uFogFar: { value: 500 }, uDetail: { value: 1 },
    };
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
          float oilHere = texture2D(uData, vec2(vUv.x,.25)).b;
          vec3 lit = surface(c.rgb, vW, p, clamp(oilHere*2.,0.,1.));
          // eau trouble : moins de reflets, la couleur du panache reste lisible
          float turbid = smoothstep(.015,.3, texture2D(uData, vec2(vUv.x,.25)).r);
          c.rgb = mix(lit, c.rgb, turbid*.55*float(uLens==0));
          // écume de la cascade et berges
          float fall = smoothstep(.038,.05,vUv.x)*(1.-smoothstep(.085,.105,vUv.x));
          float f = n2(vec2(vUv.x*900.-uTime*9., vUv.y*7.));
          c.rgb = mix(c.rgb, vec3(.94,.98,1.), fall*smoothstep(.25,.7,f));
          c.rgb = mix(c.rgb, vec3(.9,.97,.98), smoothstep(.76,.9,abs(vUv.y))*smoothstep(.45,.8,n2(p*4.-uTime))*.4*float(uLens==0));
          // liseré d'écume animé le long des berges
          float lap = smoothstep(.84,.96,abs(vUv.y)+ (n2(vec2(vUv.x*300.-uTime*.8, uTime*.4))-.5)*.18);
          c.rgb = mix(c.rgb, vec3(.93,.97,.95), lap*.3*float(uLens==0));
          c.rgb = haze(c.rgb, vW);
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
          col = haze(surface(col, vW, vW.xz*.45, 0.), vW);
          gl_FragColor = vec4(col, .92);
        }`,
    });
    const mesh = new THREE.Mesh(g, mat);
    mesh.renderOrder = 0;
    return mesh;
  }

  update(sim: Sim, time: number, lens: Lens, flowTime: number) {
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
    this.uniforms.uFlow.value = flowTime;
    this.uniforms.uLens.value = LENS_INDEX[lens];
  }
}
