import test from 'node:test';
import assert from 'node:assert/strict';
import { loadEsm } from './helpers.mjs';

const { middle2, middle2Group, median1, synchroEDed, round2HalfUp, calcExecution, skillEDeductions, fmtSkillEDed } = await loadEsm('scoring.js');

// ---- お手本: 共通化する前の judge_cjp.html の計算（そのまま写したもの）。新しい calcExecution がこれと一致することを確かめる ----
function refMiddle2(values) {
  const filled = values.map((v, i) => ({ v, i })).filter(x => x.v !== null && x.v !== undefined);
  if (filled.length < 2) return { sum: 0, indices: new Set(), midMin: null, midMax: null };
  const sorted = [...filled].sort((a, b) => a.v - b.v);
  const mid = Math.floor((sorted.length - 2) / 2);
  const v0 = sorted[mid].v, v1 = sorted[mid + 1].v;
  return { sum: v0 + v1, indices: new Set([sorted[mid].i, sorted[mid + 1].i]), midMin: Math.min(v0, v1), midMax: Math.max(v0, v1) };
}
function refMiddle2Synchro(allVals, groupIdxs) {
  const groupVals = groupIdxs.map(gi => allVals[gi]);
  const filled = groupVals.map((v, li) => ({ v, gi: groupIdxs[li] })).filter(x => x.v !== null && x.v !== undefined);
  if (filled.length < 2) return { sum: 0, indices: new Set(), midMin: null, midMax: null };
  const sorted = [...filled].sort((a, b) => a.v - b.v);
  const mid = Math.floor((sorted.length - 2) / 2);
  const v0 = sorted[mid].v, v1 = sorted[mid + 1].v;
  return { sum: v0 + v1, indices: new Set([sorted[mid].gi, sorted[mid + 1].gi]), midMin: Math.min(v0, v1), midMax: Math.max(v0, v1) };
}
function refMedian1(values) {
  const filled = values.filter(v => v !== null && v !== undefined);
  if (filled.length === 0) return null;
  filled.sort((a, b) => a - b);
  if (filled.length === 1) return filled[0];
  if (filled.length === 2) return (filled[0] + filled[1]) / 2;
  return filled[Math.floor(filled.length / 2)];
}
function refSynchroEDed(values, numE) {
  const filled = values.filter(v => v !== null && v !== undefined);
  if (filled.length === 0) return { avg: 0, hasData: false };
  if (numE <= 4) return { avg: filled.reduce((a, b) => a + b, 0) / filled.length, hasData: true };
  const medOdd = refMedian1([values[0], values[2], values[4]]);
  const medEven = refMedian1([values[1], values[3], values[5]]);
  if (medOdd === null && medEven === null) return { avg: 0, hasData: false };
  if (medOdd === null) return { avg: medEven, hasData: true };
  if (medEven === null) return { avg: medOdd, hasData: true };
  return { avg: (medOdd + medEven) / 2, hasData: true };
}
function refCalcExecution(judges, numE, vLimit, isSynchro) {
  const jKeys = Array.from({ length: numE }, (_, i) => `E${i + 1}`);
  if (!isSynchro) {
    const skillResults = Array.from({ length: 10 }, (_, si) => refMiddle2(jKeys.map(k => (judges[k]?.deductions || [])[si] ?? null)));
    const landingResult = vLimit === 10 ? refMiddle2(jKeys.map(k => judges[k]?.landing ?? null)) : { sum: 0, indices: new Set() };
    const totalDed = skillResults.slice(0, vLimit).reduce((a, r) => a + r.sum, 0) + landingResult.sum;
    return { skillResults, landingResult, totalDed, execution: (vLimit * 2.0) - totalDed };
  }
  const group = numE >= 6
    ? (vals) => { const odd = refMiddle2Synchro(vals, [0, 2, 4]); const even = refMiddle2Synchro(vals, [1, 3, 5]); return { groupData: { oddResult: odd, evenResult: even }, indices: new Set([...odd.indices, ...even.indices]) }; }
    : () => ({ groupData: null, indices: new Set() });
  const one = (vals) => { const r = refSynchroEDed(vals, numE); const g = group(vals); return { sum: r.avg, indices: g.indices, midMin: null, midMax: null, hasData: r.hasData, groupData: g.groupData }; };
  const skillResults = Array.from({ length: 10 }, (_, si) => one(jKeys.map(k => (judges[k]?.deductions || [])[si] ?? null)));
  const landingResult = vLimit === 10 ? one(jKeys.map(k => judges[k]?.landing ?? null)) : { sum: 0, indices: new Set(), hasData: false, groupData: null };
  const totalDed = skillResults.slice(0, vLimit).reduce((a, r) => a + r.sum, 0) + landingResult.sum;
  return { skillResults, landingResult, totalDed, execution: Math.round(((vLimit * 1.0) - totalDed) * 100 + 1e-6) / 100 };
}

// 乱数（毎回同じ並び）
function rng(seed) { let s = seed >>> 0; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32; }
const sets = r => ({ sum: r.sum, idx: [...r.indices].sort(), midMin: r.midMin ?? null, midMax: r.midMax ?? null, hasData: r.hasData, groupData: r.groupData && { o: [...r.groupData.oddResult.indices].sort(), e: [...r.groupData.evenResult.indices].sort(), os: r.groupData.oddResult.sum, es: r.groupData.evenResult.sum } });

test('calcExecution: 共通化する前の CJP 画面の計算と、ランダムな入力 3000 通りで完全に一致する', () => {
  const rand = rng(20261211);
  for (let n = 0; n < 3000; n++) {
    const synchro = rand() < 0.5;
    const numE = synchro ? [2, 4, 6][Math.floor(rand() * 3)] : [2, 3, 4, 5, 6][Math.floor(rand() * 5)];
    const vLimit = rand() < 0.6 ? 10 : Math.floor(rand() * 11);
    const judges = {};
    for (let j = 1; j <= numE; j++) {
      if (rand() < 0.1) continue;   // 審判がまるごと未入力
      const v = () => (rand() < 0.15 ? null : Math.round(rand() * 5) / 10);   // 0.0〜0.5、ときどき未入力
      judges[`E${j}`] = { deductions: Array.from({ length: 10 }, v), landing: v() };
    }
    const jKeys = Array.from({ length: numE }, (_, i) => `E${i + 1}`);
    const got = calcExecution({ judges, jKeys, vLimit, synchro, numE });
    const ref = refCalcExecution(judges, numE, vLimit, synchro);
    const ctx = JSON.stringify({ synchro, numE, vLimit, judges });
    assert.equal(got.execution, ref.execution, ctx);
    assert.equal(got.totalDed, ref.totalDed, ctx);
    for (let i = 0; i < 10; i++) {
      const g = sets(got.skillResults[i]), r = sets(ref.skillResults[i]);
      if (!synchro) { delete g.hasData; delete g.groupData; delete r.hasData; delete r.groupData; }
      assert.deepEqual(g, r, ctx + ' skill ' + i);
    }
    if (vLimit === 10) assert.deepEqual(sets(got.landingResult), sets(ref.landingResult), ctx + ' landing');
    else assert.equal(got.landingResult.sum, 0);
  }
});

test('middle2: 4人なら、並べて真ん中の2人の合計（いちばん高い・低いを除く）', () => {
  const r = middle2([0.1, 0.4, 0.2, 0.3]);
  assert.equal(Math.round(r.sum * 10), 5);   // 0.2 + 0.3
  assert.deepEqual([...r.indices].sort(), [2, 3]);
  assert.equal(r.midMin, 0.2); assert.equal(r.midMax, 0.3);
});

test('middle2: 入力が2人未満なら合計0', () => {
  assert.equal(middle2([0.3, null, null]).sum, 0);
  assert.equal(middle2([]).sum, 0);
});

test('middle2Group: E1・E3・E5 の中だけで中間2名を選び、位置は全体の番号で返す', () => {
  const r = middle2Group([0.1, 0.9, 0.3, 0.9, 0.2, 0.9], [0, 2, 4]);
  assert.deepEqual([...r.indices].sort(), [0, 4]);   // 0.1 と 0.2（E1・E5）
});

test('median1: 1人はその値、2人は平均、3人は真ん中、0人は null', () => {
  assert.equal(median1([null, 0.3, null]), 0.3);
  assert.equal(median1([0.2, 0.4]), (0.2 + 0.4) / 2);
  assert.equal(median1([0.5, 0.1, 0.3]), 0.3);
  assert.equal(median1([null, undefined]), null);
});

test('synchroEDed: 4人は全員の平均、6人は奇数番と偶数番それぞれの中央値の平均', () => {
  assert.equal(synchroEDed([0.1, 0.2, 0.3, 0.4], 4).avg, (0.1 + 0.2 + 0.3 + 0.4) / 4);
  // E1,E3,E5 = 0.1,0.3,0.5 → 0.3 / E2,E4,E6 = 0.2,0.2,0.4 → 0.2 → 平均 0.25
  assert.equal(synchroEDed([0.1, 0.2, 0.3, 0.2, 0.5, 0.4], 6).avg, (0.3 + 0.2) / 2);
  assert.deepEqual(synchroEDed([null, null, null, null], 4), { avg: 0, hasData: false });
});

test('round2HalfUp: 0.025 刻みの値を、浮動小数の誤差で切り下げずに五入する', () => {
  assert.equal(Math.round(8.075 * 100) / 100, 8.07);   // 素の計算だと 807.4999… になって切り下がる
  assert.equal(round2HalfUp(8.075), 8.08);
  assert.equal(round2HalfUp(7.525), 7.53);
});

test('calcExecution: 個人・E4人・10本と着地。中間2名の合計を 20.0 から引く', () => {
  const judges = {};
  for (let j = 1; j <= 4; j++) judges[`E${j}`] = { deductions: Array(10).fill(0.2), landing: 0.1 };
  const r = calcExecution({ judges, jKeys: ['E1', 'E2', 'E3', 'E4'], vLimit: 10 });
  assert.equal(Math.round(r.execution * 10) / 10, 20 - (0.4 * 10 + 0.2));   // 15.8
});

test('calcExecution: 有効技数が10未満なら、着地は数えない', () => {
  const judges = { E1: { deductions: Array(10).fill(0.1), landing: 0.5 }, E2: { deductions: Array(10).fill(0.1), landing: 0.5 } };
  const r = calcExecution({ judges, jKeys: ['E1', 'E2'], vLimit: 6 });
  assert.equal(Math.round(r.execution * 10) / 10, 12 - 0.2 * 6);   // 10.8
  assert.equal(r.landingResult.sum, 0);
});

test('calcExecution: シンクロは 有効技数 × 1.0 から引いて、小数第2位に四捨五入する', () => {
  // E4人で、技ごとの平均が 0.025 刻みになる例（0.2,0.2,0.3,0.3 → 0.25 は割り切れるので 0.1,0.2,0.2,0.2 → 0.175）
  const judges = {};
  for (let j = 1; j <= 4; j++) judges[`E${j}`] = { deductions: Array(10).fill(j === 1 ? 0.1 : 0.2), landing: j === 1 ? 0.1 : 0.2 };
  const r = calcExecution({ judges, jKeys: ['E1', 'E2', 'E3', 'E4'], vLimit: 10, synchro: true, numE: 4 });
  assert.equal(r.execution, round2HalfUp(10 - 0.175 * 11));   // 10 − 1.925 = 8.075 → 8.08
  assert.equal(r.execution, 8.08);
});

// ---- 順位表に出す技ごとのE減点 ----
test('skillEDeductions: CJP が保存した値（officialEPerSkill / officialELanding）を使う。審判の入力からは計算し直さない', () => {
  const res = {
    officialEPerSkill: [0.3, 0.25, 0.4], officialELanding: 0.1,
    // 6人分の入力があっても（CJP が4人だけ数えた・A/B パネルが混ざっている など）、保存値のほうを使う
    execution: { judges: { A_E1: { deductions: [0.5, 0.5, 0.5], landing: 0.5 }, B_E1: { deductions: [0.5, 0.5, 0.5], landing: 0.5 } } },
  };
  const r = skillEDeductions(res);
  assert.deepEqual(r.skills, [0.3, 0.25, 0.4, null, null, null, null, null, null, null]);
  assert.equal(r.land, 0.1);
});

test('skillEDeductions: 保存値の無い古いデータは、審判の入力の中間2名の合計（1人ならその値）', () => {
  const res = { execution: { judges: { E1: { deductions: [0.1, 0.2], landing: 0.1 }, E2: { deductions: [0.2, null], landing: 0.3 }, E3: { deductions: [0.3, null], landing: 0.2 } } } };
  const r = skillEDeductions(res);
  assert.ok(Math.abs(r.skills[0] - 0.3) < 1e-9);   // 3人なら小さい方から2つ（0.1 + 0.2。CJP の middle2 と同じ）
  assert.equal(r.skills[1], 0.2);                  // 1人だけ
  assert.equal(r.skills[2], null);
  assert.ok(Math.abs(r.land - 0.3) < 1e-9);        // 0.1 + 0.2
  assert.deepEqual(skillEDeductions({}), { skills: Array(10).fill(null), land: null });
});

test('fmtSkillEDed: 個人は10倍の整数、シンクロは10倍の小数第2位（CJP画面の「Med」行と同じ）', () => {
  assert.equal(fmtSkillEDed(0.30000000000000004, false), '3');
  assert.equal(fmtSkillEDed(0.25, true), '2.50');
  assert.equal(fmtSkillEDed(null, false), '−');
  assert.equal(fmtSkillEDed(undefined, true, '–'), '–');
});
