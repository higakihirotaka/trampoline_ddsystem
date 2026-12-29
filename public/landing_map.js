/**
 * 着地位置の図（CJP画面・リアルタイムスコアの detail）: HDTS（Qira）から取り込んだ 1本ごとの着地位置を、トランポリンを上から見た図に出す。
 *
 * 元データは results の hdtsPerSkillByPanel.{台}（cm。トランポリン中央が 0。x = ベッドの長い方向、y は上がプラス）
 *   個人    : landX / landY / landZone と、減点 hd
 *   シンクロ: landX1 / landY1 / landZone1 と hd1（トランポリン1）、landX2 … と hd2（トランポリン2）。図は 2枚になる
 * 減点（0.1点を 1 とする整数）は Qira の値をそのまま使い、位置から計算し直さない。
 * 移動減点のルールは 2つ（2026年10月31日までの旧ルール: 0・1・2・3、2026年11月1日からの新ルール: 0・1・3・5）。
 * どちらのルールかは、Qira の rulesSettings.hdDeductions（新ルールは 'max5'）か、減点の値から決める（hdRuleOf）。
 * 点の色は「ベッドのどこに着地したか」で揃える（中央・その左右・両端と上下の辺・四すみ）。ルールが違っても同じ場所は同じ色。
 * 図の向き（どちらが CJP 席の側か）は Qira のデータからは分からないので、左右・上下を反転できるようにし、端末ごとに覚える。
 */

// ベッド（布）の寸法（cm。中央からの距離）。線は実物と同じ: 長い方向 ±107・±53.5、短い方向 ±53.5、中央の十字
// 線の区切りが HD の減点の区切りになる（中央の四角・その左右・両端と上下の辺・四すみ。減点はルールで違う。HD_RULES）
const BED = { x: 214, y: 107 }, FRAME = 12, R = 11;
const LINES = [[-107, -107, -107, 107], [107, -107, 107, 107], [-214, -53.5, 214, -53.5], [-214, 53.5, 214, 53.5],
    [-53.5, -53.5, -53.5, 53.5], [53.5, -53.5, 53.5, 53.5], [0, -30, 0, 30], [-30, 0, 30, 0]];
const FLIP_KEY = 'landingMapFlip';

// ---- 移動減点のルール ----
/** 2つのルール。values は場所ごとの減点（0.1点を 1 とする整数。中央・その左右・両端と上下の辺・四すみの順） */
export const HD_RULES = {
    old: { name: '旧ルール', en: 'old rule', values: [0, 1, 2, 3] },
    new: { name: '新ルール', en: '2026 rule', values: [0, 1, 3, 5] },
};
/** 新ルールが始まる日（国内も同じ日から） */
export const NEW_HD_RULE_FROM = '2026-11-01';

/** Qira の rulesSettings からルールを決める（'max5' は新ルール、ほかの名前は旧ルール、名前が無ければ null） */
export function hdRuleFromSettings(rs) {
    const v = rs && typeof rs === 'object' ? rs.hdDeductions : null;
    if (v == null || v === '') return null;
    return String(v).toLowerCase() === 'max5' ? 'new' : 'old';
}
/** 減点の値からルールを決める（0.2 があれば旧、0.5 があれば新。両方ある・どちらも無いときは null） */
export function hdRuleFromValues(values) {
    const has = v => values.some(d => d != null && Math.round(d) === v);
    const o = has(2), n = has(5);
    return o === n ? null : o ? 'old' : 'new';
}
/** 技ごとのデータ（hdtsPerSkillByPanel.{台} や公開データの lp）にある減点を全部（シンクロは 2台分） */
export function hdValuesOf(ps) {
    return ['hd', 'hd1', 'hd2'].flatMap(k => Array.isArray(ps?.[k]) ? ps[k] : []).map(num).filter(v => v != null);
}
/**
 * その演技のルール: 保存したルール（hdRule / 公開データは rule）→ Qira の rulesSettings → 減点の値、の順。決まらなければ null
 * @param {object|undefined} ps   hdtsPerSkillByPanel.{台}（または公開データの lp）
 * @param {object} [rs]           Qira の元データの rulesSettings（保存したルールが無い古いデータ用）
 */
export function hdRuleOf(ps, rs) {
    const saved = ps?.hdRule ?? ps?.rule;
    if (saved === 'old' || saved === 'new') return saved;
    return hdRuleFromSettings(rs) ?? hdRuleFromValues(hdValuesOf(ps));
}
/** ルールに無い減点の値（重なりなし・小さい順）。例: 新ルールなのに 2（0.2）がある */
export function hdInvalidValues(ps, rule) {
    const ok = HD_RULES[rule]?.values;
    if (!ok) return [];
    return [...new Set(hdValuesOf(ps).map(Math.round))].filter(v => !ok.includes(v)).sort((a, b) => a - b);
}
/** 日付（'2026-11-01'・'2026/11/1' など）が新ルールの始まる日より後か。日付が読めなければ false */
export function isNewHdRuleDate(date) {
    const m = /(\d{4})\D(\d{1,2})\D(\d{1,2})/.exec(String(date ?? ''));
    if (!m) return false;
    return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` >= NEW_HD_RULE_FROM;
}
/** 0.1点を 1 とする整数 → 「0.3」のような書き方 */
export const hdPoints = v => (Math.round(v) / 10).toFixed(1);

/** 1つの演技（results の 1件）のルール。台ごとに決め、決まったものを全部返す（ふつうは 0〜1個） */
function resultHdRules(r) {
    const out = new Set();
    for (const [p, ps] of Object.entries(r?.hdtsPerSkillByPanel || {})) {
        const x = hdRuleOf(ps, r?.hdtsRawByPanel?.[p]?.data?.rulesSettings);
        if (x) out.add(x);
    }
    return out;
}

/**
 * CJP 画面: 今の演技の移動減点のルールと、大会の中での混在などの警告。
 * ひとつの大会でルールが混ざることは無いはずなので、混ざっていたら Qira の設定違いを疑う。
 * @param {{results?:object, curId?:string, ps?:object, rulesSettings?:object, date?:string}} a
 *   results: 大会の results（id → データ）。curId: 今の演技の id（results の中の同じ演技は数えず、ps で数える）
 *   ps: 今の演技の hdtsPerSkillByPanel.{台}。rulesSettings: その Qira の元データの rulesSettings。date: 大会の日付（start_date）
 * @returns {{rule:'old'|'new'|null, fallbackRule:'old'|'new', counts:{old:number,new:number}, warnings:string[]}}
 *   rule: 今の演技のルール（決まらなければ null）。fallbackRule: 決まらないときに図に使うルール（大会の他の演技 → 大会の日付）
 *   counts: ルールが決まった演技の数（今の演技も含む）
 */
export function hdRuleCheck({ results = {}, curId = '', ps, rulesSettings, date } = {}) {
    const others = { old: 0, new: 0 };
    for (const [id, r] of Object.entries(results || {})) if (id !== curId) resultHdRules(r).forEach(x => { others[x]++; });
    const rule = hdRuleOf(ps, rulesSettings);
    const counts = { ...others };
    if (rule) counts[rule]++;
    const fallbackRule = others.new || others.old ? (others.new >= others.old ? 'new' : 'old')
        : (isNewHdRuleDate(date) || !/\d{4}\D\d{1,2}\D\d{1,2}/.test(String(date ?? '')) ? 'new' : 'old');
    const warnings = [];
    if (counts.old && counts.new) {
        warnings.push(`この大会に、移動減点の旧ルールと新ルールが混ざっています（旧ルール ${counts.old}演技／新ルール ${counts.new}演技${rule ? `。この演技は${HD_RULES[rule].name}` : ''}）。Qira のルール設定を確かめてください。`);
    }
    if (rule === 'old' && isNewHdRuleDate(date)) {
        warnings.push('この大会は移動減点の新ルール（2026年11月1日から）のはずですが、この演技の HDTS のデータは旧ルールです。Qira のルール設定を確かめてください。');
    }
    const bad = hdInvalidValues(ps, rule ?? fallbackRule);
    if (bad.length) {
        warnings.push(`${HD_RULES[rule ?? fallbackRule].name}に無い移動減点（${bad.map(hdPoints).join('・')}）があります。Qira のルール設定を確かめてください。`);
    }
    return { rule, fallbackRule, counts, warnings };
}

// 場所ごとの点の色（青緑 → 黄 → オレンジ → 濃い赤）。白い布の上ではっきり見え、色覚の違いがあっても見分けられる組み合わせ（緑だとオレンジと区別しにくい）。どの色にも濃いふちを付ける
const STEPS = [
    { fill: '#00897b', ink: '#ffffff', ring: '#263238' },
    { fill: '#ffd600', ink: '#263238', ring: '#263238' },
    { fill: '#f57c00', ink: '#1b1b1b', ring: '#263238' },
    { fill: '#b71c1c', ink: '#ffffff', ring: '#263238' },
];
const NO_DED = { fill: '#ffffff', ink: '#263238', ring: '#263238' };   // 減点の値が無い
const BAD_DED = { fill: '#9e9e9e', ink: '#ffffff', ring: '#263238' };  // ルールに無い値（灰色）
/** 減点の大きさとルールから、点の色を決める（ルールに無い値は灰色） */
export function stepOf(ded, rule = 'new') {
    if (ded == null) return NO_DED;
    const i = (HD_RULES[rule] || HD_RULES.new).values.indexOf(Math.round(ded));
    return i < 0 ? BAD_DED : STEPS[i];
}

const num = v => (v == null || v === '' || !Number.isFinite(Number(v))) ? null : Number(v);

/**
 * 図に出す点の一覧。位置（x・y の両方）がある技だけ。有効本数を超えた技は出さない。
 * @param {object|undefined} ps       hdtsPerSkillByPanel.{台}
 * @param {number} [validCount=10]
 * @param {''|'1'|'2'} [bed='']       '' = 個人、'1' / '2' = シンクロのトランポリン1 / 2
 * @returns {{n:number, x:number, y:number, dist:number, ded:number|null, zone:number|null, tof:number|null}[]}
 */
export function landingPoints(ps, validCount = 10, bed = '') {
    const limit = Math.min(10, num(validCount) ?? 10), out = [];
    const at = (key, i) => num(ps?.[key + bed]?.[i]);
    for (let i = 0; i < limit; i++) {
        const x = at('landX', i), y = at('landY', i);
        if (x == null || y == null) continue;
        out.push({ n: i + 1, x, y, dist: Math.hypot(x, y), ded: at('hd', i), zone: at('landZone', i), tof: bed ? null : num(ps?.tof?.[i]) });
    }
    return out;
}

/** 図にするベッドの一覧（個人は 1枚、シンクロは 2枚。位置が 1つも無いベッドは出さない） */
export function landingBeds(ps, validCount = 10) {
    return [['', ''], ['1', 'トランポリン1'], ['2', 'トランポリン2']]
        .map(([bed, title]) => ({ title, points: landingPoints(ps, validCount, bed) })).filter(b => b.points.length);
}

const CSS = `
.lm-card { background:var(--card-bg,#fff); border:1px solid var(--border,#e2e8f0); border-radius:12px; box-shadow:0 2px 10px rgba(0,0,0,.09); overflow:hidden; color:var(--text,#0f172a); }
.lm-card[hidden] { display:none; }
.lm-head { display:flex; align-items:center; gap:12px; flex-wrap:wrap; padding:6px 14px 6px 16px; background:#f0fdfa; border-bottom:2px solid #5eead4; box-shadow:inset 5px 0 0 0 #0d9488; }
.lm-head h3 { margin:0; font-size:.74rem; font-weight:800; color:#0f766e; }
.lm-head .lm-unit, .lm-head .lm-note { font-size:.68rem; color:#475569; }
.lm-flip { margin-left:auto; display:flex; gap:6px; }
.lm-flip button { font:inherit; font-size:.68rem; font-weight:700; padding:3px 9px; border-radius:6px; border:1px solid #cbd5e1; background:#fff; color:#334155; cursor:pointer; }
.lm-flip button[aria-pressed="true"] { border-color:#0d9488; background:#ccfbf1; color:#115e59; }
.lm-warn { padding:6px 16px; background:#fff3e0; border-bottom:2px solid #f57c00; color:#8a3d00; font-size:.74rem; font-weight:700; line-height:1.45; }
.lm-warn[hidden] { display:none; }
.lm-empty { padding:0 16px 12px; font-size:.8rem; color:var(--text-dim,#64748b); }
.lm-body { padding:12px 16px 14px; display:grid; gap:14px 18px; }
.lm-body.two { grid-template-columns:repeat(2,minmax(0,1fr)); }
.lm-bed { display:grid; grid-template-columns:minmax(0,760px); gap:8px; align-items:start; }
.two > .lm-bed { grid-template-columns:minmax(0,1fr); align-content:start; }
.lm-bed h4 { grid-column:1 / -1; margin:0; font-size:.76rem; font-weight:800; }
.lm-plot { position:relative; }
.lm-plot svg { display:block; width:100%; height:auto; touch-action:manipulation; }
.lm-pt { transition:opacity .12s; }
.lm-tip { position:absolute; z-index:5; pointer-events:none; transform:translate(-50%,-100%); background:#fff; color:#0f172a; border-radius:8px; padding:6px 10px; font-size:.72rem; line-height:1.5; white-space:nowrap; box-shadow:0 4px 14px rgba(0,0,0,.4); }
.lm-tip.below { transform:translate(-50%,0); }
.lm-tip[hidden] { display:none; }
.lm-tip b { font-size:.82rem; }
.lm-legend { display:inline-flex; align-items:center; gap:10px; font-size:.7rem; color:#334155; background:#fff; border:1px solid #cbd5e1; border-radius:999px; padding:2px 11px; }
.lm-legend span { display:inline-flex; align-items:center; gap:4px; font-weight:700; }
.lm-legend i { width:12px; height:12px; border-radius:50%; box-sizing:border-box; border:1px solid #64748b; }
.lm-table { grid-column:1 / -1; }
.lm-table table + table { margin-top:8px; }
.lm-table table { border-collapse:collapse; font-size:.74rem; line-height:1.25; font-variant-numeric:tabular-nums; width:100%; max-width:560px; }
.lm-table caption { text-align:left; font-weight:700; padding:0 0 2px; color:#0f766e; }
.lm-table th, .lm-table td { border:1px solid var(--border,#e2e8f0); padding:1px 4px; text-align:center; }
.lm-table th { background:#f8fafc; color:#475569; font-weight:700; }
@media (max-width:900px) { .lm-body.two, .lm-bed { grid-template-columns:minmax(0,1fr); } }
`;

// 図の中の言葉（CJP は日本語、リアルタイムスコアの detail は英語）
const JA = {
    aria: (title, points) => `${title}着地位置の図。${points.map(p => `S${p.n} 中央から${cm(p.dist)} 減点${p.ded ?? '-'}`).join('、')}`,
    tip: p => `<b>${p.n}本目</b>　中央から ${cm(p.dist)}<br>長い方向 ${sign(p.x)}cm・短い方向 ${sign(p.y)}cm<br>HDの減点 ${p.ded ?? '-'}${p.tof != null ? `　ToF ${p.tof.toFixed(3)}` : ''}`,
};
const EN = {
    aria: (title, points) => `Landing positions${title ? ` (${title})` : ''}. ${points.map(p => `Skill ${p.n}: ${cm(p.dist)} from center, HD deduction ${p.ded ?? '-'}`).join('; ')}`,
    tip: p => `<b>Skill ${p.n}</b>　${cm(p.dist)} from center<br>HD Ded. ${p.ded ?? '-'}`,
};

const readFlip = () => { try { return JSON.parse(localStorage.getItem(FLIP_KEY) || '{}') || {}; } catch { return {}; } };
const sign = v => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(Math.round(v))}`;
const cm = v => `${Math.round(v)}cm`;
const clamp = (v, m) => Math.max(-m, Math.min(m, v));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function svgHtml(points, flip, title, T = JA, rule = 'new') {
    const W = BED.x + FRAME, H = BED.y + FRAME;
    const sx = p => clamp(p.x * (flip.x ? -1 : 1), BED.x), sy = p => clamp(-p.y * (flip.y ? -1 : 1), BED.y);   // 画面は下向きが正なので、y は符号を変える。ベッドの外は端に寄せる
    return `<svg viewBox="${-W} ${-H} ${W * 2} ${H * 2}" role="img" aria-label="${T.aria(title, points)}">
        <rect x="${-W}" y="${-H}" width="${W * 2}" height="${H * 2}" rx="10" fill="#1f5fd0"/>
        <rect x="${-BED.x}" y="${-BED.y}" width="${BED.x * 2}" height="${BED.y * 2}" fill="#ffffff"/>
        <path d="${LINES.map(l => `M${l[0]} ${l[1]}L${l[2]} ${l[3]}`).join('')}" fill="none" stroke="#e0503f" stroke-width="3"/>
        ${points.map(p => { const c = stepOf(p.ded, rule); return `<g class="lm-pt" data-n="${p.n}" transform="translate(${sx(p)} ${sy(p)})"><circle r="${R}" fill="${c.fill}" stroke="${c.ring}" stroke-width="2"/><text text-anchor="middle" dy=".35em" font-size="13" font-weight="700" fill="${c.ink}" font-family="system-ui,sans-serif">${p.n}</text></g>`; }).join('')}
    </svg>`;
}

const bedHtml = ({ title, points }, flip, T = JA, rule = 'new') => `<div class="lm-bed">${title ? `<h4>${title}</h4>` : ''}
        <div class="lm-plot">${svgHtml(points, flip, title, T, rule)}<div class="lm-tip" hidden></div></div></div>`;

const tableHtml = ({ title, points }) => `<table>${title ? `<caption>${title}</caption>` : ''}
    <tr><th>本目</th><th>長い方向</th><th>短い方向</th><th>中央から</th><th>HDの減点</th></tr>
    ${points.map(p => `<tr><th>${p.n}</th><td>${sign(p.x)}</td><td>${sign(p.y)}</td><td>${Math.round(p.dist)}</td><td>${p.ded ?? '-'}</td></tr>`).join('')}</table>`;

/** 一番近い点の数値を出す（点が重なっていても選びやすいように、点の外側まで反応させる） */
function attachTip(plot, points, T = JA) {
    const svg = plot.querySelector('svg'), tip = plot.querySelector('.lm-tip'), marks = [...svg.querySelectorAll('.lm-pt')];
    const show = e => {
        const r = plot.getBoundingClientRect();
        let best = null, bd = 26;
        marks.forEach(m => { const c = m.getBoundingClientRect(), d = Math.hypot(e.clientX - (c.left + c.width / 2), e.clientY - (c.top + c.height / 2)); if (d < bd) { bd = d; best = { m, c }; } });
        marks.forEach(m => { m.style.opacity = !best || m === best.m ? '' : '.35'; });
        if (!best) { tip.hidden = true; return; }
        const p = points.find(q => q.n === Number(best.m.dataset.n));
        tip.innerHTML = T.tip(p);
        tip.hidden = false;
        const half = tip.offsetWidth / 2, cx = best.c.left + best.c.width / 2 - r.left, below = best.c.top - r.top < tip.offsetHeight + 8;
        tip.classList.toggle('below', below);
        tip.style.left = `${Math.max(half, Math.min(r.width - half, cx))}px`;
        tip.style.top = `${below ? best.c.bottom - r.top + 6 : best.c.top - r.top - 6}px`;
    };
    svg.addEventListener('pointermove', show);
    svg.addEventListener('pointerdown', show);
    svg.addEventListener('pointerleave', e => { if (e.pointerType === 'touch') return; tip.hidden = true; marks.forEach(m => { m.style.opacity = ''; }); });
}

function ensureCss() {
    if (document.getElementById('landing-map-css')) return;
    const st = document.createElement('style'); st.id = 'landing-map-css'; st.textContent = CSS; document.head.appendChild(st);
}
/** 色の説明: そのルールの 4つの値。ルールに無い値があるときは「?」（灰色）も足す */
const legendHtml = (label, rule = 'new', bad = false) => `<span class="lm-legend"><b>${label}</b>${(HD_RULES[rule] || HD_RULES.new).values.map((v, i) =>
    `<span><i style="background:${STEPS[i].fill}"></i>${v}</span>`).join('')}${bad ? `<span><i style="background:${BAD_DED.fill}"></i>?</span>` : ''}</span>`;
/** 図に使うルール: その演技のルール → 呼び出し側が渡した代わりのルール（大会の他の演技のルール）→ 新ルール */
const figureRule = (ps, rs, fallback) => hdRuleOf(ps, rs) ?? (HD_RULES[fallback] ? fallback : 'new');

/**
 * リアルタイムスコアの detail 用: 図だけの HTML（英語。反転ボタン・数値の表は付けない）。位置が1つも無ければ空文字。
 * 画面に入れたあと attachLandingPublic を呼ぶと、点に触れたときに数値が出る（点の値は data-pts に入れておく）
 */
export function landingPublicHtml(ps, validCount = 10) {
    const beds = landingBeds(ps, validCount);
    if (!beds.length) return '';
    const rule = figureRule(ps), bad = hdInvalidValues(ps, rule).length > 0;
    return `<div class="lm-pub"><div class="lm-pub-h"><b>Landing Position</b>${legendHtml('HD Ded.', rule, bad)}</div><div class="lm-pub-beds${beds.length > 1 ? ' two' : ''}">${beds.map(b =>
        `<div class="lm-pub-bed" data-pts="${JSON.stringify(b.points).replace(/"/g, '&quot;')}">${bedHtml({ ...b, title: b.title.replace('トランポリン', 'Trampoline ') }, {}, EN, rule)}</div>`).join('')}</div></div>`;
}
export function attachLandingPublic(root) {
    const beds = root.querySelectorAll('.lm-pub-bed');
    if (beds.length) ensureCss();
    beds.forEach(el => attachTip(el.querySelector('.lm-plot'), JSON.parse(el.dataset.pts), EN));
}

/**
 * 図を描く。中身が同じときは描き直さない（採点中の更新で、触れている点の表示が消えないように）
 * @param {HTMLElement} box
 * @param {object|undefined} ps   hdtsPerSkillByPanel.{台}
 * @param {{validCount?:number, note?:string, rulesSettings?:object, fallbackRule?:'old'|'new', warn?:string}} [opt]
 *   rulesSettings: Qira の元データの rulesSettings（ルールを保存していない古いデータ用）
 *   fallbackRule : その演技でルールが決まらないとき（減点が 0 と 0.1 だけ）に使うルール（大会の他の演技のルール）
 *   warn         : 図の上に出す警告（移動減点のルールの混在など。文字だけ。複数あるときは配列。1つずつ別の行に出す＝英語に切り替えたときも 1文ずつ訳せる）
 */
export function renderLandingMap(box, ps, opt = {}) {
    if (!box) return;
    ensureCss();
    const beds = landingBeds(ps, opt.validCount), flip = readFlip();
    const rule = figureRule(ps, opt.rulesSettings, opt.fallbackRule), bad = hdInvalidValues(ps, rule).length > 0;
    const warns = [opt.warn ?? []].flat().filter(Boolean);
    const warn = warns.length ? `<div class="lm-warn" role="alert">${warns.map(w => `<div><span aria-hidden="true">⚠</span> <span>${esc(w)}</span></div>`).join('')}</div>` : '';
    const sig = JSON.stringify([beds, flip, ps != null, rule, bad, warns]);
    if (box._lmSig === sig) return;
    box._lmSig = sig;
    box.classList.add('lm-card');

    if (!beds.length) {
        // 取り込む前も、何も乗っていないベッドを出しておく（取り込んだときに、まわりの配置が動かない）
        box.innerHTML = `<div class="lm-head"><h3>着地位置</h3></div>${warn}<div class="lm-body"><div class="lm-bed"><div class="lm-plot" style="opacity:.45">${svgHtml([], {}, '')}</div></div></div><div class="lm-empty">${ps ? '取り込んだ HDTS のデータに、着地位置がありません。' : 'HDTS で取り込むと、ここに図が出ます。'}</div>`;
        return;
    }
    box.innerHTML = `<div class="lm-head"><h3>着地位置</h3><span class="lm-unit">単位 cm</span><span class="lm-note lm-guide">トランポリンを上から見た図。数字は何本目か</span>${opt.note ? `<span class="lm-note">${opt.note}</span>` : ''}
            ${legendHtml(`HDの減点（${HD_RULES[rule].name}）`, rule, bad)}
            <span class="lm-flip"><button type="button" data-f="x" aria-pressed="${!!flip.x}">左右反転</button><button type="button" data-f="y" aria-pressed="${!!flip.y}">上下反転</button></span></div>
        ${warn}<div class="lm-body${beds.length > 1 ? ' two' : ''}">${beds.map(b => bedHtml(b, flip, JA, rule)).join('')}
            <div class="lm-table">${beds.map(tableHtml).join('')}</div></div>`;

    box.querySelectorAll('.lm-plot').forEach((plot, i) => attachTip(plot, beds[i].points));
    box.querySelectorAll('.lm-flip button').forEach(b => b.addEventListener('click', () => {
        const k = b.dataset.f, f = readFlip(); f[k] = !f[k];
        try { localStorage.setItem(FLIP_KEY, JSON.stringify(f)); } catch { /* 保存できなくても、そのまま続ける */ }
        renderLandingMap(box, ps, opt); box.querySelector(`.lm-flip button[data-f="${k}"]`)?.focus();
    }));
}
