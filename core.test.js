// しずくオセロの決まりごと・コンピュータ・毎日の一問・段位のテスト (node --test)
const test = require('node:test');
const assert = require('node:assert');
const C = require('./core.js');

test('はじめの盤で 黒は 4 か所に打てる', () => {
  assert.deepStrictEqual(C.moves(C.startBoard(), 1).sort((a, b) => a - b), [19, 26, 37, 44]);
});

test('どの強さのコンピュータも、打てる手だけを打つ', () => {
  for (const lv of Object.keys(C.LEVELS)) {
    const r = C.rng(3); let b = C.startBoard(), p = 1, pass = 0, n = 0;
    while (n < 20) {
      const ms = C.moves(b, p); if (!ms.length) { if (++pass > 1) break; p = 3 - p; continue; } pass = 0;
      const m = C.cpuMove(b, p, lv, 1, r); assert.ok(ms.includes(m), lv + ' が打てない所に打った'); b = C.apply(b, p, m); p = 3 - p; n++;
    }
  }
});

test('毎日の一問: 黒の番・空き 10 マス・はじめに勝てる手は 1 つだけ (読み切りで確かめる)', () => {
  for (let d = 1; d <= 8; d++) {
    const key = '2027-01-' + String(d).padStart(2, '0'), P = C.makePuzzle(key);
    assert.ok(P, key + ' の問題が作れない');
    assert.strictEqual(P.board.filter((v) => v < 0).length, C.PUZ_EMPTY);
    const ms = C.moves(P.board, 1), wins = ms.filter((m) => -C.solve(C.apply(P.board, 1, m), 2) > 0);
    assert.deepStrictEqual(wins, [P.answer], key);
    assert.deepStrictEqual(C.makePuzzle(key).board, P.board, '同じ日は 同じ問題');
  }
});

test('ちがう日は ちがう問題', () => {
  const a = C.makePuzzle('2027-02-01').board.join(), b = C.makePuzzle('2027-02-02').board.join();
  assert.notStrictEqual(a, b);
});

test('段位は 点で きまり、点が ふえると 下がらない', () => {
  let last = 0;
  for (let p = 0; p <= 260; p++) { const r = C.rankOf(p); assert.ok(r.i >= last); last = r.i; }
  assert.strictEqual(C.rankOf(0).n, 'しずく'); assert.strictEqual(C.rankOf(5).n, 'せせらぎ'); assert.strictEqual(C.rankOf(200).n, 'おおうみ');
  assert.strictEqual(C.rankOf(3).next, 2);
});

test('日付の鍵は 年-月-日', () => {
  assert.strictEqual(C.dateKey(new Date(2027, 0, 5)), '2027-01-05');
});
