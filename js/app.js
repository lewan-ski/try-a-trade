import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { t as tr, loadJson } from './i18n.js';

const $ = (id) => document.getElementById(id);
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const params = new URLSearchParams(location.search);
const PICK_MODE = params.get('pick') === '1';
const GLASS = params.get('mode') !== 'solid';   // default: see-through car shell with the real drivetrain inside
const isInside = () => state.stage === 'inside' || state.stage === 'glass';
const anchorWorld = (hs, out) => {
  out.set(...hs.anchor);
  if (state.stage === 'glass' && state.groups.inside) {
    state.groups.inside.updateWorldMatrix(true, false);
    state.groups.inside.localToWorld(out);
  }
  return out;
};
const TRADES = ['ev-technician', 'cnc-operator', 'carpenter-bench'];
const TRADE_ID = TRADES.includes(params.get('trade')) ? params.get('trade') : 'ev-technician';
const PACK_URL = 'packs/' + TRADE_ID + '/pack.json';

const state = {
  pack: null,
  stage: 'exterior',
  groups: {},          // stageKey -> THREE.Group
  loading: {},         // stageKey -> Promise
  activeCard: null,
  hasWebGL: true,
  anim: null,
  parts: null,                 // partId -> { mesh, fade, target }
  glassMul: { value: 1 },      // fades the glass shell while a part is highlighted
  glassTarget: 1,
};

let renderer, scene, camera, controls, host;
const hotspotEls = new Map();
const tmp = new THREE.Vector3();
const facing = new THREE.Vector3();
const toCam = new THREE.Vector3();
const anchorV = new THREE.Vector3();

/* ---------- small helpers ---------- */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const c of [].concat(children)) {
    if (c == null) continue;
    node.append(c.nodeType ? c : document.createTextNode(c));
  }
  return node;
}

function toast(message) {
  const t = $('toast');
  t.textContent = message;
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.hidden = true; }, 2600);
}

function sourcesList(sources) {
  const ul = el('ul', { class: 'sources' });
  for (const s of sources || []) {
    ul.append(el('li', {}, el('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer', text: s.label })));
  }
  return ul;
}

/* ---------- 3D set-up ---------- */
function setupThree() {
  host = $('canvas-host');
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch (e) {
    state.hasWebGL = false;
    return false;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.setClearColor(0x000000, 0);
  host.append(renderer.domElement);

  scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  scene.add(new THREE.HemisphereLight(0xffffff, 0x9aa5b1, 1.1));
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(2, 3, 2.5);
  scene.add(key);
  renderer.toneMappingExposure = 1.05;

  camera = new THREE.PerspectiveCamera(35, 1, 0.01, 50);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.rotateSpeed = 0.7;
  controls.zoomSpeed = 0.6;
  controls.autoRotate = !reducedMotion;
  controls.autoRotateSpeed = 0.9;
  controls.minPolarAngle = 0.25;
  controls.maxPolarAngle = Math.PI * 0.53;
  controls.listenToKeyEvents(window);
  controls.addEventListener('start', () => { controls.autoRotate = false; });
  // A short tap on the model selects the part under the finger; a tap on empty space clears the selection.
  let down = null;
  renderer.domElement.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    const quick = performance.now() - down.t < 500;
    down = null;
    if (moved < 6 && quick) pickPart(e);
  });

  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();
  return true;
}

function resize() {
  if (!renderer) return;
  const w = Math.max(host.clientWidth, 1);
  const h = Math.max(host.clientHeight, 1);
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

function makeShadow(size) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(20,28,38,0.45)');
  grad.addColorStop(1, 'rgba(20,28,38,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(size.x * 1.5, size.z * 1.25),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = -1;
  return mesh;
}

function loadStage(key) {
  if (state.loading[key]) return state.loading[key];
  const cfg = state.pack.models[key];
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  state.loading[key] = new Promise((resolve, reject) => {
    $('loading-text').textContent = cfg.loadText || tr(key === 'exterior' ? 'Loading the car' : 'Loading the EV layout');
    $('loading-bar').style.width = '4%';
    $('loading').hidden = false;
    loader.load(
      cfg.file,
      (gltf) => {
        const group = new THREE.Group();
        group.add(gltf.scene);
        const box = new THREE.Box3().setFromObject(gltf.scene);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        if (!cfg.noCenter) gltf.scene.position.sub(center);   // a model whose parts are positioned relative to another keeps its own origin
        gltf.scene.traverse((o) => {
          if (o.isMesh) {
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            mats.forEach((m) => {
              m.envMap = scene.environment;
              m.envMapIntensity = cfg.envIntensity || 1;
              if (typeof cfg.metalness === 'number' && 'metalness' in m) m.metalness = cfg.metalness;
              m.needsUpdate = true;
            });
          }
        });
        const shadow = makeShadow(size);
        shadow.position.y = -size.y / 2 + 0.002;
        group.add(shadow);
        group.visible = false;
        scene.add(group);
        state.groups[key] = group;
        $('loading-bar').style.width = '100%';
        setTimeout(() => { $('loading').hidden = true; }, 150);
        resolve(group);
      },
      (xhr) => {
        const total = xhr.total || 10.5e6;
        $('loading-bar').style.width = Math.min(96, Math.max(4, (xhr.loaded / total) * 100)) + '%';
      },
      (err) => {
        $('loading').hidden = true;
        state.loading[key] = null;
        reject(err);
      }
    );
  });
  return state.loading[key];
}

/* ---------- camera moves ---------- */
function startPose(key) {
  const cfg = state.pack.models[key === 'glass' ? 'exterior' : key];
  const aspect = camera.aspect || 1.5;
  const fit = aspect < 1.5 ? 1.5 / aspect : 1;
  const base = cfg.minDist + (cfg.maxDist - cfg.minDist) * 0.45;
  const dist = clamp(base * fit, cfg.minDist, cfg.maxDist * fit);
  const az = (cfg.startAz * Math.PI) / 180;
  const el_ = (cfg.startEl * Math.PI) / 180;
  const pos = new THREE.Vector3(
    dist * Math.cos(el_) * Math.sin(az),
    dist * Math.sin(el_),
    dist * Math.cos(el_) * Math.cos(az)
  );
  return { pos, target: new THREE.Vector3(0, 0, 0), fit };
}

function applyLimits(key, fit = 1) {
  const cfg = state.pack.models[key === 'glass' ? 'exterior' : key];
  controls.minDistance = key === 'glass' ? (state.pack.glass.minDist || cfg.minDist) : cfg.minDist;
  controls.maxDistance = cfg.maxDist * fit;
}

function setPoseInstant(key) {
  const p = startPose(key);
  applyLimits(key, p.fit);
  camera.position.copy(p.pos);
  controls.target.copy(p.target);
  controls.update();
}

function flyTo(pos, target, ms = 700) {
  if (!renderer) return;
  if (reducedMotion) { camera.position.copy(pos); controls.target.copy(target); controls.update(); return; }
  const from = { pos: camera.position.clone(), target: controls.target.clone() };
  const t0 = performance.now();
  const id = Symbol('anim');
  state.anim = id;
  controls.autoRotate = false;
  const step = (now) => {
    if (state.anim !== id) return;
    const t = clamp((now - t0) / ms, 0, 1);
    const k = easeInOut(t);
    camera.position.lerpVectors(from.pos, pos, k);
    controls.target.lerpVectors(from.target, target, k);
    if (t < 1) requestAnimationFrame(step); else state.anim = null;
  };
  requestAnimationFrame(step);
}

function resetView() {
  if (!renderer) return;
  const p = startPose(state.stage);
  applyLimits(state.stage, p.fit);
  flyTo(p.pos, p.target);
}

function focusHotspot(h) {
  if (!renderer || !isInside()) return;
  const cfg = state.pack.models[state.stage === 'glass' ? 'exterior' : 'inside'];
  let target = anchorWorld(h, new THREE.Vector3()).multiplyScalar(0.6);
  let dist = clamp(state.stage === 'glass' ? 0.85 : 0.95, cfg.minDist, cfg.maxDist);
  const part = state.stage === 'glass' && state.parts && state.parts[h.id];
  if (part && part.box) {
    // Frame the whole part: centre the camera on it and back off just far enough to fit it.
    const sk = state.groups.inside;
    sk.updateWorldMatrix(true, false);
    target = part.box.getCenter(new THREE.Vector3());
    const radius = part.box.getSize(new THREE.Vector3()).length() * 0.5 * sk.scale.y;
    sk.localToWorld(target);
    dist = clamp((radius / Math.sin((camera.fov * Math.PI) / 360)) * 1.15, state.pack.glass.minDist || 0.55, cfg.maxDist);
  }
  const dir = camera.position.clone().sub(controls.target).normalize();
  flyTo(target.clone().add(dir.multiplyScalar(dist)), target);
}

/* ---------- stages ---------- */
async function showStage(key) {
  if (!state.hasWebGL) { state.stage = key; renderPanel(); return; }
  try {
    if (!state.groups[key]) await loadStage(key);
  } catch (err) {
    console.error(err);
    showError(tr('The 3D model file could not be loaded. Check your connection and reload the page.'));
    return;
  }
  host.classList.add('fading');
  await sleep(reducedMotion ? 0 : 240);
  for (const [k, g] of Object.entries(state.groups)) g.visible = k === key;
  state.stage = key;
  state.activeCard = null;
  setPoseInstant(key);
  buildStageUI();
  renderPanel();
  host.classList.remove('fading');
}

function buildStageUI() {
  const inside = isInside();
  if (state.stage === 'glass') {
    $('btn-underneath').hidden = true;
    $('btn-back').hidden = true;
    $('caption').textContent = state.pack.glass.caption;
  } else {
    $('btn-underneath').hidden = inside;
    $('btn-back').hidden = !inside;
    $('caption').textContent = state.pack.models[state.stage].caption;
  }
  for (const [id, node] of hotspotEls) {
    node.hidden = !inside;
    node.classList.toggle('active', false);
  }
}

function showError(message) {
  $('error-text').textContent = message;
  $('error').hidden = false;
  state.hasWebGL = false;
  state.stage = 'inside';
  buildStageUI();
  renderPanel();
}

/* ---------- option B: see-through car shell with the real skeleton inside ---------- */
function makeGlass(car, cfg) {
  car.traverse((o) => {
    if (!o.isMesh) return;
    if (o.material.isMeshBasicMaterial) return;   // keep the soft ground shadow as it is
    o.geometry.computeVertexNormals();
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach((m) => {
      m.flatShading = false;
      m.transparent = true;
      m.depthWrite = false;
      m.side = THREE.DoubleSide;
      m.onBeforeCompile = (shader) => {
        shader.uniforms.uGlassMul = state.glassMul;
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform float uGlassMul;')
          .replace(
            '#include <opaque_fragment>',
            `
          vec3 vDir = normalize( vViewPosition );
          float fres = pow( 1.0 - abs( dot( normalize( normal ), vDir ) ), ${cfg.rimPower.toFixed(2)} );
          vec3 tint = vec3( ${cfg.tint.map((v) => v.toFixed(3)).join(', ')} );
          vec3 glassCol = mix( tint, outgoingLight * 1.1, 0.15 + 0.35 * fres );
          float glassA = ( ${cfg.base.toFixed(3)} + ${cfg.rim.toFixed(3)} * fres ) * uGlassMul;
          gl_FragColor = vec4( glassCol, clamp( glassA, 0.0, 0.95 ) );
          `
          );
      };
      m.needsUpdate = true;
    });
  });
}

async function showGlass() {
  const cfg = state.pack.glass;
  try {
    await loadStage('exterior');
    await loadStage('inside');
  } catch (err) {
    console.error(err);
    showError(tr('The 3D model files could not be loaded. Check your connection and reload the page.'));
    return;
  }
  const car = state.groups.exterior;
  const sk = state.groups.inside;
  car.visible = true;
  sk.visible = true;
  if (cfg.nodeParts) {
    // Parts already come as separate, placed meshes (one per hotspot).
    try { setupNodeParts(sk); } catch (err) { console.error('parts setup failed', err); }
  } else {
    // Split the drivetrain into separate parts (battery, motor, ...) so one can be highlighted.
    try {
      splitSkeleton(sk, cfg);
    } catch (err) {
      console.error('split failed', err);
    }
    // Align the skeleton inside the car: uniform scale (no distortion) so the wheelbase matches the car.
    sk.scale.set(cfg.scale * (cfg.widthScale || 1), cfg.scale, cfg.scale);   // slightly narrower so the battery sits inside the car body
    sk.position.set(...cfg.offset);
  }
  makeGlass(car, cfg);
  car.traverse((o) => { if (o.isMesh) o.renderOrder = o.material.isMeshBasicMaterial ? 0 : 5; });
  state.stage = 'glass';
  state.activeCard = null;
  setPoseInstant('exterior');
  buildStageUI();
  renderPanel();
}

// Parts that arrive as separate meshes named after their hotspot (CNC machine): give each its own fade so one can be highlighted.
function setupNodeParts(group) {
  const ids = new Set(state.pack.hotspots.map((h) => h.id));
  state.parts = {};
  group.updateWorldMatrix(true, true);
  group.traverse((o) => {
    if (!o.isMesh) return;
    if (o.material.isMeshBasicMaterial) { o.visible = false; return; }   // the model's own ground shadow
    const pid = ids.has(o.name) ? o.name : ids.has(o.parent && o.parent.name) ? o.parent.name : null;
    if (!pid) return;
    const m = o.material.clone();
    const fade = { value: 0 };
    m.transparent = true;
    m.customProgramCacheKey = () => 'node-part-' + pid;
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uFade = fade;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uFade;')
        .replace('#include <color_fragment>', `#include <color_fragment>
  float lumF = dot( diffuseColor.rgb, vec3( 0.299, 0.587, 0.114 ) );
  vec3 paleF = mix( vec3( lumF ), vec3( 0.90, 0.94, 0.98 ), 0.65 );
  diffuseColor.rgb = mix( diffuseColor.rgb, paleF, uFade );
  diffuseColor.a *= ( 1.0 - 0.86 * uFade );`);
    };
    m.needsUpdate = true;
    o.material = m;
    o.userData.partId = pid;
    o.frustumCulled = false;
    o.renderOrder = 1;
    const box = new THREE.Box3().setFromObject(o);
    state.parts[pid] = { mesh: o, fade, target: 0, box };
  });
  // markers sit at the middle of each part
  for (const h of state.pack.hotspots) {
    const p = state.parts[h.id];
    if (p) h.anchor = p.box.getCenter(new THREE.Vector3()).toArray();
  }
}

/* ---------- splitting the drivetrain into highlightable parts ---------- */
const PART_IDS = ['battery', 'motor', 'power-electronics', 'charging-port', 'hv-cables', 'battery-electronics', 'rest', 'rear-axle', 'front-hub'];
const PART_DEBUG = {
  battery: [0.2, 0.5, 1.0], motor: [1.0, 0.2, 0.2], 'power-electronics': [0.2, 0.9, 0.3],
  'charging-port': [1.0, 0.9, 0.1], 'hv-cables': [1.0, 0.5, 0.1], 'battery-electronics': [0.8, 0.2, 0.9], rest: [0.6, 0.6, 0.6], 'rear-axle': [0.3, 0.8, 0.8], 'front-hub': [0.9, 0.9, 0.2],
};

// Which part does a triangle belong to? Uses its position (in the skeleton model's own units) and whether its texture colour is orange.
function classifyTri(x, y, z, orange, R) {
  if (orange) return 4;                                                               // hv-cables
  if (z > R.portZ && y > R.portY && Math.abs(x) < R.portX) return 3;                  // charging-port
  if (z > R.frontZ) {
    if (y > R.peY && Math.abs(x - (R.neckCx || 0)) < (R.neckX || 0)) return 3;                         // the cone-shaped neck of the charging port, between the two boxes
    if (y > R.peY && Math.abs(x) < R.frontX) return 2;                               // power-electronics
    if (y > R.motorYmin && Math.abs(x) < R.motorX && z < R.motorZmax) return 1;       // motor and gearbox
    if (Math.abs(x) > (R.hubX || 99)) return 8;                                       // front hubs and shafts, outboard of the motor
    return 6;
  }
  if (y > R.topY && Math.abs(z) < R.midZ && Math.abs(x) < R.slabX) return 5;          // battery-electronics (boxes on top)
  if (Math.abs(z) < R.slabZ && Math.abs(x) < R.slabX && y <= R.topY) return 0;        // battery slab
  if (z < -(R.rearZ || 99)) return 7;                                                 // rear axle and rear hubs (moved separately to line up with the wheels)
  return 6;                                                                           // rest (frame, axles, suspension)
}

function splitSkeleton(group, cfg) {
  group.updateMatrixWorld(true);
  let src = null;
  group.traverse((o) => { if (o.isMesh && !o.material.isMeshBasicMaterial) src = o; });
  group.traverse((o) => { if (o.isMesh && o.material.isMeshBasicMaterial) o.visible = false; });   // the skeleton's own ground shadow
  const g = src.geometry;
  const baseMat = src.material;
  const posA = g.attributes.position;
  const uvA = g.attributes.uv;
  const idx = g.index.array;
  const n = posA.count;
  const e = src.matrixWorld.elements;
  const P = new Float32Array(n * 3);
  const U = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const x = posA.getX(i), y = posA.getY(i), z = posA.getZ(i);
    P[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
    P[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
    P[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    U[i * 2] = uvA.getX(i);
    U[i * 2 + 1] = uvA.getY(i);
  }
  // Sample the colour texture (downscaled) to find the orange cables.
  const S = 1024;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  cx.drawImage(baseMat.map.image, 0, 0, S, S);
  const px = cx.getImageData(0, 0, S, S).data;
  const T = idx.length / 3;
  const labels = new Uint8Array(T);
  const counts = new Uint32Array(PART_IDS.length);
  const R = cfg.regions;
  const bmin = PART_IDS.map(() => [Infinity, Infinity, Infinity]);
  const bmax = PART_IDS.map(() => [-Infinity, -Infinity, -Infinity]);
  for (let t = 0; t < T; t++) {
    const a = idx[3 * t], b = idx[3 * t + 1], c = idx[3 * t + 2];
    const x = (P[3 * a] + P[3 * b] + P[3 * c]) / 3;
    const y = (P[3 * a + 1] + P[3 * b + 1] + P[3 * c + 1]) / 3;
    const z = (P[3 * a + 2] + P[3 * b + 2] + P[3 * c + 2]) / 3;
    const u = (U[2 * a] + U[2 * b] + U[2 * c]) / 3;
    const v = (U[2 * a + 1] + U[2 * b + 1] + U[2 * c + 1]) / 3;
    const o = 4 * (Math.min(S - 1, Math.max(0, (v * S) | 0)) * S + Math.min(S - 1, Math.max(0, (u * S) | 0)));
    const orange = px[o] > 130 && px[o] - px[o + 2] > 80 && px[o] - px[o + 1] > 35;
    const id = classifyTri(x, y, z, orange, R);
    labels[t] = id;
    counts[id]++;
    const lo = bmin[id], hi = bmax[id];
    if (x < lo[0]) lo[0] = x; if (y < lo[1]) lo[1] = y; if (z < lo[2]) lo[2] = z;
    if (x > hi[0]) hi[0] = x; if (y > hi[1]) hi[1] = y; if (z > hi[2]) hi[2] = z;
  }
  const fills = PART_IDS.map((_, i) => new Uint32Array(counts[i] * 3));
  const cursor = new Uint32Array(PART_IDS.length);
  for (let t = 0; t < T; t++) {
    const id = labels[t];
    let k = cursor[id];
    const arr = fills[id];
    arr[k++] = idx[3 * t]; arr[k++] = idx[3 * t + 1]; arr[k++] = idx[3 * t + 2];
    cursor[id] = k;
  }
  const sharedPos = new THREE.BufferAttribute(P, 3);
  const sharedUV = new THREE.BufferAttribute(U, 2);
  const debug = params.get('debug') === 'parts';
  state.parts = {};
  PART_IDS.forEach((pid, i) => {
    if (!counts[i]) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', sharedPos);
    geo.setAttribute('uv', sharedUV);
    geo.setIndex(new THREE.BufferAttribute(fills[i], 1));
    const m = baseMat.clone();
    const fade = { value: 0 };
    m.transparent = true;
    m.customProgramCacheKey = () => 'drivetrain-part-' + pid + (debug ? '-debug' : '');   // each part needs its own shader and its own fade value
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uFade = fade;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
${pid === 'front-hub' ? `transformed.y -= ${(cfg.frontHubDrop || 0).toFixed(4)} * smoothstep( ${(cfg.regions.hubX || 0.22).toFixed(4)}, ${((cfg.regions.hubX || 0.22) + 0.08).toFixed(4)}, abs( position.x ) );   // tilt the front shafts down so the hubs line up with the wheels` : ''}
vWPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nuniform float uFade;')
        .replace('void main() {', `void main() {
  float rF = length( vec2( vWPos.y - ${cfg.hubY.toFixed(4)}, vWPos.z - ${cfg.hubZFront.toFixed(4)} ) );
  float rR = length( vec2( vWPos.y - ${cfg.hubY.toFixed(4)}, vWPos.z - ${cfg.hubZRear.toFixed(4)} ) );
  bool outboard = abs( vWPos.x ) > ${cfg.wheelCutX.toFixed(4)} && ( vWPos.z > ${cfg.wheelCutZFront.toFixed(4)} || vWPos.z < ${cfg.wheelCutZRear.toFixed(4)} );
  bool inTyre = ( abs( vWPos.x ) > ${cfg.tyreInnerX.toFixed(4)} && rF > ${cfg.axleR.toFixed(4)} && rF < ${(cfg.wheelR + (cfg.frontWheelExtra || 0)).toFixed(4)} )
             || ( vWPos.z < ${(cfg.hubZRear + (cfg.rearZReach || 0.5)).toFixed(4)} && abs( vWPos.x ) > ${(cfg.rearInnerX || cfg.tyreInnerX).toFixed(4)} && rR > ${(cfg.rearAxleR || cfg.axleR).toFixed(4)} && rR < ${(cfg.wheelR + (cfg.rearWheelExtra || 0)).toFixed(4)} );
  if ( ${['rest', 'rear-axle', 'front-hub'].includes(pid) ? 'outboard || inTyre' : 'outboard'} ) discard;   // only the model's own wheels are trimmed; the battery, motor and boxes are never cut`)
        .replace('#include <color_fragment>', `#include <color_fragment>
  ${debug ? `diffuseColor.rgb = vec3( ${PART_DEBUG[pid].map((v) => v.toFixed(3)).join(', ')} );` : ''}
  float lumF = dot( diffuseColor.rgb, vec3( 0.299, 0.587, 0.114 ) );
  vec3 paleF = mix( vec3( lumF ), vec3( 0.90, 0.94, 0.98 ), 0.65 );
  diffuseColor.rgb = mix( diffuseColor.rgb, paleF, uFade );
  diffuseColor.a *= ( 1.0 - 0.86 * uFade );`);
    };
    m.needsUpdate = true;
    const mesh = new THREE.Mesh(geo, m);
    mesh.userData.partId = pid;
    const dy = (cfg.partDrop && cfg.partDrop[pid]) || 0;   // lower a part so it sits inside the car outline
    const sh = (cfg.partShift && cfg.partShift[pid]) || [0, 0, 0];   // move a part [x, y, z] in skeleton units
    mesh.position.set(sh[0], dy + sh[1], sh[2]);
    for (let a = 0; a < 3; a++) { bmin[i][a] += mesh.position.getComponent(a); bmax[i][a] += mesh.position.getComponent(a); }
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    group.add(mesh);
    state.parts[pid] = { mesh, fade, target: 0, box: new THREE.Box3(new THREE.Vector3(...bmin[i]), new THREE.Vector3(...bmax[i])) };
  });
  src.visible = false;
  group.remove(src);
  g.dispose();
  console.log('parts', Object.fromEntries(PART_IDS.map((p, i) => [p, counts[i]])));
}

// Highlight one part: it keeps its colour and sits on top; everything else turns pale and translucent.
function selectPart(id) {
  if (!state.parts) return;
  for (const [pid, p] of Object.entries(state.parts)) {
    const dim = !!id && pid !== id;
    p.target = dim ? 1 : 0;
    p.mesh.renderOrder = !!id && pid === id ? 3 : 1;
  }
  state.glassTarget = id ? 0.3 : 1;
}

function updateParts(dt) {
  const k = 1 - Math.exp(-dt * 8);
  if (state.parts) {
    for (const p of Object.values(state.parts)) {
      p.fade.value += (p.target - p.fade.value) * k;
      p.mesh.material.depthWrite = p.fade.value < 0.3;
    }
  }
  state.glassMul.value += (state.glassTarget - state.glassMul.value) * k;
}

function clearSelection(resetCamera) {
  state.activeCard = null;
  setActiveHotspot(null);
  selectPart(null);
  renderPanel();
  if (resetCamera) resetView();
}

function pickPart(ev) {
  if (!state.parts || !renderer) return;
  const r = renderer.domElement.getBoundingClientRect();
  const ndc = new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  const ray = new THREE.Raycaster();
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObjects(Object.values(state.parts).map((p) => p.mesh), false)[0];
  const pid = hit && hit.object.userData.partId;
  if (pid && pid !== 'rest' && pid !== 'rear-axle' && pid !== 'front-hub') openCard(pid);
  else if (state.activeCard) clearSelection(false);
}

/* ---------- hotspots ---------- */
function buildHotspots() {
  const layer = $('hotspots');
  state.pack.hotspots.forEach((h, i) => {
    const b = el('button', { class: 'hotspot', type: 'button', 'aria-label': h.title + ': ' + h.short, hidden: '' }, [
      String(i + 1),
      el('span', { class: 'tip', text: h.title }),
    ]);
    b.addEventListener('click', () => openCard(h.id));
    layer.append(b);
    hotspotEls.set(h.id, b);
  });
}

function updateHotspots() {
  if (!isInside() || !renderer) return;
  const w = host.clientWidth;
  const h = host.clientHeight;
  for (const hs of state.pack.hotspots) {
    const node = hotspotEls.get(hs.id);
    anchorWorld(hs, anchorV);
    // Hide a marker when the camera is on the far side of the part (cheap stand-in for a hidden-surface test).
    let facingOk = true;
    if (hs.facing) {
      facing.set(...hs.facing).normalize();
      toCam.copy(camera.position).sub(anchorV).normalize();
      facingOk = facing.dot(toCam) > 0.12;
    }
    tmp.copy(anchorV).project(camera);
    const visible = facingOk && tmp.z < 1 && tmp.z > -1;
    node.style.visibility = visible ? 'visible' : 'hidden';
    node.style.transform = `translate3d(${(tmp.x * 0.5 + 0.5) * w}px, ${(-tmp.y * 0.5 + 0.5) * h}px, 0)`;
  }
}

/* ---------- panel ---------- */
function renderPanel() {
  const body = $('panel-body');
  body.replaceChildren();
  const pack = state.pack;
  if (state.stage === 'exterior') {
    body.append(
      el('h2', { text: pack.title }),
      el('p', { class: 'lead', text: pack.intro }),
      el('h3', { text: tr('How it works') }),
      el('p', { text: tr('Drag to turn the car. Then press "Look underneath" to see how an electric car is built and meet the parts an EV technician works on.') }),
      el('p', { class: 'note', text: tr('Use the buttons at the top for the career path and for parents.') })
    );
    return;
  }
  if (state.activeCard) { renderCard(state.activeCard); return; }
  body.append(
    el('h2', { text: tr('Meet the parts') }),
    el('p', { class: 'lead', text: tr('Tap a number on the model or pick a part below.') })
  );
  const ul = el('ul', { class: 'parts' });
  pack.hotspots.forEach((h, i) => {
    const btn = el('button', { class: 'part-btn', type: 'button', 'aria-pressed': 'false' }, [
      el('span', { class: 'part-num', text: String(i + 1) }),
      el('span', {}, [el('strong', { text: h.title }), el('span', { class: 'sub', text: h.short })]),
    ]);
    btn.addEventListener('click', () => openCard(h.id));
    ul.append(el('li', {}, btn));
  });
  body.append(ul);
}

function renderCard(h) {
  const body = $('panel-body');
  body.replaceChildren();
  const back = el('button', { class: 'back-link', type: 'button', text: tr('\u2190 All parts') });
  back.addEventListener('click', () => clearSelection(true));
  body.append(
    back,
    el('h2', { text: h.title }),
    el('p', { class: 'lead', text: h.short }),
    el('h3', { text: tr('What it does') }),
    el('p', { text: h.what }),
    el('h3', { text: tr('What a technician does') }),
    el('p', { text: h.technician })
  );
  if (h.safety) body.append(el('h3', { text: tr('Safety') }), el('p', { class: 'safety', text: h.safety }));
  body.append(el('h3', { text: tr('Where to learn') }), el('p', { text: h.learn }));
  if (h.note) body.append(el('p', { class: 'note', text: h.note }));
  body.append(el('h3', { text: tr('Sources') }), sourcesList(h.sources));
  $('panel').scrollTop = 0;
}

function setActiveHotspot(id) {
  for (const [hid, node] of hotspotEls) node.classList.toggle('active', hid === id);
}

function openCard(id) {
  const h = state.pack.hotspots.find((x) => x.id === id);
  if (!h) return;
  state.activeCard = h;
  setActiveHotspot(id);
  selectPart(id);
  renderCard(h);
  focusHotspot(h);
  if (window.matchMedia('(max-width: 860px)').matches) $('panel').scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
}

/* ---------- dialogs ---------- */
function openDialog(title, build) {
  const dlg = $('dlg');
  $('dlg-title').textContent = title;
  const body = $('dlg-body');
  body.replaceChildren();
  build(body);
  if (!dlg.open) dlg.showModal();
}

function openCareer() {
  const c = state.pack.career;
  openDialog(c.title, (b) => {
    b.append(el('p', { class: 'lead', text: c.lead }), el('ul', {}, c.bullets.map((t) => el('li', { text: t }))),
      el('p', { class: 'note', text: c.note }), el('h3', { text: tr('Sources') }), sourcesList(c.sources));
    addOutlook(b);
  });
}

// "Pay and prospects": facts from chat/outlook.json (built from tools/outlook.json), each with the sources it came from
async function addOutlook(b) {
  const trade = state.pack.id || TRADE_ID;
  try {
    const all = await loadJson('chat/outlook.json', { cache: 'no-cache' });
    const items = all[trade] || [];
    if (!items.length || !$('dlg').open) return;
    const box = el('section', { class: 'outlook' }, [
      el('h2', { text: tr('Pay and prospects') }),
      el('p', { class: 'note', text: tr('Official figures are marked. Job-ad and job-portal figures are small samples and are only examples.') }),
    ]);
    for (const f of items) box.append(el('h3', { text: f.heading }), el('p', { text: f.text }), sourcesList(f.sources));
    b.append(box);
  } catch (e) { /* the Career panel still works without this section */ }
}

function openParents() {
  const p = state.pack.parents;
  openDialog(p.title, (b) => {
    b.append(el('p', { class: 'lead', text: p.lead }));
    for (const f of p.facts) {
      b.append(el('div', { class: 'fact' }, [el('p', { text: f.text }), sourcesList([f.source])]));
    }
    b.append(el('p', { class: 'note', text: tr('Figures are as reported by the sources above. Check the original source for the latest numbers.') }));
  });
}

function openAbout() {
  const a = state.pack.about;
  openDialog(a.title, (b) => {
    a.paragraphs.forEach((t) => b.append(el('p', { text: t })));
    b.append(el('p', { class: 'note', text: a.team }));
  });
}

/* ---------- boot ---------- */
async function copyLink() {
  const url = location.href.split('?')[0].split('#')[0];
  try {
    await navigator.clipboard.writeText(url);
    toast(tr('Link copied'));
  } catch (e) {
    toast(tr('Copy the link from the address bar'));
  }
}

function wireUI() {
  $('btn-start').addEventListener('click', () => {
    const l = $('landing');
    l.classList.add('leaving');
    setTimeout(() => { l.hidden = true; }, 320);
    $('panel').focus({ preventScroll: true });
  });
  $('btn-underneath').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    await showStage('inside');
    b.disabled = false;
  });
  $('btn-back').addEventListener('click', () => showStage('exterior'));
  $('btn-reset').addEventListener('click', resetView);
  $('btn-career').addEventListener('click', openCareer);
  $('dlg-close').addEventListener('click', () => $('dlg').close());
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('dlg').open && state.activeCard) clearSelection(false);
  });
  $('dlg').addEventListener('click', (e) => { if (e.target === $('dlg')) $('dlg').close(); });
}

function wireTrades() {
  // custom dropdown (the browser's own list cannot be styled); the hidden select is kept only as the source of the options
  const sel = $('trade-select');
  const trades = state.pack.trades;
  const go = (id) => { const u = new URL(location.href); u.searchParams.set('trade', id); location.href = u.toString(); };
  const current = trades.find((t) => t.id === state.pack.id) || trades[0];
  const btn = el('button', { class: 'dd-btn', type: 'button', 'aria-haspopup': 'listbox', 'aria-expanded': 'false', 'aria-label': tr('Choose a trade, now ') + current.label }, [
    el('span', { class: 'dd-label', text: current.label }), el('span', { class: 'dd-caret', 'aria-hidden': 'true' }),
  ]);
  const list = el('ul', { class: 'dd-list', role: 'listbox', tabindex: '-1', 'aria-label': tr('Trades') });
  const items = trades.map((t) => {
    const li = el('li', { class: 'dd-item', role: 'option', id: 'dd-' + t.id, 'aria-selected': String(t.id === current.id), 'data-id': t.id }, [el('span', { text: t.label })]);
    if (!t.enabled) { li.setAttribute('aria-disabled', 'true'); li.classList.add('is-off'); }
    li.addEventListener('click', () => { if (!t.enabled) return; if (t.id === current.id) close(true); else go(t.id); });
    list.append(li);
    return li;
  });
  const dd = el('div', { class: 'dd' }, [btn, list]);
  sel.hidden = true; sel.after(dd);
  let idx = Math.max(0, trades.findIndex((t) => t.id === current.id));
  const mark = (i) => { idx = i; items.forEach((li, k) => li.classList.toggle('is-active', k === i)); list.setAttribute('aria-activedescendant', items[i].id); };
  const isOpen = () => dd.classList.contains('open');
  const open = () => { dd.classList.add('open'); btn.setAttribute('aria-expanded', 'true'); mark(idx); list.focus({ preventScroll: true }); };
  function close(refocus) { dd.classList.remove('open'); btn.setAttribute('aria-expanded', 'false'); if (refocus) btn.focus(); }
  btn.addEventListener('click', () => (isOpen() ? close(true) : open()));
  btn.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); open(); } });
  list.addEventListener('keydown', (e) => {
    const step = (d) => { let i = idx; do { i = (i + d + items.length) % items.length; } while (items[i].classList.contains('is-off') && i !== idx); mark(i); };
    if (e.key === 'ArrowDown') { e.preventDefault(); step(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); step(-1); }
    else if (e.key === 'Home') { e.preventDefault(); mark(0); }
    else if (e.key === 'End') { e.preventDefault(); mark(items.length - 1); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); items[idx].click(); }
    else if (e.key === 'Escape' || e.key === 'Tab') { close(e.key === 'Escape'); }
  });
  document.addEventListener('pointerdown', (e) => { if (isOpen() && !dd.contains(e.target)) close(false); });
}

function wirePick() {
  if (!PICK_MODE || !renderer) return;
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  renderer.domElement.addEventListener('dblclick', (e) => {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const g = state.stage === 'glass' ? state.groups.inside : state.groups[state.stage];
    const hit = g && ray.intersectObject(g, true)[0];
    if (hit) {
      const local = state.stage === 'glass' ? g.worldToLocal(hit.point.clone()) : hit.point;
      const p = local.toArray().map((v) => +v.toFixed(3));
      window.lastPick = p;
      console.log('PICK', JSON.stringify(p));
      toast('pick ' + JSON.stringify(p));
    }
  });
}

const clock = new THREE.Clock();
function loop() {
  requestAnimationFrame(loop);
  if (!renderer) return;
  updateParts(Math.min(clock.getDelta(), 0.1));
  controls.update();
  renderer.render(scene, camera);
  updateHotspots();
}

// A trade whose 3D models are not ready yet: the page, cards and sources all work; the stage shows a placeholder.
function showPending() {
  $('loading').hidden = true;
  $('pending').hidden = false;
  $('caption').hidden = true;
  document.querySelector('.stage-controls').hidden = true;
  state.stage = 'glass';
  renderPanel();
}

async function init() {
  wireUI();
  try {
    state.pack = await loadJson(PACK_URL);
  } catch (e) {
    console.error(e);
    $('loading').hidden = true;
    showError(tr('The content file could not be loaded. Reload the page.'));
    return;
  }
  $('landing-intro').textContent = state.pack.intro;
  $('trade-title').textContent = state.pack.title;
  document.title = 'Try-a-Trade: ' + state.pack.title;
  wireTrades();
  if (state.pack.steps) document.querySelector('.steps').replaceChildren(...state.pack.steps.map((t) => el('li', { text: t })));
  if (state.pack.modelsReady === false && params.get('preview') !== '1') { showPending(); return; }   // ?preview=1 shows models that are not approved yet
  buildHotspots();
  const ok = setupThree();
  if (!ok) { showError(tr('Your browser could not start 3D graphics.')); return; }
  wirePick();
  if (GLASS) await showGlass(); else await showStage('exterior');
  loop();
  window.__demo = { state, showStage, openCard, resetView, camera, controls, scene, renderer, THREE };
}

init();
