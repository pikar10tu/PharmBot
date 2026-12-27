// ============================================================
//  patient-lint.js — ตรวจคำพูดของผู้ป่วยจำลองจาก log แบบไม่เรียก AI (ฟรี)
//  จับเฉพาะอาการที่วัดได้ชัด — "ฟังดูเป็นธรรมชาติไหม" ยังต้องให้คนฟัง
//  ใช้ผ่าน: node check-patient.js
// ============================================================

const END = /(ครับ|ค่ะ|คะ)(ผม)?[\s.…]*$/;
const ASK = /(ไหม|มั้ย|หรอ|เหรอ|อะไร|ยังไง|อย่างไร|อย่างไรบ้าง|เท่าไร|เท่าไหร่|เมื่อไร|เมื่อไหร่|ที่ไหน|บ้าง)\s*(นะ)?ค่ะ/;
const squash = (t) => String(t || '').replace(/[\s.…,]/g, '');

// ข้อความยาวสุดที่ผู้ป่วยพูดตรงกับใบประวัติทุกตัวอักษร
function longestCopied(text, sheet) {
  const a = squash(text), b = squash(sheet);
  let best = '';
  for (let i = 0; i < a.length; i++) {
    let n = best.length + 1;
    while (i + n <= a.length && b.includes(a.slice(i, i + n))) { best = a.slice(i, i + n); n++; }
  }
  return best;
}

const COPY_MIN = 20;   // สั้นกว่านี้มักเป็นวลีทั่วไป เช่น "เป็นมาสามวันแล้ว"

// history/counseling: [{ role, text }] · secretInfo: ใบประวัติของเคส
function lintPatient({ history = [], counseling = [], secretInfo = '' }) {
  const turns  = [...history, ...counseling].filter(m => m.role === 'model' && squash(m.text));
  const issues = [];
  const seen   = new Map();
  let polite = 0;
  for (const { text } of turns) {
    if (END.test(text)) polite++;
    if ((text.match(/ครับ|ค่ะ|คะ/g) || []).length > 1) issues.push({ type: 'ลงท้ายซ้ำในคำตอบเดียว', text });
    if (ASK.test(text) && !/^\s*(ยัง)?ไม่/.test(text)) issues.push({ type: 'ค่ะในคำถาม', text });
    const copied = longestCopied(text, secretInfo);
    if (copied.length >= COPY_MIN) issues.push({ type: 'อ่านใบประวัติ', text, detail: copied });
    const key = squash(text);
    if (key.length >= COPY_MIN) {
      if (seen.has(key)) issues.push({ type: 'พูดประโยคซ้ำ', text });
      seen.set(key, true);
    }
  }
  return { turns: turns.length, politeRate: turns.length ? polite / turns.length : 0, issues };
}

module.exports = { lintPatient, longestCopied };
