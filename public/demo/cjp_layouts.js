/*
 * デモだけ: CJP 画面の見た目の比較（public/demo/cjp_looks.css と組み）。手で書いたファイル（build_demo では作らない。build_demo が読み込みの1行を足す）。
 * 本物の judge_cjp.html は読み込まない。
 *
 * 見た目は ?look=0|1|a|b|c → このブラウザに覚えた値 → 0 の順に決まる。右下のボタンで切り替える。
 *   0 今 / 1 色の面（色だけ）/ A 流れ / B 3列 / C タブ（A〜C は配置から作り直す）
 * A〜C は、画面の部品（表の行・入力欄・ボタン・選手一覧）を、そのまま新しい置き場所へ移すだけ。
 * 本物のプログラムは部品を id や class で探すので、移しても同じように動く。
 * 部品を移すと元に戻せないので、A〜C に切り替えるとき・A〜C から切り替えるときは、ページを読み込み直す（ダミーデータも最初に戻る）。
 */
(function () {
  'use strict';
  var LOOKS = ['0', '1', 'a', 'b', 'c'];
  var STRUCT = { a: 1, b: 1, c: 1 };
  var lang = 'en';
  try {
    var ql = new URLSearchParams(location.search).get('lang');
    lang = ql === 'ja' || ql === 'en' ? ql : (localStorage.getItem('demoLang2') === 'ja' ? 'ja' : 'en');
  } catch (e) { /* 無視 */ }
  var ja = lang === 'ja';
  var L = function (j, e) { return ja ? j : e; };
  var NAMES = ja ? ['今', '1 色の面', 'A 流れ', 'B 3列', 'C タブ'] : ['Now', '1 Zones', 'A Flow', 'B 3 columns', 'C Tabs'];

  var look = new URLSearchParams(location.search).get('look');
  if (look == null) { try { look = localStorage.getItem('cjpLook'); } catch (e) { /* 無視 */ } }
  if (LOOKS.indexOf(look) < 0) look = '0';
  var root = document.documentElement;
  var $ = function (id) { return document.getElementById(id); };
  var el = function (tag, cls, html) { var x = document.createElement(tag); if (cls) x.className = cls; if (html != null) x.innerHTML = html; return x; };

  function apply(x) {
    if (x === '0') { delete root.dataset.look; delete root.dataset.colors; }
    else { root.dataset.look = x; root.dataset.colors = '1'; }
  }
  apply(look);

  // ---- 右下の切り替え ----
  var bar = el('div');
  bar.id = 'look-switch';
  bar.innerHTML = '<span>' + L('見た目', 'Look') + '</span>' + LOOKS.map(function (k, i) {
    return '<button type="button" data-look="' + k + '" aria-pressed="' + (k === look) + '">' + NAMES[i] + '</button>';
  }).join('');
  document.body.appendChild(bar);
  var keepUrl = function (x) { var u = new URL(location.href); u.searchParams.set('look', x); return u; };
  history.replaceState(null, '', keepUrl(look));
  bar.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    var x = b.dataset.look; if (x === look) return;
    try { localStorage.setItem('cjpLook', x); } catch (err) { /* 無視 */ }
    if (STRUCT[x] || STRUCT[look]) { location.href = keepUrl(x).href; return; }
    look = x; apply(x); history.replaceState(null, '', keepUrl(x));
    bar.querySelectorAll('button').forEach(function (bb) { bb.setAttribute('aria-pressed', String(bb.dataset.look === x)); });
  });
  try { localStorage.setItem('cjpLook', look); } catch (e) { /* 無視 */ }
  if (!STRUCT[look]) return;

  // ================= ここから A〜C: 部品を組み替える =================

  // ---- 1. 1つの大きな表を、E・D・HDTS の3枚のカードに分ける ----
  var table = document.querySelector('.monitor-table');
  var tableCard = document.querySelector('.table-card');
  var left = document.querySelector('.cjp-left');
  var head = function (key, tag, title, sub) {
    return '<header class="sec-head"><span class="sec-tag">' + tag + '</span><span class="sec-title">' + title + '</span>' +
      (sub ? '<span class="sec-sub">' + sub + '</span>' : '') + '<span class="sec-state" data-state-for="' + key + '"></span></header>';
  };
  tableCard.classList.add('sec-card', 'sec-e');
  tableCard.id = 'sec-e';
  tableCard.insertAdjacentHTML('afterbegin', head('e', 'E', L('実施', 'Execution'), L('E 審判の減点', 'E judges’ deductions')));
  var colHead = function () {
    var cells = '<th></th>';
    for (var i = 1; i <= 10; i++) cells += '<th>S' + i + '</th>';
    return '<thead><tr class="sec-colhead">' + cells + '<th></th><th></th><th class="toggle-col"></th></tr></thead>';
  };
  function makeCard(key, tag, title, sub, rowIds) {
    var card = el('section', 'sec-card sec-' + key);
    card.id = 'sec-' + key;
    card.innerHTML = head(key, tag, title, sub) + '<div class="sec-body"><table class="monitor-table">' + colHead() + '<tbody></tbody></table></div>';
    var t = card.querySelector('table');
    t.insertBefore(table.querySelector('colgroup').cloneNode(true), t.firstChild);
    var tb = t.querySelector('tbody');
    rowIds.forEach(function (id) { var r = $(id); if (r) tb.appendChild(r); });
    return card;
  }
  var cardD = makeCard('d', 'D', L('難度', 'Difficulty'), L('D 審判が確定した技', 'skills confirmed by the D judge'), ['declared-row', 'skill-symbols-row', 'dd-row', 'designated-row']);
  var cardH = makeCard('h', 'HDTS', L('滞空時間・移動', 'Time of flight · HD'), L('機械の測定', 'measured by HDTS'), ['hdts-tof-row', 'hdts-hd-row']);
  var rule = $('hd-rule-tag');
  if (rule) cardH.querySelector('.sec-head .sec-sub').after(rule);
  tableCard.after(cardD);
  cardD.after(cardH);

  // ---- 2. いまの状態（何がそろっていて、何が足りないか）----
  var RED = 'rgb(239, 68, 68)', YELLOW = 'rgb(250, 204, 21)';
  var txt = function (id) { var x = $(id); return x ? x.textContent.trim() : ''; };
  var col = function (id) { var x = $(id); return x ? x.style.color : ''; };
  function eCount() {
    var valid = parseInt(($('valid-count') || {}).value, 10) || 0;
    var rows = [].slice.call(document.querySelectorAll('#judge-rows tr:not(.middle-row):not(.judge-wait)'));
    var done = rows.filter(function (tr) {
      for (var i = 1; i <= valid; i++) { var c = tr.children[i]; var v = c ? c.textContent.trim() : ''; if (v === '' || v === '-') return false; }
      return true;
    }).length;
    return { done: done, all: rows.length };
  }
  // 各項目の状態: ok（そろった）/ warn（確かめて）/ wait（まだ）/ none（対象外）
  function states() {
    var locked = !!($('btn-confirm') || {}).disabled;
    var n = eCount();
    var e = txt('res-e') === '' ? { s: 'wait', t: n.all ? L('入力 ' + n.done + '/' + n.all + ' 人', n.done + '/' + n.all + ' in') : L('待ち', 'waiting') }
      : ($('res-e').style.opacity === '0.35' ? { s: 'warn', t: L('審判の確定待ち', 'awaiting judges') } : { s: 'ok', t: L('そろった', 'complete') });
    var d = txt('res-d') === '' ? { s: 'wait', t: L('D 確定待ち', 'not confirmed') }
      : (col('res-d') === RED ? { s: 'warn', t: L('申請と違う', 'differs') } : (col('res-d') === YELLOW ? { s: 'warn', t: L('入力中', 'in progress') } : { s: 'ok', t: L('確定', 'confirmed') }));
    var hdtsShown = !(($('hdts-tof-row') || {}).style || {}).display;
    var tIn = txt('res-t') !== '', hIn = txt('res-hd') !== '';
    var tBad = col('res-t') === RED || col('res-t') === YELLOW, hBad = col('res-hd') === RED;
    var h = (!tIn || !hIn) ? { s: 'wait', t: tIn || hIn ? L('片方だけ', 'partial') : (hdtsShown ? L('未取込', 'not imported') : L('未入力', 'not entered')) }
      : ((tBad || hBad) ? { s: 'warn', t: L('範囲外', 'out of range') } : { s: 'ok', t: L('取込済', 'imported') });
    var pv = txt('res-pen');
    var p = (pv === '' || pv === '0.0') ? { s: 'none', t: L('なし', 'none') } : { s: 'info', t: pv };
    var all = e.s === 'ok' && d.s === 'ok' && h.s === 'ok';
    var c = locked ? { s: 'ok', t: L('確定済み', 'confirmed') } : (all ? { s: 'ready', t: L('確定できます', 'ready') } : { s: 'wait', t: L('未確定', 'not yet') });
    return { e: e, d: d, h: h, p: p, c: c };
  }
  var STEP_NAMES = { e: ['E', L('実施', 'Execution')], d: ['D', L('難度', 'Difficulty')], h: ['HDTS', L('T・HD', 'T · HD')], p: ['P', L('ペナルティ', 'Penalty')], c: ['✓', L('確定', 'Confirm')] };
  var ICON = { ok: '✓', ready: '●', warn: '!', wait: '…', none: '–', info: '−' };
  var stepEls = [];
  function makeSteps(keys, cls) {
    var box = el('div', 'flow-steps ' + (cls || ''));
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', L('いまの状態', 'Status'));
    keys.forEach(function (k) {
      var b = el('button', 'flow-step step-' + k);
      b.type = 'button';
      b.dataset.step = k;
      b.innerHTML = '<span class="fs-icon" aria-hidden="true"></span><span class="fs-tag">' + STEP_NAMES[k][0] + '</span><span class="fs-name">' + STEP_NAMES[k][1] + '</span><span class="fs-state"></span>';
      box.appendChild(b);
    });
    stepEls.push(box);
    return box;
  }
  var pending = false;
  function refresh() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(function () {
      pending = false;
      var st = states();
      stepEls.forEach(function (box) {
        box.querySelectorAll('.flow-step').forEach(function (b) {
          var s = st[b.dataset.step];
          if (!s) return;
          b.dataset.s = s.s;
          b.querySelector('.fs-icon').textContent = ICON[s.s] || '';
          b.querySelector('.fs-state').textContent = s.t;
        });
      });
      document.querySelectorAll('.sec-state').forEach(function (x) {
        var s = st[x.dataset.stateFor]; x.dataset.s = s.s; x.textContent = (ICON[s.s] || '') + ' ' + s.t;
      });
      if (look === 'c') updateQueue();
    });
  }
  function watch() {
    var mo = new MutationObserver(refresh);
    ['.score-summary', '#judge-rows', '#sec-d tbody', '#sec-h tbody'].forEach(function (s) {
      var x = document.querySelector(s); if (x) mo.observe(x, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['style', 'class'] });
    });
    mo.observe($('btn-confirm'), { attributes: true, attributeFilter: ['disabled'] });
    var sl = $('sidebar-list');
    if (sl) mo.observe(sl, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    refresh();
  }

  // ---- 3. 選手の切り替え（前・次。一覧の並びのとおり）----
  function rowsOfList() { return [].slice.call(document.querySelectorAll('#sidebar-list .athlete-row')); }
  function curDot() { return document.querySelector('#sidebar-list .r-dot.current'); }
  function goRel(delta) {
    var cur = curDot(); if (!cur) return;
    var rs = rowsOfList(), i = rs.indexOf(cur.closest('.athlete-row')) + delta;
    if (i < 0 || i >= rs.length) return;
    var dot = rs[i].querySelector('.r-dot[data-rid="' + cur.dataset.rid + '"]') || rs[i].querySelector('.r-dot');
    if (dot) dot.click();
  }
  function navButtons() {
    var box = el('div', 'ath-nav');
    box.innerHTML = '<button type="button" class="ath-nav-btn" data-go="-1" title="' + L('一覧で前の選手', 'Previous athlete in the list') + '">◀ ' + L('前', 'Prev') + '</button>' +
      '<button type="button" class="ath-nav-btn" data-go="1" title="' + L('一覧で次の選手', 'Next athlete in the list') + '">' + L('次', 'Next') + ' ▶</button>';
    box.addEventListener('click', function (e) { var b = e.target.closest('[data-go]'); if (b) goRel(+b.dataset.go); });
    return box;
  }
  // 選手一覧を、左から出てくる引き出しにする（A・C）
  function makeDrawer() {
    var btn = el('button', 'drawer-btn', '☰ ' + L('選手一覧', 'Athletes'));
    btn.type = 'button';
    var shade = el('div', 'drawer-shade');
    document.body.appendChild(shade);
    var toggle = function (on) { root.classList.toggle('drawer-open', on); };
    btn.addEventListener('click', function () { toggle(!root.classList.contains('drawer-open')); });
    shade.addEventListener('click', function () { toggle(false); });
    $('sidebar-list').addEventListener('click', function (e) { if (e.target.closest('.r-dot')) setTimeout(function () { toggle(false); }, 150); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') toggle(false); });
    return btn;
  }

  var banner = document.querySelector('.athlete-banner');
  var ops = document.querySelector('.cjp-ops');
  var map = $('landing-map');
  var main = document.querySelector('.main-content');

  // ================= A 流れ: 上に「E → D → HDTS → P → 確定」の順の状態、下に合計と確定ボタン。選手一覧は引き出し =================
  if (look === 'a') {
    banner.insertBefore(makeDrawer(), banner.firstChild);
    banner.querySelector('.ath-id').after(navButtons());
    banner.after(makeSteps(['e', 'd', 'h', 'p', 'c'], 'big'));
    // 合計の帯と、確定ボタンを横に並べる
    var totalBar = el('div', 'total-bar');
    var summary = document.querySelector('.score-summary');
    summary.before(totalBar);
    totalBar.appendChild(summary);
    var btns = el('div', 'total-btns');
    btns.appendChild($('btn-confirm'));
    btns.appendChild($('btn-confirm-silent'));
    totalBar.appendChild(btns);
  }

  // ================= B 3列: 左に選手一覧、中央に E・D・HDTS の表と着地位置、右に操作盤（状態・入力・合計・ボタン）=================
  if (look === 'b') {
    var aside = el('aside', 'ops-col');
    aside.setAttribute('aria-label', L('操作盤', 'Control panel'));
    main.appendChild(aside);
    aside.appendChild(makeSteps(['e', 'd', 'h', 'c'], 'mini'));
    aside.appendChild(ops);
    left.appendChild(map);   // 着地位置の図は、中央の HDTS の表の下（右の列は操作だけにして、確定ボタンまで画面に収める）
    banner.querySelector('.ath-id').after(navButtons());
  }

  // ================= C タブ: 上に選手の並び（前後の選手）、状態のボタンがそのままタブ。表は1枚ずつ大きく =================
  var queue;
  function updateQueue() {
    if (!queue) return;
    var rs = rowsOfList(), cur = curDot();
    var i = cur ? rs.indexOf(cur.closest('.athlete-row')) : 0;
    if (i < 0) i = 0;
    var from = Math.max(0, Math.min(i - 2, rs.length - 8)), to = Math.min(rs.length, from + 8);   // 今の選手の前を2人。最後のほうでは、前を多めに
    var html = '';
    for (var k = from; k < to; k++) {
      var r = rs[k];
      var name = r.querySelector('.ath-name-text'), club = r.querySelector('.ath-club-text'), dots = r.querySelector('.round-box');
      var dotsHtml = dots ? dots.innerHTML.replace(/ data-aid="[^"]*"| data-rid="[^"]*"/g, '') : '';
      html += '<div class="q-card' + (k === i ? ' q-cur' : (k < i ? ' q-past' : '')) + '" data-idx="' + k + '">' +
        '<div class="q-name">' + (name ? name.innerHTML : '') + '</div><div class="q-club">' + (club ? club.textContent : '') + '</div>' +
        '<div class="q-dots">' + dotsHtml + '</div></div>';
    }
    if (queue.dataset.html !== html) { queue.dataset.html = html; queue.querySelector('.q-list').innerHTML = html; }
  }
  if (look === 'c') {
    queue = el('div', 'ath-queue', '<div class="q-list"></div>');
    queue.querySelector('.q-list').addEventListener('click', function (e) {
      if (e.target.closest('.r-dot')) return;   // 印（R1・F など）を押したときは、その印の動き（その選手・ラウンドへ）
      var c = e.target.closest('.q-card'); if (!c) return;
      var rs = rowsOfList(), cur = curDot(), r = rs[+c.dataset.idx]; if (!r) return;
      var dot = (cur && r.querySelector('.r-dot[data-rid="' + cur.dataset.rid + '"]')) || r.querySelector('.r-dot');
      if (dot) dot.click();
    });
    queue.insertBefore(makeDrawer(), queue.firstChild);
    document.querySelector('.top-bar').after(queue);
    var tabs = makeSteps(['e', 'd', 'h', 'p', 'c'], 'tabs');
    tabs.setAttribute('role', 'tablist');
    left.insertBefore(tabs, left.firstChild);
    var setTab = function (k) {
      root.dataset.tab = k;
      tabs.querySelectorAll('.flow-step').forEach(function (b) { b.setAttribute('aria-selected', String(b.dataset.step === k)); });
    };
    tabs.addEventListener('click', function (e) {
      var b = e.target.closest('.flow-step'); if (!b) return;
      var k = b.dataset.step;
      if (k === 'p') { var ps = $('pen-select'); if (ps) ps.focus(); return; }
      if (k === 'c') { setTab('all'); return; }
      setTab(root.dataset.tab === k ? 'all' : k);
    });
    tabs.querySelectorAll('.flow-step').forEach(function (b) { if (b.dataset.step !== 'p') b.setAttribute('role', 'tab'); });
    var allBtn = el('button', 'flow-step step-all', '<span class="fs-tag">' + L('全部', 'All') + '</span>');
    allBtn.type = 'button';
    allBtn.setAttribute('role', 'tab');
    allBtn.dataset.step = 'all';
    allBtn.addEventListener('click', function (e) { e.stopPropagation(); setTab('all'); });
    tabs.appendChild(allBtn);
    var origC = tabs.querySelector('.step-c');
    allBtn.after(origC);   // 確定の状態は、いちばん右
    setTab('e');
    // 選手が変わったら、E のタブに戻す
    var lastAth = null;
    new MutationObserver(function () {
      var n = txt('ath-name'); if (n !== lastAth) { if (lastAth !== null) setTab('e'); lastAth = n; }
    }).observe($('ath-name'), { childList: true, characterData: true, subtree: true });
  }

  // 状態のボタンを押したら、そのカードへ（A・B）
  if (look !== 'c') {
    document.addEventListener('click', function (e) {
      var b = e.target.closest('.flow-step'); if (!b) return;
      var target = { e: 'sec-e', d: 'sec-d', h: 'sec-h', p: 'pen-select', c: 'btn-confirm' }[b.dataset.step];
      var t = $(target); if (!t) return;
      t.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      t.classList.remove('flash'); void t.offsetWidth; t.classList.add('flash');
      if (b.dataset.step === 'p') t.focus();
    });
  }
  watch();
})();
