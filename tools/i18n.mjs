// 画面の日本語 / English 切り替え（public/i18n.js）の翻訳表を作る道具。
//
//   node tools/i18n.mjs todo [ページ名...]   … まだ英訳のない文言を「id<TAB>種類<TAB>日本語」で出す（ページ名を省くと全ページ）
//   node tools/i18n.mjs stats                … ページごとの文言の数と、英訳の済んだ数
//   node tools/i18n.mjs build                … public/i18n/<ページ>.json（日本語 → 英語の表）を書き出す
//
// 英訳は tools/i18n/en.txt に「id 英語」（id は7文字、そのあと空白1つ）で書く。# で始まる行は覚え書き（id は日本語から作る短い印。同じ日本語はどのページでも同じ id）。
// 改行は \n と書く。種類 b（まとまり）の英語は HTML（<b> や <a> をそのまま使う）。
//
// 文言の拾い方:
//   - HTML の文字（<script>・<style>・コメントは除く）と、title / placeholder / aria-label / alt / value 属性
//   - <script> と共通の .js の中の文字列（'…' "…" `…`。console.* の中とコメントは除く）。
//     `…${x}…` や '…' + x + '…' は、x の部分を {0} {1} … にした「型」として拾う（画面では、そこに何が入っても当てはまる）
//   - <b> や <a> を含む段落など、太字やリンクが混ざった文章は、段落ごとに「まとまり（b）」として拾う（文章として訳せるように）
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = path.resolve(import.meta.dirname, '..');
const PUB = path.join(ROOT, 'public');
const TSV = path.join(ROOT, 'tools', 'i18n', 'en.txt');
const OUT = path.join(PUB, 'i18n');

const JP = /[぀-ヿ㐀-鿿！-～　-〿]/;
const JPCHAR = /[぀-ヿ㐀-鿿]/;   // かな・漢字が1字でもあるものだけ拾う
const norm = s => s.replace(/\s+/g, ' ').trim();
export const idOf = (kind, key) => crypto.createHash('sha1').update(kind + ':' + key).digest('base64url').slice(0, 7);

// ---------- HTML ----------
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const INLINE = new Set(['b', 'strong', 'em', 'i', 'a', 'code', 'kbd', 'br', 'small', 'span', 'sup', 'sub', 'u', 'mark', 's', 'wbr']);
const ATTRS = ['title', 'placeholder', 'aria-label', 'alt'];
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', times: '×', larr: '←', rarr: '→', hellip: '…', middot: '·', mdash: '—', ndash: '–', copy: '©' };
const decode = s => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : (ENT[e.toLowerCase()] ?? m));

/** HTML を、ゆるく木にする（{tag, attrs, children, start, end} / {text}）。script・style の中身は raw として持つ */
function parseHTML(src) {
  const root = { tag: '#root', attrs: {}, children: [] }, stack = [root];
  const re = /<!--[\s\S]*?-->|<!doctype[^>]*>|<\/([a-zA-Z][\w-]*)\s*>|<([a-zA-Z][\w-]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/gi;
  let last = 0, m;
  const text = (a, b) => { if (b > a) stack.at(-1).children.push({ text: src.slice(a, b) }); };
  while ((m = re.exec(src))) {
    text(last, m.index); last = re.lastIndex;
    if (m[0].startsWith('<!')) continue;
    if (m[1]) {   // 閉じタグ
      const t = m[1].toLowerCase();
      const i = stack.map(x => x.tag).lastIndexOf(t);
      if (i > 0) { for (let k = stack.length - 1; k >= i; k--) stack[k].end = m.index; stack.length = i; }
      continue;
    }
    const tag = m[2].toLowerCase(), attrs = {};
    for (const a of m[3].matchAll(/([^\s=>/]+)(?:\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) attrs[a[1].toLowerCase()] = decode(a[3] ?? a[4] ?? a[5] ?? '');
    const el = { tag, attrs, children: [], start: last };
    stack.at(-1).children.push(el);
    if (tag === 'script' || tag === 'style' || tag === 'textarea') {
      const close = src.toLowerCase().indexOf('</' + tag, last);
      const e = close < 0 ? src.length : close;
      el.raw = src.slice(last, e); el.end = e;
      re.lastIndex = last = close < 0 ? src.length : src.indexOf('>', close) + 1;
      continue;
    }
    if (!VOID.has(tag) && !m[4]) stack.push(el);
  }
  text(last, src.length);
  return root;
}
const textOf = n => n.text != null ? decode(n.text) : (n.tag === 'script' || n.tag === 'style') ? '' : n.children.map(textOf).join('');
const pureInline = n => n.text != null || (INLINE.has(n.tag) && !n.attrs.id && n.children.every(pureInline));

/** HTML から文言を拾う。add(kind, key, extra) */
function walkHTML(node, add, src) {
  for (const c of node.children) {
    if (c.text != null) {
      const t = norm(decode(c.text));
      if (JPCHAR.test(t)) add('t', t);
      continue;
    }
    if (c.tag === 'script' || c.tag === 'style' || c.tag === 'textarea') continue;
    for (const a of ATTRS) if (c.attrs[a] && JPCHAR.test(c.attrs[a])) add('t', norm(c.attrs[a]));
    if ((c.tag === 'input') && /^(button|submit|reset)$/i.test(c.attrs.type || '') && JPCHAR.test(c.attrs.value || '')) add('t', norm(c.attrs.value));
    // 太字やリンクの混ざった段落 → まとまりで拾う
    if (c.children.some(x => x.text == null) && c.children.every(pureInline) && JPCHAR.test(textOf(c)) && src != null && c.end != null) {
      add('b', norm(textOf(c)), src.slice(c.start, c.end).replace(/\s+/g, ' ').trim());
      continue;
    }
    walkHTML(c, add, src);
  }
}

// ---------- JavaScript ----------
const PH = i => `\u0001${i}\u0001`;
function cook(raw) {
  return raw.replace(/\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|\r?\n|.)/g, (m, e) => {
    if (e[0] === 'u') return String.fromCodePoint(parseInt(e[1] === '{' ? e.slice(2, -1) : e.slice(1), 16));
    if (e[0] === 'x') return String.fromCharCode(parseInt(e.slice(1), 16));
    return { n: '\n', t: '\t', r: '', b: '', '0': '\0' }[e] ?? (e[0] === '\n' || e[0] === '\r' ? '' : e);
  });
}
/** JS を字句に分ける。文字列は {s: 中身}、テンプレートは {tpl: [文字, …], subs: [字句列, …]}、それ以外は {p: 記号} / {w: 語} */
function lexJS(src, i = 0, endChar = null) {
  const toks = [];
  let depth = 0;
  const prevSig = () => { for (let k = toks.length - 1; k >= 0; k--) return toks[k]; return null; };
  while (i < src.length) {
    const c = src[i], d = src[i + 1];
    if (c === '/' && d === '/') { i = src.indexOf('\n', i); if (i < 0) i = src.length; continue; }
    if (c === '/' && d === '*') { i = src.indexOf('*/', i + 2); i = i < 0 ? src.length : i + 2; continue; }
    if (/\s/.test(c)) { if (c === '\n') toks.push({ nl: true }); i++; continue; }
    if (c === "'" || c === '"') {
      let j = i + 1; while (j < src.length && src[j] !== c && src[j] !== '\n') j += src[j] === '\\' ? 2 : 1;
      toks.push({ s: cook(src.slice(i + 1, j)) }); i = j + 1; continue;
    }
    if (c === '`') {
      const parts = [], subs = []; let j = i + 1, buf = '';
      while (j < src.length && src[j] !== '`') {
        if (src[j] === '\\') { buf += src.slice(j, j + 2); j += 2; continue; }
        if (src[j] === '$' && src[j + 1] === '{') { parts.push(cook(buf)); buf = ''; const r = lexJS(src, j + 2, '}'); subs.push(r.toks); j = r.i; continue; }
        buf += src[j++];
      }
      parts.push(cook(buf)); toks.push({ tpl: parts, subs }); i = j + 1; continue;
    }
    if (c === '/') {
      const p = [...toks].reverse().find(t => !t.nl);
      const isDiv = p && ((p.w && !/^(return|typeof|case|in|of|delete|void|throw|new|instanceof|else|do)$/.test(p.w)) || (p.p && /[)\]]/.test(p.p)) || p.s != null || p.tpl);
      if (!isDiv) {   // 正規表現
        let j = i + 1, cls = false;
        while (j < src.length && src[j] !== '\n') { if (src[j] === '\\') { j += 2; continue; } if (src[j] === '[') cls = true; else if (src[j] === ']') cls = false; else if (src[j] === '/' && !cls) break; j++; }
        j++; while (/[a-z]/i.test(src[j] || '')) j++;
        toks.push({ w: '/re/' }); i = j; continue;
      }
    }
    if (endChar && c === '}' && depth === 0) return { toks, i: i + 1 };
    if (/[A-Za-z_$0-9\u0080-￿]/.test(c)) { let j = i; while (j < src.length && /[A-Za-z_$0-9.\u0080-￿]/.test(src[j]) && !/[\s]/.test(src[j])) j++; toks.push({ w: src.slice(i, j) }); i = j; continue; }
    if (c === '{') depth++; if (c === '}') depth--;
    const three = src.slice(i, i + 3), two = src.slice(i, i + 2);
    const op = ['===', '!==', '...', '**=', '>>>'].includes(three) ? three : ['=>', '==', '!=', '<=', '>=', '&&', '||', '??', '?.', '++', '--', '+=', '-=', '*=', '/='].includes(two) ? two : c;
    toks.push({ p: op }); i += op.length;
  }
  return { toks, i };
}

const STOP = new Set([';', ',', '=', '(', '[', '{', '}', ')', ']', ':', '?', '=>', '&&', '||', '??', '+=', '==', '===', '!=', '!==', '<', '>', '<=', '>=', '!', 'return']);
/** 字句列から文言を拾う（'…' + x + '…' の連結は、型にまとめる） */
function collectJS(toks, add) {
  const sig = toks.filter(t => !t.nl);
  const used = new Set();
  const isStr = t => t && (t.s != null || t.tpl);
  // 1つの項（+ で区切られた部分）の終わり / 始まりを探す
  const operandEnd = k => { let d = 0; for (; k < sig.length; k++) { const t = sig[k]; if (t.p && '([{'.includes(t.p)) d++; else if (t.p && ')]}'.includes(t.p)) { if (d === 0) return k; d--; } else if (d === 0 && ((t.p && (t.p === '+' || STOP.has(t.p))) || t.w === 'return')) return k; } return k; };
  const operandStart = k => { let d = 0; for (; k >= 0; k--) { const t = sig[k]; if (t.p && ')]}'.includes(t.p)) d++; else if (t.p && '([{'.includes(t.p)) { if (d === 0) return k + 1; d--; } else if (d === 0 && ((t.p && (t.p === '+' || STOP.has(t.p))) || t.w === 'return')) return k + 1; } return 0; };
  for (let k = 0; k < sig.length; k++) {
    const t = sig[k];
    if (t.w && /^console\./.test(t.w) && sig[k + 1]?.p === '(') {   // console.* の中は拾わない
      let d = 0, j = k + 1; for (; j < sig.length; j++) { if (sig[j].p === '(') d++; else if (sig[j].p === ')' && --d === 0) break; }
      for (let x = k; x <= j; x++) used.add(x); k = j; continue;
    }
    if (t.tpl) t.subs.forEach(s => collectJS(s, add));
    if (!isStr(t) || used.has(k)) continue;
    // 連結を左右に広げる
    let a = k, b = k;
    while (sig[a - 1]?.p === '+') { const s = operandStart(a - 2); if (s > a - 2) break; a = s; }
    while (sig[b + 1]?.p === '+') { const e = operandEnd(b + 2); if (e <= b + 2) break; b = e - 1; }
    // a..b を項に分ける
    const items = []; let cur = [];
    let d = 0;
    for (let x = a; x <= b; x++) { const y = sig[x]; if (y.p && '([{'.includes(y.p)) d++; if (y.p && ')]}'.includes(y.p)) d--; if (d === 0 && y.p === '+') { items.push(cur); cur = []; } else cur.push([y, x]); }
    items.push(cur);
    // 文字列だけの項は、ここで使ったことにする（式の項の中の文字列は、あとで別に拾う）
    for (const it of items) if (it.length === 1 && isStr(it[0][0])) used.add(it[0][1]);
    for (const it of items) for (let q = 0; q < it.length; q++) it[q] = it[q][0];
    let s = '', n = 0;
    const exprs = [];
    for (const it of items) {
      if (it.length === 1 && it[0].s != null) s += it[0].s;
      else if (it.length === 1 && it[0].tpl) { it[0].tpl.forEach((p, i) => { s += p; if (i < it[0].subs.length) s += PH(n++); }); }
      else s += PH(n++);
    }
    addString(s, add);
  }
}
/** 1つの文字列（{n} 入り）から文言を拾う。HTML らしければ、HTML として読む */
function addString(s, add) {
  if (!JPCHAR.test(s)) return;
  if (/<\/?[a-zA-Z][\w-]*[\s>/]/.test(s)) {
    const tree = parseHTML(s);
    walkHTML(tree, (kind, key, extra) => { if (kind === 'b' && /\u0001/.test(extra)) return; if (kind === 'b') add(kind, fix(key), fix(extra)); else addSeg(key); }, s);
    // まとまりにならなかった（{n} を含む）段落は、文字ごとに拾う
    const each = n => { for (const c of n.children || []) { if (c.text != null) addSeg(norm(decode(c.text))); else if (c.tag !== 'script' && c.tag !== 'style') each(c); } };
    each(tree);
    return;
  }
  addSeg(norm(s));
  function addSeg(t) { if (!JPCHAR.test(t)) return; add('t', fix(t)); }
}
// {n} を、文言ごとに 0 から振り直す
function fix(t) { const map = new Map(); return t.replace(/\u0001(\d+)\u0001/g, (m, i) => { if (!map.has(i)) map.set(i, map.size); return `{${map.get(i)}}`; }); }

// ---------- ページごとの文言 ----------
const SHARED_JS = fs.readdirSync(PUB).filter(f => f.endsWith('.js') && !/^(firebase-.*|i18n)\.js$/.test(f));
export const PAGES = fs.readdirSync(PUB).filter(f => f.endsWith('.html') && !/^(404|d_calc)\.html$/.test(f));   // D計算は、画面に独自の切り替えがある

function keysOfFile(file) {
  const src = fs.readFileSync(path.join(PUB, file), 'utf8');
  const out = new Map();
  const add = (kind, key, extra) => { if (!key || !JPCHAR.test(key)) return; const id = idOf(kind, key); if (!out.has(id)) out.set(id, { kind, key, extra }); };
  if (file.endsWith('.js')) { collectJS(lexJS(src).toks, add); return out; }
  const tree = parseHTML(src);
  const titleEl = (function find(n) { for (const c of n.children || []) { if (c.tag === 'title') return c; const r = find(c); if (r) return r; } })(tree);
  if (titleEl) add('t', norm(textOf(titleEl)));
  const body = (function find(n) { for (const c of n.children || []) { if (c.tag === 'body') return c; const r = find(c); if (r) return r; } })(tree) || tree;
  walkHTML(body, add, src);
  (function scripts(n) { for (const c of n.children || []) { if (c.tag === 'script' && c.raw) collectJS(lexJS(c.raw).toks, add); else scripts(c); } })(tree);
  return out;
}
const importsOf = file => [...fs.readFileSync(path.join(PUB, file), 'utf8').matchAll(/(?:from\s*|import\s*\(\s*|import\s+)['"]\.\/([\w-]+\.js)['"]/g)].map(m => m[1]);
function deps(file, seen = new Set()) { for (const d of importsOf(file)) if (SHARED_JS.includes(d) && !seen.has(d)) { seen.add(d); deps(d, seen); } return seen; }

export function pageKeys(page) {
  const all = new Map(keysOfFile(page));
  for (const d of deps(page)) for (const [id, v] of keysOfFile(d)) if (!all.has(id)) all.set(id, v);
  return all;
}
export function readTSV() {
  const m = new Map();
  if (!fs.existsSync(TSV)) return m;
  for (const line of fs.readFileSync(TSV, 'utf8').split(/\r?\n/)) { if (line.length > 8 && line[7] === ' ' && line[0] !== '#') m.set(line.slice(0, 7), line.slice(8).replace(/\\n/g, '\n')); }
  return m;
}

if (process.argv[1] && process.argv[1].endsWith('i18n.mjs')) {
  const [cmd, ...args] = process.argv.slice(2);
  const tsv = readTSV();
  if (cmd === 'stats') {
    let tot = 0, done = 0; const seen = new Set();
    for (const p of PAGES) { const k = pageKeys(p); const d = [...k.keys()].filter(id => tsv.has(id)).length; console.log(p.padEnd(30), String(k.size).padStart(5), String(d).padStart(5)); for (const id of k.keys()) { if (!seen.has(id)) { seen.add(id); tot++; if (tsv.has(id)) done++; } } }
    console.log('unique', tot, 'done', done);
  } else if (cmd === 'todo') {
    const seen = new Set();
    for (const p of args.length ? args : PAGES) for (const [id, v] of pageKeys(p)) {
      if (tsv.has(id) || seen.has(id)) continue; seen.add(id);
      console.log(`${id}\t${v.kind}\t${v.kind === 'b' ? v.extra : v.key.replace(/\n/g, '\\n')}`);
    }
  } else if (cmd === 'build') {
    fs.mkdirSync(OUT, { recursive: true });
    // 部分の置き換え（データに混ざって出る決まった言葉。例: 「Aクラス 男子」の「男子」）。tools/i18n/fragments.txt に「日本語 = 英語」
    const FR = path.join(ROOT, 'tools', 'i18n', 'fragments.txt');
    const f = fs.existsSync(FR) ? Object.fromEntries(fs.readFileSync(FR, 'utf8').split(/\r?\n/).filter(l => l.includes(' = ') && l[0] !== '#').map(l => { const i = l.indexOf(' = '); return [l.slice(0, i), l.slice(i + 3)]; })) : {};
    let missing = 0;
    for (const p of PAGES) {
      const t = {}, b = {}, pat = [];
      for (const [id, v] of pageKeys(p)) {
        const en = tsv.get(id);
        if (en == null) { missing++; continue; }
        if (v.kind === 'b') b[v.key] = en;
        else if (/\{\d+\}/.test(v.key)) pat.push([v.key, en]);
        else t[v.key] = en;
      }
      fs.writeFileSync(path.join(OUT, p.replace(/\.html$/, '.json')), JSON.stringify({ t, b, p: pat, f }));
    }
    console.log('built', PAGES.length, 'pages; untranslated', missing);
  } else console.log('usage: node tools/i18n.mjs stats|todo [page...]|build');
}
