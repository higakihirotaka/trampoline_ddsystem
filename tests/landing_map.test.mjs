import test from 'node:test';
import assert from 'node:assert/strict';
import { loadEsm } from './helpers.mjs';

const { landingPoints, landingBeds, landingSummary, stepOf } = await loadEsm('landing_map.js');
const pad = a => [...a, ...Array(10 - a.length).fill(null)];
// 本物の Qira のデータ（10本、HD 9.6）
const real = { landX: [-9, 44, -2, 56, 23, 97, -40, 25, 76, 82], landY: [-31, 23, -13, 2, -27, -12, -2, 28, 10, 14],
  landZone: [6, 6, 6, 7, 6, 7, 6, 6, 7, 7], hd: [0, 0, 0, 1, 0, 1, 0, 0, 1, 1], tof: Array(10).fill(1.8) };

test('着地位置: 10本を出し、平均・一番遠い着地・減点の本数をまとめる', () => {
  const p = landingPoints(real);
  assert.equal(p.length, 10);
  assert.deepEqual([p[5].n, p[5].x, p[5].y, p[5].ded, p[5].zone], [6, 97, -12, 1, 7]);
  const s = landingSummary(p);
  assert.equal(s.far.n, 6);
  assert.equal(Math.round(s.far.dist), 98);
  assert.equal(s.deducted, 4);
  assert.ok(s.avg > 45 && s.avg < 55);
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
  assert.equal(landingSummary([]), null);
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

test('着地位置: 減点 0〜3 で色が変わる。値が無いときは、0 とは別の色にする', () => {
  const c = [0, 1, 2, 3, null].map(d => stepOf(d).fill);
  assert.equal(new Set(c).size, 5);
  assert.equal(stepOf(5).fill, stepOf(3).fill);
});
