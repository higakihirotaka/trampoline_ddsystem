import test from 'node:test';
import assert from 'node:assert/strict';
import { loadEsm } from './helpers.mjs';

const {
  round1, applyIfChanged, normalizeClassRules, extractTbScores, calcQualifyingScore, calcQualifyingTb,
  calcFinalScore, compareRankEntries, assignRanks, calcBonus, resolveEJudgeCount, getJudgeRoles,
  judgeRosterLeafKey, buildJudgeRosterGroups, applyJudgeRosterOrder, filterHiddenJudgeRosterGroups, buildIntroSteps,
  tbOrderOf, routineTotal, isQualifyingDns, teamRoutineComp, rankTeamList, isRevisingResult, isFinalWithoutOrder, listRevisingResults,
  judgeNameKey, judgeBlockKey, judgeRoleRank, findJudgeConflicts, canPlaceJudgeItem, rosterOrderFromSchedule,
} = await loadEsm('shared.js');

test('round1: 浮動小数の誤差を小数第1位に丸める', () => {
  assert.equal(round1(0.6 + 0.1 + 1.5 + 0.3 + 5.4), 7.9);
  assert.equal(round1(7.900000000000001), 7.9);
  assert.equal(round1(0.04), 0);
  assert.equal(round1(0.05), 0.1);
});

test('applyIfChanged: 値が変わったときだけ apply を呼ぶ', () => {
  const cache = {}, calls = [];
  applyIfChanged(cache, 'k', { a: 1 }, v => calls.push(v));
  applyIfChanged(cache, 'k', { a: 1 }, v => calls.push(v));
  applyIfChanged(cache, 'k', { a: 2 }, v => calls.push(v));
  applyIfChanged(cache, 'other', { a: 2 }, v => calls.push(v));
  assert.equal(calls.length, 3);
});

test('normalizeClassRules: 新旧フォーマットを統一', () => {
  assert.deepEqual(normalizeClassRules(null), { individual: {}, synchro: {} });
  assert.deepEqual(normalizeClassRules({}), { individual: {}, synchro: {} });
  assert.deepEqual(normalizeClassRules({ C: { a: 1 } }), { individual: { C: { a: 1 } }, synchro: {} });
  const neu = { individual: { C: {} }, synchro: { D: {} } };
  assert.equal(normalizeClassRules(neu), neu);
  assert.deepEqual(normalizeClassRules({ synchro: { D: {} } }).synchro, { D: {} });
});

test('extractTbScores: T/H/D の抽出と旧フィールド名のフォールバック', () => {
  assert.deepEqual(extractTbScores(null), { tof: null, hd: null, diff: null });
  assert.deepEqual(extractTbScores({ tof: 10, hd: { total: 9 }, officialD: 6 }), { tof: 10, hd: 9, diff: 6 });
  assert.deepEqual(extractTbScores({ dd: 5 }), { tof: null, hd: null, diff: 5 });
  assert.equal(extractTbScores({ tof: 0 }).tof, 0);
});

test('calcQualifyingScore: 本数とモード', () => {
  assert.equal(calcQualifyingScore(50, 60, 1, 'total'), 50);
  assert.equal(calcQualifyingScore(50, 60, 2, 'total'), 110);
  assert.equal(calcQualifyingScore(50, 60, 2, 'best'), 60);
  assert.equal(calcQualifyingScore(50, null, 2, 'total'), 50);
  assert.equal(calcQualifyingScore(null, 60, 2, 'best'), 60);
  assert.equal(calcQualifyingScore(null, null, 2, 'best'), null);
});

test('calcQualifyingTb: best は2本合計とベスト演技のT/H/D、total は2本合計のT/H/D', () => {
  const r1 = { tof: 10, hd: { total: 9 }, officialD: 6 }, r2 = { tof: 12, hd: { total: 8 }, officialD: 7 };
  const best = calcQualifyingTb(50, 60, r1, r2, 2, 'best');
  assert.equal(best.tbSum, 110);
  assert.deepEqual(best.tb, { tof: 12, hd: 8, diff: 7 });
  const total = calcQualifyingTb(50, 60, r1, r2, 2, 'total');
  assert.equal(total.tbSum, null);
  assert.deepEqual(total.tb, { tof: 22, hd: 17, diff: 13 });
  assert.deepEqual(calcQualifyingTb(50, null, r1, null, 2, 'best'), { tbSum: null, tb: { tof: 10, hd: 9, diff: 6 } });
  assert.deepEqual(calcQualifyingTb(null, 60, null, r2, 2, 'best').tb, { tof: 12, hd: 8, diff: 7 });
  assert.equal(calcQualifyingTb(50, 60, r1, r2, 1, 'best').tbSum, null);
});

test('calcFinalScore: zero / combined', () => {
  assert.equal(calcFinalScore(100, 50, 'zero'), 50);
  assert.equal(calcFinalScore(100, null, 'zero'), null);
  assert.equal(calcFinalScore(100, 50, 'combined'), 150);
  assert.equal(calcFinalScore(100, null, 'combined'), 100);
  assert.equal(calcFinalScore(null, 50, 'combined'), 50);
});

const E = (qualScore, tbSum = null, tb = {}) => ({ qualScore, tbSum, tb: { tof: null, hd: null, diff: null, ...tb } });

test('compareRankEntries: 主スコア降順・未確定は末尾', () => {
  assert.ok(compareRankEntries(E(60), E(50)) < 0);
  assert.ok(compareRankEntries(E(50), E(60)) > 0);
  assert.ok(compareRankEntries(E(null), E(50)) > 0);
  assert.ok(compareRankEntries(E(50), E(null)) < 0);
  assert.equal(compareRankEntries(E(null), E(null)), 0);
});

test('compareRankEntries: 同点は 2本合計 → T → H → D の順', () => {
  assert.ok(compareRankEntries(E(60, 110), E(60, 100)) < 0);
  assert.ok(compareRankEntries(E(60, null, { tof: 12 }), E(60, null, { tof: 11 })) < 0);
  assert.ok(compareRankEntries(E(60, null, { tof: 12, hd: 8 }), E(60, null, { tof: 12, hd: 9 })) > 0);
  assert.ok(compareRankEntries(E(60, null, { tof: 12, hd: 8, diff: 7 }), E(60, null, { tof: 12, hd: 8, diff: 6 })) < 0);
  assert.equal(compareRankEntries(E(60, null, { tof: 12 }), E(60, null, { tof: 12 })), 0);
  // 小数第3位までで比較: 60.0004 と 60.0001 は同点
  assert.equal(compareRankEntries(E(60.0004), E(60.0001)), 0);
});

test('compareRankEntries: タイブレークの順番はエントリの tbOrder（クラスの設定）に従う', () => {
  const O = (e, tbOrder) => ({ ...e, tbOrder });
  // 2本合計は a、T は b が上 → 既定（合計が先）なら a、T を先にすれば b
  const a = E(60, 110, { tof: 11 }), b = E(60, 100, { tof: 12 });
  assert.ok(compareRankEntries(a, b) < 0);
  assert.ok(compareRankEntries(O(a, ['tof', 'sum']), O(b, ['tof', 'sum'])) > 0);
  // D を最優先
  const c = E(60, null, { tof: 12, diff: 6 }), d = E(60, null, { tof: 11, diff: 7 });
  assert.ok(compareRankEntries(O(c, ['diff', 'tof']), O(d, ['diff', 'tof'])) > 0);
  // 使わない項目は比べない（T だけ → T が同じなら同点）
  assert.equal(compareRankEntries(O(E(60, 110, { tof: 12 }), ['tof']), O(E(60, 100, { tof: 12 }), ['tof'])), 0);
  // 空なら、同点のまま
  assert.equal(compareRankEntries(O(a, []), O(b, [])), 0);
  // assignRanks の同順位判定も、同じ順番に従う
  const list = [O(E(60, 110, { tof: 12 }), ['tof']), O(E(60, 100, { tof: 12 }), ['tof'])];
  assignRanks(list);
  assert.deepEqual(list.map(r => r.rank), [1, 1]);
});

test('tbOrderOf: 未設定は既定（2本合計→T→H→D）、知らない項目と重複は除く', () => {
  assert.deepEqual(tbOrderOf({}), ['sum', 'tof', 'hd', 'diff']);
  assert.deepEqual(tbOrderOf(null), ['sum', 'tof', 'hd', 'diff']);
  assert.deepEqual(tbOrderOf({ tbOrder: ['diff', 'x', 'tof', 'diff'] }), ['diff', 'tof']);
  assert.deepEqual(tbOrderOf({ tbOrder: [] }), []);
  // 返した配列を変えても、既定は変わらない
  tbOrderOf({}).push('x');
  assert.deepEqual(tbOrderOf({}), ['sum', 'tof', 'hd', 'diff']);
});

test('assignRanks: 同点は同順位、次は人数分飛ぶ', () => {
  const list = [E(70), E(60), E(60), E(50), E(null), E(null)];
  assignRanks(list);
  assert.deepEqual(list.map(r => r.rank), [1, 2, 2, 4, 5, 6]);
});

test('assignRanks: 浮動小数の誤差で同点が崩れない', () => {
  const list = [E(0.1 + 0.2), E(0.3)];
  assignRanks(list);
  assert.deepEqual(list.map(r => r.rank), [1, 1]);
});

test('assignRanks: 決勝は、決勝の得点と T・H・D がすべて同じなら同順位（予選の合計が違っても比べない）', () => {
  // 会場ディスプレイの得点画面の RANK も、この順位を使う（以前は独自の判定で、予選の合計の差で順位を分けていた）
  const fin = (total, tb, pre1, pre2) => ({ qualScore: total, total, tbSum: null, tb, pre1, pre2 });
  const list = [fin(55.5, { tof: 16, hd: 9, diff: 15 }, 54, 53), fin(55.5, { tof: 16, hd: 9, diff: 15 }, 50, 49)].sort(compareRankEntries);
  assignRanks(list);
  assert.deepEqual(list.map(r => r.rank), [1, 1]);
});

test('routineTotal: 棄権（dns）の演技は、前に確定した得点が残っていても得点なし', () => {
  assert.equal(routineTotal({ officialTotal: 50.1 }), 50.1);
  assert.equal(routineTotal({ officialTotal: 50.1, dns: true }), null);
  assert.equal(routineTotal({}), null);
  assert.equal(routineTotal(null), null);
});

test('isQualifyingDns: 予選の演技がどれも得点なしで、どれかが棄権のときだけ棄権（1本でも得点があれば順位を付ける）', () => {
  const ok = { officialTotal: 45 }, dns = { dns: true, officialTotal: 40 }, waiting = null;
  assert.equal(isQualifyingDns(dns, ok, 2), false);    // 1本目棄権・2本目は得点あり → 2本目で順位
  assert.equal(isQualifyingDns(ok, dns, 2), false);
  assert.equal(isQualifyingDns(dns, dns, 2), true);
  assert.equal(isQualifyingDns(dns, waiting, 2), true); // 2本目がまだでも、得点が1つも無いあいだは棄権の枠
  assert.equal(isQualifyingDns(waiting, waiting, 2), false);  // 演技待ち
  assert.equal(isQualifyingDns(dns, ok, 1), true);     // 予選1本なら、1本目の棄権で棄権
});

// ---------- 団体の順位 ----------
const tc = (total, T = 0, H = 0, D = 0) => ({ total, T, H, D });
const mem = (id, p1, p2) => ({ id, p1, p2 });

test('teamRoutineComp: result から得点・T・H・D。棄権と未実施は0', () => {
  assert.deepEqual(teamRoutineComp({ officialTotal: 50, tof: 15, hd: { total: 9 }, officialD: 12 }), tc(50, 15, 9, 12));
  assert.deepEqual(teamRoutineComp({ officialTotal: 50, dns: true }), tc(0));
  assert.deepEqual(teamRoutineComp(null), tc(0));
});

test('rankTeamList（ベスト方式）: 選手ごとに良い方の本、その上位3名の合計。T・H・D は、数えた3名の採用した本の合計', () => {
  const t = rankTeamList([{ name: '甲', members: [mem('a', tc(40, 1, 1, 1), tc(48, 2, 2, 2)), mem('b', tc(45, 3, 3, 3), null), mem('c', tc(30, 4, 4, 4)), mem('d', tc(20, 9, 9, 9))] }], 'best');
  assert.equal(t[0].score, 123);
  assert.deepEqual([t[0].T, t[0].H, t[0].D], [9, 9, 9]);   // 2（a の2本目）+3（b）+4（c）。数えない d（9）は入れない
  assert.deepEqual(t[0].members.map(m => [m.id, m.adopt, m.counted]), [['a', 2, true], ['b', 1, true], ['c', 1, true], ['d', 1, false]]);
});

test('rankTeamList（合計方式）: 1本目の上位3名＋2本目の上位3名。数えた本が分かる', () => {
  const t = rankTeamList([{ members: [mem('a', tc(10), tc(20)), mem('b', tc(30), tc(1)), mem('c', tc(5), tc(25)), mem('d', tc(6), tc(2))] }], 'total');
  assert.equal(t[0].score, (30 + 10 + 6) + (25 + 20 + 2));
  assert.deepEqual(t[0].members.map(m => [m.id, m.c1, m.c2]), [['b', true, false], ['a', true, true], ['c', false, true], ['d', true, true]]);
});

test('rankTeamList（合計方式）: T・H・D は、1本目で数えた3名の1本目 ＋ 2本目で数えた3名の2本目', () => {
  const t = rankTeamList([{ members: [mem('a', tc(10, 1), tc(20, 10)), mem('b', tc(30, 2), tc(1, 99)), mem('c', tc(5, 99), tc(25, 20)), mem('d', tc(6, 4), tc(2, 30))] }], 'total');
  // 1本目で数える: b, a, d → T 2+1+4。2本目で数える: c, a, d → T 20+10+30。数えない c の1本目・b の2本目（99）は入れない
  assert.equal(t[0].T, (2 + 1 + 4) + (20 + 10 + 30));
});

test('rankTeamList: 団体得点が同じなら、数えた3名の T で比べる（数えない4人目の T は関係ない）', () => {
  const t = rankTeamList([
    { name: 'A', members: [mem('a1', tc(50, 16)), mem('a2', tc(50, 16)), mem('a3', tc(50, 16)), mem('a4', tc(10, 19))] },
    { name: 'B', members: [mem('b1', tc(50, 17)), mem('b2', tc(50, 16)), mem('b3', tc(50, 16)), mem('b4', tc(10, 10))] },
  ], 'best');
  assert.deepEqual(t.map(x => [x.name, x.T, x.rank]), [['B', 49, 1], ['A', 48, 2]]);
});

test('rankTeamList: 3位の選手が同点なら、T の大きい方を数える', () => {
  const t = rankTeamList([{ members: [mem('a', tc(50, 15)), mem('b', tc(45, 15)), mem('c', tc(40, 14)), mem('d', tc(40, 16))] }], 'best');
  assert.deepEqual(t[0].members.map(m => [m.id, m.counted]), [['a', true], ['b', true], ['d', true], ['c', false]]);
  assert.equal(t[0].T, 46);
});

test('rankTeamList: 同点は T → H → D。すべて同じなら同順位（次は飛ばす）', () => {
  const t = rankTeamList([
    { name: 'A', members: [mem('a', tc(50, 10, 9, 8))] },
    { name: 'B', members: [mem('b', tc(50, 11, 9, 8))] },
    { name: 'C', members: [mem('c', tc(50, 10, 9, 8))] },
    { name: 'D', members: [mem('d', tc(40))] },
  ], 'best');
  assert.deepEqual(t.map(x => [x.name, x.rank]), [['B', 1], ['A', 2], ['C', 2], ['D', 4]]);
});

test('rankTeamList: 足し算の誤差で団体得点がわずかに違っても、同じ得点として比べる（個人の順位と同じく小数第3位）', () => {
  // 28.96+44.55+22.85 = 96.35999999999999、28.94+44.57+22.85 = 96.36000000000001（どちらも 96.36）
  const t = rankTeamList([
    { name: 'A', members: [mem('a1', tc(28.96)), mem('a2', tc(44.55)), mem('a3', tc(22.85))] },
    { name: 'B', members: [mem('b1', tc(28.94)), mem('b2', tc(44.57)), mem('b3', tc(22.85))] },
  ], 'best');
  assert.deepEqual(t.map(x => x.rank), [1, 1]);
});

test('calcBonus: 男子は6本目から、女子・混合は3本目から +0.3', () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
  near(calcBonus('男子', 5), 0); near(calcBonus('男子', 6), 0.3); near(calcBonus('男子', 8), 0.9);
  near(calcBonus('女子', 2), 0); near(calcBonus('女子', 3), 0.3); near(calcBonus('女子', 4), 0.6);
  near(calcBonus('混合', 3), 0.3);
  near(calcBonus('その他', 9), 0);
});

test('resolveEJudgeCount: 新旧フォーマット', () => {
  assert.equal(resolveEJudgeCount(5, 'pre1'), 5);
  assert.equal(resolveEJudgeCount('4', 'final'), 4);
  assert.equal(resolveEJudgeCount({ pre: 4, final: 5 }, 'pre2'), 4);
  assert.equal(resolveEJudgeCount({ pre: 4, final: 5 }, 'final'), 5);
  assert.equal(resolveEJudgeCount({ pre: 4, final: 5 }, '決勝'), 5);
  assert.equal(resolveEJudgeCount({ pre: 4 }, 'final'), null);
  assert.equal(resolveEJudgeCount(0, 'pre1'), null);
  assert.equal(resolveEJudgeCount(undefined, 'pre1'), null);
});

test('getJudgeRoles: E人数・H5/H6・ラウンド別人数', () => {
  const keys = r => r.map(x => x[0]).join(',');
  assert.equal(keys(getJudgeRoles('C', 'individual', {})), 'cjp,e1,e2,e3,e4,d7,d8');
  const rules = { individual: { C: { eJudgeCount: { pre: 4, final: 5 }, hasH5H6: true } } };
  assert.equal(keys(getJudgeRoles('C', 'individual', rules, '予選')), 'cjp,e1,e2,e3,e4,h5,h6,d7,d8');
  assert.equal(keys(getJudgeRoles('C', 'individual', rules, '決勝')), 'cjp,e1,e2,e3,e4,e5,h5,h6,d7,d8');
});

test('審判構成: 同一構成のまとめ・表示順・非表示', () => {
  const cfg = { individual: {
    A: { 男子: { 予選: { cjp: 'x', e1: 'y' } } },
    B: { 男子: { 予選: { cjp: 'x', e1: 'y' } } },
    C: { 男子: { 予選: { cjp: 'z' } } },
  } };
  const groups = buildJudgeRosterGroups([{ name: 'A' }, { name: 'B' }, { name: 'C' }, { name: 'D' }], 'individual', cfg, {});
  assert.equal(groups.length, 2);                                  // A と B は同一構成、D は未設定で除外
  assert.deepEqual(groups[0].leafKeys, ['A::男子::予選', 'B::男子::予選']);
  assert.equal(judgeRosterLeafKey('A', '', ''), 'A');
  const reordered = applyJudgeRosterOrder(groups, ['C::男子::予選']);
  assert.deepEqual(reordered[0].leafKeys, ['C::男子::予選']);
  assert.equal(filterHiddenJudgeRosterGroups(groups, ['A::男子::予選']).length, 2);   // 一部だけ非表示 → 表示する
  assert.equal(filterHiddenJudgeRosterGroups(groups, ['A::男子::予選', 'B::男子::予選']).length, 1);
});

test('buildIntroSteps: 一覧ページはクラス・性別の切れ目に入る', () => {
  const a = [
    { class: 'C', gender: '男子', name1: '1' }, { class: 'C', gender: '男子', name1: '2' },
    { class: 'C', gender: '女子', name1: '3' },
  ];
  assert.equal(buildIntroSteps(a, false).length, 3);
  const steps = buildIntroSteps(a, true);
  assert.deepEqual(steps.map(s => s.type), ['athlete', 'athlete', 'classRoster', 'athlete', 'classRoster']);
  assert.equal(steps[2].className, 'C 男子');
  assert.equal(steps[2].athletes.length, 2);
});

test('isRevisingResult: 「修正」を押したまま確定し直していない（前に確定した合計点が残っている）ものだけ', () => {
  assert.equal(isRevisingResult({ published: false, officialTotal: 59.69 }), true);
  assert.equal(isRevisingResult({ published: false, officialTotal: 0 }), true);       // 0点でも確定したことがある
  assert.equal(isRevisingResult({ published: true, officialTotal: 59.69 }), false);   // 確定済み
  assert.equal(isRevisingResult({ published: false }), false);                        // 採点中（まだ一度も確定していない）
  assert.equal(isRevisingResult({ officialTotal: 50 }), false);                       // published が無い
  assert.equal(isRevisingResult({ published: false, officialTotal: 50, dns: true }), false);   // 棄権
  assert.equal(isRevisingResult(null), false);
});

test('isFinalWithoutOrder: 決勝試技順のない選手の決勝だけ（予選・決勝のみのクラスは含めない）', () => {
  const rules = { individual: { A: { hasFinal: true }, B: { finalOnly: true } }, synchro: { A: { finalOnly: true } } };
  assert.equal(isFinalWithoutOrder({ class: 'A', finalOrder: null }, 'final', rules), true);
  assert.equal(isFinalWithoutOrder({ class: 'A' }, 'final', undefined), true);
  assert.equal(isFinalWithoutOrder({ class: 'A', finalOrder: 3 }, 'final', rules), false);   // 決勝に出る
  assert.equal(isFinalWithoutOrder({ class: 'A', finalOrder: null }, 'pre1', rules), false);   // 予選
  assert.equal(isFinalWithoutOrder({ class: 'B', finalOrder: null }, 'final', rules), false);   // 決勝のみのクラス
  assert.equal(isFinalWithoutOrder({ type: 'synchro', class: 'A' }, 'final', rules), false);
  assert.equal(isFinalWithoutOrder(undefined, 'final', rules), false);
});

test('listRevisingResults: 修正中だけを、クラス・性別・登録順・ラウンド順に並べる（対象の絞り込みもできる）', () => {
  const athletes = [
    { id: 'a', name1: '山田 太郎', class: 'A', gender: '男子', order: 2 },
    { id: 'b', name1: '佐藤 花子', class: 'A', gender: '女子', order: 1 },
    { id: 'c', name1: '鈴木', name2: '田中', type: 'synchro', class: 'A', gender: '男子', order: 1 },
  ];
  const results = [
    { athleteId: 'a', round: 'final', published: false, officialTotal: 30.46 },
    { athleteId: 'a', round: 'pre1', published: false, officialTotal: 59.69 },
    { athleteId: 'a', round: 'pre2', published: true, officialTotal: 59.5 },     // 確定済み → 出さない
    { athleteId: 'b', round: 'pre1', published: false, officialTotal: 38.98 },
    { athleteId: 'c', round: 'pre1', published: false, officialTotal: 40 },
    { athleteId: 'x', round: 'pre1', published: false, officialTotal: 10 },      // 名簿にいない → 出さない
  ];
  const all = listRevisingResults(results, athletes);
  assert.deepEqual(all.map(x => `${x.name}|${x.roundLabel}`), ['鈴木 / 田中|予選1', '山田 太郎|予選1', '山田 太郎|決勝', '佐藤 花子|予選1']);
  assert.equal(all[1].total, 59.69);
  assert.equal(all[1].cls, 'A');
  assert.equal(all[1].gender, '男子');
  const preOnly = listRevisingResults(results, athletes, { rounds: ['pre1', 'pre2'], athleteFilter: a => a.gender === '男子' && a.type !== 'synchro' });
  assert.deepEqual(preOnly.map(x => `${x.athleteId}|${x.round}`), ['a|pre1']);
});

test('judgeNameKey: 空白（全角も）と全角・半角の違いを無視する', () => {
  assert.equal(judgeNameKey('山本 宜史'), judgeNameKey('山本宜史'));
  assert.equal(judgeNameKey('山本　宜史 '), '山本宜史');
  assert.equal(judgeNameKey('ＡＢＣ'), 'ABC');
  assert.equal(judgeNameKey(null), '');
});

test('judgeRoleRank: CJP → E → H → D の順', () => {
  const keys = ['d8', 'e10', 'h5', 'cjp', 'e2', 'd7', 'e1'];
  assert.deepEqual(keys.sort((a, b) => judgeRoleRank(a) - judgeRoleRank(b)), ['cjp', 'e1', 'e2', 'e10', 'h5', 'd7', 'd8']);
});

test('findJudgeConflicts: 同じ枠で2役と、時間が重なる別の台の掛け持ちを見つける', () => {
  const units = [
    { id: 'u1', panel: 'A', start: 0, span: 2, assign: { cjp: '佐藤', e1: '鈴木', e2: '鈴木 ' } },     // 鈴木が2役
    { id: 'u2', panel: 'B', start: 1, span: 1, assign: { cjp: '高橋', e1: '佐藤' } },                  // 時間帯2で u1 と重なる → 佐藤
    { id: 'u3', panel: 'B', start: 2, span: 1, assign: { cjp: '佐藤', e1: '' } },                      // u1 は時間帯1〜2なので重ならない
    { id: 'u4', assign: { cjp: '佐藤' } },                                                              // 進行表に置いていない → 時間は調べない
  ];
  const { issues, cells } = findJudgeConflicts(units);
  assert.deepEqual(issues.map(x => x.kind + ':' + x.name), ['dup:鈴木', 'time:佐藤']);
  assert.deepEqual(issues[0].roles, ['e1', 'e2']);
  assert.deepEqual(issues[1].a, { unitId: 'u1', roles: ['cjp'] });
  assert.deepEqual(issues[1].b, { unitId: 'u2', roles: ['e1'] });
  assert.deepEqual([...cells.get('u1|e2')], ['dup']);
  assert.deepEqual([...cells.get('u2|e1')], ['time']);
  assert.equal(cells.has('u3|cjp'), false);
  assert.equal(cells.has('u4|cjp'), false);
});

test('canPlaceJudgeItem: 同じ台で時間が重なる置き方と、進行表からはみ出す置き方を断る', () => {
  const a = { panel: 'A', start: 0, span: 2 }, b = { panel: 'B', start: 0, span: 1 };
  const items = [a, b];
  assert.equal(canPlaceJudgeItem(items, 'A', 1, 1, 6), false);        // a と重なる
  assert.equal(canPlaceJudgeItem(items, 'A', 2, 1, 6), true);
  assert.equal(canPlaceJudgeItem(items, 'B', 1, 2, 6), true);
  assert.equal(canPlaceJudgeItem(items, 'B', 5, 2, 6), false);        // はみ出す
  assert.equal(canPlaceJudgeItem(items, 'A', 1, 2, 6, a), true);      // a 自身は数えない（a を動かすとき）
});

test('rosterOrderFromSchedule: 時間帯 → 台の順、そのあとに進行表に置いていない枠', () => {
  const k = (t, c, g, r) => judgeBlockKey(t, c, g, r);
  const items = [
    { panel: 'B', start: 0, blocks: [k('individual', 'A', '女子', '予選')] },
    { panel: 'A', start: 1, blocks: [k('individual', 'B', '男子', '予選'), k('synchro', 'A', '男子', '予選')] },
    { panel: 'A', start: 0, blocks: [k('individual', 'A', '男子', '予選')] },
  ];
  const out = rosterOrderFromSchedule(items, [k('individual', 'A', '男子', '決勝'), k('individual', 'A', '男子', '予選')]);
  assert.deepEqual(out.individual, ['A::男子::予選', 'A::女子::予選', 'B::男子::予選', 'A::男子::決勝']);
  assert.deepEqual(out.synchro, ['A::男子::予選']);
});
