// ============================================================
//  check-patient.js — ตรวจความเป็นธรรมชาติของผู้ป่วยจาก log ที่มีอยู่ (ไม่เรียก AI ไม่เสียเงิน)
//
//    node check-patient.js                 # 5 เซสชันล่าสุดจากเว็บจริง (อ่านอย่างเดียว)
//    node check-patient.js --last 10
//    node check-patient.js sim-runs/<เวลา>/<ไฟล์>.json ...
// ============================================================

const fs   = require('node:fs');
const path = require('node:path');
const { lintPatient } = require('./lib/patient-lint.js');

async function fromWeb(n) {
  const admin = require('firebase-admin');
  admin.initializeApp({ credential: admin.credential.cert(require('./serviceAccountKey.json')) });
  const db = admin.firestore();
  db.settings({ preferRest: true });
  const snap = await db.collection('sessions').orderBy('startedAt', 'desc').limit(n * 4).get();
  return snap.docs.map(d => d.data()).filter(s => (s.chatHistory || []).length > 3).slice(0, n).map(s => ({
    name: `${s.startedAt.toDate().toISOString().slice(0, 16)} ${s.caseId}`,
    history: s.chatHistory, counseling: s.counselingHistory, secretInfo: s.caseSnapshot?.secretInfo,
  }));
}

function fromFile(f) {
  const { CASES } = require('./cases-data.js');
  const d = JSON.parse(fs.readFileSync(f, 'utf8'));
  return { name: path.basename(f), history: d.hist, counseling: d.counseling,
           secretInfo: CASES.find(c => c.id === d.caseId)?.secretInfo };
}

async function main() {
  const args = process.argv.slice(2);
  const i = args.indexOf('--last');
  const files = args.filter(a => a.endsWith('.json'));
  const runs = files.length ? files.map(fromFile) : await fromWeb(i >= 0 ? Number(args[i + 1]) || 5 : 5);
  for (const r of runs) {
    const out = lintPatient(r);
    console.log(`\n■ ${r.name} — ${out.turns} คำตอบ · ลงท้ายครับ/ค่ะ ${Math.round(out.politeRate * 100)}% · ปัญหา ${out.issues.length}`);
    for (const x of out.issues) console.log(`  [${x.type}] ${x.text}${x.detail ? `\n      ตรงกับใบประวัติ: ${x.detail}` : ''}`);
  }
}

main().then(() => process.exit(0)).catch(e => { console.error('❌', e.message); process.exit(1); });
