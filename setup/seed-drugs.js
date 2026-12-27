// ============================================================
//  seed-drugs.js
//  Seed รายการยาเข้า Firestore /drugs collection
//  ใช้ drugCode เป็น document ID เพื่อให้ idempotent (รันซ้ำได้)
//
//  วิธีใช้:
//    node seed-drugs.js
// ============================================================

const admin = require('firebase-admin');
const path  = require('path');
const fs    = require('fs');

const keyPath = path.join(__dirname, 'serviceAccountKey.json');
if (!fs.existsSync(keyPath)) {
  console.error('\n❌  ไม่พบ serviceAccountKey.json\n');
  process.exit(1);
}

admin.initializeApp({ credential: admin.credential.cert(require(keyPath)) });
const db = admin.firestore();

// ── Drug data (sync จาก js/drug-data.js) ─────────────────────
const DRUGS = [
  // ยาแก้ปวด / ลดไข้
  { drugCode: 'paracetamol_500',    name: 'Paracetamol',              strength: '500mg',     form: 'เม็ด',        category: 'ยาแก้ปวด/ลดไข้',           isOtc: true,  isActive: true },
  { drugCode: 'paracetamol_325',    name: 'Paracetamol',              strength: '325mg',     form: 'เม็ด',        category: 'ยาแก้ปวด/ลดไข้',           isOtc: true,  isActive: true },
  { drugCode: 'ibuprofen_200',      name: 'Ibuprofen',                strength: '200mg',     form: 'เม็ด',        category: 'ยาแก้ปวด/ลดไข้',           isOtc: true,  isActive: true },
  { drugCode: 'ibuprofen_400',      name: 'Ibuprofen',                strength: '400mg',     form: 'เม็ด',        category: 'ยาแก้ปวด/ลดไข้',           isOtc: true,  isActive: true },
  { drugCode: 'aspirin_300',        name: 'Aspirin',                  strength: '300mg',     form: 'เม็ด',        category: 'ยาแก้ปวด/ลดไข้',           isOtc: true,  isActive: true },
  { drugCode: 'naproxen_250',       name: 'Naproxen',                 strength: '250mg',     form: 'เม็ด',        category: 'ยาแก้ปวด/ลดไข้',           isOtc: true,  isActive: true },
  { drugCode: 'diclofenac_25',      name: 'Diclofenac',               strength: '25mg',      form: 'เม็ด',        category: 'ยาแก้ปวด/ลดไข้',           isOtc: false, isActive: true },

  // ยาแก้แพ้
  { drugCode: 'cpm_4',              name: 'Chlorpheniramine (CPM)',   strength: '4mg',       form: 'เม็ด',        category: 'ยาแก้แพ้',                  isOtc: true,  isActive: true },
  { drugCode: 'loratadine_10',      name: 'Loratadine',               strength: '10mg',      form: 'เม็ด',        category: 'ยาแก้แพ้',                  isOtc: true,  isActive: true },
  { drugCode: 'cetirizine_10',      name: 'Cetirizine',               strength: '10mg',      form: 'เม็ด',        category: 'ยาแก้แพ้',                  isOtc: true,  isActive: true },
  { drugCode: 'fexofenadine_120',   name: 'Fexofenadine',             strength: '120mg',     form: 'เม็ด',        category: 'ยาแก้แพ้',                  isOtc: true,  isActive: true },

  // ยาแก้หวัด / ละลายเสมหะ
  { drugCode: 'pseudoephedrine_60', name: 'Pseudoephedrine',          strength: '60mg',      form: 'เม็ด',        category: 'ยาแก้หวัด',                 isOtc: true,  isActive: true },
  { drugCode: 'bromhexine_8',       name: 'Bromhexine',               strength: '8mg',       form: 'เม็ด',        category: 'ยาแก้หวัด/ละลายเสมหะ',    isOtc: true,  isActive: true },
  { drugCode: 'guaifenesin_200',    name: 'Guaifenesin',              strength: '200mg',     form: 'เม็ด',        category: 'ยาแก้หวัด/ละลายเสมหะ',    isOtc: true,  isActive: true },
  { drugCode: 'dextromethorphan_15',name: 'Dextromethorphan',         strength: '15mg',      form: 'เม็ด',        category: 'ยาแก้ไอ',                   isOtc: true,  isActive: true },

  // ยาปฏิชีวนะ
  { drugCode: 'amoxicillin_500',    name: 'Amoxicillin',              strength: '500mg',     form: 'แคปซูล',      category: 'ยาปฏิชีวนะ',               isOtc: false, isActive: true },
  { drugCode: 'amoxicillin_250',    name: 'Amoxicillin',              strength: '250mg',     form: 'แคปซูล',      category: 'ยาปฏิชีวนะ',               isOtc: false, isActive: true },
  { drugCode: 'amoxiclav_625',      name: 'Amoxicillin/Clavulanate', strength: '625mg',     form: 'เม็ด',        category: 'ยาปฏิชีวนะ',               isOtc: false, isActive: true },
  { drugCode: 'azithromycin_250',   name: 'Azithromycin',             strength: '250mg',     form: 'เม็ด',        category: 'ยาปฏิชีวนะ',               isOtc: false, isActive: true },
  { drugCode: 'azithromycin_500',   name: 'Azithromycin',             strength: '500mg',     form: 'เม็ด',        category: 'ยาปฏิชีวนะ',               isOtc: false, isActive: true },
  { drugCode: 'cefalexin_500',      name: 'Cefalexin',                strength: '500mg',     form: 'แคปซูล',      category: 'ยาปฏิชีวนะ',               isOtc: false, isActive: true },
  { drugCode: 'clindamycin_300',    name: 'Clindamycin',              strength: '300mg',     form: 'แคปซูล',      category: 'ยาปฏิชีวนะ',               isOtc: false, isActive: true },
  { drugCode: 'clarithromycin_250', name: 'Clarithromycin',           strength: '250mg',     form: 'เม็ด',        category: 'ยาปฏิชีวนะ',               isOtc: false, isActive: true },
  { drugCode: 'doxycycline_100',    name: 'Doxycycline',              strength: '100mg',     form: 'แคปซูล',      category: 'ยาปฏิชีวนะ',               isOtc: false, isActive: true },
  { drugCode: 'norfloxacin_400',    name: 'Norfloxacin',              strength: '400mg',     form: 'เม็ด',        category: 'ยาปฏิชีวนะ',               isOtc: false, isActive: true },
  { drugCode: 'cotrimoxazole_480',  name: 'Cotrimoxazole (TMP-SMX)',  strength: '480mg',     form: 'เม็ด',        category: 'ยาปฏิชีวนะ',               isOtc: false, isActive: true },
  { drugCode: 'metronidazole_400',  name: 'Metronidazole',            strength: '400mg',     form: 'เม็ด',        category: 'ยาปฏิชีวนะ',               isOtc: false, isActive: true },
  { drugCode: 'tinidazole_500',     name: 'Tinidazole',               strength: '500mg',     form: 'เม็ด',        category: 'ยาปฏิชีวนะ',               isOtc: false, isActive: true },

  // ระบบทางเดินอาหาร
  { drugCode: 'omeprazole_20',      name: 'Omeprazole',               strength: '20mg',      form: 'แคปซูล',      category: 'ยากระเพาะ/กรดไหลย้อน',    isOtc: true,  isActive: true },
  { drugCode: 'ranitidine_150',     name: 'Ranitidine',               strength: '150mg',     form: 'เม็ด',        category: 'ยากระเพาะ/กรดไหลย้อน',    isOtc: true,  isActive: true },
  { drugCode: 'antacid',            name: 'Antacid (Mg+Al hydroxide)',strength: '500mg',     form: 'เม็ด/น้ำ',    category: 'ยากระเพาะ/กรดไหลย้อน',    isOtc: true,  isActive: true },
  { drugCode: 'domperidone_10',     name: 'Domperidone',              strength: '10mg',      form: 'เม็ด',        category: 'ยาแก้คลื่นไส้',            isOtc: false, isActive: true },
  { drugCode: 'metoclopramide_10',  name: 'Metoclopramide',           strength: '10mg',      form: 'เม็ด',        category: 'ยาแก้คลื่นไส้',            isOtc: false, isActive: true },
  { drugCode: 'loperamide_2',       name: 'Loperamide',               strength: '2mg',       form: 'แคปซูล',      category: 'ยาแก้ท้องเสีย',            isOtc: true,  isActive: true },
  { drugCode: 'ors',                name: 'ORS (เกลือแร่)',           strength: '-',         form: 'ผงละลายน้ำ',  category: 'ยาแก้ท้องเสีย',            isOtc: true,  isActive: true },
  { drugCode: 'bisacodyl_5',        name: 'Bisacodyl',                strength: '5mg',       form: 'เม็ด',        category: 'ยาระบาย',                   isOtc: true,  isActive: true },
  { drugCode: 'lactulose',          name: 'Lactulose',                strength: '3.35g/5ml', form: 'น้ำเชื่อม',   category: 'ยาระบาย',                   isOtc: true,  isActive: true },
  { drugCode: 'activated_charcoal', name: 'Activated Charcoal',       strength: '200mg',     form: 'เม็ด',        category: 'ยาแก้ท้องเสีย/ดูดซับสารพิษ', isOtc: true, isActive: true },

  // ยาแก้เจ็บคอ
  { drugCode: 'lozenges_benzocaine',name: 'Benzocaine Lozenges',      strength: '10mg',      form: 'เม็ดอม',      category: 'ยาแก้เจ็บคอ',              isOtc: true,  isActive: true },
  { drugCode: 'lozenges_antiseptic',name: 'Antiseptic Lozenges',      strength: '-',         form: 'เม็ดอม',      category: 'ยาแก้เจ็บคอ',              isOtc: true,  isActive: true },
  { drugCode: 'strepsils',          name: 'Strepsils',                strength: '-',         form: 'เม็ดอม',      category: 'ยาแก้เจ็บคอ',              isOtc: true,  isActive: true },

  // ยาทาภายนอก
  { drugCode: 'hydrocortisone_1pct',name: 'Hydrocortisone cream',     strength: '1%',        form: 'ครีม',        category: 'ยาทาผิวหนัง',              isOtc: true,  isActive: true },
  { drugCode: 'clotrimazole_1pct',  name: 'Clotrimazole cream',       strength: '1%',        form: 'ครีม',        category: 'ยาทาผิวหนัง',              isOtc: true,  isActive: true },
  { drugCode: 'mupirocin_2pct',     name: 'Mupirocin ointment',       strength: '2%',        form: 'ขี้ผึ้ง',     category: 'ยาทาผิวหนัง',              isOtc: false, isActive: true },
  { drugCode: 'diclofenac_gel',     name: 'Diclofenac gel',           strength: '1%',        form: 'เจล',         category: 'ยาทาแก้ปวด',               isOtc: true,  isActive: true },
  { drugCode: 'povidone_iodine',    name: 'Povidone-Iodine solution', strength: '10%',       form: 'น้ำยา',       category: 'ยาล้างแผล',                isOtc: true,  isActive: true },

  // วิตามิน
  { drugCode: 'vit_c_1000',         name: 'Vitamin C',                strength: '1000mg',    form: 'เม็ด',        category: 'วิตามิน',                   isOtc: true,  isActive: true },
  { drugCode: 'vit_c_500',          name: 'Vitamin C',                strength: '500mg',     form: 'เม็ด',        category: 'วิตามิน',                   isOtc: true,  isActive: true },
  { drugCode: 'zinc_10',            name: 'Zinc',                     strength: '10mg',      form: 'เม็ด',        category: 'วิตามิน',                   isOtc: true,  isActive: true },

  // ── ยาเพิ่มสำหรับเคสใหม่ 3 กลุ่มโรค (DRAFT — รอทีมตรวจ) ──
  { drugCode: 'sumatriptan_50',     name: 'Sumatriptan',              strength: '50mg',      form: 'เม็ด',        category: 'ยาแก้ไมเกรน',               isOtc: false, isActive: true },
  { drugCode: 'cefixime_400',       name: 'Cefixime',                 strength: '400mg',     form: 'แคปซูล',      category: 'ยาปฏิชีวนะ',                isOtc: false, isActive: true },
  { drugCode: 'fluticasone_nasal',  name: 'Fluticasone nasal spray',  strength: '27.5mcg',   form: 'สเปรย์พ่นจมูก', category: 'ยาพ่นจมูก/สเตียรอยด์',   isOtc: true,  isActive: true },
  // ── ยาเพิ่มสำหรับ 9 เคสจากเอกสาร 31 aug (DRAFT — รอทีมตรวจความแรง/รูปแบบ) ──
  { drugCode: 'naphazoline_nasal', name: 'Naphazoline nasal drop/spray', strength: '0.1%', form: 'สเปรย์พ่นจมูก', category: 'ยาลดน้ำมูก/หดหลอดเลือด', isOtc: true, isActive: true },
  { drugCode: 'levofloxacin_500', name: 'Levofloxacin', strength: '500mg', form: 'เม็ด', category: 'ยาปฏิชีวนะ', isOtc: false, isActive: true },
  { drugCode: 'ciprofloxacin_500', name: 'Ciprofloxacin', strength: '500mg', form: 'เม็ด', category: 'ยาปฏิชีวนะ', isOtc: false, isActive: true },
  { drugCode: 'nitrofurantoin_100', name: 'Nitrofurantoin', strength: '100mg', form: 'แคปซูล', category: 'ยาปฏิชีวนะ', isOtc: false, isActive: true },
  { drugCode: 'fosfomycin_3g', name: 'Fosfomycin trometamol', strength: '3g', form: 'ผงละลายน้ำ (ซอง)', category: 'ยาปฏิชีวนะ', isOtc: false, isActive: true },
  { drugCode: 'clotrimazole_vag_100', name: 'Clotrimazole vaginal tablet', strength: '100mg', form: 'ยาเหน็บช่องคลอด', category: 'ยาต้านเชื้อรา', isOtc: true, isActive: true },
  { drugCode: 'clotrimazole_vag_200', name: 'Clotrimazole vaginal tablet', strength: '200mg', form: 'ยาเหน็บช่องคลอด', category: 'ยาต้านเชื้อรา', isOtc: true, isActive: true },
  { drugCode: 'clotrimazole_vag_500', name: 'Clotrimazole vaginal tablet', strength: '500mg', form: 'ยาเหน็บช่องคลอด', category: 'ยาต้านเชื้อรา', isOtc: true, isActive: true },
  { drugCode: 'ergotamine_caffeine', name: 'Ergotamine/Caffeine', strength: '1mg/100mg', form: 'เม็ด', category: 'ยาแก้ไมเกรน', isOtc: false, isActive: true },
  { drugCode: 'oxymetazoline_nasal', name: 'Oxymetazoline', strength: '0.05%', form: 'สเปรย์พ่นจมูก', category: 'ยาแก้หวัด/คัดจมูก', isOtc: true, isActive: true },
  { drugCode: 'fluconazole_150', name: 'Fluconazole', strength: '150mg', form: 'แคปซูล', category: 'ยาต้านเชื้อรา', isOtc: false, isActive: true },
];

// ── Main ──────────────────────────────────────────────────────
async function main() {
  console.log('\n💊  PharmBot — Seed Drug Data');
  console.log(`   จำนวน: ${DRUGS.length} รายการ`);
  console.log('─'.repeat(50));

  const batch = db.batch();
  DRUGS.forEach(drug => {
    const ref = db.collection('drugs').doc(drug.drugCode);
    batch.set(ref, {
      ...drug,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
  });

  await batch.commit();

  console.log(`✅  Seed สำเร็จ ${DRUGS.length}/${DRUGS.length} รายการ`);
  console.log('   Firestore collection: /drugs\n');
  process.exit(0);
}

main().catch(e => {
  console.error('\n❌  Error:', e.message);
  process.exit(1);
});
