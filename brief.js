/* ==========================================================================
   Brief kanvas v2 (ala Milanote): board bersarang, kolom, kartu catatan / teks / to-do /
   link / gambar / warna, panah, undo-redo, pilih banyak, salin-duplikat, template.
   Dimuat setelah app.js (memakai appState, wfCanEdit, uid, escapeHTML, showToast, dll).
   Data: appState.wfBriefItems — tiap objek punya cardId, board ('' = papan utama kartu),
   col (id kolom bila ada di dalam kolom) dan ord (urutan di kolom).
   ========================================================================== */

const CV_COLORS = ['#fff3a8', '#ffd6e0', '#cfeaff', '#d6f5d6', '#e6dcff', '#ffe0b3', '#e5e7eb', '#ffffff'];
const CV_GRID = 8;
let cv = null;
let cvClipboard = null;

const CV_TYPE_LABEL = { note: 'Catatan', text: 'Teks', todo: 'To-do', link: 'Link', image: 'Gambar', color: 'Warna', column: 'Kolom', board: 'Board' };

/* ---------- data ---------- */
function cvAll() { return appState.wfBriefItems.filter((i) => i.cardId === cv.card.id && i.type !== 'presence'); }
function cvItem(id) { return appState.wfBriefItems.find((i) => i.id === id); }
function cvHere() { return cvAll().filter((i) => (i.board || '') === cv.board); }
function cvKids(colId) { return cvHere().filter((i) => i.col === colId && i.type !== 'arrow').sort((a, b) => (a.ord || 0) - (b.ord || 0)); }
function cvFree() { return cvHere().filter((i) => i.type !== 'arrow' && !i.col).sort((a, b) => (a.z || 0) - (b.z || 0)); }
function cvCanEdit() { return wfCanEdit(cv.card); }
function cvSave() { syncToCloudIfConfigured(); }
function cvNewId() { return uid('bf'); }
function cvMaxZ() { return cvAll().reduce((m, i) => Math.max(m, i.z || 0), 0); }
function cvEl(id) { return cv.ov.querySelector(`#cv-items .cv-item[data-id="${id}"]`); }

/** id + semua turunannya (isi kolom, isi board, dan panah yang menyentuhnya) */
function cvFamily(ids) {
  const all = cvAll();
  const set = new Set(ids);
  let grew = true;
  while (grew) {
    grew = false;
    all.forEach((i) => {
      if (set.has(i.id)) return;
      if ((i.col && set.has(i.col)) || (i.board && set.has(i.board))) { set.add(i.id); grew = true; }
    });
  }
  all.forEach((i) => { if (i.type === 'arrow' && (set.has(i.from) || set.has(i.to))) set.add(i.id); });
  return set;
}

function cvPruneArrows() {
  const byId = new Map(cvAll().map((i) => [i.id, i]));
  appState.wfBriefItems = appState.wfBriefItems.filter((i) => {
    if (i.cardId !== cv.card.id || i.type !== 'arrow') return true;
    const a = i.from ? byId.get(i.from) : null, b = i.to ? byId.get(i.to) : null;
    if ((i.from && !a) || (i.to && !b)) return false;
    return (!a || (a.board || '') === (i.board || '')) && (!b || (b.board || '') === (i.board || ''));
  });
}

/* ---------- riwayat (undo / redo) ---------- */
function cvSnap() { return JSON.stringify(cvAll()); }
function cvPush() {
  cv.undo.push(cvSnap());
  if (cv.undo.length > 60) cv.undo.shift();
  cv.redo = [];
  cvUpdateHistoryBtns();
}
function cvRestore(json) {
  appState.wfBriefItems = appState.wfBriefItems.filter((i) => i.cardId !== cv.card.id).concat(JSON.parse(json));
  if (cv.board && !cvItem(cv.board)) cv.board = '';
  cv.sel = new Set([...cv.sel].filter((id) => cvItem(id)));
}
function cvUndo() {
  if (!cv.undo.length || !cvCanEdit()) return;
  cv.redo.push(cvSnap());
  cvRestore(cv.undo.pop());
  cvSave(); cvRender(); cvUpdateHistoryBtns();
}
function cvRedo() {
  if (!cv.redo.length || !cvCanEdit()) return;
  cv.undo.push(cvSnap());
  cvRestore(cv.redo.pop());
  cvSave(); cvRender(); cvUpdateHistoryBtns();
}
function cvUpdateHistoryBtns() {
  if (!cv) return;
  const u = cv.ov.querySelector('[data-act="undo"]'), r = cv.ov.querySelector('[data-act="redo"]');
  if (u) u.disabled = !cv.undo.length;
  if (r) r.disabled = !cv.redo.length;
}

/* ---------- buka / tutup ---------- */
function openBrief(card) {
  if (cv) closeBrief();
  const edit = wfCanEdit(card);
  const ov = document.createElement('div');
  ov.className = 'cv-overlay';
  ov.id = 'cv-overlay';
  const pal = [['note', '📝', 'Catatan'], ['text', '🔤', 'Teks'], ['todo', '☑', 'To-do'], ['link', '🔗', 'Link'], ['column', '▥', 'Kolom'], ['board', '🗂', 'Board'], ['color', '🎨', 'Warna']];
  ov.innerHTML = `
    <div class="cv-bar">
      <div class="cv-crumbs" id="cv-crumbs"></div>
      <span class="cv-spacer"></span>
      ${edit ? `<button type="button" class="btn btn-ghost btn-sm" data-act="undo" title="Urungkan (Ctrl+Z)">↶</button>
      <button type="button" class="btn btn-ghost btn-sm" data-act="redo" title="Ulangi (Ctrl+Shift+Z)">↷</button>` : '<span class="section-subtitle">Hanya lihat</span>'}
      <button type="button" class="btn btn-ghost btn-sm" data-act="zoomout" title="Perkecil (-)">−</button>
      <span class="cv-zoom">100%</span>
      <button type="button" class="btn btn-ghost btn-sm" data-act="zoomin" title="Perbesar (+)">＋</button>
      <button type="button" class="btn btn-ghost btn-sm" data-act="fit" title="Pas ke layar (0)">⤢</button>
      <button type="button" class="btn btn-ghost btn-sm" data-act="export" title="Simpan kanvas sebagai gambar PNG">🖼 PNG</button>
      <button type="button" class="btn btn-primary btn-sm" data-act="close">✕ Tutup</button>
    </div>
    <div class="cv-main">
      ${edit ? `<div class="cv-palette" id="cv-palette">
        ${pal.map(([t, ic, lb]) => `<button type="button" class="cv-pal" data-add="${t}" title="${lb} — klik atau seret ke kanvas"><span>${ic}</span><small>${lb}</small></button>`).join('')}
        <button type="button" class="cv-pal" data-act="image" title="Gambar (unggah / tempel / seret file)"><span>🖼</span><small>Gambar</small></button>
        <button type="button" class="cv-pal" data-add="arrow" title="Panah — klik atau seret ke kanvas; seret ujungnya ke kartu untuk menempel"><span>↗</span><small>Panah</small></button>
        <button type="button" class="cv-pal" data-act="gallery" title="Galeri: gambar dari folder Drive kartu"><span>🗂</span><small>Galeri</small></button>
        <button type="button" class="cv-pal" data-act="template" title="Template brief"><span>📋</span><small>Template</small></button>
      </div>` : ''}
      <div class="cv-viewport" id="cv-viewport">
        <div class="cv-world" id="cv-world"><svg class="cv-svg" id="cv-svg" width="20000" height="20000" viewBox="-10000 -10000 20000 20000"><defs><marker id="cv-head" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="currentColor"/></marker><marker id="cv-head-sel" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#4f7cff"/></marker></defs></svg><div class="cv-items" id="cv-items"></div><svg class="cv-svg cv-svg-top" id="cv-svg-top" width="20000" height="20000" viewBox="-10000 -10000 20000 20000"></svg></div>
        <div class="cv-hint" id="cv-hint"></div>
        <div class="cv-marquee hidden" id="cv-marquee"></div>
        <div class="cv-ctx hidden" id="cv-ctx"></div>
        <div class="cv-menu hidden" id="cv-tpl-menu"></div>
      </div>
    </div>
    <div class="cv-gal hidden" id="cv-gal"><div class="cv-gal-h">🗂 Galeri Drive<span class="sp"></span><button type="button" id="cv-gal-sync" title="Cek isi folder Drive">🔄</button><button type="button" id="cv-gal-all" title="Taruh semua yang belum ada di kanvas">＋ Semua</button><button type="button" id="cv-gal-x">✕</button></div><div class="cv-gal-msg" id="cv-gal-msg"></div><div class="cv-gal-grid" id="cv-gal-grid"></div></div>
    <input type="file" id="cv-file" accept="image/*" multiple hidden />`;
  document.body.appendChild(ov);
  document.body.classList.add('cv-open');
  cv = { card, ov, panX: 40, panY: 40, scale: 1, board: '', sel: new Set(), mode: '', arrowFrom: null, undo: [], redo: [], pointers: new Map(), space: false, dragging: false };
  ov.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => cvAction(b.dataset.act)));
  ov.querySelector('#cv-file').addEventListener('change', (e) => { cvAddFiles([...e.target.files]); e.target.value = ''; });
  const gx = ov.querySelector('#cv-gal-x'), gs = ov.querySelector('#cv-gal-sync'), ga = ov.querySelector('#cv-gal-all');
  if (gx) {
    gx.addEventListener('click', () => ov.querySelector('#cv-gal').classList.add('hidden'));
    gs.addEventListener('click', () => cvGalSync(true));
    ga.addEventListener('click', () => { const used = new Set(cvAll().filter((i) => i.type === 'image' && i.link).map((i) => driveIdOf(i.link))); cvGalAdd(cvGalFiles().map((f) => driveIdOf(f.url)).filter((id) => !used.has(id))); });
  }
  cvWirePalette();
  cvWireViewport();
  document.addEventListener('keydown', cvKey);
  document.addEventListener('keyup', cvKeyUp);
  document.addEventListener('paste', cvPaste);
  document.addEventListener('gesturestart', cvNoGesture);
  document.addEventListener('gesturechange', cvNoGesture);
  cvUpdateHistoryBtns();
  cvRender();
  cvFit(true);
}

function closeBrief() {
  if (!cv) return;
  document.removeEventListener('keydown', cvKey);
  document.removeEventListener('keyup', cvKeyUp);
  document.removeEventListener('paste', cvPaste);
  document.removeEventListener('gesturestart', cvNoGesture);
  document.removeEventListener('gesturechange', cvNoGesture);
  cvPanStop();
  cv.ov.remove();
  document.body.classList.remove('cv-open');
  cv = null;
  renderWorkflow();
}

function cvNoGesture(e) { e.preventDefault(); }
let cvHintT = 0;
/** petunjuk melayang (tidak menggeser tata letak); ms = hilang sendiri */
function cvHint(t, ms) {
  const h = document.getElementById('cv-hint'); if (!h) return;
  clearTimeout(cvHintT);
  h.textContent = t || ''; h.classList.toggle('on', !!t);
  if (t && ms) cvHintT = setTimeout(() => { if (h.textContent === t) { h.textContent = ''; h.classList.remove('on'); } }, ms);
}

function cvBoardPath() {
  const path = [];
  let id = cv.board, guard = 0;
  while (id && guard++ < 30) { const b = cvItem(id); if (!b) break; path.unshift(b); id = b.board || ''; }
  return path;
}

function cvRenderCrumbs() {
  const box = document.getElementById('cv-crumbs');
  if (!box) return;
  const path = cvBoardPath();
  const parts = [`<button type="button" class="cv-crumb ${path.length ? '' : 'cur'}" data-board="">🎨 ${escapeHTML(cv.card.title)}</button>`]
    .concat(path.map((b, i) => `<span class="cv-sep">›</span><button type="button" class="cv-crumb ${i === path.length - 1 ? 'cur' : ''}" data-board="${escapeHTML(b.id)}">🗂 ${escapeHTML(b.title || 'Board')}</button>`));
  box.innerHTML = parts.join('');
  box.querySelectorAll('.cv-crumb').forEach((b) => b.addEventListener('click', () => cvGoBoard(b.dataset.board)));
}

function cvGoBoard(id) {
  if ((cv.board || '') === (id || '')) return;
  cv.board = id || '';
  cv.sel = new Set(); cv.mode = ''; cv.arrowFrom = null; cvHint('');
  cvRender();
  cvFit(true);
}

/* ---------- pan / zoom ---------- */
function cvApplyTransform() {
  const w = document.getElementById('cv-world');
  if (!w) return;
  w.style.transform = `translate(${cv.panX}px, ${cv.panY}px) scale(${cv.scale})`;
  const z = cv.ov.querySelector('.cv-zoom');
  if (z) z.textContent = Math.round(cv.scale * 100) + '%';
  cvPositionCtx();
  cvSharpenSoon();
}

function cvZoomAt(factor, cx, cy) {
  const vp = document.getElementById('cv-viewport').getBoundingClientRect();
  const px = cx - vp.left, py = cy - vp.top;
  const ns = Math.min(3, Math.max(0.2, cv.scale * factor));
  const k = ns / cv.scale;
  cv.panX = px - (px - cv.panX) * k;
  cv.panY = py - (py - cv.panY) * k;
  cv.scale = ns;
  cvApplyTransform();
}

function cvToWorld(clientX, clientY) {
  const vp = document.getElementById('cv-viewport').getBoundingClientRect();
  return { x: (clientX - vp.left - cv.panX) / cv.scale, y: (clientY - vp.top - cv.panY) / cv.scale };
}

function cvElRect(el) {
  const r = el.getBoundingClientRect();
  const a = cvToWorld(r.left, r.top), b = cvToWorld(r.right, r.bottom);
  return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
}

function cvFit(initial) {
  const els = [...cv.ov.querySelectorAll('#cv-items > .cv-item')];
  const vp = document.getElementById('cv-viewport').getBoundingClientRect();
  if (!els.length) {
    cv.scale = 1; cv.panX = 40; cv.panY = 40; cvApplyTransform();
    if (initial) cvHint(cvCanEdit() ? 'Kanvas kosong: pilih kartu dari bar kiri (klik atau seret), atau pakai 📋 Template. Klik dua kali di kanvas untuk catatan cepat.' : 'Board ini masih kosong.', 7000);
    return;
  }
  const rs = els.map(cvElRect);
  const minX = Math.min(...rs.map((r) => r.x)), minY = Math.min(...rs.map((r) => r.y));
  const maxX = Math.max(...rs.map((r) => r.x + r.w)), maxY = Math.max(...rs.map((r) => r.y + r.h));
  const s = Math.min(1.2, Math.max(0.2, Math.min((vp.width - 80) / Math.max(1, maxX - minX), (vp.height - 80) / Math.max(1, maxY - minY))));
  cv.scale = s; cv.panX = 40 - minX * s; cv.panY = 40 - minY * s;
  cvApplyTransform();
}

/* ---------- membangun elemen ---------- */
function cvDomain(u) { try { return new URL(/^https?:\/\//i.test(u) ? u : 'https://' + u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } }
function cvFixUrl(u) { u = String(u || '').trim(); return !u ? '' : /^https?:\/\//i.test(u) ? u : 'https://' + u; }

function cvMeName() { return (typeof currentUser !== 'undefined' && currentUser && currentUser.name) || ''; }
/** penanda "sedang mengedit" disimpan terpisah (type 'presence') agar tidak menimpa isi kartu */
function cvPresenceId(itemId) { return 'pr_' + itemId + '_' + ((typeof currentUser !== 'undefined' && currentUser && currentUser.id) || 'x'); }
function cvPresenceSet(itemId) {
  const id = cvPresenceId(itemId);
  let p = appState.wfBriefItems.find((i) => i.id === id);
  if (!p) { p = { id, cardId: cv.card.id, type: 'presence', target: itemId }; appState.wfBriefItems.push(p); }
  p.by = cvMeName(); p.at = Date.now();
  cvSave();
}
function cvPresenceClear(itemId) {
  const id = cvPresenceId(itemId);
  if (!appState.wfBriefItems.some((i) => i.id === id)) return;
  appState.wfBriefItems = appState.wfBriefItems.filter((i) => i.id !== id);
  cvSave();
}
/** kartu sedang diedit orang lain? (penanda hidup 2 menit) */
function cvEditorOf(it) {
  const p = it && appState.wfBriefItems.find((x) => x.type === 'presence' && x.target === it.id && x.by !== cvMeName() && Date.now() - (x.at || 0) < 120000);
  return p ? p.by : '';
}

function cvTextBind(inp, it, field, after) {
  let timer = null, pushed = false, dirty = false, base = 0, conflict = '', remoteVal = '';
  const cur = () => cvItem(it.id) || it;
  const stamp = (c) => { c.upd = Date.now(); c.updBy = cvMeName(); };
  /** salin hasil ketikan ke data terbaru; true bila ada tabrakan dengan edit orang lain */
  const remoteNewer = () => { const c = cur(); return c.upd > base && c.updBy && c.updBy !== cvMeName() ? c.updBy : ''; };
  const flush = (final) => {
    const c = cur();
    const who = remoteNewer();
    if (who && !conflict) conflict = who;
    if (conflict) {
      if (!final) return; // jangan ganggu saat mengetik; tanyakan saat selesai
      if (!confirm(`${conflict} baru saja mengubah kartu ini. Timpa dengan ketikan Anda?\n\nOK = timpa, Batal = pakai versi ${conflict}.`)) {
        conflict = ''; dirty = false; it[field] = remoteVal; cur()[field] = remoteVal; cvPresenceClear(it.id); cvRender(); return;
      }
      conflict = '';
    }
    if (c !== it) c[field] = it[field];
    stamp(c); if (final) cvPresenceClear(it.id); else cvPresenceSet(it.id);
    dirty = false; cvSave();
  };
  inp.addEventListener('input', () => {
    if (!pushed) { cvPush(); pushed = true; }
    if (!conflict) { const w = remoteNewer(); if (w) { conflict = w; remoteVal = cur()[field]; } }
    it[field] = inp.value; dirty = true;
    clearTimeout(timer); timer = setTimeout(() => flush(false), 700);
    if (after) after();
  });
  inp.addEventListener('blur', () => {
    pushed = false; clearTimeout(timer);
    if (dirty) flush(true);
    else cvPresenceClear(it.id);
  });
  inp.addEventListener('focus', () => {
    if (!cv.sel.has(it.id)) cvSetSel([it.id]);
    if (!cvCanEdit()) return;
    const c = cur(); base = c.upd || 0; conflict = '';
    const who = cvEditorOf(c);
    if (who) showToast(`${who} sedang mengedit kartu ini`);
    cvPresenceSet(it.id);
  });
}

function cvGrow(ta) { ta.style.height = 'auto'; ta.style.height = Math.max(ta.scrollHeight, 40) + 'px'; }
function cvLater(fn) { requestAnimationFrame(fn); }

function cvBuild(it, free) {
  const edit = cvCanEdit();
  const ro = edit ? '' : 'readonly';
  const el = document.createElement('div');
  el.className = `cv-item cv-${it.type}${free ? '' : ' cv-child'}`;
  el.dataset.id = it.id;
  if (free) {
    el.style.left = it.x + 'px'; el.style.top = it.y + 'px'; el.style.width = (it.w || 220) + 'px';
    if ((it.type === 'note' || it.type === 'image') && it.h) el.style.height = it.h + 'px';
    if (it.z) el.style.zIndex = String(it.z);
  }
  const grip = edit ? '<div class="cv-grip" title="Tahan untuk memindahkan">⋮⋮</div>' : '';
  if (it.type === 'note') {
    el.style.background = it.color || CV_COLORS[0];
    el.innerHTML = `${grip}<textarea class="cv-ta" ${ro} placeholder="Tulis catatan…"></textarea>`;
    const ta = el.querySelector('textarea'); ta.value = it.text || '';
    cvTextBind(ta, it, 'text', () => { if (!free) cvGrow(ta); cvArrowsSoon(); });
    if (!free) cvLater(() => cvGrow(ta));
  } else if (it.type === 'text') {
    el.innerHTML = `${grip}<textarea class="cv-ta cv-size-${it.size || 'm'}" ${ro} rows="1" placeholder="Teks / judul…"></textarea>`;
    const ta = el.querySelector('textarea'); ta.value = it.text || '';
    cvTextBind(ta, it, 'text', () => { cvGrow(ta); cvArrowsSoon(); });
    cvLater(() => cvGrow(ta));
  } else if (it.type === 'todo') {
    const done = (it.items || []).filter((r) => r.done).length, total = (it.items || []).length;
    el.innerHTML = `${grip}<input class="cv-inp cv-todo-title" ${ro} placeholder="Daftar tugas" />
      <div class="cv-rows">${(it.items || []).map((r, i) => `<div class="cv-row ${r.done ? 'done' : ''}" data-i="${i}"><input type="checkbox" class="cv-chk" ${r.done ? 'checked' : ''} ${edit ? '' : 'disabled'} /><input class="cv-row-inp" ${ro} placeholder="Tugas…" /><button type="button" class="cv-row-del" title="Hapus">✕</button></div>`).join('')}</div>
      ${edit ? '<button type="button" class="cv-add-row">＋ Item</button>' : ''}
      <div class="cv-prog" title="${done}/${total} selesai"><span style="width:${total ? Math.round((done / total) * 100) : 0}%"></span></div>`;
    const ti = el.querySelector('.cv-todo-title'); ti.value = it.title || '';
    cvTextBind(ti, it, 'title');
    el.querySelectorAll('.cv-row').forEach((row) => {
      const i = Number(row.dataset.i), r = it.items[i];
      const inp = row.querySelector('.cv-row-inp'); inp.value = r.t || '';
      let pushed = false, timer = null;
      inp.addEventListener('input', () => { if (!pushed) { cvPush(); pushed = true; } r.t = inp.value; clearTimeout(timer); timer = setTimeout(cvSave, 700); });
      inp.addEventListener('blur', () => { pushed = false; });
      inp.addEventListener('focus', () => { if (!cv.sel.has(it.id)) cvSetSel([it.id]); });
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); cvTodoAdd(it, i + 1); }
        else if (e.key === 'Backspace' && !inp.value && it.items.length > 0) { e.preventDefault(); cvTodoDel(it, i); }
      });
      row.querySelector('.cv-chk').addEventListener('change', (e) => {
        if (!edit) return;
        cvPush(); r.done = e.target.checked; row.classList.toggle('done', r.done);
        const d = it.items.filter((x) => x.done).length, t = it.items.length;
        el.querySelector('.cv-prog span').style.width = (t ? Math.round((d / t) * 100) : 0) + '%';
        cvSave();
      });
      row.querySelector('.cv-row-del').addEventListener('click', () => { if (edit) cvTodoDel(it, i); });
    });
    const add = el.querySelector('.cv-add-row');
    if (add) add.addEventListener('click', () => cvTodoAdd(it, (it.items || []).length));
  } else if (it.type === 'link') {
    el.innerHTML = `${grip}<input class="cv-inp cv-link-title" ${ro} placeholder="Judul link" /><input class="cv-inp cv-link-url" ${ro} placeholder="https://…" />
      <a class="cv-link-open ${it.url ? '' : 'hidden'}" target="_blank" rel="noopener" title="Buka link">↗ <span></span></a>`;
    const t = el.querySelector('.cv-link-title'), u = el.querySelector('.cv-link-url'), a = el.querySelector('.cv-link-open');
    t.value = it.title || ''; u.value = it.url || '';
    const upd = () => { const fixed = cvFixUrl(it.url); a.classList.toggle('hidden', !fixed); a.href = fixed || '#'; a.querySelector('span').textContent = cvDomain(it.url); };
    upd();
    cvTextBind(t, it, 'title'); cvTextBind(u, it, 'url', upd);
  } else if (it.type === 'image') {
    if (free && (it.w || 220) < 90) el.classList.add('cv-tiny');
    el.innerHTML = `${cvImgHTML(it, !free)}${it.link ? `<a class="cv-img-open" href="${escapeHTML(it.link)}" target="_blank" rel="noopener" title="Buka file asli">↗</a>` : ''}`;
    if (edit) el.addEventListener('dblclick', (e) => { if (e.target.closest('.cv-img-open')) return; e.stopPropagation(); cvCropOpen(it); });
  } else if (it.type === 'color') {
    el.innerHTML = `${grip}<label class="cv-swatch-big" style="background:${escapeHTML(it.color || '#f7b2c0')}" title="Ubah warna"><input type="color" class="cv-color-in" ${edit ? '' : 'disabled'} value="${escapeHTML(/^#[0-9a-f]{6}$/i.test(it.color || '') ? it.color : '#f7b2c0')}" /></label>
      <div class="cv-color-meta"><button type="button" class="cv-hex" title="Salin kode warna">${escapeHTML((it.color || '#f7b2c0').toUpperCase())}</button><input class="cv-inp cv-color-name" ${ro} placeholder="Nama warna" /></div>`;
    const ci = el.querySelector('.cv-color-in'), sw = el.querySelector('.cv-swatch-big'), hex = el.querySelector('.cv-hex'), nm = el.querySelector('.cv-color-name');
    nm.value = it.title || ''; cvTextBind(nm, it, 'title');
    ci.addEventListener('input', () => { sw.style.background = ci.value; hex.textContent = ci.value.toUpperCase(); });
    ci.addEventListener('change', () => { cvPush(); it.color = ci.value; cvSave(); });
    hex.addEventListener('click', () => { try { navigator.clipboard.writeText(it.color || ''); showToast('Kode warna disalin: ' + (it.color || '')); } catch (e) { /* abaikan */ } });
  } else if (it.type === 'board') {
    const n = cvAll().filter((i) => i.board === it.id && i.type !== 'arrow').length;
    el.style.setProperty('--bd', it.color || '#cfeaff');
    el.innerHTML = `<div class="cv-board-ico">🗂</div><div class="cv-board-body"><input class="cv-inp cv-board-title" ${ro} placeholder="Nama board" /><div class="cv-board-count">${n} kartu · klik dua kali untuk membuka</div></div><button type="button" class="cv-board-open" title="Buka board">↳</button>`;
    const t = el.querySelector('.cv-board-title'); t.value = it.title || '';
    cvTextBind(t, it, 'title');
    el.querySelector('.cv-board-open').addEventListener('click', () => cvGoBoard(it.id));
    el.addEventListener('dblclick', (e) => { if (e.target.closest('input')) return; e.stopPropagation(); cvGoBoard(it.id); });
  } else if (it.type === 'column') {
    const kids = cvKids(it.id);
    el.style.setProperty('--cl', it.color || '#e9ecf5');
    el.innerHTML = `<div class="cv-col-head">${grip}<button type="button" class="cv-col-fold" title="Lipat / buka">${it.collapsed ? '▸' : '▾'}</button><input class="cv-inp cv-col-title" ${ro} placeholder="Judul kolom" /><span class="cv-col-n">${kids.length}</span></div>
      <div class="cv-col-body ${it.collapsed ? 'hidden' : ''}"></div>`;
    const t = el.querySelector('.cv-col-title'); t.value = it.title || '';
    cvTextBind(t, it, 'title');
    const body = el.querySelector('.cv-col-body');
    kids.forEach((k) => body.appendChild(cvBuild(k, false)));
    if (!kids.length && edit) body.insertAdjacentHTML('beforeend', '<div class="cv-col-empty">Seret kartu ke sini</div>');
    el.querySelector('.cv-col-fold').addEventListener('click', () => { cvPush(); it.collapsed = !it.collapsed; cvSave(); cvRender(); });
  }
  if (edit && free) el.insertAdjacentHTML('beforeend', '<div class="cv-resize" title="Ubah ukuran"></div>');
  if (edit && free && it.type === 'image') el.insertAdjacentHTML('beforeend', '<div class="cv-rot" title="Putar bebas (Shift = per 15°)">⟳</div>');
  if (free && it.type === 'image' && it.rot) el.style.transform = `rotate(${it.rot}deg)`;
  { const ed = cvEditorOf(it); if (ed) { const b = document.createElement('div'); b.className = 'cv-presence'; b.textContent = '✏️ ' + ed + ' sedang mengedit'; el.appendChild(b); el.classList.add('cv-busy'); } }
  return el;
}

function cvTodoAdd(it, at) {
  cvPush();
  it.items = it.items || [];
  it.items.splice(at, 0, { t: '', done: false });
  cvSave(); cvRender();
  const row = cvEl(it.id) && cvEl(it.id).querySelectorAll('.cv-row')[at];
  if (row) row.querySelector('.cv-row-inp').focus();
}
function cvTodoDel(it, i) {
  cvPush();
  it.items.splice(i, 1);
  cvSave(); cvRender();
  const rows = cvEl(it.id) && cvEl(it.id).querySelectorAll('.cv-row');
  if (rows && rows.length) rows[Math.max(0, i - 1)].querySelector('.cv-row-inp').focus();
}

let cvArrowTimer = 0;
function cvArrowsSoon() { cancelAnimationFrame(cvArrowTimer); cvArrowTimer = requestAnimationFrame(() => { if (cv) { cvRenderArrows(); cvPositionCtx(); } }); }

function cvRender() {
  if (!cv) return;
  const wrap = document.getElementById('cv-items');
  wrap.innerHTML = '';
  cvFree().forEach((it) => wrap.appendChild(cvBuild(it, true)));
  cvApplyTransform();
  cvRenderArrows();
  cvMarkSelection();
  cvRenderCrumbs();
  cvRenderCtx();
  cvUpdateHistoryBtns();
  cvGrowAll();
}

/** tinggi catatan/teks di kolom mengikuti isinya (diulang sebentar setelah font siap) */
function cvGrowAll() {
  const run = () => { if (!cv) return; cv.ov.querySelectorAll('.cv-child.cv-note .cv-ta, .cv-text .cv-ta').forEach(cvGrow); cvRenderArrows(); cvPositionCtx(); };
  requestAnimationFrame(run);
  setTimeout(run, 160);
}

/* ---------- panah ---------- */
function cvEdgePoint(r, tx, ty) {
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  const dx = tx - cx, dy = ty - cy;
  if (!dx && !dy) return { x: cx, y: cy };
  const k = Math.min((r.w / 2) / (Math.abs(dx) || 1e-9), (r.h / 2) / (Math.abs(dy) || 1e-9));
  return { x: cx + dx * k, y: cy + dy * k };
}

/**
 * Geometri panah (dipakai kanvas & ekspor PDF). A/B = { rect, anc } atau { pt }.
 * anc = titik tetap di tepi kartu (pecahan 0..1 dari kotak); tanpa anc = otomatis ke tepi terdekat.
 * bend = lengkung (px, tegak lurus garis); titik tengah lengkung = mid.
 */
function cvArrowGeom(A, B, bend) {
  const ctr = (E) => (E.rect ? { x: E.rect.x + E.rect.w / 2, y: E.rect.y + E.rect.h / 2 } : E.pt);
  const fix = (E) => (E.rect && E.anc ? { x: E.rect.x + E.anc.x * E.rect.w, y: E.rect.y + E.anc.y * E.rect.h } : null);
  bend = bend || 0;
  let p1 = fix(A) || ctr(A), p2 = fix(B) || ctr(B);
  const ctl = () => {
    const mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2, len = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1;
    const nx = -(p2.y - p1.y) / len, ny = (p2.x - p1.x) / len;
    return { x: mx + nx * bend * 2, y: my + ny * bend * 2, mx, my, nx, ny };
  };
  let c = ctl();
  const tA = bend ? c : p2, tB = bend ? c : p1;
  if (A.rect && !A.anc) p1 = cvEdgePoint(A.rect, tA.x, tA.y);
  if (B.rect && !B.anc) p2 = cvEdgePoint(B.rect, tB.x, tB.y);
  c = ctl();
  const mid = { x: c.mx + c.nx * bend, y: c.my + c.ny * bend };
  const d = bend ? `M${p1.x},${p1.y} Q${c.x},${c.y} ${p2.x},${p2.y}` : `M${p1.x},${p1.y} L${p2.x},${p2.y}`;
  return { p1, p2, c, mid, d };
}

/** titik tempel ujung panah pada kartu: null = otomatis (lepas di tengah), selain itu titik tepi terdekat */
function cvAnchorAt(r, pt) {
  let fx = (pt.x - r.x) / r.w, fy = (pt.y - r.y) / r.h;
  if (fx > 0.3 && fx < 0.7 && fy > 0.3 && fy < 0.7) return null;
  fx = Math.max(0, Math.min(1, fx)); fy = Math.max(0, Math.min(1, fy));
  if (fx > 0 && fx < 1 && fy > 0 && fy < 1) { // di dalam: dorong ke tepi terdekat
    const dl = fx * r.w, dr = (1 - fx) * r.w, dt = fy * r.h, db = (1 - fy) * r.h, m = Math.min(dl, dr, dt, db);
    if (m === dl) fx = 0; else if (m === dr) fx = 1; else if (m === dt) fy = 0; else fy = 1;
  }
  return { x: +fx.toFixed(3), y: +fy.toFixed(3) };
}

/** dua ujung panah: menempel ke kartu (from/to) atau titik bebas (x1,y1 / x2,y2) */
function cvArrowEnds(a) {
  const get = (end) => {
    const ov = cv.arrowDrag && cv.arrowDrag.id === a.id && cv.arrowDrag.end === end ? cv.arrowDrag : null;
    const id = ov ? ov.hover : (end === 'a' ? a.from : a.to);
    if (id) { const el = cvEl(id); if (!el || el.offsetParent === null) return null; return { rect: cvElRect(el), anc: ov ? ov.anc : end === 'a' ? a.fa : a.ta }; }
    if (ov) return { pt: ov.pt };
    const x = end === 'a' ? a.x1 : a.x2, y = end === 'a' ? a.y1 : a.y2;
    return x === undefined ? null : { pt: { x, y } };
  };
  return [get('a'), get('b')];
}

function cvRenderArrows() {
  const svg = document.getElementById('cv-svg');
  if (!svg) return;
  const top = document.getElementById('cv-svg-top');
  [...svg.querySelectorAll('.cv-arrow')].forEach((n) => n.remove());
  if (top) top.innerHTML = '';
  const edit = cvCanEdit();
  cvHere().filter((i) => i.type === 'arrow').forEach((a) => {
    const [A, B] = cvArrowEnds(a);
    if (!A || !B) return;
    const geo = cvArrowGeom(A, B, a.bend);
    const { p1, p2 } = geo;
    const sel = cv.sel.has(a.id);
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('class', 'cv-arrow' + (sel ? ' selected' : '') + (a.dash ? ' dash' : ''));
    g.dataset.id = a.id;
    const r = 8 / cv.scale;
    g.innerHTML = `<path d="${geo.d}" class="cv-arrow-hit" style="stroke-width:${20 / cv.scale}px" /><path d="${geo.d}" class="cv-arrow-line" marker-end="url(#${sel ? 'cv-head-sel' : 'cv-head'})" />`;
    svg.appendChild(g);
    if (sel && edit && top) {
      const hg = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      const br = 6.5 / cv.scale;
      hg.innerHTML = `<rect class="cv-arrow-bend" x="${geo.mid.x - br}" y="${geo.mid.y - br}" width="${br * 2}" height="${br * 2}" rx="${br / 2}" transform="rotate(45 ${geo.mid.x} ${geo.mid.y})"><title>Seret untuk melengkungkan</title></rect><circle class="cv-arrow-handle" data-end="a" cx="${p1.x}" cy="${p1.y}" r="${r}" /><circle class="cv-arrow-handle" data-end="b" cx="${p2.x}" cy="${p2.y}" r="${r}" />`;
      top.appendChild(hg);
      hg.addEventListener('pointerdown', (e) => {
        e.stopPropagation(); e.preventDefault();
        if (!edit) return;
        if (e.target.closest('.cv-arrow-bend')) return cvStartArrowBend(e, a);
        const h = e.target.closest('.cv-arrow-handle');
        if (h) cvStartArrowEnd(e, a, h.dataset.end);
      });
    }
    g.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      const h = e.target.closest('.cv-arrow-handle');
      if (!cv.sel.has(a.id) || cv.sel.size > 1) cvSetSel([a.id]);
      if (!edit) return;
      e.preventDefault();
      if (h) cvStartArrowEnd(e, a, h.dataset.end);
      else if (!a.from && !a.to) cvStartArrowMove(e, a);
    });
  });
  cvGroupBox();
}

function cvStartArrowEnd(e, a, end) {
  cvPush(); dragActive = true; cv.dragging = true;
  document.getElementById('cv-ctx').classList.add('hidden');
  const otherId = end === 'a' ? a.to : a.from;
  cv.arrowDrag = { id: a.id, end, pt: cvToWorld(e.clientX, e.clientY), hover: null };
  const mark = () => cv.ov.querySelectorAll('#cv-items .drop-on').forEach((n) => n.classList.remove('drop-on'));
  const move = (ev) => {
    ev.preventDefault();
    const d = cv.arrowDrag; if (!d) return;
    d.pt = cvToWorld(ev.clientX, ev.clientY);
    mark(); d.hover = null; d.anc = null;
    let hit = null;
    for (const n of document.elementsFromPoint(ev.clientX, ev.clientY)) {
      const it = n.closest && n.closest('.cv-item');
      if (it && it.dataset.id !== otherId) { hit = it; break; }
    }
    if (!hit) { // dekat tepi kartu (di luar) tetap menempel
      const pad = 22 / cv.scale; let best = 0;
      cv.ov.querySelectorAll('#cv-items .cv-item').forEach((el) => {
        if (el.dataset.id === otherId || el.offsetParent === null) return;
        const r = cvElRect(el);
        if (d.pt.x < r.x - pad || d.pt.x > r.x + r.w + pad || d.pt.y < r.y - pad || d.pt.y > r.y + r.h + pad) return;
        const area = r.w * r.h; if (!hit || area < best) { hit = el; best = area; }
      });
    }
    if (hit) { d.hover = hit.dataset.id; d.anc = cvAnchorAt(cvElRect(hit), d.pt); hit.classList.add('drop-on'); }
    cvRenderArrows();
  };
  const up = () => {
    document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up);
    const d = cv.arrowDrag; cv.arrowDrag = null; mark();
    dragActive = false; cv.dragging = false;
    if (d) {
      const [kf, kx, ky, ka] = end === 'a' ? ['from', 'x1', 'y1', 'fa'] : ['to', 'x2', 'y2', 'ta'];
      if (d.hover) { a[kf] = d.hover; delete a[kx]; delete a[ky]; if (d.anc) a[ka] = d.anc; else delete a[ka]; }
      else { delete a[kf]; delete a[ka]; a[kx] = Math.round(d.pt.x); a[ky] = Math.round(d.pt.y); }
    }
    cvPruneArrows(); cvSave(); cvHint(''); cvRender();
    if (dragPendingRender) { const f = dragPendingRender; dragPendingRender = null; f(); }
  };
  document.addEventListener('pointermove', move, { passive: false });
  document.addEventListener('pointerup', up);
  document.addEventListener('pointercancel', up);
}

/** seret titik tengah = lengkungkan panah (dekat lurus = menempel lurus) */
function cvStartArrowBend(e, a) {
  cvPush(); dragActive = true; cv.dragging = true;
  document.getElementById('cv-ctx').classList.add('hidden');
  const move = (ev) => {
    ev.preventDefault();
    const [A, B] = cvArrowEnds(a); if (!A || !B) return;
    const g0 = cvArrowGeom(A, B, 0), P = cvToWorld(ev.clientX, ev.clientY);
    const len = Math.hypot(g0.p2.x - g0.p1.x, g0.p2.y - g0.p1.y) || 1;
    const nx = -(g0.p2.y - g0.p1.y) / len, ny = (g0.p2.x - g0.p1.x) / len;
    let b = Math.round((P.x - (g0.p1.x + g0.p2.x) / 2) * nx + (P.y - (g0.p1.y + g0.p2.y) / 2) * ny);
    if (Math.abs(b) < 8 / cv.scale) b = 0;
    if (b) a.bend = b; else delete a.bend;
    cvRenderArrows();
  };
  const up = () => {
    document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up);
    dragActive = false; cv.dragging = false; cvSave(); cvRender();
    if (dragPendingRender) { const f = dragPendingRender; dragPendingRender = null; f(); }
  };
  document.addEventListener('pointermove', move, { passive: false });
  document.addEventListener('pointerup', up);
  document.addEventListener('pointercancel', up);
}

/* ---------- ubah ukuran banyak kartu sekaligus ---------- */
function cvGroupItems() {
  return [...cv.sel].map(cvItem).filter((i) => i && !i.col && i.type !== 'arrow' && (i.board || '') === (cv.board || ''));
}
function cvGroupBox() {
  const world = document.getElementById('cv-world'); if (!world) return;
  let box = document.getElementById('cv-gbox');
  const items = cvCanEdit() && !cv.dragging ? cvGroupItems() : [];
  cv.ov.classList.toggle('cv-multi', items.length >= 2);
  if (items.length < 2) { if (box) box.remove(); return; }
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
  items.forEach((i) => { const el = cvEl(i.id); const h = el ? el.offsetHeight : i.h || 100; l = Math.min(l, i.x); t = Math.min(t, i.y); r = Math.max(r, i.x + (el ? el.offsetWidth : i.w || 220)); b = Math.max(b, i.y + h); });
  if (!box) {
    box = document.createElement('div'); box.id = 'cv-gbox'; box.className = 'cv-gbox';
    box.innerHTML = '<div class="cv-gbox-h" title="Ubah ukuran semua yang dipilih"></div>';
    box.querySelector('.cv-gbox-h').addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); cvStartGroupResize(e); });
    world.appendChild(box);
  }
  Object.assign(box.style, { left: l - 6 + 'px', top: t - 6 + 'px', width: r - l + 12 + 'px', height: b - t + 12 + 'px' });
  box.dataset.l = l; box.dataset.t = t; box.dataset.w = r - l;
}
function cvStartGroupResize(e) {
  const box = document.getElementById('cv-gbox'); if (!box) return;
  cvPush(); dragActive = true; cv.dragging = true;
  document.getElementById('cv-ctx').classList.add('hidden');
  const ox = +box.dataset.l, oy = +box.dataset.t, ow = +box.dataset.w || 1, sx = e.clientX;
  const items = cvGroupItems().map((i) => ({ it: i, x: i.x, y: i.y, w: i.w || 220, h: i.h, el: cvEl(i.id) }));
  const ids = new Set(items.map((g) => g.it.id));
  const arrows = cvHere().filter((i) => i.type === 'arrow' && cv.sel.has(i.id)).map((a) => ({ a, x1: a.x1, y1: a.y1, x2: a.x2, y2: a.y2, bend: a.bend }));
  box.remove();
  const move = (ev) => {
    ev.preventDefault();
    const k = Math.max(0.05, (ow + (ev.clientX - sx) / cv.scale) / ow);
    items.forEach((g) => {
      const it = g.it;
      it.x = Math.round(ox + (g.x - ox) * k); it.y = Math.round(oy + (g.y - oy) * k);
      it.w = Math.max(it.type === 'image' ? 24 : 60, Math.round(g.w * k));
      if (g.h) it.h = Math.max(8, Math.round(g.h * k));
      if (g.el) { g.el.style.left = it.x + 'px'; g.el.style.top = it.y + 'px'; g.el.style.width = it.w + 'px'; if (g.h) g.el.style.height = it.h + 'px'; }
    });
    arrows.forEach((r) => {
      const a = r.a;
      if (r.x1 !== undefined) { a.x1 = Math.round(ox + (r.x1 - ox) * k); a.y1 = Math.round(oy + (r.y1 - oy) * k); }
      if (r.x2 !== undefined) { a.x2 = Math.round(ox + (r.x2 - ox) * k); a.y2 = Math.round(oy + (r.y2 - oy) * k); }
      if (r.bend) a.bend = Math.round(r.bend * k);
    });
    cvArrowsSoon();
  };
  const up = () => {
    document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up);
    dragActive = false; cv.dragging = false; cvSave(); cvRender();
    if (dragPendingRender) { const f = dragPendingRender; dragPendingRender = null; f(); }
  };
  document.addEventListener('pointermove', move, { passive: false });
  document.addEventListener('pointerup', up);
  document.addEventListener('pointercancel', up);
  void ids;
}

function cvStartArrowMove(e, a) {
  const sx = e.clientX, sy = e.clientY, o = { x1: a.x1, y1: a.y1, x2: a.x2, y2: a.y2 };
  let started = false;
  const move = (ev) => {
    if (!started) { if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return; started = true; cvPush(); dragActive = true; cv.dragging = true; document.getElementById('cv-ctx').classList.add('hidden'); }
    ev.preventDefault();
    const dx = (ev.clientX - sx) / cv.scale, dy = (ev.clientY - sy) / cv.scale;
    a.x1 = Math.round(o.x1 + dx); a.y1 = Math.round(o.y1 + dy); a.x2 = Math.round(o.x2 + dx); a.y2 = Math.round(o.y2 + dy);
    cvRenderArrows();
  };
  const up = () => {
    document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up);
    if (started) { dragActive = false; cv.dragging = false; cvSave(); cvRenderCtx(); if (dragPendingRender) { const f = dragPendingRender; dragPendingRender = null; f(); } }
  };
  document.addEventListener('pointermove', move, { passive: false });
  document.addEventListener('pointerup', up);
  document.addEventListener('pointercancel', up);
}

/* ---------- pilihan ---------- */
function cvMarkSelection() {
  cv.ov.querySelectorAll('#cv-items .cv-item').forEach((el) => el.classList.toggle('selected', cv.sel.has(el.dataset.id)));
  cv.ov.querySelectorAll('#cv-svg .cv-arrow').forEach((el) => el.classList.toggle('selected', cv.sel.has(el.dataset.id)));
  cv.ov.querySelectorAll('#cv-items .cv-from').forEach((el) => el.classList.remove('cv-from'));
  if (cv.arrowFrom) { const f = cvEl(cv.arrowFrom); if (f) f.classList.add('cv-from'); }
  cvGroupBox();
}

function cvSetSel(ids) {
  cv.sel = new Set(ids);
  cvMarkSelection();
  cvRenderArrows();
  cvRenderCtx();
}

/** bilah alat melayang di atas pilihan */
function cvRenderCtx() {
  const box = document.getElementById('cv-ctx');
  if (!box) return;
  const items = [...cv.sel].map(cvItem).filter(Boolean);
  if (!items.length || !cvCanEdit() || cv.dragging) { box.classList.add('hidden'); box.innerHTML = ''; return; }
  const one = items.length === 1 ? items[0] : null;
  let h = '';
  const colorable = items.every((i) => ['note', 'board', 'column'].includes(i.type));
  if (colorable) h += `<span class="cv-ctx-colors">${CV_COLORS.map((c) => `<button type="button" class="cv-sw" data-color="${c}" style="background:${c}" title="Warna"></button>`).join('')}</span>`;
  if (one && one.type === 'text') h += '<button type="button" data-ctx="size" title="Ukuran teks">Aa</button>';
  if (one && one.type === 'board') h += '<button type="button" data-ctx="open" title="Buka board">↳ Buka</button>';
  if (items.every((i) => i.type === 'image')) {
    h += '<button type="button" data-ctx="fliph" title="Balik horizontal">⇋</button><button type="button" data-ctx="flipv" title="Balik vertikal">⇵</button>';
    if (one) h += '<button type="button" data-ctx="crop" title="Potong (hanya tampilan, file asli tetap)">✂</button>';
    if (items.some(cvImgEdited)) h += '<button type="button" data-ctx="imgreset" title="Kembalikan gambar seperti asli">↺</button>';
  }
  if (items.some((i) => i.type !== 'arrow')) h += '<button type="button" data-ctx="arrow" title="Buat panah dari kartu ini">↗</button><button type="button" data-ctx="dup" title="Duplikat (Ctrl+D)">⧉</button>';
  if (items.some((i) => !i.col && i.type !== 'arrow')) h += '<button type="button" data-ctx="front" title="Bawa ke depan">⬆</button><button type="button" data-ctx="back" title="Kirim ke belakang">⬇</button>';
  if (items.length > 1 && items.every((i) => !i.col && i.type !== 'arrow')) h += '<button type="button" data-ctx="alignx" title="Ratakan kiri">⇤</button><button type="button" data-ctx="aligny" title="Ratakan atas">⇥</button><button type="button" data-ctx="stack" title="Susun ke dalam kolom baru">▥+</button>';
  if (one && one.type === 'arrow') h += `<button type="button" data-ctx="curve" title="${one.bend ? 'Jadikan lurus' : 'Lengkungkan'}">${one.bend ? '╱' : '⌒'}</button><button type="button" data-ctx="rev" title="Balik arah">⇄</button><button type="button" data-ctx="dash" title="Garis putus-putus">${one.dash ? '━' : '┅'}</button>`;
  h += '<button type="button" data-ctx="del" title="Hapus (Del)">🗑</button>';
  box.innerHTML = h;
  box.classList.remove('hidden');
  box.querySelectorAll('.cv-sw').forEach((b) => b.addEventListener('click', () => cvSetColor(b.dataset.color)));
  box.querySelectorAll('[data-ctx]').forEach((b) => b.addEventListener('click', () => cvCtxAction(b.dataset.ctx)));
  cvPositionCtx();
}

function cvPositionCtx() {
  const box = document.getElementById('cv-ctx');
  if (!box || box.classList.contains('hidden')) return;
  const els = [...cv.sel].map((id) => cvEl(id)).filter(Boolean).map((e) => (e.classList.contains('cv-child') ? e.closest('.cv-column') || e : e));
  const arrows = [...cv.sel].map((id) => cv.ov.querySelector(`#cv-svg .cv-arrow[data-id="${id}"] .cv-arrow-line`)).filter(Boolean);
  const rects = els.concat(arrows).map((e) => e.getBoundingClientRect());
  if (!rects.length) { box.classList.add('hidden'); return; }
  const vp = document.getElementById('cv-viewport').getBoundingClientRect();
  const l = Math.min(...rects.map((r) => r.left)), r2 = Math.max(...rects.map((r) => r.right)), t = Math.min(...rects.map((r) => r.top)), b = Math.max(...rects.map((r) => r.bottom));
  const bw = box.offsetWidth, bh = box.offsetHeight;
  let x = (l + r2) / 2 - vp.left - bw / 2, y = t - vp.top - bh - 10;
  if (y < 4) y = b - vp.top + 10;
  x = Math.max(4, Math.min(vp.width - bw - 4, x)); y = Math.max(4, Math.min(vp.height - bh - 4, y));
  box.style.left = x + 'px'; box.style.top = y + 'px';
}

function cvSetColor(color) {
  if (!cvCanEdit()) return;
  cvPush();
  [...cv.sel].map(cvItem).filter((i) => i && ['note', 'board', 'column'].includes(i.type)).forEach((i) => { i.color = color; });
  cvSave(); cvRender();
}

function cvCtxAction(a) {
  const items = [...cv.sel].map(cvItem).filter(Boolean);
  if (a === 'del') return cvDeleteSelected();
  if (a === 'dup') return cvDuplicate();
  if (a === 'arrow') { cv.mode = 'arrow'; cv.arrowFrom = items[0] && items[0].type !== 'arrow' ? items[0].id : null; cvMarkSelection(); cvHint(cv.arrowFrom ? 'Sekarang klik kartu tujuan. Esc untuk batal.' : 'Panah: klik kartu asal, lalu kartu tujuan.'); return; }
  if (a === 'open') { if (items[0]) cvGoBoard(items[0].id); return; }
  if (a === 'fliph') return cvFlip('h');
  if (a === 'flipv') return cvFlip('v');
  if (a === 'crop') return cvCropOpen(items[0]);
  if (a === 'imgreset') return cvImgReset();
  if (a === 'rev' && items[0]) {
    const r = items[0]; cvPush();
    [r.from, r.to] = [r.to, r.from]; [r.x1, r.x2] = [r.x2, r.x1]; [r.y1, r.y2] = [r.y2, r.y1]; [r.fa, r.ta] = [r.ta, r.fa];
    if (r.bend) r.bend = -r.bend;
    ['from', 'to', 'x1', 'x2', 'y1', 'y2', 'fa', 'ta'].forEach((k) => { if (r[k] === undefined) delete r[k]; });
    cvSave(); cvRender(); return;
  }
  if (a === 'curve' && items[0]) { cvPush(); if (items[0].bend) delete items[0].bend; else items[0].bend = 50; cvSave(); cvRender(); return; }
  if (a === 'dash' && items[0]) { cvPush(); items[0].dash = !items[0].dash; cvSave(); cvRender(); return; }
  if (a === 'size') { const it = items[0]; cvPush(); it.size = it.size === 's' ? 'm' : it.size === 'm' ? 'l' : it.size === 'l' ? 'xl' : 's'; cvSave(); cvRender(); return; }
  if (a === 'front' || a === 'back') {
    cvPush();
    const free = items.filter((i) => !i.col && i.type !== 'arrow');
    if (a === 'front') { let z = cvMaxZ(); free.forEach((i) => { i.z = ++z; }); }
    else { const all = cvAll(); const mn = all.reduce((m, i) => Math.min(m, i.z || 0), 0); let z = mn - free.length - 1; free.forEach((i) => { i.z = ++z; }); }
    cvSave(); cvRender(); return;
  }
  if (a === 'alignx') { cvPush(); const m = Math.min(...items.map((i) => i.x)); items.forEach((i) => { i.x = m; }); cvSave(); cvRender(); return; }
  if (a === 'aligny') { cvPush(); const m = Math.min(...items.map((i) => i.y)); items.forEach((i) => { i.y = m; }); cvSave(); cvRender(); return; }
  if (a === 'stack') return cvStackIntoColumn(items);
}

function cvStackIntoColumn(items) {
  const cards = items.filter((i) => i.type !== 'column' && i.type !== 'arrow' && !i.col);
  if (!cards.length) return;
  cvPush();
  const sorted = cards.slice().sort((a, b) => a.y - b.y || a.x - b.x);
  const col = { id: cvNewId(), cardId: cv.card.id, board: cv.board, type: 'column', x: Math.min(...cards.map((i) => i.x)), y: Math.min(...cards.map((i) => i.y)), w: 260, title: 'Kolom', color: '#e9ecf5', z: cvMaxZ() + 1 };
  appState.wfBriefItems.push(col);
  sorted.forEach((c, i) => { c.col = col.id; c.ord = i; });
  cvPruneArrows(); cvSave(); cvRender(); cvSetSel([col.id]);
}

/* ---------- membuat kartu ---------- */
function cvSpot() {
  const vp = document.getElementById('cv-viewport').getBoundingClientRect();
  const c = cvToWorld(vp.left + vp.width / 2, vp.top + vp.height / 2);
  const n = cvFree().length % 6;
  return { x: Math.round(c.x - 110 + n * 16), y: Math.round(c.y - 70 + n * 16) };
}

/** drop = { x, y, col, board } — col: tambahkan ke akhir kolom, board: simpan di board lain */
function cvCreate(type, drop, extra) {
  if (!cvCanEdit()) return null;
  if (type === 'arrow') {
    cvPush();
    const s0 = drop && drop.x !== undefined ? { x: drop.x, y: drop.y } : (() => { const q = cvSpot(); return { x: q.x, y: q.y + 70 }; })();
    const ar = { id: cvNewId(), cardId: cv.card.id, board: (drop && drop.board !== undefined ? drop.board : cv.board) || '', type: 'arrow', x1: Math.round(s0.x), y1: Math.round(s0.y), x2: Math.round(s0.x + 180), y2: Math.round(s0.y) };
    appState.wfBriefItems.push(ar);
    cvSave(); cvRender(); cvSetSel([ar.id]);
    cvHint('Seret titik biru di ujung panah ke kartu. Lepas di tepi = titik tetap, di tengah = otomatis. Titik tengah = lengkungkan.', 6000);
    return ar;
  }
  cvPush();
  const sp = drop && drop.x !== undefined ? { x: Math.round(drop.x), y: Math.round(drop.y) } : cvSpot();
  const it = { id: cvNewId(), cardId: cv.card.id, board: (drop && drop.board !== undefined ? drop.board : cv.board) || '', type, x: sp.x, y: sp.y, w: 220, z: cvMaxZ() + 1 };
  if (type === 'note') { it.h = 150; it.text = ''; it.color = CV_COLORS[0]; }
  else if (type === 'text') { it.w = 280; it.text = ''; it.size = 'm'; }
  else if (type === 'todo') { it.w = 250; it.title = ''; it.items = [{ t: '', done: false }]; }
  else if (type === 'link') { it.w = 260; it.title = ''; it.url = ''; }
  else if (type === 'color') { it.w = 150; it.color = ['#f7b2c0', '#a8d8ea', '#c3e8bd', '#ffd59e', '#d4b8f0'][Math.floor(Math.random() * 5)]; it.title = ''; }
  else if (type === 'column') { it.w = 270; it.title = 'Kolom'; it.color = '#e9ecf5'; }
  else if (type === 'board') { it.w = 220; it.title = 'Board baru'; it.color = '#cfeaff'; }
  Object.assign(it, extra || {});
  if (drop && drop.col && type !== 'column') {
    const col = cvItem(drop.col);
    if (col) { it.col = col.id; it.board = col.board || ''; it.ord = drop.ord !== undefined ? drop.ord : cvKids(col.id).reduce((m, k) => Math.max(m, k.ord || 0), -1) + 1; delete it.z; }
  }
  appState.wfBriefItems.push(it);
  if (it.col && drop.ord !== undefined) cvRenumber(it.col);
  cvSave(); cvHint(''); cvRender(); cvSetSel([it.id]);
  const first = cvEl(it.id) && cvEl(it.id).querySelector('textarea, .cv-todo-title, .cv-link-url, .cv-col-title, .cv-board-title, .cv-color-name');
  if (first) { first.focus(); if (first.select && type !== 'note') first.select(); }
  return it;
}

function cvRenumber(colId) {
  cvAll().filter((i) => i.col === colId).sort((a, b) => (a.ord || 0) - (b.ord || 0)).forEach((k, i) => { k.ord = i; });
}

/** tambah cepat dari bar kiri: masuk ke kolom yang sedang dipilih, kalau ada */
function cvAddFromPalette(type) {
  const sel = cv.sel.size === 1 ? cvItem([...cv.sel][0]) : null;
  if (sel && sel.type === 'column' && type !== 'column') return cvCreate(type, { col: sel.id });
  return cvCreate(type);
}

/* ---------- gambar ---------- */
/** ukuran tampil kecil (ringan); file asli tetap di Drive dan dibuka lewat tombol ↗ */
const CV_THUMB_W = 640;
/* ---------- flip & crop (hanya tampilan di kanvas; file asli di Drive tidak diubah) ---------- */
function cvImgEdited(it) { return !!(it.flipH || it.flipV || it.crop || it.rot); }
function cvImgShown(it) { return !!(it.flipH || it.flipV || it.crop); }
function cvImgHTML(it, child) {
  const src = escapeHTML(cvThumbSrc(it.src, cvImgNeed(it))) + `" data-bk="${cvBucket(cvImgNeed(it))}`;
  if (!cvImgShown(it)) return `<img class="cv-img" draggable="false" alt="" loading="lazy" referrerpolicy="no-referrer" src="${src}" />`;
  const tf = `scale(${it.flipH ? -1 : 1},${it.flipV ? -1 : 1})`;
  const tag = '<span class="cv-img-tag" title="Diedit di kanvas saja — file asli di Drive tetap">✎</span>';
  if (!it.crop) return `<img class="cv-img" draggable="false" alt="" loading="lazy" referrerpolicy="no-referrer" style="transform:${tf}" src="${src}" />${tag}`;
  const c = it.crop;
  const ar = it.ar && c.w && c.h ? (it.ar * c.w) / c.h : 0;
  const box = `transform:${tf};${child && ar ? `aspect-ratio:${ar.toFixed(4)};` : ''}`;
  const im = `position:absolute;max-width:none;object-fit:fill;width:${(100 / c.w).toFixed(4)}%;height:${(100 / c.h).toFixed(4)}%;left:${(-100 * c.x / c.w).toFixed(4)}%;top:${(-100 * c.y / c.h).toFixed(4)}%;`;
  return `<div class="cv-imgbox" style="${box}"><img class="cv-img" draggable="false" alt="" loading="lazy" referrerpolicy="no-referrer" style="${im}" src="${src}" /></div>${tag}`;
}
/** ukuran tampil kartu gambar mengikuti potongan; lebar tetap */
function cvImgFitBox(it) {
  if (!it.ar) return;
  const c = it.crop || { w: 1, h: 1 };
  it.h = Math.max(8, Math.round((it.w || 220) / ((it.ar * c.w) / c.h)));
}
function cvImgArOf(it) {
  if (it.ar) return Promise.resolve(it.ar);
  return loadImage(cvThumbSrc(it.src)).then((im) => { it.ar = im.naturalWidth / im.naturalHeight; return it.ar; }).catch(() => 0);
}
function cvFlip(axis) {
  const imgs = [...cv.sel].map(cvItem).filter((i) => i && i.type === 'image');
  if (!imgs.length || !cvCanEdit()) return;
  cvPush();
  imgs.forEach((i) => { const k = axis === 'h' ? 'flipH' : 'flipV'; if (i[k]) delete i[k]; else i[k] = true; });
  cvSave(); cvRender();
}
function cvImgReset() {
  const imgs = [...cv.sel].map(cvItem).filter((i) => i && i.type === 'image' && cvImgEdited(i));
  if (!imgs.length || !cvCanEdit()) return;
  cvPush();
  imgs.forEach((i) => { const had = !!i.crop; delete i.flipH; delete i.flipV; delete i.crop; delete i.rot; if (had) cvImgFitBox(i); });
  cvSave(); cvRender();
}

/** editor potong: kotak potong di atas gambar (yang sudah dibalik), simpan dalam koordinat gambar asli */
function cvCropOpen(it) {
  if (!it || it.type !== 'image' || !cvCanEdit()) return;
  const big = String(it.src || '').replace(/([?&]sz=w)\d+/, '$11600');
  const st = { fh: !!it.flipH, fv: !!it.flipV, r: null };
  const c0 = it.crop || { x: 0, y: 0, w: 1, h: 1 };
  // ubah ke koordinat tampil (setelah flip)
  st.r = { x: st.fh ? 1 - c0.x - c0.w : c0.x, y: st.fv ? 1 - c0.y - c0.h : c0.y, w: c0.w, h: c0.h };
  const ov = document.createElement('div');
  ov.className = 'cv-crop-ov';
  ov.innerHTML = `<div class="cv-crop-dlg">
    <div class="cv-crop-h"><b>✂ Potong &amp; balik</b><span class="cv-crop-note">Hanya tampilan di kanvas. File asli di Drive tidak berubah.</span></div>
    <div class="cv-crop-stage"><div class="cv-crop-wrap"><img alt="" draggable="false" referrerpolicy="no-referrer" />
      <div class="cv-crop-r"><i data-h="nw"></i><i data-h="ne"></i><i data-h="sw"></i><i data-h="se"></i></div></div></div>
    <div class="cv-crop-f">
      <button type="button" data-a="fh" title="Balik horizontal">⇋ Balik H</button><button type="button" data-a="fv" title="Balik vertikal">⇵ Balik V</button>
      <button type="button" data-a="all" title="Pilih seluruh gambar">⛶ Penuh</button>
      <span class="sp"></span><button type="button" data-a="no">Batal</button><button type="button" class="pri" data-a="ok">Simpan</button>
    </div></div>`;
  document.body.appendChild(ov);
  const img = ov.querySelector('img'), wrap = ov.querySelector('.cv-crop-wrap'), rEl = ov.querySelector('.cv-crop-r');
  const paint = () => {
    img.style.transform = `scale(${st.fh ? -1 : 1},${st.fv ? -1 : 1})`;
    const r = st.r;
    rEl.style.left = r.x * 100 + '%'; rEl.style.top = r.y * 100 + '%'; rEl.style.width = r.w * 100 + '%'; rEl.style.height = r.h * 100 + '%';
  };
  img.onerror = () => { if (img.src !== cvThumbSrc(it.src)) img.src = cvThumbSrc(it.src); };
  img.onload = () => { if (!it.ar || Math.abs(it.ar - img.naturalWidth / img.naturalHeight) > 0.01) st.ar = img.naturalWidth / img.naturalHeight; paint(); };
  img.src = big || it.src;
  paint();
  const close = () => { document.removeEventListener('keydown', key, true); ov.remove(); };
  const flip = (k) => { const r = st.r; if (k === 'h') { st.fh = !st.fh; r.x = 1 - r.x - r.w; } else { st.fv = !st.fv; r.y = 1 - r.y - r.h; } paint(); };
  const ok = () => {
    const r = st.r, full = r.w > 0.995 && r.h > 0.995;
    const crop = full ? null : { x: +(st.fh ? 1 - r.x - r.w : r.x).toFixed(4), y: +(st.fv ? 1 - r.y - r.h : r.y).toFixed(4), w: +r.w.toFixed(4), h: +r.h.toFixed(4) };
    cvPush();
    if (st.ar) it.ar = +st.ar.toFixed(4);
    if (st.fh) it.flipH = true; else delete it.flipH;
    if (st.fv) it.flipV = true; else delete it.flipV;
    if (crop) it.crop = crop; else delete it.crop;
    cvImgFitBox(it);
    close(); cvSave(); cvRender(); cvSetSel([it.id]);
  };
  const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); ok(); } else e.stopPropagation(); };
  document.addEventListener('keydown', key, true);
  ov.addEventListener('pointerdown', (e) => { if (e.target === ov) close(); });
  ov.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => {
    const a = b.dataset.a;
    if (a === 'fh') flip('h'); else if (a === 'fv') flip('v'); else if (a === 'all') { st.r = { x: 0, y: 0, w: 1, h: 1 }; paint(); } else if (a === 'no') close(); else if (a === 'ok') ok();
  }));
  // seret kotak / sudut
  rEl.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    const h = e.target.dataset.h || 'move';
    const box = wrap.getBoundingClientRect(), o = { ...st.r }, sx = e.clientX, sy = e.clientY, MIN = 0.04;
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const move = (ev) => {
      const dx = (ev.clientX - sx) / box.width, dy = (ev.clientY - sy) / box.height;
      const r = { ...o };
      if (h === 'move') { r.x = clamp(o.x + dx, 0, 1 - o.w); r.y = clamp(o.y + dy, 0, 1 - o.h); }
      else {
        if (h.includes('w')) { const x = clamp(o.x + dx, 0, o.x + o.w - MIN); r.w = o.x + o.w - x; r.x = x; }
        if (h.includes('e')) r.w = clamp(o.w + dx, MIN, 1 - o.x);
        if (h.includes('n')) { const y = clamp(o.y + dy, 0, o.y + o.h - MIN); r.h = o.y + o.h - y; r.y = y; }
        if (h.includes('s')) r.h = clamp(o.h + dy, MIN, 1 - o.y);
      }
      st.r = r; paint();
    };
    const up = () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up); };
    document.addEventListener('pointermove', move); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up);
  });
  // seret di area kosong gambar = buat kotak baru
  wrap.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.cv-crop-r')) return;
    e.preventDefault();
    const box = wrap.getBoundingClientRect();
    const p = (ev) => ({ x: Math.max(0, Math.min(1, (ev.clientX - box.left) / box.width)), y: Math.max(0, Math.min(1, (ev.clientY - box.top) / box.height)) });
    const a = p(e);
    const move = (ev) => { const b = p(ev); const w = Math.abs(b.x - a.x), hh = Math.abs(b.y - a.y); if (w < 0.02 || hh < 0.02) return; st.r = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w, h: hh }; paint(); };
    const up = () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up); };
    document.addEventListener('pointermove', move); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up);
  });
}

function cvThumbSrc(src, need) { return String(src || '').replace(/([?&]sz=w)\d+/, '$1' + (need ? cvBucket(need) : CV_THUMB_W)); }
/* resolusi thumbnail mengikuti ukuran tampil (gambar besar/zoom tetap tajam, gambar kecil tetap ringan) */
function cvBucket(n) { return n <= 640 ? 640 : n <= 1280 ? 1280 : n <= 1920 ? 1920 : 2560; }
function cvImgNeed(it) { return ((it.w || 220) / (it.crop ? it.crop.w : 1)) * (window.devicePixelRatio || 1) * Math.max(1, cv.scale || 1); }
let cvSharpT = 0;
function cvSharpenSoon() {
  clearTimeout(cvSharpT);
  cvSharpT = setTimeout(() => {
    if (!cv || !cv.ov) return;
    cv.ov.querySelectorAll('.cv-image').forEach((el) => {
      const it = cvItem(el.dataset.id), img = el.querySelector('img.cv-img');
      if (!it || !img || !/[?&]sz=w\d+/.test(it.src || '')) return;
      const bk = cvBucket(cvImgNeed(it));
      if (bk <= (+img.dataset.bk || CV_THUMB_W)) return;
      const nu = cvThumbSrc(it.src, cvImgNeed(it)), pre = new Image();
      pre.referrerPolicy = 'no-referrer';
      pre.onload = () => { if (img.isConnected) { img.src = nu; img.dataset.bk = bk; } };
      pre.src = nu;
    });
  }, 350);
}

/** taruh satu gambar di kanvas */
function cvPlaceImage(p, base, n, intoCol) {
  const k = Math.min(1, 300 / p.w);
  cvPush();
  const it = { id: cvNewId(), cardId: cv.card.id, board: cv.board, type: 'image', x: Math.round(base.x + (n % 8) * 24), y: Math.round(base.y + (n % 8) * 24), w: Math.round(p.w * k), h: Math.round(p.h * k), src: p.src, link: p.link || '', z: cvMaxZ() + 1 };
  if (intoCol) { const col = cvItem(intoCol); if (col) { it.col = col.id; it.board = col.board || ''; it.ord = cvKids(col.id).reduce((m, kk) => Math.max(m, kk.ord || 0), -1) + 1; } }
  appState.wfBriefItems.push(it);
  return it;
}

async function cvAddFiles(files, at, drop) {
  if (!cvCanEdit()) return;
  const imgs = files.filter((f) => f.type.startsWith('image/'));
  if (!imgs.length) { showToast('Hanya gambar yang bisa ditaruh di kanvas. File lain: unggah lewat kartu.'); return; }
  const base = at || cvSpot();
  const sel = cv.sel.size === 1 ? cvItem([...cv.sel][0]) : null;
  const intoCol = (drop && drop.col) || (!at && sel && sel.type === 'column' ? sel.id : '');
  const mk = cv.card.marketId && getMarkets().find((m) => m.id === cv.card.marketId);
  const card = cv.card;
  let doneN = 0; const total = imgs.length; const results = new Array(total);
  const prep = async (f, i) => {
    try {
      let src, link = '', w, h;
      if (mk && mk.storageUrl) {
        const up = await uploadToMarket(mk.id, f, wfFolderOf(card));
        wfRegisterUpload(card, up, f.size);          // ikut tercatat di tab File kartu
        src = driveThumbUrl(up.id, CV_THUMB_W); link = up.url;
        const img = await loadImage(URL.createObjectURL(f));
        w = img.naturalWidth; h = img.naturalHeight;
      } else {
        const inl = cvAll().filter((x) => x.type === 'image' && (x.src || '').startsWith('data:')).length;
        if (inl + i >= 8) throw new Error('Sudah 8 gambar kecil di brief ini. Isi URL penyimpanan market agar bisa lebih banyak.');
        ({ src, w, h } = await compressForInline(f));
      }
      results[i] = { src, link, w, h };
    } catch (err) { results[i] = { error: err.message || 'Gagal menambah gambar' }; }
    doneN++;
    if (cv && cv.card === card) cvHint(`Mengunggah gambar ${doneN}/${total}…`);
  };
  cvHint(`Mengunggah gambar 0/${total}…`);
  // unggah 3 paralel, lalu tempatkan sesuai urutan
  const queue = imgs.map((f, i) => [f, i]);
  const worker = async () => { while (queue.length) { const [f, i] = queue.shift(); await prep(f, i); } };
  await Promise.all([worker(), worker(), worker()]);
  if (!cv || cv.card !== card) { syncToCloudIfConfigured(); return; }
  const added = [];
  const errs = new Set();
  results.forEach((r, n) => {
    if (!r) return;
    if (r.error) { errs.add(r.error); return; }
    added.push(cvPlaceImage(r, base, n, intoCol).id);
  });
  errs.forEach((m) => showToast(m));
  if (added.length) { cvSave(); cvRender(); cvSetSel(added); }
  cvHint('');
  const gl = document.getElementById('cv-gal'); if (gl && !gl.classList.contains('hidden')) cvGalDraw();
}

/* ---------- galeri: file kartu (= isi folder Drive) ---------- */
function cvGalFiles() {
  return wfFilesOf(cv.card).filter((f) => f.url && (IMG_EXT_RE.test(f.name || '') || /^image\//.test(f.mime || '')) && driveIdOf(f.url));
}
function cvGalDraw() {
  const box = document.getElementById('cv-gal-grid');
  if (!box) return;
  const used = new Set(cvAll().filter((i) => i.type === 'image' && i.link).map((i) => driveIdOf(i.link)).filter(Boolean));
  const fl = cvGalFiles();
  box.innerHTML = fl.length ? fl.map((f) => { const id = driveIdOf(f.url); return `<button type="button" class="cv-gal-it ${used.has(id) ? 'on' : ''}" data-gid="${escapeHTML(id)}" title="${escapeHTML(f.name)} — klik untuk menaruh di kanvas"><img loading="lazy" referrerpolicy="no-referrer" alt="" src="${escapeHTML(driveThumbUrl(id, 240))}" /></button>`; }).join('') : '<p class="cv-gal-msg" style="grid-column:1/3">Belum ada gambar di folder kartu ini. Unggah lewat tab File atau seret gambar ke kanvas.</p>';
  box.querySelectorAll('.cv-gal-it').forEach((b) => b.addEventListener('click', () => cvGalAdd([b.dataset.gid])));
}
async function cvGalAdd(gids) {
  if (!cvCanEdit()) return;
  const files = cvGalFiles().filter((f) => gids.includes(driveIdOf(f.url)));
  const base = cvSpot(); const added = [];
  let n = 0;
  for (const f of files) {
    const id = driveIdOf(f.url);
    try {
      const img = await loadImage(driveThumbUrl(id, CV_THUMB_W));
      added.push(cvPlaceImage({ src: driveThumbUrl(id, CV_THUMB_W), link: f.url, w: img.naturalWidth, h: img.naturalHeight }, base, n++, '').id);
    } catch (err) { showToast('Gambar tidak bisa dimuat: ' + (f.name || '')); }
  }
  if (added.length) { cvSave(); cvRender(); cvSetSel(added); cvGalDraw(); }
}
async function cvGalSync(force) {
  const msg = document.getElementById('cv-gal-msg');
  if (msg) msg.textContent = 'Membaca folder Drive…';
  const r = await wfSyncDriveFolder(cv.card, { force });
  if (!cv) return;
  if (msg) msg.textContent = r.nostore ? 'Kartu ini belum punya Market dengan penyimpanan Drive.' : r.error ? (r.outdated ? '⚠ Storage.gs perlu diperbarui (aksi "list").' : '⚠ ' + r.error) : r.added ? `${r.added} file baru dari Drive` : 'Sudah sama dengan folder Drive';
  cvGalDraw();
}
function cvToggleGallery() {
  const g = document.getElementById('cv-gal');
  if (!g) return;
  const open = g.classList.contains('hidden');
  g.classList.toggle('hidden', !open);
  if (open) { cvGalDraw(); cvGalSync(false); }
}

/* ---------- hapus / duplikat / salin ---------- */
function cvDeleteSelected() {
  if (!cv.sel.size || !cvCanEdit()) return;
  cvPush();
  const fam = cvFamily([...cv.sel]);
  const cols = [...cv.sel].map(cvItem).filter((i) => i && i.col).map((i) => i.col);
  appState.wfBriefItems = appState.wfBriefItems.filter((i) => !(i.cardId === cv.card.id && fam.has(i.id)));
  cols.forEach(cvRenumber);
  cv.sel = new Set(); cvSave(); cvRender();
}

/** salin item + turunannya dengan id baru; kembalikan { items, tops } (belum dimasukkan ke state) */
function cvCloneSet(ids) {
  const fam = cvFamily(ids);
  const src = cvAll().filter((i) => fam.has(i.id));
  const map = new Map(src.map((i) => [i.id, cvNewId()]));
  const items = src.map((i) => {
    const c = JSON.parse(JSON.stringify(i));
    c.id = map.get(i.id);
    if (c.col && map.has(c.col)) c.col = map.get(c.col);
    if (c.board && map.has(c.board)) c.board = map.get(c.board);
    if (c.type === 'arrow') { c.from = map.get(c.from) || c.from; c.to = map.get(c.to) || c.to; }
    return c;
  }).filter((c) => {
    if (c.type !== 'arrow') return true;
    const nv = new Set(map.values());
    return (!c.from || nv.has(c.from)) && (!c.to || nv.has(c.to));
  });
  const topIds = ids.map((id) => map.get(id)).filter(Boolean);
  return { items, tops: topIds };
}

function cvDuplicate() {
  if (!cv.sel.size || !cvCanEdit()) return;
  const ids = [...cv.sel].filter((id) => { const i = cvItem(id); return i && (i.type !== 'arrow' || (!i.from && !i.to)); });
  if (!ids.length) return;
  cvPush();
  const { items, tops } = cvCloneSet(ids);
  items.forEach((c) => {
    if (tops.includes(c.id)) {
      if (c.type === 'arrow') { c.x1 += 24; c.y1 += 24; c.x2 += 24; c.y2 += 24; }
      else if (c.col) { c.ord = (c.ord || 0) + 0.5; } else { c.x += 24; c.y += 24; c.z = cvMaxZ() + 1; }
    }
  });
  items.forEach((c) => appState.wfBriefItems.push(c));
  [...new Set(items.filter((c) => tops.includes(c.id) && c.col).map((c) => c.col))].forEach(cvRenumber);
  cvSave(); cvRender(); cvSetSel(tops);
}

function cvCopy() {
  const ids = [...cv.sel].filter((id) => { const i = cvItem(id); return i && i.type !== 'arrow'; });
  if (!ids.length) return false;
  const fam = cvFamily(ids);
  cvClipboard = { items: JSON.parse(JSON.stringify(cvAll().filter((i) => fam.has(i.id)))), tops: ids };
  showToast(`${ids.length} kartu disalin. Tempel dengan Ctrl+V.`);
  return true;
}

function cvPasteItems() {
  if (!cvClipboard || !cvCanEdit()) return false;
  cvPush();
  const map = new Map(cvClipboard.items.map((i) => [i.id, cvNewId()]));
  const sel = cv.sel.size === 1 ? cvItem([...cv.sel][0]) : null;
  const intoCol = sel && sel.type === 'column' ? sel : null;
  const tops = [];
  const made = [];
  let z = cvMaxZ();
  cvClipboard.items.forEach((i) => {
    const c = JSON.parse(JSON.stringify(i));
    c.id = map.get(i.id); c.cardId = cv.card.id;
    if (c.type === 'arrow') { c.from = map.get(c.from) || c.from; c.to = map.get(c.to) || c.to; }
    if (c.col && map.has(c.col)) c.col = map.get(c.col);
    if (c.board && map.has(c.board)) c.board = map.get(c.board);
    if (cvClipboard.tops.includes(i.id)) {
      tops.push(c.id);
      if (intoCol && c.type !== 'column') { c.col = intoCol.id; c.board = intoCol.board || ''; c.ord = cvKids(intoCol.id).reduce((m, k) => Math.max(m, k.ord || 0), -1) + 1; delete c.z; }
      else { c.col = ''; delete c.ord; c.board = cv.board; c.x = (c.x || 0) + 30; c.y = (c.y || 0) + 30; c.z = ++z; }
    } else if (!(i.board && map.has(i.board))) c.board = cv.board;
    made.push(c);
    appState.wfBriefItems.push(c);
  });
  // isi kolom mengikuti board kolomnya; panah mengikuti board ujung asalnya
  made.forEach((c) => { if (c.col) { const p = cvItem(c.col); if (p) c.board = p.board || ''; } });
  made.forEach((c) => { if (c.type === 'arrow') { const f = cvItem(c.from); if (f) c.board = f.board || ''; } });
  cvPruneArrows();
  cvSave(); cvRender(); cvSetSel(tops);
  return true;
}

function cvPaste(e) {
  if (!cv || !cvCanEdit()) return;
  const a = document.activeElement;
  if (a && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT')) return;
  const files = [...(e.clipboardData ? e.clipboardData.files : [])];
  if (files.length) { e.preventDefault(); cvAddFiles(files); return; }
  const text = e.clipboardData ? (e.clipboardData.getData('text/plain') || '').trim() : '';
  if (text && !cvClipboard) {
    e.preventDefault();
    if (/^https?:\/\/\S+$/i.test(text)) cvCreate('link', null, { url: text, title: cvDomain(text) });
    else cvCreate('note', null, { text });
    return;
  }
  if (cvClipboard) { e.preventDefault(); cvPasteItems(); }
}

/* ---------- template ---------- */
const CV_TEMPLATES = [
  { name: '🎭 Brief Model (PNGTuber / Live2D / VTuber)', cols: [
    { title: '📌 Ringkasan', color: '#cfeaff', cards: [{ type: 'note', text: 'Klien / platform:\nNama karakter:\nDeadline:\nPaket / harga:', color: '#fff3a8' }] },
    { title: '🖼 Referensi', color: '#ffd6e0', cards: [{ type: 'note', text: 'Tempel gambar referensi (Ctrl+V) atau seret file ke kolom ini.', color: '#ffffff' }] },
    { title: '🎨 Palet Warna', color: '#e6dcff', cards: [{ type: 'color', color: '#f7b2c0', title: 'Rambut' }, { type: 'color', color: '#a8d8ea', title: 'Mata' }, { type: 'color', color: '#ffd59e', title: 'Outfit' }] },
    { title: '✅ Daftar Part', color: '#d6f5d6', cards: [{ type: 'todo', title: 'Pengerjaan', items: ['Lineart', 'Base color', 'Shading', 'Pisah layer', 'Rigging', 'Export & uji'] }] },
    { title: '🔁 Revisi', color: '#ffe0b3', cards: [{ type: 'note', text: 'Catat permintaan revisi di sini.', color: '#fff3a8' }] },
  ] },
  { name: '😀 Brief Emote', cols: [
    { title: '📌 Ringkasan', color: '#cfeaff', cards: [{ type: 'note', text: 'Klien / platform:\nJumlah emote:\nUkuran (28 / 56 / 112 px):\nStatis atau animasi:', color: '#fff3a8' }] },
    { title: '😀 Daftar Emote', color: '#ffd6e0', cards: [{ type: 'todo', title: 'Emote', items: ['Hype', 'Sad', 'Love', 'Laugh', 'Sleep'] }] },
    { title: '🖼 Referensi', color: '#e6dcff', cards: [{ type: 'note', text: 'Karakter / gaya acuan.', color: '#ffffff' }] },
  ] },
  { name: '🧩 Moodboard sederhana', cols: [
    { title: '✨ Gaya', color: '#e6dcff', cards: [] },
    { title: '🎨 Warna', color: '#ffd6e0', cards: [{ type: 'color', color: '#f7b2c0', title: '' }, { type: 'color', color: '#a8d8ea', title: '' }] },
    { title: '🖼 Referensi', color: '#cfeaff', cards: [] },
  ] },
];

function cvOpenTemplateMenu() {
  const m = document.getElementById('cv-tpl-menu');
  m.innerHTML = '<div class="cv-menu-title">Pilih template</div>' + CV_TEMPLATES.map((t, i) => `<button type="button" data-t="${i}">${t.name}</button>`).join('');
  m.classList.toggle('hidden');
  m.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { m.classList.add('hidden'); cvInsertTemplate(CV_TEMPLATES[Number(b.dataset.t)]); }));
}

function cvInsertTemplate(t) {
  cvPush();
  const here = cvFree();
  let x0 = 40, y0 = 40;
  if (here.length) { const els = here.map((i) => cvEl(i.id)).filter(Boolean).map(cvElRect); y0 = Math.round(Math.max(...els.map((r) => r.y + r.h)) + 60); x0 = Math.round(Math.min(...els.map((r) => r.x))); }
  let z = cvMaxZ();
  const made = [];
  t.cols.forEach((c, ci) => {
    const col = { id: cvNewId(), cardId: cv.card.id, board: cv.board, type: 'column', x: x0 + ci * 290, y: y0, w: 270, title: c.title, color: c.color, z: ++z };
    appState.wfBriefItems.push(col); made.push(col.id);
    c.cards.forEach((k, ki) => {
      const it = { id: cvNewId(), cardId: cv.card.id, board: cv.board, type: k.type, col: col.id, ord: ki, w: 250 };
      if (k.type === 'note') { it.text = k.text; it.color = k.color; it.h = 100; }
      if (k.type === 'todo') { it.title = k.title; it.items = k.items.map((s) => ({ t: s, done: false })); }
      if (k.type === 'color') { it.color = k.color; it.title = k.title; }
      appState.wfBriefItems.push(it);
    });
  });
  cvSave(); cvHint(''); cvRender(); cvSetSel(made);
  cvLater(() => cvFit());
}

/* ---------- tombol / aksi ---------- */
function cvAction(act) {
  const vp = document.getElementById('cv-viewport').getBoundingClientRect();
  if (act === 'close') return closeBrief();
  if (act === 'undo') return cvUndo();
  if (act === 'redo') return cvRedo();
  if (act === 'image') return document.getElementById('cv-file').click();
  if (act === 'gallery') return cvToggleGallery();
  if (act === 'template') return cvOpenTemplateMenu();
  if (act === 'arrow') { cv.mode = cv.mode === 'arrow' ? '' : 'arrow'; cv.arrowFrom = null; cvMarkSelection(); cvHint(cv.mode ? 'Panah: klik kartu asal, lalu kartu tujuan. Esc untuk batal.' : ''); return; }
  if (act === 'zoomin') return cvZoomAt(1.2, vp.left + vp.width / 2, vp.top + vp.height / 2);
  if (act === 'zoomout') return cvZoomAt(1 / 1.2, vp.left + vp.width / 2, vp.top + vp.height / 2);
  if (act === 'fit') return cvFit();
  if (act === 'export') return hnExportPng();
}

function cvTyping() {
  const a = document.activeElement;
  return !!a && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT' || a.isContentEditable);
}

function cvKey(e) {
  if (!cv) return;
  const typing = cvTyping();
  const mod = e.ctrlKey || e.metaKey;
  if (e.key === ' ' && !typing) { cv.space = true; e.preventDefault(); cv.ov.classList.add('cv-space'); return; }
  if (e.key === 'Escape') {
    if (!document.getElementById('cv-tpl-menu').classList.contains('hidden')) { document.getElementById('cv-tpl-menu').classList.add('hidden'); return; }
    if (typing) { document.activeElement.blur(); return; }
    if (cv.mode) { cv.mode = ''; cv.arrowFrom = null; cvHint(''); cvMarkSelection(); return; }
    if (cv.sel.size) { cvSetSel([]); return; }
    if (cv.board) { const b = cvItem(cv.board); cvGoBoard(b ? b.board || '' : ''); return; }
    closeBrief(); return;
  }
  if (typing) return;
  if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) cvRedo(); else cvUndo(); return; }
  if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); cvRedo(); return; }
  if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); cvDuplicate(); return; }
  if (mod && e.key.toLowerCase() === 'c') { if (cvCopy()) e.preventDefault(); return; }
  if (mod && e.key.toLowerCase() === 'a') { e.preventDefault(); cvSetSel(cvHere().filter((i) => i.type !== 'arrow' && !i.col).map((i) => i.id)); return; }
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); cvDeleteSelected(); return; }
  if (e.key === '+' || e.key === '=') { cvAction('zoomin'); return; }
  if (e.key === '-') { cvAction('zoomout'); return; }
  if (e.key === '0') { cvFit(); return; }
  if (e.key.startsWith('Arrow') && cv.sel.size && cvCanEdit()) {
    const d = e.shiftKey ? 16 : 2;
    const mv = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] }[e.key];
    const its = [...cv.sel].map(cvItem).filter((i) => i && !i.col && i.type !== 'arrow');
    if (!its.length) return;
    e.preventDefault();
    if (!cv.nudged) { cvPush(); cv.nudged = true; clearTimeout(cv.nudgeT); }
    clearTimeout(cv.nudgeT); cv.nudgeT = setTimeout(() => { cv.nudged = false; cvSave(); }, 600);
    its.forEach((i) => { i.x += mv[0]; i.y += mv[1]; const el = cvEl(i.id); if (el) { el.style.left = i.x + 'px'; el.style.top = i.y + 'px'; } });
    cvRenderArrows(); cvPositionCtx();
  }
}
function cvKeyUp(e) { if (cv && e.key === ' ') { cv.space = false; cv.ov.classList.remove('cv-space'); } }

/* ---------- viewport & pointer ---------- */
function cvWireViewport() {
  const vp = document.getElementById('cv-viewport');
  vp.addEventListener('wheel', (e) => { e.preventDefault(); cvZoomAt(e.deltaY < 0 ? 1.1 : 1 / 1.1, e.clientX, e.clientY); }, { passive: false });
  vp.addEventListener('dblclick', (e) => {
    if (e.target.closest('.cv-item') || e.target.closest('.cv-arrow') || e.target.closest('#cv-ctx') || e.target.closest('#cv-tpl-menu')) return;
    const p = cvToWorld(e.clientX, e.clientY); cvCreate('note', { x: p.x - 110, y: p.y - 20 });
  });
  vp.addEventListener('dragover', (e) => e.preventDefault());
  vp.addEventListener('drop', (e) => {
    e.preventDefault();
    const p = cvToWorld(e.clientX, e.clientY);
    const t = cvDropTarget(e.clientX, e.clientY, null);
    cvAddFiles([...e.dataTransfer.files], p, t && t.kind === 'col' ? { col: t.id } : null);
  });
  vp.addEventListener('pointerdown', cvPointerDown);
  cvWireTouchPinch(vp);
  // klik kanan = tangan (geser kanvas); menu klik kanan bawaan hanya muncul di kolom teks bila tidak digeser
  vp.addEventListener('contextmenu', (e) => {
    const moved = cv.rPan && cv.rPan.moved; cv.rPan = null;
    if (!moved && e.target.closest('textarea, input')) return;
    e.preventDefault();
  });
}

/* geser 1 jari + cubit (pinch) 2 jari. Satu set listener dipakai bersama supaya jari kedua bisa bergabung kapan saja. */
let cvPanOn = false, cvPanLast = new Map();
function cvPanMove(ev) {
  if (!cv || !cv.pointers.has(ev.pointerId)) return;
  ev.preventDefault();
  const prev = cvPanLast.get(ev.pointerId) || { x: ev.clientX, y: ev.clientY };
  cv.pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  if (cv.pointers.size >= 2) {
    const ids = [...cv.pointers.keys()].slice(0, 2);
    const a = cv.pointers.get(ids[0]), b = cv.pointers.get(ids[1]);
    const pa = cvPanLast.get(ids[0]), pb = cvPanLast.get(ids[1]);
    if (pa && pb) {
      const d1 = Math.hypot(a.x - b.x, a.y - b.y), d0 = Math.hypot(pa.x - pb.x, pa.y - pb.y) || d1;
      if (d0 > 0) cvZoomAt(d1 / d0, (a.x + b.x) / 2, (a.y + b.y) / 2);
      cv.panX += ((a.x + b.x) - (pa.x + pb.x)) / 2; cv.panY += ((a.y + b.y) - (pa.y + pb.y)) / 2;
      cvApplyTransform();
    }
  } else { cv.panX += ev.clientX - prev.x; cv.panY += ev.clientY - prev.y; cvApplyTransform(); }
  cvPanLast = new Map(cv.pointers);
}
function cvPanUp(ev) {
  if (!cv) { cvPanStop(); return; }
  cv.pointers.delete(ev.pointerId);
  cvPanLast = new Map(cv.pointers);
  if (!cv.pointers.size) cvPanStop();
}
function cvPanStop() {
  cvPanOn = false;
  document.removeEventListener('pointermove', cvPanMove);
  document.removeEventListener('pointerup', cvPanUp);
  document.removeEventListener('pointercancel', cvPanUp);
}
function cvStartPan() {
  cvPanLast = new Map(cv.pointers);
  if (cvPanOn) return;
  cvPanOn = true;
  document.addEventListener('pointermove', cvPanMove, { passive: false });
  document.addEventListener('pointerup', cvPanUp);
  document.addEventListener('pointercancel', cvPanUp);
}

/** jari kedua menyentuh kanvas (di mana pun, juga di atas kartu) = langsung mode cubit/zoom; seretan kartu oleh jari pertama dibatalkan */
function cvWireTouchPinch(vp) {
  const pos = new Map(); // pointerId -> posisi jari yang sedang menyentuh
  vp.addEventListener('pointermove', (e) => { if (e.pointerType === 'touch' && pos.has(e.pointerId)) pos.set(e.pointerId, { x: e.clientX, y: e.clientY }); }, true);
  const rel = (e) => { if (e.pointerType === 'touch') pos.delete(e.pointerId); };
  vp.addEventListener('pointerup', rel, true);
  vp.addEventListener('pointercancel', rel, true);
  vp.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    pos.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pos.size !== 2) return;
    if (e.target.closest('#cv-ctx') || e.target.closest('#cv-tpl-menu')) return;
    e.stopPropagation(); e.preventDefault();
    const firstId = [...pos.keys()][0];
    if (document.activeElement && document.activeElement.blur && cv.ov.contains(document.activeElement)) document.activeElement.blur();
    if (cv.dragging || dragActive) document.dispatchEvent(new PointerEvent('pointercancel', { pointerId: firstId, pointerType: 'touch', bubbles: true }));
    cv.pointers = new Map(pos);
    cvStartPan();
  }, true);
}

function cvPointerDown(e) {
  if (e.button !== undefined && e.button !== 0 && e.button !== 1 && e.button !== 2) return;
  if (e.target.closest('#cv-ctx') || e.target.closest('#cv-tpl-menu')) return;
  document.getElementById('cv-tpl-menu').classList.add('hidden');
  const itemEl = e.target.closest('.cv-item');
  const edit = cvCanEdit();
  if (e.target.closest('.cv-img-open') || e.target.closest('.cv-link-open')) return;
  // geser kanvas: klik kanan / spasi / klik tengah / satu jari di area kosong
  if (e.button === 2) {
    e.preventDefault();
    cv.rPan = { x: e.clientX, y: e.clientY, moved: false };
    cv.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    cv.ov.classList.add('cv-panning');
    const chk = (ev) => { if (cv.rPan && Math.hypot(ev.clientX - cv.rPan.x, ev.clientY - cv.rPan.y) > 3) cv.rPan.moved = true; };
    const end = () => { document.removeEventListener('pointermove', chk); document.removeEventListener('pointerup', end); document.removeEventListener('pointercancel', end); cv.ov.classList.remove('cv-panning'); };
    document.addEventListener('pointermove', chk); document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
    cvStartPan(e); return;
  }
  if (e.button === 1 || cv.space || (e.pointerType === 'touch' && !itemEl)) {
    e.preventDefault();
    cv.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (e.pointerType === 'touch' && cv.pointers.size === 1) cvSetSel([]);
    cvStartPan(e); return;
  }
  // mode panah
  if (cv.mode === 'arrow' && itemEl) {
    e.preventDefault();
    const id = itemEl.dataset.id;
    if (!cv.arrowFrom) { cv.arrowFrom = id; cvMarkSelection(); cvHint('Sekarang klik kartu tujuan.'); return; }
    if (cv.arrowFrom !== id) {
      const exists = cvHere().some((i) => i.type === 'arrow' && i.from === cv.arrowFrom && i.to === id);
      if (!exists) { cvPush(); appState.wfBriefItems.push({ id: cvNewId(), cardId: cv.card.id, board: cv.board, type: 'arrow', from: cv.arrowFrom, to: id }); cvSave(); }
    }
    cv.mode = ''; cv.arrowFrom = null; cvHint(''); cvRender(); return;
  }
  if (itemEl) {
    const id = itemEl.dataset.id;
    const interactive = e.target.closest('textarea, input, button, a, select, label.cv-swatch-big');
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const s = new Set(cv.sel); if (s.has(id)) s.delete(id); else s.add(id); cvSetSel([...s]); return;
    }
    const wasSel = cv.sel.has(id);
    if (!wasSel) cvSetSel([id]);
    if (interactive || !edit) return;
    if (e.target.closest('.cv-resize')) { e.preventDefault(); cvStartResize(e, cvItem(id), itemEl); return; }
    if (e.target.closest('.cv-rot')) { e.preventDefault(); cvStartRotate(e, cvItem(id), itemEl); return; }
    e.preventDefault();
    if (document.activeElement && cv.ov.contains(document.activeElement) && document.activeElement.blur) document.activeElement.blur();
    cvDragPrep(e, id, wasSel);
    return;
  }
  if (cv.mode === 'arrow') { cv.mode = ''; cv.arrowFrom = null; cvHint(''); cvMarkSelection(); }
  // latar: kotak pilih (marquee)
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  cvStartMarquee(e);
}

function cvStartMarquee(e) {
  const vpEl = document.getElementById('cv-viewport');
  const vp = vpEl.getBoundingClientRect();
  const box = document.getElementById('cv-marquee');
  const x0 = e.clientX, y0 = e.clientY;
  const additive = e.shiftKey || e.ctrlKey || e.metaKey;
  const base = additive ? new Set(cv.sel) : new Set();
  let moved = false;
  const move = (ev) => {
    if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return;
    moved = true; ev.preventDefault();
    const l = Math.min(x0, ev.clientX), t = Math.min(y0, ev.clientY), r = Math.max(x0, ev.clientX), b = Math.max(y0, ev.clientY);
    box.classList.remove('hidden');
    box.style.left = (l - vp.left) + 'px'; box.style.top = (t - vp.top) + 'px'; box.style.width = (r - l) + 'px'; box.style.height = (b - t) + 'px';
    const hit = new Set(base);
    cv.ov.querySelectorAll('#cv-items .cv-item').forEach((el) => {
      let rc = el.getBoundingClientRect();
      if (el.classList.contains('cv-column')) rc = el.querySelector('.cv-col-head').getBoundingClientRect();
      if (rc.right >= l && rc.left <= r && rc.bottom >= t && rc.top <= b) hit.add(el.dataset.id);
    });
    cv.sel = hit; cvMarkSelection();
  };
  const up = () => {
    document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up);
    box.classList.add('hidden');
    if (!moved && !additive) cv.sel = new Set();
    cvSetSel([...cv.sel]); // gambar ulang panah juga, agar titik ujung panah hilang saat tidak dipilih
  };
  document.addEventListener('pointermove', move, { passive: false });
  document.addEventListener('pointerup', up);
  document.addEventListener('pointercancel', up);
}

/* ---------- seret kartu (bebas / masuk kolom / masuk board) ---------- */
function cvDropTarget(cx, cy, dragId) {
  const stack = document.elementsFromPoint(cx, cy);
  const dragged = dragId ? cvItem(dragId) : null;
  for (const n of stack) {
    if (!n.closest) continue;
    const bd = n.closest('.cv-board');
    if (bd && bd.dataset.id !== dragId) return { kind: 'board', id: bd.dataset.id, el: bd };
    const col = n.closest('.cv-column');
    if (col && col.dataset.id !== dragId && (!dragged || dragged.type !== 'column')) return { kind: 'col', id: col.dataset.id, el: col };
  }
  return null;
}

function cvDragPrep(e, id, wasSel) {
  const sx = e.clientX, sy = e.clientY;
  let started = false;
  const move = (ev) => {
    if (!started) { if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return; started = true; cvDragStart(e, id); }
    ev.preventDefault(); cvDragMove(ev);
  };
  const up = (ev) => {
    document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up);
    if (started) cvDragEnd(ev); else if (wasSel && cv.sel.size > 1) cvSetSel([id]);
  };
  document.addEventListener('pointermove', move, { passive: false });
  document.addEventListener('pointerup', up);
  document.addEventListener('pointercancel', up);
}

function cvDragStart(e, id) {
  const prim = cvItem(id);
  cvPush();
  dragActive = true; cv.dragging = true;
  document.getElementById('cv-ctx').classList.add('hidden');
  const grp = cv.sel.has(id) && cv.sel.size > 1 ? [...cv.sel].map(cvItem).filter((i) => i && !i.col && i.type !== 'arrow') : null;
  const world = document.getElementById('cv-items');
  if (grp && grp.length > 1 && !prim.col) {
    cv.drag = { mode: 'group', start: cvToWorld(e.clientX, e.clientY), items: grp.map((i) => ({ it: i, x: i.x, y: i.y, el: cvEl(i.id) })), target: null };
    cv.drag.items.forEach((g) => g.el && g.el.classList.add('cv-ghost'));
    return;
  }
  if (cv.sel.size > 1) cvSetSel([id]);
  const el = cvEl(id);
  // item bebas: pakai kotak aslinya (bukan kotak luar hasil putaran) supaya ukuran & posisi tidak meloncat
  const r = prim.col ? cvElRect(el) : { x: prim.x, y: prim.y, w: el.offsetWidth, h: el.offsetHeight };
  const p0 = cvToWorld(e.clientX, e.clientY);
  const d = { mode: 'one', id, off: { x: p0.x - r.x, y: p0.y - r.y }, el, ph: null, target: null, w: r.w, wasCol: prim.col || '' };
  if (prim.col) {
    const ph = document.createElement('div');
    ph.className = 'cv-ph'; ph.style.height = r.h + 'px';
    el.parentNode.insertBefore(ph, el);
    d.ph = ph;
    world.appendChild(el);
  }
  el.classList.add('cv-ghost');
  el.style.position = 'absolute'; el.style.left = r.x + 'px'; el.style.top = r.y + 'px'; el.style.width = r.w + 'px'; el.style.zIndex = '9999';
  cv.drag = d;
}

function cvDragMove(ev) {
  const d = cv.drag; if (!d) return;
  const snap = (v) => (ev.altKey ? Math.round(v) : Math.round(v / CV_GRID) * CV_GRID);
  const clearMarks = () => cv.ov.querySelectorAll('.drop-on').forEach((n) => n.classList.remove('drop-on'));
  if (d.mode === 'group') {
    const p = cvToWorld(ev.clientX, ev.clientY);
    const dx = p.x - d.start.x, dy = p.y - d.start.y;
    d.items.forEach((g) => { g.it.x = Math.round(g.x + dx); g.it.y = Math.round(g.y + dy); if (g.el) { g.el.style.left = g.it.x + 'px'; g.el.style.top = g.it.y + 'px'; } });
    clearMarks();
    const ids = new Set(d.items.map((g) => g.it.id));
    d.target = null;
    for (const n of document.elementsFromPoint(ev.clientX, ev.clientY)) {
      const bd = n.closest && n.closest('.cv-board');
      if (bd && !ids.has(bd.dataset.id)) { d.target = { kind: 'board', id: bd.dataset.id }; bd.classList.add('drop-on'); break; }
    }
    cvArrowsSoon();
    return;
  }
  const p = cvToWorld(ev.clientX, ev.clientY);
  const x = snap(p.x - d.off.x), y = snap(p.y - d.off.y);
  d.el.style.left = x + 'px'; d.el.style.top = y + 'px'; d.x = x; d.y = y;
  clearMarks();
  const t = cvDropTarget(ev.clientX, ev.clientY, d.id);
  d.target = t;
  if (t && t.kind === 'col') {
    t.el.classList.add('drop-on');
    const body = t.el.querySelector('.cv-col-body');
    body.classList.remove('hidden');
    if (d.ph && d.ph.parentNode) d.ph.remove(); // ukur tanpa penanda supaya urutan stabil
    const kids = [...body.children].filter((c) => c.classList.contains('cv-item') && c !== d.el);
    let before = null;
    for (const k of kids) { const kr = k.getBoundingClientRect(); if (ev.clientY < kr.top + kr.height / 2) { before = k; break; } }
    if (!d.ph) { d.ph = document.createElement('div'); d.ph.className = 'cv-ph'; d.ph.style.height = (d.el.getBoundingClientRect().height / cv.scale) + 'px'; }
    body.querySelectorAll('.cv-col-empty').forEach((n) => n.remove());
    body.insertBefore(d.ph, before);
  } else {
    if (t && t.kind === 'board') t.el.classList.add('drop-on');
    if (d.ph) { d.ph.remove(); if (!d.wasCol) d.ph = null; }
  }
  cvArrowsSoon();
}

function cvDragEnd() {
  const d = cv.drag; cv.drag = null;
  dragActive = false; cv.dragging = false;
  cv.ov.querySelectorAll('.drop-on').forEach((n) => n.classList.remove('drop-on'));
  if (!d) return;
  if (d.mode === 'group') {
    if (d.target && d.target.kind === 'board') {
      d.items.forEach((g, n) => { cvMoveToBoard(g.it, d.target.id, n); });
      cv.sel = new Set();
    }
    cvPruneArrows(); cvSave(); cvRender();
    if (dragPendingRender) { const f = dragPendingRender; dragPendingRender = null; f(); }
    return;
  }
  const it = cvItem(d.id);
  const t = d.target;
  const oldCol = it.col || '';
  if (t && t.kind === 'col' && d.ph && d.ph.parentNode) {
    const body = d.ph.parentNode;
    const order = [...body.children].map((c) => (c === d.ph ? d.id : c.classList.contains('cv-item') && c !== d.el ? c.dataset.id : null)).filter(Boolean);
    const col = cvItem(t.id);
    it.col = t.id; it.board = col.board || '';
    order.forEach((cid, i) => { const k = cvItem(cid); if (k) k.ord = i; });
    cvSetBoardDeep(it, col.board || '');
  } else if (t && t.kind === 'board') {
    cvMoveToBoard(it, t.id, 0);
    cv.sel = new Set();
  } else {
    it.col = ''; delete it.ord; it.x = d.x !== undefined ? d.x : it.x; it.y = d.y !== undefined ? d.y : it.y; it.z = cvMaxZ() + 1;
    cvSetBoardDeep(it, cv.board);
  }
  if (oldCol && oldCol !== it.col) cvRenumber(oldCol);
  cvPruneArrows(); cvSave(); cvRender();
  if (dragPendingRender) { const f = dragPendingRender; dragPendingRender = null; f(); }
}

/** item + isi kolomnya ikut pindah board */
function cvSetBoardDeep(it, boardId) {
  it.board = boardId || '';
  cvAll().filter((k) => k.col === it.id).forEach((k) => cvSetBoardDeep(k, boardId));
}

function cvMoveToBoard(it, boardId, n) {
  const oldCol = it.col || '';
  it.col = ''; delete it.ord;
  cvSetBoardDeep(it, boardId);
  it.x = 40 + (n % 6) * 28 + (cvAll().filter((i) => i.board === boardId && !i.col && i.type !== 'arrow').length % 6) * 8;
  it.y = 40 + (n % 6) * 28;
  if (oldCol) cvRenumber(oldCol);
}

/** putar bebas di sekitar titik tengah; Shift = kelipatan 15° */
function cvStartRotate(e, it, el) {
  cvPush(); dragActive = true; cv.dragging = true;
  document.getElementById('cv-ctx').classList.add('hidden');
  const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const ang = (ev) => (Math.atan2(ev.clientY - cy, ev.clientX - cx) * 180) / Math.PI;
  const a0 = ang(e), r0 = it.rot || 0;
  const move = (ev) => {
    ev.preventDefault();
    let d = r0 + ang(ev) - a0;
    d = ev.shiftKey ? Math.round(d / 15) * 15 : Math.round(d);
    d = ((d % 360) + 540) % 360 - 180; // -180..180
    if (Math.abs(d) < 2 && !ev.shiftKey) d = 0; // nempel ke tegak
    if (d) it.rot = d; else delete it.rot;
    el.style.transform = d ? `rotate(${d}deg)` : '';
  };
  const up = () => {
    document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up);
    dragActive = false; cv.dragging = false; cvSave(); cvRender();
    if (dragPendingRender) { const f = dragPendingRender; dragPendingRender = null; f(); }
  };
  document.addEventListener('pointermove', move); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up);
}

function cvStartResize(e, it, el) {
  cvPush(); dragActive = true; cv.dragging = true;
  document.getElementById('cv-ctx').classList.add('hidden');
  const sx = e.clientX, sy = e.clientY, ow = it.w, oh = it.h || el.offsetHeight;
  const ratio = oh / ow;
  const move = (ev) => {
    ev.preventDefault();
    let dx = (ev.clientX - sx) / cv.scale, dy = (ev.clientY - sy) / cv.scale;
    if (it.rot) { const a = (it.rot * Math.PI) / 180; dx = dx * Math.cos(a) + dy * Math.sin(a); }
    it.w = Math.max(it.type === 'image' ? 24 : it.type === 'color' ? 110 : 140, Math.round(ow + dx)); el.style.width = it.w + 'px';
    if (it.type === 'image') { it.h = Math.max(8, Math.round(it.w * ratio)); el.style.height = it.h + 'px'; }
    else if (it.type === 'note') { it.h = Math.max(70, Math.round(oh + dy)); el.style.height = it.h + 'px'; }
    cvRenderArrows();
  };
  const up = () => {
    document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up);
    dragActive = false; cv.dragging = false; cvSave(); cvRender();
    if (dragPendingRender) { const f = dragPendingRender; dragPendingRender = null; f(); }
  };
  document.addEventListener('pointermove', move, { passive: false });
  document.addEventListener('pointerup', up);
  document.addEventListener('pointercancel', up);
}

/* ---------- seret dari bar kiri ---------- */
function cvWirePalette() {
  const pal = document.getElementById('cv-palette');
  if (!pal) return;
  pal.querySelectorAll('[data-add]').forEach((b) => b.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    const type = b.dataset.add;
    const sx = e.clientX, sy = e.clientY;
    let ghost = null;
    const move = (ev) => {
      if (!ghost) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
        ghost = document.createElement('div'); ghost.className = 'cv-pal-ghost'; ghost.textContent = b.textContent.trim();
        document.body.appendChild(ghost);
      }
      ev.preventDefault();
      ghost.style.left = ev.clientX + 8 + 'px'; ghost.style.top = ev.clientY + 8 + 'px';
      cv.ov.querySelectorAll('.drop-on').forEach((n) => n.classList.remove('drop-on'));
      const t = cvDropTarget(ev.clientX, ev.clientY, null);
      if (t && type !== 'arrow' && !(t.kind === 'col' && type === 'column')) t.el.classList.add('drop-on');
    };
    const up = (ev) => {
      document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up);
      cv.ov.querySelectorAll('.drop-on').forEach((n) => n.classList.remove('drop-on'));
      if (!ghost) { cvAddFromPalette(type); return; }
      ghost.remove();
      const vp = document.getElementById('cv-viewport').getBoundingClientRect();
      if (ev.clientX < vp.left || ev.clientX > vp.right || ev.clientY < vp.top || ev.clientY > vp.bottom) return;
      const p = cvToWorld(ev.clientX, ev.clientY);
      const t = cvDropTarget(ev.clientX, ev.clientY, null);
      if (type === 'arrow') cvCreate('arrow', { x: p.x - 90, y: p.y });
      else if (t && t.kind === 'col' && type !== 'column') {
        const body = t.el.querySelector('.cv-col-body');
        const kids = [...body.children].filter((c) => c.classList.contains('cv-item'));
        let ord = kids.length;
        for (let i = 0; i < kids.length; i++) { const kr = kids[i].getBoundingClientRect(); if (ev.clientY < kr.top + kr.height / 2) { ord = i; break; } }
        const col = cvItem(t.id);
        cvCreate(type, { col: t.id, ord: ord - 0.5, board: col.board || '' });
      } else if (t && t.kind === 'board') {
        cvCreate(type, { x: 40, y: 40, board: t.id });
        showToast('Ditambahkan ke board.');
      } else cvCreate(type, { x: p.x - 100, y: p.y - 20 });
    };
    document.addEventListener('pointermove', move, { passive: false });
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', up);
  }));
  pal.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('pointerdown', (e) => e.stopPropagation()));
}

/** Dipanggil setelah sinkron: segarkan kanvas yang terbuka bila tidak sedang diedit */
function cvRefreshIfOpen() {
  if (!cv || dragActive || cv.dragging) return;
  const a = document.activeElement;
  if (a && cv.ov.contains(a) && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT')) return;
  if (!appState.wfCards.some((c) => c.id === cv.card.id)) { closeBrief(); return; }
  cv.card = appState.wfCards.find((c) => c.id === cv.card.id);
  if (cv.board && !cvItem(cv.board)) cv.board = '';
  cv.sel = new Set([...cv.sel].filter((id) => cvItem(id)));
  cvRender();
}
