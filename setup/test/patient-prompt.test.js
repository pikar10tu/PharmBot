// ============================================================
//  patient-prompt.test.js — กันปัญหาความเป็นธรรมชาติที่เจอใน log จริงไม่ให้กลับมา
// ============================================================

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { CASES } = require('../cases-data.js');
const { lintPatient } = require('../lib/patient-lint.js');

const sandbox = { console, Math, JSON, Map, Set, String, Array, Object, Number, Date };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'prompts.js'), 'utf8'), sandbox);
const { buildSystemPrompt, buildCounselingPrompt, buildEvalPrompt } = sandbox;

const DRUG = [{ name: 'ยาทดสอบ', strength: '1mg', form: 'เม็ด' }];
const byId = (k) => ({ ...CASES.find(c => c.id.includes(k)), name: 'ทดสอบ' });

test('prompt ไม่มีคำถามที่ลงท้ายด้วย "ค่ะ" และไม่มี undefined', () => {
  for (const c of CASES) for (const v of [true, false]) {
    for (const p of [buildSystemPrompt({ ...c, name: 'ท' }, v), buildCounselingPrompt({ ...c, name: 'ท' }, DRUG, v), buildCounselingPrompt({ ...c, name: 'ท' }, [], v)]) {
      assert.doesNotMatch(p, /(หรอ|ไหม|อะไร|ยังไง)ค่ะ/, c.id);
      assert.doesNotMatch(p, /undefined|\[object/, c.id);
    }
  }
});

test('ผู้หญิงมีกฎ คะ/ค่ะ · ผู้ชายไม่ต้องมี', () => {
  assert.match(buildSystemPrompt(byId('case01'), true), /ลงท้ายด้วย "คะ"/);
  assert.doesNotMatch(buildSystemPrompt(byId('case05'), true), /"คะ"/);
});

test('ประโยคสำเร็จรูปที่ผู้ป่วยเคยลอกไปพูด ต้องไม่อยู่ใน prompt', () => {
  const p = buildSystemPrompt(byId('case02'), true);
  assert.doesNotMatch(p, /เลยมาถามเภสัชนี่แหละ|ถามมาได้เลย|นึกไม่ออกแล้ว/);
});

test('ยากินครั้งเดียวจบ ไม่ชวนให้ถามเรื่องลืมกินยา', () => {
  assert.doesNotMatch(buildCounselingPrompt(byId('case05'), DRUG, true), /ลืมกินยา/);
  assert.match(buildCounselingPrompt(byId('case01'), DRUG, true), /ลืมกินยา/);
});

test('กฎกันเผยข้อมูลยังอยู่ครบ', () => {
  for (const c of CASES) {
    const p = buildSystemPrompt({ ...c, name: 'ท' }, true);
    assert.match(p, /หมวด 2-6 ต้องรอให้ถามเจาะจง/);
    assert.match(p, /ห้ามแต่งอาการ/);
    assert.match(p, /ห้ามถามเรื่องยา/);
  }
});

test('eval: ให้เขียนหลักฐานก่อนคะแนน และไม่ขอช่องที่ซ้ำ', () => {
  const p = buildEvalPrompt(byId('case01'), [], [], []);
  assert.ok(p.indexOf('"note"') < p.indexOf('"earned": 1'));
  assert.doesNotMatch(p, /"reasoning"|_missed"/);
});

test('ตัวตรวจ log จับอาการที่เจอจริงได้', () => {
  const out = lintPatient({
    history: [{ role: 'user', text: 'อาการเป็นยังไงคะ' }, { role: 'model', text: 'ปวดหน่วงท้องน้อยเล็กน้อยด้วยครับ' },
              { role: 'model', text: 'อืม สามวันแล้ว' }],
    counseling: [{ role: 'model', text: 'ถ้าลืมกินยาต้องทำยังไงค่ะ' }],
    secretInfo: 'อาการร่วม: ปวดหน่วงท้องน้อยเล็กน้อย',
  });
  assert.deepStrictEqual(out.issues.map(i => i.type), ['อ่านใบประวัติ', 'ค่ะในคำถาม']);
  assert.strictEqual(out.turns, 3);
});

test('ผู้ป่วยไม่เห็นเฉลยคำแนะนำของเคส', () => {
  for (const c of CASES) {
    const p = buildCounselingPrompt({ ...c, name: 'ท' }, DRUG, true);
    for (const x of c.drugAnswer.counseling) assert.ok(!p.includes(x), `${c.id}: ${x}`);
  }
});

test('eval: เคสส่งต่อมีกฎข้อเลือกยาชุดเดียว ไม่ขัดกับกฎทั่วไป', () => {
  const g = buildEvalPrompt(byId('case05'), [], [], []);
  assert.match(g, /ขั้นที่ 1: ก่อนตกลงจ่ายยา/);
  const st = buildEvalPrompt(byId('case09'), [], [], []);
  assert.match(st, /จ่ายยาใดๆ = 0/);
  assert.doesNotMatch(st, /หรือไม่จ่าย = 0/);
});

test('คำถามกว้างๆ: prompt ระบุชัดว่าพูดได้แค่อาการหลักของเคสนั้น', () => {
  for (const c of CASES) {
    assert.ok(buildSystemPrompt({ ...c, name: 'ท' }, true).includes(`พูดได้แค่เรื่องนี้: "${c.secretInfoFields.mainSymptoms}"`), c.id);
  }
});

test('หมวด 2-6 ถูกกำกับว่าล็อก หมวด 1 ไม่ถูกล็อก', () => {
  for (const c of CASES) {
    const p = buildSystemPrompt({ ...c, name: 'ท' }, true);
    assert.strictEqual((p.match(/🔒 ล็อก/g) || []).length, (c.secretInfo.match(/^\[หมวด [2-6]/gm) || []).length, c.id);
    assert.match(p, /\[หมวด 1: อาการหลัก — ตอบได้ทันทีถ้าถาม\]/);
  }
});
