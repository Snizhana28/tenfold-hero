import { fitHardware } from './hardware.js';
// Real 3D model (assets/tenfold.glb): every part is its own mesh, sizes in the file are metres.
// Here it gets paint, rubber and studio light, and learns how to fold
import * as THREE from 'three';
import { GLTFLoader, MeshoptDecoder } from 'three/addons';

export const HX = 487, R = 172;                       // hinge x in drawing units, wheel radius
export const REAR_AXLE = 198 - HX, FRONT_AXLE = 759 - HX;
export const REAR_MIN = REAR_AXLE - R, FRONT_MAX = FRONT_AXLE + R, FRONT_MIN = 428 - HX;
export const GAP = 32;                                // hinge sits this far in front of the frame
const HALF_MOTOR = 27;

// ---------- light: a white cyclorama, one long softbox overhead, black flags that draw the edges
function studio(gl) {
  const s = new THREE.Scene();
  const card = (w, h, x, y, z, i) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(i, i, i * 1.015), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 p;void main(){
      float y=p.y,f=smoothstep(-.6,.7,p.z);
      vec3 up=mix(vec3(.30),vec3(.055),smoothstep(0.,.10,y)*(.45+.55*f));       // dark studio above the horizon
      up=mix(up,vec3(.55),smoothstep(.30,.85,y));                               // light ceiling
      vec3 down=mix(vec3(.95),vec3(.34),smoothstep(0.,-.75,y));                 // white floor
      gl_FragColor=vec4(mix(down,up,smoothstep(-.03,.03,y)),1.);}`,
  }));
  s.add(dome);
  card(42, 9, 0, 21, 13, 7.5);                        // key softbox, runs the length of the bike
  card(40, 3, 2, 19, -15, 9);                         // rim strip behind
  card(2.4, 18, -25, 8, 15, 7);                       // left strip
  card(2.4, 18, 27, 8, 11, 6);                        // right strip
  const g = new THREE.PMREMGenerator(gl), t = g.fromScene(s, .008).texture; g.dispose(); return t;
}

// ---------- drawn maps
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const texture = (c, srgb) => { const t = new THREE.CanvasTexture(c); t.anisotropy = 16; t.flipY = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };

function frameMaps() {                                // left half: right side of the bike, right half: the other side
  const W = 4096, H = 1197, [c, g] = canvas(W, H), [r, q] = canvas(W, H);
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); q.fillStyle = '#0f0'; q.fillRect(0, 0, W, H);
  const k = W / 2 / 650;
  const mark = (ctx, x, y, a, size, col, txt) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.font = `700 ${size}px "Mona Sans"`; if ('fontStretch' in ctx) ctx.fontStretch = 'expanded';
    ctx.letterSpacing = '-1px'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center'; ctx.fillStyle = col; ctx.fillText(txt, 0, 0); ctx.restore();
  };
  const at = (px, py) => [(px - 150) * k, (py - 20) * k];
  const [x, y] = at(514, 246), a = Math.atan2(-128, 98);
  for (const [ctx, col] of [[g, '#ffffff'], [q, '#0f0']]) ctx.save(), ctx.restore();
  // logo is a polished, lighter patch in the paint, not a sticker
  const [m, n] = canvas(W, H);
  mark(n, x, y, a, 42, '#fff', 'Tenfold'); mark(n, W - x, y, -a, 42, '#fff', 'Tenfold');
  g.globalCompositeOperation = 'multiply'; g.globalCompositeOperation = 'source-over';
  g.fillStyle = '#6c6f72'; g.fillRect(0, 0, W, H); g.drawImage(m, 0, 0);
  q.fillStyle = 'rgb(0,255,255)'; q.fillRect(0, 0, W, H);
  mark(q, x, y, a, 42, 'rgb(0,150,255)', 'Tenfold'); mark(q, W - x, y, -a, 42, 'rgb(0,150,255)', 'Tenfold');
  return { map: texture(c, true), rough: texture(r) };
}
function tyreMaps() {                                 // u runs around the tyre, v across it from bead to bead
  const W = 4096, H = 512, [c, g] = canvas(W, H), [b, q] = canvas(W, H);
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); q.fillStyle = '#999'; q.fillRect(0, 0, W, H);
  const n = 128, s = W / n; q.fillStyle = '#111'; q.lineCap = 'round'; q.strokeStyle = '#111';
  for (let i = 0; i < n; i++) for (const d of [1, -1]) {
    const x = i * s + (d > 0 ? 0 : s / 2);
    q.lineWidth = 7; q.beginPath(); q.moveTo(x, H / 2 + d * 12); q.lineTo(x + s * .55, H / 2 + d * 56); q.stroke();
    q.lineWidth = 5; q.beginPath(); q.moveTo(x + s * .55, H / 2 + d * 70); q.lineTo(x + s * .9, H / 2 + d * 98); q.stroke();
  }
  for (const v of [.2, .8, .135, .865]) { q.fillStyle = '#d5d5d5'; q.fillRect(0, v * H - 2, W, 3); }
  g.textAlign = q.textAlign = 'center'; g.textBaseline = q.textBaseline = 'middle';
  for (const [v, flip] of [[.835, 1], [.165, -1]]) for (let i = 0; i < 4; i++) {
    for (const [ctx, col] of [[g, '#babdbf'], [q, '#fff']]) {
      ctx.save(); ctx.translate((i + .5) * W / 4, v * H); ctx.scale(-flip * 1.0, -flip * 1.5 * flip); ctx.font = '700 25px "Mona Sans"'; if ('fontStretch' in ctx) ctx.fontStretch = 'expanded';
      ctx.fillStyle = col; ctx.fillText(i % 2 ? '35-559  CITY' : 'TENFOLD', 0, 0); ctx.restore();
    }
  }
  const map = texture(c, true), bump = texture(b); map.wrapS = bump.wrapS = THREE.RepeatWrapping; return { map, bump };
}

// tone curve and sRGB happen per material, before anti-aliasing, so bright edges stay smooth
const GRADE = `
  vec3 k=gl_FragColor.rgb*1.0;
  k*=pow(max(dot(k,vec3(.2126,.7152,.0722)),1e-4)/.2,.2);
  float p=max(k.r,max(k.g,k.b));
  if(p>.76){float d=.24,n=1.-d*d/(p+d-.76);k*=n/p;float g=1.-1./(.03*(p-n)+1.);k=mix(k,vec3(n),g);}
  k=max(k,0.);gl_FragColor.rgb=mix(k*12.92,1.055*pow(max(k,1e-5),vec3(1./2.4))-.055,step(.0031308,k));`;

// paints: linear colour, metalness, colour of the logo on top
export const PAINTS = {
  graphite: { name: 'Graphite', color: [.111, .124, .135], metal: .92, logo: [1, 1, 1] },
  silver: { name: 'Silver', color: [.400, .412, .422], metal: .95, logo: [.03, .035, .04] },
  acid: { name: 'Acid', color: [.400, .720, .002], metal: .62, logo: [.02, .025, .02], accent: 0x101213 },
};
const v3 = a => new THREE.Vector3(...a);
const paint = {                                       // the new colour travels across the bike like a scanner line
  uFrom: { value: v3(PAINTS.graphite.color) }, uTo: { value: v3(PAINTS.graphite.color) },
  uLogoA: { value: v3([1, 1, 1]) }, uLogoB: { value: v3([1, 1, 1]) },
  uMetal: { value: new THREE.Vector2(.92, .92) }, uSweep: { value: -1e5 }, uSoft: { value: 30 },
};
function paintable(sh) {
  Object.assign(sh.uniforms, paint);
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vWX;')
    .replace('#include <project_vertex>', '#include <project_vertex>\nvWX=(modelMatrix*vec4(transformed,1.)).x;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
    varying float vWX;uniform vec3 uFrom,uTo,uLogoA,uLogoB;uniform vec2 uMetal;uniform float uSweep,uSoft;`)
    .replace('#include <map_fragment>', `float sw=1.-smoothstep(uSweep-uSoft,uSweep,vWX);
    float lg=clamp((texture2D(map,vMapUv).r-.17)/.8,0.,1.);
    diffuseColor.rgb=mix(mix(uFrom,uTo,sw),mix(uLogoA,uLogoB,sw),lg);`)
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=mix(mix(uMetal.x,uMetal.y,sw),.2,lg);');
}

export async function createBike(gl, url, onProgress) {
  const { scene: root } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url, e => onProgress?.(e.total ? e.loaded / e.total : .5));
  const model = root.getObjectByName('Tenfold'); model.scale.setScalar(1);
  const env = studio(gl), fm = frameMaps(), tm = tyreMaps(), P = THREE.MeshPhysicalMaterial, S = THREE.MeshStandardMaterial;
  const mats = {
    frame: new P({ color: 0xffffff, map: fm.map, roughnessMap: fm.rough, metalness: .92, roughness: .29, clearcoat: .48, clearcoatRoughness: .145 }),
    rim: new P({ color: 0x383c40, metalness: .86, roughness: .32, clearcoat: .38, clearcoatRoughness: .14 }),
    tyre: new S({ color: 0x191a1b, map: tm.map, bumpMap: tm.bump, bumpScale: .52, metalness: 0, roughness: .78 }),
    steel: new S({ color: 0xa8acaf, metalness: 1, roughness: .34 }),
    dark: new P({ color: 0x17191a, metalness: .55, roughness: .42 }),
    face: new P({ color: 0x2c2e30, metalness: .85, roughness: .34 }),
    lime: new P({ color: 0xbdf200, metalness: 0, roughness: .42, clearcoat: .6, clearcoatRoughness: .12, emissive: 0xc8ff00, emissiveIntensity: .1 }),
    rubber: new S({ color: 0x111213, metalness: 0, roughness: .72 }),
    belt: new S({ color: 0x101112, metalness: 0, roughness: .6 }),
    chrome: new S({ color: 0x9a9d9f, metalness: 1, roughness: .3 }),
    screen: new P({ color: 0x050607, metalness: 0, roughness: .06, clearcoat: 1 }),
    lamp: new S({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.4 }),
    red: new S({ color: 0x8a0d0d, emissive: 0xff1a12, emissiveIntensity: .5, roughness: .3 }),
  };
  for (const m of Object.values(mats)) m.onBeforeCompile = sh => { if (m === mats.frame) paintable(sh); sh.fragmentShader = sh.fragmentShader.replace('#include <tonemapping_fragment>', `{${GRADE}}`); };
  root.traverse(o => {
    if (!o.isMesh) return;
    const m = mats[o.material.name]; m.vertexColors = true; if (m === mats.frame) m.customProgramCacheKey = () => 'paint'; m.envMap = env; o.material = m;
    o.castShadow = o.receiveShadow = true;
  });
  const n = k => root.getObjectByName(k);
  const lever = fitHardware(n, mats, env);
  const hinge = n('Hinge'), fw = n('FrontWheel'), rw = n('RearWheel'), bar = n('Bar'), crank = n('Crank'), pr = n('PedalR'), pl = n('PedalL');
  const tuck = (p, a, d) => { const z = HALF_MOTOR + 6; p.position.set(p.position.x, 24 * Math.sin(a), d * (z + 24 * Math.cos(a))); p.rotation.set(-d * a, 0, 0); };
  return {
    root, mats, paint,
    setPaint(id) {                                    // current target becomes the base, id is swept in
      const P = PAINTS[id]; paint.uFrom.value.copy(paint.uTo.value); paint.uLogoA.value.copy(paint.uLogoB.value); paint.uMetal.value.x = paint.uMetal.value.y;
      paint.uTo.value.set(...P.color); paint.uLogoB.value.set(...P.logo); paint.uMetal.value.y = P.metal;
    },
    pose({ theta, roll, pedal, grips, tucked, unlock=0 }) {
      lever.rotation.y = -.92*unlock;
      hinge.rotation.y = theta;
      fw.rotation.z = -roll / R; rw.rotation.z = -roll / R;
      crank.rotation.z = -pedal / R * 1.37;
      bar.rotation.y = grips * Math.PI / 2;           // handlebar turns in line with the frame
      tuck(pr, tucked * 1.5, 1); tuck(pl, tucked * 1.5, -1);
    },
  };
}
