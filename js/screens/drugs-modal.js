// ============================================================
//  screens/drugs-modal.js — รายการเลือกยา (Step 2) แสดงในหน้าเลย ไม่ใช่ modal แล้ว
//  (ชื่อไฟล์คงเดิม — index.html อ้างถึงอยู่)
// ============================================================

// getSelected() → ยาที่เลือกอยู่ตอนนี้ · onChange(drugs) → เรียกทุกครั้งที่เลือก/เอาออก
// el.syncDrugs() ให้หน้าเคสเรียกเมื่อเอายาออกจากชิปด้านล่าง
async function mountDrugPicker(el, getSelected, onChange) {
  if (!el) return;
  el.innerHTML = `
    <input class="input mb-2" type="search" id="drug-search" aria-label="ค้นหายา"
           placeholder="ค้นหาชื่อยา หมวดหมู่ หรือความแรง…" autocomplete="off" />
    <div id="drug-list" class="drug-grid drug-list-inline">
      <div class="text-center p-2"><span class="spinner"></span></div>
    </div>`;
  const list   = el.querySelector('#drug-list');
  const search = el.querySelector('#drug-search');
  let allDrugs = [];

  const isSelected = id => getSelected().some(d => d.id === id);

  el.syncDrugs = () => list.querySelectorAll('.drug-card').forEach(card => {
    const on = isSelected(card.dataset.drugId);
    card.classList.toggle('selected', on);
    card.setAttribute('aria-pressed', on ? 'true' : 'false');
  });

  const render = () => {
    const found = searchDrugs(search.value, allDrugs);
    list.innerHTML = found.length ? found.map(d => `
      <button type="button" class="drug-card" data-drug-id="${escapeHtml(d.id)}">
        <span class="drug-name">${escapeHtml(d.name)}</span>
        <span class="drug-detail">${escapeHtml(d.strength)} · ${escapeHtml(d.form)}</span>
        <span class="drug-badge">${escapeHtml(d.category)}</span>
      </button>`).join('') : '<div class="text-dim text-sm p-2">ไม่พบยา ลองพิมพ์ชื่อสามัญภาษาอังกฤษ</div>';
    el.syncDrugs();
  };

  list.addEventListener('click', e => {
    const card = e.target.closest('.drug-card');
    const drug = card && allDrugs.find(d => d.id === card.dataset.drugId);
    if (!drug) return;
    onChange(isSelected(drug.id) ? getSelected().filter(d => d.id !== drug.id) : [...getSelected(), drug]);
    el.syncDrugs();
  });
  search.addEventListener('input', render);

  const load = async () => {
    try {
      allDrugs = await getDrugs();
      render();
    } catch (e) {
      list.innerHTML = `<div class="alert alert-error">โหลดรายการยาไม่สำเร็จ: ${escapeHtml(e.message)}</div>
        <button type="button" class="btn btn-ghost btn-sm mt-1" id="drug-retry">ลองอีกครั้ง</button>`;
      list.querySelector('#drug-retry').addEventListener('click', load);
    }
  };
  await load();
}
