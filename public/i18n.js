/**
 * 画面の 日本語 / English 切り替え（全ページ共通。各ページの <head> で <script src="i18n.js"></script> として読む）
 *
 * 画面のプログラムは日本語のまま。英語のときだけ、画面に出た日本語を、翻訳表（i18n/<ページ>.json）で英語に置き換える。
 *   - あとから出る文言も置き換える（MutationObserver）。alert / confirm / prompt の文言も。
 *   - 選手名・所属・大会名など、入力されたデータは、そのまま（翻訳表に無いので変わらない）。
 *   - 入力欄の中身（value）は変えない。<option> の文字を変えるときは、value を先に固定する（選んだ値が変わらないように）。
 *   - 日本語に戻すときは、置き換えた文字を元に戻す（読み込み直さない。入力中の内容は消えない）。
 * 翻訳表は tools/i18n.mjs で作る（英訳は tools/i18n/en.tsv）。
 *
 * 言語: URL の ?lang=en|ja → このブラウザに覚えた言語（localStorage uiLang）→ 日本語。
 * 会場ディスプレイ（display.html）は、URL の ?lang=en のときだけ英語（観客に見える画面なので、覚えた言語は使わない）。切り替えボタンも出さない。
 */
(function () {
  'use strict';
  const KEY = 'uiLang';
  const page = (location.pathname.split('/').pop() || 'index.html').replace(/\.html$/, '') || 'index';
  const URL_ONLY = { display: 1 };            // 観客に見える画面: URL の指定だけで決める・ボタンなし
  const NO_BUTTON = { display: 1 };
  let q = null;
  try { q = new URLSearchParams(location.search).get('lang'); } catch (e) { /* 無視 */ }
  let lang = (q === 'en' || q === 'ja') ? q : 'ja';
  if (!URL_ONLY[page]) {
    if (q === 'en' || q === 'ja') { try { localStorage.setItem(KEY, q); } catch (e) { /* 無視 */ } }
    else { try { if (localStorage.getItem(KEY) === 'en') lang = 'en'; } catch (e) { /* 無視 */ } }
  }

  const JP = /[぀-ヿ㐀-鿿]/;
  const norm = s => s.replace(/\s+/g, ' ').trim();
  let dict = null;           // { t: {日本語: 英語}, b: {まとまりの文字: 英語HTML}, p: [[型, 英語], …] }
  let pats = [];             // 型を正規表現にしたもの
  let frags = [];            // 部分の置き換え（男子 → Men など。データに混ざって出る決まった言葉）
  let on = false;            // いま英語にしているか
  const origText = new Map();    // 置き換えた文字 → 元の日本語（日本語に戻すとき用）
  const origAttr = new Map();    // 要素 → {属性: 元の日本語}
  const origHTML = new Map();    // まとまりで置き換えた要素 → 元の innerHTML
  let applying = false;

  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function compile(d) {
    pats = (d.p || []).filter(([k]) => {
      // 決まった文字が少なすぎる型（例: 「{0}{1} ー {2}」）は、データの文字（プルオーバー など）に当てはまってしまうので使わない。
      // 漢字が1字以上か、かなが2字以上あるものだけ使う
      const lit = k.replace(/\{\d+\}/g, '').replace(/[\sー・、。（）()／/:：\-–]/g, '');
      return /[\u3400-\u9fff]/.test(lit) || (lit.match(/[\u3040-\u30ff]/g) || []).length >= 2;
    }).map(([k, en]) => {
      const parts = k.split(/\{(\d+)\}/);
      let re = '^', order = [], lit = '';
      for (let i = 0; i < parts.length; i++) {
        if (i % 2) { re += '([\\s\\S]+?)'; order.push(+parts[i]); }
        else { re += esc(parts[i]).replace(/ /g, ' ?'); if (parts[i].length > lit.length) lit = parts[i].trim(); }   // 空白は1つまで（{n} が空のとき、空白が詰まるため「なくてもよい」）
      }
      return { re: new RegExp(re + '$'), order, en, lit };
    }).sort((a, b) => b.lit.length - a.lit.length);
    frags = Object.entries(d.f || {}).sort((a, b) => b[0].length - a[0].length);
  }

  /** 1つの文（前後の空白を除いたもの）を英語に。無ければ null */
  function trCore(core) {
    const t = dict.t[core];
    if (t != null) return t;
    for (const p of pats) {
      if (p.lit && core.indexOf(p.lit) < 0) continue;
      const m = p.re.exec(core);
      if (!m) continue;
      return p.en.replace(/\{(\d+)\}/g, (_, i) => { const j = p.order.indexOf(+i); const v = j >= 0 ? m[j + 1] : ''; return trPiece(v); });
    }
    return null;
  }
  // 型の {n} に入った部分も、訳せるものは訳す（「予選1」など）
  function trPiece(v) { const c = norm(v); if (!JP.test(c)) return v; const r = trCore(c); return r != null ? r : trFrag(v); }
  function trFrag(v) { if (!frags.length) return v; let o = v; for (const [ja, en] of frags) if (o.indexOf(ja) >= 0) o = o.split(ja).join(en); return o; }

  function tr(s) {
    if (!on || typeof s !== 'string' || !JP.test(s)) return s;
    const core = norm(s);
    const r = trCore(core);
    if (r != null) {
      const lead = s.match(/^\s*/)[0], trail = s.match(/\s*$/)[0];
      // 日本語は文のあいだに空白を入れないので、文の終わり（。など）のあとには空白を足す（次の文とくっつかないように）
      const gap = trail || /[。！？：]$/.test(core) ? ' ' : '';
      return (lead ? ' ' : '') + r + gap;
    }
    return trFrag(s);
  }

  const ATTRS = ['title', 'placeholder', 'aria-label', 'alt'];
  const SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, NOSCRIPT: 1 };
  const INLINE = { B: 1, STRONG: 1, EM: 1, I: 1, A: 1, CODE: 1, KBD: 1, BR: 1, SMALL: 1, SPAN: 1, SUP: 1, SUB: 1, U: 1, MARK: 1, S: 1, WBR: 1 };
  const skipEl = el => SKIP[el.tagName] || el.isContentEditable || el.getAttribute('translate') === 'no' || el.classList.contains('notranslate') || el.classList.contains('i18n-toggle');

  function doText(n) {
    const p = n.parentElement;
    if (!p || skipEl(p)) return;
    const v = n.nodeValue;
    if (!JP.test(v)) return;
    const t = tr(v);
    if (t === v) return;
    if (p.tagName === 'OPTION' && !p.hasAttribute('value')) p.setAttribute('value', p.value);   // 選んだ値が英語に変わらないように
    if (!origText.has(n)) origText.set(n, v);
    n.nodeValue = t;
  }
  function doAttrs(el) {
    for (const a of ATTRS) {
      const v = el.getAttribute(a);
      if (!v || !JP.test(v)) continue;
      const t = tr(v);
      if (t === v) continue;
      let o = origAttr.get(el); if (!o) origAttr.set(el, o = {});
      if (!(a in o)) o[a] = v;
      el.setAttribute(a, t);
    }
    if (el.tagName === 'INPUT' && /^(button|submit|reset)$/i.test(el.type) && JP.test(el.value)) {
      const v = el.value, t = tr(v);
      if (t !== v) { let o = origAttr.get(el); if (!o) origAttr.set(el, o = {}); if (!('value' in o)) o.value = v; el.value = t; }
    }
  }
  // 太字やリンクの混ざった段落を、まとまりで訳す
  function pureInline(el) {
    for (const c of el.children) { if (!INLINE[c.tagName] || c.id || !pureInline(c)) return false; }
    return true;
  }
  function doBlock(el) {
    if (!dict.b || !el.firstElementChild || !pureInline(el)) return false;
    const key = norm(el.textContent);
    const en = dict.b[key];
    if (en == null) return false;
    if (!origHTML.has(el)) origHTML.set(el, el.innerHTML);
    el.innerHTML = en;
    return true;
  }
  function walk(root) {
    if (root.nodeType === 3) return doText(root);
    if (root.nodeType !== 1 || skipEl(root)) return;
    doAttrs(root);
    if (doBlock(root)) return;
    let c = root.firstChild;
    while (c) { const next = c.nextSibling; walk(c); c = next; }
  }

  // ページ名。変わるときだけ書く（同じ値を書いても <title> が変わったことになり、見張りが呼ばれ続けるため）
  function fixTitle() {
    const v = document.title;
    if (!JP.test(v)) return;
    const t = tr(v);
    if (t === v) return;
    if (!origText.has('title')) origText.set('title', v);
    document.title = t;
  }

  let obs = null;
  function start() {
    on = true;
    document.documentElement.lang = 'en';
    applying = true;
    walk(document.body);
    fixTitle();
    applying = false;
    if (!obs) obs = new MutationObserver(muts => {
      if (!on) return;
      for (const m of muts) {
        if (m.type === 'characterData') doText(m.target);
        else if (m.type === 'attributes') { if (m.target.nodeType === 1 && !skipEl(m.target)) doAttrs(m.target); }
        else m.addedNodes.forEach(walk);
      }
      fixTitle();
    });
    obs.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  function stop() {
    on = false;
    if (obs) obs.disconnect();
    document.documentElement.lang = 'ja';
    for (const [n, v] of origText) { if (n === 'title') document.title = v; else if (n.isConnected) n.nodeValue = v; }
    for (const [el, o] of origAttr) if (el.isConnected) for (const a in o) { if (a === 'value') el.value = o[a]; else el.setAttribute(a, o[a]); }
    for (const [el, h] of origHTML) if (el.isConnected) el.innerHTML = h;
    origText.clear(); origAttr.clear(); origHTML.clear();
  }

  // alert / confirm / prompt の文言も
  ['alert', 'confirm', 'prompt'].forEach(k => {
    const f = window[k];
    window[k] = function (m) { const a = Array.prototype.slice.call(arguments); if (on && typeof m === 'string') { const r = trCore(norm(m)); a[0] = r != null ? r : trFrag(m); } return f.apply(window, a); };
  });

  let loading = null;
  function load() {
    if (dict) return Promise.resolve(dict);
    if (!loading) loading = fetch('i18n/' + page + '.json').then(r => r.ok ? r.json() : { t: {}, b: {}, p: [] })
      .catch(() => ({ t: {}, b: {}, p: [] }))
      .then(d => { dict = d; compile(d); return d; });
    return loading;
  }
  const ready = fn => { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn); else fn(); };

  // 英語のときは、置き換えが済むまで画面を隠す（日本語が一瞬見えないように。読み込めないときも1.5秒で出す）
  if (lang === 'en') {
    const st = document.createElement('style');
    st.id = 'i18n-wait';
    st.textContent = 'body{visibility:hidden!important}';
    document.head.appendChild(st);
    const show = () => { const s = document.getElementById('i18n-wait'); if (s) s.remove(); };
    setTimeout(show, 1500);
    Promise.all([load(), new Promise(ready)]).then(() => { start(); show(); updateBtn(); });
  }

  // ---------- 切り替えボタン（右下の小さなボタン） ----------
  let btn = null;
  function updateBtn() { if (btn) { btn.textContent = on ? 'JA' : 'EN'; btn.setAttribute('aria-label', on ? '日本語で表示' : 'Show in English'); btn.lang = on ? 'ja' : 'en'; } }
  function setLang(l) {
    try { localStorage.setItem(KEY, l); } catch (e) { /* 無視 */ }
    try { const u = new URL(location.href); if (u.searchParams.has('lang')) { u.searchParams.set('lang', l); history.replaceState(history.state, '', u); } } catch (e) { /* 無視 */ }
    lang = l;
    if (l === 'en') load().then(() => { start(); updateBtn(); }); else { stop(); updateBtn(); }
  }
  if (!NO_BUTTON[page]) ready(() => {
    btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'i18n-toggle';
    btn.setAttribute('translate', 'no');
    const css = document.createElement('style');
    css.textContent = '.i18n-toggle{position:fixed;right:8px;bottom:8px;z-index:2147483000;font:700 11px/1 system-ui,-apple-system,"Segoe UI",sans-serif;width:30px;height:30px;padding:0;border-radius:50%;border:1px solid rgba(0,0,0,.25);background:rgba(255,255,255,.9);color:#17324f;cursor:pointer;box-shadow:0 1px 4px rgba(0,0,0,.18);opacity:.85}'
      + '.i18n-toggle:hover{opacity:1}@media print{.i18n-toggle{display:none}}';
    document.head.appendChild(css);
    btn.addEventListener('click', () => setLang(on ? 'ja' : 'en'));
    document.body.appendChild(btn);
    updateBtn();
    // 下までスクロールできるページでは、いちばん下のボタンにかぶらないよう、下に少し余白を足す
    const pad = () => {
      const se = document.scrollingElement || document.documentElement;
      if (se.scrollHeight > innerHeight + 2 && parseFloat(getComputedStyle(document.body).paddingBottom) < 44) document.body.style.paddingBottom = '44px';
    };
    setTimeout(pad, 800); setTimeout(pad, 3000);
  });

  window.i18n = { get lang() { return on ? 'en' : 'ja'; }, tr: s => tr(s), set: setLang };
})();
