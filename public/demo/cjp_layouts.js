/*
 * デモだけ: CJP 画面の色の比較（public/demo/cjp_looks.css と組み）。手で書いたファイル（build_demo では作らない。build_demo が読み込みの1行を足す）。
 * 本物の judge_cjp.html は読み込まない。
 *
 * 配置は今のまま。「1 色の面」の系統で、E・D・HDTS の色の組み合わせだけを変えて比べる。
 * 色は ?look=0|1|2|3|4 → このブラウザに覚えた値 → 0 の順に決まる。右下のボタンで切り替える（読み込み直さない）。
 *   0 今（色分けなし）/ 1 水色・紫・青緑 / 2 水色・紫・灰 / 3 灰・紫・青緑 / 4 青緑・藍・灰
 * （配置から作り直す案 A 流れ・B 3列・C タブは、ご意見で「今の配置がいちばん」となったのでやめた。git の 92d54d4 に残っている）
 */
(function () {
  'use strict';
  var LOOKS = ['0', '1', '2', '3', '4'];
  var lang = 'en';
  try {
    var ql = new URLSearchParams(location.search).get('lang');
    lang = ql === 'ja' || ql === 'en' ? ql : (localStorage.getItem('demoLang2') === 'ja' ? 'ja' : 'en');
  } catch (e) { /* 無視 */ }
  var ja = lang === 'ja';
  // 名前は E・D・HDTS の順の色
  var NAMES = ja ? ['今', '1 水色・紫・青緑', '2 水色・紫・灰', '3 灰・紫・青緑', '4 青緑・藍・灰']
    : ['Now', '1 Sky · Violet · Teal', '2 Sky · Violet · Stone', '3 Slate · Violet · Teal', '4 Cyan · Indigo · Stone'];

  var look = new URLSearchParams(location.search).get('look');
  if (look == null) { try { look = localStorage.getItem('cjpLook'); } catch (e) { /* 無視 */ } }
  if (LOOKS.indexOf(look) < 0) look = '0';
  var root = document.documentElement;

  function apply(x) {
    if (x === '0') delete root.dataset.colors;
    else root.dataset.colors = x;
  }
  apply(look);

  var bar = document.createElement('div');
  bar.id = 'look-switch';
  bar.innerHTML = '<span>' + (ja ? '色（E・D・HDTS）' : 'Colors (E · D · HDTS)') + '</span>' + LOOKS.map(function (k, i) {
    return '<button type="button" data-look="' + k + '" aria-pressed="' + (k === look) + '">' + NAMES[i] + '</button>';
  }).join('');
  document.body.appendChild(bar);
  var keepUrl = function (x) { var u = new URL(location.href); u.searchParams.set('look', x); return u; };
  history.replaceState(null, '', keepUrl(look));
  bar.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    var x = b.dataset.look; if (x === look) return;
    look = x;
    try { localStorage.setItem('cjpLook', x); } catch (err) { /* 無視 */ }
    apply(x);
    history.replaceState(null, '', keepUrl(x));
    bar.querySelectorAll('button').forEach(function (bb) { bb.setAttribute('aria-pressed', String(bb.dataset.look === x)); });
  });
  try { localStorage.setItem('cjpLook', look); } catch (e) { /* 無視 */ }
})();
