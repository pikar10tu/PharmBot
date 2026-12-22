// ============================================================
//  screens/chat.js — 4-step session flow
//  Step 1: History Taking → Step 2: Drug Dispensing →
//  Step 3: Counseling → Step 4: OSPE Evaluation
// ============================================================

// Module-level state (reset on each renderChat call)
let _caseData          = null;
let _session           = null;
let _step              = 1;
let _chatHistory       = [];   // [{role:'user'|'model', text}]
let _counselingHistory = [];
let _dispensedDrugs    = [];
let _aiTyping          = false;
let _ttsEnabled        = false;
let _recognition       = null;   // push-to-talk SpeechRecognition (text mode)
let _voiceRecognition  = null;   // continuous SpeechRecognition (voice tab mode)
let _voiceMode         = false;  // true = voice tab active
let _voicePanelStep    = 0;      // which panel is in voice mode (1 or 3)
let _liveClient        = null;   // GeminiLiveClient instance (Live API voice mode)
let _liveMode          = false;  // true = Live API active, false = Web Speech fallback
let _liveConnecting    = false;  // true while awaiting Live API connect (prevents double-connect)
let _isRandomCase      = false;  // true = entered via random case — hide case title

// ── โหมดเสียงล้วน ────────────────────────────────────────────
// true  = โหมดพิมพ์หายจาก UI ปกติ เหลือเป็นโหมดฉุกเฉินที่โผล่เองเมื่อเสียงล้ม
// false = กลับไปเป็นแอปแบบเดิมทุกประการ (ทางถอยที่ไม่ต้อง revert commit)
// ⚠️ ต้อง freeze ค่านี้ก่อนเก็บข้อมูลจริง ห้ามแก้กลางการทดลอง
const VOICE_ONLY = true;

let _emergencyText = false;   // true = ลงถึง L2 แล้ว ห้ามกลับไปเป็นเสียงอีกทั้งเซสชัน
let _voiceLevel = 'L0';   // ระดับปัจจุบันของบันไดสำรอง (ดู js/voice-ladder.js)
// panelStep ที่ถูกเปิดโหมดพิมพ์ฉุกเฉินไปแล้วจริง — _emergencyText เป็น flag ระดับเซสชัน
// แต่การเปิด UI เป็นรายพาเนล ถ้าใช้แค่ _emergencyText คุมความ idempotent พาเนลที่ 2
// (Step 3) จะไม่มีวันถูกเปิดเพราะพาเนล 1 เปิดไปแล้ว ทำให้เสียงค้างที่ "กำลังเชื่อมต่อ…"
let _emergencyRevealedPanels = new Set();

// Capture channel of the current turn, stored as `via` on every history entry.
// Research-relevant: only user turns are transcribed, and Live API transcription is
// markedly more accurate on Thai medical vocabulary than Web Speech. Without this
// field a session's transcript quality is unknowable after the fact.
//   'live'      — Gemini Live inputTranscription (voice tab, Live API connected)
//   'webspeech' — browser SpeechRecognition (voice tab, Live API unavailable)
//   'text'      — typed by the student, no transcription involved
function _turnVia() {
  if (!_voiceMode) return 'text';
  return _liveMode ? 'live' : 'webspeech';
}
let _caseStarted       = false;  // true after student presses "เริ่มเคส" button
let _charMode          = localStorage.getItem('pharmbot-char') !== 'false'; // แสดงรูปผู้ป่วยเป็นค่าเริ่มต้น (ปิดเองได้)
let _micWarned         = false;  // เตือนเรื่องไมค์ถูกบล็อกไปแล้วในเคสนี้
let _charImgIdle       = 'img/patient-female-idle.png';  // resolved per session based on gender+age
let _charImgSpeak      = 'img/patient-female-speak.png';
let _charAnimTimer     = null;   // interval that swaps idle/speak img to animate the mouth

// ── Session countdown timer (OSPE-style time limit) ──────────────
const SESSION_TIME_LIMIT_SEC = 5 * 60;   // 5:00 — covers Steps 1–3 (not evaluation)
const TIMER_WARNING_SEC      = 30;        // blink/warn in the final 30 s
let _timerInterval     = null;            // setInterval handle
let _timerRemaining    = SESSION_TIME_LIMIT_SEC;
let _timerExpired      = false;           // true once time is up (guards double-fire)

// ── Refresh guard ────────────────────────────────────────────────
// Native beforeunload prompt to catch accidental F5 / tab-close during a
// live session. Browsers can't be silently blocked — this only warns.
let _refreshGuardActive = false;
function _beforeUnloadHandler(e) {
  if (!_refreshGuardActive) return;
  // Only warn while the chat screen is actually mounted — prevents a stale
  // guard from firing after the user navigated away via the navbar.
  if (!document.getElementById('session-timer')) return;
  e.preventDefault();
  e.returnValue = '';   // required for Chrome to show the prompt
  return '';
}
function _disableRefreshGuard() { _refreshGuardActive = false; }

const _synth = window.speechSynthesis || null;

// ── Entry Point ────────────────────────────────────────────────

async function renderChat(container, params = {}) {
  const { caseId } = params;
  const user    = getCurrentUser();
  const profile = getUserProfile();
  const pid     = profile?.participantId || user?.email?.split('@')[0].toUpperCase();

  if (!caseId) { Router.go('groups'); return; }

  // Reset all state
  _recognition?.stop();
  _synth?.cancel();
  try { _voiceRecognition?.abort(); } catch (_) {}
  geminiTTSStop();
  _caseData = null; _session = null; _step = 1;
  _chatHistory = []; _counselingHistory = []; _dispensedDrugs = [];
  _aiTyping = false; _ttsEnabled = false; _recognition = null;
  _voiceRecognition = null; _voiceMode = false; _voicePanelStep = 0;
  if (_liveClient) { try { _liveClient.disconnect(); } catch (_) {} _liveClient = null; }
  _liveMode = false; _liveConnecting = false;
  _isRandomCase  = !!params.random;
  _caseStarted   = false;
  _micWarned     = false;
  _emergencyText = false;
  _voiceLevel    = 'L0';
  _emergencyRevealedPanels = new Set();
  _stopSessionTimer();
  _timerRemaining = SESSION_TIME_LIMIT_SEC;
  _timerExpired   = false;
  // Refresh guard: ensure a single listener, inactive until the session exists
  window.removeEventListener('beforeunload', _beforeUnloadHandler);
  window.addEventListener('beforeunload', _beforeUnloadHandler);
  _refreshGuardActive = false;

  container.innerHTML = `
    ${renderNavbar(pid)}
    <div class="container fade-in" style="max-width:720px;">
      <div class="text-center p-3"><span class="spinner"></span> กำลังโหลดเคส…</div>
    </div>`;

  try {
    const rawCase = await getCaseById(caseId);
    if (!rawCase) { Router.go('groups'); return; }

    _caseData = randomizePatientData(rawCase);
    // เลือกรูปตัวละครตาม gender + ช่วงอายุ (senior เมื่ออายุ ≥ 60 ให้ตรงกับ getSpeechStyle)
    const _g      = _caseData.gender === 'male' ? 'male' : 'female';
    const _senior = (Number(_caseData.age) || 0) >= 60 ? '-senior' : '';
    _charImgIdle  = `img/patient-${_g}${_senior}-idle.png`;
    _charImgSpeak = `img/patient-${_g}${_senior}-speak.png`;
    // Preload the speaking frame so the first mouth swap doesn't flicker
    new Image().src = _charImgSpeak;

    // Rate-limit double-check before consuming a slot (admin is exempt)
    const isAdmin = profile?.role === 'admin';
    if (!isAdmin) {
      const count = await getTodaySessionCount(user.uid);
      if (isOverDailyLimit(count)) {
        container.innerHTML = `
          ${renderNavbar(pid)}
          <div class="container fade-in" style="max-width:720px;">
            <div class="alert alert-warning">⚠️ คุณใช้ครบ ${DAILY_SESSION_LIMIT} ครั้งสำหรับวันนี้แล้ว สามารถกลับมาฝึกใหม่ได้พรุ่งนี้</div>
            <button class="btn btn-ghost btn-sm mt-2" onclick="Router.go('dashboard')">← กลับหน้าหลัก</button>
          </div>`;
        return;
      }
    }

    // ⚠️ ไม่สร้าง session ตรงนี้ — ย้ายไปตอนกด "🟢 เริ่มเคส" (ดู start-case-btn)
    // เปิดเคสมาดูแล้วถอยออกต้องไม่เสียโควต้า และต้องไม่ทิ้ง doc เปล่าไว้ใน /sessions
    // refresh guard ก็เปิดตอนนั้นเช่นกัน — ยังไม่เริ่มก็ยังไม่มีอะไรให้เตือน
    _renderChatUI(container, pid);
    await _initConversation();

  } catch (e) {
    container.innerHTML = `
      ${renderNavbar(pid)}
      <div class="container fade-in" style="max-width:720px;">
        <div class="alert alert-error">โหลดเคสล้มเหลว: ${escapeHtmlBr(e.message)}</div>
        <button class="btn btn-ghost btn-sm mt-2" onclick="Router.go('groups')">← กลับ</button>
      </div>`;
  }
}

// ── Render UI ─────────────────────────────────────────────────

function _renderChatUI(container, pid) {
  const c = _caseData;
  container.innerHTML = `
    ${renderNavbar(pid)}
    <div class="container fade-in" style="max-width:720px;">

      <!-- Case info bar -->
      <div class="flex items-center gap-1 mb-2 case-bar">
        ${_isRandomCase ? '' : `<span class="font-bold">${escapeHtmlBr(c.title || c.id)}</span>`}
        <span class="difficulty-badge difficulty-${c.difficulty || 'easy'}">${diffLabel(c.difficulty)}</span>
        <span class="text-dim text-sm case-who">${c.gender === 'male' ? 'ชาย' : 'หญิง'} ${c.age} ปี${c.occupation ? ' · ' + escapeHtmlBr(c.occupation) : ''}</span>
        <span class="session-timer" id="session-timer" style="margin-left:auto;" title="เวลาทำเคส (เริ่มนับเมื่อกดเริ่มเคส)">⏱ 5:00</span>
        <button class="btn btn-ghost btn-sm" id="quit-btn" aria-label="ยุติเคส" style="color:var(--error,#ef4444);">✕<span class="quit-label"> ยุติเคส</span></button>
      </div>

      <!-- Stepper -->
      <div class="stepper mb-3">
        <div class="step active" id="step-1"><div class="step-circle">1</div><div class="step-label">ซักประวัติ</div></div>
        <div class="step-line" id="line-1"></div>
        <div class="step" id="step-2"><div class="step-circle">2</div><div class="step-label">จ่ายยา</div></div>
        <div class="step-line" id="line-2"></div>
        <div class="step" id="step-3"><div class="step-circle">3</div><div class="step-label">ให้คำแนะนำ</div></div>
        <div class="step-line" id="line-3"></div>
        <div class="step" id="step-4"><div class="step-circle">4</div><div class="step-label">ประเมินผล</div></div>
      </div>

      <!-- ═══ Panel 1: History Taking ═══ -->
      <div id="panel-1" class="session-panel">

        <!-- Conversation transcript (compact, scrollable) -->
        <div class="transcript-wrap${VOICE_ONLY ? ' hidden' : ''}">
          <div class="chat-messages" id="chat-messages"></div>
        </div>

        <!-- Voice Stage — hero section (voice mode, visible by default) -->
        <div id="voice-input-row-1" class="voice-stage pre-start${_charMode ? ' char-active' : ''}">
          <div class="patient-orb" id="patient-orb-1"${_charMode ? ' style="display:none"' : ''}>
            <div class="orb-ring"></div>
            <div class="orb-avatar">${c.gender === 'male' ? '🧑' : '👩'}</div>
          </div>
          <img src="${_charImgIdle}" id="patient-char-1"
               class="patient-char${_charMode ? '' : ' hidden'}" alt="ผู้ป่วย" />
          <div class="char-info-overlay">
            <div class="orb-name">${escapeHtmlBr(c.name || 'ผู้ป่วย')}</div>
            <div class="voice-waveform" id="waveform-1">
              <span></span><span></span><span></span><span></span><span></span>
              <span></span><span></span><span></span><span></span>
            </div>
            <div class="voice-status-text" id="voice-status-1">พร้อมเริ่มการสนทนา</div>
          </div>
          <div class="alert alert-warning pii-warning" id="pii-warning-1" role="note">⚠️ ${escapeHtml(PII_WARNING)}</div>
          <button class="btn btn-success" id="start-case-btn" style="margin-top:0.75rem;font-size:1rem;padding:0.55rem 1.6rem;position:relative;z-index:2;">🟢 เริ่มเคส</button>
          <div class="pre-start-tools" id="pre-start-tools">
            <button class="btn btn-ghost btn-sm" id="open-guide-btn">📖 ทบทวนวิธีซักประวัติ</button>
            <button class="btn btn-ghost btn-sm" id="open-mic-btn">🎙️ ทดสอบไมค์</button>
          </div>
          <div class="voice-subtitle" id="voice-subtitle-1" style="position:relative;z-index:2;"></div>
          <div class="voice-notice" id="voice-notice-1" style="position:relative;z-index:2;"></div>
        </div>

        <!-- Text input row (text mode — hidden by default) -->
        <div id="text-input-row-1" class="chat-input-row hidden">
          <input class="input chat-input" id="chat-input" type="text"
            placeholder="พิมพ์ข้อความ…" autocomplete="off" />
          <button class="btn-mic" id="mic-btn" title="Push to Talk">🎤</button>
          <button class="btn btn-primary btn-sm" id="send-btn">ส่ง</button>
        </div>

        <!-- Footer bar — โผล่หลังกดเริ่มเคส ก่อนหน้านั้นมีปุ่มเดียวที่ต้องกด -->
        <div class="session-footer hidden" id="session-footer-1">
          ${VOICE_ONLY ? '' : `
          <div class="mode-switcher">
            <button class="mode-btn active" id="tab-voice-1" onclick="_switchMode(1,'voice')">🎙️ เสียง</button>
            <button class="mode-btn" id="tab-text-1" onclick="_switchMode(1,'text')">💬 ข้อความ</button>
          </div>`}
          ${VOICE_ONLY ? '' : `
          <label class="tts-check" id="tts-label" style="display:none;">
            <input type="checkbox" id="tts-toggle" /> อ่านเสียง
          </label>`}
          <button class="btn btn-ghost btn-sm" id="char-toggle-btn" title="แสดงหรือซ่อนรูปผู้ป่วย" style="font-size:0.8rem;padding:0.35rem 0.7rem;">${_charMode ? '🎭 ซ่อนรูป' : '🎭 แสดงรูป'}</button>
          <button class="btn btn-success btn-sm" id="done-history-btn">💊 เลือกและจ่ายยา →</button>
        </div>
      </div>

      <!-- ═══ Panel 2: Drug Dispensing ═══ -->
      <div id="panel-2" class="hidden">
        <div class="card mb-2">
          <h3 class="mb-2">💊 เลือกยาที่จะจ่ายให้ผู้ป่วย</h3>
          <div id="dispensed-chips" class="dispensed-list mb-2"></div>
          <button class="btn btn-primary btn-sm" id="open-modal-btn">+ เลือก / แก้ไขยา</button>
        </div>
        <div class="flex gap-2" style="justify-content:flex-end;flex-wrap:wrap;">
          <button class="btn btn-success" id="confirm-drugs-btn">ยืนยันยา → ให้คำแนะนำ</button>
        </div>
      </div>

      <!-- ═══ Panel 3: Counseling ═══ -->
      <div id="panel-3" class="session-panel hidden">
        <div id="dispensed-summary" class="alert alert-info text-sm"></div>

        <!-- Conversation transcript -->
        <div class="transcript-wrap${VOICE_ONLY ? ' hidden' : ''}">
          <div class="chat-messages" id="counsel-messages"></div>
        </div>

        <!-- Voice Stage -->
        <div id="voice-input-row-3" class="voice-stage${_charMode ? ' char-active' : ''}">
          <div class="patient-orb" id="patient-orb-3"${_charMode ? ' style="display:none"' : ''}>
            <div class="orb-ring"></div>
            <div class="orb-avatar">${c.gender === 'male' ? '🧑' : '👩'}</div>
          </div>
          <img src="${_charImgIdle}" id="patient-char-3"
               class="patient-char${_charMode ? '' : ' hidden'}" alt="ผู้ป่วย" />
          <div class="char-info-overlay">
            <div class="orb-name">${escapeHtmlBr(c.name || 'ผู้ป่วย')}</div>
            <div class="voice-waveform" id="waveform-3">
              <span></span><span></span><span></span><span></span><span></span>
              <span></span><span></span><span></span><span></span>
            </div>
            <div class="voice-status-text" id="voice-status-3">⏳ กำลังเชื่อมต่อ…</div>
          </div>
          <div class="pii-reminder" role="note">🔒 ${escapeHtml(PII_WARNING)}</div>
          <div class="voice-subtitle" id="voice-subtitle-3" style="position:relative;z-index:2;"></div>
          <div class="voice-notice" id="voice-notice-3" style="position:relative;z-index:2;"></div>
        </div>

        <!-- Text input row (hidden by default) -->
        <div id="text-input-row-3" class="chat-input-row hidden">
          <input class="input chat-input" id="counsel-input" type="text"
            placeholder="อธิบายยาและคำแนะนำให้ผู้ป่วย…" autocomplete="off" />
          <button class="btn-mic" id="mic-btn-3" title="Push to Talk">🎤</button>
          <button class="btn btn-primary btn-sm" id="send-counsel-btn">ส่ง</button>
        </div>

        <!-- Footer bar -->
        <div class="session-footer">
          ${VOICE_ONLY ? '' : `
          <div class="mode-switcher">
            <button class="mode-btn active" id="tab-voice-3" onclick="_switchMode(3,'voice')">🎙️ เสียง</button>
            <button class="mode-btn" id="tab-text-3" onclick="_switchMode(3,'text')">💬 ข้อความ</button>
          </div>`}
          <button class="btn btn-success btn-sm" id="done-counsel-btn">✅ จบการให้บริการ →</button>
        </div>
      </div>

      <!-- ═══ Panel 4: Evaluating ═══ -->
      <div id="panel-4" class="hidden">
        <div class="card text-center p-3" id="eval-card">
          <div style="font-size:2.5rem;">📊</div>
          <h3 class="mt-1">กำลังประเมินผล…</h3>
          <p class="text-dim text-sm mt-1">AI อาจารย์กำลังวิเคราะห์บทสนทนาและการจ่ายยา กรุณารอสักครู่</p>
          <div class="mt-2"><span class="spinner"></span></div>
        </div>
      </div>

    </div>`;

  _attachEvents();
}

// ── Stepper ────────────────────────────────────────────────────

function _updateStepper() {
  for (let i = 1; i <= 4; i++) {
    const el = document.getElementById(`step-${i}`);
    if (el) el.className = 'step' + (i < _step ? ' done' : i === _step ? ' active' : '');
  }
  for (let i = 1; i <= 3; i++) {
    const ln = document.getElementById(`line-${i}`);
    if (ln) ln.className = 'step-line' + (_step > i ? ' done' : '');
  }
  for (let i = 1; i <= 4; i++) {
    const panel = document.getElementById(`panel-${i}`);
    if (panel) panel.className = i === _step ? '' : 'hidden';
  }
}

// ── Event Wiring ───────────────────────────────────────────────

function _attachEvents() {
  // Step 1
  document.getElementById('send-btn')?.addEventListener('click', _sendChat);
  document.getElementById('chat-input')?.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); _sendChat(); }
  });
  document.getElementById('mic-btn')?.addEventListener('click',
    () => _toggleVoice('chat-input', 'mic-btn'));
  document.getElementById('tts-toggle')?.addEventListener('change',
    e => { _ttsEnabled = e.target.checked; });
  document.getElementById('done-history-btn')?.addEventListener('click', _goStep2);

  // Character avatar toggle
  document.getElementById('char-toggle-btn')?.addEventListener('click', () => {
    _charMode = !_charMode;
    localStorage.setItem('pharmbot-char', _charMode);
    const btn = document.getElementById('char-toggle-btn');
    if (btn) btn.textContent = _charMode ? '🎭 ซ่อนรูป' : '🎭 แสดงรูป';
    for (const s of [1, 3]) {
      const orb   = document.getElementById(`patient-orb-${s}`);
      const img   = document.getElementById(`patient-char-${s}`);
      const stage = document.getElementById(`voice-input-row-${s}`);
      if (orb)   orb.style.display = _charMode ? 'none' : '';
      if (img)   img.classList.toggle('hidden', !_charMode);
      if (stage) stage.classList.toggle('char-active', _charMode);
    }
    if (!_charMode) _stopCharAnim(_voicePanelStep || 1);
  });

  document.getElementById('open-guide-btn')?.addEventListener('click', showHistoryGuide);
  document.getElementById('open-mic-btn')?.addEventListener('click', () => showMicTest());

  // Start case button (Step 1 voice stage)
  // จุดเดียวที่สร้าง session — โควต้าถูกใช้เมื่อนักศึกษาตั้งใจเริ่มจริงเท่านั้น
  document.getElementById('start-case-btn')?.addEventListener('click', async () => {
    if (_caseStarted) return;                    // กันกดรัว
    const btn = document.getElementById('start-case-btn');
    if (btn?.disabled) return;
    // ไมค์ถูกบล็อกไว้ = เริ่มไปก็หลุดเป็นโหมดพิมพ์และเสียโควต้า — เตือนครั้งเดียวก่อนสร้าง session
    if (!_micWarned) {
      if (btn) btn.disabled = true;
      const blocked = await isMicBlocked();
      if (btn) btn.disabled = false;
      if (!btn?.isConnected || _caseStarted) return;
      if (blocked) {
        _micWarned = true;
        showMicTest({ onContinue: () => btn.click() });
        return;
      }
    }
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> กำลังเริ่ม…'; }

    const restoreBtn = () => {
      if (!btn) return;
      btn.disabled  = false;
      btn.innerHTML = '🟢 เริ่มเคส';
    };

    try {
      const user    = getCurrentUser();
      const profile = getUserProfile();

      // เช็คโควต้าอีกรอบ ณ วินาทีที่เริ่มจริง — กันเปิดค้างหลายแท็บแล้วกดพร้อมกัน
      if (profile?.role !== 'admin') {
        const count = await getTodaySessionCount(user.uid);
        if (isOverDailyLimit(count)) {
          _notify(1, `⚠️ คุณใช้ครบ ${DAILY_SESSION_LIMIT} ครั้งสำหรับวันนี้แล้ว สามารถกลับมาฝึกใหม่ได้พรุ่งนี้`);
          restoreBtn();
          return;
        }
      }

      _session = await createSession(user.uid, _caseData);
    } catch (e) {
      _notify(1, `⚠️ เริ่มเคสไม่สำเร็จ: ${e.message} — กรุณาลองใหม่`);
      restoreBtn();
      return;
    }

    // สร้าง session สำเร็จแล้วค่อยเริ่มจับเวลา — latency ของเน็ตจะได้ไม่กินเวลาทำเคส
    _caseStarted        = true;
    _refreshGuardActive = true;   // warn on accidental refresh from here on
    btn?.classList.add('hidden');
    document.getElementById('pii-warning-1')?.classList.add('hidden');
    document.getElementById('pre-start-tools')?.classList.add('hidden');
    document.getElementById('voice-input-row-1')?.classList.remove('pre-start');
    document.getElementById('session-footer-1')?.classList.remove('hidden');
    // ฉากเปิดอ่านไปแล้วก่อนเริ่ม — คืนพื้นที่ให้รูปผู้ป่วยและข้อความแจ้งเตือนจริง
    const scene = document.getElementById('voice-notice-1');
    if (scene?.textContent.startsWith('📍')) scene.textContent = '';
    _startSessionTimer();
    _startVoice(1).catch(e => console.warn('start voice:', e.message));
  });

  // Quit session (any step)
  document.getElementById('quit-btn')?.addEventListener('click', _quitSession);

  // Step 2
  document.getElementById('open-modal-btn')?.addEventListener('click', () => {
    openDrugsModal(_dispensedDrugs, drugs => {
      _dispensedDrugs = drugs;
      _renderChips();
    });
  });
  document.getElementById('confirm-drugs-btn')?.addEventListener('click', _goStep3);

  // Step 3
  document.getElementById('send-counsel-btn')?.addEventListener('click', _sendCounseling);
  document.getElementById('counsel-input')?.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); _sendCounseling(); }
  });
  document.getElementById('mic-btn-3')?.addEventListener('click',
    () => _toggleVoice('counsel-input', 'mic-btn-3'));
  document.getElementById('done-counsel-btn')?.addEventListener('click', _goStep4);
}

// ── Voice Mode (Web Speech STT + Gemini TTS) ──────────────────

async function _switchMode(panelStep, mode) {
  // โหมดเสียงล้วน: ห้ามสลับเป็นโหมดพิมพ์ด้วยมือ เข้าได้ทางเดียวคือ _revealEmergencyText
  if (VOICE_ONLY && mode === 'text') return;
  const textTab  = document.getElementById(`tab-text-${panelStep}`);
  const voiceTab = document.getElementById(`tab-voice-${panelStep}`);
  const textRow  = document.getElementById(`text-input-row-${panelStep}`);
  const voiceRow = document.getElementById(`voice-input-row-${panelStep}`);
  const ttsLabel = document.getElementById('tts-label'); // panel 1 only

  if (mode === 'voice') {
    textTab?.classList.remove('active');
    voiceTab?.classList.add('active');
    textRow?.classList.add('hidden');
    voiceRow?.classList.remove('hidden');
    if (ttsLabel) ttsLabel.style.display = 'none';
    // Don't connect until student presses เริ่มเคส (Step 1 only)
    if (panelStep === 1 && !_caseStarted) {
      document.getElementById('start-case-btn')?.classList.remove('hidden');
      return;
    }
    _startVoice(panelStep).catch(e => console.warn('_startVoice error:', e.message));
  } else {
    voiceTab?.classList.remove('active');
    textTab?.classList.add('active');
    voiceRow?.classList.add('hidden');
    textRow?.classList.remove('hidden');
    if (ttsLabel) ttsLabel.style.display = 'flex';
    _stopVoice();
  }
}

// เปิดโหมดพิมพ์ฉุกเฉิน — ทางเดียวที่ผู้เรียนจะได้พิมพ์เมื่อ VOICE_ONLY
// เรียกเมื่อบันไดสำรองลงถึง L2 แล้วเท่านั้น
function _revealEmergencyText(panelStep, reason) {
  // idempotent ต่อ "พาเนลนี้" เท่านั้น — ไม่ใช่ต่อเซสชัน เพราะ Step 1 กับ Step 3
  // เป็นคนละ DOM panel กันคนละแผงจริง เปิดพาเนล 1 แล้วไม่ได้แปลว่าพาเนล 3 เปิดไปด้วย
  if (_emergencyRevealedPanels.has(panelStep)) return;
  _emergencyRevealedPanels.add(panelStep);
  _emergencyText = true;
  _stopVoice();

  const panel = document.getElementById(`panel-${panelStep}`);
  panel?.querySelector('.transcript-wrap')?.classList.remove('hidden');
  document.getElementById(`text-input-row-${panelStep}`)?.classList.remove('hidden');
  document.getElementById(`voice-input-row-${panelStep}`)?.classList.add('hidden');

  // Same two things _switchMode(panelStep,'text') used to do — only matter when
  // VOICE_ONLY is rolled back to false, the one case where the mode switcher and
  // the TTS checkbox actually exist in the DOM. No-ops (optional chaining) otherwise.
  document.getElementById(`tab-voice-${panelStep}`)?.classList.remove('active');
  document.getElementById(`tab-text-${panelStep}`)?.classList.add('active');
  const ttsLabel = document.getElementById('tts-label'); // panel 1 only
  if (ttsLabel) ttsLabel.style.display = 'flex';

  _notify(panelStep, '⚠️ ระบบเสียงใช้งานไม่ได้ กรุณาพิมพ์คุยกับผู้ป่วยแทน — ผลการฝึกยังบันทึกตามปกติ');
  console.warn('voice ladder → L2:', reason);
}

// ประตูเดียวสำหรับ "เสียงมีปัญหา" — ตัดสินระดับถัดไป ลงมือ แล้วบันทึกไว้ให้ทีม
function _degrade(panelStep, failureKind) {
  const next = nextVoiceLevel(_voiceLevel, failureKind);
  if (next === _voiceLevel) return next;   // ชั่วคราว ไม่ต้องทำอะไร
  _voiceLevel = next;

  if (_session?.id) {
    markSessionDegraded(_session.id, next, failureKind).catch(() => {});
  }
  if (next === 'L2') _revealEmergencyText(panelStep, failureKind);
  return next;
}

async function _startVoice(panelStep) {
  // เซสชันนี้ลงถึง L2 ไปแล้ว (จากพาเนลก่อนหน้า) — ห้าม retry Live/Web Speech ซ้ำ
  // ไม่งั้นจะติดค้างที่ "กำลังเชื่อมต่อ…" (ถ้าล้มซ้ำ) หรือฟื้นเสียงกลับมาโดยไม่ตั้งใจ
  // (ถ้าสาเหตุเดิมใช้ไม่ได้กับพาเนลนี้ เช่น mic-denied เฉพาะพาเนล 1) ซึ่งขัดกับกติกา
  // "ลงได้อย่างเดียว ไม่ขึ้น" — แค่เปิดโหมดพิมพ์ฉุกเฉินให้พาเนลนี้แล้วจบ
  if (VOICE_ONLY && _emergencyText) {
    _revealEmergencyText(panelStep, 'already-degraded');
    return;
  }

  const msgId  = panelStep === 1 ? 'chat-messages' : 'counsel-messages';
  const apiKey = getGeminiKey();

  // Clean up any previous instances
  try { _voiceRecognition?.abort(); } catch (_) {}
  if (_liveClient) { try { _liveClient.disconnect(); } catch (_) {} _liveClient = null; }
  geminiTTSStop();

  _voiceMode      = true;
  _voicePanelStep = panelStep;
  _liveMode       = false;
  _setVoiceStatus(panelStep, '⏳ กำลังเชื่อมต่อ…', false);

  // ── Try Gemini Live API first ──────────────────────────────
  // Gate on _voiceLevel still being L0: a session already degraded to L1 in an
  // earlier panel must not re-attempt Live here — gemini-live.js's setup timeout is
  // 20s of the student's 300s budget, and a successful reconnect would silently
  // restore L0 while /sessions.degraded still says L1 ("ลงได้อย่างเดียว" would break).
  if (apiKey && !_liveConnecting && _voiceLevel === 'L0') {
    _liveConnecting = true;
    const sysPrompt = panelStep === 1
      ? buildSystemPrompt(_caseData, true)
      : buildCounselingPrompt(_caseData, _dispensedDrugs, true);
    const voiceName = _caseData?.gender === 'male' ? 'Puck' : 'Aoede';
    const client    = new GeminiLiveClient();
    client.audioEnabled = false;
    let _pharmacistSpoke = false;

    client.onStateChange = (state) => {
      if (!_voiceMode || _voicePanelStep !== panelStep) return;
      const labels = {
        connecting:    '⏳ กำลังเชื่อมต่อ…',
        ready:         '🎙️ พร้อมแล้ว — เภสัชกรพูดได้เลยครับ',
        'ai-speaking': '🔊 ผู้ป่วยกำลังพูด…',
        listening:     '🎙️ กำลังฟัง…',
        disconnected:  '🔌 ยกเลิกการเชื่อมต่อ',
      };
      _setVoiceStatus(panelStep, labels[state] || state, state === 'ai-speaking');
      const wv = document.getElementById(`waveform-${panelStep}`);
      if (wv) {
        wv.classList.toggle('wave-ai',     state === 'ai-speaking');
        wv.classList.toggle('wave-active', state === 'listening' || state === 'ready');
      }
      const orb   = document.getElementById(`patient-orb-${panelStep}`);
      const stage = document.getElementById(`voice-input-row-${panelStep}`);
      if (orb) {
        orb.classList.toggle('orb-speaking', state === 'ai-speaking');
        orb.classList.toggle('orb-ready',    state === 'listening' || state === 'ready');
      }
      if (stage) stage.classList.toggle('stage-active', state === 'ai-speaking');
      // Character animation
      if (state === 'ai-speaking') _startCharAnim(panelStep);
      else _stopCharAnim(panelStep);
      // Clear subtitle when AI stops streaming
      if (state !== 'ai-speaking') {
        const sub = document.getElementById(`voice-subtitle-${panelStep}`);
        if (sub) sub.textContent = '';
      }
    };

    // Unmute the patient as soon as the pharmacist starts speaking — must not wait
    // for the full utterance, or the patient's first reply would be swallowed.
    client.onUserSpeechStart = () => {
      if (!_pharmacistSpoke) {
        _pharmacistSpoke = true;
        client.audioEnabled = true;
      }
    };

    client.onUserTranscript = (text) => {
      if (!_voiceMode) return;
      // Gemini Live's inputTranscription is the single source of truth for the
      // pharmacist's speech (accurate for Thai medical vocabulary) — used for
      // both display and evaluation.
      const displayText = (text || '').trim();
      if (!displayText) return;
      const hist = panelStep === 1 ? _chatHistory : _counselingHistory;
      hist.push({ role: 'user', text: displayText, via: 'live' });
      _addMsg(msgId, 'user', displayText);
      // Persist here too — the patient may never reply after this (timer expiry,
      // quit, dropped connection), and /sessions is the permanent research record.
      if (panelStep === 1) updateSessionChat(_session.id, _chatHistory).catch(() => {});
      else                 updateSessionCounseling(_session.id, _counselingHistory).catch(() => {});
    };

    client.onPartialModelTranscript = (chunk) => {
      if (!_pharmacistSpoke || !_voiceMode || _voicePanelStep !== panelStep) return;
      const el = document.getElementById(`voice-subtitle-${panelStep}`);
      if (el) el.textContent += chunk;
    };

    client.onModelTranscript = (text, meta) => {
      if (!_pharmacistSpoke || !text || !_voiceMode) return;
      const sub = document.getElementById(`voice-subtitle-${panelStep}`);
      if (sub) sub.textContent = '';
      // Barge-in: the patient was cut off mid-sentence. Keep what the student heard —
      // the '…' marks the truncation for both the student and the Step 4 evaluator.
      const finalText = meta?.interrupted ? `${text}…` : text;
      const hist = panelStep === 1 ? _chatHistory : _counselingHistory;
      hist.push({ role: 'model', text: finalText, via: 'live', ...(meta?.interrupted && { interrupted: true }) });
      _addMsg(msgId, 'model', finalText);
      if (panelStep === 1) updateSessionChat(_session.id, _chatHistory).catch(() => {});
      else                 updateSessionCounseling(_session.id, _counselingHistory).catch(() => {});
    };

    client.onError = (errMsg) => {
      if (!_liveMode || !_voiceMode || _voicePanelStep !== panelStep) return;
      console.warn('GeminiLive error, falling back to Web Speech:', errMsg);
      _notify(panelStep, '⚠️ ระบบเสียงขัดข้อง กำลังสลับไปโหมดสำรอง');
      try { _liveClient?.disconnect(); } catch (_) {}
      _liveClient = null;
      _liveMode   = false;
      if (_degrade(panelStep, 'live-runtime-error') === 'L1') _startVoiceWebSpeech(panelStep);
    };

    try {
      await client.connect(apiKey, sysPrompt, voiceName);
      await client.startMic();
      _liveConnecting = false;
      if (!_voiceMode || _voicePanelStep !== panelStep) { client.disconnect(); return; }
      _liveClient = client;
      _liveMode   = true;
      return;
    } catch (e) {
      _liveConnecting = false;
      console.warn('GeminiLive connect failed:', e.message);
      try { client.disconnect(); } catch (_) {}
      if (!_voiceMode || _voicePanelStep !== panelStep) return; // already switched off
      // ไมค์ถูกปฏิเสธ = Web Speech ก็ใช้ไมค์ตัวเดียวกัน ลองไปก็ล้มซ้ำ
      const kind = /ไมโครโฟน/.test(e.message) ? 'mic-denied' : 'live-connect-failed';
      _notify(panelStep, kind === 'mic-denied'
        ? '⚠️ ไม่สามารถเข้าถึงไมโครโฟนได้ กรุณาอนุญาตสิทธิ์ไมโครโฟนแล้วลองใหม่'
        : '⚠️ เชื่อมต่อระบบเสียงไม่ได้ กำลังสลับไปโหมดสำรอง');
      if (_degrade(panelStep, kind) === 'L2') return;
    }
  }

  // ── Fallback: Web Speech STT + Gemini TTS ─────────────────
  if (_voiceMode && _voicePanelStep === panelStep) _startVoiceWebSpeech(panelStep);
}

function _startVoiceWebSpeech(panelStep) {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;

  if (!SpeechRec) {
    _notify(panelStep, '⚠️ เบราว์เซอร์นี้ไม่รองรับการรู้จำเสียง กรุณาใช้ Chrome หรือ Edge');
    _degrade(panelStep, 'no-speech-api');
    return;
  }

  _setVoiceStatus(panelStep, '🎙️ กำลังฟัง…', false);

  _voiceRecognition = new SpeechRec();
  _voiceRecognition.lang            = 'th-TH';
  _voiceRecognition.continuous      = true;
  _voiceRecognition.interimResults  = false;
  _voiceRecognition.maxAlternatives = 1;

  _voiceRecognition.onresult = (e) => {
    const text = e.results[e.results.length - 1][0].transcript.trim();
    if (!text || _aiTyping) return;

    const inputId = panelStep === 1 ? 'chat-input' : 'counsel-input';
    const inp = document.getElementById(inputId);
    if (inp) inp.value = text;

    if (panelStep === 1) _sendChat();
    else                 _sendCounseling();
  };

  _voiceRecognition.onerror = (e) => {
    if (e.error === 'no-speech') return; // ปกติ — onend จะ restart ให้
    console.warn('SpeechRecognition error:', e.error);
    if (e.error === 'not-allowed' || e.error === 'audio-capture') {
      _degrade(panelStep, 'speech-not-allowed');
      return;
    }
    if (_voiceMode) _setVoiceStatus(panelStep, `⚠️ ไม่สามารถรับเสียงได้ (${e.error})`, false);
  };

  _voiceRecognition.onend = () => {
    // Auto-restart unless AI is processing or voice mode was turned off
    if (_voiceMode && !_liveMode && !_aiTyping) {
      try { _voiceRecognition.start(); } catch (_) {}
    }
  };

  try {
    _voiceRecognition.start();
  } catch (e) {
    _notify(panelStep, `⚠️ ไม่สามารถเริ่มรับเสียงได้: ${e.message}`);
    _degrade(panelStep, 'speech-not-allowed');
  }
}

function _stopVoice() {
  _stopCharAnim(_voicePanelStep || 1);
  // Teardown _liveClient BEFORE flipping _voiceMode off — GeminiLiveClient.disconnect()
  // calls _flushUserTranscript() to emit any trailing utterance still buffered by VAD
  // (see comment at gemini-live.js's disconnect()), and onUserTranscript's `if (!_voiceMode)
  // return;` gate would silently discard it if _voiceMode were already false here.
  if (_liveClient) { try { _liveClient.interruptPlayback(); _liveClient.disconnect(); } catch (_) {} _liveClient = null; }
  _voiceMode      = false;
  _voicePanelStep = 0;
  _liveMode       = false;
  _liveConnecting = false;
  try { _voiceRecognition?.abort(); } catch (_) {}
  _voiceRecognition = null;
  geminiTTSStop();
}

function _startCharAnim(panelStep) {
  if (!_charMode) return;
  const img = document.getElementById(`patient-char-${panelStep}`);
  if (!img) return;
  img.classList.add('char-speaking');
  // Animate the mouth by alternating the idle/speak frames while the patient talks
  if (_charAnimTimer) clearInterval(_charAnimTimer);
  let open = false;
  img.src = _charImgSpeak;
  _charAnimTimer = setInterval(() => {
    open = !open;
    img.src = open ? _charImgSpeak : _charImgIdle;
  }, 160);
}

function _stopCharAnim(panelStep) {
  if (_charAnimTimer) { clearInterval(_charAnimTimer); _charAnimTimer = null; }
  const img = document.getElementById(`patient-char-${panelStep}`);
  if (img) {
    img.classList.remove('char-speaking');
    img.src = _charImgIdle;   // settle on a closed mouth
  }
}

function _quitSession() {
  // ยังไม่กดเริ่มเคส = ยังไม่มี session ใน Firestore = ยังไม่เสียโควต้า อย่าไปขู่เขา
  const msg = _session
    ? 'ยุติเคสนี้และกลับหน้าหลักใช่ไหม?\n\nเซสชันนี้จะนับเป็น 1 ครั้งในโควต้าวันนี้'
    : 'ออกจากเคสนี้ใช่ไหม?\n\nยังไม่ได้เริ่ม จึงยังไม่นับโควต้า';
  if (!confirm(msg)) return;
  _disableRefreshGuard();
  _stopSessionTimer();
  _stopVoice();
  _synth?.cancel();
  Router.go('dashboard');
}

function _setVoiceStatus(panelStep, text, animate) {
  const el = document.getElementById(`voice-status-${panelStep}`);
  if (el) el.textContent = text;
  const wv = document.getElementById(`waveform-${panelStep}`);
  if (wv) wv.classList.toggle('wave-active', animate);
}

// แจ้งผู้ใช้แบบค้างจนกว่าจะมีข้อความใหม่
// ห้ามใช้ _setVoiceStatus แทน — onStateChange เขียนทับมันตลอดเวลา ข้อความจะหายใน 2-3 วินาที
function _notify(panelStep, msg) {
  const el = document.getElementById(`voice-notice-${panelStep}`);
  if (el) el.textContent = msg;
  // เขียนต่อ DOM ไว้ด้วย (เหมือน _addMsg ทุกครั้ง) — แต่นี่คือ DOM node ของหน้านักศึกษาเอง
  // เท่านั้น ไม่ได้ push เข้า _chatHistory/_counselingHistory และไม่ persist ไป /sessions
  // ห้ามเข้าใจว่าทีมจะเห็นข้อความนี้ผ่าน transcript viewer — มันหายไปถ้า refresh
  // สัญญาณการลดระดับที่ทีมใช้ติดตามจริงคือ markSessionDegraded() ซึ่งเขียน /sessions.degraded
  // NOTIFY-EXEMPT: this is _notify()'s own call — the mechanism every other site routes through
  _addMsg(panelStep === 1 ? 'chat-messages' : 'counsel-messages', 'system', msg);
}

// ── Session Timer ──────────────────────────────────────────────

function _startSessionTimer() {
  if (_timerInterval) return;            // already running
  _timerRemaining = SESSION_TIME_LIMIT_SEC;
  _timerExpired   = false;
  _renderTimer();
  _timerInterval = setInterval(() => {
    _timerRemaining--;
    _renderTimer();
    if (_timerRemaining <= 0) _onTimeUp();
  }, 1000);
}

function _stopSessionTimer() {
  if (_timerInterval) { clearInterval(_timerInterval); _timerInterval = null; }
}

function _renderTimer() {
  const el = document.getElementById('session-timer');
  if (!el) return;
  const r = Math.max(0, _timerRemaining);
  const m = Math.floor(r / 60);
  const s = r % 60;
  el.textContent = `⏱ ${m}:${String(s).padStart(2, '0')}`;
  el.classList.toggle('timer-warning', r > 0 && r <= TIMER_WARNING_SEC);
  el.classList.toggle('timer-expired', r <= 0);
}

// Time's up: lock Steps 1–3, leave only the "ประเมินผล" action available.
function _onTimeUp() {
  if (_timerExpired) return;
  _timerExpired = true;
  _stopSessionTimer();
  _renderTimer();
  if (_step >= 4) return;                // evaluation already started — nothing to lock

  _stopVoice();
  _synth?.cancel();

  // Disable every input/button inside the working panels (Steps 1–3)
  ['panel-1', 'panel-2', 'panel-3'].forEach(pid => {
    document.getElementById(pid)
      ?.querySelectorAll('input, button, textarea')
      .forEach(el => { el.disabled = true; });
  });

  _showTimeUpBanner();
}

function _showTimeUpBanner() {
  if (document.getElementById('timeup-banner')) return;
  const host = document.querySelector('.container.fade-in');
  if (!host) { _goStep4(); return; }     // fallback — go straight to evaluation
  const banner = document.createElement('div');
  banner.id = 'timeup-banner';
  banner.className = 'timeup-banner';
  banner.innerHTML = `
    <div class="timeup-text">⏰ หมดเวลาทำเคสแล้ว — ดำเนินการต่อได้เฉพาะการประเมินผล</div>
    <button class="btn btn-primary" id="timeup-eval-btn">📊 ประเมินผล →</button>`;
  host.insertBefore(banner, host.firstChild);
  document.getElementById('timeup-eval-btn')?.addEventListener('click', () => {
    banner.remove();
    _goStep4();
  });
}

// ── Step 1: History Taking ─────────────────────────────────────

async function _initConversation() {
  // ฉากเปิดสร้างอัตโนมัติจากเพศ/อายุ/อาชีพ/โทน (เคสเดิมที่มี sceneDesc ก็ยังใช้ได้)
  const scene = _caseData.sceneDesc || buildSceneDesc(_caseData);
  if (scene) {
    _addMsg('chat-messages', 'system', `📍 ${scene}`);   // NOTIFY-EXEMPT: informational not failure/required-action, and VOICE_ONLY branch below already surfaces it visibly in #voice-notice-1
    // VOICE_ONLY hides the transcript, so before เริ่มเคส is pressed there is nothing
    // else on screen to tell the student who they just walked in on — surface it in
    // the voice-notice slot too, which IS visible at that point.
    if (VOICE_ONLY) {
      const el = document.getElementById('voice-notice-1');
      if (el) el.textContent = `📍 ${scene}`;
    }
  }
  // Wait for student to press เริ่มเคส — do not auto-connect
}

async function _sendChat() {
  if (!_caseStarted) {
    // NOTIFY-EXEMPT: unreachable under VOICE_ONLY — #text-input-row-1 (the only way to
    // reach _sendChat) stays hidden until _caseStarted is true, so this guard can only
    // fire when VOICE_ONLY is false, where .chat-messages is never hidden in the first place
    _addMsg('chat-messages', 'system', '⚠️ กรุณากดปุ่ม "🟢 เริ่มเคส" ก่อนเริ่มสนทนา');
    return;
  }
  if (_aiTyping) return;
  const input = document.getElementById('chat-input');
  const text  = (input?.value || '').trim();
  if (!text) return;

  input.value = '';
  _chatHistory.push({ role: 'user', text, via: _turnVia() });
  _addMsg('chat-messages', 'user', text);
  _lockInput(true, 'chat-input', 'send-btn');
  _showTyping('chat-messages'); // also sets _aiTyping = true

  // Web Speech voice mode: stop recognition AFTER _aiTyping = true (prevents onend restart)
  if (_voiceMode && !_liveMode) {
    try { _voiceRecognition?.stop(); } catch (_) {}
    _setVoiceStatus(1, '⏳ กำลังคิด…', false);
  }

  try {
    const hist     = _toApiHistory(_chatHistory.slice(0, -1));
    const chatOpts = _voiceMode ? { maxOutputTokens: 150, historyTurns: 8 } : {};
    const reply    = await geminiChat(buildSystemPrompt(_caseData), hist, text, chatOpts);
    _hideTyping('chat-messages');
    _chatHistory.push({ role: 'model', text: reply, via: _turnVia() });
    _addMsg('chat-messages', 'model', reply);

    // L1: ฟองแชทถูกซ่อน ถ้าไม่ป้อนซับไตเติลผู้เรียนจะไม่เห็นอะไรเลย
    // ที่ L2 ไม่ต้อง เพราะฟองแชทถูกเปิดกลับมาแล้ว
    if (VOICE_ONLY && !_emergencyText) {
      const sub = document.getElementById('voice-subtitle-1');
      if (sub) sub.textContent = reply;
    }

    if (_voiceMode && !_liveMode) {
      // Web Speech mode: play Gemini TTS, then recognition will restart via finally
      const waveform = document.getElementById('waveform-1');
      _setVoiceStatus(1, '🔊 ผู้ป่วยกำลังพูด…', false);
      waveform?.classList.add('wave-ai');
      waveform?.classList.remove('wave-active');
      const voiceName = getVoiceForGender(_caseData?.gender);
      _startCharAnim(1);
      await geminiTTS(reply, voiceName).catch(err => {
        console.warn('TTS error:', err.message);
        _setVoiceStatus(1, '⚠️ เล่นเสียงไม่ได้ — ดูข้อความด้านบน', false);
      });
      _stopCharAnim(1);
      waveform?.classList.remove('wave-ai');
    } else if (_ttsEnabled) {
      _speak(reply);
    }

    updateSessionChat(_session.id, _chatHistory).catch(() => {});
  } catch (e) {
    _hideTyping('chat-messages');
    _notify(1, `⚠️ ${e.message}`);
  } finally {
    _aiTyping = false;
    _lockInput(false, 'chat-input', 'send-btn');
    // Web Speech voice mode: restart recognition now that AI is done
    if (_voiceMode && !_liveMode) {
      _setVoiceStatus(1, '🎙️ กำลังฟัง…', false);
      try { _voiceRecognition?.start(); } catch (_) {}
    }
  }
}

function _goStep2() {
  // ไม่มี session = ยังไม่ได้กดเริ่มเคส — เดิมข้ามไป Step 2 ได้เลยทั้งที่ยังไม่ได้ซักประวัติ
  // (และ Step 2/3 เรียก updateSession*(_session.id) ซึ่งจะพังถ้า _session ยังเป็น null)
  if (!_caseStarted || !_session) {
    _notify(1, '⚠️ กรุณากดปุ่ม "🟢 เริ่มเคส" และซักประวัติก่อนไปขั้นจ่ายยา');
    return;
  }
  _stopVoice(); // stop voice mode if active
  _step = 2;
  _updateStepper();
  _renderChips();
}

// ── Step 2: Drug Dispensing ────────────────────────────────────

function _renderChips() {
  const cont = document.getElementById('dispensed-chips');
  if (!cont) return;
  if (!_dispensedDrugs.length) {
    cont.innerHTML = '<span class="text-dim text-sm">ยังไม่ได้เลือกยา</span>';
    return;
  }
  cont.innerHTML = _dispensedDrugs.map((d, i) => `
    <span class="dispensed-chip">
      ${escapeHtmlBr(d.name)} ${escapeHtmlBr(d.strength)}
      <button class="chip-rm" data-idx="${i}">×</button>
    </span>`).join('');
  cont.querySelectorAll('.chip-rm').forEach(btn => {
    btn.addEventListener('click', () => {
      _dispensedDrugs.splice(+btn.dataset.idx, 1);
      _renderChips();
    });
  });
}

async function _goStep3() {
  if (_dispensedDrugs.length === 0) {
    if (!confirm('ยังไม่ได้เลือกยาเลย\nต้องการดำเนินการต่อโดยไม่จ่ายยาหรือไม่? (เช่น กรณีต้องส่งต่อแพทย์)')) return;
  }
  _step = 3;
  _updateStepper();
  updateSessionDrugs(_session.id, _dispensedDrugs).catch(() => {});

  const sumEl = document.getElementById('dispensed-summary');
  if (sumEl) {
    sumEl.innerHTML = _dispensedDrugs.length
      ? `💊 ยาที่จ่าย: <strong>${_dispensedDrugs.map(d => `${escapeHtmlBr(d.name)} ${escapeHtmlBr(d.strength)}`).join(', ')}</strong>`
      : '⚠️ ยังไม่ได้จ่ายยา — คะแนนยาจะถูกหัก';
  }

  await _initCounseling();
}

// ── Step 3: Counseling ─────────────────────────────────────────

async function _initCounseling() {
  _startVoice(3).catch(e => console.warn('auto voice step3:', e.message));
}

async function _sendCounseling() {
  if (_aiTyping) return;
  const input = document.getElementById('counsel-input');
  const text  = (input?.value || '').trim();
  if (!text) return;

  input.value = '';
  _counselingHistory.push({ role: 'user', text, via: _turnVia() });
  _addMsg('counsel-messages', 'user', text);
  _lockInput(true, 'counsel-input', 'send-counsel-btn');
  _showTyping('counsel-messages'); // also sets _aiTyping = true

  // Web Speech voice mode: stop recognition AFTER _aiTyping = true (prevents onend restart)
  if (_voiceMode && !_liveMode) {
    try { _voiceRecognition?.stop(); } catch (_) {}
    _setVoiceStatus(3, '⏳ กำลังคิด…', false);
  }

  try {
    const sysPrompt   = buildCounselingPrompt(_caseData, _dispensedDrugs);
    const hist        = _toApiHistory(_counselingHistory.slice(0, -1));
    const counselOpts = _voiceMode ? { maxOutputTokens: 150, historyTurns: 8 } : {};
    const reply       = await geminiChat(sysPrompt, hist, text, counselOpts);
    _hideTyping('counsel-messages');
    _counselingHistory.push({ role: 'model', text: reply, via: _turnVia() });
    _addMsg('counsel-messages', 'model', reply);

    // L1: ฟองแชทถูกซ่อน ถ้าไม่ป้อนซับไตเติลผู้เรียนจะไม่เห็นอะไรเลย
    // ที่ L2 ไม่ต้อง เพราะฟองแชทถูกเปิดกลับมาแล้ว
    if (VOICE_ONLY && !_emergencyText) {
      const sub = document.getElementById('voice-subtitle-3');
      if (sub) sub.textContent = reply;
    }

    if (_voiceMode && !_liveMode) {
      // Web Speech mode: play Gemini TTS, then recognition will restart via finally
      const waveform = document.getElementById('waveform-3');
      _setVoiceStatus(3, '🔊 ผู้ป่วยกำลังพูด…', false);
      waveform?.classList.add('wave-ai');
      waveform?.classList.remove('wave-active');
      const voiceName = getVoiceForGender(_caseData?.gender);
      _startCharAnim(3);
      await geminiTTS(reply, voiceName).catch(err => {
        console.warn('TTS error:', err.message);
        _setVoiceStatus(3, '⚠️ เล่นเสียงไม่ได้ — ดูข้อความด้านบน', false);
      });
      _stopCharAnim(3);
      waveform?.classList.remove('wave-ai');
    } else if (_ttsEnabled) {
      _speak(reply);
    }

    updateSessionCounseling(_session.id, _counselingHistory).catch(() => {});
  } catch (e) {
    _hideTyping('counsel-messages');
    _notify(3, `⚠️ ${e.message}`);
  } finally {
    _aiTyping = false;
    _lockInput(false, 'counsel-input', 'send-counsel-btn');
    // Web Speech voice mode: restart recognition now that AI is done
    if (_voiceMode && !_liveMode) {
      _setVoiceStatus(3, '🎙️ กำลังฟัง…', false);
      try { _voiceRecognition?.start(); } catch (_) {}
    }
  }
}

// ── Step 4: Evaluation ─────────────────────────────────────────

async function _goStep4() {
  _stopVoice();
  _stopSessionTimer();
  _step = 4;
  _updateStepper();
  _synth?.cancel();
  // Hide quit button — no point aborting once evaluation starts
  const quitBtn = document.getElementById('quit-btn');
  if (quitBtn) quitBtn.style.display = 'none';
  try { await completeSession(_session.id, _session.startedAtMs); } catch (_) {}
  await _runEval();
}

async function _runEval() {
  // Reset eval card to loading state in case of retry
  const card = document.getElementById('eval-card');
  if (card) card.innerHTML = `
    <div style="font-size:2.5rem;">📊</div>
    <h3 class="mt-1">กำลังประเมินผล…</h3>
    <p class="text-dim text-sm mt-1">AI อาจารย์กำลังวิเคราะห์บทสนทนาและการจ่ายยา กรุณารอสักครู่</p>
    <div class="mt-2"><span class="spinner"></span></div>`;

  try {
    const prompt  = buildEvalPrompt(_caseData, _chatHistory, _dispensedDrugs, _counselingHistory);
    const raw     = await geminiComplete(prompt);
    // Strip markdown code fences if present
    const evalJson = parseEvalJson(raw);

    // คำนวณคะแนนแบบ deterministic จากน้ำหนัก rubric (AI ให้แค่ earned รายข้อ)
    //
    // ⚠️ annotation (rationale) ในข้อ rubric ตั้งใจให้เปลี่ยนการตัดสิน earned ของ AI
    //    แต่ไม่แตะสูตรคำนวณ — scoreRubric ใช้ weight ล้วน
    //    ต้อง freeze GROUNDING_VERSION + prompt ก่อนเก็บข้อมูล (treatment fidelity)
    const scored = scoreRubric(_caseData, evalJson.items, _caseData.gender);
    Object.assign(evalJson, scored);   // เติม *_score, overall, checklist_results

    const user   = getCurrentUser();
    const result = await saveResult(_session.id, user.uid, evalJson, _caseData, {
      refs:    collectGuidelineSources(_caseData),
      version: GROUNDING_VERSION,
    });
    _disableRefreshGuard();   // evaluation saved — safe to leave
    Router.go('summary', { sessionId: _session.id, resultId: result.id });

  } catch (e) {
    if (card) card.innerHTML = `
      <div class="alert alert-error mb-2">ประเมินผลล้มเหลว: ${escapeHtmlBr(e.message)}</div>
      <p class="text-dim text-sm mb-2">กรุณาลองใหม่ หรือกดข้ามเพื่อดูผลบางส่วน</p>
      <button class="btn btn-primary" id="retry-eval-btn">ลองอีกครั้ง</button>`;
    document.getElementById('retry-eval-btn')?.addEventListener('click', _runEval);
  }
}

// ── Message Helpers ────────────────────────────────────────────

function _addMsg(containerId, role, text) {
  const wrap = document.getElementById(containerId);
  if (!wrap) return;

  const el = document.createElement('div');

  if (role === 'system') {
    el.className   = 'msg msg-system';
    el.textContent = text;
  } else {
    const label = role === 'user'
      ? 'คุณ (เภสัชกร)'
      : (_caseData?.name || 'ผู้ป่วย');
    el.className  = `msg msg-${role === 'user' ? 'user' : 'patient'}`;
    el.innerHTML  = `<div class="msg-name">${label}</div><div>${escapeHtmlBr(text)}</div>`;
  }

  wrap.appendChild(el);
  // transcript-wrap is the scrollable container; chat-messages has overflow-y:visible
  const scroller = wrap.closest('.transcript-wrap') || wrap;
  scroller.scrollTop = scroller.scrollHeight;
}

function _showTyping(containerId) {
  _aiTyping = true;
  const wrap = document.getElementById(containerId);
  if (!wrap || wrap.querySelector('.msg-typing')) return;
  const el = document.createElement('div');
  el.className = 'msg msg-patient msg-typing';
  el.innerHTML = `<div class="msg-name">${_caseData?.name || 'ผู้ป่วย'}</div><div class="typing-dots"><span></span><span></span><span></span></div>`;
  wrap.appendChild(el);
  const scroller2 = wrap.closest('.transcript-wrap') || wrap;
  scroller2.scrollTop = scroller2.scrollHeight;
}

function _hideTyping(containerId) {
  document.getElementById(containerId)?.querySelector('.msg-typing')?.remove();
}

function _lockInput(locked, inputId, btnId) {
  if (_timerExpired) locked = true;   // never re-enable after time is up
  const inp = document.getElementById(inputId);
  const btn = document.getElementById(btnId);
  if (inp) inp.disabled = locked;
  if (btn) btn.disabled = locked;
}


function _toApiHistory(history) {
  return history.map(m => ({ role: m.role, parts: [{ text: m.text }] }));
}

// ── Voice Input ────────────────────────────────────────────────

function _toggleVoice(inputId, btnId) {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    const panelStep = inputId === 'chat-input' ? 1 : 3;
    _notify(panelStep, '⚠️ เบราว์เซอร์นี้ไม่รองรับการรู้จำเสียง กรุณาใช้ Chrome หรือ Edge');
    return;
  }

  const btn = document.getElementById(btnId);

  if (_recognition) {
    _recognition.stop();
    _recognition = null;
    btn?.classList.remove('listening');
    return;
  }

  _recognition = new SpeechRec();
  _recognition.lang            = 'th-TH';
  _recognition.interimResults  = false;
  _recognition.maxAlternatives = 1;
  btn?.classList.add('listening');

  _recognition.onresult = e => {
    const input = document.getElementById(inputId);
    if (input) input.value = e.results[0][0].transcript;
  };
  _recognition.onend   = () => { btn?.classList.remove('listening'); _recognition = null; };
  _recognition.onerror = () => { btn?.classList.remove('listening'); _recognition = null; };
  _recognition.start();
}

// ── TTS ────────────────────────────────────────────────────────

function _speak(text) {
  if (!_synth || !_ttsEnabled) return;
  _synth.cancel();
  const utt  = new SpeechSynthesisUtterance(text);
  utt.lang   = 'th-TH';
  utt.rate   = 1.0;
  utt.pitch  = _caseData?.gender === 'female' ? 1.2 : 0.9;
  // Animate the avatar mouth for the duration of TTS (Web Speech fallback path)
  if (_charMode && _voicePanelStep) {
    utt.onstart = () => _startCharAnim(_voicePanelStep);
    utt.onend   = () => _stopCharAnim(_voicePanelStep);
    utt.onerror = () => _stopCharAnim(_voicePanelStep);
  }
  _synth.speak(utt);
}
