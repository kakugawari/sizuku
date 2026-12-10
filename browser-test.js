/*
 * ブラウザで実際に動かして確かめるテスト。
 *
 *   npm i -D playwright && npm run test:ui
 *
 * 画面まわりの不具合は node のテストでは捕まらない。ここでは本物の
 * ブラウザを立ち上げ、指の操作をそのまま再現して確かめる。
 *
 * ★ アプリを作ったら「ここにアプリごとの確認を足す」に書き足すこと。
 *   直した不具合には、かならず見張り役をここに置く。
 */
const { spawn } = require('node:child_process');
const path = require('node:path');
const http = require('node:http');
const fs = require('node:fs');

const PORT = Number(process.env.PORT || 8123);
const URL = `http://localhost:${PORT}/`;
const ROOT = __dirname;
const CHROMIUM = process.env.CHROMIUM_PATH;   // 手元の Chromium を使いたいとき

let passed = 0;
let failed = 0;

function ok(condition, message) {
  if (condition) {
    passed++;
    console.log('  \x1b[32m✓\x1b[0m ' + message);
  } else {
    failed++;
    console.log('  \x1b[31m✗ FAIL\x1b[0m ' + message);
  }
}

function skip(message) {
  console.log('  \x1b[90m- とばした: ' + message + '\x1b[0m');
}

function section(name) {
  console.log('\n' + name);
}

function waitForServer() {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const tick = () => {
      http.get(URL, (res) => { res.resume(); resolve(); })
        .on('error', () => {
          if (Date.now() - started > 10000) reject(new Error('サーバーが起動しない'));
          else setTimeout(tick, 100);
        });
    };
    tick();
  });
}

/**
 * 何かした直後に、その要素が本来の場所からどれだけずれるかを
 * 1 フレームずつ測る。「置いた瞬間に一瞬とぶ」たぐいの不具合はこれで見つかる。
 *
 * @returns {Promise<number>} 最大のずれ (px)
 */
function measureJump(page, selector, act) {
  return page.evaluate(async ({ sel, code }) => {
    const before = document.querySelector(sel).getBoundingClientRect();
    // eslint-disable-next-line no-new-func
    new Function(code)();
    let worst = 0;
    for (let i = 0; i < 12; i++) {
      await new Promise((r) => requestAnimationFrame(r));
      const el = document.querySelector(sel);
      if (!el) { worst = Infinity; break; }
      const now = el.getBoundingClientRect();
      worst = Math.max(worst, Math.abs(now.left - before.left), Math.abs(now.top - before.top));
    }
    return Math.round(worst);
  }, { sel: selector, code: act });
}

async function run() {
  let chromium;
  let devices;
  try {
    ({ chromium, devices } = require('playwright'));
  } catch (e) {
    console.error('playwright が必要です:  npm i -D playwright');
    process.exit(1);
  }

  const server = spawn(process.execPath, [path.join(ROOT, 'serve.js'), String(PORT)], {
    stdio: 'ignore'
  });
  await waitForServer();

  // 水面は WebGL2 で描く。GPU の無い機械でも描けるように、ソフトの描き手を許す
  const browser = await chromium.launch({
    args: ['--enable-unsafe-swiftshader'],
    ...(CHROMIUM ? { executablePath: CHROMIUM } : {})
  });
  const errors = [];

  try {
    // ------------------------------------------------ スマホで開く
    section('スマホで開く');
    const context = await browser.newContext({ ...devices['iPhone 13'] });
    const phone = await context.newPage();
    phone.on('pageerror', (e) => errors.push('スマホ: ' + e.message));
    phone.on('console', (m) => { if (m.type() === 'error') errors.push('スマホ: ' + m.text()); });
    await phone.goto(URL, { waitUntil: 'load' });
    ok(true, 'ページが開く');

    const fit = await phone.evaluate(() => ({
      wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      title: document.title.trim(),
      painted: document.body.innerText.trim().length + document.querySelectorAll('canvas, svg, img').length
    }));
    ok(fit.wide <= 1, 'スマホ幅で横スクロールが出ない');
    ok(fit.title.length > 0, `ページの名前 (title) がある (${fit.title})`);
    ok(fit.painted > 0, '画面に何か出ている (真っ白ではない)');

    // ホーム画面から開いたとき、時計や電池の帯の下まで描く指定がそろっている
    // (無いと、画面のいちばん上が theme-color の板になる。帯そのものは実機でしか見られない)
    const bar = await phone.evaluate(() => {
      const meta = (n) => (document.querySelector(`meta[name="${n}"]`) || {}).content || '';
      return {
        capable: meta('apple-mobile-web-app-capable'),
        style: meta('apple-mobile-web-app-status-bar-style'),
        cover: /viewport-fit=cover/.test(meta('viewport')),
        theme: meta('theme-color')
      };
    });
    ok(bar.capable === 'yes' && bar.style === 'black-translucent' && bar.cover,
      `ホーム画面から開くと帯の下まで描く指定がある (${JSON.stringify(bar)})`);
    ok(/^#[0-9a-f]{6}$/i.test(bar.theme), `帯の色 (theme-color) が決めてある (${bar.theme})`);

    // ------------------------------------------------ ここにアプリごとの確認を足す
    section('しずくオセロ (iPhone 16 Plus の幅 430pt)');
    const plusCtx = await browser.newContext({
      viewport: { width: 430, height: 932 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true
    });
    const plus = await plusCtx.newPage();
    plus.on('pageerror', (e) => errors.push('430pt: ' + e.message));
    plus.on('console', (m) => { if (m.type() === 'error') errors.push('430pt: ' + m.text()); });
    await plus.goto(URL, { waitUntil: 'load' });
    await plus.waitForFunction(() => window.__app && window.__app.state().scene === 'title');
    ok(true, 'タイトル画面が出る');

    // 水面 (WebGL2 の流体) が動いているか。ブラウザ側に WebGL2 が無い環境では見られない
    const hasGL2 = await plus.evaluate(() => !!document.createElement('canvas').getContext('webgl2'));
    if (!hasGL2) skip('このブラウザには WebGL2 が無いので、水面は見られない');
    else ok(await plus.evaluate(() => window.__app.state().fluid), '水面 (流体) が動いている');

    // タイトルの盤とボタンが画面に収まっている
    const tfit = await plus.evaluate(() => {
      const r = (id) => document.getElementById(id).getBoundingClientRect();
      return { card: r('tCard'), pvp: document.querySelector('.tLinks').getBoundingClientRect(), h: innerHeight };
    });
    ok(tfit.card.width > 200 && tfit.pvp.bottom <= tfit.h,
      `タイトルの盤とボタンが画面に収まる (盤 ${Math.round(tfit.card.width)}px・ボタンの下 ${Math.round(tfit.pvp.bottom)}/${tfit.h})`);

    // 設定で盤をかえる
    await plus.locator('#tSet').tap();
    await plus.locator('#segTheme button[data-v="green"]').tap();
    ok(await plus.evaluate(() => window.__app.state().theme === 'green'), '設定で「みどり」の盤にかえられる');
    await plus.locator('#segTheme button[data-v="sumi"]').tap();
    await plus.locator('#bClose').tap();
    ok(await plus.evaluate(() => window.__app.state().theme === 'sumi'), '「水墨」の盤にもどせる');

    // コンピュータと対局をはじめる
    await plus.locator('#tCpu').tap();
    await plus.waitForFunction(() => {
      const s = window.__app.state();
      return s.scene === 'game' && !s.busy && s.turn === 1 && s.shown.filter((v) => v >= 0).length === 4;
    }, null, { timeout: 8000 });
    const start = await plus.evaluate(() => ({
      nB: document.getElementById('nB').textContent, nW: document.getElementById('nW').textContent,
      b: window.__app.board(), h: innerHeight, w: innerWidth
    }));
    ok(start.nB === '2' && start.nW === '2', `はじめに 4 つのしずくが落ちて 2 対 2 (${start.nB} / ${start.nW})`);
    ok(start.b.bx >= 0 && start.b.bx + start.b.bs <= start.w && start.b.by >= 0 && start.b.by + start.b.bs <= start.h,
      `対局の盤が画面に収まる (${start.b.bs}px 角)`);

    // 打てるマスを指でたたく → 黒が 4、そのあとコンピュータが打って自分の番に戻る
    const move = await plus.evaluate(() => { const i = window.__app.moves(1)[0]; return { i, ...window.__app.cell(i) }; });
    await plus.touchscreen.tap(move.x, move.y);
    await plus.waitForFunction(() => document.getElementById('nB').textContent === '4', null, { timeout: 5000 })
      .then(() => ok(true, 'たたいたマスにしずくが落ちて、はさんだ石が黒になる (4 / 1)'))
      .catch(() => ok(false, 'たたいたマスにしずくが落ちて、はさんだ石が黒になる'));
    await plus.waitForFunction(() => {
      const s = window.__app.state();
      return !s.busy && s.turn === 1 && s.shown.filter((v) => v >= 0).length === 6;
    }, null, { timeout: 8000 })
      .then(() => ok(true, 'コンピュータが打ち返して、あなたの番に戻る'))
      .catch(() => ok(false, 'コンピュータが打ち返して、あなたの番に戻る'));

    // 打てないマスをたたいても何も置かれない (水が揺れるだけ)
    const empty = await plus.evaluate(() => {
      const s = window.__app.state(), ok = new Set(window.__app.moves(1));
      for (let i = 0; i < 64; i++) if (s.board[i] < 0 && !ok.has(i)) return { i, ...window.__app.cell(i) };
      return null;
    });
    await plus.touchscreen.tap(empty.x, empty.y);
    await plus.waitForTimeout(700);
    ok(await plus.evaluate((i) => window.__app.state().board[i] < 0, empty.i), '打てないマスをたたいても置かれない');

    // タイトルへもどる
    await plus.locator('#bBack').tap();
    ok(await plus.evaluate(() => window.__app.state().scene === 'title'), '← でタイトルへもどれる');
    // 段位と 今日の一問 がタイトルに出る
    const t1 = await plus.evaluate(() => ({ rank: document.getElementById('tRank').textContent, daily: document.getElementById('tDaily').textContent }));
    ok(t1.rank.startsWith('段位 しずく') && t1.daily.startsWith('今日の一問'), `タイトルに 段位 と 今日の一問 が出る (${t1.rank} / ${t1.daily})`);

    // 強さを えらぶと 覚えている
    await plus.locator('#tSet').tap();
    await plus.locator('#segLv button[data-v="hard"]').tap();
    const lv1 = await plus.evaluate(() => [window.__app.lv(), localStorage.getItem('shizuku-lv')]);
    await plus.locator('#segLv button[data-v="normal"]').tap();
    await plus.locator('#bClose').tap();
    ok(lv1[0] === 'hard' && lv1[1] === 'hard', `設定で 強さを「つよい」に できて 覚えている (${lv1})`);

    // コンピュータに 勝つと 記録と 段位の 点が ふえ、おわりに 出る
    await plus.locator('#tCpu').tap();
    await plus.waitForFunction(() => { const s = window.__app.state(); return s.scene === 'game' && !s.busy; }, null, { timeout: 8000 });
    await plus.evaluate(() => window.__app.endWith(new Array(64).fill(1)));
    await plus.waitForFunction(() => document.getElementById('endBtns').classList.contains('on'), null, { timeout: 6000 }).catch(() => {});
    const r1 = await plus.evaluate(() => ({ rec: window.__app.rec(), note: document.getElementById('endRec').textContent }));
    ok(r1.rec.normal.w === 1 && r1.rec.pts === 3 && /ふつう　1勝 0敗/.test(r1.note) && /段位 しずく\(つぎまで 2\)/.test(r1.note),
      `勝つと 記録 1 勝・3 点に なり、おわりに 出る (${r1.note})`);
    await plus.locator('#bToT').tap();
    ok(await plus.evaluate(() => /1勝/.test(document.getElementById('tRank').textContent)), 'タイトルの 段位の 横に 勝った数が 出る');

    // 今日の一問: 空き 10 マスの 盤で 黒から。正しく 打ちきると クリアで、タイトルに ✓
    await plus.locator('#tDaily').tap();
    await plus.waitForFunction(() => { const s = window.__app.state(); return s.scene === 'game' && s.mode === 'daily' && !s.busy && s.turn === 1; }, null, { timeout: 10000 });
    const d0 = await plus.evaluate(() => { const s = window.__app.state(), d = window.__app.daily(); return { empty: s.board.filter((v) => v < 0).length, same: s.board.join() === d.puz.board.join(), sub: document.getElementById('sub').textContent }; });
    ok(d0.empty === 10 && d0.same && /勝てる手は ひとつだけ/.test(d0.sub), `今日の一問は 空き 10 マスの 盤から はじまる (${d0.sub})`);
    // まちがえて 負けると「答えを みる」が出る。押すと 問題の 盤に もどって、勝てる 1 手に 光の輪
    const playDaily = async (best) => {
      for (let k = 0; k < 120; k++) {
        const st = await plus.evaluate(() => { const s = window.__app.state(); return { over: s.over, busy: s.busy, turn: s.turn }; });
        if (st.over) break;
        if (!st.busy && st.turn === 1) {
          const mv = await plus.evaluate((best) => { const C = window.ShizukuCore, b = window.__app.state().board; let bv = best ? -1e9 : 1e9, m = -1;
            for (const i of C.moves(b, 1)) { const v = -C.solve(C.apply(b, 1, i), 2); if (best ? v > bv : v < bv) { bv = v; m = i; } } return { m, ...window.__app.cell(m) }; }, best);
          await plus.touchscreen.tap(mv.x, mv.y);
        }
        await plus.waitForTimeout(500);
      }
      await plus.waitForFunction(() => document.getElementById('endBtns').classList.contains('on'), null, { timeout: 8000 }).catch(() => {});
    };
    await playDaily(false);
    const l0 = await plus.evaluate(() => ({ res: document.getElementById('result').textContent, ans: !document.getElementById('bAns').hidden, done: Object.keys(window.__app.daily().done).length }));
    ok(l0.res === 'ざんねん' && l0.ans && l0.done === 0, `まちがえると「ざんねん」で、「答えを みる」が 出る (${JSON.stringify(l0)})`);
    // おわりの ボタンが 下の 字 (「おしまい」) に 重ならない (ボタンを 足したら「タイトルへ」が 重なった)
    const ov2 = await plus.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(), a = r('#bToT'), m = r('#msg'); return { btn: Math.round(Math.max(a.bottom, r('#bAns').bottom)), msg: Math.round(m.top) }; });
    ok(ov2.btn <= ov2.msg, `おわりの ボタンが 下の 字に 重ならない (ボタンの下 ${ov2.btn} / 字の上 ${ov2.msg})`);
    await plus.locator('#bAns').tap();
    await plus.waitForTimeout(600);
    const l1 = await plus.evaluate(() => { const s = window.__app.state(), d = window.__app.daily(), h = window.__app.hint();
      return { same: s.board.join() === d.puz.board.join(), cell: h.cell, answer: d.puz.answer, msg: document.getElementById('msg').textContent, empty: s.board[d.puz.answer] < 0 }; });
    ok(l1.same && l1.cell === l1.answer && l1.empty && /勝てる手は ここ/.test(l1.msg), `「答えを みる」で 問題の 盤に もどり、勝てる 1 手 (${l1.answer}) に 光の輪`);
    // 光の輪が ほんとうに 描かれているか: 答えの マスの まわりに 明るい 画素が ある (ほかの 空きマスより 明るい)
    const glow = await plus.evaluate(() => { const C = window.ShizukuCore, b = window.__app.state().board, ans = window.__app.daily().puz.answer, ov = document.getElementById('ov'), g = ov.getContext('2d'), sx = ov.width / ov.clientWidth;
      const lum = (i) => { const c = window.__app.cell(i), r = window.__app.board().cs * .38 * sx; let m = 0;
        for (let a = 0; a < 6.28; a += .2) { const d = g.getImageData(Math.round(c.x * sx + Math.cos(a) * r), Math.round(c.y * sx + Math.sin(a) * r), 1, 1).data; m = Math.max(m, d[3]); } return m; };
      const other = C.moves(b, 1).filter((i) => i !== ans).map(lum); return { ans: lum(ans), other: Math.max(0, ...other) }; });
    ok(glow.ans > 100 && glow.ans > glow.other, `答えの マスにだけ 光の輪が 描かれている (答え ${glow.ans} / ほか ${glow.other})`);
    await plus.waitForFunction(() => document.getElementById('endBtns').classList.contains('on'), null, { timeout: 5000 }).catch(() => {});
    await plus.locator('#bAgain').tap();
    await plus.waitForFunction(() => { const s = window.__app.state(); return s.mode === 'daily' && !s.busy && s.turn === 1 && !s.over; }, null, { timeout: 10000 });
    ok(await plus.evaluate(() => window.__app.hint().cell === -1 && !window.__app.hint().showAns), '「もう一局」で 光の輪は 消えて、同じ 問題を はじめから');
    for (let k = 0; k < 120; k++) {
      const st = await plus.evaluate(() => { const s = window.__app.state(); return { over: s.over, busy: s.busy, turn: s.turn }; });
      if (st.over) break;
      if (!st.busy && st.turn === 1) {
        const mv = await plus.evaluate(() => { const C = window.ShizukuCore, b = window.__app.state().board; let best = -1e9, m = -1;
          for (const i of C.moves(b, 1)) { const v = -C.solve(C.apply(b, 1, i), 2); if (v > best) { best = v; m = i; } } return { m, ...window.__app.cell(m) }; });
        await plus.touchscreen.tap(mv.x, mv.y);
      }
      await plus.waitForTimeout(500);
    }
    await plus.waitForFunction(() => document.getElementById('endBtns').classList.contains('on'), null, { timeout: 8000 }).catch(() => {});
    const d1 = await plus.evaluate(() => ({ res: document.getElementById('result').textContent, note: document.getElementById('endRec').textContent, done: window.__app.daily().done }));
    ok(d1.res === '正解' && /クリア/.test(d1.note) && Object.keys(d1.done).length === 1, `正しく 打ちきると「正解」で 今日の一問 クリア (${d1.res} / ${d1.note})`);
    await plus.locator('#bToT').tap();
    ok(await plus.evaluate(() => /✓/.test(document.getElementById('tDaily').textContent)), 'タイトルの 今日の一問 に ✓ が つく');
    await plus.screenshot({ path: require('node:path').join(require('node:os').tmpdir(), 'sizuku-title.png') }).catch(() => {});

    // まぜまぜ の にじみ: 打つたびに となりの 石と 色を わけあい、持ち主が かわった マスには 輪と 一言
    await plus.locator('#tSet').tap();
    await plus.locator('#segRule button[data-v="mix"]').tap();
    await plus.locator('#bClose').tap();
    await plus.locator('#tPvp').tap();
    await plus.waitForFunction(() => { const s = window.__app.state(); return s.scene === 'game' && !s.busy; }, null, { timeout: 8000 });
    let seepOk = true, seepSeen = null, nMoves = 0;
    for (let k = 0; k < 24; k++) {
      const st = await plus.evaluate(() => window.__app.state());
      if (st.over) break;
      const ms = await plus.evaluate((p) => window.__app.moves(p), st.turn);
      const m = ms[(k * 7) % ms.length], c = await plus.evaluate((m) => window.__app.cell(m), m);
      await plus.touchscreen.tap(c.x, c.y);
      // にじみの 途中 (はさみ終えた 直後) に 輪と 一言を 見る
      let marks = 0, sub = '';
      for (let w = 0; w < 40; w++) { await plus.waitForTimeout(80);
        const o = await plus.evaluate(() => ({ m: window.__app.seepMarks(), sub: document.getElementById('sub').textContent, busy: window.__app.state().busy }));
        if (o.m > marks) { marks = o.m; sub = o.sub; } if (!o.busy) break; }
      const after = await plus.evaluate(() => window.__app.state());
      const want = await plus.evaluate(([b, p, m]) => window.ShizukuCore.apply(b, p, m, .6), [st.board, st.turn, m]);
      const changed = await plus.evaluate(([b, p, m]) => { const C = window.ShizukuCore, a = C.flip(b, p, m, .6), n = C.seep(a); let c = 0; for (let i = 0; i < 64; i++) if (a[i] >= 0 && C.own(a[i]) !== C.own(n[i])) c++; return c; }, [st.board, st.turn, m]);
      const same = after.board.every((v, i) => Math.abs(v - want[i]) < 1e-9) && after.shown.every((v, i) => Math.abs(v - want[i]) < 1e-9);
      if (!same) seepOk = false;
      if (changed && !seepSeen) seepSeen = { changed, marks, sub };
      nMoves++;
    }
    ok(seepOk && nMoves >= 10, `まぜまぜ では 打つと はさんで から にじみ、盤と 見た目が どちらも 決まりどおり (${nMoves} 手)`);
    ok(!!seepSeen && seepSeen.marks === seepSeen.changed && new RegExp('にじんで ' + seepSeen.changed + 'マス').test(seepSeen.sub),
      `にじみで 持ち主が かわった マスに 輪が 出て、何マス かわったか 出る (${JSON.stringify(seepSeen)})`);
    await plusCtx.close();

    // ホーム画面に追加したときの名前とアイコン
    const man = await phone.request.get(URL + 'manifest.json');
    const manifest = man.ok() ? await man.json() : {};
    ok(manifest.display === 'standalone' && (manifest.icons || []).some((i) => i.sizes === '512x512'),
      `manifest.json がある (${manifest.short_name})`);

    // ------------------------------------------------ 明るい画面・暗い画面
    section('明るい画面と暗い画面');
    for (const scheme of ['light', 'dark']) {
      const themed = await browser.newContext({ ...devices['iPhone 13'], colorScheme: scheme });
      const page = await themed.newPage();
      page.on('pageerror', (e) => errors.push(scheme + ': ' + e.message));
      await page.goto(URL, { waitUntil: 'load' });
      const colors = await page.evaluate(() => ({
        bg: getComputedStyle(document.body).backgroundColor,
        fg: getComputedStyle(document.body).color
      }));
      ok(colors.bg !== colors.fg, `${scheme}: 文字と背景の色が違う (${colors.bg} / ${colors.fg})`);
      await themed.close();
    }

    // ------------------------------------------------ アイコン (用意していれば)
    section('アイコン');
    const desk = await browser.newPage();
    await desk.goto(URL);
    const apple = await desk.evaluate(() =>
      document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href'));
    // 対象は iPhone のホーム画面から開く使い方なので、無ければとばさずに落とす
    // (とばしにしていたら、れんだメーターでアイコンが無いまま公開した。CLAUDE.md の落とし穴)
    ok(!!apple, 'ホーム画面用のアイコン (apple-touch-icon) の指定がある');
    if (apple) {
      // iOS は SVG のアイコンを使えない
      ok(apple.endsWith('.png'), `ホーム画面用アイコンが PNG (${apple})`);
      const res = await desk.request.get(URL + apple.replace('./', ''));
      ok(res.ok(), `${apple} が配信される`);
      // 角が 透けたり 白く抜けたりしていない (iOS が角を丸めるので、PNG は 四角く 塗りきる)。
      // icon.svg の 最初の rect が 地で ないと、make-icon.js が 角を 四角に できない (アイコンを 作り直したときに 踏んだ)
      const corner = await desk.evaluate(async (src) => { const im = new Image(); im.src = src; await im.decode();
        const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0);
        return [[1, 1], [im.width - 2, 1], [1, im.height - 2], [im.width - 2, im.height - 2]].map(([x, y]) => [...g.getImageData(x, y, 1, 1).data]); }, apple);
      ok(corner.every((p) => p[3] === 255 && p[0] + p[1] + p[2] < 300), `ホーム画面用アイコンの 角まで 地の色で 塗ってある (${JSON.stringify(corner[0])})`);
    }

    // ------------------------------------------------ 更新とオフライン (sw.js があれば)
    section('更新とオフライン');
    if (!fs.existsSync(path.join(ROOT, 'sw.js'))) {
      skip('サービスワーカーはまだ無い (オフライン対応するときに用意する)');
    } else {
      const swCtx = await browser.newContext();
      const swPage = await swCtx.newPage();
      await swPage.goto(URL, { waitUntil: 'load' });
      ok(await swPage.evaluate(() => navigator.serviceWorker.ready.then((r) => !!r.active).catch(() => false)),
        'サービスワーカーが動く');
      await swPage.waitForTimeout(800);

      // 直したものが 1 回のリロードで出るか (キャッシュ優先だと古い画面が出る)
      const indexPath = path.join(ROOT, 'index.html');
      const original = fs.readFileSync(indexPath, 'utf8');
      // 画面を JS で描くアプリもあるので、<h1> ではなく <title> を書き換えて見る
      const marker = original.match(/<title[^>]*>([^<]*)<\/title>/);
      fs.writeFileSync(indexPath, original.replace(marker[0], '<title>こうしんかくにん</title>'));
      await swPage.reload();
      await swPage.waitForTimeout(400);
      const title = await swPage.title();
      fs.writeFileSync(indexPath, original);
      ok(title.trim() === 'こうしんかくにん', `直したものが 1 回のリロードで出る (${title.trim()})`);

      await swPage.reload();
      await swPage.waitForTimeout(500);
      await swCtx.setOffline(true);
      await swPage.reload().catch(() => {});
      await swPage.waitForTimeout(400);
      // 画面が絵だけで字が無いアプリもあるので、字の量ではなくページの名前で見る (はんにんダンスで踏んだ)
      ok(await swPage.evaluate(() => document.title.length > 0 && document.body.children.length > 0).catch(() => false),
        'ネットにつながらなくても開ける');
      await swCtx.setOffline(false);
    }

    section('エラー');
    ok(errors.length === 0, errors.length ? '画面のエラー: ' + errors.join(' / ') : 'JS エラーなし');
  } finally {
    await browser.close();
    server.kill();
  }

  console.log(`\n${passed} 件合格 / ${failed} 件失敗`);
  process.exit(failed ? 1 : 0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
