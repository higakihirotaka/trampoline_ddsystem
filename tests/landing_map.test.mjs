import test from 'node:test';
import assert from 'node:assert/strict';
import { loadEsm } from './helpers.mjs';

const { landingPoints, landingBeds, stepOf, landingPublicHtml, HD_RULES, hdRuleFromSettings, hdRuleFromValues, hdRuleOf, hdInvalidValues,
  isNewHdRuleDate, hdRuleCheck } = await loadEsm('landing_map.js');
const pad = a => [...a, ...Array(10 - a.length).fill(null)];
// 本物の Qira のデータ（10本、HD 9.6）
const real = { landX: [-9, 44, -2, 56, 23, 97, -40, 25, 76, 82], landY: [-31, 23, -13, 2, -27, -12, -2, 28, 10, 14],
  landZone: [6, 6, 6, 7, 6, 7, 6, 6, 7, 7], hd: [0, 0, 0, 1, 0, 1, 0, 0, 1, 1], tof: Array(10).fill(1.8) };

test('着地位置: 10本の位置・中央からの距離・減点・ゾーンを出す', () => {
  const p = landingPoints(real);
  assert.equal(p.length, 10);
  assert.deepEqual([p[5].n, p[5].x, p[5].y, p[5].ded, p[5].zone], [6, 97, -12, 1, 7]);
  assert.equal(Math.round(p[5].dist), 98);
});

test('着地位置: 位置が無い技・片方だけの技は出さない。0 は位置として扱う', () => {
  const p = landingPoints({ landX: pad([0, null, 5, '']), landY: pad([0, 10, null, 3]), hd: pad([0]) });
  assert.deepEqual(p.map(q => q.n), [1]);
  assert.equal(p[0].dist, 0);
});

test('着地位置: 有効本数を超えた技は出さない', () => {
  assert.equal(landingPoints(real, 4).length, 4);
  assert.equal(landingPoints(real, '3').length, 3);
  assert.equal(landingPoints(real, 0).length, 0);
});

test('着地位置: データが無い（前の大会・シンクロで位置なし）ときは空', () => {
  assert.deepEqual(landingPoints(undefined), []);
  assert.deepEqual(landingPoints({ hd: [0, 1], tof: [1, 1] }), []);
});

test('着地位置: シンクロは 2枚の図に分け、それぞれの減点を使う。位置が無い台は出さない', () => {
  const ps = { landX1: pad([26, 82]), landY1: pad([14, 9]), hd1: pad([0, 1]), landX2: pad([-23, -136]), landY2: pad([-6, -15]), hd2: pad([0, 2]) };
  const b = landingBeds(ps);
  assert.deepEqual(b.map(x => x.title), ['トランポリン1', 'トランポリン2']);
  assert.deepEqual(b.map(x => x.points[1].ded), [1, 2]);
  assert.deepEqual(landingBeds({ ...ps, landX2: pad([]) }).map(x => x.title), ['トランポリン1']);
  assert.deepEqual(landingBeds(real).map(x => x.title), ['']);
  assert.deepEqual(landingBeds(undefined), []);
});

test('着地位置の色: 場所ごとに 4色。旧ルール 0・1・2・3 と新ルール 0・1・3・5 で、同じ場所は同じ色', () => {
  const o = HD_RULES.old.values.map(d => stepOf(d, 'old').fill), n = HD_RULES.new.values.map(d => stepOf(d, 'new').fill);
  assert.equal(new Set(o).size, 4);
  assert.deepEqual(o, n);
  assert.equal(stepOf(3, 'old').fill, stepOf(5, 'new').fill, '四すみ: 旧 0.3 と新 0.5 は同じ色');
  assert.equal(stepOf(2, 'old').fill, stepOf(3, 'new').fill, '両端と上下の辺: 旧 0.2 と新 0.3 は同じ色');
  assert.equal(stepOf(3).fill, stepOf(3, 'new').fill, 'ルールを渡さなければ新ルール');
});

test('着地位置の色: 値が無い点・ルールに無い値の点は、4色とは別の色', () => {
  const four = new Set(HD_RULES.new.values.map(d => stepOf(d, 'new').fill));
  assert.ok(!four.has(stepOf(null, 'new').fill));
  assert.ok(!four.has(stepOf(2, 'new').fill), '新ルールに 0.2 は無い');
  assert.ok(!four.has(stepOf(5, 'old').fill), '旧ルールに 0.5 は無い');
  assert.notEqual(stepOf(null).fill, stepOf(2, 'new').fill);
});

test('移動減点のルール: Qira の rulesSettings（max5 は新ルール、ほかの名前は旧ルール、名前が無ければ決めない）', () => {
  assert.equal(hdRuleFromSettings({ hdDeductions: 'max5' }), 'new');
  assert.equal(hdRuleFromSettings({ hdDeductions: 'max3' }), 'old');
  assert.equal(hdRuleFromSettings({}), null);
  assert.equal(hdRuleFromSettings(undefined), null);
});

test('移動減点のルール: 減点の値から（0.2 があれば旧、0.5 があれば新。両方ある・どちらも無いときは決めない）', () => {
  assert.equal(hdRuleFromValues([0, 1, 2, null]), 'old');
  assert.equal(hdRuleFromValues([0, 5, 3]), 'new');
  assert.equal(hdRuleFromValues([0, 1, 3]), null, '0.3 は両方のルールにあるので決まらない');
  assert.equal(hdRuleFromValues([2, 5]), null);
  assert.equal(hdRuleFromValues([]), null);
});

test('移動減点のルール: 保存したルール → rulesSettings → 値 の順。シンクロは 2台分の値を見る', () => {
  assert.equal(hdRuleOf({ hd: [2], hdRule: 'new' }), 'new', '保存したルールが先');
  assert.equal(hdRuleOf({ hd: [2], rule: 'new' }), 'new', '公開データ（lp）は rule');
  assert.equal(hdRuleOf({ hd: [2] }, { hdDeductions: 'max5' }), 'new', 'rulesSettings が値より先');
  assert.equal(hdRuleOf({ hd1: [0, 1], hd2: [0, 5] }), 'new');
  assert.equal(hdRuleOf({ hd: [0, 1] }), null);
  assert.equal(hdRuleOf(undefined), null);
});

test('移動減点のルール: ルールに無い値を拾う', () => {
  assert.deepEqual(hdInvalidValues({ hd: [0, 2, 1, 2, 4] }, 'new'), [2, 4]);
  assert.deepEqual(hdInvalidValues({ hd1: [5], hd2: [3] }, 'old'), [5]);
  assert.deepEqual(hdInvalidValues({ hd: [0, 1, 3, 5] }, 'new'), []);
});

test('移動減点のルール: 大会の日付が 2026年11月1日以降か', () => {
  assert.equal(isNewHdRuleDate('2026-11-01'), true);
  assert.equal(isNewHdRuleDate('2026/12/5'), true);
  assert.equal(isNewHdRuleDate('2026-10-31'), false);
  assert.equal(isNewHdRuleDate(''), false);
  assert.equal(isNewHdRuleDate(undefined), false);
});

test('CJP の警告: 大会の中で旧ルールと新ルールが混ざっていたら、件数を出す', () => {
  const res = rule => ({ hdtsPerSkillByPanel: { A: { hd: [0], hdRule: rule } } });
  const results = { a: res('new'), b: res('new'), c: res('old'), cur: res('old') };
  const c = hdRuleCheck({ results, curId: 'cur', ps: { hd: [0, 5] }, date: '2026-12-01' });
  assert.equal(c.rule, 'new');
  assert.deepEqual(c.counts, { old: 1, new: 3 }, '今の演技は results の古い中身ではなく ps で数える');
  assert.equal(c.warnings.length, 1);
  assert.match(c.warnings[0], /旧ルール 1演技／新ルール 3演技。この演技は新ルール/);
  const ok = hdRuleCheck({ results: { a: res('new') }, curId: 'cur', ps: { hd: [0, 5] }, date: '2026-12-01' });
  assert.deepEqual(ok.warnings, [], '新ルールだけなら警告なし');
});

test('CJP の警告: 古いデータは Qira の元データ（rulesSettings）でルールを決めて数える。台ごとに見る', () => {
  const results = {
    a: { hdtsPerSkillByPanel: { A: { hd: [0] } }, hdtsRawByPanel: { A: { data: { rulesSettings: { hdDeductions: 'max5' } } } } },
    b: { hdtsPerSkillByPanel: { B: { hd: [2] } } },
    c: { hdtsPerSkillByPanel: { A: { hd: [0, 1] } } },   // 決まらない演技は数えない
  };
  assert.deepEqual(hdRuleCheck({ results, curId: 'x' }).counts, { old: 1, new: 1 });
});

test('CJP の警告: 11月1日以降の大会で旧ルールが来たら、混ざっていなくても警告する', () => {
  const ps = { hd: [0, 2] };
  assert.equal(hdRuleCheck({ ps, date: '2026-11-03' }).warnings.length, 1);
  assert.match(hdRuleCheck({ ps, date: '2026-11-03' }).warnings[0], /新ルール（2026年11月1日から）のはず/);
  assert.deepEqual(hdRuleCheck({ ps, date: '2026-10-25' }).warnings, [], '10月31日までの大会は旧ルールでよい');
  assert.deepEqual(hdRuleCheck({ ps: { hd: [0, 5] }, date: '2026-11-03' }).warnings, []);
});

test('CJP の警告: ルールに無い減点（新ルールなのに 0.2 など）', () => {
  const c = hdRuleCheck({ ps: { hd: [0, 2, 5] }, rulesSettings: { hdDeductions: 'max5' }, date: '2026-12-01' });
  assert.equal(c.rule, 'new');
  assert.equal(c.warnings.length, 1);
  assert.match(c.warnings[0], /新ルールに無い移動減点（0\.2）/);
});

test('CJP: ルールが決まらない演技（0 と 0.1 だけ）の図は、大会の他の演技のルール → 大会の日付 で決める', () => {
  const res = rule => ({ hdtsPerSkillByPanel: { A: { hd: [0], hdRule: rule } } });
  assert.equal(hdRuleCheck({ results: { a: res('old'), b: res('old'), c: res('new') }, ps: { hd: [1] } }).fallbackRule, 'old');
  assert.equal(hdRuleCheck({ results: { a: res('old'), c: res('new') }, ps: { hd: [1] } }).fallbackRule, 'new', '同数なら新ルール');
  assert.equal(hdRuleCheck({ ps: { hd: [1] }, date: '2026-10-01' }).fallbackRule, 'old');
  assert.equal(hdRuleCheck({ ps: { hd: [1] }, date: '2026-11-01' }).fallbackRule, 'new');
  assert.equal(hdRuleCheck({ ps: { hd: [1] } }).fallbackRule, 'new', '日付が無ければ新ルール');
  assert.equal(hdRuleCheck({ ps: { hd: [1] } }).rule, null);
});

test('リアルタイムスコアの図: 色の説明はその演技のルールの値（無ければ値から決め、決まらなければ新ルール）', () => {
  const leg = h => [...h.matchAll(/<span><i style="background:[^"]+"><\/i>([^<]+)<\/span>/g)].map(m => m[1]);
  const one = (hd, rule) => ({ landX: pad([0, 60]), landY: pad([0, 0]), hd: pad(hd), ...(rule ? { rule } : {}) });
  assert.deepEqual(leg(landingPublicHtml(one([0, 1], 'old'))), ['0', '1', '2', '3']);
  assert.deepEqual(leg(landingPublicHtml(one([0, 2]))), ['0', '1', '2', '3']);
  assert.deepEqual(leg(landingPublicHtml(one([0, 1]))), ['0', '1', '3', '5']);
  assert.deepEqual(leg(landingPublicHtml(one([0, 2], 'new'))), ['0', '1', '3', '5', '?'], 'ルールに無い値があれば「?」も');
});

test('リアルタイムスコアの図: 位置があるときだけ出す。シンクロは台ごとに出す', () => {
  assert.equal(landingPublicHtml(undefined), '');
  assert.equal(landingPublicHtml({ hd: [0, 1] }), '');
  const h = landingPublicHtml(real, 10);
  assert.equal(h.match(/class="lm-pt"/g).length, 10);
  assert.ok(!/[ぁ-んァ-ヶ一-龠]/.test(h), 'detail は英語なので、日本語を含まない');
  const syn = landingPublicHtml({ landX1: pad([26]), landY1: pad([14]), hd1: pad([0]), landX2: pad([-23]), landY2: pad([-6]), hd2: pad([0]) });
  assert.ok(syn.includes('Trampoline 1') && syn.includes('Trampoline 2') && !/[ぁ-んァ-ヶ一-龠]/.test(syn));
});
