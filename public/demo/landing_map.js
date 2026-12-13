/**
 * 着地位置の図（CJP画面の下）: HDTS（Qira）から取り込んだ 1本ごとの着地位置を、トランポリンを上から見た図に出す。
 *
 * 元データは results の hdtsPerSkillByPanel.{台}.landX / landY / landZone（cm。トランポリン中央が 0。x = ベッドの長い方向）と、
 * 減点（個人 hd、シンクロ hd1 / hd2。0.1点を 1 とする整数）。減点は Qira の値をそのまま使い、位置から計算し直さない。
 * 図の向き（どちらが CJP 席の側か）は Qira のデータからは分からないので、左右・上下を反転できるようにし、端末ごとに覚える。
 */

// ベッドの寸法（cm。中央からの距離）: ベッド 428×214 / ジャンピングゾーン 215×108 / 中央の四角 108×108
const BED = { x: 214, y: 107 }, ZONE = { x: 107.5, y: 54 }, CENTER = 54;
const PAD = 16;                                   // 図の余白。ベッドの外に出た着地も、この端に寄せて見せる
const FLIP_KEY = 'landingMapFlip';

// 減点の大きさ → 点の色（0=白、1→3以上は同じ赤を濃くしていく。色だけに頼らず、番号・数値・表でも分かるようにする）
const STEPS = [
    { label: '0',     fill: '#ffffff', ink: '#0f172a', ring: '#475569' },
    { label: '1',     fill: '#f59e9e', ink: '#450a0a', ring: '#f59e9e' },
    { label: '2',     fill: '#dc4a4a', ink: '#ffffff', ring: '#dc4a4a' },
    { label: '3以上', fill: '#8f1d1d', ink: '#ffffff', ring: '#8f1d1d' },
];
const stepOf = ded => STEPS[Math.min(3, Math.max(0, Math.round(ded ?? 0)))];

const num = v => (v == null || v === '' || !Number.isFinite(Number(v))) ? null : Number(v);

/**
 * 図に出す点の一覧。位置（x・y の両方）がある技だけ。有効本数を超えた技は出さない。
 * @param {object|undefined} ps       hdtsPerSkillByPanel.{台}
 * @param {number} [validCount=10]
 * @returns {{n:number, x:number, y:number, dist:number, ded:number|null, dedText:string, zone:number|null, tof:number|null}[]}
 */
export function landingPoints(ps, validCount = 10) {
    const limit = Math.min(10, num(validCount) ?? 10), out = [];
    for (let i = 0; i < limit; i++) {
        const x = num(ps?.landX?.[i]), y = num(ps?.landY?.[i]);
        if (x == null || y == null) continue;
        const d1 = num(ps?.hd1?.[i]), d2 = num(ps?.hd2?.[i]);
        const syn = d1 != null || d2 != null;
        const ded = syn ? Math.max(d1 ?? 0, d2 ?? 0) : num(ps?.hd?.[i]);
        out.push({ n: i + 1, x, y, dist: Math.hypot(x, y), ded, dedText: syn ? `${d1 ?? '-'} / ${d2 ?? '-'}` : (ded == null ? '-' : String(ded)),
            zone: num(ps?.landZone?.[i]), tof: num(ps?.tof?.[i]) });
    }
    return out;
}

/** まとめの数値: 中央からの平均距離・一番遠い着地・減点のあった本数 */
export function landingSummary(points) {
    if (!points.length) return null;
    const far = points.reduce((a, b) => b.dist > a.dist ? b : a);
    return { count: points.length, avg: points.reduce((s, p) => s + p.dist, 0) / points.length, far, deducted: points.filter(p => p.ded > 0).length };
}

const CSS = `
.lm-card { background:var(--card-bg,#fff); border:1px solid var(--border,#e2e8f0); border-radius:12px; box-shadow:0 2px 10px rgba(0,0,0,.09); overflow:hidden; color:var(--text,#0f172a); }
.lm-card[hidden] { display:none; }
.lm-head { display:flex; align-items:center; gap:12px; flex-wrap:wrap; padding:6px 14px 6px 16px; background:#f0fdfa; border-bottom:2px solid #5eead4; box-shadow:inset 5px 0 0 0 #0d9488; }
.lm-head h3 { margin:0; font-size:.74rem; font-weight:800; color:#0f766e; }
.lm-head .lm-note { font-size:.68rem; color:#475569; }
.lm-flip { margin-left:auto; display:flex; gap:6px; }
.lm-flip button { font:inherit; font-size:.68rem; font-weight:700; padding:3px 9px; border-radius:6px; border:1px solid #cbd5e1; background:#fff; color:#334155; cursor:pointer; }
.lm-flip button[aria-pressed="true"] { border-color:#0d9488; background:#ccfbf1; color:#115e59; }
.lm-empty { padding:12px 16px; font-size:.8rem; color:var(--text-dim,#64748b); }
.lm-body { display:grid; grid-template-columns:minmax(0,1fr) 190px; gap:18px; padding:12px 16px 14px; align-items:start; }
.lm-plot { position:relative; max-width:760px; }
.lm-plot svg { display:block; width:100%; height:auto; touch-action:manipulation; }
.lm-tip { position:absolute; z-index:5; pointer-events:none; transform:translate(-50%,-100%); background:#0f172a; color:#fff; border-radius:8px; padding:6px 10px; font-size:.72rem; line-height:1.5; white-space:nowrap; box-shadow:0 4px 14px rgba(0,0,0,.25); }
.lm-tip.below { transform:translate(-50%,0); }
.lm-tip b { font-size:.82rem; }
.lm-side dl { margin:0 0 12px; display:grid; gap:8px; }
.lm-side dt { font-size:.66rem; color:var(--text-dim,#64748b); font-weight:700; }
.lm-side dd { margin:0; font-size:1.15rem; font-weight:800; line-height:1.25; }
.lm-side dd small { font-size:.72rem; font-weight:600; color:#475569; margin-left:4px; }
.lm-legend { font-size:.7rem; color:#475569; }
.lm-legend b { display:block; margin-bottom:4px; font-size:.66rem; color:var(--text-dim,#64748b); }
.lm-legend span { display:inline-flex; align-items:center; gap:4px; margin:0 9px 3px 0; white-space:nowrap; }
.lm-legend i { width:13px; height:13px; border-radius:50%; box-sizing:border-box; border:1.5px solid; }
.lm-table { grid-column:1 / -1; }
.lm-table summary { cursor:pointer; font-size:.72rem; font-weight:700; color:#0f766e; }
.lm-table > div { overflow-x:auto; }
.lm-table table { margin-top:8px; border-collapse:collapse; font-size:.76rem; font-variant-numeric:tabular-nums; width:100%; min-width:560px; }
.lm-table th, .lm-table td { border:1px solid var(--border,#e2e8f0); padding:4px 6px; text-align:center; }
.lm-table th { background:#f8fafc; color:#475569; font-weight:700; }
@media (max-width:900px) { .lm-body { grid-template-columns:minmax(0,1fr); } .lm-side { display:flex; gap:20px; flex-wrap:wrap; } .lm-side dl { display:flex; gap:20px; flex-wrap:wrap; margin:0; } }
`;

const readFlip = () => { try { return JSON.parse(localStorage.getItem(FLIP_KEY) || '{}') || {}; } catch { return {}; } };
const sign = v => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(Math.round(v))}`;
const cm = v => `${Math.round(v)}cm`;
const clamp = (v, m) => Math.max(-m, Math.min(m, v));

function svgHtml(points, flip) {
    const W = BED.x + PAD, H = BED.y + PAD, R = 9.5;
    const sx = p => clamp(p.x * (flip.x ? -1 : 1), BED.x + 4), sy = p => clamp(-p.y * (flip.y ? -1 : 1), BED.y + 4);   // 画面は下向きが正なので、y は符号を変える
    const path = points.map((p, i) => `${i ? 'L' : 'M'}${sx(p)} ${sy(p)}`).join(' ');
    return `<svg viewBox="${-W} ${-H} ${W * 2} ${H * 2}" role="img" aria-label="着地位置の図。${points.map(p => `S${p.n} 中央から${cm(p.dist)} 減点${p.dedText}`).join('、')}">
        <rect x="${-BED.x}" y="${-BED.y}" width="${BED.x * 2}" height="${BED.y * 2}" rx="2" fill="#f1f5f9" stroke="#94a3b8" stroke-width="1.5"/>
        <rect x="${-ZONE.x}" y="${-ZONE.y}" width="${ZONE.x * 2}" height="${ZONE.y * 2}" fill="#ffffff" stroke="#94a3b8" stroke-width="1.5"/>
        <path d="M${-CENTER} ${-ZONE.y}V${ZONE.y}M${CENTER} ${-ZONE.y}V${ZONE.y}" stroke="#cbd5e1" stroke-width="1.2"/>
        <path d="M-12 0H12M0 -12V12" stroke="#94a3b8" stroke-width="1.5"/>
        <path d="${path}" fill="none" stroke="#64748b" stroke-opacity=".35" stroke-width="1" stroke-linejoin="round"/>
        ${points.map(p => { const s = stepOf(p.ded); return `<g class="lm-pt" data-n="${p.n}" transform="translate(${sx(p)} ${sy(p)})">
            <circle r="${R + 1.6}" fill="#ffffff"/><circle r="${R}" fill="${s.fill}" stroke="${s.ring}" stroke-width="1.3"/>
            <text text-anchor="middle" dy=".35em" font-size="${p.n > 9 ? 10 : 11}" font-weight="800" fill="${s.ink}" font-family="system-ui,sans-serif">${p.n}</text></g>`; }).join('')}
    </svg>`;
}

/**
 * 図を描く。中身が同じときは描き直さない（採点中の更新で、触れている点の表示が消えないように）
 * @param {HTMLElement} box
 * @param {object|undefined} ps   hdtsPerSkillByPanel.{台}
 * @param {{validCount?:number, synchro?:boolean, note?:string}} [opt]
 */
export function renderLandingMap(box, ps, opt = {}) {
    if (!box) return;
    if (!document.getElementById('landing-map-css')) {
        const st = document.createElement('style'); st.id = 'landing-map-css'; st.textContent = CSS; document.head.appendChild(st);
    }
    const points = landingPoints(ps, opt.validCount), flip = readFlip();
    const sig = JSON.stringify([points, flip, opt.synchro === true, ps != null]);
    if (box._lmSig === sig) return;
    const open = box.querySelector('details')?.open === true;
    box._lmSig = sig;
    box.classList.add('lm-card');

    if (!points.length) {
        const why = !ps ? 'HDTS で取り込むと、ここに図が出ます。'
            : opt.synchro ? '取り込んだ HDTS のデータに、着地位置がありませんでした（シンクロ）。' : '取り込んだ HDTS のデータに、着地位置がありません。';
        box.innerHTML = `<div class="lm-head"><h3>着地位置</h3></div><div class="lm-empty">${why}</div>`;
        return;
    }
    const s = landingSummary(points);
    box.innerHTML = `<div class="lm-head"><h3>着地位置</h3><span class="lm-note">トランポリンを上から見た図。数字は何本目か${opt.note ? `　${opt.note}` : ''}</span>
            <span class="lm-flip"><button type="button" data-f="x" aria-pressed="${!!flip.x}">左右反転</button><button type="button" data-f="y" aria-pressed="${!!flip.y}">上下反転</button></span></div>
        <div class="lm-body">
            <div class="lm-plot">${svgHtml(points, flip)}<div class="lm-tip" hidden></div></div>
            <div class="lm-side">
                <dl><div><dt>中央からの平均</dt><dd>${cm(s.avg)}</dd></div>
                    <div><dt>一番遠い着地</dt><dd>${cm(s.far.dist)}<small>${s.far.n}本目</small></dd></div>
                    <div><dt>HDの減点があった本数</dt><dd>${s.deducted}<small>/ ${s.count}本</small></dd></div></dl>
                <div class="lm-legend"><b>色 = HDの減点</b>${STEPS.map(t => `<span><i style="background:${t.fill};border-color:${t.ring}"></i>${t.label}</span>`).join('')}</div>
            </div>
            <details class="lm-table"${open ? ' open' : ''}><summary>数値で見る</summary><div><table>
                <tr><th>本目</th>${points.map(p => `<th>${p.n}</th>`).join('')}</tr>
                <tr><th>長い方向 (cm)</th>${points.map(p => `<td>${sign(p.x)}</td>`).join('')}</tr>
                <tr><th>短い方向 (cm)</th>${points.map(p => `<td>${sign(p.y)}</td>`).join('')}</tr>
                <tr><th>中央から (cm)</th>${points.map(p => `<td>${Math.round(p.dist)}</td>`).join('')}</tr>
                <tr><th>HDの減点</th>${points.map(p => `<td>${p.dedText}</td>`).join('')}</tr></table></div></details>
        </div>`;

    box.querySelectorAll('.lm-flip button').forEach(b => b.addEventListener('click', () => {
        const f = readFlip(); f[b.dataset.f] = !f[b.dataset.f];
        try { localStorage.setItem(FLIP_KEY, JSON.stringify(f)); } catch { /* 保存できなくても、そのまま続ける */ }
        const k = b.dataset.f; renderLandingMap(box, ps, opt); box.querySelector(`.lm-flip button[data-f="${k}"]`)?.focus();
    }));

    // 一番近い点の数値を出す（点が重なっていても選びやすいように、点の外側まで反応させる）
    const plot = box.querySelector('.lm-plot'), svg = plot.querySelector('svg'), tip = plot.querySelector('.lm-tip');
    const marks = [...svg.querySelectorAll('.lm-pt')];
    const show = e => {
        const r = plot.getBoundingClientRect();
        let best = null, bd = 26;
        marks.forEach(m => { const c = m.getBoundingClientRect(), d = Math.hypot(e.clientX - (c.left + c.width / 2), e.clientY - (c.top + c.height / 2)); if (d < bd) { bd = d; best = { m, c }; } });
        marks.forEach(m => { m.style.opacity = !best || m === best.m ? '' : '.35'; });
        if (!best) { tip.hidden = true; return; }
        const p = points.find(q => q.n === Number(best.m.dataset.n));
        tip.innerHTML = `<b>${p.n}本目</b>　中央から ${cm(p.dist)}<br>長い方向 ${sign(p.x)}cm・短い方向 ${sign(p.y)}cm<br>HDの減点 ${p.dedText}${p.tof != null ? `　ToF ${p.tof.toFixed(3)}` : ''}`;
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
