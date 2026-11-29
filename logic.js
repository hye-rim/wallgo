'use strict';
// 벽바둑(데블스 플랜 시즌2 감옥 매치, 시즌3 벽바둑 Ⅱ): 7×7 판에 말을 놓고, 내 차례에 말 하나를 움직인 뒤 그 말의 한 면에 벽을 세운다.
// 모든 말이 서로 갈라져(한 영역에 한 사람의 말만 있게) 더는 만날 수 없게 되면 끝나고, 영역의 칸 수가 많은 쪽이 이긴다.
// 규칙·컴퓨터는 화면 없이 여기서 (LOGIC_WG).
const LOGIC_WG = (() => {
  const N = 7, PIECES = 4, MAX_STEPS = 2, TURN_CAP = 300;
  const other = (s) => (s === 'you' ? 'cpu' : 'you');
  const cell = (r, c) => r * N + c, rc = (i) => [Math.floor(i / N), i % N];
  const inGrid = (r, c) => r >= 0 && r < N && c >= 0 && c < N;
  const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  // 칸 사이의 변: 오른쪽 이웃과의 변 = 칸*2, 아래 이웃과의 변 = 칸*2+1 (판 바깥은 늘 벽)
  function edgeId(a, b) { const d = Math.abs(a - b); if (d === 1 && Math.floor(a / N) === Math.floor(b / N)) return Math.min(a, b) * 2; if (d === N) return Math.min(a, b) * 2 + 1; return -1; }
  const NB = Array.from({ length: N * N }, (_, i) => { const [r, c] = rc(i); return DIRS.map(([dr, dc]) => (inGrid(r + dr, c + dc) ? cell(r + dr, c + dc) : -1)); });

  function rng(seed) {
    let t = (seed >>> 0) || 1;
    return () => {
      t = (t + 0x6D2B79F5) | 0;
      let r = Math.imul(t ^ (t >>> 15), 1 | t);
      r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  }

  function newGame(opts = {}) {
    const total = opts.pieces || PIECES;
    return { rand: opts.rand || rng(opts.seed || 1), level: opts.level || 'normal', total, first: opts.first || 'you', phase: 'place', turn: opts.first || 'you', pieces: { you: [], cpu: [] }, walls: new Set(), breaks: { you: 1, cpu: 1 }, turns: 0, over: false, winner: null, score: { you: 0, cpu: 0 }, best: { you: 0, cpu: 0 }, events: [] };
  }
  const occupied = (st) => new Set(st.pieces.you.concat(st.pieces.cpu));

  function place(st, side, c) {
    st.events = [];
    if (st.over || st.phase !== 'place') return { ok: false, why: 'phase' };
    if (st.turn !== side) return { ok: false, why: 'turn' };
    if (!Number.isInteger(c) || c < 0 || c >= N * N || occupied(st).has(c)) return { ok: false, why: 'cell' };
    st.pieces[side].push(c); st.events.push({ t: 'place', side, cell: c });
    if (st.pieces.you.length >= st.total && st.pieces.cpu.length >= st.total) { st.phase = 'play'; st.turn = st.first; ensureMover(st); }
    else if (st.pieces[other(side)].length < st.total) st.turn = other(side);
    return { ok: true };
  }

  // 한 말이 갈 수 있는 곳: 제자리(0칸), 상하좌우로 한 칸 또는 두 칸(방향을 꺾어도 됨), 말이 있는 칸은 지나지 못하고, 벽은 못 넘는다.
  // 벽 부수기가 남아 있으면 길에 있는 벽 하나를 부수고 지나갈 수 있다(breakEdge)
  function moves(st, side) {
    const occ = occupied(st), out = [], seen = new Set();
    for (const from of st.pieces[side]) {
      const walk = (at, steps, brk, visited) => {
        if (steps >= MAX_STEPS) return;
        for (const n of NB[at]) {
          if (n < 0 || occ.has(n) || visited.includes(n)) continue;
          const e = edgeId(at, n), walled = st.walls.has(e);
          if (walled && (brk !== null || st.breaks[side] <= 0)) continue;
          const nb = walled ? e : brk;
          const key = `${from}>${n}:${nb === null ? '' : nb}`;
          if (!seen.has(key)) { seen.add(key); out.push({ from, dest: n, breakEdge: nb }); }
          walk(n, steps + 1, nb, visited.concat([n]));
        }
      };
      walk(from, 0, null, [from]);
      // 0칸 이동(제자리): 움직이지 않고 그 자리에서 벽만 세운다. 세울 면이 있을 때만 (말끼리 막혀 둘 다 못 움직이는 교착을 없앤다)
      if (wallOptions(st, from, null).length) out.push({ from, dest: from, breakEdge: null });
    }
    // 같은 말·같은 도착 칸이면 벽을 안 부수는 길을 쓴다(꼭 필요할 때만 부순다)
    const best = new Map();
    for (const m of out) { const k = `${m.from}>${m.dest}`, cur = best.get(k); if (!cur || (cur.breakEdge !== null && m.breakEdge === null)) best.set(k, m); }
    return [...best.values()];
  }
  // 이동한 칸의 네 면 중 벽을 세울 수 있는 곳(판 바깥과 이미 벽이 있는 면은 안 됨). 부순 벽 자리는 다시 세울 수 있다
  function wallOptions(st, dest, removed) {
    const out = [];
    for (let d = 0; d < 4; d++) { const n = NB[dest][d]; if (n < 0) continue; const e = edgeId(dest, n); if (!st.walls.has(e) || e === removed) out.push({ edge: e, to: n }); }
    return out;
  }

  // 연결된 영역들: 벽으로 막히지 않은 이웃끼리(말은 장애물이 아니다)
  function regions(st) {
    const seen = new Array(N * N).fill(-1), list = [];
    for (let s = 0; s < N * N; s++) {
      if (seen[s] >= 0) continue;
      const id = list.length, cells = [s]; seen[s] = id;
      for (let h = 0; h < cells.length; h++) { const v = cells[h]; for (const n of NB[v]) if (n >= 0 && seen[n] < 0 && !st.walls.has(edgeId(v, n))) { seen[n] = id; cells.push(n); } }
      list.push({ cells, you: 0, cpu: 0 });
    }
    for (const side of ['you', 'cpu']) for (const p of st.pieces[side]) list[seen[p]][side]++;
    return { list, of: seen };
  }
  // 점수: 한 사람의 말만 있는 영역의 칸 수를 합친다(두 사람의 말이 함께 있는 영역은 아직 누구의 것도 아님)
  function tally(st) {
    const { list } = regions(st); const score = { you: 0, cpu: 0 }, best = { you: 0, cpu: 0 }; let contested = false;
    for (const r of list) {
      if (r.you && r.cpu) contested = true;
      else if (r.you) { score.you += r.cells.length; best.you = Math.max(best.you, r.cells.length); } else if (r.cpu) { score.cpu += r.cells.length; best.cpu = Math.max(best.cpu, r.cells.length); }
    }
    return { score, best, contested };
  }

  function legalMoveFor(st, side, a) { return moves(st, side).find((m) => m.from === a.from && m.dest === a.dest && (a.breakEdge ?? null) === m.breakEdge); }
  // 한 턴: { from, dest, breakEdge?, wall: 변 번호 } — 말을 옮기고(필요하면 벽 하나 부수기), 옮긴 칸의 한 면에 벽을 세운다
  function act(st, side, a) {
    st.events = [];
    if (st.over) return { ok: false, why: 'over' };
    if (st.phase !== 'play') return { ok: false, why: 'phase' };
    if (st.turn !== side) return { ok: false, why: 'turn' };
    const m = legalMoveFor(st, side, a); if (!m) return { ok: false, why: 'move' };
    const opts = wallOptions(st, m.dest, m.breakEdge);
    if (opts.length && !opts.some((o) => o.edge === a.wall)) return { ok: false, why: 'wall' };
    st.pieces[side] = st.pieces[side].map((p) => (p === m.from ? m.dest : p));
    if (m.breakEdge !== null) { st.walls.delete(m.breakEdge); st.breaks[side]--; st.events.push({ t: 'break', side, edge: m.breakEdge }); }
    st.events.push({ t: 'move', side, from: m.from, dest: m.dest, path: m.dest });
    if (opts.length) { st.walls.add(a.wall); st.events.push({ t: 'wall', side, edge: a.wall }); }
    st.turns++;
    afterTurn(st, side); return { ok: true };
  }
  function afterTurn(st, side) {
    const t = tally(st); st.score = t.score; st.best = t.best;
    if (!t.contested || st.turns >= TURN_CAP) return end(st, t);
    st.turn = other(side); ensureMover(st);
  }
  function ensureMover(st) {                                              // 움직일 말이 없으면 건너뛰고, 둘 다 없으면 끝
    if (st.over || st.phase !== 'play') return;
    if (moves(st, st.turn).length === 0) { st.events.push({ t: 'pass', side: st.turn }); st.turn = other(st.turn); if (moves(st, st.turn).length === 0) end(st, tally(st)); }
  }
  function end(st, t) {
    st.over = true; st.score = t.score; st.best = t.best;
    st.winner = t.score.you > t.score.cpu ? 'you' : t.score.cpu > t.score.you ? 'cpu' : (t.best.you > t.best.cpu ? 'you' : t.best.cpu > t.best.you ? 'cpu' : null);
    st.events.push({ t: 'over', winner: st.winner });
  }

  // ---------- 컴퓨터 ----------
  // 판의 가치: 내가 상대보다 먼저 닿는 칸 수(보로노이 영역) + 이미 갈라져 확정된 영역의 칸 수
  function voronoi(st, side) {
    const foe = other(side), dist = (srcs) => { const d = new Array(N * N).fill(99); const q = []; for (const s of srcs) { d[s] = 0; q.push(s); } for (let h = 0; h < q.length; h++) { const v = q[h]; for (const n of NB[v]) if (n >= 0 && d[n] === 99 && !st.walls.has(edgeId(v, n))) { d[n] = d[v] + 1; q.push(n); } } return d; };
    const dm = dist(st.pieces[side]), df = dist(st.pieces[foe]); let a = 0, b = 0;
    for (let i = 0; i < N * N; i++) { if (dm[i] < df[i]) a++; else if (df[i] < dm[i]) b++; else if (dm[i] < 99) { a += 0.5; b += 0.5; } }
    return a - b;
  }
  function evaluate(st, side) {
    if (st.over) return st.winner === side ? 1000 : st.winner === null ? 0 : -1000;
    const t = tally(st), foe = other(side);
    return voronoi(st, side) * 1 + (t.score[side] - t.score[foe]) * 1.5;
  }
  function clone(st) { return { ...st, pieces: { you: st.pieces.you.slice(), cpu: st.pieces.cpu.slice() }, walls: new Set(st.walls), breaks: { ...st.breaks }, score: { ...st.score }, best: { ...st.best }, events: [] }; }
  function allActions(st, side) {
    const out = [];
    for (const m of moves(st, side)) { const opts = wallOptions(st, m.dest, m.breakEdge); if (!opts.length) out.push({ ...m, wall: -1 }); else for (const o of opts) out.push({ ...m, wall: o.edge }); }
    return out;
  }
  function choosePlace(st, side) {
    const occ = occupied(st), free = Array.from({ length: N * N }, (_, i) => i).filter((i) => !occ.has(i)), rand = st.rand;
    if (st.level === 'easy') return free[Math.floor(rand() * free.length)];
    // 가운데와 서로 떨어진 칸을 좋아한다
    let best = null; for (const c of free) { const [r, cc] = rc(c); const center = 6 - (Math.abs(r - 3) + Math.abs(cc - 3)); const spread = st.pieces[side].reduce((a, p) => a + Math.abs(rc(p)[0] - r) + Math.abs(rc(p)[1] - cc), 0); const foe = st.pieces[other(side)].reduce((a, p) => a + Math.abs(rc(p)[0] - r) + Math.abs(rc(p)[1] - cc), 0); const v = center * 1.2 + spread * 0.3 - foe * 0.05 + rand() * 1.5; if (!best || v > best.v) best = { c, v }; }
    return best.c;
  }
  function chooseAction(st, side) {
    const acts = allActions(st, side); if (!acts.length) return null; const rand = st.rand;
    if (st.level === 'easy') return acts[Math.floor(rand() * acts.length)];
    const scored = acts.map((a) => { const c = clone(st); act(c, side, a); return { a, v: evaluate(c, side) + rand() * (st.level === 'normal' ? 2.5 : 0.3), c }; }).sort((x, y) => y.v - x.v);
    if (st.level !== 'hard') return scored[0].a;
    let best = null;                                                              // 어려움: 상위 후보마다 상대의 가장 좋은 대응을 보고 고른다
    for (const s of scored.slice(0, 12)) {
      let v = s.v; if (!s.c.over && s.c.turn === other(side)) { let worst = Infinity; for (const r of allActions(s.c, other(side))) { const c2 = clone(s.c); act(c2, other(side), r); const e = evaluate(c2, side); if (e < worst) worst = e; } if (worst !== Infinity) v = worst; }
      if (!best || v > best.v) best = { a: s.a, v };
    }
    return best.a;
  }

  return { N, PIECES, MAX_STEPS, NB, rng, cell, rc, edgeId, newGame, occupied, place, moves, wallOptions, regions, tally, act, allActions, evaluate, choosePlace, chooseAction, other };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = LOGIC_WG;
