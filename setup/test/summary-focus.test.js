// ============================================================
//  summary-focus.test.js — "ครั้งหน้าลองปรับ 3 ข้อนี้" ในหน้าผล
// ============================================================
const test   = require('node:test');
const assert = require('node:assert');
const fs     = require('node:fs');
const path   = require('node:path');

const read = f => fs.readFileSync(path.join(__dirname, '..', '..', 'js', f), 'utf8');
const { topFocusItems, _nextFocusBlock } = new Function(
  `${read('utils.js')}; ${read('screens/summary.js')}; return { topFocusItems, _nextFocusBlock };`)();

const LIST = [
  { id: 'h1', label: 'A', weight: 2, done: false },
  { id: 'h7', label: 'B', weight: 6, done: false },
  { id: 'r1', label: 'C', weight: 7, done: false, partial: true },
  { id: 'd1', label: 'D', weight: 5, done: false },
  { id: 'h2', label: 'E', weight: 9, done: true },
];

test('เรียงตามคะแนนที่ยังขาด และไม่เอาข้อที่ทำครบแล้ว', () => {
  assert.deepStrictEqual(topFocusItems(LIST).map(i => i.id), ['h7', 'd1', 'r1']);
});
test('ทำครบทุกข้อ → ชม ไม่ใช่รายการว่าง', () => {
  assert.match(_nextFocusBlock([{ label: 'A', done: true }]), /ทำครบทุกข้อ/);
});
test('ผลเก่าที่ไม่มี checklist → ไม่แสดงการ์ด', () => {
  assert.strictEqual(_nextFocusBlock([]), '');
});
test('escape ข้อความจาก AI', () => {
  assert.ok(!_nextFocusBlock([{ label: 'x', note: '<img src=x>', weight: 1 }]).includes('<img'));
});
