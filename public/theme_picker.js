/**
 * 会場ディスプレイの色テーマの一覧と、選ぶ欄（大会画面コントロール・新しい操作画面で共用）
 *
 * 色テーマを足すときは、THEMES に1行足す（見た目そのものは display.html / score.html の data-theme="…" の CSS）。
 * 見本は、会場ディスプレイの得点画面を小さくした絵。色は display.html の各テーマの値に合わせる。
 */
export const THEMES = [
    { id: 'blue',     name: '青',                 sub: '標準',               bg: 'radial-gradient(circle at 50% 40%, #001e3d, #000810)', accent: '#00f2ff', gold: '#ffd700' },
    { id: 'red',      name: '赤',                 sub: '白文字',             bg: '#e7354f', accent: '#ffffff', gold: '#ffffff' },
    { id: 'ueyama',   name: '上山杯',             sub: '墨と金・大会ロゴ',   bg: 'radial-gradient(circle at 50% 40%, #2b2519, #050403)', accent: '#f1e4c3', gold: '#d9b25f', logo: 'logo_ueyama.png', ratio: '1200/489', mask: true },
    { id: 'dreamers', name: 'ドリーマーズカップ', sub: '墨と金・大会ロゴ',   bg: 'radial-gradient(circle at 50% 40%, #2b2519, #050403)', accent: '#f1e4c3', gold: '#d9b25f', logo: 'logo_dreamers_wide.png', ratio: '1400/388' },
];

/** 保存されている値を、一覧にある id にする（無い・知らない値は標準の青） */
export const themeIdOf = v => THEMES.some(t => t.id === v) ? v : THEMES[0].id;

const CSS = `
.theme-swatches { display:grid; grid-template-columns:repeat(auto-fit, minmax(130px, 1fr)); gap:12px; margin-top:14px; }
.theme-swatch { position:relative; display:flex; flex-direction:column; justify-content:flex-start; width:100%; min-width:0; padding:6px; border:2px solid #e0e0e0; border-radius:12px; background:#fff; color:#263238; font-family:inherit; text-align:left; cursor:pointer; transition:border-color .15s, box-shadow .15s; }
.theme-swatch:hover { border-color:#9fb3c8; }
.theme-swatch:focus-visible { outline:3px solid rgba(26,115,232,.4); outline-offset:2px; }
.theme-swatch.active { border-color:#1a73e8; box-shadow:0 0 0 1px #1a73e8; background:#f5f9ff; }
.theme-swatch .tp-check { position:absolute; top:-8px; right:-8px; width:22px; height:22px; border-radius:50%; background:#1a73e8; color:#fff; font-size:13px; font-weight:900; line-height:22px; text-align:center; display:none; }
.theme-swatch.active .tp-check { display:block; }
.theme-swatch .tp-text { display:block; padding:8px 4px 4px; }
.theme-swatch .tp-name { display:block; font-size:.84rem; font-weight:800; line-height:1.3; }
.theme-swatch .tp-sub { display:block; margin-top:1px; font-size:.72rem; color:#546e7a; line-height:1.3; }
@media (max-width:480px) { .theme-swatch .tp-text { padding:7px 2px 3px; } .theme-swatch .tp-name { font-size:.76rem; } .theme-swatch .tp-sub { font-size:.68rem; } }
.tp-screen { flex-shrink:0; width:100%; container-type:inline-size; display:block; position:relative; aspect-ratio:16/9; border-radius:7px; overflow:hidden; background:var(--tp-bg); color:#fff; }
.tp-screen > * { position:absolute; display:block; }
.tp-band { left:0; right:0; top:0; height:19%; display:flex !important; align-items:center; justify-content:center; border-bottom:1px solid color-mix(in srgb, var(--tp-accent) 35%, transparent); font-size:6cqw; font-weight:700; letter-spacing:.6cqw; color:var(--tp-accent); }
.tp-logo { height:88%; aspect-ratio:var(--tp-ratio); }
.tp-screen.has-logo .tp-band { height:32%; }
.tp-screen.has-logo .tp-ath { top:37%; font-size:7cqw; }
.tp-screen.has-logo .tp-cells { top:51%; height:14%; }
.tp-ath { left:6%; top:27%; font-size:8cqw; font-weight:900; line-height:1; }
.tp-cells { left:6%; right:6%; top:45%; height:17%; display:grid !important; grid-template-columns:repeat(10, 1fr); gap:1.2cqw; }
.tp-cells i { border:1px solid color-mix(in srgb, var(--tp-accent) 45%, transparent); border-radius:1cqw; }
.tp-total { right:6%; bottom:9%; font-size:15cqw; font-weight:900; line-height:1; color:var(--tp-gold); font-variant-numeric:tabular-nums; }
.tp-label { left:6%; bottom:11%; font-size:6cqw; font-weight:700; line-height:1; color:var(--tp-accent); }
`;

const preview = t => {
    const logo = !t.logo ? '大会名'
        : t.mask ? `<span class="tp-logo" style="--tp-ratio:${t.ratio};background:${t.gold};-webkit-mask:url(${t.logo}) center/contain no-repeat;mask:url(${t.logo}) center/contain no-repeat;"></span>`
        : `<span class="tp-logo" style="--tp-ratio:${t.ratio};background:url(${t.logo}) center/contain no-repeat;"></span>`;
    return `<span class="tp-screen${t.logo ? " has-logo" : ""}" aria-hidden="true" style="--tp-bg:${t.bg};--tp-accent:${t.accent};--tp-gold:${t.gold};">
        <span class="tp-band">${logo}</span><span class="tp-ath">選手名</span>
        <span class="tp-cells">${'<i></i>'.repeat(10)}</span>
        <span class="tp-label">TOTAL</span><span class="tp-total">57.15</span></span>`;
};

/** 選んでいるテーマに印を付ける */
export function markTheme(box, id) {
    box.querySelectorAll('.theme-swatch').forEach(b => {
        const on = b.dataset.theme === id;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', String(on));
    });
}

/** 選ぶ欄を作る。押したら印を付けて onSelect(id) を呼ぶ（保存は呼び出し側） */
export function renderThemePicker(box, onSelect) {
    if (!document.getElementById('theme-picker-css')) {
        const st = document.createElement('style');
        st.id = 'theme-picker-css'; st.textContent = CSS;
        document.head.appendChild(st);
    }
    box.className = 'theme-swatches';
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', '会場ディスプレイの配色');
    box.innerHTML = THEMES.map(t => `<button type="button" class="theme-swatch" data-theme="${t.id}" aria-pressed="false">
        ${preview(t)}<span class="tp-text"><span class="tp-name">${t.name}</span><span class="tp-sub">${t.sub}</span></span><span class="tp-check" aria-hidden="true">✓</span></button>`).join('');
    markTheme(box, THEMES[0].id);
    box.querySelectorAll('.theme-swatch').forEach(b => b.addEventListener('click', () => { markTheme(box, b.dataset.theme); onSelect(b.dataset.theme); }));
}
