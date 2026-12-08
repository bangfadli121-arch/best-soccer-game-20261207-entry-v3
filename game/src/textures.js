// textures.js — semua tekstur dibuat prosedural di canvas (tanpa aset unduhan).
import * as THREE from 'three';

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
function tex(c, { srgb = true, repeat = null, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  t.anisotropy = aniso;
  return t;
}
function rnd(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Rumput: strip mowing selang-seling + noise + patch aus di mulut gawang & tengah.
export function makeGrassTexture() {
  const [c, g] = canvas(1024, 1024);
  const r = rnd(7);
  g.fillStyle = '#2e7d32'; g.fillRect(0, 0, 1024, 1024);
  const bands = 10;
  for (let i = 0; i < bands; i++) {
    g.fillStyle = i % 2 ? '#2a7430' : '#35943c';
    g.fillRect((i * 1024) / bands, 0, 1024 / bands, 1024);
  }
  // mottling skala besar: bercak lembut terang/gelap supaya hijau tidak flat
  for (let i = 0; i < 26; i++) {
    const mx = r() * 1024, my = r() * 1024, mr = 60 + r() * 110;
    const mg = g.createRadialGradient(mx, my, 4, mx, my, mr);
    const light = r() > 0.5;
    mg.addColorStop(0, light ? 'rgba(126,208,122,0.07)' : 'rgba(10,61,10,0.08)');
    mg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = mg; g.beginPath(); g.arc(mx, my, mr, 0, 7); g.fill();
  }
  // noise halus (2x lipat)
  for (let i = 0; i < 18000; i++) {
    const v = r();
    g.fillStyle = v > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,40,0,0.08)';
    g.fillRect(r() * 1024, r() * 1024, 1 + r() * 3, 1 + r() * 3);
  }
  // guratan rumput arah strip (2.7x lipat, variasi warna lebih lebar)
  g.globalAlpha = 0.1;
  const bladeCols = ['#7ed07a', '#1d5c22', '#6fbf6a', '#4caf50'];
  for (let i = 0; i < 7000; i++) {
    g.strokeStyle = bladeCols[(r() * bladeCols.length) | 0];
    const x = r() * 1024, y = r() * 1024;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 4, y + 4 + r() * 10); g.stroke();
  }
  // bilah rumput pendek acak (titik terang/gelap 1-2px, kebaca dari dekat)
  g.globalAlpha = 0.16;
  for (let i = 0; i < 5000; i++) {
    g.fillStyle = r() > 0.5 ? '#8fd68a' : '#14501c';
    g.fillRect(r() * 1024, r() * 1024, 1.5, 2 + r() * 3);
  }
  g.globalAlpha = 1;
  // patch aus: mulut gawang (kiri/kanan tengah) + titik tengah
  const wear = (x, y, rad) => {
    const gr = g.createRadialGradient(x, y, 4, x, y, rad);
    gr.addColorStop(0, 'rgba(120,95,55,0.35)'); gr.addColorStop(1, 'rgba(120,95,55,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
  };
  wear(60, 512, 150); wear(964, 512, 150); wear(512, 512, 110);
  wear(200, 300, 90); wear(824, 724, 90);
  return tex(c, { repeat: [1, 1] });
}

// Marka lapangan putih di atas rumput (transparan), skala: 1024px = 60 unit.
export function makeLinesTexture() {
  const [c, g] = canvas(1024, 700);
  const S = 1024 / 60; // px per unit
  const ox = 512, oz = 350; // tengah
  const X = (x) => ox + x * S, Z = (z) => oz + z * S;
  g.clearRect(0, 0, 1024, 700);
  g.strokeStyle = 'rgba(255,255,255,0.95)';
  g.fillStyle = 'rgba(255,255,255,0.95)';
  g.lineWidth = 3;
  const rect = (x0, z0, x1, z1) => g.strokeRect(X(x0), Z(z0), (x1 - x0) * S, (z1 - z0) * S);
  rect(-30, -20, 30, 20); // boundary
  g.beginPath(); g.moveTo(X(0), Z(-20)); g.lineTo(X(0), Z(20)); g.stroke(); // halfway
  g.beginPath(); g.arc(X(0), Z(0), 5 * S, 0, 7); g.stroke(); // center circle
  g.beginPath(); g.arc(X(0), Z(0), 3, 0, 7); g.fill(); // spot tengah
  for (const s of [1, -1]) {
    const gx = 30 * s;
    rect(gx - 13 * s, -12, gx, 12); // penalty box (16 yard ~ 13 unit)
    rect(gx - 5.5 * s, -6.5, gx, 6.5); // goal box
    g.beginPath(); g.arc(X(gx - 9 * s), Z(0), 3.5, 0, 7); g.fill(); // penalty spot
    // busur penalty
    g.beginPath(); g.arc(X(gx - 9 * s), Z(0), 5.5 * S, s > 0 ? Math.PI * 0.65 : -Math.PI * 0.35, s > 0 ? Math.PI * 1.35 : Math.PI * 0.35); g.stroke();
    // corner arcs
    for (const cz of [-20, 20]) {
      g.beginPath(); g.arc(X(gx), Z(cz), 1 * S, 0, 7); g.stroke();
    }
  }
  return tex(c);
}

// Bola klasik: panel putih + pentagon hitam, dijahit garis gelap.
export function makeBallTexture() {
  const [c, g] = canvas(512, 256);
  g.fillStyle = '#f4f1e8'; g.fillRect(0, 0, 512, 256);
  const r = rnd(21);
  // jahitan panel: grid melengkung
  g.strokeStyle = 'rgba(30,30,30,0.55)'; g.lineWidth = 2;
  for (let i = 0; i <= 8; i++) {
    g.beginPath(); g.moveTo((i * 512) / 8, 0); g.lineTo((i * 512) / 8, 256); g.stroke();
  }
  for (let j = 0; j <= 4; j++) {
    g.beginPath(); g.moveTo(0, (j * 256) / 4); g.lineTo(512, (j * 256) / 4); g.stroke();
  }
  // pentagon hitam tersebar
  const penta = (x, y, rad) => {
    g.fillStyle = '#161616';
    g.beginPath();
    for (let k = 0; k < 5; k++) {
      const a = -Math.PI / 2 + (k * 2 * Math.PI) / 5;
      const px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad;
      if (k === 0) g.moveTo(px, py); else g.lineTo(px, py);
    }
    g.closePath(); g.fill();
  };
  const spots = [[64, 64], [192, 32], [320, 80], [448, 48], [128, 192], [256, 160], [384, 208], [480, 176], [64, 224], [448, 224]];
  for (const [x, y] of spots) penta(x + (r() - 0.5) * 10, y + (r() - 0.5) * 10, 26 + r() * 6);
  // shading lembut
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, 'rgba(255,255,255,0.25)'); gr.addColorStop(0.5, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.18)');
  g.fillStyle = gr; g.fillRect(0, 0, 512, 256);
  return tex(c);
}

// Jaring gawang: grid putih transparan.
export function makeNetTexture() {
  const [c, g] = canvas(256, 256);
  g.clearRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(240,240,240,0.9)'; g.lineWidth = 2;
  for (let i = 0; i <= 16; i++) {
    g.beginPath(); g.moveTo((i * 256) / 16, 0); g.lineTo((i * 256) / 16, 256); g.stroke();
    g.beginPath(); g.moveTo(0, (i * 256) / 16); g.lineTo(256, (i * 256) / 16); g.stroke();
  }
  const t = tex(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Glow radial untuk lampu sorot & bola.
export function makeGlowTexture() {
  const [c, g] = canvas(256, 256);
  const gr = g.createRadialGradient(128, 128, 4, 128, 128, 128);
  gr.addColorStop(0, 'rgba(255,246,220,1)');
  gr.addColorStop(0.25, 'rgba(255,236,180,0.55)');
  gr.addColorStop(0.6, 'rgba(255,220,140,0.16)');
  gr.addColorStop(1, 'rgba(255,210,120,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  return tex(c, { srgb: false });
}

// Bayangan blob lembut di bawah pemain/bola.
export function makeBlobTexture() {
  const [c, g] = canvas(128, 128);
  const gr = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return tex(c, { srgb: false });
}

// Papan iklan LED.
export function makeAdTexture(text, bg, fg, sub = '') {
  const [c, g] = canvas(512, 96);
  g.fillStyle = bg; g.fillRect(0, 0, 512, 96);
  g.fillStyle = fg;
  g.font = '900 44px Arial, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 256, sub ? 38 : 50);
  if (sub) {
    g.font = '700 22px Arial, sans-serif';
    g.fillText(sub, 256, 74);
  }
  return tex(c);
}

// Nomor punggung melayang di atas kepala pemain.
export function makeNumberTexture(num, color) {
  const [c, g] = canvas(128, 128);
  g.fillStyle = color;
  g.beginPath(); g.arc(64, 64, 58, 0, 7); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 5;
  g.beginPath(); g.arc(64, 64, 58, 0, 7); g.stroke();
  g.fillStyle = '#fff';
  g.font = '900 68px Arial, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(String(num), 64, 68);
  return tex(c);
}

// Tekstur beton tribun.
export function makeConcreteTexture() {
  const [c, g] = canvas(256, 256);
  const r = rnd(99);
  g.fillStyle = '#5d6672'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2500; i++) {
    const v = r();
    g.fillStyle = v > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.09)';
    g.fillRect(r() * 256, r() * 256, 2 + r() * 4, 2 + r() * 4);
  }
  g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 2;
  for (let y = 0; y <= 256; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); }
  return tex(c, { repeat: [4, 1] });
}
