// ============================================================
//  db-duration.test.js — durationSec ใน /sessions ต้องเป็นเวลาจริง ไม่ใช่ 0
//  (เดิม startedAt ฝั่งเบราว์เซอร์เป็น serverTimestamp sentinel ไม่มี toDate → ได้ 0 ทุกเซสชัน)
// ============================================================
const test   = require('node:test');
const assert = require('node:assert');
const fs     = require('node:fs');
const path   = require('node:path');

const SRC = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'db.js'), 'utf8');

function load() {
  const captured = {};
  const clock = { now: 1_000_000 };
  const firebase = { firestore: { FieldValue: { serverTimestamp: () => ({ sentinel: true }) } } };
  const db = { collection: () => ({
    add: async (payload) => { captured.added = payload; return { id: 's1' }; },
    doc: () => ({ update: async (payload) => { captured.updated = payload; } }),
  }) };
  const fn = new Function('db', 'firebase', 'Date', `${SRC}; return { createSession, completeSession };`);
  return { ...fn(db, firebase, { now: () => clock.now }), captured, clock };
}

test('สร้างแล้วจบ session ได้ durationSec ตามเวลาที่ผ่านไปจริง', async () => {
  const { createSession, completeSession, captured, clock } = load();
  const s = await createSession('u1', { id: 'c1', gender: 'female', age: 30 });
  clock.now += 289_400;
  assert.strictEqual(await completeSession(s.id, s.startedAtMs), 289);
  assert.strictEqual(captured.updated.durationSec, 289);
});

test('startedAtMs อยู่แค่ในเบราว์เซอร์ ไม่ถูกเขียนลง Firestore', async () => {
  const { createSession, captured } = load();
  await createSession('u1', { id: 'c1', gender: 'female', age: 30 });
  assert.ok(!('startedAtMs' in captured.added));
});

test('ไม่รู้เวลาเริ่ม → บันทึก null ไม่ใช่ 0', async () => {
  const { completeSession, captured } = load();
  await completeSession('s1', undefined);
  assert.strictEqual(captured.updated.durationSec, null);
});
