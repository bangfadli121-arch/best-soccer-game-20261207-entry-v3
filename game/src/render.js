// render.js — Three.js: baca state sim tiap frame, tidak pernah memutuskan apa pun.
import * as THREE from 'three';
import {
  makeGrassTexture, makeLinesTexture, makeBallTexture, makeNetTexture,
  makeGlowTexture, makeBlobTexture, makeAdTexture, makeNumberTexture,
  makeConcreteTexture,
} from './textures.js';

const TEAM = [
  { name: 'RIMBA FC', jersey: 0xd7263d, shorts: 0xf5f2ea, socks: 0xd7263d, ring: 0xff5a5a },
  { name: 'GARUDA FC', jersey: 0x2563d8, shorts: 0x1d4fa0, socks: 0x2563d8, ring: 0x5aa2ff },
];
const GK_KIT = { jersey: 0xf2c200, shorts: 0x1a1a1a, socks: 0x1a1a1a };
const SKINS = [0xc68e5e, 0x8d5524, 0xe8b98a];

function paint(geom, color) {
  const g = geom.index ? geom.toNonIndexed() : geom;
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  const c = new THREE.Color(color);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

// Gabung beberapa part (geometri + warna + transform) jadi satu BufferGeometry ber-vertex-color.
function mergeParts(parts) {
  const pos = [], nor = [], uv = [], col = [];
  for (const p of parts) {
    const g = paint(p.geom.clone(), p.color);
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(p.rx || 0, p.ry || 0, p.rz || 0));
    m.setPosition(p.x || 0, p.y || 0, p.z || 0);
    g.applyMatrix4(m);
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    uv.push(...g.attributes.uv.array);
    col.push(...g.attributes.color.array);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}

const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.02 });
const limbMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.0 });

// Balok bertepi membulat (ExtrudeGeometry + bevel): pengganti BoxGeometry di
// mana pun bentuk kotak mendominasi frame. Hasil terpusat di origin.
function roundedBoxGeometry(w, h, d, r) {
  const rr = Math.max(0.02, Math.min(r, h / 2 - 0.02, d / 2 - 0.02, w / 2 - 0.02));
  const hw = (w - 2 * rr) / 2, hh = (h - 2 * rr) / 2;
  const s = new THREE.Shape();
  s.moveTo(-hw, -hh - rr);
  s.lineTo(-hw, hh - rr); s.absarc(-hw, hh - rr, rr, Math.PI, Math.PI / 2, true);
  s.lineTo(hw - rr, hh); s.absarc(hw - rr, hh - rr, rr, Math.PI / 2, 0, true);
  s.lineTo(hw, -hh + rr); s.absarc(hw - rr, -hh + rr, rr, 0, -Math.PI / 2, true);
  s.lineTo(-hw + rr, -hh); s.absarc(-hw + rr, -hh + rr, rr, -Math.PI / 2, Math.PI, true);
  const g = new THREE.ExtrudeGeometry(s, {
    depth: d - 2 * rr, bevelEnabled: true, bevelThickness: rr, bevelSize: rr,
    bevelSegments: 3, curveSegments: 10,
  });
  g.translate(0, 0, -(d - 2 * rr) / 2);
  return g;
}

// Panel datar sudut membulat dengan UV 0..1 (pengganti PlaneGeometry papan iklan).
function roundedRectPlane(w, h, r) {
  const rr = Math.max(0.02, Math.min(r, w / 2 - 0.02, h / 2 - 0.02));
  const hw = w / 2 - rr, hh = h / 2 - rr;
  const s = new THREE.Shape();
  s.moveTo(-hw, -hh - rr);
  s.lineTo(-hw, hh - rr); s.absarc(-hw, hh - rr, rr, Math.PI, Math.PI / 2, true);
  s.lineTo(hw - rr, hh); s.absarc(hw - rr, hh - rr, rr, Math.PI / 2, 0, true);
  s.lineTo(hw, -hh + rr); s.absarc(hw - rr, -hh + rr, rr, 0, -Math.PI / 2, true);
  s.lineTo(-hw + rr, -hh); s.absarc(-hw + rr, -hh + rr, rr, -Math.PI / 2, Math.PI, true);
  const g = new THREE.ShapeGeometry(s, 10);
  const pos = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) + w / 2) / w, (pos.getY(i) + h / 2) / h);
  }
  return g;
}

const HAIRS = [0x141414, 0x3b2a1a, 0x0a0a0a, 0x6b4a2a, 0x777777, 0x2a1a0e];
function bodyGeometry(kit, skin, hair) {
  // Torso: profil lathe halus (pinggul -> pinggang -> dada -> bahu), dipipihkan
  // di sumbu z supaya penampang elips seperti badan manusia — BUKAN kotak.
  const prof = [
    [0.30, 0.74], [0.335, 0.82], [0.315, 1.00], [0.30, 1.12],
    [0.335, 1.30], [0.31, 1.42], [0.20, 1.47],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const torso = new THREE.LatheGeometry(prof, 22);
  torso.scale(1, 1, 0.62);
  // Band dada melengkung mengikuti torso (silinder pipih, bukan strip kotak).
  const band = new THREE.CylinderGeometry(0.345, 0.335, 0.09, 22);
  band.scale(1, 1, 0.62);
  // Kerah: cincin torus di pangkal leher.
  const collar = new THREE.TorusGeometry(0.13, 0.035, 10, 22);
  // Celana: ellipsoid gepeng membulat (pinggul + paha atas), bukan balok.
  const shorts = new THREE.SphereGeometry(0.30, 18, 12);
  shorts.scale(1, 0.62, 0.72);
  const parts = [
    { geom: new THREE.CylinderGeometry(0.07, 0.08, 0.16, 10), x: 0, y: 1.63, z: 0, color: skin }, // leher
    { geom: new THREE.SphereGeometry(0.16, 16, 12), x: 0, y: 1.8, z: 0, color: skin }, // kepala
    { geom: torso, x: 0, y: 0, z: 0, color: kit.jersey }, // torso lathe
    { geom: band, x: 0, y: 1.3, z: 0, color: 0xffffff }, // band dada
    { geom: collar, x: 0, y: 1.47, z: 0, rx: Math.PI / 2, color: 0xffffff }, // kerah
    { geom: shorts, x: 0, y: 0.62, z: 0, color: kit.shorts }, // celana
  ];
  for (const sx of [-0.33, 0.33]) parts.push({ geom: new THREE.SphereGeometry(0.13, 12, 10), x: sx, y: 1.44, z: 0, color: kit.jersey }); // bahu bulat
  const hairGeo = new THREE.SphereGeometry(0.168, 16, 10, 0, Math.PI * 2, 0, 1.85); // tempurung rambut
  hairGeo.scale(1, 0.85, 1);
  parts.push({ geom: hairGeo, x: 0, y: 1.81, z: -0.01, color: hair });
  return mergeParts(parts);
}
// Paha (pivot di pinggul, y lokal 0 = pinggul) + betis (pivot di lutut, y -0.3 dari pinggul).
function thighGeometry(kit) {
  return mergeParts([
    { geom: new THREE.CylinderGeometry(0.1, 0.085, 0.3, 10), x: 0, y: -0.15, z: 0, color: kit.shorts },
  ]);
}
function shinGeometry(kit) {
  // Sepatu: ellipsoid memanjang ke depan (ujung kaki membulat), bukan balok.
  const shoe = new THREE.SphereGeometry(0.09, 12, 8);
  shoe.scale(1, 0.65, 1.9);
  return mergeParts([
    { geom: new THREE.CylinderGeometry(0.08, 0.062, 0.28, 10), x: 0, y: -0.14, z: 0, color: kit.socks },
    { geom: shoe, x: 0, y: -0.27, z: 0.06, color: 0x141414 },
  ]);
}
function upperArmGeometry(kit) {
  return mergeParts([
    { geom: new THREE.CylinderGeometry(0.07, 0.06, 0.26, 8), x: 0, y: -0.13, z: 0, color: kit.jersey },
    { geom: new THREE.CylinderGeometry(0.075, 0.075, 0.07, 8), x: 0, y: -0.24, z: 0, color: kit.jersey }, // manset lengan
  ]);
}
function forearmGeometry(kit, skin) {
  return mergeParts([
    { geom: new THREE.CylinderGeometry(0.055, 0.048, 0.24, 8), x: 0, y: -0.12, z: 0, color: skin },
    { geom: new THREE.SphereGeometry(0.065, 10, 8), x: 0, y: -0.26, z: 0, color: skin },
  ]);
}

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a1024);
  scene.fog = new THREE.FogExp2(0x0a1024, 0.0055);

  const camera = new THREE.PerspectiveCamera(38, 1280 / 720, 0.1, 300);
  camera.position.set(0, 16, 29);

  // ---- lighting malam ----
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
  sun.position.set(22, 30, 14);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -42; sun.shadow.camera.right = 42;
  sun.shadow.camera.top = 32; sun.shadow.camera.bottom = -32;
  sun.shadow.camera.far = 90; sun.shadow.bias = -0.0004;
  scene.add(sun);
  scene.add(new THREE.HemisphereLight(0x9db8ff, 0x1e3a1a, 0.55));
  const rim = new THREE.DirectionalLight(0x7fb2ff, 0.85);
  rim.position.set(-25, 18, -20);
  scene.add(rim);

  // bintang
  {
    const n = 320, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, e = 0.25 + Math.random() * 1.1, r = 120;
      p[i * 3] = Math.cos(a) * Math.cos(e) * r;
      p[i * 3 + 1] = Math.sin(e) * r;
      p[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xcdd8ff, size: 0.7, sizeAttenuation: false, fog: false })));
  }

  // ---- lapangan ----
  const grassTex = makeGrassTexture();
  const grass = new THREE.Mesh(
    new THREE.PlaneGeometry(86, 58),
    new THREE.MeshStandardMaterial({ map: grassTex, bumpMap: grassTex, bumpScale: 0.04, roughness: 0.95 }),
  );
  grass.rotation.x = -Math.PI / 2; grass.receiveShadow = true;
  scene.add(grass);
  const lines = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 40),
    new THREE.MeshBasicMaterial({ map: makeLinesTexture(), transparent: true, depthWrite: false }),
  );
  lines.rotation.x = -Math.PI / 2; lines.position.y = 0.02;
  scene.add(lines);

  // ---- gawang + jaring ----
  const netTex = makeNetTexture();
  const postMat = new THREE.MeshStandardMaterial({ color: 0xf8f8f8, roughness: 0.3, metalness: 0.15 });
  const netMat = new THREE.MeshBasicMaterial({ map: netTex, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, color: 0xffffff, depthWrite: false });
  for (const s of [1, -1]) {
    const goal = new THREE.Group();
    for (const pz of [-4, 4]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.7, 12), postMat);
      post.position.set(0, 1.35, pz); post.castShadow = true; goal.add(post);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 8.24, 12), postMat);
    bar.rotation.x = Math.PI / 2; bar.position.set(0, 2.7, 0); bar.castShadow = true; goal.add(bar);
    const mkNet = (w, h, rx, ry, x, y, z, repX, repY) => {
      const t = netTex.clone(); t.needsUpdate = true; t.repeat.set(repX, repY);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, depthWrite: false }));
      m.rotation.set(rx, ry, 0); m.position.set(x, y, z); goal.add(m);
    };
    // gawang menghadap -x lokal (ke tengah lapangan); jaring di +x lokal (di balik garis)
    mkNet(8, 2.7, 0, Math.PI / 2, 2.3, 1.35, 0, 4, 2); // belakang: lebar 8 membentang z
    mkNet(2.3, 2.7, 0, 0, 1.15, 1.35, -4, 1.5, 2); // samping kiri: dalam 2.3 membentang x
    mkNet(2.3, 2.7, 0, 0, 1.15, 1.35, 4, 1.5, 2); // samping kanan
    mkNet(2.3, 8, -Math.PI / 2 + 0.3, 0, 1.15, 2.55, 0, 1.5, 4); // atas miring: lebar 8 membentang z
    goal.position.set(30 * s, 0, 0);
    if (s < 0) goal.rotation.y = Math.PI;
    scene.add(goal);
  }

  // ---- tribun + penonton ----
  const concrete = new THREE.MeshStandardMaterial({ map: makeConcreteTexture(), roughness: 0.9 });
  const crowdBodyGeo = new THREE.CapsuleGeometry(0.26, 0.42, 4, 8);
  const crowdHeadGeo = new THREE.SphereGeometry(0.2, 8, 6);
  const crowdBodyMat = new THREE.MeshStandardMaterial({ roughness: 0.85 });
  const crowdHeadMat = new THREE.MeshStandardMaterial({ roughness: 0.7 });
  const crowdSpots = [];
  const palette = [0xe74c3c, 0x3498db, 0xf1c40f, 0xffffff, 0x9b59b6, 0x1abc9c, 0xe67e22, 0xecf0f1, 0x2ecc71, 0xfd79a8, 0xff6b6b, 0x4ecdc4, 0xffe66d, 0xa29bfe, 0x00b894, 0xe17055, 0x6c5ce7, 0x00cec9, 0xfdcb6e, 0xdfe6e9, 0x636e72, 0x55efc4, 0x81ecec, 0x74b9ff];
  function stand(cx, cz, w, ry) {
    const g = new THREE.Group();
    // langkah menjauh dari lapangan: baris makin tinggi makin jauh (lokal z negatif)
    for (let i = 0; i < 3; i++) {
      const step = new THREE.Mesh(roundedBoxGeometry(w, 1.2 + i * 1.2, 3, 0.3), concrete);
      step.position.set(0, (1.2 + i * 1.2) / 2, -i * 2.6);
      step.receiveShadow = true; g.add(step);
      const rowN = Math.floor(w / 1.05);
      for (let k = 0; k < rowN; k++) {
        if (Math.random() < 0.14) continue;
        const lx = -w / 2 + 0.6 + k * 1.05;
        crowdSpots.push({ lx, ly: 1.2 + i * 1.2 + 0.42, lz: -i * 2.6, ry, cx, cz, ph: Math.random() * 6.28, sx: 0.92 + Math.random() * 0.16, sy: 0.85 + Math.random() * 0.33, wave: Math.random() < 0.16, flag: Math.random() < 0.06 });
      }
    }
    const wall = new THREE.Mesh(roundedBoxGeometry(w, 2.2, 0.6, 0.25), concrete);
    wall.position.set(0, 4.6, -7.6); g.add(wall);
    g.position.set(cx, 0, cz); g.rotation.y = ry;
    g.updateMatrixWorld(true);
    scene.add(g);
    // ubah spot lokal -> dunia sekali, simpan koordinat dunia
    const v = new THREE.Vector3();
    for (const s of crowdSpots) {
      if (s.wx !== undefined) continue;
      v.set(s.lx, s.ly, s.lz).applyMatrix4(g.matrixWorld);
      s.wx = v.x; s.wy = v.y; s.wz = v.z;
    }
  }
  stand(0, -25.2, 72, 0);
  stand(0, 25.2, 72, Math.PI);
  stand(-34.6, 0, 48, Math.PI / 2);
  stand(34.6, 0, 48, -Math.PI / 2);

  const crowdBodies = new THREE.InstancedMesh(crowdBodyGeo, crowdBodyMat, crowdSpots.length);
  const crowdHeads = new THREE.InstancedMesh(crowdHeadGeo, crowdHeadMat, crowdSpots.length);
  {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    const col = new THREE.Color();
    crowdSpots.forEach((s, i) => {
      e.set(0, s.ry, 0); q.setFromEuler(e);
      m.compose(new THREE.Vector3(s.wx, s.wy, s.wz), q, new THREE.Vector3(s.sx, s.sy, s.sx));
      crowdBodies.setMatrixAt(i, m);
      col.setHex(palette[(Math.random() * palette.length) | 0]);
      crowdBodies.setColorAt(i, col);
      m.compose(new THREE.Vector3(s.wx, s.wy + 0.62 * s.sy, s.wz), q, new THREE.Vector3(s.sx, s.sy, s.sx));
      crowdHeads.setMatrixAt(i, m);
      col.setHex(SKINS[(Math.random() * 3) | 0]);
      crowdHeads.setColorAt(i, col);
    });
    crowdBodies.instanceMatrix.needsUpdate = true;
    crowdHeads.instanceMatrix.needsUpdate = true;
  }
  scene.add(crowdBodies); scene.add(crowdHeads);

  // ---- lengan terangkat + bendera (sebagian penonton, biar tidak seragam) ----
  const armSpots = [];
  const flagSpots = [];
  crowdSpots.forEach((s) => {
    if (s.wave) for (const side of [-1, 1]) armSpots.push({ ...s, side });
    if (s.flag) flagSpots.push(s);
  });
  const crowdArms = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.05, 0.28, 3, 6), crowdBodyMat, Math.max(1, armSpots.length));
  const crowdSticks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.02, 0.02, 0.8, 6), new THREE.MeshStandardMaterial({ color: 0x8a6d3b, roughness: 0.9 }), Math.max(1, flagSpots.length));
  const crowdFlags = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.55, 0.35), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.85 }), Math.max(1, flagSpots.length));
  const FLAG_COLORS = [0xd7263d, 0x2563d8, 0xffd94d, 0xffffff];
  {
    const col = new THREE.Color();
    armSpots.forEach((s, i) => { col.setHex(palette[(Math.random() * palette.length) | 0]); crowdArms.setColorAt(i, col); });
    flagSpots.forEach((s, i) => { col.setHex(FLAG_COLORS[i % FLAG_COLORS.length]); crowdFlags.setColorAt(i, col); });
  }
  const crowdWaveDy = (s, time) => Math.max(0, Math.sin(time * 5 - s.wx * 0.25 - s.wz * 0.2)) * 0.5;
  function updateCrowdExtras(time, celebrate) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), qy = new THREE.Quaternion(), qz = new THREE.Quaternion();
    const Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
    const v = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1);
    armSpots.forEach((s, i) => {
      const dy = celebrate ? crowdWaveDy(s, time) : 0;
      qy.setFromAxisAngle(Y, s.ry); qz.setFromAxisAngle(Z, s.side * 0.85);
      q.copy(qy).multiply(qz);
      v.set(s.wx + s.side * 0.24 * s.sx * Math.cos(s.ry), s.wy + 0.52 * s.sy + dy, s.wz - s.side * 0.24 * s.sx * Math.sin(s.ry));
      m.compose(v, q, sc);
      crowdArms.setMatrixAt(i, m);
    });
    flagSpots.forEach((s, i) => {
      const dy = celebrate ? crowdWaveDy(s, time) : 0;
      q.setFromEuler(new THREE.Euler(0, s.ry, 0));
      v.set(s.wx, s.wy + 0.75 * s.sy + dy, s.wz);
      m.compose(v, q, sc);
      crowdSticks.setMatrixAt(i, m);
      v.set(s.wx + 0.28 * Math.cos(s.ry), s.wy + 1.05 * s.sy + dy, s.wz - 0.28 * Math.sin(s.ry));
      m.compose(v, q, sc);
      crowdFlags.setMatrixAt(i, m);
    });
    crowdArms.instanceMatrix.needsUpdate = true;
    crowdSticks.instanceMatrix.needsUpdate = true;
    crowdFlags.instanceMatrix.needsUpdate = true;
  }
  updateCrowdExtras(0, false);
  scene.add(crowdArms); scene.add(crowdSticks); scene.add(crowdFlags);

  // ---- papan iklan LED ----
  const ads = [
    makeAdTexture('FLOODLIGHT DERBY', '#0d1b3d', '#ffd94d', 'STADION MALAM • 5v5'),
    makeAdTexture('RIMBA FC', '#8f1d22', '#ffffff', 'SANG MACAN MERAH'),
    makeAdTexture('GARUDA FC', '#123a7a', '#ffffff', 'TERBANG TINGGI'),
    makeAdTexture('MAKE.FUN', '#111111', '#7ee787', 'BUILD • PLAY • WIN $100'),
  ];
  let adI = 0;
  const addBoard = (x, z, ry) => {
    const t = ads[adI++ % ads.length];
    const m = new THREE.Mesh(
      roundedRectPlane(6.4, 1.05, 0.18),
      new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.55, roughness: 0.6 }),
    );
    m.position.set(x, 0.55, z); m.rotation.y = ry;
    scene.add(m);
  };
  for (let x = -28; x <= 28; x += 7) { addBoard(x, -21.8, 0); addBoard(x, 21.8, Math.PI); }
  for (let z = -14; z <= 14; z += 7) { addBoard(-31.8, z, Math.PI / 2); addBoard(31.8, z, -Math.PI / 2); }

  // ---- menara lampu sorot + glow + cone ----
  const glowTex = makeGlowTexture();
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6d8, emissiveIntensity: 2.4 });
  for (const [lx, lz] of [[-37, -27], [37, -27], [-37, 27], [37, 27]]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 15, 8), new THREE.MeshStandardMaterial({ color: 0x3a4250, roughness: 0.6, metalness: 0.5 }));
    pole.position.set(lx, 7.5, lz); scene.add(pole);
    const head = new THREE.Mesh(roundedBoxGeometry(3.6, 1.7, 0.7, 0.28), new THREE.MeshStandardMaterial({ color: 0x222831, roughness: 0.5, metalness: 0.6 }));
    head.position.set(lx, 15.4, lz);
    head.lookAt(0, 0, 0); head.rotateX(0.5);
    scene.add(head);
    for (let i = 0; i < 6; i++) {
      const lamp = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.85), lampMat);
      lamp.position.set(-1.35 + (i % 3) * 1.35, 0.35 - Math.floor(i / 3) * 0.7, 0.38);
      head.add(lamp);
    }
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.position.set(lx, 15.4, lz); glow.scale.set(16, 16, 1);
    scene.add(glow);
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(11, 17, 24, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffe9b0, transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    );
    cone.position.set(lx * 0.72, 7.2, lz * 0.72);
    cone.rotation.z = lx > 0 ? -0.28 : 0.28;
    cone.rotation.x = lz > 0 ? 0.28 : -0.28;
    scene.add(cone);
  }

  // ---- layar skor besar ----
  const scoreCanvas = document.createElement('canvas');
  scoreCanvas.width = 512; scoreCanvas.height = 256;
  const scoreTex = new THREE.CanvasTexture(scoreCanvas);
  scoreTex.colorSpace = THREE.SRGBColorSpace;
  const scoreboard = new THREE.Mesh(
    new THREE.PlaneGeometry(13, 6.5),
    new THREE.MeshStandardMaterial({ map: scoreTex, emissive: 0xffffff, emissiveMap: scoreTex, emissiveIntensity: 0.85, roughness: 0.5 }),
  );
  scoreboard.position.set(0, 6.9, -32.6);
  scene.add(scoreboard);
  const scoreBack = new THREE.Mesh(
    roundedBoxGeometry(13.8, 7.2, 0.5, 0.2),
    new THREE.MeshStandardMaterial({ color: 0x141a26, roughness: 0.6, metalness: 0.3 }),
  );
  scoreBack.position.set(0, 6.9, -33.0);
  scene.add(scoreBack);
  let lastScoreKey = '';
  function drawScoreboard(score, clock, phase) {
    const key = `${score[0]}-${score[1]}|${Math.floor(clock)}|${phase}`;
    if (key === lastScoreKey) return;
    lastScoreKey = key;
    const g = scoreCanvas.getContext('2d');
    g.fillStyle = '#0a1230'; g.fillRect(0, 0, 512, 256);
    g.fillStyle = '#d7263d'; g.fillRect(0, 0, 512, 14);
    g.fillStyle = '#ffd94d'; g.font = '900 30px Arial'; g.textAlign = 'center';
    g.fillText('FLOODLIGHT DERBY', 256, 52);
    g.font = '900 84px Arial'; g.fillStyle = '#ffffff';
    g.fillText(`${score[0]}  -  ${score[1]}`, 256, 150);
    g.font = '800 30px Arial'; g.fillStyle = '#9db8ff';
    const mm = String(Math.floor(clock / 60)).padStart(2, '0'), ss = String(Math.floor(clock % 60)).padStart(2, '0');
    g.fillText(`RIMBA  ${mm}:${ss}  GARUDA`, 256, 205);
    g.font = '700 22px Arial'; g.fillStyle = '#ffd94d';
    g.fillText(phase === 'fulltime' ? 'FULL-TIME' : phase === 'celebrate' ? 'GOOOL!' : 'LIVE • STADION MALAM', 256, 238);
    scoreTex.needsUpdate = true;
  }

  // ---- bola: BESAR, panel klasik, glow, blob shadow, trail ----
  const ballGroup = new THREE.Group();
  const ballMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.55, 28, 20),
    new THREE.MeshStandardMaterial({ map: makeBallTexture(), roughness: 0.32, metalness: 0.02 }),
  );
  ballMesh.castShadow = true;
  ballGroup.add(ballMesh);
  const ballGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }));
  ballGlow.scale.set(2.6, 2.6, 1);
  ballGroup.add(ballGlow);
  scene.add(ballGroup);
  const blobTex = makeBlobTexture();
  const ballBlob = new THREE.Mesh(
    new THREE.PlaneGeometry(1.7, 1.7),
    new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }),
  );
  ballBlob.rotation.x = -Math.PI / 2; ballBlob.position.y = 0.03;
  scene.add(ballBlob);
  const TRAIL_N = 18;
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL_N * 3), 3));
  const trail = new THREE.Line(trailGeo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 }));
  trail.frustumCulled = false;
  scene.add(trail);
  const trailPts = Array.from({ length: TRAIL_N }, () => new THREE.Vector3());

  // ---- pemain ----
  const numberTexCache = {};
  function numberTex(num, team) {
    const k = `${team}-${num}`;
    if (!numberTexCache[k]) numberTexCache[k] = makeNumberTexture(num, team === 0 ? '#d7263d' : '#2563d8');
    return numberTexCache[k];
  }
  const playerObjs = [];
  const bodyGeoCache = {};
  const thighGeoCache = {};
  const shinGeoCache = {};
  const upperArmGeoCache = {};
  const forearmGeoCache = {};
  function kitOf(p) { return p.role === 'GK' ? GK_KIT : TEAM[p.team]; }
  for (let i = 0; i < 10; i++) {
    const team = i < 5 ? 0 : 1;
    const idx = i % 5;
    const role = ['GK', 'DF', 'DF', 'FW', 'FW'][idx];
    const kit = role === 'GK' ? GK_KIT : TEAM[team];
    const skin = SKINS[(i * 7 + 1) % 3];
    const hair = HAIRS[(i * 3 + 2) % HAIRS.length];
    const bk = `${team}-${role}-${skin}-${hair}`;
    if (!bodyGeoCache[bk]) bodyGeoCache[bk] = bodyGeometry(kit, skin, hair);
    const lk = `${team}-${role}`;
    if (!thighGeoCache[lk]) thighGeoCache[lk] = thighGeometry(kit);
    if (!shinGeoCache[lk]) shinGeoCache[lk] = shinGeometry(kit);
    if (!upperArmGeoCache[lk]) upperArmGeoCache[lk] = upperArmGeometry(kit);
    if (!forearmGeoCache[lk]) forearmGeoCache[lk] = forearmGeometry(kit, skin);
    const grp = new THREE.Group();
    grp.scale.y = 0.97 + ((i * 13) % 7) * 0.01; // variasi tinggi 0.97-1.03
    const body = new THREE.Mesh(bodyGeoCache[bk], bodyMat);
    body.castShadow = true;
    grp.add(body);
    const mkLeg = (lx) => {
      const thigh = new THREE.Group();
      thigh.position.set(lx, 0.62, 0);
      const tm = new THREE.Mesh(thighGeoCache[lk], limbMat);
      tm.castShadow = true; thigh.add(tm);
      const shin = new THREE.Group();
      shin.position.y = -0.3; thigh.add(shin);
      const sm = new THREE.Mesh(shinGeoCache[lk], limbMat);
      sm.castShadow = true; shin.add(sm);
      grp.add(thigh);
      return { thigh, shin };
    };
    const legL = mkLeg(-0.15), legR = mkLeg(0.15);
    const mkArm = (ax) => {
      const arm = new THREE.Group();
      arm.position.set(ax, 1.42, 0);
      arm.add(new THREE.Mesh(upperArmGeoCache[lk], limbMat));
      const fore = new THREE.Group();
      fore.position.y = -0.26; fore.rotation.x = -0.5; arm.add(fore); // siku sedikit menekuk
      fore.add(new THREE.Mesh(forearmGeoCache[lk], limbMat));
      grp.add(arm);
      return { arm, fore };
    };
    const armL = mkArm(-0.4), armR = mkArm(0.4);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.5, 0.66, 28),
      new THREE.MeshBasicMaterial({ color: TEAM[team].ring, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.04;
    grp.add(ring);
    const numSpr = new THREE.Sprite(new THREE.SpriteMaterial({ map: numberTex(idx + 1, team), transparent: true, depthWrite: false }));
    numSpr.scale.set(0.66, 0.66, 1); numSpr.position.y = 2.08;
    grp.add(numSpr);
    const marker = new THREE.Mesh(
      new THREE.ConeGeometry(0.22, 0.5, 16),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
    );
    marker.position.y = 2.5; marker.rotation.x = Math.PI; marker.visible = false;
    grp.add(marker);
    const blob = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 1.5),
      new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }),
    );
    blob.rotation.x = -Math.PI / 2; blob.position.y = 0.03;
    grp.add(blob);
    scene.add(grp);
    playerObjs.push({ grp, thighL: legL.thigh, shinL: legL.shin, thighR: legR.thigh, shinR: legR.shin, armL: armL.arm, foreL: armL.fore, armR: armR.arm, foreR: armR.fore, ring, marker, numSpr });
  }

  // ---- confetti ----
  const CONF_N = 420;
  const confGeo = new THREE.BufferGeometry();
  const confPos = new Float32Array(CONF_N * 3);
  const confCol = new Float32Array(CONF_N * 3);
  const confVel = [];
  {
    const c = new THREE.Color();
    for (let i = 0; i < CONF_N; i++) {
      c.setHex([0xffd94d, 0xff5a5a, 0x5aa2ff, 0xffffff, 0x2ecc71][i % 5]);
      confCol[i * 3] = c.r; confCol[i * 3 + 1] = c.g; confCol[i * 3 + 2] = c.b;
      confVel.push(new THREE.Vector3());
    }
  }
  confGeo.setAttribute('position', new THREE.BufferAttribute(confPos, 3));
  confGeo.setAttribute('color', new THREE.BufferAttribute(confCol, 3));
  const confetti = new THREE.Points(confGeo, new THREE.PointsMaterial({ size: 0.32, vertexColors: true, transparent: true, opacity: 0.95 }));
  confetti.visible = false; confetti.frustumCulled = false;
  scene.add(confetti);
  let confT = 99;
  function burstConfetti(x, z) {
    for (let i = 0; i < CONF_N; i++) {
      confPos[i * 3] = x + (Math.random() - 0.5) * 6;
      confPos[i * 3 + 1] = 3 + Math.random() * 7;
      confPos[i * 3 + 2] = z + (Math.random() - 0.5) * 6;
      confVel[i].set((Math.random() - 0.5) * 4, 1 + Math.random() * 4, (Math.random() - 0.5) * 4);
    }
    confGeo.attributes.position.needsUpdate = true;
    confetti.visible = true; confT = 0;
  }

  // ---- kamera ----
  let camMode = 'follow';
  const camTarget = new THREE.Vector3(0, 0, 0);
  const lookCur = new THREE.Vector3(0, 0, 0);
  const lookGoal = new THREE.Vector3(0, 0, 0);

  function resize(w, h) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  let lastGoalKey = null;
  function update(state, dt, time) {
    const b = state.ball;
    // bola
    ballGroup.position.set(b.x, 0.55 + b.hop, b.z);
    const spd = Math.hypot(b.vx, b.vz);
    if (spd > 0.5) {
      const axis = new THREE.Vector3(-b.vz, 0, b.vx).normalize();
      ballMesh.rotateOnWorldAxis(axis, (spd * dt) / 0.55);
    }
    ballBlob.position.set(b.x, 0.03, b.z);
    const blobS = Math.max(0.55, 1.15 - b.hop * 0.35);
    ballBlob.scale.set(blobS, blobS, 1);
    ballBlob.material.opacity = Math.max(0.35, 1 - b.hop * 0.25);
    // bola berpendar lebih kuat saat selebrasi gol supaya tetap jadi bintang
    const celeb = state.phase === 'celebrate';
    ballGlow.material.opacity = celeb ? 0.85 : 0.4;
    ballGlow.scale.set(celeb ? 3.6 : 2.6, celeb ? 3.6 : 2.6, 1);
    // trail saat tembakan keras
    trailPts.pop();
    trailPts.unshift(new THREE.Vector3(b.x, 0.55 + b.hop, b.z));
    const tp = trailGeo.attributes.position.array;
    for (let i = 0; i < TRAIL_N; i++) {
      const f = spd > 11 ? 1 : 0;
      tp[i * 3] = trailPts[i].x; tp[i * 3 + 1] = trailPts[i].y; tp[i * 3 + 2] = trailPts[i].z;
      if (i > 0 && f === 0) { tp[i * 3] = tp[0]; tp[i * 3 + 1] = tp[1]; tp[i * 3 + 2] = tp[2]; }
    }
    trailGeo.attributes.position.needsUpdate = true;
    trail.material.opacity = spd > 11 ? 0.55 : 0.0;

    // pemain
    for (let i = 0; i < 10; i++) {
      const p = state.players[i];
      const o = playerObjs[i];
      o.grp.position.set(p.x, 0, p.z);
      o.grp.rotation.y = Math.atan2(p.fx, p.fz);
      const run = Math.min(1, p.speed / 7);
      const swing = Math.sin(p.anim * 2.2) * 0.85 * run;
      o.thighL.rotation.x = swing; o.thighR.rotation.x = -swing;
      o.shinL.rotation.x = Math.max(0, -swing) * 1.15; // lutut menekuk saat kaki maju
      o.shinR.rotation.x = Math.max(0, swing) * 1.15;
      o.armL.rotation.x = -swing * 0.8; o.armR.rotation.x = swing * 0.8;
      // lompat kecil saat selebrasi
      if (state.phase === 'celebrate' && state.goalEvent) {
        const celebrating = p.team === state.goalEvent.team;
        o.grp.position.y = celebrating ? Math.abs(Math.sin(time * 5 + i)) * 0.35 : 0;
        o.armL.rotation.x = celebrating ? -2.6 : o.armL.rotation.x;
        o.armR.rotation.x = celebrating ? -2.6 : o.armR.rotation.x;
      } else {
        o.grp.position.y = 0;
      }
      o.marker.visible = !!p.controlled && state.phase === 'play';
      if (o.marker.visible) o.marker.position.y = 2.5 + Math.sin(time * 4) * 0.12;
      o.ring.material.opacity = p.controlled ? 0.95 : 0.5;
      if (p.controlled) o.ring.material.color.setHex(0xffffff);
      else o.ring.material.color.setHex(TEAM[p.team].ring);
    }

    // confetti
    if (state.goalEvent && lastGoalKey !== state.goalEvent.t) {
      lastGoalKey = state.goalEvent.t;
      burstConfetti(state.goalEvent.team === 0 ? 28 : -28, 0);
    }
    if (confetti.visible) {
      confT += dt;
      for (let i = 0; i < CONF_N; i++) {
        confVel[i].y -= 5.5 * dt;
        confPos[i * 3] += confVel[i].x * dt + Math.sin(time * 6 + i) * 0.35 * dt;
        confPos[i * 3 + 1] += confVel[i].y * dt;
        confPos[i * 3 + 2] += confVel[i].z * dt;
        if (confPos[i * 3 + 1] < 0.05) confPos[i * 3 + 1] = 0.05;
      }
      confGeo.attributes.position.needsUpdate = true;
      if (confT > 4.5) confetti.visible = false;
    }

    // gelombang penonton saat gol (ikut skala per-penonton + lengan/bendera ikut lompat)
    if (state.phase === 'celebrate') {
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
      const v = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1);
      for (let i = 0; i < crowdSpots.length; i++) {
        const s = crowdSpots[i];
        const dy = crowdWaveDy(s, time);
        e.set(0, s.ry, 0); q.setFromEuler(e);
        v.set(s.wx, s.wy + dy, s.wz);
        m.compose(v, q, new THREE.Vector3(s.sx, s.sy, s.sx));
        crowdBodies.setMatrixAt(i, m);
        v.y = s.wy + 0.62 * s.sy + dy;
        m.compose(v, q, new THREE.Vector3(s.sx, s.sy, s.sx));
        crowdHeads.setMatrixAt(i, m);
      }
      crowdBodies.instanceMatrix.needsUpdate = true;
      crowdHeads.instanceMatrix.needsUpdate = true;
      updateCrowdExtras(time, true);
    }

    drawScoreboard(state.score, state.clock, state.phase);

    // kamera
    if (camMode === 'kickoff') {
      camTarget.set(0, 16, 29); lookGoal.set(0, 0.5, 0);
    } else if (camMode === 'goal') {
      const gx = state.goalEvent ? (state.goalEvent.team === 0 ? 30 : -30) : 30;
      camTarget.set(gx * 0.66, 6.5, 12); lookGoal.set(gx * 0.98, 1.0, 0);
    } else if (camMode === 'fulltime') {
      camTarget.set(0, 19, 31); lookGoal.set(0, 0, 0);
    } else {
      const cx = Math.max(-16, Math.min(16, b.x * 0.55));
      camTarget.set(cx, 12.5, 22.5); lookGoal.set(b.x, 0.8, b.z);
    }
    const k = 1 - Math.exp(-3.2 * dt);
    camera.position.lerp(camTarget, k);
    lookCur.lerp(lookGoal, k);
    camera.lookAt(lookCur);
  }

  function render() { renderer.render(scene, camera); }

  return {
    renderer, scene, camera, resize, update, render,
    setCamMode(m) { camMode = m; },
    getCalls() { return renderer.info.render.calls; },
    getTris() { return renderer.info.render.triangles; },
  };
}
