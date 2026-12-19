import test from 'node:test';
import assert from 'node:assert/strict';
import { extractFunction } from './helpers.mjs';

// judge_cjp.html: QIRA に送る選手情報 / 結果の照合 / 着地位置の取り出し
const buildQiraMeta = extractFunction('judge_cjp.html', 'buildQiraMeta');
const checkQiraMeta = extractFunction('judge_cjp.html', 'checkQiraMeta');
const qiraMetaLabel = extractFunction('judge_cjp.html', 'qiraMetaLabel');
const landingArrays = extractFunction('judge_cjp.html', 'landingArrays');

const ind = { id: 'ath1', type: 'individual', name1: '山田　太郎', kana1: 'やまだ たろう', club1: 'テストクラブ', class: 'Aクラス', gender: '男子', order: 3, finalOrder: 7 };

test('個人: 姓・名を分け、値はすべて文字列', () => {
  const m = buildQiraMeta(ind, 'pre1', 'EV1');
  assert.deepEqual(m, {
    'Name': '山田　太郎', 'Last Name': '山田', 'First Name': '太郎', 'Kana': 'やまだ たろう', 'Club': 'テストクラブ',
    'Class': 'Aクラス 男子', 'Round': '予選1', 'Start Order': '3', 'Athlete ID': 'ath1', 'Round ID': 'pre1', 'Event ID': 'EV1',
  });
  assert.ok(Object.values(m).every(v => typeof v === 'string'));
});

test('決勝は決勝の試技順、空の項目は送らない', () => {
  const m = buildQiraMeta({ ...ind, kana1: '', club1: undefined }, 'final', 'EV1');
  assert.equal(m['Start Order'], '7');
  assert.equal(m['Round'], '決勝');
  assert.ok(!('Kana' in m) && !('Club' in m));
});

test('名前に空白が無ければ、全部を姓に入れる', () => {
  const m = buildQiraMeta({ ...ind, name1: 'ヤマダタロウ' }, 'pre2', 'EV1');
  assert.equal(m['Last Name'], 'ヤマダタロウ');
  assert.ok(!('First Name' in m));
});

test('シンクロ: 2人分を送る', () => {
  const m = buildQiraMeta({ id: 's1', type: 'synchro', name1: '山田 太郎', name2: '鈴木 次郎', club1: 'A', club2: 'B', class: 'オープン', gender: '男子', order: 1 }, 'pre1', 'EV1');
  assert.equal(m['Name'], '山田 太郎 / 鈴木 次郎');
  assert.equal(m['Last Name 2'], '鈴木');
  assert.equal(m['First Name 2'], '次郎');
  assert.equal(m['Club 2'], 'B');
});

test('照合: 一致 / 別の選手 / 別のラウンド / 選手情報なし', () => {
  const meta = { 'Athlete ID': 'ath1', 'Round ID': 'pre1' };
  assert.equal(checkQiraMeta(meta, 'ath1', 'pre1'), 'ok');
  assert.equal(checkQiraMeta(meta, 'ath2', 'pre1'), 'mismatch');
  assert.equal(checkQiraMeta(meta, 'ath1', 'pre2'), 'mismatch');
  assert.equal(checkQiraMeta({ 'Athlete ID': 'ath1' }, 'ath1', 'pre2'), 'ok', 'Round ID が無ければ選手だけで照合');
  assert.equal(checkQiraMeta(null, 'ath1', 'pre1'), 'none');
  assert.equal(checkQiraMeta({}, 'ath1', 'pre1'), 'none');
  assert.equal(checkQiraMeta({ 'Last Name': 'テスト' }, 'ath1', 'pre1'), 'none', '手で送った情報など、ID が無いもの');
});

test('照合の表示名', () => {
  assert.equal(qiraMetaLabel({ 'Name': '山田 太郎', 'Round': '予選1' }), '山田 太郎（予選1）');
  assert.equal(qiraMetaLabel({ 'Last Name': 'テスト', 'First Name': '太郎' }), 'テスト 太郎');
});

test('着地位置・ゾーンを 10本の配列にする（本物の QIRA の形）', () => {
  const els = [
    { landingPositionInCm: { x: -9, y: -31 }, landingZone: 6 },
    { landingPositionInCm: { x: 44, y: 23 }, landingZone: 7 },
    { timeOfFlightInSeconds: 1.8 },   // 位置が無い技
  ];
  const a = landingArrays(els);
  assert.deepEqual(a.landX.slice(0, 3), [-9, 44, null]);
  assert.deepEqual(a.landY.slice(0, 3), [-31, 23, null]);
  assert.deepEqual(a.landZone.slice(0, 3), [6, 7, null]);
  assert.equal(a.landX.length, 10);
  assert.deepEqual(landingArrays(undefined).landZone, Array(10).fill(null));
});

test('着地位置: シンクロは 2台分を別々の配列にする（Qira の項目名 …Trampoline1 / …Trampoline2）', () => {
  const a = landingArrays([
    { landingPositionInCmTrampoline1: { x: 26, y: 14 }, landingPositionInCmTrampoline2: { x: -23, y: -6 }, landingZoneTrampoline1: 6, landingZoneTrampoline2: 6 },
    { landingPositionInCmTrampoline1: { x: 82, y: 9 } },   // 片方だけ
    null,
  ], true);
  assert.deepEqual([a.landX1.slice(0, 3), a.landY1.slice(0, 3)], [[26, 82, null], [14, 9, null]]);
  assert.deepEqual([a.landX2.slice(0, 3), a.landY2.slice(0, 3)], [[-23, null, null], [-6, null, null]]);
  assert.equal(a.landZone2[0], 6);
  assert.equal(a.landX2.length, 10);
  assert.deepEqual(landingArrays(undefined, true).landX1, Array(10).fill(null));
});
