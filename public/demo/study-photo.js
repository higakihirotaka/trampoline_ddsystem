// 検討用: 会場ディスプレイの個人スコアに、選手の顔写真を出す見本（study_photo.html の枠の中の study_photo_display.html が読む）。
// 本物の display.html には、まだ入れていない。写真は、ここで描いた仮の人物イラスト。選手は架空（得点は relay-data.js の見本）。
//   ?photo=corner  左上に写真 / beside 名前の横 / intro 得点の前に大きく / none なし
//   ?cup=blue|ueyama|dreamers  ?round=pre|final
import "./relay-data.js";
import { db, doc, getDoc, updateDoc } from "./fake-firestore.js";
const p = new URLSearchParams(location.search);
const mode = ['corner', 'beside', 'intro'].includes(p.get('photo')) ? p.get('photo') : 'none';

const tour = doc(db, 'tournaments', 'relay');
const t = (await getDoc(tour)).data();
await updateDoc(tour, { name: p.get('cup') === 'blue' ? '見本トランポリン競技選手権大会' : t.name, displaySettings: { ...t.displaySettings, colorTheme: p.get('cup') || 'blue' } });
await updateDoc(doc(db, 'tournaments/relay/athletes/star'), { name1: '見本　太郎', club1: 'サンプル大学' });

const ART = `<svg viewBox="0 0 400 500" preserveAspectRatio="xMidYMid slice" role="img" aria-label="仮の写真">
  <defs><linearGradient id="phb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a9bccb"/><stop offset="1" stop-color="#6f8799"/></linearGradient></defs>
  <rect width="400" height="500" fill="url(#phb)"/>
  <path d="M22 500c4-92 52-128 122-142h112c70 14 118 50 122 142z" fill="#1d3557"/>
  <path d="M22 500c4-92 52-128 122-142l-34 142zM378 500c-4-92-52-128-122-142l34 142z" fill="#c8553d"/>
  <path d="M152 300h96v62c-8 34-88 34-96 0z" fill="#d9a37c"/>
  <path d="M152 318c24 34 72 34 96 0v22c-24 26-72 26-96 0z" fill="#c48d67"/>
  <ellipse cx="112" cy="226" rx="15" ry="27" fill="#d9a37c"/><ellipse cx="288" cy="226" rx="15" ry="27" fill="#d9a37c"/>
  <path d="M114 180c0-70 38-104 86-104s86 34 86 104v42c0 66-42 116-86 116s-86-50-86-116z" fill="#e8b48e"/>
  <path d="M106 206c-12-92 30-152 98-152 70 0 104 58 90 152-8-8-12-30-16-58-40 12-96 8-128-20-10 24-30 38-32 78z" fill="#2b211c"/>
  <path d="M146 196c12-9 28-9 40-2M214 194c12-7 28-7 40 2" stroke="#2b211c" stroke-width="7" fill="none" stroke-linecap="round"/>
  <ellipse cx="167" cy="220" rx="8" ry="9" fill="#2b211c"/><ellipse cx="233" cy="220" rx="8" ry="9" fill="#2b211c"/>
  <path d="M200 226c-3 18-9 28-9 34 5 5 13 5 18 0" stroke="#c48d67" stroke-width="5" fill="none" stroke-linecap="round"/>
  <path d="M170 284c18 16 42 16 60 0" stroke="#a4563f" stroke-width="7" fill="none" stroke-linecap="round"/>
</svg>`;
const photo = cls => `<div class="ph ${cls}">${ART}</div>`;
// study_photo_display.html（display.html を加工したもの）が、選手の段を作るときに呼ぶ
window.__photoCorner = mode === 'corner' ? photo('ph-corner') : '';
window.__photoBeside = mode === 'beside' ? photo('ph-beside') : '';
document.documentElement.dataset.photo = mode;

// 得点の前に大きく: 写真と名前を約3.5秒出してから、得点の画面を始める
window.__photoIntro = () => {
  if (mode !== 'intro') return null;
  const m = document.getElementById('monitor'), el = document.createElement('div');
  el.className = 'ph-intro';
  el.innerHTML = `${photo('')}<div class="ph-intro-text"><div class="c">Aクラス 男子</div><div class="n">見本　太郎</div><div class="t">サンプル大学</div></div>`;
  m.parentNode.appendChild(el);
  const r = m.getBoundingClientRect();
  Object.assign(el.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  return new Promise(done => setTimeout(() => { done(); el.classList.add('out'); setTimeout(() => el.remove(), 700); }, 3500));
};

document.head.insertAdjacentHTML('beforeend', `<style>
  .ph{ overflow:hidden; border:0.16cqw solid var(--accent-gold); border-radius:0.5cqw; background:#8aa0b1; }
  .ph svg{ display:block; width:100%; height:100%; }
  /* 左上: 大会名の帯から選手名の段まで、高さをいっぱいに使う */
  .athlete-section{ position:relative; }
  .ph-corner{ position:absolute; left:0; bottom:1.1cqw; height:11.6cqw; aspect-ratio:4/5; z-index:2; }
  [data-photo="corner"] .class-no{ padding-left:10.6cqw; }
  [data-theme="dreamers"] .ph-corner{ height:12.6cqw; }
  [data-theme="dreamers"][data-photo="corner"] .class-no{ padding-left:11.4cqw; }
  /* 名前の横: 写真と名前をひとまとまりにして中央へ */
  [data-photo="beside"] .athlete-identity-group{ grid-row:1 / 3; align-self:stretch; display:grid; grid-template-columns:auto auto; grid-template-rows:1fr auto; justify-content:center; justify-items:center; align-content:end; column-gap:2cqw; }
  .ph-beside{ grid-column:1; grid-row:1 / 3; height:8.6cqw; aspect-ratio:1/1; align-self:end; }
  [data-photo="beside"] .athlete-name{ grid-column:2; align-self:end; }
  [data-photo="beside"] .athlete-team{ grid-column:2; }
  /* 得点の前に大きく */
  .ph-intro{ position:fixed; z-index:500; container-type:inline-size; display:flex; align-items:center; gap:0; overflow:hidden;
    background:radial-gradient(circle at 30% 40%, var(--bg-grad-1), var(--bg-grad-2)); transition:opacity 600ms ease-out; }
  .ph-intro.out{ opacity:0; }
  .ph-intro .ph{ height:84%; aspect-ratio:4/5; margin-left:7%; flex-shrink:0; border-width:0.25cqw; animation:phIn 700ms cubic-bezier(.2,.9,.3,1) backwards; }
  .ph-intro-text{ margin-left:5cqw; white-space:nowrap; animation:phIn 700ms cubic-bezier(.2,.9,.3,1) 200ms backwards; }
  .ph-intro-text .c{ font-size:2.4cqw; font-weight:800; color:var(--accent-gold); }
  .ph-intro-text .n{ font-size:8cqw; font-weight:900; line-height:1.15; letter-spacing:-0.15cqw; margin:1cqw 0; }
  .ph-intro-text .t{ font-size:3.2cqw; font-weight:800; }
  @keyframes phIn{ from{ opacity:0; transform:translateX(-3cqw); } }
</style>`);
