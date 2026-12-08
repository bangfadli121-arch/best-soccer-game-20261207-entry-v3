// main.js — boot, game loop (fixed timestep), input, HUD, skenario showcase.
import { createSim, step, getState, kickoff, MATCH_SECONDS } from './sim.js';
import { createRenderer } from './render.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const SEED = parseInt(params.get('seed') || '42', 10);
const SHOT = params.get('shot') || '';
const QUALITY = params.get('quality') || 'high';

const canvas = $('game');
const R = createRenderer(canvas);
let sim = createSim(SEED);
sim.autoHome = true; // AI vs AI sampai pemain menekan tombol / menggerakkan

let paused = false;
let last = performance.now();
let acc = 0;
const DT = 1 / 60;
let frames = 0;
let goalBannerT = 0;
let lastGoalId = null;

function fmtClock(t) {
  const mm = String(Math.floor(t / 60)).padStart(2, '0');
  const ss = String(Math.floor(t % 60)).padStart(2, '0');
  return `${mm}:${ss}`;
}

function updateHUD() {
  const s = getState(sim);
  $('score-home').textContent = s.score[0];
  $('score-away').textContent = s.score[1];
  $('clock').textContent = fmtClock(s.clock);
  $('phase-label').textContent = s.phase === 'fulltime' ? 'FULL-TIME' : s.phase === 'celebrate' ? 'GOOOL!' : 'LIVE';
  if (s.goalEvent && lastGoalId !== s.goalEvent.t) {
    lastGoalId = s.goalEvent.t;
    const team = s.goalEvent.team === 0 ? 'RIMBA FC' : 'GARUDA FC';
    $('goal-banner').innerHTML = `GOOOL! <span>${team}</span>`;
    $('goal-banner').classList.add('show');
    goalBannerT = 3.2;
  }
  if (goalBannerT > 0) {
    goalBannerT -= DT;
    if (goalBannerT <= 0) $('goal-banner').classList.remove('show');
  }
  if (s.phase === 'fulltime') {
    $('ft-score').textContent = `${s.score[0]}  -  ${s.score[1]}`;
    const possTot = Math.max(1, s.poss[0] + s.poss[1]);
    $('ft-shots').textContent = `${s.shots[0]} - ${s.shots[1]}`;
    $('ft-poss').textContent = `${Math.round((s.poss[0] / possTot) * 100)}% - ${Math.round((s.poss[1] / possTot) * 100)}%`;
    $('ft-scorers').textContent = s.scorers.length
      ? s.scorers.map((sc) => `${sc.name} #${sc.num} ${fmtClock(sc.clock)}`).join('  •  ')
      : 'Tanpa gol — pertahanan kedua tim rapat.';
    $('fulltime').classList.add('show');
    R.setCamMode('fulltime');
  } else {
    $('fulltime').classList.remove('show');
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  const elapsed = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!paused) {
    acc += elapsed;
    let n = 0;
    while (acc >= DT && n < 5) { step(sim, DT); acc -= DT; n++; }
    if (n === 5) acc = 0;
  }
  const s = getState(sim);
  R.update(s, elapsed, now / 1000);
  R.render();
  updateHUD();
  frames++;
  if (frames === 3) {
    window.__GAME__.ready = true;
    $('loading').style.display = 'none';
  }
}

// ---- input ----
const keys = {};
const KEYMAP = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
};
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') { sim.input.shoot = true; sim.autoHome = false; e.preventDefault(); }
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') sim.input.sprint = true;
  if (e.code === 'KeyP') { paused = !paused; $('pause').classList.toggle('show', paused); }
  if (e.code === 'KeyR') { sim = createSim(SEED); sim.autoHome = false; lastGoalId = null; paused = false; $('pause').classList.remove('show'); R.setCamMode('follow'); }
  if (KEYMAP[e.code]) { keys[KEYMAP[e.code]] = true; sim.autoHome = false; e.preventDefault(); }
  applyMove();
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') sim.input.sprint = false;
  if (KEYMAP[e.code]) { keys[KEYMAP[e.code]] = false; applyMove(); }
});
function applyMove() {
  sim.input.mx = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  sim.input.mz = (keys.down ? 1 : 0) - (keys.up ? 1 : 0);
  const m = Math.hypot(sim.input.mx, sim.input.mz);
  if (m > 0) { sim.input.mx /= m; sim.input.mz /= m; }
}
canvas.addEventListener('pointerdown', (e) => {
  sim.autoHome = false;
  sim.input.shoot = true;
  e.preventDefault();
});
$('restart-btn').addEventListener('click', () => {
  sim = createSim(SEED); sim.autoHome = false; lastGoalId = null; paused = false; R.setCamMode('follow');
});
$('play-btn').addEventListener('click', () => {
  $('title-screen').style.display = 'none';
  sim.autoHome = false;
  canvas.focus();
});

// ---- skenario showcase (deterministik, untuk screenshot + headless) ----
function loadScenario(name) {
  if (name === 'kickoff') {
    sim = createSim(SEED); sim.autoHome = true; lastGoalId = null;
    R.setCamMode('kickoff');
  } else if (name === 'play') {
    sim = createSim(SEED); sim.autoHome = true; lastGoalId = null;
    // majukan 24 detik AI vs AI: bola di tengah, duel berjalan
    for (let i = 0; i < 24 * 60; i++) step(sim, DT);
    R.setCamMode('follow');
  } else if (name === 'goal') {
    sim = createSim(SEED); sim.autoHome = true; lastGoalId = null;
    for (let i = 0; i < 18 * 60; i++) step(sim, DT);
    // paksa keluar dari selebrasi bila gol terjadi selama pemanasan
    sim.phase = 'play'; sim.phaseT = 0; sim.goalEvent = null;
    sim.score = [0, 0];
    // susun tembakan: bola meluncur ke gawang GARUDA, kiper jauh dari garis
    const b = sim.ball;
    b.owner = null;
    b.x = 22; b.z = 1.5; b.vx = 17; b.vz = -1.2; b.hopV = 2.4;
    const gk = sim.players.find((p) => p.team === 1 && p.role === 'GK');
    gk.x = 28.5; gk.z = -3.2;
    const fw = sim.players.find((p) => p.team === 0 && p.role === 'FW');
    fw.x = 19; fw.z = 2.5;
    // majukan sampai gol masuk + awal selebrasi
    let guard = 0;
    while (sim.phase !== 'celebrate' && guard++ < 300) step(sim, DT);
    for (let i = 0; i < 45; i++) step(sim, DT);
    R.setCamMode('goal');
  } else if (name === 'fulltime') {
    sim = createSim(SEED); sim.autoHome = true; lastGoalId = null;
    for (let i = 0; i < 40 * 60; i++) step(sim, DT);
    sim.score = [2, 1];
    sim.shots = [9, 6];
    sim.poss = [52, 48];
    sim.scorers = [
      { team: 0, name: 'RIMBA FC', num: 9, clock: 34 },
      { team: 1, name: 'GARUDA FC', num: 10, clock: 71 },
      { team: 0, name: 'RIMBA FC', num: 7, clock: 104 },
    ];
    sim.clock = MATCH_SECONDS - 0.4;
    for (let i = 0; i < 40; i++) step(sim, DT);
    R.setCamMode('fulltime');
  }
  updateHUD();
}

function resize() {
  R.resize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', resize);
resize();

if (SHOT) {
  $('title-screen').style.display = 'none';
  loadScenario(SHOT);
  // kunci kamera showcase: jangan biarkan follow-cam bergerak menjauh
  if (SHOT === 'kickoff') R.setCamMode('kickoff');
}

window.__GAME__ = {
  ready: false,
  reset(seed = 42) {
    sim = createSim(seed); sim.autoHome = true; lastGoalId = null;
    R.setCamMode('follow');
  },
  step(n = 1) { for (let i = 0; i < n; i++) step(sim, DT); updateHUD(); },
  loadScenario,
  getState() { return getState(sim); },
  setAuto(v) { sim.autoHome = !!v; },
  getCalls() { return R.getCalls(); },
  getTris() { return R.getTris(); },
};

requestAnimationFrame(frame);
