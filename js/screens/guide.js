// ============================================================
//  screens/guide.js — คู่มือสำหรับผู้เรียน
//    1) showWelcomeTour()  แนะนำการใช้งาน (เด้งเองครั้งแรก เปิดซ้ำได้จากหน้าหลัก)
//    2) showMicTest()      ทดสอบไมค์/ลำโพงก่อนเริ่มเคส — ไม่บันทึก ไม่ส่งเสียงออกนอกเครื่อง
//    3) #guide             วิธีซักประวัติทีละขั้น (เปิดเป็น modal จากหน้าเคสได้ด้วย)
//
//  ⛔ ห้ามแสดงคู่มือซักประวัติ "ระหว่าง" คุยกับผู้ป่วย — ผู้เรียนจะอ่านตามแทนการคิดเอง
//     หน้าเคสจึงมีปุ่มเปิดคู่มือเฉพาะก่อนกดเริ่มเคส (ดู .pre-start-tools ใน chat.js)
//  ⛔ ตัวอย่างคำถามใช้อาการ "ผื่นคันที่แขน" โดยตั้งใจ — ไม่อยู่ในเคสฝึกหรือเคสสอบ
//     ถ้าจะแก้ตัวอย่าง ห้ามใช้อาการของเคสในงานวิจัย
// ============================================================

const TOUR_KEY = 'pharmbot-tour-v1';

const HISTORY_STEPS = [
  { t: 'ยาใช้กับใคร',              why: 'คนที่มาซื้ออาจไม่ใช่คนที่ป่วย และอายุมีผลต่อการเลือกยา',
    ask: ['ซื้อยาให้ตัวเองหรือให้คนอื่นครับ/คะ', 'คนที่จะใช้ยาอายุเท่าไรครับ/คะ'] },
  { t: 'อาการหลัก',                 why: 'ให้ผู้ป่วยเล่าเองก่อน แล้วค่อยถามเจาะจง',
    ask: ['ช่วยเล่าอาการให้ฟังหน่อยครับ/ค่ะ', 'เป็นตรงไหน ลักษณะเป็นอย่างไร รบกวนชีวิตประจำวันแค่ไหน'] },
  { t: 'เป็นมานานแค่ไหน',          why: 'ช่วยแยกอาการเฉียบพลันกับเรื้อรัง และดูว่าแย่ลงหรือไม่',
    ask: ['เริ่มเป็นตั้งแต่เมื่อไรครับ/คะ', 'ตั้งแต่เป็นมา ดีขึ้น เท่าเดิม หรือแย่ลง'] },
  { t: 'อาการร่วมและสิ่งกระตุ้น',  why: 'ช่วยแยกโรคที่อาการคล้ายกัน',
    ask: ['มีอาการอื่นร่วมด้วยไหมครับ/คะ', 'มีอะไรที่ทำให้เป็นมากขึ้นหรือดีขึ้นไหม'] },
  { t: 'สัญญาณอันตราย', warn: true,  why: 'ถ้ามี อาจต้องส่งต่อแพทย์แทนการจ่ายยา ให้เลือกถามตามอาการของผู้ป่วย',
    ask: ['เช่น ผู้ป่วยผื่นคัน: มีหน้าหรือปากบวม หรือหายใจลำบากไหม'] },
  { t: 'ยาที่ใช้มาแล้ว',            why: 'เลี่ยงยาซ้ำ และรู้ว่าอะไรได้ผลหรือไม่ได้ผล',
    ask: ['ก่อนมาที่ร้าน ได้ใช้ยาหรือรักษาอะไรมาบ้างครับ/คะ', 'ใช้แล้วเป็นอย่างไรบ้าง'] },
  { t: 'โรคประจำตัวและยาประจำ',   why: 'บางโรคและบางยาทำให้ใช้ยาบางชนิดไม่ได้',
    ask: ['มีโรคประจำตัวไหมครับ/คะ', 'มียา อาหารเสริม หรือสมุนไพรที่ใช้ประจำไหม'] },
  { t: 'ประวัติแพ้ยา', warn: true,   why: 'ต้องถามทุกครั้งก่อนจ่ายยา ถ้าแพ้ ให้ถามชื่อยาและอาการที่เป็น',
    ask: ['เคยแพ้ยาอะไรไหมครับ/คะ', 'ตอนนั้นมีอาการอย่างไร'] },
  { t: 'ตั้งครรภ์หรือให้นมบุตร', warn: true, why: 'ถามเมื่อผู้ใช้ยาเป็นผู้หญิงวัยเจริญพันธุ์',
    ask: ['ตอนนี้ตั้งครรภ์ หรือให้นมบุตรอยู่ไหมครับ/คะ'] },
  { t: 'สรุปให้ผู้ป่วยฟัง',          why: 'ทวนว่าเข้าใจตรงกัน แล้วบอกว่าน่าจะเป็นอะไร และจะทำอะไรต่อ',
    ask: ['สรุปว่ามีผื่นคันที่แขนมา 2 วัน ไม่มีอาการอื่น ถูกต้องไหมครับ/คะ'] },
];

const COUNSEL_POINTS = [
  'ชื่อยา และใช้เพื่ออะไร',
  'วิธีใช้: ครั้งละเท่าไร วันละกี่ครั้ง ก่อนหรือหลังอาหาร นานกี่วัน',
  'ผลข้างเคียงและข้อควรระวัง',
  'การดูแลตัวเองระหว่างนี้',
  'อาการแบบไหนที่ต้องไปพบแพทย์',
];

// ── modal กลาง: Esc / คลิกฉากหลัง / [data-close] ปิดได้ และคืนโฟกัสให้ปุ่มเดิม ──
function _openGuideModal({ id, title, body, footer = '', onClose, maxWidth = 520 }) {
  document.getElementById(id)?.remove();
  const prev = document.activeElement;
  const el = document.createElement('div');
  el.id = id;
  el.className = 'modal-overlay';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-labelledby', `${id}-title`);
  el.innerHTML = `
    <div class="modal" style="max-width:${maxWidth}px;">
      <div class="modal-header">
        <h3 id="${id}-title">${title}</h3>
        <button class="btn btn-ghost btn-sm" data-close aria-label="ปิด">✕</button>
      </div>
      <div class="modal-body">${body}</div>
      <div class="modal-footer">${footer}</div>
    </div>`;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('hashchange', close);
    el.remove();
    onClose?.();
    if (prev?.isConnected) prev.focus();
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { close(); return; }
    if (e.key !== 'Tab') return;
    const f = [...el.querySelectorAll('button:not(:disabled), a[href], summary')].filter(x => x.offsetParent);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  el.addEventListener('click', e => { if (e.target === el || e.target.closest('[data-close]')) close(); });
  document.addEventListener('keydown', onKey);
  window.addEventListener('hashchange', close);
  document.body.appendChild(el);
  el.querySelector('.modal-footer button, [data-close]')?.focus();
  return { el, close };
}

// ── 1) แนะนำการใช้งาน ─────────────────────────────────────────
const TOUR_SLIDES = [
  { icon: '👋', t: 'ฝึกเป็นเภสัชกรร้านยา',
    html: `<p>คุณจะได้<b>พูดคุยด้วยเสียง</b>กับผู้ป่วยจำลอง (AI) เหมือนมีคนเดินเข้ามาในร้านจริง</p>
           <p>ผู้ป่วยจะบอกแค่อาการหลัก ที่เหลือคุณต้องถามเอง</p>` },
  { icon: '🧭', t: '1 เคส มี 4 ขั้น',
    html: `<ol class="tour-steps">
             <li><b>ซักประวัติ</b> คุยกับผู้ป่วยเพื่อหาว่าน่าจะเป็นอะไร</li>
             <li><b>จ่ายยา</b> เลือกยา หรือไม่จ่ายก็ได้ถ้าควรส่งต่อแพทย์</li>
             <li><b>ให้คำแนะนำ</b> อธิบายวิธีใช้ยาและการดูแลตัวเอง</li>
             <li><b>ประเมินผล</b> ดูคะแนนและสิ่งที่ควรปรับ</li>
           </ol>` },
  { icon: '⏱️', t: 'มีเวลา 5 นาที',
    html: `<p>เวลานับรวมขั้นที่ 1–3 และ<b>เริ่มนับเมื่อกด “เริ่มเคส”</b> เท่านั้น ก่อนหน้านั้นเตรียมตัวได้เต็มที่</p>
           <p>ผลประเมินใช้เพื่อฝึกเท่านั้น ไม่มีผลต่อผลการเรียน</p>` },
  { icon: '🎙️', t: 'เตรียมให้พร้อม',
    html: `<ul class="tour-steps">
             <li>อยู่ในที่เงียบ และใช้หูฟังถ้ามี</li>
             <li>กด<b>อนุญาตไมโครโฟน</b>เมื่อเบราว์เซอร์ถาม</li>
             <li>ห้ามบอกชื่อจริงหรือข้อมูลส่วนตัวของคุณระหว่างคุย</li>
           </ul>` },
];

function _tourKey() {
  return `${TOUR_KEY}:${getUserProfile()?.participantId || getCurrentUser()?.uid || ''}`;
}
function _tourSeen() {
  try { return !!localStorage.getItem(_tourKey()); } catch (_) { return true; }
}

function showWelcomeTour() {
  let i = 0;
  const { el, close } = _openGuideModal({
    id: 'tour-modal', title: 'แนะนำการใช้งาน', maxWidth: 460,
    body: '<div id="tour-body" aria-live="polite"></div>',
    footer: '<button class="btn btn-ghost btn-sm" id="tour-back"></button><button class="btn btn-primary" id="tour-next"></button>',
    onClose: () => { try { localStorage.setItem(_tourKey(), '1'); } catch (_) {} },
  });
  const back = el.querySelector('#tour-back');
  const next = el.querySelector('#tour-next');
  const draw = () => {
    const s = TOUR_SLIDES[i], last = i === TOUR_SLIDES.length - 1;
    el.querySelector('#tour-body').innerHTML = `
      <div class="tour-icon" aria-hidden="true">${s.icon}</div>
      <h3 class="text-center mb-1">${s.t}</h3>
      <div class="tour-text">${s.html}</div>
      <div class="tour-dots" role="img" aria-label="หน้า ${i + 1} จาก ${TOUR_SLIDES.length}">
        ${TOUR_SLIDES.map((_, n) => `<span class="${n === i ? 'on' : ''}"></span>`).join('')}
      </div>`;
    back.textContent = i === 0 ? 'ข้าม' : '← ย้อนกลับ';
    next.textContent = last ? '🎙️ ทดสอบไมค์' : 'ถัดไป →';
  };
  back.addEventListener('click', () => { if (i === 0) close(); else { i--; draw(); } });
  next.addEventListener('click', () => {
    if (i < TOUR_SLIDES.length - 1) { i++; draw(); return; }
    close();
    showMicTest();
  });
  draw();
  next.focus();
}

// เรียกจาก dashboard — ไม่เด้งทับจดหมายประกาศ (รอบหน้าค่อยขึ้น)
function maybeShowWelcomeTour() {
  if (_tourSeen() || document.querySelector('.modal-overlay')) return;
  showWelcomeTour();
}

// ── 2) ทดสอบไมค์ ──────────────────────────────────────────────
function _micErrorText(e) {
  if (!navigator.mediaDevices?.getUserMedia) return 'เบราว์เซอร์นี้ใช้ไมโครโฟนไม่ได้ กรุณาเปิดด้วย Chrome, Edge หรือ Safari (ถ้าเปิดจากในแอป LINE ให้เลือก “เปิดในเบราว์เซอร์”)';
  switch (e?.name) {
    case 'NotAllowedError':
      return 'เบราว์เซอร์ยังไม่ได้รับอนุญาตให้ใช้ไมโครโฟน กดไอคอนด้านซ้ายของแถบที่อยู่เว็บ เลือก “ไมโครโฟน” เป็นอนุญาต แล้วกดลองอีกครั้ง';
    case 'NotFoundError':
      return 'ไม่พบไมโครโฟน ลองเสียบหูฟังที่มีไมค์ แล้วกดลองอีกครั้ง';
    case 'NotReadableError':
      return 'ไมโครโฟนถูกโปรแกรมอื่นใช้อยู่ ลองปิดโปรแกรมประชุมหรือแท็บอื่น แล้วกดลองอีกครั้ง';
    default:
      return 'เปิดไมโครโฟนไม่สำเร็จ กรุณาลองอีกครั้ง';
  }
}

const MIC_OK_LEVEL = 0.045;   // RMS ที่ถือว่า "ได้ยินเสียงพูด"
const MIC_OK_TICKS = 12;      // ต้องดังพอรวม ~12 เฟรม กันเสียงเคาะครั้งเดียว

// opts.onContinue — มีเมื่อเรียกจากปุ่มเริ่มเคส: ให้ผู้เรียนไปต่อแบบพิมพ์ได้ ไม่ถูกกันไว้ที่นี่
function showMicTest(opts = {}) {
  let stream = null, ctx = null, raf = 0, closed = false, run = 0;

  const stop = () => {
    run++;
    cancelAnimationFrame(raf);
    stream?.getTracks().forEach(t => t.stop());
    stream = null;
    try { ctx?.close(); } catch (_) {}
    ctx = null;
  };

  const { el, close } = _openGuideModal({
    id: 'mic-modal', title: 'ทดสอบไมค์', maxWidth: 460,
    body: `
      <p class="mb-2">ลองพูดว่า <b class="mic-phrase">“สวัสดี วันนี้มีอะไรให้ช่วยไหม”</b> แล้วดูว่าแถบขยับ</p>
      <div class="mic-meter" aria-hidden="true"><span id="mic-level"></span></div>
      <div id="mic-status" class="mic-status" role="status"></div>
      <button class="btn btn-ghost btn-sm mt-2" id="mic-speaker">🔊 ลองฟังเสียงจากลำโพง</button>
      <p class="text-xs mt-2">ใช้ทดสอบเท่านั้น ไม่มีการบันทึกหรือส่งเสียงออกจากเครื่องคุณ</p>`,
    footer: `
      ${opts.onContinue ? '<button class="btn btn-ghost btn-sm" id="mic-continue">เริ่มเคสแบบพิมพ์</button>' : ''}
      <button class="btn btn-ghost btn-sm" id="mic-retry">ลองอีกครั้ง</button>
      <button class="btn btn-primary" id="mic-done">เสร็จแล้ว</button>`,
    onClose: () => { closed = true; stop(); },
  });

  const level  = el.querySelector('#mic-level');
  const status = el.querySelector('#mic-status');
  const say = (msg, cls = '') => { status.textContent = msg; status.className = `mic-status ${cls}`; };

  async function start() {
    stop();
    const mine = run;
    level.style.width = '0%';
    say('กำลังขอใช้ไมโครโฟน…');
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (closed || mine !== run) { s.getTracks().forEach(t => t.stop()); return; }
      stream = s;
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      await ctx.resume().catch(() => {});
      if (closed || mine !== run) return;
      const an = ctx.createAnalyser();
      an.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Uint8Array(an.fftSize);
      const began = performance.now();
      let loud = 0, ok = false, hinted = false;
      say('🎙️ ไมค์เปิดแล้ว ลองพูดได้เลย');
      const tick = () => {
        if (closed || mine !== run) return;
        an.getByteTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += ((v - 128) / 128) ** 2;
        const rms = Math.sqrt(sum / buf.length);
        level.style.width = `${Math.min(100, Math.round(rms * 450))}%`;
        if (rms > MIC_OK_LEVEL) loud++;
        if (!ok && loud >= MIC_OK_TICKS) { ok = true; say('✅ ได้ยินเสียงคุณแล้ว ไมค์พร้อมใช้งาน', 'ok'); }
        else if (!ok && !hinted && performance.now() - began > 7000) {
          hinted = true;
          say('ยังไม่ได้ยินเสียง ลองพูดดังขึ้น หรือเช็กว่าไม่ได้ปิดเสียงไมค์ไว้', 'bad');
        }
        raf = requestAnimationFrame(tick);
      };
      tick();
    } catch (e) {
      if (!closed && mine === run) say('⚠️ ' + _micErrorText(e), 'bad');
    }
  }

  el.querySelector('#mic-retry').addEventListener('click', start);
  el.querySelector('#mic-done').addEventListener('click', close);
  el.querySelector('#mic-continue')?.addEventListener('click', () => { close(); opts.onContinue(); });
  el.querySelector('#mic-speaker').addEventListener('click', () => {
    try {
      const a = new (window.AudioContext || window.webkitAudioContext)();
      [523, 659, 784].forEach((f, n) => {
        const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + n * 0.22;
        o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.2, t + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
        o.connect(g).connect(a.destination);
        o.start(t); o.stop(t + 0.22);
      });
      setTimeout(() => a.close().catch(() => {}), 1200);
    } catch (_) {}
  });
  el.querySelector('#mic-done').focus();
  start();
}

// true = เบราว์เซอร์ปฏิเสธไมค์ไว้แน่ๆ · เบราว์เซอร์ที่ตอบไม่ได้ถือว่าไม่ถูกบล็อก (ปล่อยให้เริ่มตามปกติ)
async function isMicBlocked() {
  if (!navigator.mediaDevices?.getUserMedia) return true;
  try { return (await navigator.permissions.query({ name: 'microphone' })).state === 'denied'; }
  catch (_) { return false; }
}

// ── 3) วิธีซักประวัติ ──────────────────────────────────────────
function historyGuideHtml() {
  return `
    <div class="guide-tips">
      <div>💬 <b>เริ่มกว้าง แล้วค่อยเจาะ</b> ให้ผู้ป่วยเล่าก่อน</div>
      <div>☝️ <b>ถามทีละเรื่อง</b> ผู้ป่วยจะตอบได้ครบกว่า</div>
      <div>🗣️ <b>ใช้คำง่ายๆ</b> เลี่ยงศัพท์แพทย์</div>
    </div>
    <ol class="guide-steps">
      ${HISTORY_STEPS.map((s, i) => `
        <li class="guide-step${s.warn ? ' warn' : ''}">
          <span class="guide-num" aria-hidden="true">${i + 1}</span>
          <div>
            <div class="guide-title">${s.t}${s.warn ? ' <span class="guide-flag">ความปลอดภัย</span>' : ''}</div>
            <div class="guide-why">${s.why}</div>
            ${s.ask.map(a => `<div class="guide-ask">“${a}”</div>`).join('')}
          </div>
        </li>`).join('')}
    </ol>
    <h3 class="mt-2 mb-1">ตอนให้คำแนะนำ อย่าลืม</h3>
    <ul class="guide-counsel">${COUNSEL_POINTS.map(p => `<li>${p}</li>`).join('')}</ul>
    <p class="text-sm mt-2">ลำดับนี้เป็นแนวทาง ปรับตามคำตอบของผู้ป่วยได้ ระหว่างทำเคสจะเปิดดูไม่ได้ จึงควรอ่านให้เข้าใจก่อนเริ่ม</p>`;
}

function showHistoryGuide() {
  _openGuideModal({
    id: 'guide-modal', title: '📖 วิธีซักประวัติ', maxWidth: 680,
    body: historyGuideHtml(),
    footer: '<button class="btn btn-primary" data-close>เข้าใจแล้ว</button>',
  });
}

function renderGuide(container) {
  const pid = getUserProfile()?.participantId || getCurrentUser()?.email?.split('@')[0].toUpperCase();
  container.innerHTML = `
    ${renderNavbar(pid)}
    <div class="container fade-in" style="max-width:720px;">
      <div class="flex items-center gap-2 mb-3">
        <button class="btn btn-ghost btn-sm" id="back-btn">← กลับ</button>
        <div>
          <h2>วิธีซักประวัติ</h2>
          <p class="text-sm">10 ขั้น พร้อมตัวอย่างคำถาม</p>
        </div>
      </div>
      <div class="card mb-3">${historyGuideHtml()}</div>
      <div class="flex gap-2 mb-3" style="justify-content:center;flex-wrap:wrap;">
        <button class="btn btn-ghost" id="guide-tour">🧭 ดูวิธีใช้งานเว็บ</button>
        <button class="btn btn-primary" id="guide-start">🩺 เริ่มฝึก</button>
      </div>
    </div>`;
  document.getElementById('back-btn').addEventListener('click', () => Router.go('dashboard'));
  document.getElementById('guide-tour').addEventListener('click', showWelcomeTour);
  document.getElementById('guide-start').addEventListener('click', () => Router.go('dashboard'));
}
