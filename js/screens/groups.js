// ============================================================
//  screens/groups.js — หน้าเริ่มซักประวัติ
//  4 ตัวเลือก: สุ่มทุกระบบ + 3 ระบบโรค (เลือกแล้วสุ่มเคสในระบบนั้นทันที)
//  นักศึกษาเลือกเคสแบบเจาะจงไม่ได้ (ตามสเปกงานวิจัย)
// ============================================================

// 3 กลุ่มโรคตามสเปก (§3.4.1) — ต้องตรงกับ GROUPS ใน setup/seed-cases.js
const SYSTEMS = [
  { id: 'RESP',   labelTh: 'ระบบทางเดินหายใจ',                                emoji: '🫁' },
  { id: 'GU_STI', labelTh: 'ติดเชื้อทางเดินปัสสาวะ<br>และโรคติดต่อทางเพศสัมพันธ์', emoji: '🧫' },
  { id: 'NEURO',  labelTh: 'ระบบประสาท',                                       emoji: '🧠' },
];

// สุ่มแบบไม่ซ้ำ: เลือกจากเคสที่ทำจบน้อยครั้งที่สุดก่อน ถ้าเท่ากันเลือกที่เคยเริ่มน้อยกว่า
// → ครบทุกเคสแล้วจึงวนรอบใหม่เอง และเคสที่ออกกลางคันไม่โผล่ซ้ำทันที
function pickNextCase(cases, counts, rand = Math.random) {
  const n   = (c, k) => counts?.[c.id]?.[k] || 0;
  const min = (list, k) => { const m = Math.min(...list.map(c => n(c, k))); return list.filter(c => n(c, k) === m); };
  const pool = min(min(cases, 'done'), 'started');
  return pool[Math.floor(rand() * pool.length)];
}

// นับเฉพาะเคสที่เปิดอยู่ตอนนี้ — เคสเก่าที่ปิดไปแล้วไม่นับ
function caseProgress(cases, counts) {
  return { done: cases.filter(c => counts?.[c.id]?.done).length, total: cases.length };
}

// สุ่มเคส 1 เคสจากชุดที่โหลดมา แล้วเข้าโหมดซักประวัติ (random:true = ซ่อนชื่อเคส)
async function _startRandomCase(loader, cardEl) {
  if (cardEl.dataset.busy) return;
  cardEl.dataset.busy = '1';
  const orig = cardEl.innerHTML;
  cardEl.style.opacity = '0.6';
  cardEl.innerHTML = '<div class="text-center p-2"><span class="spinner"></span></div>';

  const restore = () => { cardEl.innerHTML = orig; cardEl.style.opacity = ''; delete cardEl.dataset.busy; };

  try {
    const cases = await loader();
    if (!cases.length) {
      restore();
      _showGroupsAlert('ยังไม่มีเคสในระบบนี้ กำลังเพิ่มเนื้อหา — ลองเลือกระบบอื่นหรือ “สุ่มทุกระบบ” ดูนะ');
      return;
    }
    // นับไม่สำเร็จ = ยังฝึกได้ แค่สุ่มแบบเดิม
    const counts = await getMyCaseCounts(getCurrentUser().uid).catch(() => ({}));
    const pick = pickNextCase(cases, counts);
    Router.go('chat', { caseId: pick.id, random: true });
  } catch (_) {
    restore();
    _showGroupsAlert('เกิดข้อผิดพลาด กรุณาลองใหม่');
  }
}

// เดิมใช้ alert() ซึ่งบล็อกทั้งหน้าและหน้าตาหลุดจากธีมทั้งแอป
// ใช้ .alert component ที่มีอยู่แล้วแทน + role="alert" ให้ screen reader อ่านทันที
function _showGroupsAlert(msg) {
  const box = document.getElementById('groups-alert');
  if (!box) return;
  box.className = 'alert alert-warning mb-3';
  box.setAttribute('role', 'alert');
  box.textContent = msg;
  box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

async function renderGroups(container) {
  const profile = getUserProfile();
  const pid     = profile?.participantId || getCurrentUser()?.email?.split('@')[0].toUpperCase();

  container.innerHTML = `
    ${renderNavbar(pid)}
    <div class="container fade-in">
      <div class="flex items-center gap-2 mb-3">
        <button class="btn btn-ghost btn-sm" id="back-btn">← กลับ</button>
        <div style="flex:1">
          <h2>เริ่มซักประวัติ</h2>
          <p class="text-dim text-sm">ระบบเลือกเคสที่คุณยังไม่เคยทำให้ก่อน</p>
        </div>
      </div>

      <div id="groups-alert" class="hidden mb-3"></div>

      <!-- สุ่มทุกระบบ -->
      <div class="card mb-3" id="pick-all" style="cursor:pointer;text-align:center;transition:all 0.2s;
            border:1px solid var(--accent);background:var(--teal-glow);">
        <div style="font-size:2.2rem;margin-bottom:0.35rem;">🎲</div>
        <h3>สุ่มทุกระบบ</h3>
        <p class="text-dim text-sm mt-1">สุ่มเคสจากทุกกลุ่มโรค</p>
        <div class="soon-badge progress-badge hidden" id="all-progress"></div>
      </div>

      <p class="text-dim text-sm mb-2">หรือเลือกเจาะจงระบบโรค</p>
      <div id="systems-grid"
           style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:0.75rem;">
        ${SYSTEMS.map(s => `
          <div class="card" data-group="${s.id}" style="cursor:pointer;text-align:center;transition:all 0.2s;">
            <div style="font-size:2rem;margin-bottom:0.35rem;">${s.emoji}</div>
            <div class="font-bold">${s.labelTh}</div>
          </div>`).join('')}
      </div>
    </div>`;

  document.getElementById('back-btn').addEventListener('click', () => Router.go('dashboard'));

  // ระบบที่ยังไม่เปิดเคส — บอกตั้งแต่แรก ดีกว่าให้กดแล้วเจอข้อความเตือน
  // โหลดไม่สำเร็จ = ปล่อยให้กดได้ตามเดิม (_startRandomCase แจ้งเองอยู่แล้ว)
  Promise.all([
    getAllCases(),
    getMyCaseCounts(getCurrentUser().uid).catch(() => null),
  ]).then(([cases, counts]) => {
    if (!cases.length) return;
    if (counts) {
      const all = caseProgress(cases, counts), box = document.getElementById('all-progress');
      if (box) { box.textContent = `ฝึกแล้ว ${all.done}/${all.total} เคส`; box.classList.remove('hidden'); }
    }
    const open = new Set(cases.map(c => c.groupId));
    document.querySelectorAll('#systems-grid .card[data-group]').forEach(card => {
      if (card.dataset.busy) return;
      if (open.has(card.dataset.group)) {
        if (!counts) return;
        const g = caseProgress(cases.filter(c => c.groupId === card.dataset.group), counts);
        card.insertAdjacentHTML('beforeend', `<div class="soon-badge progress-badge">${g.done}/${g.total} เคส</div>`);
        return;
      }
      card.classList.add('card-soon');
      card.setAttribute('aria-disabled', 'true');
      card.setAttribute('aria-label', card.textContent.trim().replace(/\s+/g, ' ') + ' ยังไม่เปิดเคส');
      card.insertAdjacentHTML('beforeend', '<div class="soon-badge">เร็วๆ นี้</div>');
    });
  }).catch(() => {});

  // Hover feedback
  document.querySelectorAll('.card[id], .card[data-group]').forEach(el => {
    el.addEventListener('mouseenter', () => { el.style.borderColor = 'var(--accent)'; el.style.transform = 'translateY(-2px)'; });
    el.addEventListener('mouseleave', () => {
      el.style.transform = '';
      if (el.id !== 'pick-all') el.style.borderColor = '';
    });
  });

  // สุ่มทุกระบบ → เคส active ทั้งหมด
  const pickAll = document.getElementById('pick-all');
  pickAll.addEventListener('click', function () {
    _startRandomCase(getAllCases, this);
  });
  makeClickable(pickAll, 'สุ่มเคสจากทุกกลุ่มโรค');

  // เลือกระบบ → สุ่มเคส active ในระบบนั้น
  document.querySelectorAll('.card[data-group]').forEach(card => {
    card.addEventListener('click', function () {
      if (this.classList.contains('card-soon')) {
        _showGroupsAlert('ระบบนี้ยังไม่เปิดเคส ลองเลือกระบบอื่นหรือ “สุ่มทุกระบบ” ก่อนนะ');
        return;
      }
      const groupId = this.dataset.group;
      _startRandomCase(() => getCasesByGroup(groupId), this);
    });
    // labelTh มี <br> ปนอยู่ — ใช้ textContent ของการ์ดเป็น label แทน
    makeClickable(card, 'สุ่มเคสจากระบบ ' + card.textContent.trim().replace(/\s+/g, ' '));
  });
}
