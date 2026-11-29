'use strict';
// 오락실 튜토리얼이 '진짜로 일어난 일'을 알아채는 신호 (arcade/public/tutorial.js 가 듣는다. 튜토리얼이 아니면 아무도 안 듣는다)
const tutorialSignal = (type) => window.dispatchEvent(new CustomEvent('arcade:tutorial', { detail: { type } }));

// 벽바둑: 화면·입력·소리. 규칙과 컴퓨터는 logic.js (LOGIC_WG)
(() => {
const L = LOGIC_WG;
const $ = (id) => document.getElementById(id);
const TUT = /[?&]tutorial=1/.test(location.search);
const REC_KEY = 'wallgoRec', WINS_KEY = 'wallgoWins', MUTE_KEY = 'wallgoMuted';
const LEVELS = [{ id: 'easy', name: '쉬움', desc: '아무렇게나 둬요' }, { id: 'normal', name: '보통', desc: '영역을 계산해요' }, { id: 'hard', name: '어려움', desc: '상대의 대응까지 내다봐요' }];

const store = {
  get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} },
};
let rec = (() => { try { const o = JSON.parse(store.get(REC_KEY) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (_) { return {}; } })();
let muted = store.get(MUTE_KEY) === '1';
const saveRec = () => { store.set(REC_KEY, JSON.stringify(rec)); store.set(WINS_KEY, String(Object.values(rec).reduce((a, r) => a + (r.w || 0), 0))); };

// ---------- 소리 ----------
let audio = null;
function tone(freq, dur, type = 'sine', vol = 0.08, slide = 0) {
  if (muted) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const t = audio.currentTime, o = audio.createOscillator(), g = audio.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + dur);
  } catch (_) {}
}
const seq = (notes, step, type = 'triangle', vol = 0.09) => notes.forEach((f, i) => setTimeout(() => tone(f, step * 0.0009, type, vol), i * step));
const sfx = { place: () => tone(420, 0.06, 'triangle', 0.07), select: () => tone(600, 0.04, 'triangle', 0.06), move: () => tone(300, 0.1, 'triangle', 0.07, 200), wall: () => tone(150, 0.1, 'square', 0.07), brk: () => seq([200, 120], 70, 'sawtooth', 0.08), win: () => seq([523, 659, 784, 1047, 1319], 100, 'triangle', 0.1), lose: () => seq([392, 330, 262, 196], 140, 'sawtooth', 0.06) };

// ---------- 상태 ----------
let st = null, level = 'normal', mode = 'title', selected = null, pending = null, busy = false, timers = [], lastMove = null, clock = 0, acts = [];
const later = (fn, ms) => { const t = setTimeout(fn, ms); timers.push(t); };
const clearTimers = () => { timers.forEach(clearTimeout); timers = []; };
const cvs = $('board'), ctx = cvs.getContext('2d');
let S = 300, M = 14, CS = 40;

function startGame(lv) {
  clearTimers(); level = lv; mode = 'play'; selected = null; pending = null; busy = false; lastMove = null;
  st = L.newGame({ seed: TUT ? 5 : (Date.now() % 99991) + 1, level: TUT ? 'easy' : lv, first: TUT ? 'you' : (Math.random() < 0.5 ? 'you' : 'cpu'), pieces: TUT ? 2 : L.PIECES });
  $('overlay').classList.add('hidden'); layout(); render(); next();
}

// ---------- 그리기 ----------
function layout() {
  const r = $('boardBox').getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
  S = Math.max(220, Math.floor(r.width - 8)); M = Math.round(S * 0.04); CS = (S - 2 * M) / L.N;
  cvs.width = Math.round(S * dpr); cvs.height = Math.round(S * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
addEventListener('resize', layout);
const cx = (i) => M + (i % L.N) * CS + CS / 2, cy = (i) => M + Math.floor(i / L.N) * CS + CS / 2;
function edgeSeg(e) { const a = e >> 1, [r, c] = L.rc(a); if (e & 1) return [M + c * CS, M + (r + 1) * CS, M + (c + 1) * CS, M + (r + 1) * CS]; return [M + (c + 1) * CS, M + r * CS, M + (c + 1) * CS, M + (r + 1) * CS]; }
function drawSeg(e, color, w) { const [x1, y1, x2, y2] = edgeSeg(e); ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
function draw() {
  clock += 1 / 60; ctx.clearRect(0, 0, S, S);
  if (!st) return;
  // 영역 색(한 사람의 말만 있는 영역)
  const { list } = L.regions(st);
  for (const r of list) { if (!(r.you || r.cpu) || (r.you && r.cpu)) continue; ctx.fillStyle = r.you ? 'rgba(47,123,255,.22)' : 'rgba(229,72,77,.22)'; for (const i of r.cells) ctx.fillRect(M + (i % L.N) * CS, M + Math.floor(i / L.N) * CS, CS, CS); }
  // 격자
  ctx.strokeStyle = 'rgba(80,55,25,.35)'; ctx.lineWidth = 1;
  for (let k = 0; k <= L.N; k++) { ctx.beginPath(); ctx.moveTo(M + k * CS, M); ctx.lineTo(M + k * CS, M + L.N * CS); ctx.moveTo(M, M + k * CS); ctx.lineTo(M + L.N * CS, M + k * CS); ctx.stroke(); }
  ctx.strokeStyle = '#5b3a1a'; ctx.lineWidth = 5; ctx.strokeRect(M, M, L.N * CS, L.N * CS);
  // 이동 후보
  if (mode === 'play' && selected !== null && !pending) for (const m of L.moves(st, 'you').filter((x) => x.from === selected && x.dest !== selected)) { ctx.beginPath(); ctx.arc(cx(m.dest), cy(m.dest), CS * 0.2, 0, Math.PI * 2); ctx.fillStyle = m.breakEdge !== null ? 'rgba(255,150,40,.95)' : 'rgba(63,191,90,.9)'; ctx.fill(); }
  if (mode === 'setup' || (st.phase === 'place' && st.turn === 'you' && !busy)) { const occ = L.occupied(st); for (let i = 0; i < L.N * L.N; i++) if (!occ.has(i)) { ctx.beginPath(); ctx.arc(cx(i), cy(i), CS * 0.1, 0, Math.PI * 2); ctx.fillStyle = 'rgba(63,191,90,.55)'; ctx.fill(); } }
  // 벽
  for (const e of st.walls) drawSeg(e, '#5b3a1a', Math.max(5, CS * 0.14));
  if (pending) { const o = L.wallOptions(st, pending.dest, pending.breakEdge); for (const w of o) drawSeg(w.edge, `rgba(255,95,162,${0.6 + 0.4 * Math.sin(clock * 8)})`, Math.max(7, CS * 0.18)); if (pending.breakEdge !== null) drawSeg(pending.breakEdge, 'rgba(255,150,40,.9)', Math.max(4, CS * 0.1)); }
  // 말
  for (const side of ['you', 'cpu']) for (const p of st.pieces[side]) {
    let at = p; if (pending && side === 'you' && p === pending.from) at = pending.dest;
    const x = cx(at), y = cy(at); ctx.beginPath(); ctx.arc(x, y + 2, CS * 0.36, 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fill();
    ctx.beginPath(); ctx.arc(x, y, CS * 0.36, 0, Math.PI * 2); ctx.fillStyle = side === 'you' ? '#2f7bff' : '#e5484d'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = selected === p ? '#ffd23f' : '#2b1d52'; ctx.stroke();
    ctx.beginPath(); ctx.arc(x - CS * 0.1, y - CS * 0.1, CS * 0.1, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fill();
  }
  if (lastMove && lastMove.t > 0) { ctx.setLineDash([5, 5]); ctx.strokeStyle = 'rgba(40,20,0,.55)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(cx(lastMove.from), cy(lastMove.from)); ctx.lineTo(cx(lastMove.dest), cy(lastMove.dest)); ctx.stroke(); ctx.setLineDash([]); lastMove.t -= 1 / 60; }
}
function loop() { draw(); requestAnimationFrame(loop); }
function render() {
  if (!st) return;
  const t = L.tally(st); $('myArea').textContent = t.score.you; $('cpuArea').textContent = t.score.cpu; $('brk').textContent = `나 ${st.breaks.you} · 컴 ${st.breaks.cpu}`;
  $('cancelBtn').disabled = !(selected !== null || pending);
}
function setMsg(t) { $('msg').textContent = t; }

// ---------- 흐름 ----------
function next() {
  if (!st || st.over) return;
  if (st.turn === 'cpu') { busy = true; setMsg('컴퓨터가 생각하는 중...'); render(); later(cpuTurn, 650); return; }
  busy = false; render();
  if (st.phase === 'place') setMsg(`내 말을 놓아요 (${st.pieces.you.length}/${st.total}) — 아무 빈 칸이나 눌러요`);
  else setMsg('내 말을 눌러 고르고, 0~2칸 이동할 곳을 눌러요(제자리는 말을 한 번 더). 그다음 말 곁에 벽을 하나 세워요');
}
function cpuTurn() {
  if (!st || st.over) return;
  if (st.phase === 'place') { L.place(st, 'cpu', L.choosePlace(st, 'cpu')); sfx.place(); busy = false; render(); return afterAct(); }
  const a = L.chooseAction(st, 'cpu'); if (!a) return;
  const r = L.act(st, 'cpu', a); if (!r.ok) return;
  lastMove = { from: a.from, dest: a.dest, t: 1.6 }; handleEvents(); busy = false; render(); afterAct();
}
function handleEvents() { for (const e of st.events) { if (e.t === 'move') sfx.move(); if (e.t === 'wall') { sfx.wall(); if (e.side === 'you') tutorialSignal('wall'); } if (e.t === 'break') sfx.brk(); if (e.t === 'pass') setMsg(e.side === 'you' ? '내 말이 움직일 수 없어서 건너뛰어요' : '컴퓨터가 움직일 수 없어서 건너뛰어요'); } }
function afterAct() { if (st.over) return finish(); later(next, 500); }

// ---------- 입력 ----------
function segDist(px, py, [x1, y1, x2, y2]) { const dx = x2 - x1, dy = y2 - y1, t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy))); return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy)); }
function cellAt(px, py) { const c = Math.floor((px - M) / CS), r = Math.floor((py - M) / CS); return r >= 0 && r < L.N && c >= 0 && c < L.N ? L.cell(r, c) : -1; }
cvs.addEventListener('click', (e) => {
  if (!st || st.over || busy || st.turn !== 'you' || mode !== 'play') return;
  const rect = cvs.getBoundingClientRect(), px = (e.clientX - rect.left) * (S / rect.width), py = (e.clientY - rect.top) * (S / rect.height), i = cellAt(px, py);
  if (st.phase === 'place') { if (i >= 0 && L.place(st, 'you', i).ok) { sfx.place(); tutorialSignal('place'); render(); afterAct(); } return; }
  if (pending) {                                                                       // 벽 세울 면 고르기: 누른 곳에서 가장 가까운 후보 변(선분까지 거리)
    const opts = L.wallOptions(st, pending.dest, pending.breakEdge);
    const ds = opts.map((w) => ({ w, d: segDist(px, py, edgeSeg(w.edge)) })).sort((a, b) => a.d - b.d);
    // 너무 멀거나(말 곁이 아님), 칸 한가운데라 어느 면인지 모호하면 세우지 않고 안내한다
    const best = ds.length && ds[0].d < CS * 0.6 && !(ds[1] && ds[1].d - ds[0].d < CS * 0.12) ? ds[0].w : null;
    if (!best) { setMsg(ds.length && ds[0].d < CS * 0.6 ? '어느 면인지 모르겠어요. 분홍색 선 가까이를 눌러요' : '벽은 방금 옮긴 말 곁의 분홍색 면에만 세울 수 있어요'); sfx.select(); return; }
    { const p = pending; pending = null; selected = null; const r = L.act(st, 'you', { from: p.from, dest: p.dest, breakEdge: p.breakEdge, wall: best.edge }); if (r.ok) { lastMove = { from: p.from, dest: p.dest, t: 1.2 }; handleEvents(); tutorialSignal('move'); render(); afterAct(); } }
    return;
  }
  if (i < 0) return;
  // 고른 말을 한 번 더 누르면 제자리(0칸 이동). 제자리에서 세울 벽이 없으면 선택을 푼다
  if (st.pieces.you.includes(i) && !(selected === i && L.moves(st, 'you').some((x) => x.from === i && x.dest === i))) { selected = selected === i ? null : i; sfx.select(); if (selected !== null) { tutorialSignal('select'); setMsg('초록 점으로 옮기거나, 이 말을 한 번 더 누르면 제자리에서 벽만 세워요'); } render(); return; }
  if (selected !== null) {
    const m = L.moves(st, 'you').find((x) => x.from === selected && x.dest === i);
    if (m) {
      const opts = L.wallOptions(st, m.dest, m.breakEdge);
      if (!opts.length) { selected = null; const r = L.act(st, 'you', { from: m.from, dest: m.dest, breakEdge: m.breakEdge, wall: -1 }); if (r.ok) { handleEvents(); render(); afterAct(); } return; }
      pending = { from: m.from, dest: m.dest, breakEdge: m.breakEdge }; setMsg(m.dest === m.from ? '제자리! 말 곁에 세울 벽을 눌러요 (분홍색 면)' : m.breakEdge !== null ? '벽을 부수고 이동! 이제 말 곁에 세울 벽을 눌러요 (분홍색 면)' : '말 곁에 세울 벽을 눌러요 (분홍색 면)'); sfx.move(); render();
    }
  }
});
$('cancelBtn').onclick = () => { selected = null; pending = null; render(); next(); };
addEventListener('keydown', (e) => { const k = e.key.toLowerCase(); if (k === 'm') toggleMute(); else if (k === 'escape') $('cancelBtn').click(); });
function toggleMute() { muted = !muted; store.set(MUTE_KEY, muted ? '1' : '0'); $('muteBtn').textContent = muted ? '🔇' : '🔊'; }
$('muteBtn').onclick = toggleMute; $('muteBtn').textContent = muted ? '🔇' : '🔊';

// ---------- 끝 / 처음 화면 ----------
function showOverlay(html) { const o = $('overlay'); o.innerHTML = html; o.classList.remove('hidden'); }
function finish() {
  busy = true; mode = 'over'; render(); const won = st.winner === 'you', draw = st.winner === null, r = rec[level] || (rec[level] = { w: 0, l: 0, d: 0 });
  if (!TUT) { if (won) r.w++; else if (draw) r.d = (r.d || 0) + 1; else r.l++; saveRec(); }
  (won ? sfx.win : sfx.lose)(); tutorialSignal('over'); setMsg(draw ? '무승부' : won ? '이겼어요!' : '졌어요…');
  later(() => {
    showOverlay(`<h2>${draw ? '무승부' : won ? '이겼어요! 🎉' : '졌어요…'}</h2><p>모든 말이 갈라져서 끝났어요.</p><dl class="stats"><dt>영역 칸 수</dt><dd>나 ${st.score.you} · 컴퓨터 ${st.score.cpu}</dd><dt>가장 큰 영역</dt><dd>나 ${st.best.you} · 컴퓨터 ${st.best.cpu}</dd><dt>걸린 턴</dt><dd>${st.turns}번</dd>${!TUT ? `<dt>${LEVELS.find((l) => l.id === level).name} 전적</dt><dd>${r.w}승 ${r.l}패${r.d ? ` ${r.d}무` : ''}</dd>` : ''}</dl><div class="col"><button id="b1">${TUT ? '확인' : '한 판 더'}</button>${TUT ? '' : '<button class="sub" id="b2">난이도 고르기</button>'}</div>`);
    $('b1').onclick = () => (TUT ? showTitle() : startGame(level)); if ($('b2')) $('b2').onclick = showTitle;
  }, 900);
}
function showTitle() {
  clearTimers(); mode = 'title'; busy = true;
  const rules = `<p>7×7 판에서 <b>말 4개씩</b>(연습은 2개)을 번갈아 아무 빈 칸에 놓아요. 내 차례에 <b>말 하나를 0~2칸</b>(상하좌우, 꺾어도 돼요, 다른 말은 못 지나가요, 제자리는 고른 말을 한 번 더) 움직이고, 그 말의 <b>한 면에 벽을 세워요</b>. 벽은 못 넘지만 <b>한 번</b>은 벽을 부수고 지나갈 수 있어요.<br>모든 말이 <b>벽으로 갈라져 한 영역에 한 사람의 말만</b> 남으면 끝나고, <b>영역의 칸 수가 많은 쪽</b>이 이겨요(같으면 가장 큰 영역).</p>`;
  if (TUT) { showOverlay(`<h1>벽바둑 🧱</h1>${rules}<div class="col"><button id="b1">시작하기</button></div>`); $('b1').onclick = () => startGame('easy'); return; }
  const rows = LEVELS.map((l) => { const r = rec[l.id] || {}; return `<button data-lv="${l.id}">${l.name}<small>${l.desc}${r.w || r.l ? ` · ${r.w || 0}승 ${r.l || 0}패` : ''}</small></button>`; }).join('');
  showOverlay(`<h1>벽바둑 🧱</h1>${rules}<div class="col">${rows}</div>`);
  for (const b of document.querySelectorAll('#overlay [data-lv]')) b.onclick = () => startGame(b.dataset.lv);
}

st = L.newGame({ seed: 1 }); layout(); render(); showTitle(); requestAnimationFrame(loop);
/* @test-hooks:start */
window.__wg = { get st() { return st; }, get busy() { return busy; }, get mode() { return mode; }, get selected() { return selected; }, get pending() { return pending; }, startGame, cellCenter: (i) => [cx(i), cy(i)], get geo() { return { S, M, CS }; }, edgeMid: (e) => { const [x1, y1, x2, y2] = edgeSeg(e); return [(x1 + x2) / 2, (y1 + y2) / 2]; } };
/* @test-hooks:end */
})();
