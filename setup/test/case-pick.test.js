// ============================================================
//  case-pick.test.js — สุ่มเคสไม่ซ้ำจนครบ + ข้อเกณฑ์ที่ใช้กับเคสไม่ได้
// ============================================================

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { CASES } = require('../cases-data.js');

const sb = { console, Math, JSON, Map, Set, String, Array, Object, Number, Date };
vm.createContext(sb);
for (const f of ['prompts.js', 'screens/groups.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'js', f), 'utf8'), sb);
}

test('ฝึก 9 ครั้งได้ครบ 9 เคส และ 18 ครั้งได้เคสละ 2', () => {
  for (let round = 0; round < 50; round++) {
    const counts = {};
    for (let i = 1; i <= 18; i++) {
      const c = sb.pickNextCase(CASES, counts);
      const x = counts[c.id] = counts[c.id] || { done: 0, started: 0 };
      x.done++; x.started++;
      if (i === 9) assert.strictEqual(sb.caseProgress(CASES, counts).done, 9);
    }
    assert.ok(CASES.every(c => counts[c.id].done === 2));
  }
});

test('ออกกลางคันแล้วไม่ได้เคสเดิมทันที แต่ยังไม่นับว่าทำแล้ว', () => {
  const counts = { [CASES[0].id]: { done: 0, started: 1 } };
  for (let i = 0; i < 50; i++) assert.notStrictEqual(sb.pickNextCase(CASES, counts).id, CASES[0].id);
  assert.strictEqual(sb.caseProgress(CASES, counts).done, 0);
});

test('Stroke: ไม่จ่ายยาและทำครบทุกข้อ ต้องได้ 100 เต็ม', () => {
  const c = CASES.find(x => x.id === 'case09_stroke');
  const rubric = sb.buildRubricForCase(c);
  assert.ok(!rubric.some(r => ['h8', 'r2'].includes(r.id)));
  assert.strictEqual(sb.scoreRubric(c, rubric.map(r => ({ id: r.id, earned: 1 })), c.gender).overall, 100);
});

test('ผู้ป่วยหญิงที่ใช้ยาเอง ต้องมีคำตอบเรื่องตั้งครรภ์และให้นมบุตร', () => {
  for (const c of CASES.filter(x => x.gender === 'female' && !x.rubricSkip?.includes('h8'))) {
    assert.match(c.secretInfo, /ไม่ได้ตั้งครรภ์ ไม่ได้ให้นมบุตร/, c.id);
  }
});
