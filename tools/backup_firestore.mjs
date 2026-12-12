// 本番の Firestore を、読み取りだけで手元に書き出す（バックアップ）。書込は一切しない。
//
// 使い方（リポジトリのフォルダで）:
//   node tools/backup_firestore.mjs            … 全部の大会を書き出す
//   node tools/backup_firestore.mjs <大会ID>   … その大会だけ（大会・選手・団体・結果・申請技など）と、技マスタ・管理者一覧
//
// 書き出し先: backups/<日時>/ の下に、コレクションごとの JSON（Firestore の REST API の形そのまま。型も日時も失わない）
//   と、件数をまとめた summary.json。backups/ は選手の氏名などを含むので git には入れない（.gitignore 済み）。
//
// ログイン: firebase login 済みなら、その認証で読む（権限の管理のデータ staff / grants などは、ログインなしでは読めないため）。
//   ログインしていなければ、誰でも読めるコレクションだけを書き出し、読めないものは飛ばして知らせる。
// 注意: 書き出すコレクションは下の一覧で決め打ちしている。
//       新しいコレクション（大会の下のものを含む）を作ったら、COLLECTIONS / TOURNAMENT_SUBS / SUBMISSION_SUBS に足すこと。
import fs from 'node:fs';
import path from 'node:path';

const PROJECT = 'trampoline-dd-test';
const BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const ROOT_PREFIX = `projects/${PROJECT}/databases/(default)/documents/`;

const COLLECTIONS = ['tournaments', 'results', 'submissions', 'skillMaster', 'admins', 'meta'];   // いちばん上のコレクション
// 権限の管理・技マスターの履歴（ログインしないと読めない）
const PROTECTED = ['admins', 'staff', 'grants', 'accessRequests', 'users', 'skillHistory'];
COLLECTIONS.push(...PROTECTED.filter(c => !COLLECTIONS.includes(c)));
const TOURNAMENT_SUBS = ['athletes', 'teams', 'clubLinks', 'venuePresence', 'live', 'publicBoard'];   // tournaments/{id} の下
const SUBMISSION_SUBS = ['revisions'];   // submissions/{id} の下

const EVENT = process.argv[2] || null;
const stamp = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Tokyo' }).replace(/[-: ]/g, '').replace(/^(\d{8})(\d{4}).*/, '$1_$2');
const OUT = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', 'backups', EVENT ? `${stamp}_${EVENT}` : stamp);

const sleep = ms => new Promise(r => setTimeout(r, ms));

// firebase login 済みのアクセストークン（無ければ null）。tests/firestore_rules.test.mjs と同じ取り方
async function getToken() {
  try {
    const os = await import('node:os');
    const cfg = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.config/configstore/firebase-tools.json'), 'utf8'));
    const t = cfg.tokens;
    if (t?.access_token && t.expires_at && t.expires_at > Date.now() + 60000) return t.access_token;
    if (!t?.refresh_token) return null;
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: t.refresh_token,
        client_id: '563584335869-fgrhgmd47bqnekij5i8b5pr03ho849e6.apps.googleusercontent.com', client_secret: 'j9iVZfS8kkCEFUPaAeJV0sAi' }),
    });
    return (await res.json()).access_token || null;
  } catch { return null; }
}
const TOKEN = await getToken();
if (!TOKEN) console.warn('※ firebase login の認証が見つからないため、ログインなしで読みます（権限の管理のデータは飛ばします）');

async function call(url, opt) {
  for (let i = 0; ; i++) {
    try {
      const headers = { ...(opt?.headers || {}), ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}) };
      const res = await fetch(url, { ...opt, headers, signal: AbortSignal.timeout(60000) });
      if (res.status === 403 && !TOKEN) { const e = new Error('403'); e.forbidden = true; throw e; }
      const body = await res.json();
      if (!res.ok) throw new Error(`${res.status} ${body?.error?.message || ''}`);
      return body;
    } catch (e) {
      if (e.forbidden) throw e;
      if (i >= 4) throw new Error(`読み込みに失敗: ${url}\n  ${e.message}`);
      await sleep(1000 * (i + 1));
    }
  }
}

/** コレクションの全ドキュメント（parent は '' か 'tournaments/xxx' のような親ドキュメントのパス） */
async function listAll(parent, coll) {
  const docs = []; let token = '';
  do {
    const d = await call(`${BASE}/${parent ? parent + '/' : ''}${coll}?pageSize=300${token ? '&pageToken=' + encodeURIComponent(token) : ''}`);
    docs.push(...(d.documents || []));
    token = d.nextPageToken || '';
  } while (token);
  return docs;
}

/** eventId が一致するドキュメント（大会を1つに絞るとき） */
async function byEvent(coll, eventId) {
  const rows = await call(`${BASE}:runQuery`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: coll }], where: { fieldFilter: { field: { fieldPath: 'eventId' }, op: 'EQUAL', value: { stringValue: eventId } } } } }),
  });
  return rows.filter(r => r.document).map(r => r.document);
}

async function getDoc(p) {
  const res = await fetch(`${BASE}/${p}`, { signal: AbortSignal.timeout(60000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`読み込みに失敗: ${p} (${res.status})`);
  return res.json();
}

const relPath = d => d.name.slice(ROOT_PREFIX.length);   // 'tournaments/abc/athletes/xyz' など
const summary = {};
function save(name, docs) {
  fs.writeFileSync(path.join(OUT, `${name.replace('/*/', '__').replace(/\//g, '__')}.json`), JSON.stringify(docs));
  summary[name] = docs.length;
  console.log(`  ${name}: ${docs.length} 件`);
}

fs.mkdirSync(OUT, { recursive: true });
console.log(`書き出し先: ${OUT}`);

// 大会
let tournaments;
if (EVENT) {
  const t = await getDoc(`tournaments/${EVENT}`);
  if (!t) { console.error(`大会が見つかりません: ${EVENT}`); process.exit(1); }
  tournaments = [t];
} else {
  tournaments = await listAll('', 'tournaments');
}
save('tournaments', tournaments);

// 大会の下のコレクション（全大会分を、種類ごとに1つのファイルにまとめる）
for (const sub of TOURNAMENT_SUBS) {
  const all = [];
  for (const t of tournaments) all.push(...await listAll(relPath(t), sub));
  save(`tournaments/*/${sub}`, all);
}

// 結果・申請技
const results = EVENT ? await byEvent('results', EVENT) : await listAll('', 'results');
save('results', results);
const submissions = EVENT ? await byEvent('submissions', EVENT) : await listAll('', 'submissions');
save('submissions', submissions);
for (const sub of SUBMISSION_SUBS) {
  const all = [];
  for (const s of submissions) all.push(...await listAll(relPath(s), sub));
  save(`submissions/*/${sub}`, all);
}

// 大会に関係なく共通のもの
for (const c of COLLECTIONS.filter(c => !['tournaments', 'results', 'submissions'].includes(c))) {
  try { save(c, await listAll('', c)); }
  catch (e) { if (e.forbidden) console.warn(`※ ${c} はログインなしでは読めないため、飛ばしました`); else throw e; }
}

fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify({ project: PROJECT, event: EVENT, exportedAt: new Date().toISOString(), counts: summary }, null, 2));
console.log('完了しました。');
