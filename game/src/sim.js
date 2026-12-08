// sim.js — simulasi sepak bola 2D murni. Tanpa import THREE.
// Fixed timestep 60 Hz, RNG seeded, deterministik. Render hanya membaca state.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const PITCH = { len: 60, wid: 40, goalHalf: 4, goalDepth: 2.5 };
export const MATCH_SECONDS = 120;

const FORM = [
  // [x, z] relatif ke gawang sendiri (home menyerang +x)
  { role: 'GK', x: -28, z: 0 },
  { role: 'DF', x: -16, z: -9 },
  { role: 'DF', x: -16, z: 9 },
  { role: 'FW', x: -5, z: -6 },
  { role: 'FW', x: -5, z: 6 },
];

export function createSim(seed = 42) {
  const sim = {
    seed, rng: mulberry32(seed),
    time: 0, clock: 0, phase: 'play', phaseT: 0,
    score: [0, 0], shots: [0, 0], poss: [0, 0],
    scorers: [], goalEvent: null, celebTeam: -1,
    ball: { x: 0, z: 0, vx: 0, vz: 0, owner: null, hop: 0, hopV: 0 },
    players: [], input: { mx: 0, mz: 0, shoot: false, sprint: false },
    autoHome: false, controlled: null, thinkT: 0, switchT: 0,
  };
  for (let t = 0; t < 2; t++) {
    for (let i = 0; i < 5; i++) {
      sim.players.push({
        team: t, idx: i, num: i + 1, role: FORM[i].role,
        x: 0, z: 0, vx: 0, vz: 0, fx: t === 0 ? 1 : -1, fz: 0,
        tx: 0, tz: 0, speed: 0, stealT: 0, kickCd: 0, anim: Math.random() * 6,
      });
    }
  }
  kickoff(sim, 0);
  return sim;
}

function placeFormation(sim, kickTeam) {
  for (const p of sim.players) {
    const f = FORM[p.idx];
    const s = p.team === 0 ? 1 : -1;
    p.x = f.x * s; p.z = f.z * s;
    p.vx = 0; p.vz = 0; p.fx = s; p.fz = 0; p.tx = p.x; p.tz = p.z;
  }
  // tim kickoff: satu FW maju ke tengah
  const fw = sim.players.find((p) => p.team === kickTeam && p.role === 'FW');
  fw.x = -1.2 * (kickTeam === 0 ? 1 : -1); fw.z = -1.5;
  const fw2 = sim.players.find((p) => p.team === kickTeam && p.role === 'FW' && p !== fw);
  fw2.x = -1.2 * (kickTeam === 0 ? 1 : -1); fw2.z = 1.5;
}

export function kickoff(sim, kickTeam) {
  placeFormation(sim, kickTeam);
  sim.ball.x = 0; sim.ball.z = 0; sim.ball.vx = 0; sim.ball.vz = 0;
  sim.ball.hop = 0; sim.ball.hopV = 0;
  sim.ball.owner = sim.players.find((p) => p.team === kickTeam && p.role === 'FW');
  sim.phase = 'play'; sim.phaseT = 0; sim.goalEvent = null;
}

function goalX(team) { return team === 0 ? 30 : -30; } // gawang yang diserang tim `team`
function ownGoalX(team) { return team === 0 ? -30 : 30; }

function dist(ax, az, bx, bz) { return Math.hypot(ax - bx, az - bz); }

function shootBall(sim, p, power) {
  const gx = goalX(p.team);
  const gz = (sim.rng() * 2 - 1) * 2.6;
  const dx = gx - sim.ball.x, dz = gz - sim.ball.z;
  const d = Math.hypot(dx, dz) || 1;
  sim.ball.vx = (dx / d) * power; sim.ball.vz = (dz / d) * power;
  sim.ball.hopV = 2.2 + sim.rng() * 1.2;
  sim.ball.owner = null;
  sim.shots[p.team]++;
  p.kickCd = 0.6;
}

function passBall(sim, p, target) {
  const dx = target.x - sim.ball.x, dz = target.z - sim.ball.z;
  const d = Math.hypot(dx, dz) || 1;
  const power = Math.min(15, 7 + d * 0.45);
  sim.ball.vx = (dx / d) * power; sim.ball.vz = (dz / d) * power;
  sim.ball.hopV = 1.2;
  sim.ball.owner = null;
  p.kickCd = 0.5;
}

function nearestOutfield(sim, team, x, z) {
  let best = null, bd = 1e9;
  for (const p of sim.players) {
    if (p.team !== team || p.role === 'GK') continue;
    const d = dist(p.x, p.z, x, z);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

function think(sim) {
  const b = sim.ball;
  const owner = b.owner;
  for (const p of sim.players) {
    const atk = p.team === 0 ? 1 : -1; // arah serang
    const gx = goalX(p.team);
    const hasBall = owner === p;
    if (p.role === 'GK') {
      const ogx = ownGoalX(p.team);
      // jaga garis gawang, ikuti z bola
      p.tx = ogx - atk * 2.2;
      p.tz = Math.max(-3.4, Math.min(3.4, b.z * 0.55));
      // bola lepas dekat gawang -> sapu
      if (!owner && dist(p.x, p.z, b.x, b.z) < 7 && Math.abs(b.x - ogx) < 9) {
        p.tx = b.x; p.tz = b.z;
      }
      continue;
    }
    if (hasBall) {
      const dGoal = dist(b.x, b.z, gx, 0);
      if (dGoal < 14) { p.tx = gx; p.tz = 0; }
      else { p.tx = b.x + atk * 6; p.tz = b.z * 0.7; }
      continue;
    }
    if (owner && owner.team === p.team) {
      // dukung: maju ke ruang kosong sisi serangan
      const f = FORM[p.idx];
      p.tx = f.x * atk * -1 + atk * 10;
      p.tz = f.z + (b.z * 0.25);
      continue;
    }
    if (owner && owner.team !== p.team) {
      // bertahan: yang terdekat kejar pembawa bola, lainnya tutup jalur ke gawang
      const chaser = nearestOutfield(sim, p.team, owner.x, owner.z);
      if (chaser === p) { p.tx = owner.x; p.tz = owner.z; }
      else {
        const ogx = ownGoalX(p.team);
        p.tx = ogx - atk * 7 + (b.x - ogx) * 0.25;
        p.tz = b.z * 0.5 + FORM[p.idx].z * 0.4;
      }
      continue;
    }
    // bola lepas: 2 terdekat kejar
    const d = dist(p.x, p.z, b.x, b.z);
    let rank = 0;
    for (const q of sim.players) {
      if (q.team === p.team && q.role !== 'GK' && dist(q.x, q.z, b.x, b.z) < d) rank++;
    }
    if (rank < 2) { p.tx = b.x; p.tz = b.z; }
    else {
      const f = FORM[p.idx];
      p.tx = f.x * (p.team === 0 ? 1 : -1) + atk * 4;
      p.tz = f.z;
    }
  }
}

function stepPlayer(sim, p, dt) {
  const b = sim.ball;
  let mx = 0, mz = 0, maxSp = 7;
  const isControlled = sim.controlled === p && !sim.autoHome && p.team === 0 && sim.phase === 'play';
  if (isControlled) {
    mx = sim.input.mx; mz = sim.input.mz;
    maxSp = sim.input.sprint ? 9.6 : 7.2;
    if (b.owner === p) maxSp *= 0.86; // dribel lebih pelan
  } else {
    const dx = p.tx - p.x, dz = p.tz - p.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.4) { mx = dx / d; mz = dz / d; }
    maxSp = p.role === 'GK' ? 6.4 : 7.0;
    if (b.owner === p) maxSp = 6.4;
  }
  const accel = 26;
  p.vx += mx * accel * dt; p.vz += mz * accel * dt;
  const sp = Math.hypot(p.vx, p.vz);
  if (sp > maxSp) { p.vx *= maxSp / sp; p.vz *= maxSp / sp; }
  if (mx === 0 && mz === 0) { p.vx *= Math.pow(0.02, dt); p.vz *= Math.pow(0.02, dt); }
  p.x += p.vx * dt; p.z += p.vz * dt;
  p.x = Math.max(-31.5, Math.min(31.5, p.x));
  p.z = Math.max(-21.5, Math.min(21.5, p.z));
  p.speed = Math.hypot(p.vx, p.vz);
  if (p.speed > 0.6) { p.fx = p.vx / p.speed; p.fz = p.vz / p.speed; }
  p.anim += dt * (2 + p.speed * 1.6);
  if (p.kickCd > 0) p.kickCd -= dt;
  if (p.stealT > 0) p.stealT -= dt;

  // tendang / oper / tembak
  if (b.owner === p && p.kickCd <= 0) {
    const dGoal = dist(b.x, b.z, goalX(p.team), 0);
    if (isControlled) {
      if (sim.input.shoot) { shootBall(sim, p, 19); sim.input.shoot = false; }
    } else if (dGoal < 14) {
      shootBall(sim, p, 16 + sim.rng() * 4);
    } else {
      // oper bila ada bek menempel
      let press = null, pd = 1e9;
      for (const q of sim.players) {
        if (q.team !== p.team) {
          const d = dist(q.x, q.z, p.x, p.z);
          if (d < pd) { pd = d; press = q; }
        }
      }
      if (press && pd < 2.6) {
        let mate = null, md = 1e9;
        for (const q of sim.players) {
          if (q.team === p.team && q !== p && q.role !== 'GK') {
            const ahead = (q.x - p.x) * (p.team === 0 ? 1 : -1);
            const d = dist(q.x, q.z, p.x, p.z);
            if (ahead > -2 && d < md) { md = d; mate = q; }
          }
        }
        if (mate) passBall(sim, p, mate);
      }
    }
  }
  // rebut bola dari pembawa
  if (b.owner && b.owner.team !== p.team && p.stealT <= 0) {
    if (dist(p.x, p.z, b.owner.x, b.owner.z) < 1.05 && sim.rng() < dt * 1.6) {
      b.owner = p; p.stealT = 0.8; p.kickCd = 0.25;
    }
  }
}

export function step(sim, dt) {
  sim.time += dt;
  if (sim.phase === 'fulltime') return;
  // jam terus jalan, termasuk saat selebrasi gol (seperti pertandingan beneran)
  sim.clock += dt;
  if (sim.clock >= MATCH_SECONDS) {
    sim.clock = MATCH_SECONDS; sim.phase = 'fulltime'; sim.phaseT = 0;
    sim.ball.vx = 0; sim.ball.vz = 0;
    return;
  }
  if (sim.phase === 'celebrate') {
    sim.phaseT += dt;
    // bola tetap meluncur pelan di jaring
    const b = sim.ball;
    b.x += b.vx * dt; b.z += b.vz * dt;
    b.vx *= Math.pow(0.05, dt); b.vz *= Math.pow(0.05, dt);
    if (sim.phaseT > 3.6) kickoff(sim, sim.celebTeam === 0 ? 1 : 0);
    return;
  }
  sim.thinkT += dt;
  if (sim.thinkT > 0.15) { sim.thinkT = 0; think(sim); }
  sim.switchT += dt;
  if (sim.switchT > 0.25) {
    sim.switchT = 0;
    sim.controlled = nearestOutfield(sim, 0, sim.ball.x, sim.ball.z);
  }
  const b = sim.ball;
  // ganti kontrol manusia -> tembak bila dekat bola lepas
  const ctrl = sim.controlled;
  if (ctrl && !sim.autoHome && !b.owner && sim.input.shoot) {
    if (dist(ctrl.x, ctrl.z, b.x, b.z) < 1.7 && ctrl.kickCd <= 0) {
      shootBall(sim, ctrl, 19); sim.input.shoot = false;
    }
  }
  for (const p of sim.players) stepPlayer(sim, p, dt);

  // bola
  if (b.owner) {
    const o = b.owner;
    b.x = o.x + o.fx * 0.95; b.z = o.z + o.fz * 0.95;
    b.vx = 0; b.vz = 0;
    if (b.hop > 0) { b.hop = Math.max(0, b.hop - dt * 2); }
    sim.poss[o.team] += dt;
  } else {
    b.x += b.vx * dt; b.z += b.vz * dt;
    const fr = Math.exp(-1.05 * dt);
    b.vx *= fr; b.vz *= fr;
    if (Math.hypot(b.vx, b.vz) < 0.15) { b.vx = 0; b.vz = 0; }
    // hop visual (bola melambung sesaat setelah tendangan keras)
    if (b.hopV > 0 || b.hop > 0) {
      b.hopV -= 9.8 * dt * 0.9;
      b.hop += b.hopV * dt;
      if (b.hop <= 0) { b.hop = 0; b.hopV = 0; }
    }
    // dinding samping memantul
    if (b.z > 20) { b.z = 20; b.vz = -Math.abs(b.vz) * 0.55; }
    if (b.z < -20) { b.z = -20; b.vz = Math.abs(b.vz) * 0.55; }
    // garis gawang
    if (b.x > 30) {
      if (Math.abs(b.z) < PITCH.goalHalf) {
        goalScored(sim, 0);
      } else { b.x = 30; b.vx = -Math.abs(b.vx) * 0.5; }
    }
    if (b.x < -30) {
      if (Math.abs(b.z) < PITCH.goalHalf) {
        goalScored(sim, 1);
      } else { b.x = -30; b.vx = Math.abs(b.vx) * 0.5; }
    }
    // rebut bola lepas
    if (Math.hypot(b.vx, b.vz) < 9) {
      for (const p of sim.players) {
        if (p.kickCd <= 0 && dist(p.x, p.z, b.x, b.z) < 1.0) {
          b.owner = p; p.kickCd = 0.2; break;
        }
      }
    }
    // penyelamatan kiper: bola keras menuju gawang, kiper dekat jalur -> tepisan
    const spd = Math.hypot(b.vx, b.vz);
    if (spd > 6) {
      for (const gk of sim.players) {
        if (gk.role !== 'GK' || gk.kickCd > 0) continue;
        const gx = ownGoalX(gk.team);
        const headingGoal = (b.vx * (gx - b.x)) > 0;
        if (!headingGoal) continue;
        if (dist(gk.x, gk.z, b.x, b.z) < 2.3 && Math.abs(b.x - gx) < 9) {
          const d = dist(gk.x, gk.z, b.x, b.z) || 1;
          b.vx = ((b.x - gk.x) / d) * 9 + (sim.rng() - 0.5) * 6;
          b.vz = ((b.z - gk.z) / d) * 9 + (sim.rng() - 0.5) * 8;
          b.hopV = 3;
          gk.kickCd = 1.0;
          break;
        }
      }
    }
  }
}

function goalScored(sim, team) {
  sim.score[team]++;
  sim.celebTeam = team;
  sim.phase = 'celebrate'; sim.phaseT = 0;
  const names = ['RIMBA FC', 'GARUDA FC'];
  const scorer = sim.ball.owner;
  sim.scorers.push({ team, name: names[team], num: scorer ? scorer.num : 9, clock: sim.clock });
  sim.goalEvent = { team, t: sim.time };
  sim.ball.vx *= 0.25; sim.ball.vz *= 0.25;
}

export function getState(sim) {
  return {
    phase: sim.phase, clock: sim.clock, score: [...sim.score],
    shots: [...sim.shots], poss: [...sim.poss], scorers: sim.scorers.map((s) => ({ ...s })),
    ball: { x: sim.ball.x, z: sim.ball.z, vx: sim.ball.vx, vz: sim.ball.vz, hop: sim.ball.hop, owner: sim.ball.owner ? sim.ball.owner.team * 10 + sim.ball.owner.idx : -1 },
    players: sim.players.map((p) => ({
      team: p.team, idx: p.idx, num: p.num, role: p.role,
      x: p.x, z: p.z, fx: p.fx, fz: p.fz, speed: p.speed, anim: p.anim,
      controlled: sim.controlled === p,
    })),
    goalEvent: sim.goalEvent,
  };
}
