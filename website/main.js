import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const $ = (s) => document.querySelector(s);
const TAU = Math.PI * 2, D2R = Math.PI / 180;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const INK = '#2B2233';
const PX = 1.9 / 16; // world units per sprite pixel
const CAT_SLEEP = 9 * PX * 0.62, CAT_AWAKE = 7 * PX * 0.75;

/* ---------------- pixel art ---------------- */
function pixCanvas(rows, pal, scale = 1) {
  const h = rows.length, w = Math.max(...rows.map((r) => r.length));
  const c = document.createElement('canvas');
  c.width = w * scale; c.height = h * scale;
  const x = c.getContext('2d');
  rows.forEach((r, j) => [...r].forEach((ch, i) => {
    if (pal[ch]) { x.fillStyle = pal[ch]; x.fillRect(i * scale, j * scale, scale, scale); }
  }));
  return c;
}
function canvasTex(c) {
  const t = new THREE.CanvasTexture(c);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const ART = {
  heart: [' ## ## ', '#######', '#######', ' ##### ', '  ###  ', '   #   '],
  spark: ['  #  ', '  #  ', '## ##', '  #  ', '  #  '],
  drop: ['  #  ', ' ### ', '#####', '#####', ' ### '],
  puff: [' #### ', '######', '######', '######', ' #### '],
  z: ['#####', '   # ', '  #  ', ' #   ', '#####'],
  dot: ['##', '##'],
  sun: ['    ####    ', '  ########  ', ' ##########', ' ####yy####', '####yyyy####', '###yyyyyy###', '###yyyyyy###', '####yyyy####', ' ####yy####', ' ##########', '  ########  ', '    ####    '],
  moon: ['   ####  ', ' ####    ', '####     ', '###      ', '###      ', '###      ', '####     ', ' ####    ', '   ####  '],
  cup: ['..s.s....', '...s.s...', 'KKKKKKK..', 'KLLLLLKKK', 'KWWWWWK.K', 'KWWWWWKKK', 'KWWWWWK..', '.KWWWK...', '..KKK....'],
  cupcake: ['....R....', '...KRK...', '..KPPPK..', '.KPWPPPK.', 'KPWPPPPPK', 'KKKKKKKKK', '.KBbBbBK.', '.KBbBbBK.', '..KBbBK..', '...KKK...'],
  cookie: ['..KKKK..', '.KCCCCK.', 'KCcCCcCK', 'KCCCcCCK', 'KCcCCCCK', 'KCCCCcCK', '.KCCCCK.', '..KKKK..'],
};
const tint = (rows, col) => canvasTex(pixCanvas(rows, { '#': col }));

/* ---------------- renderer + scene ---------------- */
const canvas = $('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
const small = Math.min(innerWidth, innerHeight) < 600;
renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.6 : 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog('#CFEFFF', 60, 160);
const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.1, 600);
camera.position.set(0, 20, 60);

const skyU = { top: { value: new THREE.Color() }, bot: { value: new THREE.Color() } };
const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), new THREE.ShaderMaterial({
  uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
  vertexShader: `varying vec3 vP;
void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform vec3 top; uniform vec3 bot; varying vec3 vP;
void main(){
  float h = clamp((vP.y + 0.1) / 0.75, 0.0, 1.0);
  h = floor(h * 20.0) / 20.0;
  gl_FragColor = vec4(mix(bot, top, h), 1.0);
  #include <colorspace_fragment>
}`,
}));
scene.add(sky);

const starGeo = new THREE.BufferGeometry();
{
  const p = [];
  for (let i = 0; i < 600; i++) {
    const th = rand(0, TAU), y = rand(0.02, 1), r = Math.sqrt(1 - y * y);
    p.push(Math.cos(th) * r * 250, y * 250, Math.sin(th) * r * 250);
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
}
const starMat = new THREE.PointsMaterial({ color: '#FFF8E0', size: 3, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
scene.add(new THREE.Points(starGeo, starMat));

const hemi = new THREE.HemisphereLight('#ffffff', '#b8e0a0', 1.6);
scene.add(hemi);
const sun = new THREE.DirectionalLight('#FFF3D6', 2.4);
sun.position.set(14, 26, 12);
sun.castShadow = true;
sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 70 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
scene.add(sun);

/* ---------------- environment (time of day) ---------------- */
const TOD = [
  { top: '#5DB8FF', bot: '#E4F7FF', fog: '#CFEFFF', hemi: '#FFFFFF', ground: '#B8E0A0', hi: 1.7, sun: '#FFF3D6', si: 2.5, win: 0, stars: 0, lamp: 0, tint: '#FFFFFF', sunA: 1, moonA: 0 },
  { top: '#5B4CA0', bot: '#FFB487', fog: '#F3B79C', hemi: '#FFD9C4', ground: '#9C7FB0', hi: 1.25, sun: '#FF9C6B', si: 2.0, win: 0.9, stars: 0.3, lamp: 0.45, tint: '#FFE6D8', sunA: 1, moonA: 0.25 },
  { top: '#0A0F2E', bot: '#3B3678', fog: '#272858', hemi: '#8088E0', ground: '#2A2948', hi: 0.75, sun: '#9DB4FF', si: 0.55, win: 2.2, stars: 1, lamp: 1, tint: '#C2C6F0', sunA: 0, moonA: 1 },
];
const COLK = ['top', 'bot', 'fog', 'hemi', 'ground', 'sun', 'tint'];
const NUMK = ['hi', 'si', 'win', 'stars', 'lamp', 'sunA', 'moonA'];
const E = {};
COLK.forEach((k) => (E[k] = new THREE.Color(TOD[0][k])));
NUMK.forEach((k) => (E[k] = TOD[0][k]));
const TODC = TOD.map((t) => { const o = { ...t }; COLK.forEach((k) => (o[k] = new THREE.Color(t[k]))); return o; });
let userTod = 0, tod = 0, weather = 0;

/* ---------------- helpers ---------------- */
const mats = {};
const mat = (c) => (typeof c === 'string' ? (mats[c] ||= new THREE.MeshLambertMaterial({ color: c, flatShading: true })) : c);
function mesh(geo, c) { const m = new THREE.Mesh(geo, mat(c)); m.castShadow = m.receiveShadow = true; return m; }
function rbox(w, h, d, c, r = 0.12) {
  r = Math.min(r, w / 2 - 0.01, h / 2 - 0.01, d / 2 - 0.01);
  return mesh(new RoundedBoxGeometry(w, h, d, 2, r), c);
}
function gable(w, h, d, c) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 1 });
  g.translate(0, 0, -d / 2);
  return mesh(g, c);
}
const at = (o, x, y, z) => { o.position.set(x, y, z); return o; };
const wpos = (o, off = V()) => o.localToWorld(off.clone());

const clickables = [];
const springs = [];
function springy(o) { o.userData.sp = { x: 0, v: 0, base: o.scale.clone() }; springs.push(o); return o; }
function kick(o, a = 6) { if (o && o.userData.sp) o.userData.sp.v += a; }

/* ---------------- particles + flyers ---------------- */
const parts = [];
function emit(tex, p, o = {}) {
  const m = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false });
  const s = new THREE.Sprite(m);
  s.position.copy(p);
  const asp = tex.image.width / tex.image.height;
  const sz = o.size ?? 0.4;
  s.scale.set(sz * asp, sz, 1);
  s.renderOrder = 5;
  scene.add(s);
  parts.push({ s, m, v: o.v ? o.v.clone() : V(rand(-1, 1), rand(2, 4), rand(-1, 1)), g: o.g ?? -5, life: 0, max: o.life ?? 1.5, sz, asp, spin: o.spin ?? rand(-2, 2), drag: o.drag ?? 0 });
  if (parts.length > 600) killPart(parts.shift());
}
function killPart(p) { scene.remove(p.s); p.m.dispose(); }
function burst(tex, p, n = 10, sp = 3, o = {}) {
  for (let i = 0; i < n; i++) {
    const d = V(rand(-1, 1), rand(0.2, 1), rand(-1, 1)).normalize().multiplyScalar(sp * rand(0.6, 1.2));
    emit(Array.isArray(tex) ? pick(tex) : tex, p, { v: d, ...o });
  }
}
function updParts(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.life += dt;
    if (p.life >= p.max) { killPart(p); parts.splice(i, 1); continue; }
    p.v.y += p.g * dt;
    if (p.drag) p.v.multiplyScalar(Math.max(0, 1 - p.drag * dt));
    p.s.position.addScaledVector(p.v, dt);
    const k = p.life / p.max;
    const sc = p.sz * Math.min(1, p.life * 10);
    p.s.scale.set(sc * p.asp, sc, 1);
    p.m.opacity = k > 0.65 ? 1 - (k - 0.65) / 0.35 : 1;
    p.m.rotation += p.spin * dt;
  }
}

const flyers = [];
function fly(tex, from, toFn, o = {}) {
  const m = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false });
  const s = new THREE.Sprite(m);
  const asp = tex.image.width / tex.image.height;
  const sz = o.size ?? 0.6;
  s.scale.set(sz * asp, sz, 1);
  s.renderOrder = 6;
  s.position.copy(from);
  scene.add(s);
  flyers.push({ s, m, from: from.clone(), toFn, t: 0, dur: o.dur ?? 1.2, arc: o.arc ?? 2.5, sz, asp, end: o.end ?? 0.4, spin: o.spin ?? rand(-3, 3), done: o.done, keep: o.keep });
}
function updFlyers(dt) {
  for (let i = flyers.length - 1; i >= 0; i--) {
    const f = flyers[i];
    f.t += dt / f.dur;
    const e = Math.min(1, f.t);
    const ee = e < 0.5 ? 2 * e * e : 1 - Math.pow(-2 * e + 2, 2) / 2;
    const to = f.toFn();
    f.s.position.lerpVectors(f.from, to, ee);
    f.s.position.y += Math.sin(Math.PI * e) * f.arc;
    const sc = f.sz * (1 + (f.end - 1) * ee) * Math.min(1, f.t * 6);
    f.s.scale.set(sc * f.asp, sc, 1);
    f.m.rotation = Math.sin(e * Math.PI) * f.spin * 0.3;
    if (e >= 1) {
      flyers.splice(i, 1);
      if (f.keep) f.keep(f.s); else { scene.remove(f.s); f.m.dispose(); }
      if (f.done) f.done(to);
    }
  }
}

/* ---------------- speech bubbles ---------------- */
const bubbles = [];
const bubbleBox = $('#bubbles');
function say(obj, text, h = 2.3, dur = 2.8) {
  const old = bubbles.find((b) => b.obj === obj);
  if (old) { old.el.remove(); bubbles.splice(bubbles.indexOf(old), 1); }
  const el = document.createElement('div');
  el.className = 'bubble';
  el.innerHTML = '<span class="in"></span>';
  el.firstChild.textContent = text;
  bubbleBox.appendChild(el);
  bubbles.push({ el, obj, h, t: 0, dur });
}
const tmpV = V();
function updBubbles(dt) {
  const W = innerWidth, H = innerHeight;
  for (let i = bubbles.length - 1; i >= 0; i--) {
    const b = bubbles[i];
    b.t += dt;
    if (b.t > b.dur) { b.el.remove(); bubbles.splice(i, 1); continue; }
    b.obj.getWorldPosition(tmpV);
    const behind = tmpV.z < -3;
    tmpV.y += b.h;
    tmpV.project(camera);
    const x = (tmpV.x * 0.5 + 0.5) * W, y = (-tmpV.y * 0.5 + 0.5) * H;
    b.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
    b.el.style.opacity = behind || tmpV.z > 1 ? 0 : Math.min(1, (b.dur - b.t) * 3);
  }
}

/* ---------------- textures ---------------- */
const T = {};
const SPRITES = ['pip', 'mo', 'bea', 'juniper', 'rosie', 'you', 'cat', 'sleepyCat', 'duck', 'envelope', 'page', 'cupIcon', 'leafIcon', 'pottedPlant', 'flame'];
async function loadTextures() {
  const L = new THREE.TextureLoader();
  await Promise.all(SPRITES.map(async (n) => {
    const t = await L.loadAsync(`sprites/${n}.png`);
    t.magFilter = t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.colorSpace = THREE.SRGBColorSpace;
    T[n] = t;
  }));
  T.heart = tint(ART.heart, '#FF6F9E');
  T.heartY = tint(ART.heart, '#FFC93C');
  T.heartB = tint(ART.heart, '#6FB8FF');
  T.spark = tint(ART.spark, '#FFD24A');
  T.sparkW = tint(ART.spark, '#FFFFFF');
  T.sparkP = tint(ART.spark, '#FF9EC4');
  T.sparkB = tint(ART.spark, '#8FE3FF');
  T.sparkG = tint(ART.spark, '#9DF29A');
  T.drop = tint(ART.drop, '#5DB8FF');
  T.puff = tint(ART.puff, '#FFFFFF');
  T.puffG = tint(ART.puff, '#E9E2EE');
  T.z = tint(ART.z, '#6B5BB0');
  T.sun = canvasTex(pixCanvas(ART.sun, { '#': '#FFD24A', y: '#FFF1A8' }));
  T.moon = tint(ART.moon, '#FFF4C8');
  T.cupcake = canvasTex(pixCanvas(ART.cupcake, { K: INK, R: '#E8505B', P: '#FF9EC4', W: '#FFFFFF', B: '#7FC6F0', b: '#B8E2FA' }));
  T.cookie = canvasTex(pixCanvas(ART.cookie, { K: INK, C: '#E9B26B', c: '#7A4A35' }));
}
const DRINKS = [
  { name: 'Latte', col: '#C8946A' },
  { name: 'Matcha', col: '#8CC55E' },
  { name: 'Cocoa', col: '#7B4A35' },
  { name: 'Pink milk', col: '#F49AB8' },
];
const cupCanvas = (col) => pixCanvas(ART.cup, { K: INK, L: col, W: '#FFFFFF', s: '#D9D2E0' });

/* ---------------- world ---------------- */
const world = new THREE.Group();
scene.add(world);
const winMat = new THREE.MeshLambertMaterial({ color: '#FFE9B0', emissive: '#FFB938', emissiveIntensity: 0 });
const lampMat = new THREE.MeshLambertMaterial({ color: '#FFF0C8', emissive: '#FFC24A', emissiveIntensity: 0 });
const glassMat = new THREE.MeshLambertMaterial({ color: '#BFF5E2', transparent: true, opacity: 0.32, depthWrite: false });
const waterMat = new THREE.MeshLambertMaterial({ color: '#7CCFF5', emissive: '#2E7FB8', emissiveIntensity: 0.15 });
const shadowGeo = new THREE.CircleGeometry(0.5, 18);
const shadowMat = new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.18, depthWrite: false });
const tinted = [];

const R_B = 6.2; // building ring radius
const B = {};
const C = {}; // characters

function spriteOf(name, h, o = {}) {
  const tex = T[name];
  const m = new THREE.SpriteMaterial({ map: tex, alphaTest: 0.5 });
  const s = new THREE.Sprite(m);
  s.center.set(0.5, o.center ?? 0);
  const asp = tex.image.width / tex.image.height;
  s.scale.set(h * asp, h, 1);
  tinted.push(m);
  return s;
}

function makeChar(name, lines, h, key = name) {
  h = h ?? T[name].image.height * PX;
  const g = new THREE.Group();
  const s = spriteOf(name, h);
  g.add(s);
  const sh = new THREE.Mesh(shadowGeo, shadowMat);
  sh.rotation.x = -Math.PI / 2;
  sh.position.y = 0.03;
  sh.scale.setScalar(Math.max(0.9, h * 0.55));
  g.add(sh);
  springy(s);
  clickables.push(s);
  const c = { name, g, s, h, lines, hop: 0, phase: rand(0, 6), dir: 1, walking: false, job: rand(0, 2) };
  c.face = (d) => { if (d && d !== c.dir) { c.dir = d; s.userData.sp.base.x = Math.abs(s.userData.sp.base.x) * d; } };
  g.userData.click = () => charClick(c);
  C[key] = c;
  return c;
}
function hop(c) { c.hop = 1; kick(c.s, 7); }

function house(o) {
  const g = new THREE.Group();
  const w = 3.4, h = 2.5, d = 3.0;
  if (o.glass) {
    const pane = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), glassMat);
    pane.position.y = h / 2;
    g.add(pane);
    const F = '#FFFFFF';
    for (const x of [-w / 2, -w / 6, w / 6, w / 2]) for (const z of [-d / 2, d / 2]) g.add(at(rbox(0.13, h, 0.13, F, 0.04), x, h / 2, z));
    for (const x of [-w / 2, w / 2]) g.add(at(rbox(0.13, 0.13, d, F, 0.04), x, h, 0));
    for (const z of [-d / 2, d / 2]) { g.add(at(rbox(w, 0.13, 0.13, F, 0.04), 0, h, z)); g.add(at(rbox(w, 0.13, 0.13, F, 0.04), 0, 0.08, z)); g.add(at(rbox(w, 0.1, 0.1, F, 0.04), 0, 1.3, z)); }
    const roof = gable(w + 0.2, 1.4, d + 0.1, glassMat);
    roof.castShadow = false;
    roof.position.y = h;
    g.add(roof);
    g.add(at(rbox(0.14, 0.14, d + 0.2, F, 0.04), 0, h + 1.4, 0));
    g.add(at(rbox(w + 0.3, 0.12, 0.12, F, 0.04), 0, h + 0.05, d / 2 + 0.05));
  } else {
    g.add(at(rbox(w, h, d, o.body, 0.2), 0, h / 2, 0));
    g.add(at(rbox(w + 0.2, 0.3, d + 0.2, o.trim || '#E9D8C0', 0.1), 0, 0.15, 0));
    const roof = gable(w + 0.7, 1.55, d + 0.5, o.roof);
    roof.position.y = h - 0.02;
    g.add(roof);
    g.add(at(rbox(0.9, 1.4, 0.22, '#8A5A44', 0.08), 0, 0.72, d / 2 + 0.02));
    g.add(at(rbox(0.12, 0.12, 0.1, '#FFD24A', 0.04), 0.27, 0.72, d / 2 + 0.16));
    for (const sx of [-1.1, 1.1]) {
      g.add(at(rbox(0.66, 0.66, 0.16, winMat, 0.06), sx, 1.45, d / 2 + 0.02));
      g.add(at(rbox(0.86, 0.12, 0.26, '#FFFFFF', 0.04), sx, 1.08, d / 2 + 0.08));
    }
    g.add(at(rbox(1.4, 0.16, 0.7, '#EBD7B2', 0.05), 0, 0.08, d / 2 + 0.35));
    g.add(at(rbox(1.7, 0.42, 0.14, o.sign, 0.1), 0, 2.08, d / 2 + 0.05));
    const disc = mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.14, 16), winMat);
    disc.rotation.x = Math.PI / 2;
    g.add(at(disc, 0, h + 0.55, d / 2 + 0.3));
  }
  return g;
}

const KINDS = {
  post: { a: 0, body: '#FFF4DE', roof: '#5DA9E9', sign: '#5DA9E9', icon: 'envelope', who: 'pip' },
  library: { a: 72, body: '#F1E9FF', roof: '#9B7FE0', sign: '#9B7FE0', icon: 'page', who: 'mo' },
  cafe: { a: 144, body: '#FFE8EF', roof: '#F27DA0', sign: '#F27DA0', icon: 'cupIcon', who: 'bea' },
  greenhouse: { a: 216, glass: true, icon: 'leafIcon', who: 'juniper' },
  bakery: { a: 288, body: '#FFF0DF', roof: '#EE9A5E', sign: '#EE9A5E', icon: 'flame', who: 'rosie' },
};
const DOOR = V(0, 0.9, 1.8);

function awning(g, c1, c2, y = 2.0) {
  const n = 7, w = 3.6 / n;
  for (let i = 0; i < n; i++) {
    const s = rbox(w, 0.08, 0.95, i % 2 ? c2 : c1, 0.03);
    s.position.set(-1.8 + w / 2 + i * w, y, 1.95);
    s.rotation.x = 0.42;
    g.add(s);
  }
}

let plant, cafeTable, chimneyTop;
const ringBlocks = [];
const ringIdle = new THREE.MeshLambertMaterial({ color: '#FFFFFF' });
const ringFocus = new THREE.MeshLambertMaterial({ color: '#FFD24A', emissive: '#FFB938', emissiveIntensity: 0.7 });
const ringBreak = new THREE.MeshLambertMaterial({ color: '#9DF29A', emissive: '#3FAE63', emissiveIntensity: 0.6 });
const SEAT = V(2.05, 0, 2.62), SEAT_DOOR = V(0, 0, 2.2), BY_BEA = V(-0.35, 0, 3.55);
const tableCups = [];

function buildTown() {
  // island
  const grass = mesh(new THREE.CylinderGeometry(13, 13.2, 1, 18), '#A3DE88');
  grass.position.y = -0.5;
  grass.userData.click = (hit) => plantFlower(hit);
  world.add(grass);
  clickables.push(grass);
  const under = new THREE.Group();
  under.add(at(mesh(new THREE.CylinderGeometry(13.25, 12.7, 1.1, 18), '#86C96E'), 0, -1.5, 0));
  const dirt = mesh(new THREE.ConeGeometry(12.7, 7, 18), '#CF9A66');
  dirt.rotation.x = Math.PI; dirt.position.y = -5.55;
  under.add(dirt);
  const rock = mesh(new THREE.ConeGeometry(7.5, 6, 12), '#AFA6C2');
  rock.rotation.x = Math.PI; rock.position.y = -8.6;
  under.add(rock);
  for (let i = 0; i < 14; i++) {
    const a = rand(0, TAU), r = rand(7, 11);
    under.add(at(rbox(rand(0.6, 1.3), rand(0.5, 1), rand(0.6, 1.3), pick(['#B98758', '#C9A27A', '#9E95B3']), 0.15), Math.sin(a) * r, rand(-6, -3), Math.cos(a) * r));
  }
  under.userData.click = () => { kick(world, 4); burst([T.sparkW, T.spark], wpos(rock, V(0, -1, 0)), 10, 4); };
  world.add(under);
  clickables.push(under);
  springy(world);

  // paths
  const pathMat = new THREE.MeshLambertMaterial({ color: '#F6E4BE', polygonOffset: true, polygonOffsetFactor: -1 });
  const ring = new THREE.Mesh(new THREE.RingGeometry(9.1, 10.7, 64), pathMat);
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.01; ring.receiveShadow = true;
  world.add(ring);
  const plaza = new THREE.Mesh(new THREE.CircleGeometry(3.6, 40), pathMat);
  plaza.rotation.x = -Math.PI / 2; plaza.position.y = 0.01; plaza.receiveShadow = true;
  world.add(plaza);
  for (const k of Object.keys(KINDS)) {
    const a = KINDS[k].a * D2R;
    const sp = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 2.1), pathMat);
    sp.rotation.x = -Math.PI / 2; sp.rotation.z = a; sp.receiveShadow = true;
    sp.position.set(Math.sin(a) * 8.3, 0.012, Math.cos(a) * 8.3);
    world.add(sp);
  }

  // buildings
  for (const [k, o] of Object.entries(KINDS)) {
    const g = house(o);
    const a = o.a * D2R;
    g.position.set(Math.sin(a) * R_B, 0, Math.cos(a) * R_B);
    g.rotation.y = a;
    world.add(g);
    springy(g);
    g.userData.click = () => buildingClick(k);
    clickables.push(g);
    const icon = spriteOf(o.icon, 0.8, { center: 0.5 });
    icon.position.set(0, o.glass ? 5.0 : 5.3, 0);
    g.add(icon);
    B[k] = { g, a, o, icon };
  }

  // post office extras
  const P = B.post.g;
  P.add(at(rbox(0.16, 1.0, 0.16, '#6B4B3E', 0.05), 2.25, 0.5, 2.0));
  const mailbox = at(rbox(0.6, 0.48, 0.75, '#E8505B', 0.18), 2.25, 1.15, 2.0);
  P.add(mailbox);
  P.add(at(rbox(0.06, 0.4, 0.06, '#FFD24A', 0.02), 2.58, 1.45, 2.1));

  // library extras
  const Lb = B.library.g;
  const bk = ['#E8505B', '#5DA9E9', '#FFD24A', '#7FCB6B', '#9B7FE0'];
  for (let i = 0; i < 5; i++) Lb.add(at(rbox(0.75 - i * 0.06, 0.16, 0.5, bk[i], 0.04), 2.2, 0.08 + i * 0.17, 2.1));
  for (let i = 0; i < 3; i++) Lb.add(at(rbox(0.16, 0.6, 0.45, bk[i + 1], 0.04), 2.65 + i * 0.0, 0.3, 1.2 + i * 0.2));

  // café extras
  const Cf = B.cafe.g;
  awning(Cf, '#F27DA0', '#FFFFFF');
  cafeTable = new THREE.Group();
  cafeTable.add(at(mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.1, 16), '#FFFFFF'), 0, 0.8, 0));
  cafeTable.add(at(mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.8, 8), '#6B4B3E'), 0, 0.4, 0));
  cafeTable.position.set(2.05, 0, 3.3);
  Cf.add(cafeTable);
  for (const [sx, sz] of [[2.05, 2.6], [2.95, 3.3]]) Cf.add(at(mesh(new THREE.CylinderGeometry(0.26, 0.22, 0.5, 10), '#F7B3C8'), sx, 0.25, sz));
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    const b = rbox(0.26, 0.26, 0.16, ringIdle, 0.06);
    b.castShadow = false;
    b.position.set(Math.sin(a) * 0.95, 5.3 + Math.cos(a) * 0.95, 0);
    Cf.add(b);
    ringBlocks.push(b);
  }
  const guest = makeChar('you', ['Shh, I\'m focusing!', 'Just one more page.', 'This is my favourite seat.', 'So cozy in here.'], undefined, 'guest');
  guest.g.visible = false;
  Cf.add(guest.g);

  // greenhouse plant + beds
  const G = B.greenhouse.g;
  plant = makePlant();
  plant.position.set(0, 0, 0.3);
  G.add(plant);
  for (const x of [-1.2, 1.2]) {
    G.add(at(rbox(0.7, 0.35, 2.2, '#B98758', 0.08), x, 0.18, -0.2));
    for (let i = 0; i < 3; i++) {
      const b = mesh(new THREE.IcosahedronGeometry(0.22, 0), pick(['#6BBF63', '#7FCB6B', '#93D873']));
      b.position.set(x, 0.5, -0.9 + i * 0.7);
      G.add(b);
    }
  }
  const can = new THREE.Group();
  can.add(at(mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.42, 10), '#5DA9E9'), 0, 0.21, 0));
  const spout = mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.45, 6), '#5DA9E9');
  spout.rotation.z = -0.9; spout.position.set(0.3, 0.35, 0);
  can.add(spout);
  can.position.set(1.9, 0, 2.2);
  G.add(can);

  // bakery extras
  const Bk = B.bakery.g;
  awning(Bk, '#FFC93C', '#FFFFFF');
  Bk.add(at(rbox(0.6, 1.4, 0.6, '#C9694A', 0.08), 0.95, 3.55, -0.5));
  chimneyTop = at(new THREE.Object3D(), 0.95, 4.4, -0.5);
  Bk.add(chimneyTop);
  Bk.add(at(rbox(1.2, 0.18, 0.5, '#B98758', 0.05), 2.1, 0.55, 2.25));
  Bk.add(at(rbox(0.12, 0.5, 0.4, '#8A5A44', 0.03), 1.6, 0.25, 2.25));
  Bk.add(at(rbox(0.12, 0.5, 0.4, '#8A5A44', 0.03), 2.6, 0.25, 2.25));

  // characters at work
  const Lines = {
    pip: ['A letter for you!', 'Every letter helps me find a bike part.', 'Mail day, every day!', 'Got a task? I\'ll carry it.'],
    mo: ['Every note is a page in my book.', 'Shh… just kidding, hi!', 'Doodles welcome!', 'This book never runs out of pages.'],
    bea: ['What can I get you?', 'Pick a seat, stay a while.', 'Breaks are for wandering!', 'Fresh pot just brewed.'],
    juniper: ['Water a habit, watch it bloom.', 'Streaks grow roots.', 'This one\'s almost a bud!', 'Little and often!'],
    rosie: ['Fresh treats, still warm!', 'Save three to rescue a streak.', 'Focus bakes the best cookies.', 'Want a cupcake, dear?'],
    you: ['That\'s you!', 'Ready to focus?', 'Your town missed you.'],
  };
  const pip = makeChar('pip', Lines.pip);
  world.add(pip.g);
  pip.ang = 0.5; pip.rad = 9.9;
  const place = (name, k, x, z) => { const c = makeChar(name, Lines[name]); c.g.position.set(x, 0, z); B[k].g.add(c.g); c.home = c.g.position.clone(); return c; };
  place('mo', 'library', -1.75, 3.0);
  const bea = place('bea', 'cafe', -1.2, 3.0);
  bea.A = V(-1.2, 0, 3.0); bea.Bp = V(0.75, 0, 3.3); bea.s01 = 0; bea.wait = 1;
  place('juniper', 'greenhouse', -1.85, 3.0);
  place('rosie', 'bakery', -1.65, 3.05);

  const cat = makeChar('sleepyCat', ['Mrrp.', 'Zzz…', 'Purr…'], CAT_SLEEP);
  cat.g.position.set(0.95, 0, 3.0);
  B.bakery.g.add(cat.g);
  cat.asleep = true;
  cat.g.userData.click = () => catClick(cat);

  // town center: blossom tree, bench and you
  const big = tree(0, 0, 1.7, 'blossom');
  big.userData.click = () => { shake(big); burst([T.heart, T.sparkP], wpos(big, V(0, 4.5, 0)), 16, 4, { g: -2.5, life: 2.2, size: 0.45 }); };
  const ba = 36 * D2R, br = 2.7;
  const bench = new THREE.Group();
  bench.add(at(rbox(1.4, 0.12, 0.45, '#B98758', 0.04), 0, 0.5, 0));
  bench.add(at(rbox(1.4, 0.45, 0.1, '#B98758', 0.04), 0, 0.8, -0.2));
  for (const x of [-0.55, 0.55]) bench.add(at(rbox(0.1, 0.5, 0.4, '#6B4B3E', 0.03), x, 0.25, 0));
  bench.position.set(Math.sin(ba) * br, 0, Math.cos(ba) * br);
  bench.rotation.y = ba;
  world.add(bench);
  const you = makeChar('you', Lines.you);
  you.g.position.set(0, 0.28, 0.05);
  bench.add(you.g);

  // pond with a duck
  const pa = 36 * D2R, pr = 11.75;
  const pond = new THREE.Group();
  pond.position.set(Math.sin(pa) * pr, 0, Math.cos(pa) * pr);
  world.add(pond);
  const water = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.08, 20), waterMat);
  water.position.y = 0.03;
  water.receiveShadow = true;
  pond.add(water);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    pond.add(at(rbox(0.36, 0.22, 0.3, pick(['#C9C2D6', '#B5AEC6', '#DAD4E4']), 0.08), Math.sin(a) * 1.18, 0.08, Math.cos(a) * 1.18));
  }
  const duck = makeChar('duck', ['Quack!', 'Quack quack!', 'Splish splash!'], 6 * PX * 1.3);
  pond.add(duck.g);
  duck.g.children[1].visible = false;
  duck.pondAng = 0;
  duck.g.userData.click = () => { say(duck.g, pick(duck.lines), 1.2); hop(duck); burst(T.drop, wpos(duck.g, V(0, 0.2, 0)), 10, 3, { size: 0.22, g: -9 }); };

  // lamps
  for (let i = 0; i < 5; i++) {
    const a = (36 + i * 72) * D2R, r = 8.55;
    const L = new THREE.Group();
    L.position.set(Math.sin(a) * r, 0, Math.cos(a) * r);
    L.add(at(rbox(0.16, 2.4, 0.16, '#4A3F55', 0.05), 0, 1.2, 0));
    L.add(at(rbox(0.5, 0.12, 0.5, '#4A3F55', 0.04), 0, 2.45, 0));
    L.add(at(rbox(0.38, 0.4, 0.38, lampMat, 0.08), 0, 2.2, 0));
    const pl = new THREE.PointLight('#FFC56B', 0, 9, 2);
    pl.position.y = 2.1;
    L.add(pl);
    lamps.push(pl);
    world.add(L);
    springy(L);
    L.userData.click = () => { kick(L, 8); burst([T.spark, T.sparkW], wpos(L, V(0, 2.3, 0)), 10, 3, { size: 0.3, g: -1, life: 1 }); };
    clickables.push(L);
  }

  // trees around the edge
  const T0 = [[100, 12.1, 'round'], [115, 11.6, 'pine'], [172, 12.1, 'blossom'], [188, 11.6, 'round'], [244, 12.2, 'pine'], [260, 11.6, 'round'], [316, 12.1, 'blossom'], [331, 11.6, 'pine'], [50, 12.3, 'round'], [24, 12.4, 'pine']];
  for (const [d, r, k] of T0) { const a = d * D2R; tree(Math.sin(a) * r, Math.cos(a) * r, rand(0.8, 1.05), k); }
  for (const d of [108, 180, 252, 324]) { const a = d * D2R; bush(Math.sin(a) * 3.9, Math.cos(a) * 3.9); }
  for (let i = 0; i < 46; i++) {
    const a = rand(0, TAU), r = rand(10.9, 12.8);
    if (Math.abs(((a / D2R) % 360) - 36) < 9) continue;
    flower(V(Math.sin(a) * r, 0, Math.cos(a) * r), true);
  }

  // floating mini islands
  for (let i = 0; i < 4; i++) {
    const a = (25 + i * 95) * D2R, r = rand(19, 23);
    const m = new THREE.Group();
    m.add(at(mesh(new THREE.CylinderGeometry(1.6, 1.6, 0.5, 9), '#A3DE88'), 0, -0.25, 0));
    const c = mesh(new THREE.ConeGeometry(1.6, 2.4, 9), '#CF9A66');
    c.rotation.x = Math.PI; c.position.y = -1.7;
    m.add(c);
    m.position.set(Math.sin(a) * r, rand(-3, 3), Math.cos(a) * r);
    m.userData.baseY = m.position.y;
    m.userData.ph = rand(0, 6);
    world.add(m);
    if (i % 2) treeIn(m, 0, 0, 0.7, pick(['round', 'blossom'])); else { const s = spriteOf(pick(['pottedPlant', 'duck', 'cat']), 1); m.add(s); }
    springy(m);
    m.userData.click = () => { kick(m, 8); burst([T.spark, T.sparkP, T.sparkB], wpos(m, V(0, 1, 0)), 14, 4, { size: 0.35 }); };
    clickables.push(m);
    minis.push(m);
  }

  // clouds
  for (let i = 0; i < 7; i++) {
    const c = new THREE.Group();
    const n = 3 + Math.floor(rand(0, 3));
    for (let j = 0; j < n; j++) {
      const s = rand(1.2, 2.2);
      const b = rbox(s * 1.4, s, s, cloudMat, 0.4);
      b.castShadow = false;
      b.position.set(j * 1.3 - n * 0.6, rand(-0.2, 0.4), rand(-0.4, 0.4));
      c.add(b);
    }
    c.userData.ang = (i / 7) * TAU + rand(-0.3, 0.3);
    c.userData.r = rand(20, 30);
    c.userData.y = rand(9, 15);
    c.userData.sp = null;
    scene.add(c);
    springy(c);
    c.userData.click = () => { kick(c, 8); setWeather((weather + 1) % 3); };
    clickables.push(c);
    clouds.push(c);
  }

  // celestial
  sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.sun, transparent: true, fog: false, depthWrite: false }));
  sunSprite.scale.set(14, 14, 1);
  sunSprite.position.set(70, 34, -170);
  scene.add(sunSprite);
  moonSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.moon, transparent: true, fog: false, depthWrite: false, opacity: 0 }));
  moonSprite.scale.set(11, 11, 1);
  moonSprite.position.set(-60, 36, -170);
  scene.add(moonSprite);

  // fireflies
  const fp = [];
  for (let i = 0; i < 60; i++) { const a = rand(0, TAU), r = rand(3, 13); fp.push(Math.sin(a) * r, rand(0.5, 3.5), Math.cos(a) * r); }
  fireGeo.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
  fireBase = Float32Array.from(fp);
  world.add(new THREE.Points(fireGeo, fireMat));

  // weather particles
  const wp = [];
  for (let i = 0; i < 1400; i++) wp.push(rand(-22, 22), rand(-2, 26), rand(-22, 22));
  wxGeo.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3));
  wxPts = new THREE.Points(wxGeo, wxMat);
  wxPts.visible = false;
  scene.add(wxPts);
}

const lamps = [], clouds = [], minis = [], flowers = [];
const cloudMat = new THREE.MeshLambertMaterial({ color: '#FFFFFF', emissive: '#FFFFFF', emissiveIntensity: 0.45, flatShading: true });
let sunSprite, moonSprite, fireBase, wxPts;
const fireGeo = new THREE.BufferGeometry();
const fireMat = new THREE.PointsMaterial({ color: '#FFE27A', size: 5, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false });
const wxGeo = new THREE.BufferGeometry();
const wxMat = new THREE.PointsMaterial({ color: '#BFE4FF', size: 3, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false });

const leafCols = { round: ['#7CCB6B', '#6BBF63', '#93D873'], blossom: ['#FFB7CF', '#FF9EC4', '#FFC8DA'], pine: ['#4FA86B', '#5DB878', '#6CC585'] };
function treeIn(parent, x, z, s, kind) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(s);
  if (kind === 'pine') {
    g.add(at(rbox(0.3, 0.8, 0.3, '#8B5E3C', 0.06), 0, 0.4, 0));
    [[1.3, 1.6, 1.3], [1.0, 1.4, 2.2], [0.7, 1.2, 3.0]].forEach(([r, h, y]) => g.add(at(mesh(new THREE.ConeGeometry(r, h, 7), pick(leafCols.pine)), 0, y, 0)));
  } else {
    g.add(at(rbox(0.34, 1.6, 0.34, '#8B5E3C', 0.08), 0, 0.8, 0));
    const cols = leafCols[kind];
    g.add(at(mesh(new THREE.IcosahedronGeometry(1.15, 0), cols[0]), 0, 2.2, 0));
    g.add(at(mesh(new THREE.IcosahedronGeometry(0.8, 0), cols[1]), 0.6, 2.7, 0.3));
    g.add(at(mesh(new THREE.IcosahedronGeometry(0.75, 0), cols[2]), -0.55, 2.6, -0.3));
  }
  parent.add(g);
  springy(g);
  g.userData.kind = kind;
  g.userData.click = () => { shake(g); burst(kind === 'blossom' ? [T.heart, T.sparkP] : [T.leafIcon], wpos(g, V(0, 2.4, 0)), 9, 3, { size: 0.35, g: -3, life: 1.8 }); };
  clickables.push(g);
  return g;
}
const tree = (x, z, s, kind) => treeIn(world, x, z, s, kind);
function bush(x, z) {
  const b = mesh(new THREE.IcosahedronGeometry(0.6, 0), pick(leafCols.round));
  b.position.set(x, 0.4, z);
  b.scale.y = 0.75;
  world.add(b);
  springy(b);
  b.userData.click = () => { kick(b, 9); burst(T.leafIcon, wpos(b, V(0, 0.6, 0)), 6, 3, { size: 0.3 }); };
  clickables.push(b);
}
function shake(g) { kick(g, 9); g.userData.shake = 1; }

const stemGeo = new THREE.CylinderGeometry(0.04, 0.05, 0.5, 5).translate(0, 0.25, 0);
const headGeo = new THREE.IcosahedronGeometry(0.17, 0);
const FLOWER = ['#FF9EC4', '#FFD24A', '#FFFFFF', '#B9A4FF', '#8FD3FF', '#FF8A80'];
function flower(p, quiet) {
  const g = new THREE.Group();
  g.position.copy(p);
  const st = mesh(stemGeo, '#5DAA5A');
  st.castShadow = false;
  g.add(st);
  const hd = mesh(headGeo, pick(FLOWER));
  hd.position.y = 0.55;
  g.add(hd);
  g.add(at(mesh(new THREE.IcosahedronGeometry(0.07, 0), '#FFE27A'), 0, 0.6, 0.12));
  g.rotation.y = rand(0, TAU);
  world.add(g);
  if (!quiet) {
    g.scale.setScalar(0.01);
    g.userData.grow = 0;
    flowers.push(g);
    if (flowers.length > 70) { const o = flowers.shift(); world.remove(o); }
  }
  return g;
}
function plantFlower(hit) {
  const p = world.worldToLocal(hit.point.clone());
  p.y = 0;
  const r = Math.hypot(p.x, p.z);
  if (r > 12.8) return;
  const f = flower(p);
  burst([T.sparkG, T.spark, T.sparkW], hit.point.clone().add(V(0, 0.4, 0)), 8, 2.5, { size: 0.28, life: 0.9 });
  return f;
}

/* habit plant */
function makePlant() {
  const g = new THREE.Group();
  g.add(at(mesh(new THREE.CylinderGeometry(0.42, 0.32, 0.5, 10), '#D9784F'), 0, 0.25, 0));
  g.add(at(mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.06, 10), '#6B4B3E'), 0, 0.5, 0));
  const stem = mesh(new THREE.CylinderGeometry(0.06, 0.08, 1, 6).translate(0, 0.5, 0), '#4FA86B');
  stem.position.y = 0.5;
  g.add(stem);
  const leaves = [];
  for (let i = 0; i < 6; i++) {
    const l = mesh(new THREE.IcosahedronGeometry(0.22, 0), i % 2 ? '#7CCB6B' : '#6BBF63');
    l.scale.set(1.5, 0.45, 0.8);
    const side = i % 2 ? 1 : -1;
    l.position.set(side * 0.22, 0.75 + i * 0.22, 0);
    l.rotation.z = side * 0.4;
    l.visible = false;
    g.add(l);
    leaves.push(l);
  }
  const bud = mesh(new THREE.IcosahedronGeometry(0.17, 0), '#FFB7CF');
  bud.visible = false;
  g.add(bud);
  const bloom = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    bloom.add(at(mesh(new THREE.IcosahedronGeometry(0.2, 0), '#FF8FB8'), Math.cos(a) * 0.26, 0, Math.sin(a) * 0.26));
  }
  bloom.add(mesh(new THREE.IcosahedronGeometry(0.17, 0), '#FFD24A'));
  bloom.visible = false;
  g.add(bloom);
  g.scale.setScalar(1.25);
  springy(g);
  g.userData.parts = { stem, leaves, bud, bloom };
  g.userData.click = () => { kick(g, 8); burst(T.drop, wpos(g, V(0, 2, 0)), 6, 2, { size: 0.22 }); };
  clickables.push(g);
  return g;
}
let growth = 0, growthShown = 0;
function updPlant(dt) {
  growthShown += (growth - growthShown) * Math.min(1, dt * 4);
  const { stem, leaves, bud, bloom } = plant.userData.parts;
  const hgt = 0.25 + growthShown * 0.21;
  stem.scale.y = hgt;
  leaves.forEach((l, i) => {
    const show = growthShown > i * 0.9 + 0.4 && 0.75 + i * 0.22 < 0.5 + hgt;
    l.visible = show;
  });
  bud.visible = growth >= 5 && growth < 7;
  bloom.visible = growth >= 7;
  bud.position.y = bloom.position.y = 0.5 + hgt + 0.1;
  bloom.rotation.y += dt * 0.8;
}

/* ---------------- interactions ---------------- */
function charClick(c) {
  hop(c);
  say(c.g, pick(c.lines), c.h + 0.6);
  job(c, true);
}
function catClick(cat) {
  if (cat.asleep) {
    cat.asleep = false;
    cat.s.material.map = T.cat;
    const h = CAT_AWAKE;
    cat.s.userData.sp.base.set(h * (8 / 7) * cat.dir, h, 1);
    say(cat.g, 'Mrrp?', 1.3);
    burst(T.heart, wpos(cat.g, V(0, 0.8, 0)), 5, 2, { size: 0.28 });
    hop(cat);
    clearTimeout(cat.tm);
    cat.tm = setTimeout(() => {
      cat.asleep = true;
      cat.s.material.map = T.sleepyCat;
      const h2 = CAT_SLEEP;
      cat.s.userData.sp.base.set(h2 * (14 / 9) * cat.dir, h2, 1);
    }, 5000);
  } else {
    hop(cat);
    say(cat.g, pick(['Purr…', 'Mrrp!', 'Meow.']), 1.3);
    burst(T.heart, wpos(cat.g, V(0, 0.8, 0)), 4, 2, { size: 0.28 });
  }
}
function doorOf(k) { return () => wpos(B[k].g, DOOR); }
function buildingClick(k) {
  const b = B[k];
  kick(b.g, 5);
  const door = wpos(b.g, DOOR);
  const c = C[b.o.who];
  if (k === 'post') burst(T.envelope, door, 7, 4, { size: 0.45, g: -6 });
  if (k === 'library') burst(T.page, door, 8, 4, { size: 0.45, g: -2, drag: 1 });
  if (k === 'cafe') { burst([T.heart, T.cupIcon], door, 8, 4, { size: 0.42 }); }
  if (k === 'greenhouse') { burst([T.leafIcon, T.drop, T.sparkG], wpos(b.g, V(0, 3, 0)), 12, 4, { size: 0.35 }); kick(plant, 8); }
  if (k === 'bakery') { burst([T.cupcake, T.cookie], door, 5, 4, { size: 0.5 }); smoke(8); }
  if (c && k !== 'post') { hop(c); say(c.g, pick(c.lines), c.h + 0.6); }
  burst([T.sparkW, T.spark], wpos(b.g, V(0, 4.6, 0)), 6, 3, { size: 0.3 });
}
function smoke(n = 1) {
  for (let i = 0; i < n; i++) emit(pick([T.puff, T.puffG]), wpos(chimneyTop), { v: V(rand(-0.3, 0.3), rand(1.2, 2), rand(-0.3, 0.3)), g: 0.2, life: rand(2, 3), size: rand(0.45, 0.8), spin: 0 });
}
function firework(p) {
  const cols = [T.spark, T.sparkP, T.sparkB, T.sparkG, T.heart, T.heartY, T.heartB, T.sparkW];
  for (let i = 0; i < 34; i++) {
    const d = V(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(rand(5, 9));
    emit(pick(cols), p, { v: d, g: -2.5, drag: 1.8, life: rand(1.3, 2), size: rand(0.7, 1.2) });
  }
}

/* jobs: the little things everyone does on their own */
function job(c, big) {
  const head = wpos(c.g, V(0, c.h, 0));
  switch (c.name) {
    case 'pip': {
      let best = null, bd = 1e9;
      for (const k in B) { const d = wpos(B[k].g, DOOR).distanceTo(wpos(c.g)); if (d < bd) { bd = d; best = k; } }
      fly(T.envelope, head, doorOf(best), { size: 0.55, dur: 1.1, arc: 2, done: (p) => { burst(T.spark, p, 5, 2, { size: 0.25, life: 0.7 }); kick(B[best].g, 2.5); } });
      break;
    }
    case 'mo':
      fly(T.page, head, doorOf('library'), { size: 0.5, dur: 1.2, arc: 1.5, done: () => kick(B.library.g, 2) });
      if (big) burst(T.page, head, 5, 3, { size: 0.35, g: -1.5, drag: 1 });
      break;
    case 'bea':
      emit(T.puff, wpos(cafeTable, V(0, 1.1, 0)), { v: V(0, 1.2, 0), g: 0.3, life: 1.8, size: 0.4, spin: 0 });
      if (big) burst([T.heart, T.cupIcon], head, 6, 3, { size: 0.35 });
      break;
    case 'juniper': {
      const to = wpos(B.greenhouse.g, V(-0.6, 0.6, 1.6));
      for (let i = 0; i < (big ? 8 : 4); i++) {
        const v = to.clone().sub(head).multiplyScalar(rand(0.9, 1.2)); v.y = rand(2, 3.5);
        emit(T.drop, head, { v, g: -7, life: 0.9, size: 0.2 });
      }
      break;
    }
    case 'rosie':
      emit(pick([T.cupcake, T.cookie]), wpos(B.bakery.g, DOOR), { v: V(rand(-1, 1), 4, 2).applyQuaternion(B.bakery.g.getWorldQuaternion(new THREE.Quaternion())), g: -9, life: 1.1, size: 0.45 });
      if (big) smoke(5);
      break;
    case 'you':
      burst([T.heart, T.spark], head, 8, 3, { size: 0.3 });
      break;
    default:
      burst(T.heart, head, 4, 2, { size: 0.28 });
  }
}

/* ---------------- chapters / scroll ---------------- */
const sections = [...document.querySelectorAll('section[data-ch]')];
const CH = sections.map((s) => s.dataset.ch);
let chapter = 'hero', chProgress = 0;
const rail = $('#rail');
sections.forEach((s) => {
  const b = document.createElement('button');
  b.setAttribute('aria-label', s.dataset.ch);
  b.onclick = () => s.scrollIntoView({ behavior: 'smooth' });
  rail.appendChild(b);
});
const GREET = {
  post: ['pip', 'Got a task for me?'],
  library: ['mo', 'Draw me a page!'],
  cafe: ['bea', 'What can I get you?'],
  greenhouse: ['juniper', 'Let\'s water your habit!'],
  bakery: ['rosie', 'Something\'s baking!'],
};
function updChapter() {
  const mid = innerHeight / 2;
  let best = sections[0], bd = 1e9;
  for (const s of sections) {
    const r = s.getBoundingClientRect();
    const d = Math.abs(r.top + Math.min(r.height, innerHeight * 1.1) / 2 - mid);
    if (d < bd) { bd = d; best = s; }
  }
  if (scrollY < 80) best = sections[0];
  const r = best.getBoundingClientRect();
  chProgress = Math.min(1, Math.max(0, (mid - r.top) / r.height));
  const ch = best.dataset.ch;
  if (ch !== chapter) {
    chapter = ch;
    sections.forEach((s) => s.classList.toggle('on', s === best));
    [...rail.children].forEach((b, i) => b.classList.toggle('on', sections[i] === best));
    applyTod();
    updNext();
    const g = GREET[ch];
    if (g && C[g[0]]) setTimeout(() => { if (chapter === ch) { say(C[g[0]].g, g[1], C[g[0]].h + 0.6, 3.2); hop(C[g[0]]); } }, 700);
  }
}
addEventListener('scroll', updChapter, { passive: true });

/* the "next stop" button */
const NEXT = {
  hero: ['envelope', 'The post office'],
  post: ['page', 'The library'],
  library: ['cupIcon', 'The café'],
  cafe: ['leafIcon', 'The greenhouse'],
  greenhouse: ['flame', 'The bakery'],
  bakery: ['you', 'Wake up your town'],
  finale: ['page', 'Questions'],
  faq: ['pip', 'Back to the start'],
};
const touchy = matchMedia('(hover: none)').matches;
function updNext() {
  const btn = $('#next');
  const [icon, name] = NEXT[chapter];
  const last = chapter === 'faq';
  $('#nextIcon').src = `sprites/${icon}.png`;
  $('#nextName').textContent = name;
  $('#nextKick').textContent = chapter === 'hero' ? (touchy ? 'Swipe up to visit' : 'Scroll to visit') : last ? 'All done!' : 'Next stop';
  btn.classList.toggle('up', last);
  btn.classList.toggle('inner', chapter !== 'hero');
  btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop');
}
$('#next').addEventListener('click', () => (chapter === 'faq' ? goTo(0) : goTo(CH.indexOf(chapter) + 1)));

/* reels-style paging: one swipe = one section */
let wheelLock = 0, wheelAcc = 0;
function sectionIndex() {
  let bi = 0, bd = 1e9;
  sections.forEach((s, i) => { const d = Math.abs(s.getBoundingClientRect().top); if (d < bd) { bd = d; bi = i; } });
  return bi;
}
function goTo(i) {
  i = Math.max(0, Math.min(sections.length - 1, i));
  sections[i].scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' });
}
addEventListener('wheel', (e) => {
  if (e.ctrlKey || e.target.closest?.('#pad')) return;
  const i = sectionIndex();
  const r = sections[i].getBoundingClientRect();
  const dir = Math.sign(e.deltaY);
  if (!dir) return;
  // a section taller than the screen scrolls normally until its edge
  if (dir > 0 && r.bottom > innerHeight + 4 && r.top <= 4) return;
  if (dir < 0 && r.top < -4) return;
  e.preventDefault();
  const now = performance.now();
  if (now < wheelLock) { wheelLock = Math.max(wheelLock, now + 160); return; }
  wheelAcc += e.deltaY;
  if (Math.abs(wheelAcc) > 18) {
    wheelAcc = 0;
    wheelLock = now + 850;
    goTo(i + dir);
  }
}, { passive: false });
addEventListener('keydown', (e) => {
  if (e.target.closest?.('input')) return;
  const k = { ArrowDown: 1, PageDown: 1, ' ': 1, ArrowUp: -1, PageUp: -1 }[e.key];
  if (!k) return;
  e.preventDefault();
  goTo(sectionIndex() + (e.shiftKey && e.key === ' ' ? -1 : k));
});

function portrait() { return innerWidth < 820 || innerHeight > innerWidth; }
function viewFor(ch) {
  const p = portrait();
  if (ch === 'hero') return p ? { pos: V(0, 22, 64), look: V(0, 8.5, 0) } : { pos: V(-11, 15, 50), look: V(-11, 0.5, 0) };
  if (ch === 'finale' || ch === 'faq') return p ? { pos: V(0, 14, 68), look: V(0, 9, 0) } : { pos: V(0, 9, 56), look: V(0, 9.5, 0) };
  if (p) return { pos: V(0, 6.4, 37), look: V(0, 1.1, 7) };
  // keep the building on the right half at any screen shape
  const dist = 25;
  const halfW = Math.tan(17.5 * D2R) * dist * camera.aspect;
  const sx = -Math.min(halfW * 0.42, 7.5);
  return { pos: V(sx, 7.6, 7 + dist), look: V(sx, 2.2, 7) };
}

/* ---------------- time + weather controls ---------------- */
function applyTod() {
  tod = (chapter === 'finale' || chapter === 'faq') && !finaleOverride ? 2 : userTod;
  document.querySelectorAll('#todSeg button').forEach((b) => b.classList.toggle('on', +b.dataset.tod === tod));
}
let finaleOverride = false;
document.querySelectorAll('#todSeg button').forEach((b) => b.addEventListener('click', () => { userTod = +b.dataset.tod; if (chapter === 'finale') finaleOverride = true; applyTod(); }));
function setWeather(w) {
  weather = w;
  document.querySelectorAll('#wxSeg button').forEach((b) => b.classList.toggle('on', +b.dataset.wx === w));
  if (w) {
    wxPts.visible = true;
    wxMat.color.set(w === 1 ? '#BFE4FF' : '#FFFFFF');
    wxMat.size = w === 1 ? 3 : 5;
  }
}
document.querySelectorAll('#wxSeg button').forEach((b) => b.addEventListener('click', () => setWeather(+b.dataset.wx)));

/* ---------------- pointer: drag to spin, click to play ---------------- */
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let down = null, dragging = false, userAng = 0, userVel = 0, lastDragT = -10;
const mouse = { x: 0, y: 0, sx: 0, sy: 0, moved: false };
function hitAt(x, y) {
  ndc.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hits = ray.intersectObjects(clickables, true);
  for (const h of hits) {
    let o = h.object, hidden = false;
    for (let q = o; q; q = q.parent) if (!q.visible) hidden = true;
    if (hidden) continue;
    while (o && !o.userData.click) o = o.parent;
    if (o) return { o, h };
  }
  return null;
}
canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, id: e.pointerId }; dragging = false; userVel = 0; });
addEventListener('pointermove', (e) => {
  mouse.x = (e.clientX / innerWidth) * 2 - 1;
  mouse.y = (e.clientY / innerHeight) * 2 - 1;
  mouse.sx = e.clientX; mouse.sy = e.clientY; mouse.moved = true;
  if (!down) return;
  const dx = e.clientX - down.x;
  if (!dragging && Math.abs(dx) > 7) { dragging = true; try { canvas.setPointerCapture(down.id); } catch (_) {} }
  if (dragging) {
    const d = (e.movementX || 0) * 0.006;
    userAng += d; userVel = d * 60; lastDragT = clock.elapsedTime;
  }
});
addEventListener('pointerup', (e) => {
  if (down && !dragging && e.target === canvas) {
    const hit = hitAt(e.clientX, e.clientY);
    if (hit) hit.o.userData.click(hit.h);
    else { ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera); firework(ray.ray.at(40, V())); }
  }
  down = null; dragging = false;
});
addEventListener('pointercancel', () => { down = null; dragging = false; });

/* pixel confetti on every click, anywhere */
const PXC = ['#FFD24A', '#FF9EC4', '#8FD3FF', '#9DF29A', '#FFFFFF', '#B9A4FF'];
addEventListener('pointerdown', (e) => {
  if (e.target.closest && e.target.closest('#pad, input')) return;
  if (reduceMotion) return;
  for (let i = 0; i < 9; i++) {
    const d = document.createElement('i');
    d.className = 'px';
    d.style.left = e.clientX - 4 + 'px';
    d.style.top = e.clientY - 4 + 'px';
    d.style.background = pick(PXC);
    document.body.appendChild(d);
    const a = rand(0, TAU), r = rand(30, 70);
    d.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${Math.cos(a) * r}px, ${Math.sin(a) * r + 20}px) scale(.4)`, opacity: 0 }], { duration: rand(450, 700), easing: 'cubic-bezier(.2,.8,.4,1)' }).onfinish = () => d.remove();
  }
});

/* ---------------- big text: split + jump ---------------- */
document.querySelectorAll('.split').forEach((el) => {
  let n = 0;
  const walk = (node) => {
    [...node.childNodes].forEach((c) => {
      if (c.nodeType === 3) {
        const frag = document.createDocumentFragment();
        c.textContent.split(/(\s+)/).forEach((word) => {
          if (!word) return;
          if (/^\s+$/.test(word)) { frag.appendChild(document.createTextNode(' ')); return; }
          const w = document.createElement('span');
          w.className = 'w';
          [...word].forEach((ch) => {
            const s = document.createElement('span');
            s.className = 'ch';
            s.textContent = ch;
            s.style.transitionDelay = `${n++ * 28}ms`;
            w.appendChild(s);
          });
          frag.appendChild(w);
        });
        c.replaceWith(frag);
      }
    });
  };
  walk(el);
  el.setAttribute('aria-label', el.textContent);
  el.addEventListener('pointerover', (e) => {
    const s = e.target.closest('.ch');
    if (!s || s.classList.contains('jump')) return;
    s.classList.add('jump');
    s.addEventListener('animationend', () => s.classList.remove('jump'), { once: true });
  });
});
setTimeout(() => sections[0].classList.add('on'), 150);

/* ---------------- widgets ---------------- */
// screen point -> 3D point in front of the camera
function fromScreen(el, dist = 9) {
  const r = el.getBoundingClientRect();
  ndc.set(((r.left + r.width / 2) / innerWidth) * 2 - 1, -((r.top + r.height / 2) / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  return ray.ray.at(dist, V());
}

// Pip: tasks → letters
const DAYN = { sun: 'Sun', sunday: 'Sun', mon: 'Mon', monday: 'Mon', tue: 'Tue', tues: 'Tue', tuesday: 'Tue', wed: 'Wed', wednesday: 'Wed', thu: 'Thu', thur: 'Thu', thurs: 'Thu', thursday: 'Thu', fri: 'Fri', friday: 'Fri', sat: 'Sat', saturday: 'Sat', today: 'Today', tonight: 'Tonight', tomorrow: 'Tomorrow', tmrw: 'Tomorrow', day: 'day', morning: 'morning', night: 'night', week: 'week' };
const DAYRE = 'sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tues|tue|wed|thurs|thur|thu|fri|sat';
function parseTask(s) {
  let t = ` ${s.toLowerCase()} `;
  let rep = null, day = null, time = null, m;
  if ((m = t.match(new RegExp(`\\severy\\s+(day|morning|night|week|${DAYRE})\\b`)))) { rep = DAYN[m[1]]; t = t.replace(m[0], ' '); }
  if ((m = t.match(new RegExp(`\\s(?:on\\s+)?(today|tonight|tomorrow|tmrw|${DAYRE})\\b`)))) { day = DAYN[m[1]]; t = t.replace(m[0], ' '); }
  if ((m = t.match(/\s(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/) || t.match(/\sat\s+(\d{1,2})(?::(\d{2}))?\b/))) {
    let h = +m[1]; const mm = m[2] || '00'; let ap = m[3];
    if (h > 12) { h -= 12; ap = 'pm'; }
    if (!ap) ap = h < 8 || h === 12 ? 'pm' : 'am';
    if (h === 0) h = 12;
    time = `${h}:${mm} ${ap.toUpperCase()}`;
    t = t.replace(m[0], ' ');
  }
  if (day === 'Tonight' && !time) time = '8:00 PM';
  t = t.replace(/\s(on|at|by|every)\s*$/g, ' ').replace(/\s+/g, ' ').trim();
  const title = t ? t[0].toUpperCase() + t.slice(1) : 'A little task';
  const when = rep ? `Every ${rep}` : day || 'Anytime';
  return { title, chip: [when, time].filter(Boolean).join(' · ') };
}
let delivered = 0;
$('#taskForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const inp = $('#taskIn');
  const v = inp.value.trim() || inp.placeholder;
  const { title, chip } = parseTask(v);
  const box = $('#letters');
  const el = document.createElement('div');
  el.className = 'letter';
  el.innerHTML = '<img src="sprites/envelope.png" alt=""><b></b><span></span>';
  el.querySelector('b').textContent = title;
  el.querySelector('span').textContent = chip;
  box.appendChild(el);
  while (box.children.length > 3) box.firstChild.remove();
  inp.value = '';
  const pip = C.pip;
  fly(T.envelope, fromScreen(inp, 10), () => wpos(pip.g, V(0, pip.h + 0.3, 0)), {
    size: 0.9, dur: 0.9, arc: 1, end: 0.6,
    done: () => {
      hop(pip);
      delivered++;
      say(pip.g, delivered === 1 ? 'On it! One letter.' : `On it! ${delivered} letters today.`, pip.h + 0.6);
      setTimeout(() => fly(T.envelope, wpos(pip.g, V(0, pip.h, 0)), doorOf('post'), { size: 0.6, dur: 1, arc: 2.2, done: (p) => { burst([T.spark, T.heart], p, 10, 3, { size: 0.3 }); kick(B.post.g, 5); } }), 350);
    },
  });
});
document.querySelectorAll('[data-try]').forEach((b) => b.addEventListener('click', () => { $('#taskIn').value = b.dataset.try; $('#taskForm').requestSubmit(); }));

// Mo: doodle pad → page
const pad = $('#pad'), pctx = pad.getContext('2d');
const PAD_COLS = ['#2B2233', '#FF6F9E', '#5DA9E9', '#4FA86B', '#FFC93C'];
let padCol = PAD_COLS[0], drawing = false, last = null, padInk = 0;
PAD_COLS.forEach((c, i) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.style.background = c;
  b.setAttribute('aria-label', 'colour');
  if (!i) b.classList.add('on');
  b.onclick = () => { padCol = c; [...$('#swatches').children].forEach((x) => x.classList.toggle('on', x === b)); };
  $('#swatches').appendChild(b);
});
function padPt(e) { const r = pad.getBoundingClientRect(); return [Math.floor(((e.clientX - r.left) / r.width) * pad.width), Math.floor(((e.clientY - r.top) / r.height) * pad.height)]; }
function padDot(x, y) { pctx.fillStyle = padCol; pctx.fillRect(x - 1, y - 1, 3, 3); padInk++; }
pad.addEventListener('pointerdown', (e) => { drawing = true; pad.setPointerCapture(e.pointerId); last = padPt(e); padDot(...last); });
pad.addEventListener('pointermove', (e) => {
  if (!drawing) return;
  const p = padPt(e);
  const n = Math.max(Math.abs(p[0] - last[0]), Math.abs(p[1] - last[1]), 1);
  for (let i = 1; i <= n; i++) padDot(Math.round(last[0] + ((p[0] - last[0]) * i) / n), Math.round(last[1] + ((p[1] - last[1]) * i) / n));
  last = p;
});
pad.addEventListener('pointerup', () => (drawing = false));
$('#clearPad').onclick = () => { pctx.clearRect(0, 0, pad.width, pad.height); padInk = 0; };
let pages = 0;
$('#sendPad').onclick = () => {
  const c = document.createElement('canvas');
  c.width = pad.width + 12; c.height = pad.height + 12;
  const x = c.getContext('2d');
  x.fillStyle = INK; x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = '#FFF6E5'; x.fillRect(3, 3, c.width - 6, c.height - 6);
  x.drawImage(pad, 6, 6);
  const tex = canvasTex(c);
  const mo = C.mo;
  const blank = padInk === 0;
  fly(tex, fromScreen(pad, 9), () => wpos(mo.g, V(0, mo.h + 0.4, 0)), {
    size: 1.4, dur: 1.0, arc: 1.2, end: 0.5,
    done: () => {
      hop(mo);
      pages++;
      say(mo.g, blank ? 'A blank page? How mysterious!' : pick(['Lovely page! Into the book.', 'Ooh, a masterpiece!', `Page ${pages} of the book!`]), mo.h + 0.6);
      setTimeout(() => fly(tex, wpos(mo.g, V(0, mo.h, 0)), doorOf('library'), { size: 0.7, dur: 1, arc: 1.6, end: 0.2, done: (p) => { burst([T.page, T.spark, T.heart], p, 10, 3, { size: 0.32 }); kick(B.library.g, 5); tex.dispose(); } }), 400);
    },
  });
  pctx.clearRect(0, 0, pad.width, pad.height);
  padInk = 0;
};

// Bea: a real focus session at the café
let drink = DRINKS[0], rounds = [25, 5], session = null;
const FOCUS_S = 15, BREAK_S = 8; // real seconds the demo round takes
DRINKS.forEach((d, i) => {
  d.tex = canvasTex(cupCanvas(d.col));
  const b = document.createElement('button');
  b.type = 'button';
  b.innerHTML = `<img src="${pixCanvas(ART.cup, { K: INK, L: d.col, W: '#FFFFFF', s: '#D9D2E0' }, 6).toDataURL()}" alt=""><span></span>`;
  b.querySelector('span').textContent = d.name;
  if (!i) b.classList.add('on');
  b.onclick = () => {
    drink = d;
    [...$('#drinks').children].forEach((x) => x.classList.toggle('on', x === b));
    hop(C.bea);
    say(C.bea.g, pick([`${d.name}? Great pick!`, `${d.name}, my favourite.`, `Ooh, ${d.name.toLowerCase()}!`]), C.bea.h + 0.6);
  };
  $('#drinks').appendChild(b);
});
document.querySelectorAll('#rounds button').forEach((b) => b.addEventListener('click', () => {
  if (session && session.phase !== 'done') return;
  rounds = b.dataset.r.split(',').map(Number);
  document.querySelectorAll('#rounds button').forEach((x) => x.classList.toggle('on', x === b));
  setTimer(rounds[0] * 60, `${rounds[0]} min focus, ${rounds[1]} min break`, '');
}));
const fmt = (sec) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
let lastTimer = '';
function setTimer(sec, lbl, cls) {
  const k = fmt(sec) + lbl + cls;
  if (k === lastTimer) return;
  lastTimer = k;
  $('#tmr').textContent = fmt(sec);
  $('#tmrLbl').textContent = lbl;
  $('#timer').className = `timer ${cls}`;
}
function ringShow(phase, p) {
  const n = Math.round(p * 12);
  ringBlocks.forEach((b, i) => {
    const m = phase === 'focus' ? (i < n ? ringFocus : ringIdle) : phase === 'break' ? (i >= n ? ringBreak : ringIdle) : ringIdle;
    if (b.material !== m) { b.material = m; b.scale.setScalar(1.35); }
    b.scale.lerp(V(1, 1, 1), 0.15);
  });
}
const BREAK_CHAT = [
  ['bea', 'How\'s the work going?'], ['guest', 'Better than I thought!'],
  ['bea', 'Try the window seat next.'], ['guest', 'This place is so cozy.'],
  ['bea', 'Refill before the next round?'], ['guest', 'Yes please!'],
];
function startSession() {
  if (session && session.phase !== 'done') return;
  const g = C.guest, bea = C.bea;
  tableCups.splice(0).forEach((o) => { cafeTable.remove(o); o.material.dispose(); });
  g.g.visible = true;
  g.g.position.copy(SEAT_DOOR);
  g.target = SEAT.clone();
  burst([T.sparkW, T.spark], wpos(g.g, V(0, 1, 0)), 10, 3, { size: 0.3 });
  hop(bea);
  say(bea.g, `One ${drink.name.toLowerCase()}, coming up!`, bea.h + 0.6);
  const d = drink;
  setTimeout(() => fly(d.tex, wpos(bea.g, V(0, bea.h, 0)), () => wpos(cafeTable, V(-0.2, 0.85, -0.1)), {
    size: 0.6, dur: 1.0, arc: 1.4, end: 0.8,
    keep: (s) => { scene.remove(s); s.center.set(0.5, 0); s.scale.set(0.48, 0.48, 1); s.position.set(-0.2, 0.85, -0.1); cafeTable.add(s); tableCups.push(s); },
    done: (p) => burst([T.heart, T.sparkP], p, 8, 2.5, { size: 0.3 }),
  }), 700);
  session = { phase: 'focus', t: 0, dur: FOCUS_S, mins: rounds[0], work: 1 };
  $('#focusBtn').disabled = true;
  $('#focusBtn').textContent = 'Focusing…';
  document.querySelectorAll('#rounds button').forEach((x) => (x.disabled = true));
  setTimeout(() => say(g.g, pick(['Okay, focus time.', 'Let\'s do this.', 'Phone down, head in.']), g.h + 0.6), 1700);
}
$('#focusBtn').addEventListener('click', startSession);
function updSession(dt) {
  if (!session || session.phase === 'done') { ringShow('idle', 0); return; }
  const g = C.guest, bea = C.bea;
  session.t += dt;
  const p = Math.min(1, session.t / session.dur);
  ringShow(session.phase, p);
  const ring = wpos(B.cafe.g, V(0, 5.3, 0));
  if (session.phase === 'focus') {
    setTimer(session.mins * 60 * (1 - p), `Focus round · ${drink.name}`, 'focus');
    session.work -= dt;
    if (session.work <= 0 && g.g.position.distanceTo(SEAT) < 0.1) {
      session.work = rand(0.8, 1.4);
      emit(pick([T.page, T.sparkW, T.spark, T.heartY]), wpos(g.g, V(0, g.h + 0.1, 0)), { v: V(rand(-0.5, 0.5), 1.3, 0), g: 0, life: 1.2, size: 0.26 });
    }
    if (p >= 1) {
      session = { phase: 'break', t: 0, dur: BREAK_S, mins: rounds[1], chat: 1.2, line: 0 };
      burst([T.spark, T.heart, T.sparkB, T.sparkG], ring, 26, 5, { size: 0.4, life: 1.6 });
      kick(B.cafe.g, 6);
      hop(g);
      say(g.g, 'Round done!', g.h + 0.6);
      setTimeout(() => say(bea.g, 'Break time! Stretch those legs.', bea.h + 0.6), 700);
      // focus bakes a treat
      const kind = pick(['cupcake', 'cookie']);
      fly(T[kind], wpos(B.cafe.g, DOOR), doorOf('bakery'), { size: 0.6, dur: 1.8, arc: 5, end: 0.6, done: (q) => { burst(T.spark, q, 8, 3, { size: 0.3 }); kick(B.bakery.g, 5); addTreat(kind); say(C.rosie.g, 'A treat from your focus!', C.rosie.h + 0.6); } });
    }
  } else {
    setTimer(session.mins * 60 * (1 - p), 'Break · wander the café', 'break');
    session.chat -= dt;
    if (session.chat <= 0) {
      const [who, line] = BREAK_CHAT[session.line % BREAK_CHAT.length];
      session.line++;
      session.chat = 2.1;
      say(C[who].g, line, C[who].h + 0.6, 2);
      g.target = session.line % 4 < 2 ? BY_BEA.clone() : SEAT.clone();
    }
    if (p >= 1) {
      session = { phase: 'done' };
      g.target = SEAT.clone();
      setTimer(0, 'Done! Your treat is at the bakery.', '');
      say(g.g, 'That felt good!', g.h + 0.6);
      burst([T.heart, T.spark, T.sparkP], ring, 20, 4, { size: 0.35 });
      $('#focusBtn').disabled = false;
      $('#focusBtn').textContent = 'Another round';
      document.querySelectorAll('#rounds button').forEach((x) => (x.disabled = false));
    }
  }
}

// Juniper: water a habit
const DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const watered = new Array(7).fill(false);
DAYS.forEach((d, i) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.innerHTML = `<i></i>${d}`;
  b.onclick = () => {
    watered[i] = !watered[i];
    b.classList.toggle('done', watered[i]);
    growth = watered.filter(Boolean).length;
    let run = 0, best = 0;
    watered.forEach((w) => { run = w ? run + 1 : 0; best = Math.max(best, run); });
    $('#streakN').textContent = best;
    const j = C.juniper;
    kick(plant, 7);
    if (watered[i]) {
      hop(j);
      job(j, true);
      const top = wpos(plant, V(0, 2.4, 0));
      for (let k = 0; k < 8; k++) emit(T.drop, top.clone().add(V(rand(-0.4, 0.4), rand(0, 0.5), rand(-0.4, 0.4))), { v: V(0, -1, 0), g: -8, life: 0.6, size: 0.18 });
      if (growth === 7) {
        say(j.g, 'It bloomed! A full week!', j.h + 0.6, 3.5);
        burst([T.heart, T.sparkP, T.spark, T.leafIcon], wpos(plant, V(0, 2.2, 0)), 24, 5, { size: 0.35, life: 2 });
      } else say(j.g, ['A sprout!', 'Growing!', 'More leaves!', 'Look at it go!', 'A little bud!', 'Almost there!'][Math.min(5, growth - 1)] || 'Watered!', j.h + 0.6);
    } else say(j.g, 'Skipped a day? That\'s okay.', j.h + 0.6);
  };
  $('#week').appendChild(b);
});

// Rosie: bake treats
let treats = 0;
function addTreat(kind) {
      treats++;
      const img = document.createElement('img');
      img.src = pixCanvas(ART[kind], kind === 'cupcake' ? { K: INK, R: '#E8505B', P: '#FF9EC4', W: '#FFFFFF', B: '#7FC6F0', b: '#B8E2FA' } : { K: INK, C: '#E9B26B', c: '#7A4A35' }, 6).toDataURL();
      img.alt = kind;
      const tray = $('#tray');
      tray.appendChild(img);
      while (tray.children.length > 9) tray.firstChild.remove();
      $('#trayNote').textContent = treats >= 3 ? `${treats} treats. Three can rescue a broken streak.` : `${treats} treat${treats > 1 ? 's' : ''} baked. Save three to rescue a streak.`;
}
$('#bake').onclick = () => {
  const r = C.rosie;
  hop(r);
  smoke(10);
  const kind = pick(['cupcake', 'cookie']);
  say(r.g, treats === 2 ? 'Three! Enough to rescue a streak.' : pick(['Fresh out of the oven!', 'Still warm!', 'Mind, it\'s hot!']), r.h + 0.6);
  fly(T[kind], wpos(B.bakery.g, DOOR), () => fromScreen($('#tray'), 9), { size: 0.6, dur: 1.0, arc: 2.2, end: 1.4, done: () => addTreat(kind) });
};

/* ---------------- loop ---------------- */
const clock = new THREE.Clock();
let baseAng = 0, spin = 0;
const camPos = V(0, 30, 80), camLook = V(0, 0, 0);
const jobT = {};
const prevScreen = V();
let hovered = null;

function wrap(a) { return Math.atan2(Math.sin(a), Math.cos(a)); }

function tick() {
  const dt = Math.min(0.05, clock.getDelta());
  const t = clock.elapsedTime;

  // environment lerp
  const tg = TODC[tod];
  const k = 1 - Math.exp(-dt * 2.2);
  COLK.forEach((key) => E[key].lerp(tg[key], k));
  NUMK.forEach((key) => (E[key] += (tg[key] - E[key]) * k));
  const wet = weather === 1 ? 0.78 : weather === 2 ? 0.92 : 1;
  skyU.top.value.copy(E.top).multiplyScalar(wet);
  skyU.bot.value.copy(E.bot).multiplyScalar(wet);
  scene.fog.color.copy(E.fog);
  hemi.color.copy(E.hemi); hemi.groundColor.copy(E.ground); hemi.intensity = E.hi * wet;
  sun.color.copy(E.sun); sun.intensity = E.si * wet;
  winMat.emissiveIntensity = E.win;
  cloudMat.emissiveIntensity = 0.45 * (1 - E.stars * 0.85);
  cloudMat.color.copy(E.tint);
  lampMat.emissiveIntensity = E.lamp * 2.2;
  lamps.forEach((l) => (l.intensity = E.lamp * 10));
  starMat.opacity = E.stars * (0.75 + 0.25 * Math.sin(t * 3));
  fireMat.opacity = E.stars * 0.9;
  tinted.forEach((m) => m.color.copy(E.tint));
  sunSprite.material.opacity = E.sunA * wet;
  moonSprite.material.opacity = E.moonA;
  document.body.style.background = `#${E.fog.getHexString()}`;

  // weather
  const wtarget = weather ? 0.9 : 0;
  wxMat.opacity += (wtarget - wxMat.opacity) * k;
  if (wxPts.visible) {
    if (!weather && wxMat.opacity < 0.02) wxPts.visible = false;
    const a = wxGeo.attributes.position.array;
    const fall = weather === 2 ? 2.2 : 22;
    for (let i = 0; i < a.length; i += 3) {
      a[i + 1] -= fall * dt;
      if (weather === 2) a[i] += Math.sin(t + i) * dt * 0.6;
      if (a[i + 1] < -2) a[i + 1] = 26;
    }
    wxGeo.attributes.position.needsUpdate = true;
  }

  // world rotation
  const isBld = !!KINDS[chapter];
  if (!isBld && !reduceMotion) spin += dt * 0.07;
  const target = isBld ? -KINDS[chapter].a * D2R + (chProgress - 0.5) * 0.35 : spin;
  baseAng += wrap(target - baseAng) * (1 - Math.exp(-dt * 2.4));
  if (!dragging) {
    userAng += userVel * dt; userVel *= Math.exp(-dt * 3);
    if (isBld && t - lastDragT > 2.5) userAng += wrap(-userAng) * (1 - Math.exp(-dt * 1.5));
  }
  world.rotation.y = baseAng + userAng;
  world.position.y = Math.sin(t * 0.7) * 0.18;

  // camera
  const v = viewFor(chapter);
  const ck = 1 - Math.exp(-dt * 2.2);
  const par = V(mouse.x * 1.2, -mouse.y * 0.7, 0);
  camPos.lerp(v.pos.clone().add(par), ck);
  camLook.lerp(v.look, ck);
  camera.position.copy(camPos);
  camera.lookAt(camLook);

  // springs
  for (const o of springs) {
    const s = o.userData.sp;
    const a = -160 * s.x - 11 * s.v;
    s.v += a * dt; s.x += s.v * dt;
    if (Math.abs(s.x) < 1e-4 && Math.abs(s.v) < 1e-3) { s.x = 0; s.v = 0; }
    o.scale.set(s.base.x * (1 - s.x * 0.35), s.base.y * (1 + s.x * 0.6), s.base.z * (1 - s.x * 0.35));
    if (o.userData.shake) { o.userData.shake = Math.max(0, o.userData.shake - dt * 1.8); o.rotation.z = Math.sin(t * 40) * 0.06 * o.userData.shake; }
  }

  // characters
  for (const c of Object.values(C)) {
    let y = 0;
    if (c.hop > 0) { c.hop = Math.max(0, c.hop - dt * 2.2); y += Math.sin((1 - c.hop) * Math.PI) * 0.42; }
    if (c.walking) { y += Math.abs(Math.sin(t * 9 + c.phase)) * 0.12; c.s.material.rotation = Math.sin(t * 9 + c.phase) * 0.07; }
    else { y += Math.abs(Math.sin(t * 2 + c.phase)) * 0.05; c.s.material.rotation *= 0.9; }
    c.s.position.y = y;
  }
  // pip walks his round, or comes to the post office
  const pip = C.pip;
  if (chapter === 'post') {
    const ta = -0.19, tr = 9.35;
    const da = wrap(ta - pip.ang);
    const step = (2 + Math.abs(da) * 9) * dt / pip.rad;
    pip.walking = Math.abs(da) > 0.01 || Math.abs(pip.rad - tr) > 0.05;
    pip.ang += Math.sign(da) * Math.min(Math.abs(da), step);
    pip.rad += (tr - pip.rad) * Math.min(1, dt * 2);
  } else {
    pip.walking = true;
    pip.ang += (1.6 * dt) / pip.rad;
    pip.rad += (9.9 - pip.rad) * Math.min(1, dt * 2);
  }
  pip.g.position.set(Math.sin(pip.ang) * pip.rad, 0, Math.cos(pip.ang) * pip.rad);
  pip.g.getWorldPosition(tmpV).project(camera);
  if (pip.walking && Math.abs(tmpV.x - prevScreen.x) > 0.0004) pip.face(tmpV.x > prevScreen.x ? 1 : -1);
  prevScreen.copy(tmpV);

  // bea shuttles between the counter and the table
  const bea = C.bea;
  if (bea.wait > 0) { bea.wait -= dt; bea.walking = false; }
  else {
    bea.walking = true;
    bea.s01 += dt * 0.55 * (bea.goingOut === false ? -1 : 1);
    if (bea.goingOut === undefined) bea.goingOut = true;
    if (bea.s01 >= 1) { bea.s01 = 1; bea.goingOut = false; bea.wait = 1.4; job(bea); }
    if (bea.s01 <= 0) { bea.s01 = 0; bea.goingOut = true; bea.wait = 1.8; }
    bea.face(bea.goingOut ? 1 : -1);
  }
  bea.g.position.lerpVectors(bea.A, bea.Bp, bea.s01);

  // the café guest walks to its seat and wanders on breaks
  const gu = C.guest;
  if (gu.target) {
    const d = gu.target.clone().sub(gu.g.position);
    const L = d.length();
    gu.walking = L > 0.05;
    if (gu.walking) { gu.g.position.addScaledVector(d, Math.min(1, (1.9 * dt) / L)); if (Math.abs(d.x) > 0.02) gu.face(Math.sign(d.x)); }
  }
  updSession(dt);

  // duck paddles around the pond
  const duck = C.duck;
  duck.pondAng += dt * 0.6;
  duck.g.position.set(Math.sin(duck.pondAng) * 0.55, 0.04, Math.cos(duck.pondAng) * 0.55);
  duck.face(Math.cos(duck.pondAng + baseAng + userAng) > 0 ? 1 : -1);

  // everyone's little jobs
  const every = (key, sec, fn) => { jobT[key] = (jobT[key] ?? rand(0, sec)) - dt; if (jobT[key] <= 0) { jobT[key] = sec * rand(0.8, 1.2); fn(); } };
  every('pip', 6, () => job(pip));
  every('mo', 3.4, () => job(C.mo));
  every('jun', 2.6, () => job(C.juniper));
  every('rosie', 5, () => { hop(C.rosie); job(C.rosie); });
  every('smoke', 0.55, () => smoke(1));
  every('cups', 1.4, () => tableCups.forEach((s) => emit(T.puff, wpos(s, V(0, 1.1, 0)), { v: V(0, 0.9, 0), g: 0.2, life: 1.5, size: 0.22, spin: 0 })));
  every('cat', 1.5, () => { const cat = C.sleepyCat; if (cat.asleep) emit(T.z, wpos(cat.g, V(0.2, 0.8, 0)), { v: V(0.3, 0.8, 0), g: 0.2, life: 1.6, size: 0.24, spin: 0 }); });
  every('ripple', 0.9, () => emit(T.sparkW, wpos(duck.g, V(0, 0.1, 0)), { v: V(0, 0.2, 0), g: 0, life: 0.8, size: 0.18 }));

  // icons bob, minis float, clouds drift, flowers grow
  for (const k in B) { const ic = B[k].icon; ic.position.y = (B[k].o.glass ? 5.0 : 5.3) + Math.sin(t * 2 + B[k].a) * 0.15; }
  minis.forEach((m) => { m.position.y = m.userData.baseY + Math.sin(t * 0.8 + m.userData.ph) * 0.4; });
  clouds.forEach((c) => {
    c.userData.ang += dt * 0.012;
    c.position.set(Math.sin(c.userData.ang) * c.userData.r, c.userData.y + Math.sin(t * 0.3 + c.userData.r) * 0.3, Math.cos(c.userData.ang) * c.userData.r);
    c.rotation.y = c.userData.ang;
  });
  for (const f of flowers) if (f.userData.grow !== undefined && f.userData.grow < 1) {
    f.userData.grow = Math.min(1, f.userData.grow + dt * 2.2);
    const g = f.userData.grow;
    f.scale.setScalar(1 + Math.sin(g * Math.PI * 1.5) * (1 - g) * 0.8 - (1 - g));
  }
  updPlant(dt);

  // fireflies
  if (E.stars > 0.05) {
    const a = fireGeo.attributes.position.array;
    for (let i = 0; i < a.length; i += 3) {
      a[i] = fireBase[i] + Math.sin(t * 0.7 + i) * 0.6;
      a[i + 1] = fireBase[i + 1] + Math.sin(t * 1.3 + i * 0.5) * 0.4;
      a[i + 2] = fireBase[i + 2] + Math.cos(t * 0.6 + i) * 0.6;
    }
    fireGeo.attributes.position.needsUpdate = true;
  }

  // hover
  if (mouse.moved && !down) {
    mouse.moved = false;
    const h = mouse.sy > 0 && document.elementFromPoint(mouse.sx, mouse.sy) === canvas ? hitAt(mouse.sx, mouse.sy) : null;
    const o = h ? h.o : null;
    if (o !== hovered) {
      hovered = o;
      if (o) kick(o.userData.sp ? o : o.children.find((ch) => ch.userData.sp), 2.5);
      canvas.style.cursor = o ? 'pointer' : 'grab';
    }
  }

  updParts(dt);
  updFlyers(dt);
  updBubbles(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  updChapter();
}
addEventListener('resize', resize);

/* ---------------- go ---------------- */
(async () => {
  try {
    await loadTextures();
    buildTown();
    resize();
    applyTod();
    updChapter();
    sections.forEach((s) => s.classList.toggle('on', s.dataset.ch === chapter));
    updNext();
    [...rail.children].forEach((b, i) => b.classList.toggle('on', sections[i].dataset.ch === chapter));
    requestAnimationFrame(tick);
    setTimeout(() => { $('#loader').classList.add('done'); if (chapter === 'hero') { say(C.pip.g, 'Welcome to town!', C.pip.h + 0.6, 3.5); hop(C.pip); } }, 500);
  } catch (err) {
    console.error(err);
    $('#loader p').textContent = 'The town needs WebGL to wake up.';
  }
})();
