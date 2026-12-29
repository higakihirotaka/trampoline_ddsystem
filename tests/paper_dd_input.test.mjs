import test from 'node:test';
import assert from 'node:assert/strict';
import { extractFunction } from './helpers.mjs';

// judge_panel.html 紙運用クラスの合計DD入力: 10倍の整数で打つ（Hの画面と同じ形）
const paperDigits = extractFunction('judge_panel.html', 'paperDigits');
const paperValueOf = extractFunction('judge_panel.html', 'paperValueOf');

test('小数点は消して数字だけ残す（6.5 と打っても 65 になる）', () => {
  assert.equal(paperDigits('6.5'), '65');
  assert.equal(paperDigits('12.3'), '123');
  assert.equal(paperDigits('7.0'), '70');
  assert.equal(paperDigits('6.'), '6');
  assert.equal(paperDigits('6。5'), '65');
  assert.equal(paperDigits('6．5'), '65');
});

test('全角数字は半角に、数字以外は入らない、3けたまで', () => {
  assert.equal(paperDigits('１２３'), '123');
  assert.equal(paperDigits('6a5'), '65');
  assert.equal(paperDigits('1234'), '123');
  assert.equal(paperDigits('6.50'), '650', '小数点の後ろ2けたは気にしない仕様');
  assert.equal(paperDigits(''), '');
  assert.equal(paperDigits(null), '');
});

test('入力（10倍の整数）→ 実際の合計DD', () => {
  assert.equal(paperValueOf('65'), 6.5);
  assert.equal(paperValueOf('123'), 12.3);
  assert.equal(paperValueOf('7'), 0.7);
  assert.equal(paperValueOf('0'), 0);
  assert.equal(paperValueOf('065'), 6.5);
  assert.ok(Number.isNaN(paperValueOf('')));
  assert.ok(Number.isNaN(paperValueOf(undefined)));
});
