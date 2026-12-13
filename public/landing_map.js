/**
 * 着地位置の図（CJP画面・リアルタイムスコアの detail）: HDTS（Qira）から取り込んだ 1本ごとの着地位置を、トランポリンを上から見た図に出す。
 *
 * 元データは results の hdtsPerSkillByPanel.{台}（cm。トランポリン中央が 0。x = ベッドの長い方向、y は上がプラス）
 *   個人    : landX / landY / landZone と、減点 hd
 *   シンクロ: landX1 / landY1 / landZone1 と hd1（トランポリン1）、landX2 … と hd2（トランポリン2）。図は 2枚になる
 * 減点（0.1点を 1 とする整数）は Qira の値をそのまま使い、位置から計算し直さない。
 * 図の向き（どちらが CJP 席の側か）は Qira のデータからは分からないので、左右・上下を反転できるようにし、端末ごとに覚える。
 */

// ベッド（布）の寸法（cm。中央からの距離）。線は実物と同じ: 長い方向 ±107・±53.5、短い方向 ±53.5、中央の十字
// 線の区切りが HD の減点の区切りになる（中央の四角 0、その左右 1、外側 2、四すみ 3）
const BED = { x: 214, y: 107 }, FRAME = 12, R = 11;
const LINES = [[-107, -107, -107, 107], [107, -107, 107, 107], [-214, -53.5, 214, -53.5], [-214, 53.5, 214, 53.5],
    [-53.5, -53.5, -53.5, 53.5], [53.5, -53.5, 53.5, 53.5], [0, -30, 0, 30], [-30, 0, 30, 0]];
const FLIP_KEY = 'landingMapFlip';

// HD の減点 → 点の色（青緑 → 黄 → オレンジ → 濃い赤）。白い布の上ではっきり見え、色覚の違いがあっても見分けられる組み合わせ（緑だとオレンジと区別しにくい）。どの色にも濃いふちを付ける
const STEPS = [
    { label: '0', fill: '#00897b', ink: '#ffffff', ring: '#263238' },
    { label: '1', fill: '#ffd600', ink: '#263238', ring: '#263238' },
    { label: '2', fill: '#f57c00', ink: '#1b1b1b', ring: '#263238' },
    { label: '3', fill: '#b71c1c', ink: '#ffffff', ring: '#263238' },
];
const NO_DED = { fill: '#ffffff', ink: '#263238', ring: '#263238' };   // 減点の値が無い
/** 減点の大きさから、点の色を決める */
export const stepOf = ded => ded == null ? NO_DED : STEPS[Math.min(3, Math.max(0, Math.round(ded)))];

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

function svgHtml(points, flip, title, T = JA) {
    const W = BED.x + FRAME, H = BED.y + FRAME;
    const sx = p => clamp(p.x * (flip.x ? -1 : 1), BED.x), sy = p => clamp(-p.y * (flip.y ? -1 : 1), BED.y);   // 画面は下向きが正なので、y は符号を変える。ベッドの外は端に寄せる
    return `<svg viewBox="${-W} ${-H} ${W * 2} ${H * 2}" role="img" aria-label="${T.aria(title, points)}">
        <rect x="${-W}" y="${-H}" width="${W * 2}" height="${H * 2}" rx="10" fill="#1f5fd0"/>
        <rect x="${-BED.x}" y="${-BED.y}" width="${BED.x * 2}" height="${BED.y * 2}" fill="#ffffff"/>
        <path d="${LINES.map(l => `M${l[0]} ${l[1]}L${l[2]} ${l[3]}`).join('')}" fill="none" stroke="#e0503f" stroke-width="3"/>
        ${points.map(p => { const c = stepOf(p.ded); return `<g class="lm-pt" data-n="${p.n}" transform="translate(${sx(p)} ${sy(p)})"><circle r="${R}" fill="${c.fill}" stroke="${c.ring}" stroke-width="2"/><text text-anchor="middle" dy=".35em" font-size="13" font-weight="700" fill="${c.ink}" font-family="system-ui,sans-serif">${p.n}</text></g>`; }).join('')}
    </svg>`;
}

const bedHtml = ({ title, points }, flip, T = JA) => `<div class="lm-bed">${title ? `<h4>${title}</h4>` : ''}
        <div class="lm-plot">${svgHtml(points, flip, title, T)}<div class="lm-tip" hidden></div></div></div>`;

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
const legendHtml = label => `<span class="lm-legend"><b>${label}</b>${STEPS.map(t => `<span><i style="background:${t.fill}"></i>${t.label}</span>`).join('')}</span>`;

/**
 * リアルタイムスコアの detail 用: 図だけの HTML（英語。反転ボタン・数値の表は付けない）。位置が1つも無ければ空文字。
 * 画面に入れたあと attachLandingPublic を呼ぶと、点に触れたときに数値が出る（点の値は data-pts に入れておく）
 */
export function landingPublicHtml(ps, validCount = 10) {
    const beds = landingBeds(ps, validCount);
    if (!beds.length) return '';
    return `<div class="lm-pub"><div class="lm-pub-h"><b>Landing Position</b>${legendHtml('HD Ded.')}</div><div class="lm-pub-beds${beds.length > 1 ? ' two' : ''}">${beds.map(b =>
        `<div class="lm-pub-bed" data-pts="${JSON.stringify(b.points).replace(/"/g, '&quot;')}">${bedHtml({ ...b, title: b.title.replace('トランポリン', 'Trampoline ') }, {}, EN)}</div>`).join('')}</div></div>`;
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
 * @param {{validCount?:number, note?:string}} [opt]
 */
export function renderLandingMap(box, ps, opt = {}) {
    if (!box) return;
    ensureCss();
    const beds = landingBeds(ps, opt.validCount), flip = readFlip();
    const sig = JSON.stringify([beds, flip, ps != null]);
    if (box._lmSig === sig) return;
    box._lmSig = sig;
    box.classList.add('lm-card');

    if (!beds.length) {
        // 取り込む前も、何も乗っていないベッドを出しておく（取り込んだときに、まわりの配置が動かない）
        box.innerHTML = `<div class="lm-head"><h3>着地位置</h3></div><div class="lm-body"><div class="lm-bed"><div class="lm-plot" style="opacity:.45">${svgHtml([], {}, '')}</div></div></div><div class="lm-empty">${ps ? '取り込んだ HDTS のデータに、着地位置がありません。' : 'HDTS で取り込むと、ここに図が出ます。'}</div>`;
        return;
    }
    box.innerHTML = `<div class="lm-head"><h3>着地位置</h3><span class="lm-unit">単位 cm</span><span class="lm-note lm-guide">トランポリンを上から見た図。数字は何本目か</span>${opt.note ? `<span class="lm-note">${opt.note}</span>` : ''}
            ${legendHtml('HDの減点')}
            <span class="lm-flip"><button type="button" data-f="x" aria-pressed="${!!flip.x}">左右反転</button><button type="button" data-f="y" aria-pressed="${!!flip.y}">上下反転</button></span></div>
        <div class="lm-body${beds.length > 1 ? ' two' : ''}">${beds.map(b => bedHtml(b, flip)).join('')}
            <div class="lm-table">${beds.map(tableHtml).join('')}</div></div>`;

    box.querySelectorAll('.lm-plot').forEach((plot, i) => attachTip(plot, beds[i].points));
    box.querySelectorAll('.lm-flip button').forEach(b => b.addEventListener('click', () => {
        const k = b.dataset.f, f = readFlip(); f[k] = !f[k];
        try { localStorage.setItem(FLIP_KEY, JSON.stringify(f)); } catch { /* 保存できなくても、そのまま続ける */ }
        renderLandingMap(box, ps, opt); box.querySelector(`.lm-flip button[data-f="${k}"]`)?.focus();
    }));
}
