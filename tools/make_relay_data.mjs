// 中継担当向けの見本ページ（public/relay.html）のデータ（public/demo/relay-data.js）を作る。1回だけ使う道具。
//   使い方: node tools/make_relay_data.mjs <fetch_demo_data.mjs と同じ形の、大会データの JSON>
// 元の大会: 第50回東日本トランポリン競技選手権大会・Aクラス男子。岸 大貴選手が、予選1本目・決勝のそれぞれで最後に演技した場面にする。
// 順位表は、予選は2本とも終わった時点、決勝は岸選手が確定した直後。どちらも1ページ目（8人）だけを出し、その8人は決勝進出者と同じ。
// 公開するページなので、画面に出る8人（決勝進出者）のほかは、氏名・所属を入れない（順位を出すための得点だけにする）。
import fs from 'node:fs';
import path from 'node:path';
const R = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const EVENT = 'relay';
const isA = a => a.type === 'individual' && a.class === 'Aクラス' && a.gender === '男子';
const list = R.athletes.filter(isA);
const star = list.find(a => a.name1.replace(/\s/g, '') === '岸大貴');
if (!star) throw new Error('岸 大貴選手が見つかりません');
const pick = (o, keys) => Object.fromEntries(keys.filter(k => o[k] !== undefined).map(k => [k, o[k]]));
const newId = new Map(list.map((a, i) => [a.id, a === star ? 'star' : 'x' + (i + 1)]));
const athletes = {}, rounds = { pre1: {}, pre2: {}, final: {} };
for (const a of list) athletes[newId.get(a.id)] = { ...pick(a, ['type', 'class', 'gender', 'order']), name1: a.finalOrder != null ? a.name1.replace(/\s+/g, '　') : '', club1: a.finalOrder != null ? a.club1 : '', ...(a === star ? pick(a, ['flightGroup', 'finalOrder']) : {}) };
for (const r of R.results) {
  const id = newId.get(r.athleteId);
  if (!id || !rounds[r.round] || !r.published) continue;
  const mine = id === 'star';
  const x = pick(r, mine
    ? ['round', 'validCount', 'hdtsPerSkillByPanel', 'execution', 'officialSkills', 'officialTotalDD', 'penaltyItems', 'penalty', 'officialD', 'officialEPerSkill', 'officialE', 'officialELanding', 'officialTH', 'tof', 'hd', 'officialTotal']
    : ['round', 'officialTotal', 'officialD', 'officialTH', 'officialE', 'tof', 'hd', 'dns']);
  // 岸選手が最後に確定した（いちばん新しい）ことにする
  rounds[r.round][`${EVENT}_${id}_${r.round}`] = { ...x, eventId: EVENT, athleteId: id, published: true, publishedAt: { __rel: mine && r.round !== 'pre1' ? -60000 : mine ? -120000 : -3600000 } };
}
const subs = {};
for (const s of R.submissions) if (s.athleteId === star.id && rounds[s.round]) subs[`${EVENT}_star_${s.round}`] = { eventId: EVENT, athleteId: 'star', round: s.round, skills: s.skills.map(k => pick(k, ['id', 'skill', 'dd'])) };
const used = new Set(Object.values(rounds).flatMap(o => Object.values(o)).flatMap(r => r.officialSkills || []).concat(Object.values(subs).flatMap(s => s.skills.map(k => k.id))).map(String));
const skills = Object.fromEntries(R.skillMaster.filter(s => used.has(String(s.id))).map(({ id, updatedAt, ...s }) => [id, s]));
const data = { athletes, rounds, subs, skills, classRules: { individual: { 'Aクラス': R.tour.classRules.individual['Aクラス'] } } };
fs.writeFileSync(path.resolve(import.meta.dirname, '../public/demo/relay-data.js'), `// 自動生成（tools/make_relay_data.mjs）。中継担当向けの見本（../relay.html）のデータ。画面に出る8人のほかは、氏名を入れていない。
import { seed } from "./fake-firestore.js";
const D = ${JSON.stringify(data)};
const p = new URLSearchParams(location.search);
const cup = p.get('cup') === 'dreamers' ? 'dreamers' : 'ueyama', final = p.get('round') === 'final', rank = p.get('view') === 'rank';
// 予選の個人スコアは1本目の直後、予選の順位表は2本とも終わった時点
const results = Object.assign({}, ...(final ? ['final'] : rank ? ['pre1', 'pre2'] : ['pre1']).map(k => D.rounds[k]));
const docs = { "tournaments/${EVENT}": {
  name: cup === 'dreamers' ? 'ドリーマーズカップ' : '上山杯', classRules: D.classRules, venueScreen: 'score', calculating: false, inquiry: false, rankingCarousel: { active: false }, liveState: {},
  // 得点の画面・順位表の1ページ目で止めておく（本番は、順に切り替わる）
  displaySettings: { animTotalSec: 10, holdSec: 1000000, rankingRows: 8, rankingPageSec: 1000000, colorTheme: cup, finalMode: final },
} };
const put = (prefix, o) => { for (const [id, v] of Object.entries(o)) docs[prefix + id] = v; };
put("tournaments/${EVENT}/athletes/", D.athletes); put("results/", results); put("submissions/", D.subs); put("skillMaster/", D.skills);
seed(docs);
`);
console.log({ athletes: list.length, pre1: Object.keys(rounds.pre1).length, final: Object.keys(rounds.final).length, skills: Object.keys(skills).length });
