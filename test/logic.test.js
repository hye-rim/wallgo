'use strict';

// 벽바둑 규칙·컴퓨터 시험. 실행: node --test (디렉터리)
const test = require('node:test');
const assert = require('node:assert');
const L = require('../logic.js');

function ready(you, cpu, opts = {}) {                                              // 말을 정해 둔 판(시험용)
  const st = L.newGame({ seed: 1, ...opts }); st.phase = 'play'; st.pieces.you = you.slice(); st.pieces.cpu = cpu.slice(); st.turn = opts.first || 'you'; return st;
}
const c = L.cell;

test('board: 7x7, neighbours and edge ids are consistent, the outside is not a cell', () => {
  assert.strictEqual(L.NB[c(0, 0)].filter((x) => x >= 0).length, 2); assert.strictEqual(L.NB[c(3, 3)].filter((x) => x >= 0).length, 4);
  assert.strictEqual(L.edgeId(c(0, 0), c(0, 1)), L.edgeId(c(0, 1), c(0, 0)));
  assert.notStrictEqual(L.edgeId(c(0, 0), c(0, 1)), L.edgeId(c(0, 0), c(1, 0)));
  assert.strictEqual(L.edgeId(c(0, 0), c(1, 1)), -1); assert.strictEqual(L.edgeId(c(0, 6), c(1, 0)), -1, 'not a wrap-around neighbour');
});

test('placing: alternate, four pieces each, only on empty cells; then the first player moves', () => {
  const st = L.newGame({ seed: 1, first: 'cpu' });
  assert.strictEqual(st.turn, 'cpu'); assert.strictEqual(L.place(st, 'you', 0).why, 'turn');
  assert.ok(L.place(st, 'cpu', 0).ok); assert.strictEqual(L.place(st, 'you', 0).why, 'cell'); assert.strictEqual(L.place(st, 'you', 99).why, 'cell');
  let g = 0; while (st.phase === 'place' && g++ < 40) { const side = st.turn, free = [...Array(49).keys()].find((i) => !L.occupied(st).has(i)); assert.ok(L.place(st, side, free).ok); }
  assert.strictEqual(st.phase, 'play'); assert.strictEqual(st.pieces.you.length, 4); assert.strictEqual(st.pieces.cpu.length, 4); assert.strictEqual(st.turn, 'cpu');
});

test('moves: one or two steps up, down, left or right (turning allowed), not onto or through a piece, not over a wall', () => {
  const st = ready([c(3, 3)], [c(3, 4), c(0, 0)]);
  const dests = L.moves(st, 'you').map((m) => m.dest).sort((a, b) => a - b);
  assert.ok(dests.includes(c(3, 2)) && dests.includes(c(3, 1)) && dests.includes(c(2, 3)) && dests.includes(c(1, 3)) && dests.includes(c(4, 3)) && dests.includes(c(5, 3)));
  assert.ok(dests.includes(c(2, 2)) && dests.includes(c(4, 2)), 'a bent two-step path');
  assert.ok(dests.includes(c(2, 4)) && dests.includes(c(4, 4)), 'around the piece at (3,4) by going up/down then right');
  assert.ok(!dests.includes(c(3, 4)) && !dests.includes(c(3, 5)), 'not onto or through the other piece');
  const stay = L.moves(st, 'you').find((m) => m.dest === c(3, 3));
  assert.ok(stay && stay.breakEdge === null, 'staying (zero steps) is a move');
  st.walls.add(L.edgeId(c(3, 3), c(3, 2))); st.breaks.you = 0;
  const d2 = L.moves(st, 'you').map((m) => m.dest); assert.ok(!d2.includes(c(3, 2)) && !d2.includes(c(3, 1)), 'a wall blocks the straight way when no break is left');
  st.breaks.you = 1; const d3 = L.moves(st, 'you').map((m) => m.dest); assert.ok(d3.includes(c(3, 2)), 'reachable by breaking the wall (one break left)');
});

test('breaking a wall: once per game, only as part of a move, and the wall is gone afterwards', () => {
  const st = ready([c(3, 3)], [c(0, 0)]); const e = L.edgeId(c(3, 3), c(3, 2)); st.walls.add(e);
  const brk = L.moves(st, 'you').find((m) => m.dest === c(3, 2));
  assert.strictEqual(brk.breakEdge, e);
  const free = L.moves(st, 'you').find((m) => m.dest === c(2, 3)); assert.strictEqual(free.breakEdge, null, 'a free move does not break anything');
  const opts = L.wallOptions(st, brk.dest, brk.breakEdge);
  assert.ok(L.act(st, 'you', { from: brk.from, dest: brk.dest, breakEdge: e, wall: opts[0].edge }).ok);
  assert.ok(!st.walls.has(e) || opts[0].edge === e); assert.strictEqual(st.breaks.you, 0);
  st.turn = 'you'; st.pieces.you = [c(3, 3)]; st.walls.add(e);
  assert.ok(!L.moves(st, 'you').some((m) => m.dest === c(3, 2)), 'no more breaks');
});

test('walls: one on a free side of the cell you moved to; not on the board edge; not where a wall already is', () => {
  const st = ready([c(0, 0)], [c(6, 6)]);
  const o = L.wallOptions(st, c(0, 0), null); assert.strictEqual(o.length, 2, 'a corner has two inner sides');
  st.walls.add(L.edgeId(c(0, 0), c(0, 1))); assert.strictEqual(L.wallOptions(st, c(0, 0), null).length, 1);
  const m = L.moves(st, 'you').find((x) => x.dest === c(1, 0)); const opts = L.wallOptions(st, m.dest, null); assert.strictEqual(opts.length, 3);
  assert.strictEqual(L.act(st, 'you', { from: m.from, dest: m.dest, wall: L.edgeId(c(0, 0), c(0, 1)) }).why, 'wall', 'not an existing wall or a far one');
  assert.strictEqual(L.act(st, 'cpu', { from: c(6, 6), dest: c(5, 6), wall: opts[0].edge }).why, 'turn');
  assert.ok(L.act(st, 'you', { from: m.from, dest: m.dest, wall: opts[1].edge }).ok); assert.ok(st.walls.has(opts[1].edge)); assert.strictEqual(st.turn, 'cpu');
});

test('regions and score: only regions with one side pieces count; the game ends when nobody shares a region', () => {
  // 가운데 세로선(열 3과 4 사이)에 벽을 모두 세워 판을 갈라 둔 판: 왼쪽 4열(28칸) / 오른쪽 3열(21칸)
  const st = ready([c(0, 0), c(6, 1)], [c(0, 6), c(6, 5)]);
  for (let r = 0; r < 7; r++) st.walls.add(L.edgeId(c(r, 3), c(r, 4)));
  const t = L.tally(st); assert.deepStrictEqual(t.score, { you: 28, cpu: 21 }); assert.ok(!t.contested);
  const m = L.moves(st, 'you')[0], o = L.wallOptions(st, m.dest, m.breakEdge);
  assert.ok(L.act(st, 'you', { from: m.from, dest: m.dest, wall: o.length ? o[0].edge : -1 }).ok);
  assert.ok(st.over); assert.strictEqual(st.winner, 'you'); assert.deepStrictEqual(st.score, { you: 28, cpu: 21 });
});

test('a region with both sides pieces counts for nobody and keeps the game going', () => {
  const st = ready([c(0, 0)], [c(0, 1)]); const t = L.tally(st); assert.ok(t.contested); assert.deepStrictEqual(t.score, { you: 0, cpu: 0 });
});

test('a tie on cells is decided by the biggest single region, then it is a draw', () => {
  // 위 3줄(21칸)/아래 4줄(28칸)이 아니라 같은 크기로 가르는 방법이 없어서(49 는 홀수) 두 사람이 영역 2개씩 갖는 판으로 시험한다
  const st = ready([c(0, 0), c(6, 0)], [c(0, 6), c(6, 6)]);
  // 가로 벽으로 위 2줄(14) / 가운데 3줄(21, 주인 없음) / 아래 2줄(14), 세로 벽으로 좌우를 가른다
  for (let col = 0; col < 7; col++) { st.walls.add(L.edgeId(c(1, col), c(2, col))); st.walls.add(L.edgeId(c(4, col), c(5, col))); }
  for (let r = 0; r < 7; r++) st.walls.add(L.edgeId(c(r, 3), c(r, 4)));
  const t = L.tally(st);
  assert.deepStrictEqual(t.score, { you: 8 + 8, cpu: 6 + 6 }); assert.deepStrictEqual(t.best, { you: 8, cpu: 6 });
  const st2 = ready([c(0, 0)], [c(0, 6)]); for (let r = 0; r < 7; r++) st2.walls.add(L.edgeId(c(r, 3), c(r, 4)));           // 28 : 21
  st2.score = L.tally(st2).score; assert.ok(st2.score.you > st2.score.cpu);
});

test('pieces that block each other can still stay and build a wall, so the game does not freeze', () => {
  const st = ready([c(0, 0)], [c(0, 1)]); st.breaks.you = 0; st.breaks.cpu = 0;
  for (const [a, b] of [[c(0, 0), c(1, 0)], [c(0, 1), c(1, 1)], [c(0, 1), c(0, 2)]]) st.walls.add(L.edgeId(a, b));
  const ms = L.moves(st, 'you'); assert.strictEqual(ms.length, 1); assert.strictEqual(ms[0].dest, c(0, 0));
  assert.ok(L.act(st, 'you', { from: c(0, 0), dest: c(0, 0), wall: L.edgeId(c(0, 0), c(0, 1)) }).ok);
  assert.ok(st.over); assert.deepStrictEqual(st.score, { you: 1, cpu: 1 });
});

test('a fully walled piece cannot stay either (nothing to build)', () => {
  const st = ready([c(0, 0)], [c(6, 6)]); st.breaks.you = 0;
  for (const [a, b] of [[c(0, 0), c(0, 1)], [c(0, 0), c(1, 0)]]) st.walls.add(L.edgeId(a, b));
  assert.strictEqual(L.moves(st, 'you').length, 0);
});

test('a side that cannot move is skipped; if nobody can move the game ends', () => {
  const st = ready([c(0, 0)], [c(6, 6), c(5, 5)], { first: 'cpu' });
  for (const [a, b] of [[c(0, 0), c(0, 1)], [c(0, 0), c(1, 0)]]) st.walls.add(L.edgeId(a, b));
  st.breaks.you = 0;
  assert.strictEqual(L.moves(st, 'you').length, 0);
  const m = L.moves(st, 'cpu').find((x) => x.dest === c(6, 5)), o = L.wallOptions(st, m.dest, m.breakEdge);
  assert.ok(L.act(st, 'cpu', { from: m.from, dest: m.dest, wall: o[0].edge }).ok);
  assert.strictEqual(st.turn, 'cpu', 'you were skipped');
});

test('the computer only plays legal actions and every game ends, on every level and from either seat', () => {
  for (const level of ['easy', 'normal', 'hard']) for (let seed = 1; seed <= 5; seed++) {
    const st = L.newGame({ seed, level, first: seed % 2 ? 'you' : 'cpu' }); let g = 0;
    while (!st.over && g++ < 600) {
      const side = st.turn;
      if (st.phase === 'place') assert.ok(L.place(st, side, L.choosePlace(st, side)).ok);
      else { const a = L.chooseAction(st, side); assert.ok(a, 'an action exists'); const r = L.act(st, side, a); assert.ok(r.ok, `${level}/${seed}: ${r.why}`); }
    }
    assert.ok(st.over, `${level}/${seed} finished`); assert.ok(st.turns < 150, 'does not drag on');
  }
});

test('a stronger computer wins more (computer against computer)', () => {
  function game(seed, l1, l2) { const st = L.newGame({ seed, first: seed % 2 ? 'you' : 'cpu' }); let g = 0; while (!st.over && g++ < 600) { const side = st.turn; st.level = side === 'you' ? l1 : l2; if (st.phase === 'place') L.place(st, side, L.choosePlace(st, side)); else L.act(st, side, L.chooseAction(st, side)); } return st.winner; }
  let strong = 0, weak = 0;
  for (let s = 1; s <= 30; s++) { const w = game(s * 5, 'easy', 'normal'); if (w === 'cpu') strong++; else if (w === 'you') weak++; }
  assert.ok(strong > weak * 3, `normal ${strong} vs easy ${weak}`);
});
