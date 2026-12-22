import * as THREE from 'three';
import gsap from 'gsap';
import { createBike, PAINTS, GAP, R, REAR_AXLE, FRONT_AXLE, REAR_MIN, FRONT_MAX, FRONT_MIN } from './bike.js';
import { vert, frag } from './glass.js';

const $ = id => document.getElementById(id);
const canvas = $('stage'), hero = $('hero');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const DUR = 10, CM = 165 / (FRONT_MAX - REAR_MIN);
const MODEL = window.__MODEL || 'assets/tenfold.glb';

// ---------- renderer: the bike is lit in linear light, the last shader maps it to the screen
const gl = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
gl.outputColorSpace = THREE.LinearSRGBColorSpace;      // the final pass writes display values itself
gl.setClearColor(0, 0);
gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 100, 9000);
const world = new THREE.Group(); scene.add(world);
const key = new THREE.DirectionalLight(0xffffff, 1.5); scene.add(key, key.target);
key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 5; key.shadow.bias = -.0006;

const rt = () => new THREE.WebGLRenderTarget(4, 4, { samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
const bikeRT = rt(), mirrorRT = rt();
const V4 = () => new THREE.Vector4();
const U = {
  uEdges: {value:new Float32Array(6)}, uReveal:{value:0}, uGlint:{value:0},
  tBike: { value: bikeRT.texture }, tMirror: { value: mirrorRT.texture },
  uRes: { value: new THREE.Vector2() },
  uFloor: { value: 0 }, tWord: { value: null }, uWord: { value: V4() }, uFold: { value: 0 }, uFlip: { value: new THREE.Vector2() }, uWipe: { value: 1 }, uIn: { value: 0 }, uK: { value: 1 }, uC: { value: [V4(), V4()] },
};
const post = new THREE.Scene();
post.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: U, depthTest: false })));
const postCam = new THREE.Camera();

// ---------- state
const S = { t: 0, ride: 1, reveal: 0, glint: 0, dim: 0, turn: 0, spin: 0, word: 0, sweep: 0, lime: 1 };
let measureOffset = 30, ready = false, quality = 1, W, H, k, D, floorY, hx, shift, small, bike, tween;

const ease = gsap.parseEase('power2.inOut');
const span = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));

function layout() {
  W = hero.clientWidth; H = hero.clientHeight; small = W <= 820;
  const dpr = Math.min(devicePixelRatio || 1, 2) * quality;
  gl.setPixelRatio(dpr); gl.setSize(W, H, false);
  const ss = Math.max(dpr, 1.25 * quality); bikeRT.setSize(W * ss, H * ss); mirrorRT.setSize(W * dpr * .75, H * dpr * .75);
  // same grid as the stylesheet: 12 columns
  const len = FRONT_MAX - REAR_MIN;
  const px = v => { const p = document.createElement('i'); p.style.cssText = `position:absolute;height:var(${v})`; hero.append(p); const h = p.offsetHeight; p.remove(); return h; };
  const m = px('--m'), col = (W - m * 2) / 12;
  let top = px('--top'), btn = px('--btn');
  if (small) {
    const copy = document.querySelector('.sub');
    const start = copy.offsetTop + copy.offsetHeight + 24;
    const depth = (W - 2*m) * (W<540 ? .148 : .097);
    const end = H - 210 - Math.max(0,m-20);
    k = Math.min((W - 2*m) / (len + 12), (end - start - depth) / 485);
    floorY = Math.round(end - (end - start - depth - 485*k) * .49);
    top = Math.round(floorY - 485*k - depth);
    hero.style.setProperty('--bike-top', (top - 10) + 'px');
    hero.style.setProperty('--swipe', Math.round((H - floorY - 35 + 152)/2 - 9) + 'px');
  } else {
    floorY = H - px('--base') - btn - px('--clearance');
    measureOffset = Math.round(px("--clearance")*.46);
    const cap = col * 12 * .144;
    k = Math.min(col * 8.35 / (len + 14), (floorY - top - cap * .34) / 515);
    const spare = Math.max(0, floorY - top - cap * .34 - 515*k);
    floorY -= Math.round(spare * .34);
    measureOffset += Math.round(spare * .17);
    top += Math.round(spare * .66);
    hero.style.setProperty('--headline', top + 'px');
  }
  hx = W / 2 - (FRONT_MAX + REAR_MIN) / 2 * k;
  const zone = W / 2;                                         // open and folded, the bike keeps to the centre
  shift = zone - (hx + (FRONT_MIN - REAR_MIN) / 2 * k);
  D = 2300 * k;                                               // camera distance, css px
  // z = 0 plane maps 1:1 to css pixels
  const cy = H * .5;
  cam.fov = 2 * Math.atan(H / 2 / D) * 180 / Math.PI; cam.aspect = W / H;
  cam.near = D * .3; cam.far = D * 2;
  cam.position.set(W / 2, -cy, D); cam.updateProjectionMatrix();
  const c = key.shadow.camera, e = 620 * k; c.left = c.bottom = -e; c.right = c.top = e; c.near = 10; c.far = 3000 * k; c.updateProjectionMatrix();
  key.shadow.normalBias = 1.2 * k;
  U.uRes.value.set(W, H); U.uK.value = k; U.uFloor.value = floorY;

  hero.style.setProperty('--tip-y', (floorY + (small ? 30 : measureOffset) + 4) + 'px');
  drawWord(m, top, dpr);
}

const REST = -.1; // resting angle

const v = new THREE.Vector3();
function contact(i, x, z, theta) {                          // ground point under a wheel, on screen
  v.set(x, 0, z); world.localToWorld(v); v.project(cam);
  U.uC.value[i].set((v.x * .5 + .5) * W, (.5 - v.y * .5) * H, 12 + 58 * Math.abs(Math.cos(theta)), 1);
}

// the big word runs from margin to margin. It is drawn once into a texture, so it can stand behind the bike,
// be lit by the sheets of light
let wordKey = '';
function drawWord(m, top, dpr) {
  const id = [W, dpr, top].join(); if (id === wordKey) return; wordKey = id;
  const c = document.createElement('canvas'), x = c.getContext('2d'), face = s => `700 expanded ${s}px "Mona Sans"`;
  const glyphs = [...'TENFOLD'], gap = -.012;
  x.font = face(1000);
  const box = glyphs.map(g => x.measureText(g)), cap = box[0].actualBoundingBoxAscent / 1000;
  const run = box.reduce((a, b) => a + b.width / 1000 + gap, -gap);
  const left = -box[0].actualBoundingBoxLeft / 1000, right = (box[6].width - box[6].actualBoundingBoxRight) / 1000;
  const size = (W - m * 2) / (run - left - right), pad = size * .03, h = cap * size + pad * 2;
  c.width = Math.ceil(W * dpr); c.height = Math.ceil(h * dpr); x.scale(dpr, dpr);
  x.fillStyle = '#000'; x.fillRect(0, 0, W, h + 1); x.fillStyle = '#fff'; x.font = face(size);
  let at = m - left * size; glyphs.forEach((g, i) => {
    if (i) {
      const prev = box[i-1];
      const end = at - (prev.width - prev.actualBoundingBoxRight + gap*1000)*size/1000;
      const start = at - box[i].actualBoundingBoxLeft*size/1000;
      U.uEdges.value[i-1] = (end + start)/2;
    }
    x.fillText(g, at, pad + cap * size); at += box[i].width / 1000 * size + gap * size; });
  U.tWord.value?.dispose();
  const t = new THREE.CanvasTexture(c); t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; U.tWord.value = t;
  const stretch = W<540 ? 1.42 : 1;
  U.uWord.value.set(0, top - pad*stretch, W, h*stretch);
  hero.style.setProperty('--word', cap * size + 'px');
}
const toX = (x, z) => { v.set(x, 0, z); world.localToWorld(v); v.project(cam); return (v.x * .5 + .5) * W; };

function frame(now) {
  if (!drag && Math.abs(S.spin) > 1e-4) { S.turn += S.spin; say(); S.spin *= .93; }
  // A single reversible clock drives the lock, joints and camera.
  const phase = (a,b) => .5 - .5*Math.cos(Math.PI*span(S.t,a,b));
  const swing = .987*phase(2.05,8.92) + .013*phase(8.86,9.54);
  const theta = swing*Math.PI;
  const lift = phase(1.92,3.55)*(1-phase(8.1,9.55));
  const unlock = phase(1.16,1.96)*(1-phase(9.48,10));
  const ride = -105*k*S.ride;
  const yaw = S.turn + REST - .99*S.ride + .32*phase(0,4.4) - .95*phase(4.55,9.9);
  const c = Math.cos(theta), n = Math.sin(theta);
  const at = r => [r*c-GAP*n,GAP-r*n-GAP*c];
  const [tailX,tailZ] = at(REAR_MIN);
  const track = phase(2.3,9.4);
  const mid = ((FRONT_MAX+REAR_MIN)/2*k - shift*track);
  const x = hx + shift*track + ride;
  // Follow the assembly without driving the wheels. Lean about the front
  // contact patch so the trailing tyre clears the floor during its sweep.
  world.position.set(x + mid*(1-Math.cos(yaw)), -floorY, mid*Math.sin(yaw));
  world.scale.setScalar(k);
  world.rotation.set(-.055*lift,yaw,0,'YXZ');
  if (bike) {
  bike.mats.lime.emissiveIntensity = S.lime*.08;
  bike.paint.uSweep.value = S.sweep * (W * 1.1); bike.paint.uSoft.value = 40 * k;
  bike.pose({ theta, roll:ride/k, pedal:ride/k, grips:phase(.55,2.34), tucked:phase(0,1.22), unlock });
  key.target.position.set(x + mid, -floorY + 240 * k, 0); key.position.set(x + mid - 420 * k, -floorY + 1250 * k, 820 * k);

  gl.setRenderTarget(bikeRT); gl.clear(); gl.render(scene, cam);
  world.scale.y = -k; gl.shadowMap.autoUpdate = false; gl.setRenderTarget(mirrorRT); gl.clear(); gl.render(scene, cam); world.scale.y = k;
  gl.shadowMap.autoUpdate = true;
  }
  world.updateMatrixWorld();

  contact(0, FRONT_AXLE, 0, yaw);

  contact(1, ...at(REAR_AXLE), theta + yaw);
  U.uC.value[1].w *= Math.exp(-.055*lift*at(REAR_AXLE)[1]/9);
  if (!bike) U.uC.value.forEach(q => { q.w = 0; });

  U.uFold.value = ease(span(S.t, .6, 9.4)); U.uIn.value = S.word; U.uReveal.value = S.reveal; U.uGlint.value = S.glint; U.uWipe.value = S.sweep;

  // dimension line follows the real extents of the model and steps aside when the bike is turned
  const tail = tailX, l = Math.min(FRONT_MIN, tail), r = Math.max(FRONT_MAX, tail);
  const xs = [toX(FRONT_MIN, 0), toX(FRONT_MAX, 0), toX(tailX,tailZ)], x0 = Math.min(...xs), x1 = Math.max(...xs);
  hitLeft = Math.min(x0,W/2-100*k);
  hitRight = Math.max(x1,W/2+100*k);
  updateTip();
  $('dim').style.transform = `translate(${x0}px,${floorY + (small ? 30 : measureOffset)}px)`;
  $('dim').style.width = x1 - x0 + 'px';
  $('dim').style.opacity = S.dim * (1-phase(2,2.9)*(1-phase(8.85,9.65))) * (1 - span(Math.abs(Math.sin(S.turn)) + (Math.cos(S.turn) < 0 ? 1 : 0), .12, .4));
  $('len').textContent = Math.round((r - l) * CM) + ' cm';
  $('fold').toggleAttribute('data-progress',S.t>0);
  $('arc').style.opacity = S.t > 0 ? 1 : 0;
  $('arc').style.strokeDashoffset = 100 - S.t * 10;
  const seconds = Math.ceil(reversing ? S.t * .54 : (S.t === DUR ? DUR * .54 : DUR - S.t));
  const time = '00:' + String(seconds).padStart(2,'0');
  if ($('clock').textContent !== time) $('clock').textContent = time;

  gl.setRenderTarget(null); gl.render(post, postCam);
}

// drops render resolution once or twice if the machine cannot hold the frame rate
let still = '', last = 0, slow = 0, seen = 0;
function loop(now) {
  const dt = now - last; last = now;
  if (dt < 200 && ++seen > 20) { slow += dt > 26 ? 1 : -.5; slow = Math.max(0, slow); if (slow > 24 && quality > .55) { quality *= .75; slow = 0; seen = 0; layout(); } }
  // nothing moves, nothing renders: saves the battery on a still page
  const key = [S.t, S.reveal, S.glint, S.ride, S.turn, S.word, S.sweep, S.lime, S.dim, W, H, quality, ready].join();
  if (key === still && Math.abs(S.spin) < 1e-4) return;
  still = key; frame(now);
}

// ---------- folding: ten real seconds forward, quick return
const label = s => { $('fold').classList.toggle('playing', s === 'Pause'); $('foldLabel').textContent = s; };
const rest = () => label(S.t >= DUR ? 'Unfold' : S.t > 0 ? 'Resume' : 'Fold it');
function stop() { if (tween) { tween.kill(); tween = null; gsap.killTweensOf(S, 'turn'); } rest(); }
function home(d) { S.spin = 0; S.turn = Math.atan2(Math.sin(S.turn), Math.cos(S.turn)); gsap.to(S, { turn: 0, onUpdate: say, duration: calm ? 0 : d, ease: 'power2.inOut', overwrite: 'auto' }); }
let reversing = false;
function runFold(reverse) {
  stop();
  reversing = reverse;
  home(1);
  const target = reverse ? 0 : DUR;
  const complete = () => {
    tween = null;
    reversing = false;
    rest();
    updateTip();
  };
  if (calm) { S.t = target; complete(); return; }
  label('Pause');
  tween = gsap.to(S, {
    t:target, duration:Math.abs(target-S.t)*(reverse ? .54 : 1),
    ease:'none', onComplete:complete
  });
  updateTip();
}
$('fold').onclick = () => {
  if (tween) { stop(); updateTip(); return; }
  runFold(reversing || S.t >= DUR-.001);
};

// drag turns the bike all the way around
let drag = null, aim = 0, hitLeft = 0, hitRight = 0, pointer;
function updateTip() {
  const show = pointer && !drag && !sheet.open && !tween && S.ride < .005 &&
    pointer.x >= hitLeft && pointer.x <= hitRight &&
    pointer.y >= floorY - 530*k && pointer.y <= floorY + 4;
  hero.classList.toggle('show-tip', !!show);
}
canvas.addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse') return;
  pointer = {x:e.clientX, y:e.clientY + scrollY};
  updateTip();
});
canvas.addEventListener('pointerleave', () => { pointer = null; updateTip(); });
function finishIntro() {
  if (intro && intro.progress() < 1) intro.progress(1);
}
hero.addEventListener('pointerdown', finishIntro, true);
hero.addEventListener('focusin', finishIntro);

canvas.addEventListener('pointerdown', e => { if (tween) stop(); gsap.killTweensOf(S, 'turn'); S.spin = 0; drag = { x: e.clientX }; canvas.setPointerCapture(e.pointerId); canvas.classList.add('drag'); updateTip(); });
canvas.addEventListener('pointermove', e => { if (!drag) return; const d = (e.clientX - drag.x) / (W * .22); drag.x = e.clientX; S.turn += d; say(); S.spin = gsap.utils.clamp(-.07, .07, d * .5); });
const say = () => { const d = Math.round(Math.atan2(Math.sin(S.turn), Math.cos(S.turn)) * 180 / Math.PI); $('turn').setAttribute('aria-valuenow', d); $('turn').setAttribute('aria-valuetext', d + ' degrees'); };
$('turn').addEventListener('keydown', e => {
  const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key]; if (!d && e.key !== 'Home') return;
  e.preventDefault(); if (tween) stop();
  if (!d) return home(.6);
  aim = (gsap.isTweening(S) ? aim : S.turn) + d * Math.PI / 12;
  gsap.to(S, { turn: aim, duration: calm ? 0 : .4, ease: 'power3.out', overwrite: 'auto', onUpdate: say });
});
const drop = () => { if (drag) { drag = null; canvas.classList.remove('drag'); updateTip(); if (calm) S.spin = 0; } };
canvas.addEventListener('pointerup', drop); canvas.addEventListener('pointercancel', drop);
// ---------- paint
const defaultPaint = 'acid';
let current = 'graphite';
function usePaint(id, quick) {
  if (!bike || !Object.hasOwn(PAINTS,id)) return;
  U.uFlip.value.set(+(current === 'acid'), +(id === 'acid')); if (quick || calm) U.uFlip.value.x = U.uFlip.value.y;   // acid frame, so the word turns: graphite behind the bike
  if (id === current) return; current = id;
  bike.setPaint(id);
  const name = $('paintName');
  name.textContent = PAINTS[id].name;
  if (!quick && !calm) gsap.fromTo(name,{y:4,opacity:.25},{y:0,opacity:1,duration:.38,ease:'power3.out',overwrite:true});
  document.querySelector(`[value=${id}]`).checked = true;
  gsap.killTweensOf(S, 'sweep'); S.sweep = quick ? 1.2 : 0;
  if (!quick) gsap.fromTo(S, { sweep: 0 }, { sweep: 1.05, duration: calm ? 0 : 1.1, ease: 'power2.inOut', overwrite: 'auto' });
  // on the acid frame the hinge and the motor ring go dark, so the parts that move still stand out
  const c = new THREE.Color(PAINTS[id].accent ?? 0xbdf200), d = calm || quick ? 0 : .45;
  gsap.killTweensOf(bike.mats.lime.color);
  gsap.killTweensOf(S,'lime');
  gsap.to(bike.mats.lime.color, { r: c.r, g: c.g, b: c.b, duration: d, delay: d }); gsap.to(S, { lime: PAINTS[id].accent ? 0 : 1, duration: d, delay: d });
  try { history.replaceState(null, '', id === defaultPaint ? location.pathname : '?paint=' + id); } catch {}
}
document.querySelectorAll('[name=paint]').forEach(r => r.addEventListener('change', () => usePaint(r.value)));

// ---------- preorder
const sheet = $('sheet'), form = $('form');
// Clip the alternate text and background together to preserve contrast.
const overlay = document.createElement('span');
overlay.className = 'inkLayer';
overlay.setAttribute('aria-hidden','true');
for (const child of $('open').children) overlay.append(child.cloneNode(true));
$('open').append(overlay);
// Remove aria-disabled in the markup when the preorder flow is ready.
$('open').onclick = () => {
  if ($('open').getAttribute('aria-disabled') === 'true') return;
   if (tween) stop(); form.classList.remove('done');
  $('sheetTitle').textContent = 'Preorder Tenfold';
  $('sheetText').textContent = 'Save a preorder draft on this device. No payment will be taken and no order will be placed.';
  $('choice').textContent = PAINTS[current].name + ' · €100 deposit · April 2027';
  $('err').textContent = '';
  $('email').removeAttribute('aria-invalid');
  try { $('email').value = JSON.parse(localStorage.getItem('tenfoldDraft'))?.email || ''; } catch {}
  sheet.showModal(); };
$('close').onclick = () => sheet.close();
sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close(); });
form.addEventListener('submit', e => {
  e.preventDefault();
  const m = $('email');
  if (!m.value.trim() || !m.checkValidity()) { $('err').textContent = 'Enter an email like you@work.com'; m.setAttribute('aria-invalid', 'true'); m.focus(); return; }
  try { localStorage.setItem('tenfoldDraft', JSON.stringify({email:m.value.trim(), paint:current})); }
  catch { $('err').textContent = 'Storage unavailable. Enable site storage and retry.'; return; }
  form.classList.add('done'); $('sheetTitle').textContent = 'Draft saved';
  $('sheetText').textContent = 'Saved on this device only. No order has been placed.';
  $('close').focus();
});

// ---------- start: the page draws at once, then the bike rides in
const ui = ['.nav', '.buy', '.foot', '.gesture'];
addEventListener('keydown', e => { if (e.key.toLowerCase() === 'g' && e.target.id !== 'email' && !e.metaKey && !e.ctrlKey) document.documentElement.classList.toggle('grid'); });

async function start() {
  if (!calm) {
    gsap.set('.ln i', { autoAlpha: 0, yPercent: 175 });
    gsap.set(ui, { autoAlpha: 0 });
  }
  document.body.classList.remove('entering');
  await Promise.all(['700 expanded 60px', '600 60px', '450 60px'].map(f => document.fonts.load(f + ' "Mona Sans"')));
  layout(); addEventListener('resize', layout);
  $('status').textContent = 'Loading the bike';
  gl.setAnimationLoop(window.__MANUAL ? null : loop);
  bike = await createBike(gl, MODEL);
  world.add(bike.root);
  // warm up shaders and textures before the first visible frame, otherwise the ride starts with a hitch
  world.position.set(hx, -floorY, 0); world.scale.setScalar(k); gl.setRenderTarget(bikeRT); gl.render(scene, cam); gl.setRenderTarget(null);
  const wish = new URLSearchParams(location.search).get('paint');
  const initial = Object.hasOwn(PAINTS,wish) ? wish : defaultPaint;
  document.querySelector('[name=paint][value="'+initial+'"]').checked = true;
  $('paintName').textContent = PAINTS[initial].name;
  usePaint(initial, true);
  // Warm the full composite before exposing it behind the two panels.
  frame(0);
  await new Promise(resolve => requestAnimationFrame(resolve));
  const loader = $('loader'), mark = loader.querySelector('.loaderMark');
  const logo = header.querySelector('.monogram');
  const from = mark.getBoundingClientRect(), to = logo.getBoundingClientRect();
  ready = true; $('status').textContent = '';
  hero.inert = false;
  const finishLoad = () => { logo.style.visibility = ''; loader.remove(); };
  if (calm) finishLoad();
  if (calm) Object.assign(S, { ride: 0, reveal: 1, word: 1, dim: 1 });
  else {
    const blade = mark.querySelector('.fin');
    const matrix = new DOMMatrix(getComputedStyle(blade).transform);
    blade.style.animation = 'none';
    gsap.set(blade,{x:matrix.e,y:matrix.f});
    logo.style.visibility = 'hidden';
    intro = gsap.timeline({defaults:{ease:'power3.out'}})
      .to(blade,{x:0,y:0,fill:'#14181a',duration:.34},0)
      .to('.loadingLine',{opacity:0,y:6,duration:.22},0)
      .to('.shutter.left',{xPercent:-100,duration:.84,ease:'power3.inOut'},.06)
      .to('.shutter.right',{xPercent:100,duration:.84,ease:'power3.inOut'},.06)
      .to(mark,{x:to.left-from.left,y:to.top-from.top,scale:to.width/from.width,
        duration:.82,ease:'power3.inOut'},.09)
      .call(finishLoad,null,.92)
      .addLabel('scene',.36)
      // Finish the bike fade before drawing any glyph behind its silhouette.
      .to(S, {reveal:1, duration:.51, ease:'sine.inOut'}, .28)
      .to(S, {word:1, duration:1.18, ease:'none'}, '>')
      .to('.nav', {autoAlpha:1, duration:.64}, 'scene+=.34')
      .to(S, {ride:0, duration:1.95, ease:'power2.inOut'}, 'scene+=.18')
      .to('.ln i', {autoAlpha:1, yPercent:0, duration:.83, stagger:.085}, 'scene+=.82')
      .to(S, {glint:1, duration:1.08, ease:'sine.inOut'}, 'scene+=1.02')
      .to(['.buy','.foot','.gesture'], {autoAlpha:1,duration:.62,stagger:.07}, 'scene+=1.04')
      .to(S, {dim:1,duration:.48}, 'scene+=1.79');
  }
  window.__hero = { S, bike, U, scene, frame, layout, gsap, stop, intro, usePaint };
  hero.dataset.ready = '1';
}
let intro;
export const started = start();

// Keep one accessible label while the two faces turn through the baseline.
const header = document.querySelector('.nav'), toggle = $('menuToggle');
for(const link of header.querySelectorAll('.links a,.aside')){
  const text = link.lastChild;
  const roll = document.createElement('span'), face = document.createElement('span');
  roll.className = 'roll';
  face.textContent = text.textContent;
  const back = face.cloneNode(true);
  back.setAttribute('aria-hidden','true');
  roll.append(face,back);
  text.replaceWith(roll);
}
function showMenu(open, keyboard=false){
  header.classList.toggle('expanded',open);
  toggle.setAttribute('aria-expanded',String(open));
  if(open && keyboard) $('menu').querySelector('a').focus({preventScroll:true});
}
toggle.onclick = e => showMenu(!header.classList.contains('expanded'), e.detail === 0);
document.addEventListener('click',e=>{
  if(!toggle.contains(e.target)) showMenu(false);
});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape' && header.classList.contains('expanded')){
    showMenu(false);
    toggle.focus();
  }
});
header.addEventListener('focusout',e=>{
  if(e.relatedTarget && !header.contains(e.relatedTarget)) showMenu(false);
});
matchMedia('(max-width:820px)').addEventListener('change',()=>showMenu(false));
