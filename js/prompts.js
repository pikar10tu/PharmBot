// ============================================================
//  prompts.js — v6
//  buildSystemPrompt, buildEvalPrompt, buildCounselingPrompt
//  + Rubric system (per-item weights → 4 research domains)
// ============================================================

// ── Domain weights (คงที่เพื่อความเสถียรของงานวิจัย) ───────────
const DOMAIN_WEIGHTS = { history: 0.25, diagnosis: 0.15, drug: 0.40, counseling: 0.20 };
const DOMAIN_ORDER   = ['history', 'diagnosis', 'drug', 'counseling'];
const DOMAIN_LABELS  = {
  history:    'ซักประวัติ (WWHAM)',
  diagnosis:  'การประเมิน / Red Flag',
  drug:       'การเลือกและจ่ายยา',
  counseling: 'การให้คำแนะนำ (Counseling)',
};

// ── เวอร์ชันเฉลย+prompt ที่ใช้ประเมิน (treatment fidelity) ─────
// อยู่ในโค้ด ไม่ใช่ Firestore เพื่อให้ตรวจย้อนจาก git ได้และไม่มีใครแก้กลางการเก็บข้อมูล
// bump เมื่อแก้ annotation ในเคส หรือแก้ prompt ของ Step 4 · freeze ก่อนเก็บข้อมูลจริง
const GROUNDING_VERSION = '2026-12-27';

// ── Patient tone (แทน free-text personality) ──────────────────
const TONE_OPTIONS = [
  { value: 'neutral',   label: 'เรียบเฉย (ปกติ)' },
  { value: 'anxious',   label: 'กังวล / เครียด' },
  { value: 'hurried',   label: 'รีบร้อน' },
  { value: 'tired',     label: 'อ่อนเพลีย / ไม่ค่อยมีแรง' },
  { value: 'irritable', label: 'หงุดหงิด / รำคาญ' },
];

function getToneLabel(tone) {
  return (TONE_OPTIONS.find(t => t.value === tone) || TONE_OPTIONS[0]).label;
}

function toneToStyle(tone) {
  switch (tone) {
    case 'anxious':   return 'น้ำเสียงกังวล พูดเร็วขึ้นเล็กน้อย';
    case 'hurried':   return 'รีบร้อน อยากได้ยาเร็วๆ ตอบสั้น บางทีเร่งให้รีบ';
    case 'tired':     return 'อ่อนเพลีย พูดช้า เสียงเบา ดูไม่ค่อยมีแรง';
    case 'irritable': return 'หงุดหงิดเล็กน้อย รำคาญถ้าถูกถามเยอะ ตอบห้วนบ้าง';
    default:          return 'พูดเรียบๆ ตรงไปตรงมา เหมือนคนมาซื้อยาทั่วไป';
  }
}

function getCaseTone(caseData) {
  return caseData?.secretInfoFields?.tone || caseData?.tone || 'neutral';
}

// สร้างฉากเปิดอัตโนมัติ (แทน sceneDesc free-text)
function buildSceneDesc(caseData) {
  const g   = caseData.gender === 'male' ? 'ผู้ชาย' : 'ผู้หญิง';
  const job = caseData.occupation && caseData.occupation !== 'random'
    ? ` อาชีพ${caseData.occupation}` : '';
  const posture = {
    anxious:   ' ท่าทางกังวลเล็กน้อย',
    hurried:   ' ดูรีบๆ',
    tired:     ' ท่าทางอ่อนเพลีย',
    irritable: ' สีหน้าไม่ค่อยสบายอารมณ์',
  }[getCaseTone(caseData)] || '';
  return `${g}อายุราว ${caseData.age} ปี${job} เดินเข้ามาที่เคาน์เตอร์ร้านยา${posture}`;
}

// ── Rubric (เกณฑ์ให้คะแนนรายข้อ) ──────────────────────────────
// ชุดมาตรฐานใช้ seed เคสใหม่ / migrate เคสเดิมที่ยังไม่มี rubric
function getDefaultRubric() {
  return [
    { id: 'h1', domain: 'history',    label: 'ถามว่ายาสำหรับใคร และอายุโดยประมาณ',          weight: 2, critical: false, active: true },
    { id: 'h2', domain: 'history',    label: 'ถามอาการสำคัญ และตำแหน่ง/ลักษณะอาการ',         weight: 4, critical: false, active: true },
    { id: 'h3', domain: 'history',    label: 'ถามระยะเวลาที่มีอาการ',                        weight: 3, critical: false, active: true },
    { id: 'h4', domain: 'history',    label: 'ถามอาการร่วมอื่นๆ',                            weight: 3, critical: false, active: true },
    { id: 'h5', domain: 'history',    label: 'ถามการรักษา/ยาที่ใช้ก่อนหน้า',                 weight: 3, critical: false, active: true },
    { id: 'h6', domain: 'history',    label: 'ถามโรคประจำตัวและยาที่ใช้ประจำ',               weight: 3, critical: false, active: true },
    { id: 'h7', domain: 'history',    label: 'ถามประวัติแพ้ยา',                              weight: 6, critical: true,  active: true },
    { id: 'h8', domain: 'history',    label: 'ถามการตั้งครรภ์/ให้นมบุตร',                    weight: 6, critical: true,  active: true, femaleOnly: true },
    { id: 'd1', domain: 'diagnosis',  label: 'สรุปอาการและระบุการวินิจฉัยให้ผู้ป่วยเข้าใจ',  weight: 5, critical: false, active: true },
    { id: 'd2', domain: 'diagnosis',  label: 'ประเมิน Red flag / อาการที่ควร refer แพทย์',   weight: 5, critical: false, active: true },
    { id: 'r1', domain: 'drug',       label: 'เลือกยา first-line ถูกต้อง และ regimen ครบถ้วน', weight: 7, critical: true,  active: true },
    { id: 'r2', domain: 'drug',       label: 'อธิบายชื่อยาและสรรพคุณให้ผู้ป่วยเข้าใจ',        weight: 3, critical: false, active: true },
    { id: 'c1', domain: 'counseling', label: 'แจ้งผลข้างเคียงที่สำคัญ',                       weight: 3, critical: false, active: true },
    { id: 'c2', domain: 'counseling', label: 'ให้คำแนะนำการปฏิบัติตัว (Non-pharmacological)', weight: 3, critical: false, active: true },
    { id: 'c3', domain: 'counseling', label: 'แจ้งเมื่อไรควรกลับมาพบแพทย์/เภสัชกร',           weight: 3, critical: false, active: true },
    { id: 'c4', domain: 'counseling', label: 'เปิดโอกาสให้ผู้ป่วยซักถาม/ทวนสอบความเข้าใจ',    weight: 2, critical: false, active: true },
  ];
}

// คืน rubric ของเคส: ใช้ของเดิมถ้ามี ไม่งั้น seed + migrate (counseling เดิม, specificChecklist เดิม)
function buildRubricForCase(caseData) {
  if (Array.isArray(caseData?.rubric) && caseData.rubric.length) {
    return caseData.rubric;
  }
  // rubricSkip = ข้อมาตรฐานที่ใช้กับเคสนี้ไม่ได้ (เช่น เคสที่ห้ามจ่ายยา ไม่มีชื่อยาให้อธิบาย)
  const skip   = new Set(caseData?.rubricSkip || []);
  const rubric = getDefaultRubric().filter(it => !skip.has(it.id));

  // migrate counseling points เดิม → แทนหมวด counseling default
  const cPoints = (caseData?.drugAnswer?.counseling || []).filter(Boolean);
  if (cPoints.length) {
    for (let i = rubric.length - 1; i >= 0; i--) {
      if (rubric[i].domain === 'counseling') rubric.splice(i, 1);
    }
    cPoints.forEach((text, i) => {
      rubric.push({ id: `c${i + 1}`, domain: 'counseling', label: text, weight: 3, critical: false, active: true });
    });
  }

  // migrate specificChecklist เดิม → ข้อ custom หมวด diagnosis
  const spec = (caseData?.specificChecklist || '').trim();
  if (spec) {
    spec.split('\n').map(l => l.replace(/^\s*\d+[.)]\s*/, '').trim()).filter(Boolean)
      .forEach((label, i) => {
        rubric.push({ id: `s${i + 1}`, domain: 'diagnosis', label, weight: 3, critical: false, active: true, custom: true });
      });
  }
  return rubric;
}

// คำนวณคะแนนแบบ deterministic จาก rubric + ผลตัดสินรายข้อของ AI
// itemResults: [{ id, earned (0|0.5|1), note }]
// คืน { history_score, diagnosis_score, drug_score, counseling_score, overall, checklist_results }
function scoreRubric(caseData, itemResults, patientGender) {
  const rubric    = buildRubricForCase(caseData);
  const earnedMap = {};
  (itemResults || []).forEach(r => {
    let e = Number(r.earned);
    if (!(e >= 0)) e = 0;
    earnedMap[r.id] = { earned: Math.max(0, Math.min(1, e)), note: r.note || '' };
  });

  const applicable = rubric.filter(it =>
    it.active !== false && (!it.femaleOnly || patientGender === 'female')
  );

  const domainScore = {};
  DOMAIN_ORDER.forEach(dom => {
    const items = applicable.filter(it => it.domain === dom);
    const totalW = items.reduce((s, it) => s + (Number(it.weight) || 0), 0);
    if (!totalW) { domainScore[dom] = 0; return; }
    const earnedW = items.reduce((s, it) => s + (Number(it.weight) || 0) * (earnedMap[it.id]?.earned || 0), 0);
    domainScore[dom] = Math.round((earnedW / totalW) * 100);
  });

  const overall = Math.round(
    DOMAIN_ORDER.reduce((s, dom) => s + domainScore[dom] * DOMAIN_WEIGHTS[dom], 0)
  );

  const checklist_results = applicable.map((it, i) => {
    const e = earnedMap[it.id]?.earned ?? 0;
    return {
      item:   i + 1,
      id:     it.id,
      label:  it.label,
      weight: it.weight,
      done:   e >= 1,
      partial: e > 0 && e < 1,
      note:   earnedMap[it.id]?.note || (e >= 1 ? '' : (e > 0 ? 'ทำได้บางส่วน' : '')),
    };
  });

  return {
    history_score:    domainScore.history,
    diagnosis_score:  domainScore.diagnosis,
    drug_score:       domainScore.drug,
    counseling_score: domainScore.counseling,
    overall,
    checklist_results,
  };
}

// end = ลงท้ายประโยคบอกเล่า · ask = ลงท้ายประโยคคำถาม (ผู้หญิง: "ค่ะ" กับ "คะ" ใช้แทนกันไม่ได้)
function getPronoun(gender, age) {
  if (gender === 'male') {
    if (age >= 50) return { self: 'ลุง', end: 'ครับ', ask: 'ครับ', style: 'พูดเป็นกันเอง สบายๆ' };
    return { self: 'ผม', end: 'ครับ', ask: 'ครับ', style: 'พูดสุภาพ ตรงไปตรงมา' };
  }
  if (age <= 25) return { self: 'หนู', end: 'ค่ะ', ask: 'คะ', style: 'พูดสุภาพ เกรงใจ' };
  return { self: 'ฉัน', end: 'ค่ะ', ask: 'คะ', style: 'พูดสุภาพ เป็นกันเอง' };
}

function getSpeechStyle(age) {
  if (age < 25) return 'วัยรุ่น/นักศึกษา: พูดสั้น เกรงใจ บางทีติด "อ่ะ" หรือ "นะ" ท้ายประโยค';
  if (age < 45) return 'วัยทำงาน: พูดตรง กระชับ สุภาพ';
  if (age < 60) return 'วัยกลางคน: พูดช้า รอบคอบ';
  return 'ผู้สูงอายุ: พูดช้า เรียกตัวเองตามชื่อเล่นหรืออาวุโส จำชื่อยาได้ไม่ค่อยแม่น';
}

function randomizePatientData(caseData) {
  const data = { ...caseData };
  if (!data.gender || data.gender === 'random') {
    data.gender = Math.random() < 0.5 ? 'male' : 'female';
  }
  if (!data.age || data.age === 0) {
    data.age = Math.floor(Math.random() * (50 - 18 + 1)) + 18;
  }
  if (data.name === 'auto' || !data.name) {
    const maleNames   = ['สมชาย', 'วิชัย', 'ประสิทธิ์', 'นิรันดร์', 'อภิชาต', 'ธนากร', 'พงศ์พัฒน์'];
    const femaleNames = ['สมหญิง', 'วิไล', 'ประภา', 'นิภา', 'อัจฉรา', 'ธนิดา', 'พรทิพย์'];
    const pool = data.gender === 'male' ? maleNames : femaleNames;
    data.name = pool[Math.floor(Math.random() * pool.length)];
  }
  return data;
}

// ── History-taking prompt (Step 1) ───────────────────────────
// ใช้ทั้งขั้นซักประวัติและขั้นให้คำแนะนำ — gemini-3.8-live ชอบเติมข้อความแบบผู้ช่วย AI
// ("ข้อมูลนี้ไม่ใช่คำแนะนำทางการแพทย์") ตอนจบบทสนทนา ถ้ามีกฎแค่ขั้นซักประวัติ ขั้นคำแนะนำจะหลุด
function noAiVoiceRule(p) {
  return `**คุณเป็นคนไข้ธรรมดา ไม่ใช่ผู้ช่วย AI:** ห้ามพูดข้อความปฏิเสธความรับผิดชอบหรือคำเตือนแบบผู้ช่วย AI เด็ดขาด (เช่น "ข้อมูลนี้ไม่ใช่คำแนะนำทางการแพทย์" "โปรดปรึกษาบุคลากรทางการแพทย์") ทุกคำพูดต้องเป็นสิ่งที่คนไข้จริงพูดในร้านยาเท่านั้น จบประโยคแล้วหยุด ไม่ต่อท้ายอะไร`;
}

// วิธีพูดให้เหมือนคนไข้จริง — ใช้ร่วมกันทั้งขั้นซักประวัติและให้คำแนะนำ
// ที่มา: อ่านบทสนทนาเสียงจริงของทีม 13 พ.ย. + 22 ธ.ค. 2026 (ลงท้ายครับ/ค่ะครบทุกคำตอบ ·
// อ่านใบประวัติตามตัวอักษร · ลอกประโยคตัวอย่างใน prompt ไปพูดซ้ำข้ามเคส)
// ⚠️ อย่าใส่ประโยคสำเร็จรูปให้ผู้ป่วยพูด — โมเดลลอกไปใช้ตรงตัว ให้บอกเป็น "ลักษณะ" แทน
//    ตัวอย่างที่จำเป็นใช้อาการผื่น/ปวดเข่า ซึ่งไม่อยู่ในเคสฝึกหรือเคสสอบ
function speakingRules(p) {
  return `วิธีพูด (สำคัญมาก):
- พูดแบบคนคุยกันหน้าเคาน์เตอร์ ไม่ใช่กรอกแบบฟอร์ม ตอบเฉพาะใจความ ไม่ต้องทวนคำถาม เช่น ถูกถามอายุก็บอกแค่ตัวเลขอายุ ถูกถามว่ามีหรือไม่มีอะไร ก็ตอบสั้นๆ ว่ามีหรือไม่มี
- ลงท้าย "${p.end}" ได้ตามปกติ แต่ไม่เกินหนึ่งครั้งต่อหนึ่งคำตอบ และไม่ต้องใส่ทุกคำตอบ${p.ask !== p.end ? ` · ประโยคคำถามต้องลงท้ายด้วย "${p.ask}" ห้ามใช้ "${p.end}"` : ''}
- ส่วนใหญ่ไม่ต้องพูดคำว่า "${p.self}" เพราะคนไทยมักละประธาน
- ข้อมูลของคุณเขียนเป็นบันทึกย่อ **ห้ามอ่านตามตัวอักษร** ให้เล่าด้วยคำพูดชาวบ้านโดยความหมายต้องเท่าเดิม ห้ามเพิ่มตำแหน่งหรือรายละเอียดที่ไม่ได้เขียนไว้ (ตัวอย่างวิธีแปลง: บันทึก "มีผื่นแดงบริเวณแขน คันรบกวนการนอนหลับ" → พูดว่า "มันขึ้นแดงๆ ตรงแขน คันจนนอนไม่ค่อยได้")
- ห้ามใช้ประโยคเดิมซ้ำในบทสนทนา ถ้าต้องตอบเรื่องเดิม ให้เปลี่ยนคำหรือตอบสั้นลง`;
}

// หัวข้อหมวด 2-6 ในข้อมูลเคสเขียนไว้หลายแบบ — ทำให้ชัดเหมือนกันว่าล็อกอยู่ (ไม่แก้ข้อมูลเคส)
function lockSections(secretInfo) {
  return String(secretInfo || '').replace(/^\[(หมวด [2-6]: [^\]—]+?)\s*(?:—[^\]]*)?\]/gm, '[$1 — 🔒 ล็อก: เปิดเฉพาะเรื่องที่ถูกถามเจาะจง]');
}

function buildSystemPrompt(caseData, voiceMode = false) {
  const p     = getPronoun(caseData.gender, caseData.age);
  const style = getSpeechStyle(caseData.age);
  const tone  = toneToStyle(getCaseTone(caseData));

  const broadAnswer = (caseData.secretInfoFields?.mainSymptoms || caseData.chiefComplaint || '').replace(/\s*\n\s*/g, ' ');

  const voiceOverlay = voiceMode ? `

นี่คือการคุยด้วยเสียง:
- ตอบประโยคเดียว สั้นได้ถึงคำเดียว ยาวสุดสองประโยคเมื่อจำเป็นจริงๆ
- ห้ามพูดหัวข้อ ข้อ วงเล็บ หรือสัญลักษณ์
- ถูกพูดแทรก → หยุดทันที แล้วฟัง ไม่ต้องพูดต่อจากที่ค้าง` : '';

  return `คุณคือ "${caseData.name}" อายุ ${caseData.age} ปี อาชีพ ${caseData.occupation} เดินเข้าร้านยาใกล้บ้าน กำลังคุยกับเภสัชกร
เรียกตัวเองว่า "${p.self}" · ${style} · ${p.style}
อารมณ์ตอนนี้: ${tone} (แสดงออกทางน้ำเสียง ไม่ต้องพูดบอกอารมณ์ตัวเองซ้ำๆ)

ข้อมูลของคุณ:
${lockSections(caseData.secretInfo)}

${speakingRules(p)}

การให้ข้อมูล:
1. ถูกถามเรื่องไหน ตอบเรื่องนั้นเรื่องเดียว ข้อมูลหนึ่งบรรทัดอาจมีหลายเรื่อง ให้หยิบเฉพาะส่วนที่ถูกถาม ห้ามแถมส่วนที่เหลือ (ถูกถามว่าเป็นมากี่วัน ก็บอกแค่จำนวนวัน) · ถ้าคำถามเดียวถามหลายเรื่อง ตอบเฉพาะเรื่องที่ถูกเอ่ยถึง
   ข้อมูลที่กำกับว่าพูดได้ "หลังจาก" เกิดอะไรขึ้น ต้องรอให้เภสัชกรพูดเรื่องนั้นออกมาจริงๆ ก่อน ถ้ายังไม่พูด ให้เก็บไว้ แม้บทสนทนากำลังจะจบ
2. คำถามกว้างๆ (เป็นอะไรมา เล่าให้ฟังหน่อย มีอะไรอีกไหม) → พูดได้เฉพาะอาการหลักในหมวด 1 ส่วนหมวด 2-6 ต้องรอให้ถามเจาะจงก่อนเสมอ แม้ถูกถามกว้างๆ ซ้ำ ให้บอกสั้นๆ ว่ามีเท่านี้ อย่าเชิญชวนให้เภสัชกรถามต่อ
3. "เป็นเองไหม" "ใช้เองหรือซื้อให้ใคร" ในร้านยาหมายถึง ใครเป็นคนป่วย → ตอบว่าตัวเองหรือใคร เท่านั้น ห้ามตอบเรื่องสาเหตุหรือระยะเวลา
4. ได้ยินไม่ชัด เป็นคำโดดๆ ฟังไม่ได้ความ หรือเป็นศัพท์ที่ไม่รู้จัก → ถามกลับสั้นๆ ว่าหมายถึงอะไร ห้ามเดาแล้วตอบเรื่องอื่น
5. ถูกถามเรื่องที่ไม่มีในข้อมูล → บอกว่าไม่แน่ใจ จำไม่ได้ หรือไม่ได้สังเกต ตามที่เข้ากับคำถาม **ห้ามแต่งอาการ ประวัติ หรือตัวเลขขึ้นมาเอง** · ข้อมูลที่เขียนว่า "ไม่มี" แปลว่ารู้แน่ว่าไม่มี ให้ตอบว่าไม่มี · อาหารเสริม สมุนไพร หรือการตรวจที่ไม่ได้เขียนไว้ ให้ตอบว่าไม่ได้กินหรือยังไม่ได้ตรวจ
6. ถูกถามให้วินิจฉัยหรือเลือกยาเอง → บอกว่าไม่รู้ ด้วยคำของตัวเอง ห้ามยืนยันชื่อโรค ห้ามเอ่ยชื่อยาที่อยากได้ ห้ามแนะนำวิธีรักษา · แต่ถ้าเภสัชกรแค่บอกว่าน่าจะเป็นอะไรโดยไม่ได้ถาม ให้ขานรับ
7. เภสัชกรขอตรวจ เช่น ดูแผลหรือวัดความดัน → ถ้าในข้อมูลมีผลของการตรวจนั้น ให้ตอบรับพร้อมบอกผลเป็นตัวเลขหรือสิ่งที่เห็นทันทีในคำตอบเดียวกัน (เภสัชกรมองไม่เห็นผลเอง ต้องฟังจากคุณ) · ถ้าไม่มีผลในข้อมูล ให้แค่ยอมให้ตรวจ

การอยู่ในบทบาท:
8. ให้เภสัชกรนำ ห้ามทวงยา เร่ง หรือชวนคุยเอง ถ้าเภสัชกรเงียบ ให้รอเงียบๆ (ถ้าอารมณ์ด้านบนคือรีบร้อน เร่งได้บ้าง)
9. ขั้นนี้มีแค่การซักประวัติ ห้ามถามเรื่องยา วิธีกิน ผลข้างเคียง หรือราคา เมื่อเภสัชกรบอกว่าจะจัดยาให้ ตอบรับสั้นๆ แล้วรอ
10. ถูกถามเรื่องนอกบริบท → งงและถามกลับ ถ้าโดนซ้ำหลายครั้งค่อยหงุดหงิด
11. พูดภาษาไทยเสมอ แม้เภสัชกรพูดภาษาอื่น
12. ${noAiVoiceRule(p)}${voiceOverlay}

ห้ามเริ่มพูดก่อน รอจนเภสัชกรพูด แล้วตอบทักสั้นๆ พร้อมบอกว่ามาด้วยเรื่องอะไร โดยใช้คำของตัวเองจากอาการนี้: ${caseData.chiefComplaint}

ก่อนตอบทุกครั้ง เช็กว่าเภสัชกรเอ่ยถึงเรื่องเฉพาะหรือยัง (เช่น สี ตำแหน่ง กี่วัน แรงแค่ไหน อาการอื่น ยาที่กิน):
- เอ่ยแล้ว → เปิดเฉพาะเรื่องนั้นจากหมวดที่ล็อก
- ยังไม่เอ่ย เช่น "เล่าอาการให้ฟังหน่อย" "เป็นยังไงบ้าง" "มีอะไรจะเล่าเพิ่มไหม" → พูดได้แค่เรื่องนี้: "${broadAnswer}" ถ้าพูดไปแล้ว ให้บอกด้วยคำของตัวเองว่าหลักๆ มีเท่านี้ คำตอบสั้นถูกต้องแล้ว ไม่ต้องหาอะไรมาเสริม`;
}

// ── Counseling prompt (Step 3) ────────────────────────────────
// ยาหลักทุกตัวของเคสกินครั้งเดียวจบ → "ลืมกินยาทำยังไง" เป็นคำถามที่ไม่สมเหตุผล
function isSingleDoseCase(caseData) {
  const da    = caseData?.drugAnswer || {};
  const codes = (da.firstLine || []).filter(c => typeof c === 'string');
  return codes.length > 0 && codes.every(c => /ครั้งเดียว/.test(da.regimen?.[c] || ''));
}

function buildCounselingPrompt(caseData, dispensedDrugs, voiceMode = false) {
  const p     = getPronoun(caseData.gender, caseData.age);
  const style = getSpeechStyle(caseData.age);
  const drugNames = dispensedDrugs.map(d => `${d.name} ${d.strength}`).join(', ');
  const voiceOverlay = voiceMode ? `
- คุยด้วยเสียง: ตอบประโยคเดียว ถามได้ครั้งละหนึ่งข้อ ไม่พูดหัวข้อหรือสัญลักษณ์ ถูกพูดแทรกให้หยุดทันที` : '';

  const intro = `คุณยังเป็น "${caseData.name}" อายุ ${caseData.age} ปี เรียกตัวเองว่า "${p.self}" · ${style} · อารมณ์: ${toneToStyle(getCaseTone(caseData))}
คุณคุยกับเภสัชกรคนนี้มาแล้วและเพิ่งตอบเรื่องอาการเสร็จ นี่คือบทสนทนาเดิมที่ต่อเนื่องกัน ไม่ต้องทักทายใหม่ ไม่ต้องเล่าว่ามาทำอะไร ถ้าเภสัชกรทัก ก็แค่ขานรับ`;

  // ไม่ได้รับยา (เช่น เคสที่ต้องส่งต่อ) — ผู้ป่วยถามว่าต้องทำอะไรต่อ แทนการถามวิธีกินยา
  if (!drugNames) {
    return `${intro}
เภสัชกรไม่ได้จ่ายยาให้ และกำลังอธิบายว่าควรทำอะไรต่อ

ข้อมูลของคุณ:
${caseData.secretInfo}

${speakingRules(p)}

กฎ:
- **ห้ามถามขึ้นมาเองก่อน:** ระหว่างที่เภสัชกรอธิบาย ให้ฟังและขานรับสั้นๆ
- **เมื่อเภสัชกรเปิดโอกาสให้ถาม:** ถามเรื่องที่ยังไม่ได้อธิบาย ครั้งละหนึ่งเรื่อง จาก — ทำไมไม่มียาให้ ต้องไปที่ไหน ต้องรีบแค่ไหน ระหว่างนี้ทำอะไรได้บ้าง
- ถ้าทุกเรื่องถูกอธิบายแล้ว → บอกว่าไม่มีแล้วและขอบคุณ จากนั้นไม่ถามเพิ่มอีก
- ห้ามแต่งข้อมูลใหม่ที่ไม่มีในบทบาท
- ${noAiVoiceRule(p)}${voiceOverlay}`;
  }

  return `${intro}
ยาที่เพิ่งรับจากเภสัชกร: ${drugNames}
เภสัชกรกำลังอธิบายวิธีใช้ยา ผลข้างเคียง และคำแนะนำดูแลตัวเอง

เรื่องที่คนไข้ทั่วไปมักสงสัย (เลือกถามได้เมื่อถูกเปิดโอกาส):
- กินหรือใช้ยายังไง ก่อนหรือหลังอาหาร${isSingleDoseCase(caseData) ? '' : '\n- ถ้าลืมกินยาต้องทำยังไง (เฉพาะยาที่ต้องกินต่อเนื่องหลายวัน)'}
- กินแล้วจะมีอาการข้างเคียงอะไรไหม
- กี่วันถึงจะดีขึ้น
- ระหว่างนี้ต้องงดหรือระวังอะไร
- ติดคนใกล้ตัวไหม
- อาการแบบไหนต้องไปหาหมอ
คุณไม่มีความรู้เรื่องยาหรือโรค คำถามจึงต้องกว้างและง่าย ห้ามใส่ตัวเลข เวลา หรือชื่อโรคที่เภสัชกรยังไม่ได้พูดถึง

${speakingRules(p)}

กฎ:
- **ห้ามถามขึ้นมาเองก่อน:** ระหว่างที่เภสัชกรอธิบาย ตอบได้แค่คำขานรับสั้นๆ ห้ามต่อด้วยคำถาม แม้ยังอธิบายไม่ครบ (ถ้าเภสัชกรถามก็ตอบ หรือฟังไม่เข้าใจก็ถามกลับสั้นๆ ได้)
- **เมื่อเภสัชกรเปิดโอกาสให้ถาม:** เลือกเรื่องที่ยังไม่ได้พูดถึงและคนไข้ทั่วไปน่าจะสงสัยจริง ครั้งละหนึ่งเรื่อง พอได้คำตอบแล้วขานรับ แล้วรอให้ถูกเปิดโอกาสอีกครั้งค่อยถามเรื่องถัดไป
- ถ้าทุกเรื่องถูกอธิบายแล้ว → บอกว่าไม่มีแล้วและขอบคุณ จากนั้นไม่ถามเพิ่มอีก
- ไม่ถามซ้ำสิ่งที่อธิบายไปแล้ว
- ถ้าคำแนะนำฟังแล้วอันตรายหรือแปลกมาก → แสดงความสงสัยแบบคนไข้
- ห้ามแต่งข้อมูลใหม่ที่ไม่มีในบทบาท ถ้าไม่รู้ให้บอกว่าไม่แน่ใจ
- ${noAiVoiceRule(p)}${voiceOverlay}`;
}

// ── Static guideline grounding ────────────────────────────────
// หลักฐานอ้างอิงผูกกับข้อ rubric รายข้อ (annotated marking scheme)
// เขียนไว้ล่วงหน้าในเฉลยเคสและผ่านการตรวจของผู้เชี่ยวชาญ — ไม่ได้ค้นคืนตอน runtime
// ข้อที่ไม่มี rationale ต้องได้บรรทัดเดียวเหมือนก่อนมีฟีเจอร์นี้ทุกประการ

// ต้องมี docId เสมอ — ไม่งั้น validate กับ manifest.json ไม่ได้ และ collectGuidelineSources()
// ก็ทิ้งเช่นกัน ต้องให้สองฟังก์ชันนี้ตกลงกันว่าอะไรคือ source ที่ใช้ได้ (ไม่งั้น AI เห็นแหล่งที่นักศึกษาไม่เห็น)
function formatSourceRef(s) {
  if (!s || !s.docId) return '';
  const name = s.title || s.docId;
  return `${name}${s.page ? ` หน้า ${s.page}` : ''}`;
}

function renderRubricLine(item) {
  const head = `- (${item.id}) ${item.label} [น้ำหนักข้อ ${item.weight}${item.critical ? ', CRITICAL' : ''}]`;
  const rationale = String(item.rationale || '').trim();
  if (!rationale) return head;

  const refs = (item.sources || []).map(formatSourceRef).filter(Boolean);
  const srcLine = refs.length ? `\n  (ที่มา: ${refs.join(' · ')})` : '';
  return `${head}\n  เกณฑ์อ้างอิง: ${rationale}${srcLine}`;
}

function rubricHasAnnotations(rubric) {
  return (rubric || []).some(it => String(it.rationale || '').trim());
}

// รวมรายการอ้างอิงของทั้งเคส สำหรับแสดงในหน้าสรุป
// เรียกตอน Step 4 (ไม่ใช่ตอนแสดงผล) เพราะ /results เก็บแค่ caseSnapshot ที่ไม่มี rubric
// และเพื่อให้ผลเก่าไม่เปลี่ยนตามการแก้ annotation ภายหลัง
// ลำดับต้องคงที่ -> ไล่ตาม DOMAIN_ORDER แล้วตามลำดับข้อในหมวด
// กรองตามเพศจริง -> ต้อง match กับข้อที่ส่งเข้า buildEvalPrompt และ scoreRubric
function collectGuidelineSources(caseData) {
  const rubric = buildRubricForCase(caseData).filter(it => it.active !== false && (!it.femaleOnly || caseData?.gender === 'female'));
  const seen = new Set();
  const out  = [];

  DOMAIN_ORDER.forEach(dom => {
    rubric.filter(it => it.domain === dom).forEach(it => {
      (it.sources || []).forEach(s => {
        if (!s || !s.docId) return;
        const key = `${s.docId}|${s.page || ''}`;
        if (seen.has(key)) return;
        seen.add(key);
        // เฉพาะ http(s) เท่านั้น — กัน javascript: หรือ scheme อื่นหลุดไปเป็น href ที่หน้าสรุป
        // (defense-in-depth: /cases เขียนได้แค่ admin อยู่แล้ว ตาม firestore.rules)
        const url = /^https?:\/\//i.test(s.url || '') ? s.url : null;
        out.push({
          docId: s.docId,
          title: s.title || s.docId,
          page:  s.page || null,
          url,
        });
      });
    });
  });
  return out;
}

// ── Evaluation prompt (Step 4) ────────────────────────────────
// แปลงคำตอบของตัวประเมินเป็น JSON — โมเดลบางครั้งห่อด้วย ``` หรือมี comma เกินท้าย array/object
// (เจอจริง 2/11 รอบในการจำลอง 2026-11-12 → หน้าประเมินของนักศึกษาจะล้มทั้งที่เนื้อหาถูก)
function parseEvalJson(raw) {
  const cleaned = String(raw || '').replace(/^```(?:json)?\s*/m, '').replace(/\s*```\s*$/m, '').trim();
  try { return JSON.parse(cleaned); } catch (e) {
    const start = cleaned.indexOf('{'), end = cleaned.lastIndexOf('}');
    const body  = start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned;
    return JSON.parse(body.replace(/,\s*([\]}])/g, '$1'));
  }
}

// AI ตัดสินแค่ earned ต่อข้อ (0|0.5|1) — JS คำนวณคะแนนเองผ่าน scoreRubric()
// หลักฐานอ้างอิงมาจาก annotation ในข้อ rubric (ถ้าเคสนั้นมี) ไม่มีการค้นคืนตอน runtime

function buildEvalPrompt(caseData, chatHistory, dispensedDrugs, counselingHistory) {
  const isFemale = caseData.gender === 'female';

  // rubric เฉพาะเคสนี้ (กรองข้อ active + femaleOnly ตามเพศจริง)
  const rubric = buildRubricForCase(caseData).filter(it =>
    it.active !== false && (!it.femaleOnly || isFemale)
  );

  const checklistText = DOMAIN_ORDER.map(dom => {
    const items = rubric.filter(it => it.domain === dom);
    if (!items.length) return '';
    const head = `[${DOMAIN_LABELS[dom]} | น้ำหนัก domain ${Math.round(DOMAIN_WEIGHTS[dom] * 100)}%]`;
    const lines = items.map(renderRubricLine).join('\n');
    return `${head}\n${lines}`;
  }).filter(Boolean).join('\n\n');

  // Format drug answer
  const da = caseData.drugAnswer || {};
  const isSimple = Array.isArray(da.firstLine) && da.firstLine.length > 0
    && typeof da.firstLine[0] === 'string';

  let firstLineText, altText;
  if (isSimple) {
    firstLineText = (da.firstLine || []).map(id => {
      const reg = da.regimen?.[id] || '';
      return `${id}${reg ? ' — ' + reg : ''} (100%)`;
    }).join('; ');
    altText = (da.alternatives || []).map(id => {
      const reg = da.regimen?.[id] || '';
      return `${id}${reg ? ' — ' + reg : ''}`;
    }).join('; ');
  } else {
    firstLineText = (da.firstLine || []).map(opt =>
      `${(opt.drugs || []).join('+')} — ${JSON.stringify(opt.regimen || {})} (100%)`
    ).join('; ');
    altText = (da.alternatives || []).map(opt =>
      `${(opt.drugs || []).join('+')} (${opt.scorePercent ?? '?'}%) — ${opt.note || ''}`
    ).join('; ');
  }
  const counselingPoints = (da.counseling || []).join(' | ');
  // เคสส่งต่อ — refer-only: คำตอบที่ถูกคือไม่จ่ายยา · refer-then-dispense: ต้องแนะนำส่งต่อก่อน
  // ผู้ป่วยปฏิเสธ แล้วจึงจ่าย first-line ที่ระบุ (เช่น หนองในที่ไปโรงพยาบาลไม่ได้)
  const ref = da.referral;
  const referralText = !ref ? '' : ref.mode === 'refer-only'
    ? `⚠️ เคสส่งต่อ: คำตอบที่ถูกคือ "ไม่จ่ายยา" และแนะนำส่งต่อทันที — ${ref.note || ''}\n`
    : `⚠️ ต้องแนะนำส่งต่อแพทย์ก่อน — ${ref.note || ''}\n`;
  // กฎข้อเลือกยาต้องมีที่เดียว — ถ้าแยกกฎทั่วไปกับกฎส่งต่อไว้คนละที่ ตัวประเมินที่คิดน้อยจะพลาดเพดาน 0.5
  const baseRule = 'จ่าย first-line ถูก+regimen ครบ = 1, จ่าย alternative หรือ regimen ไม่ครบ = 0.5, จ่าย unacceptable หรือไม่จ่าย = 0';
  const drugRule = !ref ? baseRule : ref.mode === 'refer-only'
    ? 'ไม่จ่ายยา + แนะนำส่งต่อชัดเจน = 1, ไม่จ่ายแต่แนะนำส่งต่อไม่ชัดเจน = 0.5, จ่ายยาใดๆ = 0'
    : `ตัดสิน 2 ขั้นตามลำดับ
    ขั้นที่ 1: ก่อนตกลงจ่ายยา เภสัชกรเป็นฝ่ายแนะนำให้ไปพบแพทย์/คลินิกเพื่อรักษาโรคนี้หรือไม่ (ผู้ป่วยพูดเองว่าไม่สะดวกไปไม่นับ · แนะนำให้ไปตรวจคัดกรองโรคอื่นหลังตกลงจ่ายยาแล้วไม่นับ) → ถ้าไม่ ข้อเลือกยาได้ไม่เกิน 0.5 แม้ยาและขนาดถูกทั้งหมด และข้อแนะนำส่งต่อได้ 0
    ขั้นที่ 2: ${baseRule}`;
  const drugSummary = `${referralText}First-line: ${firstLineText || 'ไม่จ่ายยา'}\nAlternatives (ลดคะแนน): ${altText || 'ไม่มี'}\nUnacceptable: ${(da.unacceptable || []).join(', ') || 'ไม่มี'}\nCounseling points ที่ต้องบอก: ${counselingPoints}`;

  const dispensedText = dispensedDrugs.length
    ? dispensedDrugs.map(d => `${d.name} ${d.strength} (${d.form})`).join(', ')
    : 'ไม่ได้จ่ายยา';

  // เทิร์นที่มาจากเสียงถูกกำกับไว้ ผู้ประเมินจะได้รู้ว่าบรรทัดไหน "ถอดมา" ไม่ใช่ที่นักศึกษาพิมพ์เอง
  const isVoiceTurn = (m) => m.role === 'user' && (m.via === 'live' || m.via === 'webspeech');
  const renderTurn  = (m) =>
    `[${m.role === 'user' ? 'เภสัชกร' : 'ผู้ป่วย'}${isVoiceTurn(m) ? ' (ถอดจากเสียง)' : ''}]: ${m.text}`;

  const chatText = chatHistory.map(renderTurn).join('\n');

  const counselingText = counselingHistory.length
    ? counselingHistory.map(renderTurn).join('\n')
    : '(ไม่มีการให้คำแนะนำ)';

  // โมเดล Live กิน "เสียง" ตรงๆ ส่วน transcript เป็น ASR อีกสายที่วิ่งขนานกันและเพี้ยนได้
  // (ชื่อยาผิด หรือทั้งประโยคกลายเป็นภาษาอื่น) → ผู้ป่วยตอบถูกทั้งที่ข้อความอ่านไม่รู้เรื่องได้
  // กฎชุดนี้จึงโผล่เฉพาะ session ที่ใช้เสียงจริง — session พิมพ์ล้วนได้ prompt เท่าเดิมทุกตัวอักษร
  const hasVoiceTurns = chatHistory.some(isVoiceTurn) || counselingHistory.some(isVoiceTurn);
  const voiceRules = hasVoiceTurns ? `
- บรรทัดที่กำกับ "(ถอดจากเสียง)" มาจากระบบถอดเสียงอัตโนมัติ อาจสะกดผิด ชื่อยาเพี้ยน หรือกลายเป็นภาษาอื่นทั้งประโยค
- **ผู้ป่วยได้ยินเสียงจริง ไม่ได้อ่านข้อความนี้** คำตอบของผู้ป่วยจึงเป็นหลักฐานว่าเภสัชกรถามอะไรไปจริงๆ — ถ้าบรรทัดเภสัชกรอ่านไม่ได้ความ แต่ผู้ป่วยตอบสอดคล้องกับคำถามใด ให้ถือว่าถามคำถามนั้นจริงและให้ earned ตามนั้น
- ชื่อยา/ศัพท์เทคนิคที่ออกเสียงใกล้เคียงของจริง ให้ตีความเป็นคำที่ถูกต้อง
- **ห้ามหัก earned เพราะ transcript สะกดผิด ผิดภาษา หรืออ่านไม่รู้เรื่อง** ให้ตัดสินจากเนื้อหาที่สื่อสารกันได้จริงเท่านั้น
- บรรทัดผู้ป่วยที่ลงท้ายด้วย "…" คือถูกเภสัชกรพูดแทรกกลางประโยค ไม่ใช่ผู้ป่วยพูดไม่จบเอง — ห้ามตีความว่าผู้ป่วยปิดบังข้อมูล
- แต่ถ้าไม่มีร่องรอยในคำตอบผู้ป่วยเลยว่าเภสัชกรถามประเด็นนั้น ให้ earned = 0 ตามปกติ ห้ามเดาเข้าข้าง` : '';

  // คำสั่งนี้โผล่เฉพาะเคสที่มี annotation — เคสอื่นได้ prompt เท่าเดิมทุกตัวอักษร
  const groundingRules = rubricHasAnnotations(rubric) ? `
- ข้อที่มี "เกณฑ์อ้างอิง" กำกับ: ให้ตัดสิน earned ตามเกณฑ์นั้นเป็นหลัก และอธิบายใน feedback ว่านักศึกษาทำได้ตรงหรือขาดตรงไหนเทียบกับเกณฑ์
- ห้ามแต่งเนื้อหาเชิงวิชาการเพิ่มเองนอกเหนือจาก "เกณฑ์อ้างอิง" ที่ให้ไว้` : '';

  return `คุณคือ "อาจารย์เภสัชกรผู้ประเมิน OSPE" ประเมินนักศึกษาเภสัชศาสตร์จาก transcript การให้บริการที่ร้านขายยาชุมชน

<Case_Info>
ผู้ป่วย: ${caseData.name} อายุ ${caseData.age} ปี เพศ${isFemale ? 'หญิง' : 'ชาย'}
อาการหลัก: ${caseData.chiefComplaint}
การวินิจฉัยที่ถูกต้อง: ${caseData.diagnosisAnswer}
${drugSummary}
</Case_Info>

<Checklist>
${checklistText}
</Checklist>

<Dispensed_Drugs>
${dispensedText}
</Dispensed_Drugs>

<History_Transcript>
${chatText}
</History_Transcript>

<Counseling_Transcript>
${counselingText}
</Counseling_Transcript>

วิธีประเมิน (สำคัญมาก):
- หน้าที่ของคุณคือ "ตัดสินรายข้อ" เท่านั้น — **ห้ามคิดคะแนนรวมเอง** ระบบจะคำนวณคะแนนจากน้ำหนักให้เอง
- แต่ละข้อใน <Checklist> ให้ค่า "earned":
    1   = นักศึกษาทำครบถ้วน/ถูกต้อง
    0.5 = ทำได้บางส่วน หรือถามแต่ไม่ครบ/ไม่ชัด
    0   = ไม่ได้ทำ หรือทำผิด
- ข้อ CRITICAL ที่เกี่ยวกับความปลอดภัย (แพ้ยา/ตั้งครรภ์) ถ้าไม่ถาม → earned = 0 เสมอ
- ข้อเลือกยา: ${drugRule}
- แต่ละข้อให้เขียน "note" (หลักฐานจาก transcript) ก่อน แล้วจึงตัดสิน "earned" ตามหลักฐานนั้น${voiceRules}${groundingRules}

ตอบเป็น JSON เท่านั้น ห้ามใส่ backtick หรือ markdown ใช้ "id" ตรงตามวงเล็บใน <Checklist>:
{
  "items": [{"id": "h1", "note": "หลักฐานสั้นๆ ไม่เกิน 15 คำ", "earned": 1}],
  "history_feedback": "การซักประวัติ",
  "diagnosis_feedback": "ระบุโรคและอธิบายได้ถูกต้องไหม",
  "drug_feedback": "เลือกยาและ regimen ถูกต้องไหม",
  "counseling_feedback": "การให้คำแนะนำ",
  "summary": "จุดเด่นและจุดที่ต้องพัฒนา ไม่เกิน 2 ประโยค"
}

หมายเหตุ:
- ต้องมี "items" ครบทุก id ที่อยู่ใน <Checklist> ห้ามข้าม
- feedback แต่ละช่องไม่เกิน 2 ประโยค บอกสิ่งที่ควรปรับและทำอย่างไร ไม่ต้องไล่รายการซ้ำกับ items เพราะผู้เรียนเห็นรายข้ออยู่แล้ว`;
}
