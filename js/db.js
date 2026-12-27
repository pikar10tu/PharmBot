// ============================================================
//  db.js — Firestore CRUD helpers
// ============================================================

// ── Disease Groups ────────────────────────────────────────────
async function getGroups() {
  const snap = await db.collection('diseaseGroups').orderBy('sortOrder').get();
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

// ── Cases ─────────────────────────────────────────────────────
async function getCasesByGroup(groupId) {
  const snap = await db.collection('cases')
    .where('groupId', '==', groupId)
    .where('isActive', '==', true)
    .get();
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

async function getCaseById(caseId) {
  const snap = await db.collection('cases').doc(caseId).get();
  return snap.exists ? { id: snap.id, ...snap.data() } : null;
}

async function getAllCases() {
  const snap = await db.collection('cases').where('isActive', '==', true).get();
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

// ทุกเคสไม่ว่า isActive หรือไม่ — ใช้ตอนแอดมินต้องเห็นเคสที่ยังปิดอยู่ (เช่น เคสที่กำลังจูน prompt)
async function getAllCasesForAdmin() {
  const snap = await db.collection('cases').get();
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

// ── Drugs ─────────────────────────────────────────────────────
async function getDrugs() {
  const snap = await db.collection('drugs').where('isActive', '==', true).get();
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

// ── Sessions ──────────────────────────────────────────────────
async function createSession(userId, caseData) {
  const sessionData = {
    userId,
    caseId:           caseData.id,
    caseSnapshot:     caseData,
    patientGender:    caseData.gender,
    patientAge:       caseData.age,
    chatHistory:      [],
    dispensedDrugs:   [],
    counselingHistory:[],
    status:           'in_progress',
    startedAt:        firebase.firestore.FieldValue.serverTimestamp(),
    endedAt:          null,
    durationSec:      null,
  };
  const ref = await db.collection('sessions').add(sessionData);
  // startedAt ข้างบนเป็น sentinel ยังไม่ใช่เวลาจริง — ใช้นาฬิกาเบราว์เซอร์จับเวลาแทน (ไม่เขียนลง DB)
  return { id: ref.id, ...sessionData, startedAtMs: Date.now() };
}

async function updateSessionChat(sessionId, chatHistory) {
  await db.collection('sessions').doc(sessionId).update({ chatHistory });
}

async function updateSessionDrugs(sessionId, dispensedDrugs) {
  await db.collection('sessions').doc(sessionId).update({ dispensedDrugs });
}

async function updateSessionCounseling(sessionId, counselingHistory) {
  await db.collection('sessions').doc(sessionId).update({ counselingHistory });
}

// บันทึกว่าเซสชันนี้หลุดจากโหมดเสียงปกติ — เขียนทับด้วยระดับล่าสุดเสมอ
// ไม่เก็บประวัติการไล่ระดับ เพราะสิ่งที่ทีมต้องรู้คือมันจบที่ระดับไหน
async function markSessionDegraded(sessionId, level, reason) {
  await db.collection('sessions').doc(sessionId).update({
    degraded: { level, reason, at: firebase.firestore.FieldValue.serverTimestamp() },
  });
}

async function completeSession(sessionId, startedAtMs) {
  // ไม่รู้เวลาเริ่ม = null (อย่าบันทึกเป็น 0 — จะปนกับข้อมูลจริง)
  const durationSec = Number.isFinite(startedAtMs)
    ? Math.round((Date.now() - startedAtMs) / 1000)
    : null;
  await db.collection('sessions').doc(sessionId).update({
    status:      'completed',
    endedAt:     firebase.firestore.FieldValue.serverTimestamp(),
    durationSec,
  });
  return durationSec;
}

// ── Rate Limiting ─────────────────────────────────────────────
// จำนวนเซสชันสูงสุดต่อคนต่อวัน (admin ไม่จำกัดเสมอ) — null = ไม่จำกัด
// ปลดชั่วคราว 2026-11-12 ช่วงทีมทดสอบ/จูน prompt · ⚠️ ตั้งกลับ (เดิม 5) ก่อนเก็บข้อมูลจริง
const DAILY_SESSION_LIMIT = null;

function isOverDailyLimit(count) {
  return DAILY_SESSION_LIMIT != null && count >= DAILY_SESSION_LIMIT;
}

async function getTodaySessionCount(userId) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const snap = await db.collection('sessions')
    .where('userId', '==', userId)
    .where('startedAt', '>=', today)
    .get();
  return snap.size;
}

// ── ความคืบหน้ารายเคส ─────────────────────────────────────────
// คืน { [caseId]: { done, started } } — done = ทำจนจบ (ถึงขั้นประเมิน) · started = กดเริ่มทั้งหมด
async function getMyCaseCounts(userId) {
  const snap = await db.collection('sessions').where('userId', '==', userId).get();
  const out = {};
  snap.docs.forEach(d => {
    const s = d.data();
    if (!s.caseId) return;
    const c = out[s.caseId] = out[s.caseId] || { done: 0, started: 0 };
    c.started++;
    if (s.status === 'completed' || s.status === 'evaluated') c.done++;
  });
  return out;
}

// ── Results ───────────────────────────────────────────────────
async function saveResult(sessionId, userId, evalJson, caseSnapshot = null, grounding = null) {
  const resultData = {
    sessionId,
    userId,
    caseSnapshot:      caseSnapshot ? { title: caseSnapshot.title, groupId: caseSnapshot.groupId, difficulty: caseSnapshot.difficulty } : null,
    checklistJson:     evalJson.checklist_results || [],
    historyScore:      evalJson.history_score     || 0,
    diagnosisScore:    evalJson.diagnosis_score   || 0,
    drugScore:         evalJson.drug_score        || 0,
    counselingScore:   evalJson.counseling_score  || 0,
    overallScore:      evalJson.overall           || 0,
    feedbackJson:      evalJson,
    // อ้างอิงที่ผูกกับข้อ rubric ของเคส ณ ตอนที่ทำ — เก็บสำเนาไว้เพื่อให้ผลเก่า
    // ไม่เปลี่ยนตามการแก้เฉลยภายหลัง และตรวจย้อนเชิงวิจัยได้
    guidelineRefs:     grounding?.refs || [],
    groundingVersion:  grounding?.version || null,
    createdAt:         firebase.firestore.FieldValue.serverTimestamp(),
  };
  await db.collection('sessions').doc(sessionId).update({ status: 'evaluated' });
  const ref = await db.collection('results').add(resultData);
  return { id: ref.id, ...resultData };
}

async function getMyResults(userId) {
  const snap = await db.collection('results')
    .where('userId', '==', userId)
    .orderBy('createdAt', 'desc')
    .limit(50)
    .get();
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

// ผลล่าสุด 1 รายการสำหรับหน้าหลัก — ไม่ดึงทั้ง 50 รายการมาโชว์อันเดียว
async function getLatestResult(userId) {
  const snap = await db.collection('results')
    .where('userId', '==', userId)
    .orderBy('createdAt', 'desc')
    .limit(1)
    .get();
  return snap.docs.length ? { id: snap.docs[0].id, ...snap.docs[0].data() } : null;
}

async function getSessionById(sessionId) {
  const snap = await db.collection('sessions').doc(sessionId).get();
  return snap.exists ? { id: snap.id, ...snap.data() } : null;
}

// ── Letters (กล่องจดหมายประกาศ) ───────────────────────────────
// doc id = uid ตรง ๆ → rules ตรวจเจ้าของได้โดยไม่ต้อง query (ดู firestore.rules)
async function getLetterReads(uid) {
  const snap = await db.collection('letterReads').doc(uid).get();
  return snap.exists ? (snap.data().readIds || []) : [];
}

async function markLetterRead(uid, letterId) {
  await db.collection('letterReads').doc(uid).set({
    readIds:   firebase.firestore.FieldValue.arrayUnion(letterId),
    updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
  }, { merge: true });
}

// ── Admin helpers ─────────────────────────────────────────────
async function adminSaveCase(caseData, caseId = null) {
  if (caseId) {
    await db.collection('cases').doc(caseId).set(caseData, { merge: true });
    return caseId;
  }
  const ref = await db.collection('cases').add({
    ...caseData,
    isActive:  true,
    createdAt: firebase.firestore.FieldValue.serverTimestamp(),
  });
  return ref.id;
}

async function adminToggleCase(caseId, isActive) {
  await db.collection('cases').doc(caseId).update({ isActive });
}

async function adminGetAllResults() {
  const snap = await db.collection('results').orderBy('createdAt', 'desc').limit(200).get();
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

async function adminSaveDrug(drugData, drugId = null) {
  if (drugId) {
    await db.collection('drugs').doc(drugId).set(drugData, { merge: true });
    return drugId;
  }
  const ref = await db.collection('drugs').add({ ...drugData, isActive: true });
  return ref.id;
}

async function adminSaveGroup(groupData, groupId) {
  await db.collection('diseaseGroups').doc(groupId).set(groupData, { merge: true });
  return groupId;
}

async function adminDeleteGroup(groupId) {
  await db.collection('diseaseGroups').doc(groupId).delete();
}

// ── ฟีดแบ็คเคสจากทีม (admin-only — กล่องท้ายหน้า summary) ─────
// ใช้จูน prompt ผู้ป่วย/ประเมิน · ผูกกับ session เพื่อย้อนดู transcript ได้
async function saveCaseFeedback(data) {
  const ref = await db.collection('caseFeedback').add({
    ...data,
    createdAt: firebase.firestore.FieldValue.serverTimestamp(),
  });
  return ref.id;
}

async function getCaseFeedbackForResult(resultId) {
  const snap = await db.collection('caseFeedback').where('resultId', '==', resultId).get();
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

// ── Prompt Lab (admin-only — ดู js/screens/promptlab.js) ──────
async function savePromptLabFeedback(data) {
  const ref = await db.collection('promptLabFeedback').add({
    ...data,
    createdAt: firebase.firestore.FieldValue.serverTimestamp(),
  });
  return ref.id;
}

async function getPromptLabFeedback() {
  const snap = await db.collection('promptLabFeedback').orderBy('createdAt', 'desc').limit(200).get();
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}
