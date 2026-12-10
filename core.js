/* しずくオセロの決まりごと・コンピュータ・毎日の一問・段位。DOM を触らない (node でもテストできる) */
(function (root) {
'use strict';
const DIRS = [[-1,-1],[0,-1],[1,-1],[-1,0],[1,0],[-1,1],[0,1],[1,1]];
/* 盤の値: -1 は空き、それ以外は「黒の割合」(0〜1)。ふつうのオセロは 0 か 1 だけ。
   まぜまぜでは、はさんだマスに自分の色が mix (6割) ぶん流れこみ、多い方の色がそのマスの持ち主になる */
const own = v => v < 0 ? 0 : (v > .5 ? 1 : 2);
const shareOf = (p, v) => p === 1 ? v : 1 - v;
function flipLines(b, p, i) {
  if (b[i] >= 0) return null;
  const x0 = i % 8, y0 = (i / 8) | 0, o = 3 - p, out = [];
  for (const [dx, dy] of DIRS) {
    let x = x0 + dx, y = y0 + dy; const line = [];
    while (x >= 0 && x < 8 && y >= 0 && y < 8 && own(b[y * 8 + x]) === o) { line.push(y * 8 + x); x += dx; y += dy; }
    if (line.length && x >= 0 && x < 8 && y >= 0 && y < 8 && own(b[y * 8 + x]) === p) out.push({ dx, dy, line });
  }
  return out.length ? out : null;
}
function moves(b, p) { const m = []; for (let i = 0; i < 64; i++) if (b[i] < 0 && flipLines(b, p, i)) m.push(i); return m; }
function flip(b, p, i, mix = 1) {
  const n = b.slice(), L = flipLines(b, p, i); n[i] = p === 1 ? 1 : 0;
  for (const l of L) for (const j of l.line) { const sp = shareOf(p, n[j]), s2 = sp + (1 - sp) * mix; n[j] = p === 1 ? s2 : 1 - s2; }
  return n;
}
/* にじみ (まぜまぜ だけ): 1 手ごとに、たてよこに となりあう 石どうしが 色を SEEP ぶん わけあう。
   わけあうだけなので インクの合計 (= 割合の勝負) は かわらない。かわるのは 持ち主 (= 打てる所・はさめる石) */
let SEEP = .12;
function seep(b, d = SEEP) {
  const n = b.slice();
  for (let i = 0; i < 64; i++) {
    if (b[i] < 0) continue;
    if (i % 8 < 7 && b[i + 1] >= 0) { const f = d * (b[i + 1] - b[i]); n[i] += f; n[i + 1] -= f; }
    if (i < 56 && b[i + 8] >= 0) { const f = d * (b[i + 8] - b[i]); n[i] += f; n[i + 8] -= f; }
  }
  return n;
}
function apply(b, p, i, mix = 1) { const n = flip(b, p, i, mix); return mix < 1 ? seep(n) : n; }
function count(b) { let k = 0, w = 0; for (const v of b) { if (v < 0) continue; k += v; w += 1 - v; } return [k, w]; }
function startBoard() { const b = new Array(64).fill(-1); b[27] = 0; b[28] = 1; b[35] = 1; b[36] = 0; return b; }

/* --- コンピュータ: 位置の重み + 打てる手の数、終盤は読み切り --- */
const WT = [100,-25,10,5,5,10,-25,100,-25,-45,-2,-2,-2,-2,-45,-25,10,-2,2,1,1,2,-2,10,5,-2,1,0,0,1,-2,5,
            5,-2,1,0,0,1,-2,5,10,-2,2,1,1,2,-2,10,-25,-45,-2,-2,-2,-2,-45,-25,100,-25,10,5,5,10,-25,100];
const CORN = [[0,1,8,9],[7,6,15,14],[56,57,48,49],[63,62,55,54]];
function evaluate(b, p) {
  const o = 3 - p; let s = 0;
  const w = WT.slice();
  for (const [c, a, bb, d] of CORN) if (b[c] >= 0) { w[a] = w[bb] = w[d] = 8; }
  for (let i = 0; i < 64; i++) if (b[i] >= 0) s += w[i] * (2 * shareOf(p, b[i]) - 1);
  s += (moves(b, p).length - moves(b, o).length) * 6;
  return s;
}
function negamax(b, p, depth, a, bt, exact, passed, mix) {
  const ms = moves(b, p);
  if (depth === 0 && !exact) return evaluate(b, p);
  if (!ms.length) {
    if (passed) { const [k, w] = count(b); const d = (p === 1 ? k - w : w - k); return d * 1000; }
    return -negamax(b, 3 - p, depth, -bt, -a, exact, true, mix);
  }
  ms.sort((x, y) => WT[y] - WT[x]);
  let best = -1e9;
  for (const m of ms) {
    const v = -negamax(apply(b, p, m, mix), 3 - p, Math.max(0, depth - 1), -bt, -a, exact, false, mix);
    if (v > best) best = v; if (v > a) a = v; if (a >= bt) break;
  }
  return best;
}
/* 強さ: 先読みの深さ・読み切りを始める空きマスの数・迷い (評価に足すゆらぎ) */
const LEVELS = {
  easy:   { name: 'やさしい', depth: 1, exact: 0,  noise: 60, pt: 1 },
  normal: { name: 'ふつう',   depth: 4, exact: 10, noise: .5, pt: 3 },
  hard:   { name: 'つよい',   depth: 5, exact: 12, noise: .5, pt: 6 }
};
function cpuMove(b, p, lv = 'normal', mix = 1, rand = Math.random) {
  const L = LEVELS[lv] || LEVELS.normal, depth = L.depth;
  const ms = moves(b, p), empt = b.filter(v => v < 0).length, exact = empt <= L.exact;
  let best = ms[0], bv = -1e9;
  ms.sort((x, y) => WT[y] - WT[x]);
  for (const m of ms) {
    const v = -negamax(apply(b, p, m, mix), 3 - p, exact ? 99 : depth - 1, -1e9, 1e9, exact, false, mix) + rand() * L.noise;
    if (v > bv) { bv = v; best = m; }
  }
  return best;
}
/* 読み切りの値 (p から見た 石の差)。勝ち > 0 */
function solve(b, p) { return negamax(b, p, 0, -1e9, 1e9, true, false, 1) / 1000; }

/* --- 毎日の一問: その日の日付から 決まった盤を作る。
   「黒の番。勝てる手は 1 つだけ」になる盤を、作ったあとに読み切って確かめてから出す (答えから作るので必ず解ける) --- */
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function hashStr(str) { let h = 2166136261; for (const c of str) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
const PUZ_EMPTY = 10;
function makePuzzle(dateKey) {
  const base = hashStr('shizuku:' + dateKey);
  for (let k = 0; k < 400; k++) {
    const r = rng(base + k * 7919);
    let b = startBoard(), p = 1, passes = 0;
    while (b.filter(v => v < 0).length > PUZ_EMPTY) {
      const ms = moves(b, p);
      if (!ms.length) { if (++passes > 1) break; p = 3 - p; continue; }
      passes = 0;
      // 角を少し好む、ほどほどに自然な手で進める
      ms.sort((x, y) => WT[y] - WT[x]);
      const m = r() < .5 ? ms[0] : ms[Math.floor(r() * ms.length)];
      b = apply(b, p, m); p = 3 - p;
    }
    if (b.filter(v => v < 0).length !== PUZ_EMPTY || p !== 1) continue;
    const ms = moves(b, 1);
    if (ms.length < 3 || !moves(b, 2).length) continue;
    const vals = ms.map(m => -solve(apply(b, 1, m), 2));
    const wins = ms.filter((m, i) => vals[i] > 0);
    if (wins.length !== 1) continue;
    return { date: dateKey, board: b, answer: wins[0], vals: Object.fromEntries(ms.map((m, i) => [m, vals[i]])) };
  }
  return null;
}
function dateKey(d = new Date()) { const z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; }

/* --- 段位: 勝つと点 (やさしい 1・ふつう 3・つよい 6)。点は へらない --- */
const RANKS = [
  { n: 'しずく', at: 0 }, { n: 'せせらぎ', at: 5 }, { n: 'おがわ', at: 15 }, { n: 'かわ', at: 35 },
  { n: 'みずうみ', at: 70 }, { n: 'うみ', at: 120 }, { n: 'おおうみ', at: 200 }];
function rankOf(pts) { let r = 0; RANKS.forEach((x, i) => { if (pts >= x.at) r = i; }); return { i: r, n: RANKS[r].n, next: RANKS[r + 1] ? RANKS[r + 1].at - pts : 0 }; }

const api = { DIRS, own, shareOf, flipLines, moves, flip, seep, setSeep: (d) => { SEEP = d; }, apply, count, startBoard, WT, evaluate, negamax, LEVELS, cpuMove, solve,
  rng, hashStr, PUZ_EMPTY, makePuzzle, dateKey, RANKS, rankOf };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ShizukuCore = api;
/* 裏の糸 (Worker) として読まれたときは、日付をもらって その日の問題を かえす (画面を止めないため) */
if (typeof WorkerGlobalScope !== 'undefined' && root instanceof WorkerGlobalScope) {
  root.onmessage = (e) => { const P = makePuzzle(e.data); root.postMessage(P && { date: P.date, board: P.board, answer: P.answer }); };
}
})(typeof self !== 'undefined' ? self : this);
