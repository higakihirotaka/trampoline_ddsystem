// デモページ（public/demo/）を作る。本物の画面（display / entry / judge_panel / judge_cjp / d_calc）を、
// Firestore のかわりにダミーデータ（fake-firestore.js）で動く形に加工して書き出す。
//
//   使い方:  node tools/fetch_demo_data.mjs <大会ID>            … 本番の大会データを「読み取りだけ」で取得（tools/demo_raw.json）
//            node tools/build_demo.mjs                           … public/demo/ を作る
//
// 画面のプログラムは本物のまま。変えるのは、読み込み先（Firestore → ダミー）、最初のURLの値、「デモ一覧」への戻りリンクだけ。
// 本物の画面を直したあとは、もう一度このスクリプトを実行すると、デモにも反映される。
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PUB = path.join(ROOT, 'public'), OUT = path.join(PUB, 'demo');
const RAW = path.join(ROOT, 'tools', 'demo_raw.json');
const R = JSON.parse(fs.readFileSync(RAW, 'utf8'));

const REAL_EVENT = R.tour.id || R.eventId;
const EVENT = 'demo';
// 日時は「デモのページを開いた時刻からの差（ミリ秒）」で書く（{__rel: 差}）。ページを開いたときに fake-firestore.js が実際の時刻に直す。
// 作った瞬間の時刻（Date.now()）を書き込むと、作り直すたびに中身が変わってしまうため。NOW = 0 は「ページを開いた時刻」。
const NOW = 0;
const ts = ms => ({ __rel: ms });

// ---------- ダミーデータ ----------
const swapEvent = v => JSON.parse(JSON.stringify(v).split(REAL_EVENT).join(EVENT));
const isA = a => a.type === 'individual' && a.class === 'Aクラス' && a.gender === '男子';
const finalists = R.athletes.filter(a => isA(a) && a.isInFinal && a.finalOrder != null).sort((a, b) => a.finalOrder - b.finalOrder);
if (finalists.length < 5) throw new Error('A男子の決勝選手が見つかりません');
const ids = new Set(finalists.map(a => a.id));
const nakata = finalists.find(a => a.name1.includes('中田'));
if (!nakata) throw new Error('中田選手が見つかりません');
const nextAth = finalists.find(a => a.finalOrder === nakata.finalOrder + 1);   // 中田の次に試技する選手（D審判のデモ用）

const athletesOf = list => Object.fromEntries(list.map(a => { const { id, ...x } = a; return [`tournaments/${EVENT}/athletes/${id}`, x]; }));
const resultsOf = (pred, tweak = x => x) => Object.fromEntries(R.results.filter(r => ids.has(r.athleteId) && pred(r))
  .map(r => { const x = swapEvent(r); const id = x.id; delete x.id; return [`results/${id}`, tweak(x, r)]; }));
const subsOf = pred => Object.fromEntries(R.submissions.filter(s => ids.has(s.athleteId) && pred(s))
  .map(s => { const x = swapEvent(s); const id = x.id; delete x.id; return [`submissions/${id}`, x]; }));

const tourBase = () => {
  const { id, liveState, ...t } = swapEvent(R.tour);
  // 決勝の8人以外の氏名・運営の氏名は、デモに含めない（大会の設定データには、選手紹介用の名簿や審判長などの氏名が入っている）
  const introSettings = { ...(t.introSettings || {}), athletes: [], showRoster: false, showPerClassRoster: false, isRunning: false };
  const staff = Object.fromEntries(Object.entries(t.judgeConfig?.staff || {}).map(([k, v]) => [k, typeof v === 'string' ? '' : v]));
  return {
    ...t,
    introSettings,
    // 審判の割り当て（judgeConfig.classes には、担当審判の氏名が入っている）は含めない。並び順の設定だけ残す
    judgeConfig: { rosterOrder: t.judgeConfig?.rosterOrder || {}, rosterHidden: t.judgeConfig?.rosterHidden || {}, staff },
    venueScreen: 'score', venueScreenAt: ts(NOW), calculating: false, inquiry: false,
    rankingCarousel: { active: false }, liveState: {},
  };
};

// 英語表記の既定値（技マスタに英語が未入力でも、D計算のデモで英語表示を確認できるように）
const EN_SYMBOL = { 'シート': 'Seat', 'ハーフシート': 'Half seat', 'フルシート': 'Full seat', 'スィーブル': 'Swivel', 'スタンド': 'Stand', 'ハーフスタンド': 'Half stand', 'ハーフピルエット': 'Half pirouette', 'フルピルエット': 'Full pirouette', 'フロントドロップ': 'Front drop', 'ハーフフロント': 'Half front', 'ハーフフロント（L）': 'Half front (L)', 'バックドロップ': 'Back drop', 'ハーフターンテーブル': 'Half turntable', 'フロント': 'Front', '1,1/2プルエット': '1 1/2 pirouette', 'ローラー': 'Roller' };
const EN_NOTE = { 'タックバウンス': 'Tuck bounce', 'パイクバウンス': 'Pike bounce', 'ストラドルバウンス': 'Straddle bounce', 'プルオーバー': 'Pullover', 'プルオーバー（L）': 'Pullover (L)', '3/4バック': '3/4 Back', '3/4フロント': '3/4 Front', 'コディ': 'Cody', '1,1/4': '1 1/4', '前方向': 'Forward', '後方向': 'Backward', '全日本インカレC規定専用': 'All-Japan Intercollegiate, C compulsory only' };
const skillDocs = Object.fromEntries(R.skillMaster.map(s => {
  const { id, ...x } = s;
  if (!x.symbolEn && EN_SYMBOL[x.symbol]) x.symbolEn = EN_SYMBOL[x.symbol];
  if (!x.noteEn && EN_NOTE[x.note]) x.noteEn = EN_NOTE[x.note];
  return [`skillMaster/${id}`, x];
}));

// 得点表示: 決勝の選手が試技順に確定していき、中田選手が確定した直後（順位が出る）
const STEP = 3 * 60 * 1000, T0 = NOW - 60 * 1000 - STEP * nakata.finalOrder;
const displayDocs = () => {
  const done = finalists.filter(a => a.finalOrder <= nakata.finalOrder);
  const pub = new Map(done.map(a => [a.id, T0 + STEP * a.finalOrder]));
  return {
    [`tournaments/${EVENT}`]: tourBase(),
    ...athletesOf(finalists),
    ...resultsOf(r => r.round !== 'final' || pub.has(r.athleteId), (x) => {
      if (x.round === 'final') { x.published = true; x.publishedAt = ts(pub.get(x.athleteId)); x.verifiedAt = x.publishedAt; delete x.displaySkip; }
      else { x.published = true; x.publishedAt = ts(T0 - 3600 * 1000); delete x.displaySkip; }
      return x;
    }),
    // 提出された競技カード（申請の内容）。画面は、実施した技が申請と違うと、技とDの値を赤くする
    ...subsOf(s => s.round === 'final'),
    ...skillDocs,
  };
};

// D審判: 中田の次の選手の、決勝のカードが出ている。D審判の確定はまだ（確定ボタンを押せる）。
// 中田より後の選手は、決勝の結果ドキュメントが無い（D審判も、E審判も、まだ入力していない）状態にする
const panelDocs = () => ({
  [`tournaments/${EVENT}`]: tourBase(),
  ...athletesOf(finalists),
  ...resultsOf(r => r.round !== 'final' || finalists.find(a => a.id === r.athleteId).finalOrder <= nakata.finalOrder),
  ...subsOf(() => true),
  ...skillDocs,
});

// CJP: 中田選手の決勝（実データ）。全員の結果が揃っている
// 着地位置の図（CJP画面の下）のための、作りものの座標。元の大会では座標を保存していなかったので、HDの減点に合う場所を決まった乱数で作る
// （減点0=中央の四角、1=その左右、2=さらに外、3=隅）。画面にも「デモ用に作った位置」と出す
const withFakeLanding = x => {
  let s = [...(x.athleteId + x.round)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  const rnd = (a, b) => { s = (s * 1664525 + 1013904223) >>> 0; return Math.round(a + (b - a) * (s / 4294967296)); };
  const sg = () => rnd(0, 1) ? 1 : -1;
  const at = { 0: () => [rnd(-48, 48), rnd(-40, 40)], 1: () => [sg() * rnd(58, 102), rnd(-40, 40)],
    2: () => rnd(0, 1) ? [sg() * rnd(112, 165), rnd(-40, 40)] : [rnd(-90, 90), sg() * rnd(58, 80)], 3: () => [sg() * rnd(112, 160), sg() * rnd(58, 85)] };
  for (const p of Object.values(x.hdtsPerSkillByPanel || {})) {
    if (!Array.isArray(p.hd)) continue;
    const pos = p.hd.map(d => d == null ? [null, null] : at[Math.min(3, d)]());
    p.landX = pos.map(q => q[0]); p.landY = pos.map(q => q[1]);
  }
  return x;
};
const cjpDocs = () => ({
  [`tournaments/${EVENT}`]: tourBase(),
  ...athletesOf(finalists),
  ...resultsOf(() => true, withFakeLanding),
  ...subsOf(() => true),
  ...skillDocs,
});

// 競技カード提出: 中田選手の決勝のカードを、これから入力する状態（提出なし・ふりがなも空欄）。締切は外す。
// 予選のカードは残す（「予選演技をコピーする」「同じチームの選手の構成を読込」を試せるように）
const entryDocs = () => {
  const { submissionDeadline, revisionDeadline, finalSubmissionDeadline, ...tour } = tourBase();
  const mine = `submissions/${EVENT}_${nakata.id}_final`;
  const subs = subsOf(() => true);
  if (!subs[mine]) throw new Error('中田選手の決勝の提出データが見つかりません: ' + mine);
  delete subs[mine];
  return { [`tournaments/${EVENT}`]: tour, ...athletesOf(finalists), ...subs, ...skillDocs };
};
// 英語表示のローマ字はふりがなから作るので、ふりがなを空欄にするのは、言語を合わせた後
const BLANK_MY_KANA = `const me = docs["tournaments/${EVENT}/athletes/${nakata.id}"];
me.kana1 = ''; me.clubKana1 = '';
`;

const strip = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const dataModule = (name, docs, after = '') => `// 自動生成（tools/build_demo.mjs）。本番の大会データをもとにした、デモ用のダミーデータ。
import { seed } from "./fake-firestore.js";
import { localizeDocs } from "./demo-i18n.js";   // 英語表示のときは、選手名（ローマ字）・大学名・大会名を英語にして取り込む
const docs = localizeDocs(${JSON.stringify(strip(docs))});
${after}seed(docs);
`;

// ---------- 画面の加工 ----------
const badge = langButtons => `
<style>
  #demo-badge{position:fixed;left:10px;bottom:10px;z-index:2147483000;display:flex;gap:8px;align-items:center;font:600 12px/1.2 system-ui,'Noto Sans JP',sans-serif;
    background:rgba(17,24,39,.86);color:#fff;border-radius:999px;padding:6px 8px 6px 12px;box-shadow:0 2px 10px rgba(0,0,0,.3);opacity:.9}
  #demo-badge:hover{opacity:1}
  #demo-badge b{background:#f59e0b;color:#111;border-radius:999px;padding:2px 8px;font-size:11px;letter-spacing:.04em}
  #demo-badge a{color:#fff;text-decoration:none}
  #demo-badge .lang{display:inline-flex;margin-left:2px}
  #demo-badge .lang button{font:inherit;font-size:11px;font-weight:700;padding:3px 9px;background:transparent;color:#cbd5e1;border:1px solid #64748b;cursor:pointer}
  #demo-badge .lang button:first-child{border-radius:999px 0 0 999px}
  #demo-badge .lang button:last-child{border-radius:0 999px 999px 0;border-left:0}
  #demo-badge .lang button[aria-pressed="true"]{background:#fff;color:#111;border-color:#fff}
</style>
<div id="demo-badge"><b>DEMO</b><a href="index.html" title="デモ一覧に戻る">ダミーデータ ・ ← デモ一覧</a>${langButtons ? '<span class="lang" role="group" aria-label="Language"><button type="button" data-lang="ja">日本語</button><button type="button" data-lang="en">EN</button></span>' : ''}</div>`;

const patch = (html, { params, dataFile, back = [], usesFirestore = true, edits = [], replaceAll = [], langButtons = true, showBadge = true }) => {
  const g = 'https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js';   // 本物の画面と同じ版（上げたらここも）
  if (usesFirestore && !html.includes(g)) throw new Error('firestore import not found');
  html = html.replace(/\n?[ \t]*<script src="i18n.js"><\/script>/, '');   // 本物の言語切り替え（デモは demo-i18n.js を使う）
  html = html.split(g).join('./fake-firestore.js');
  // URL の初期値（本物の画面は ?event=…&panel=… を読む）
  const init = `<script>(function(){var u=new URL(location.href),d=${JSON.stringify(params)};Object.keys(d).forEach(function(k){if(!u.searchParams.has(k))u.searchParams.set(k,d[k]);});history.replaceState(null,'',u);})();</script>`;
  html = html.replace('<head>', '<head>\n  <meta name="robots" content="noindex, nofollow">\n  <link rel="icon" href="../favicon-32.png">\n  ' + init);
  // 最初に、ダミーデータを入れる
  html = html.replace(/(<script type="module">\s*)/, `$1import "./${dataFile}";\n    `);
  // デモ用の細かい変更（最初の絞り込みなど）。対象が見つからなければ、本物の画面が変わったということなので、止める
  for (const [from, to] of edits) { if (!html.includes(from)) throw new Error('edit target not found: ' + from.slice(0, 60)); html = html.replace(from, () => to); }
  for (const [from, to] of back) { if (!html.includes(from)) throw new Error('back link not found: ' + from); html = html.split(from).join(to); }
  for (const [from, to] of replaceAll) { if (!html.includes(from)) throw new Error('replaceAll target not found: ' + from); html = html.split(from).join(to); }
  return showBadge ? html.replace('</body>', badge(langButtons) + '\n</body>') : html;
};

// CJP の見た目の比較（色分けの4案）の切り替え。?look=0〜4（0 は今の見た目）→ このブラウザに覚えた値 → 0
const LOOK_SWITCH = `<script>
(function () {
  var NAMES = { ja: ['今', '1 色の面', '2 左の帯', '3 札', '4 結果だけ色'], en: ['Now', '1 Zones', '2 Left bars', '3 Tags', '4 Results only'] };
  var lang = 'en';
  try { var q = new URLSearchParams(location.search).get('lang'); lang = q === 'ja' || q === 'en' ? q : (localStorage.getItem('demoLang2') === 'ja' ? 'ja' : 'en'); } catch (e) {}
  var v = new URLSearchParams(location.search).get('look');
  if (v == null) { try { v = localStorage.getItem('cjpLook'); } catch (e) {} }
  if (!/^[0-4]$/.test(v || '')) v = '0';
  var bar = document.createElement('div');
  bar.id = 'look-switch';
  bar.innerHTML = '<span>' + (lang === 'ja' ? '見た目' : 'Look') + '</span>' + NAMES[lang].map(function (n, i) { return '<button type="button" data-look="' + i + '">' + n + '</button>'; }).join('');
  document.body.appendChild(bar);
  function set(x) {
    if (x === '0') delete document.documentElement.dataset.look; else document.documentElement.dataset.look = x;
    try { localStorage.setItem('cjpLook', x); } catch (e) {}
    var u = new URL(location.href); u.searchParams.set('look', x); history.replaceState(null, '', u);
    bar.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.look === x)); });
  }
  bar.addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) set(b.dataset.look); });
  set(v);
})();
</script>`;

const read = f => fs.readFileSync(path.join(PUB, f), 'utf8');
fs.mkdirSync(OUT, { recursive: true });

// 本物のファイルをそのまま使うもの
for (const f of ['shared.js', 'scoring.js', 'venue_scene.js', 'landing_map.js', 'cjp_panel.css']) fs.copyFileSync(path.join(PUB, f), path.join(OUT, f));
// warmup_timer.js: サーバー時刻の測定（数秒間、同じページへ HEAD を連続で送る）は、デモでは不要なので止める
{
  const s = read('warmup_timer.js');
  const a = 'export async function syncServerClock() {\n    try {';
  if (!s.includes(a)) throw new Error('syncServerClock not found');
  fs.writeFileSync(path.join(OUT, 'warmup_timer.js'), s.replace(a, () => 'export async function syncServerClock() {\n    return;   // デモ: 測定しない（端末の時計をそのまま使う）\n    try {'));
}
// live_doc.js: 分割の既定を dual（読み書きとも大会ドキュメント1つ）にして、ダミーのメモリで素直に動かす
{
  const s = read('live_doc.js');
  if (!s.includes("export const DEFAULT_MODE = 'live';")) throw new Error('DEFAULT_MODE not found');
  fs.writeFileSync(path.join(OUT, 'live_doc.js'), s.replace("export const DEFAULT_MODE = 'live';", "export const DEFAULT_MODE = 'dual';"));
}

fs.writeFileSync(path.join(OUT, 'demo-data-display.js'), dataModule('display', displayDocs()));
fs.writeFileSync(path.join(OUT, 'demo-data-panel.js'), dataModule('panel', panelDocs()));
fs.writeFileSync(path.join(OUT, 'demo-data-cjp.js'), dataModule('cjp', cjpDocs()));
fs.writeFileSync(path.join(OUT, 'demo-data-dcalc.js'), dataModule('dcalc', { ...skillDocs }));
fs.writeFileSync(path.join(OUT, 'demo-data-entry.js'), dataModule('entry', entryDocs(), BLANK_MY_KANA));

fs.writeFileSync(path.join(OUT, 'display.html'), patch(read('display.html'), { params: { event: EVENT }, dataFile: 'demo-data-display.js' }));
fs.writeFileSync(path.join(OUT, 'entry.html'), patch(read('entry.html'), {
  params: { event: EVENT, athlete: nakata.id, round: 'final' }, dataFile: 'demo-data-entry.js',
  edits: [
    // デモ: 選手一覧のページは無いので、提出後は移動せず、「提出済み」の画面（内容を修正できる状態）にする
    ['alert("競技カードを提出しました。");\n            location.href = backListUrl;',
     `alert("競技カードを提出しました。（デモのため、どこにも登録されません）");
            lockInputs(true);
            btn.style.display = "none";
            btn.textContent = 'この内容で提出する';
            document.getElementById('modify-btn').style.display = "block";
            ['copy-prev-area', 'team-ref-area', 'past-self-area'].forEach(id => { document.getElementById(id).style.display = 'none'; });`],
    // デモ: 引用メニューの一時保存（sessionStorage）は使わない。日本語と英語のデータが混ざるうえ、
    // 同じサイトの本物の画面と保存場所が同じなので、デモの大会一覧が本物の画面に出てしまう
    ['function refCacheGet(key, ttlMs) {', 'function refCacheGet(key, ttlMs) {\n        return undefined;'],
    ['function refCacheSet(key, data) {', 'function refCacheSet(key, data) {\n        return;'],
    // デモ: 英語表示では、ふりがなの欄は使わないので隠し、空欄でも提出できるようにする
    ['if (!isSynchro && (!kana || !clubKana)) {', "if (!isSynchro && document.documentElement.lang !== 'en' && (!kana || !clubKana)) {"],
    ['</style>', '    html[lang="en"] #indiv-kana-area .info-input-row, html[lang="en"] #indiv-kana-area .input-note { display: none; }\n    </style>'],
    // 左下の「DEMO」の表示が、下のボタンに重ならないように、下に余白を足す
    ['</style>', '    body { padding-bottom: 64px !important; }\n    </style>'],
  ],
  back: [['`event.html?event=${eventId}`;', "'index.html';"]],
}));
fs.writeFileSync(path.join(OUT, 'judge_panel.html'), patch(read('judge_panel.html'), {
  params: { event: EVENT, panel: 'A', role: 'D', athlete: nextAth?.id || nakata.id, round: 'final' }, dataFile: 'demo-data-panel.js',
  edits: [["let fType = 'individual', fClass = '', fGender = '', fFinalOnly = false;", "let fType = 'individual', fClass = '', fGender = '', fFinalOnly = true;   // デモ: 最初から「決勝」の一覧"]],
  back: [['judge_role_select.html?event=${eventId}', 'index.html']],
}));
fs.writeFileSync(path.join(OUT, 'judge_cjp.html'), patch(read('judge_cjp.html'), {
  params: { event: EVENT, panel: 'A', role: 'CJP', athlete: nakata.id, round: 'final' }, dataFile: 'demo-data-cjp.js',
  edits: [
    ["let fType = 'individual', fClass = '', fGender = '', fFinalOnly = false;", "let fType = 'individual', fClass = '', fGender = '', fFinalOnly = true;   // デモ: 最初から「決勝」の一覧"],
    // デモ: Qira（HDTS）は無いので、選手情報を送らない（送れなかった表示も出さない）
    ['    async function sendQiraMeta() {', '    async function sendQiraMeta() {\n        return;   // デモ: Qira は無いので送らない'],
    ['warn: hdChk.warnings });', "warn: hdChk.warnings, note: '（デモ用に作った位置）' });"],
    // 見た目の比較（色分けの4案。public/demo/cjp_looks.css。手で書いたファイルで、この道具では作らない）: ?look=0〜4 と、右下の切り替え
    ['<link rel="stylesheet" href="cjp_panel.css">', '<link rel="stylesheet" href="cjp_panel.css">\n    <link rel="stylesheet" href="cjp_looks.css">'],
    ['</body>', LOOK_SWITCH + '\n</body>'],
  ],
  back: [['ranking.html?event=${eventId}', 'index.html#ranking-not-in-demo']],
}));
fs.writeFileSync(path.join(OUT, 'd_calc.html'), patch(read('d_calc.html'), {
  params: { event: EVENT }, dataFile: 'demo-data-dcalc.js', usesFirestore: false, langButtons: false,
  // デモの既定は英語（日本語を選んだときだけ日本語）。言語の保存名は、ほかのデモ画面（demo-i18n.js）と同じにする
  edits: [["(localStorage.getItem('dcalcLang') === 'en' ? 'en' : 'ja')", "(localStorage.getItem('dcalcLang') === 'ja' ? 'ja' : 'en')"]],
  replaceAll: [["'dcalcLang'", "'demoLang2'"]],
  back: [["`admin_menu.html?event=${eventId}`", "'index.html'"]],
}));

// ---------- 検討用: 決勝モード・上山杯パターン（study_final_mode.html から、study_final_display.html を枠の中に開く） ----------
// 本物の会場ディスプレイ（display.html）の「決勝モード」と「上山杯パターン（墨と金）」を、ダミーデータで確かめるページ。デモ一覧からはリンクしない。
// 決勝モード・色テーマは、本物と同じく大会の displaySettings（finalMode / colorTheme）で切り替える（このページの URL の fm / logo）。
// 最後の選手（中山）の前の7人までが確定している。ページを開いて数秒後に、中山選手の結果を公開にする（CJP の「確定&表示」と同じ）。
// 決勝モードが ON のとき: 決勝の個人スコア画面は、順位を出さず得点を中央に大きく → 順位表で、確定した選手が画面の外から割り込む。
const lastAth = finalists[finalists.length - 1];
if (!lastAth.name1.includes('中山')) throw new Error('決勝の最後の選手が中山選手ではありません: ' + lastAth.name1);
const lastResultId = `${EVENT}_${lastAth.id}_final`;
const T1 = NOW - 60 * 1000 - STEP * lastAth.finalOrder;
const studyDocs = () => {
  const docs = {
    [`tournaments/${EVENT}`]: tourBase(),
    ...athletesOf(finalists),
    ...resultsOf(() => true, x => {
      delete x.displaySkip;
      if (x.round !== 'final') { x.published = true; x.publishedAt = ts(T1 - 3600 * 1000); }
      else if (x.athleteId === lastAth.id) { x.published = false; delete x.publishedAt; delete x.verifiedAt; }   // まだ確定していない
      else { x.published = true; x.publishedAt = ts(T1 + STEP * finalists.find(a => a.id === x.athleteId).finalOrder); x.verifiedAt = x.publishedAt; }
      return x;
    }),
    ...subsOf(s => s.round === 'final'),
    ...skillDocs,
  };
  if (!docs[`results/${lastResultId}`]) throw new Error('中山選手の決勝の結果が見つかりません: ' + lastResultId);
  return docs;
};
fs.writeFileSync(path.join(OUT, 'study-data-final.js'), `// 自動生成（tools/build_demo.mjs）。決勝モード・上山杯パターンの検討用のダミーデータ（日本語のみ）。
import { seed, db, doc, updateDoc, Timestamp } from "./fake-firestore.js";
const p = new URLSearchParams(location.search);
const docs = ${JSON.stringify(strip(studyDocs()))};
const ds = docs["tournaments/${EVENT}"].displaySettings = { ...(docs["tournaments/${EVENT}"].displaySettings || {}) };
// 本物と同じ設定項目で切り替える（画面コントロールの「決勝モード」「会場ディスプレイの配色」）
ds.finalMode = p.get('fm') === '1';
ds.colorTheme = ['red', 'ueyama', 'dreamers'].includes(p.get('logo')) ? p.get('logo') : 'blue';
if (p.get('speed') === 'fast') { ds.animTotalSec = 4; ds.holdSec = 1; }
// 得点画面で止める（見た目を、ゆっくり見るため）
if (p.get('speed') === 'hold') { ds.holdSec = 3600; }
// 難度ボーナスの枠の色の検討用（?bonus=1）: 最後の選手を、3回宙返りが8本の架空の選手にする（男子は6本目から1本 +0.3 → +0.9）
// ?hdts=0 で、技別の ToF / HD の段を出さない
if (p.get('bonus') === '1') {
  const r = docs["results/${lastResultId}"], a = docs["tournaments/${EVENT}/athletes/${lastAth.id}"];
  const skills = ["7", "12", "8", "46", "13", "15", "14", "16", "27", "11"];
  const dd = skills.map(id => Number(docs["skillMaster/" + id].dd));
  const D = Math.round((dd.reduce((x, y) => x + y, 0) + 0.9) * 10) / 10;
  Object.assign(a, { name1: '見本　太郎', kana1: 'みほん　たろう', club1: 'サンプル大学', clubKana1: 'さんぷるだいがく', clubNames: ['サンプル大学'] });
  r.officialTotal = Math.round((r.officialTotal - r.officialD + D) * 100) / 100;
  r.officialSkills = skills; r.officialD = r.officialTotalDD = D;
  docs["submissions/${lastResultId}"].skills = skills.map((id, i) => ({ id, skill: docs["skillMaster/" + id].symbol, dd: dd[i] }));
  if (p.get('hdts') === '0') delete r.hdtsPerSkillByPanel;
}
seed(docs);
// 中山選手の確定（CJP の「確定&表示」と同じく、結果を公開にする）
const at = Number(p.get('at') ?? 3);
setTimeout(() => {
  const now = Timestamp.now();
  updateDoc(doc(db, 'results', ${JSON.stringify(lastResultId)}), { published: true, publishedAt: now, verifiedAt: now });
}, at * 1000);
`);
fs.writeFileSync(path.join(OUT, 'study_final_display.html'), patch(read('display.html'), {
  params: { event: EVENT }, dataFile: 'study-data-final.js', showBadge: false,
  edits: [
    // 最初は、直前の選手（美田）の得点ではなく、そのあとの順位表から始める（割り込みの演出はしない）
    ['          fmRevealedFor = _initialResultDoc.data()?.athleteId ?? null;\n          enqueueResult(_initialResultDoc);',
     '          fmRevealedFor = _initialResultDoc.data()?.athleteId ?? null;\n' +
     '          // 検討用: 直前の選手の得点は出さず、そのあとの順位表から始める\n' +
     '          lastShownResData = _initialResultDoc.data(); lastShownAth = athleteMap[lastShownResData.athleteId] || {};\n' +
     '          startRankingLoop();'],
    // 幅の狭い画面（スマホなど）で直接開いたときは、PCの全画面（1600×900）をそのまま縮めて見せるページ（study_view.html・手書き）へ移る
    ['  <title>Trampoline Competition Monitor</title>', "  <title>Trampoline Competition Monitor</title>\n  <script>if (window === top && innerWidth < 1200) location.replace('study_view.html' + location.search);</script>"],
    // デモの置き場所（/demo/）から、大会ロゴ（/logo_ueyama.png・/logo_dreamers_*.png）を読む
    ['  </style>', '    :root{ --ueyama-logo: url("../logo_ueyama.png"); --dreamers-text: url("../logo_dreamers_text.png"); --dreamers-main: url("../logo_dreamers_main.png"); --dreamers-wide: url("../logo_dreamers_wide.png"); }\n  </style>'],
  ],
}));

// ---------- 中継担当向けの見本（public/relay.html・手書き。その枠の中で開く） ----------
// 本物の会場ディスプレイを、上山杯・ドリーマーズカップの配色、予選・決勝モードで見せる。データは relay-data.js（tools/make_relay_data.mjs で作ったもの）
fs.writeFileSync(path.join(OUT, 'relay_display.html'), patch(read('display.html'), {
  params: { event: 'relay' }, dataFile: 'relay-data.js', showBadge: false,
  edits: [
    // ?view=rank のときは、得点の画面を出さず、そのあとの順位表から始める
    ['          enqueueResult(_initialResultDoc);',
     `          fmRevealedFor = null;   // 見本では、開いたときの順位表でも、決勝モードの割り込みの演出をする
          if (new URLSearchParams(location.search).get('view') === 'rank') {
            lastShownResData = _initialResultDoc.data(); lastShownAth = athleteMap[lastShownResData.athleteId] || {};
            startRankingLoop();
          } else enqueueResult(_initialResultDoc);`],
    ['  </style>', '    :root{ --ueyama-logo: url("../logo_ueyama.png"); --dreamers-text: url("../logo_dreamers_text.png"); --dreamers-main: url("../logo_dreamers_main.png"); --dreamers-wide: url("../logo_dreamers_wide.png"); }\n  </style>']],
}));

// ---------- 検討用: 個人スコアに顔写真を出す見本（study_photo.html・手書き。その枠の中で開く） ----------
fs.writeFileSync(path.join(OUT, 'study_photo_display.html'), patch(read('display.html'), {
  params: { event: 'relay', view: 'score' }, dataFile: 'study-photo.js', showBadge: false,
  edits: [
    ['        <div class="class-no">${classGender} / ${orderLabel}</div>', '        ${window.__photoCorner}\n        <div class="class-no">${classGender} / ${orderLabel}</div>'],
    ["          ${ath.type === 'synchro' && ath.name2\n            ? `<h1", "          ${window.__photoBeside}${ath.type === 'synchro' && ath.name2\n            ? `<h1"],
    ['          enqueueResult(_initialResultDoc);', '          Promise.resolve(window.__photoIntro()).then(() => enqueueResult(_initialResultDoc));'],
    ['  </style>', '    :root{ --ueyama-logo: url("../logo_ueyama.png"); --dreamers-text: url("../logo_dreamers_text.png"); --dreamers-main: url("../logo_dreamers_main.png"); --dreamers-wide: url("../logo_dreamers_wide.png"); }\n  </style>'],
  ],
}));

console.log('demo built:', { finalists: finalists.map(a => `${a.finalOrder}:${a.name1}`), nakata: nakata.id, next: nextAth?.id });
