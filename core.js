/* ==========================================================================
   HadiNote — inti: data, penyimpanan lokal, sinkron Google Drive, dan jembatan
   (shim) agar kanvas brief.js — kode kanvas yang sama dengan Milanote di Task Hub —
   berjalan sebagai aplikasi mandiri.
   Istilah brief.js: "card" = satu catatan (note), "wfBriefItems" = isi semua kanvas.
   ========================================================================== */

const HN_KEY = 'hadinote.v1';
const HN_CFG_KEY = 'hadinote.cfg';
const STORAGE_MAX_BYTES = 18 * 1024 * 1024;
const IMG_EXT_RE = /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i;

/* ---------- state (nama dipakai brief.js) ---------- */
const appState = { wfCards: [], wfBriefItems: [] };
const currentUser = { id: 'me', name: 'Hadi' };
let dragActive = false;
let dragPendingRender = null;

const hn = {
  tomb: {},          // id yang dihapus -> waktu (agar penghapusan ikut tersinkron)
  sig: new Map(),    // id -> tanda isi terakhir (untuk mengecap _ut)
  rev: 0,            // versi terakhir di Drive yang kita kenal
  dirty: false,
  lastSync: 0,
  status: 'local',   // local | saving | saved | error | offline
  statusMsg: '',
};
let hnCfg = { drives: [], theme: 'light', auto: true, sort: 'updated' };
try { Object.assign(hnCfg, JSON.parse(localStorage.getItem(HN_CFG_KEY) || '{}')); } catch (e) { /* abaikan */ }
// pindahan dari versi satu Drive
if (!Array.isArray(hnCfg.drives)) hnCfg.drives = [];
if (hnCfg.url && !hnCfg.drives.length) hnCfg.drives.push({ id: 'd1', name: 'Drive 1', url: hnCfg.url, token: hnCfg.token || '' });
delete hnCfg.url; delete hnCfg.token;
function hnSaveCfg() { try { localStorage.setItem(HN_CFG_KEY, JSON.stringify(hnCfg)); } catch (e) { /* abaikan */ } }

/* ---------- util ---------- */
function uid(prefix = 'id') { return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`; }
function escapeHTML(str) {
  return String(str).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}
let toastTimer = 0;
function showToast(msg, ms) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), ms || 2800);
}
function uiLocale() { return 'id-ID'; }
function wfCanEdit() { return true; }
function driveIdOf(url) {
  const m = /\/d\/([\w-]{10,})/.exec(url || '') || /[?&]id=([\w-]{10,})/.exec(url || '');
  return m ? m[1] : '';
}
function driveThumbUrl(id, w) { return `https://drive.google.com/thumbnail?id=${id}&sz=w${w || 400}`; }
function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gambar tidak bisa dibuka.'));
    img.src = src;
  });
}

/** perkecil gambar untuk disimpan langsung di data (bila Drive belum disambung) */
async function compressForInline(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    let max = 720, q = 0.7;
    for (let i = 0; i < 6; i++) {
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k));
      c.height = Math.max(1, Math.round(img.naturalHeight * k));
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      const out = c.toDataURL('image/jpeg', q);
      if (out.length <= 90000) return { src: out, w: c.width, h: c.height };
      max = Math.round(max * 0.8); q = Math.max(0.45, q - 0.06);
    }
    throw new Error('Gambar terlalu detail untuk disimpan langsung. Sambungkan Google Drive di Pengaturan.');
  } finally { URL.revokeObjectURL(url); }
}

/* ==========================================================================
   Google Drive (skrip HadiNote.gs). Bisa lebih dari satu Drive:
   - Drive pertama = utama: menyimpan data catatan (kecil) + gambar.
   - Gambar baru masuk ke Drive pertama yang masih lega; kalau penuh pindah ke berikutnya.
   - Link gambar tetap jalan dari Drive mana pun, jadi semua tetap satu kanvas.
   ========================================================================== */
const HN_MARGIN = 60 * 1024 * 1024; // sisihkan 60 MB di tiap Drive
function hnDrives() { return hnCfg.drives.filter((d) => d.url); }
function hnDriveOn() { return hnDrives().length > 0; }
function getMarkets() { const d = hnDrives()[0]; return [{ id: 'hn', storageUrl: d ? d.url : '', storageToken: d ? d.token : '' }]; }

async function storageCall(mk, payload) {
  if (!mk || !mk.storageUrl) throw new Error('Google Drive belum disambung (Pengaturan).');
  let res;
  try {
    res = await fetch(mk.storageUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ token: mk.storageToken || '', ...payload }),
      redirect: 'follow',
    });
  } catch (err) { throw new Error('Tidak bisa terhubung ke Drive. Cek URL dan koneksi.'); }
  let j;
  try { j = await res.json(); } catch (err) { throw new Error('Balasan Drive tidak valid. Cek URL deployment.'); }
  if (!j.ok && !j.conflict) throw new Error(j.error || 'Drive menolak permintaan.');
  return j;
}
/** panggil satu Drive tertentu (default: Drive utama) */
function hnCall(payload, drive) {
  const d = drive || hnDrives()[0];
  return storageCall({ storageUrl: d && d.url, storageToken: d && d.token }, payload);
}

/** sisa ruang Drive (dicek paling sering tiap 10 menit); null = skrip lama tanpa info */
async function hnQuota(d, force) {
  if (!force && d.qAt && Date.now() - d.qAt < 600000) return d.free;
  try {
    const q = await hnCall({ action: 'quota' }, d);
    d.free = q.limit ? q.limit - q.used : null; d.used = q.used; d.limit = q.limit; d.qAt = Date.now();
  } catch (e) { d.free = d.free == null ? null : d.free; d.qAt = Date.now(); }
  return d.free;
}
function hnFmtBytes(n) { return n >= 1073741824 ? (n / 1073741824).toFixed(1) + ' GB' : Math.round(n / 1048576) + ' MB'; }

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = () => reject(new Error('File tidak bisa dibaca.'));
    r.readAsDataURL(file);
  });
}
async function uploadToMarket(marketId, file, folder) {
  if (!hnDriveOn()) throw new Error('Google Drive belum disambung (Pengaturan).');
  if (file.size > STORAGE_MAX_BYTES) throw new Error(`${file.name}: lebih dari 18 MB. Unggah lewat Drive lalu tempel linknya.`);
  const data = await fileToBase64(file);
  let lastErr = null;
  for (const d of hnDrives()) {
    if (d.fullAt && Date.now() - d.fullAt < 1800000) continue;
    const free = await hnQuota(d);
    if (free != null && free < file.size + HN_MARGIN) { d.fullAt = Date.now(); hnSaveCfg(); continue; }
    try {
      const up = await hnCall({ action: 'upload', name: file.name || 'file', mime: file.type || 'application/octet-stream', folder, data }, d);
      up.drive = d.id; d.free = d.free == null ? null : d.free - file.size;
      return up;
    } catch (err) {
      lastErr = err;
      if (/penuh/i.test(err.message)) { d.fullAt = Date.now(); hnSaveCfg(); continue; }
      throw err;
    }
  }
  throw new Error(lastErr ? lastErr.message : 'Semua Drive penuh. Tambah Drive baru di Pengaturan.');
}

/* file catatan = isi folder Drive-nya (disimpan di note.files) */
function wfFolderOf(note) { return String((note && note.title) || '').trim() || 'Umum'; }
function wfFilesOf(note) { return (note.files || []).filter((f) => !f.deleted); }
function wfRegisterUpload(note, up, size) {
  note.files = note.files || [];
  if (note.files.some((f) => driveIdOf(f.url) === up.id)) return;
  note.files.push({ id: 'f_' + up.id, name: up.name, url: up.url, size: size || up.size || 0, at: Date.now() });
}
const wfDriveSyncAt = {};
async function wfSyncDriveFolder(note, { force = false } = {}) {
  if (!hnDriveOn()) return { added: 0, nostore: true };
  if (!force && Date.now() - (wfDriveSyncAt[note.id] || 0) < 45000) return { added: 0 };
  wfDriveSyncAt[note.id] = Date.now();
  const res = { files: [] };
  let firstErr = null, okN = 0;
  for (const d of hnDrives()) {
    try { const r = await hnCall({ action: 'list', folder: wfFolderOf(note) }, d); res.files.push(...(r.files || [])); okN++; }
    catch (err) { if (!firstErr) firstErr = err; }
  }
  if (!okN && firstErr) return { added: 0, error: firstErr.message, outdated: /tidak dikenal/i.test(firstErr.message) };
  note.files = note.files || [];
  const known = new Set(note.files.map((f) => driveIdOf(f.url)).filter(Boolean));
  let added = 0;
  (res.files || []).forEach((f) => {
    if (known.has(f.id)) return;
    note.files.push({ id: 'f_' + f.id, name: f.name, url: f.url, size: f.size || 0, at: f.at || Date.now(), mime: f.mime });
    added++;
  });
  if (added) syncToCloudIfConfigured();
  return { added };
}

/* ==========================================================================
   Penyimpanan lokal + sinkron
   ========================================================================== */
function hnDoc() {
  return {
    v: 1,
    notes: appState.wfCards,
    items: appState.wfBriefItems.filter((i) => i.type !== 'presence'),
    tomb: hn.tomb,
  };
}
function hnSigOf(o) { const { _ut, ...rest } = o; return JSON.stringify(rest); }

/** cap waktu ubah tiap objek + catat yang terhapus */
function hnStamp() {
  const now = Date.now();
  const seen = new Set();
  const visit = (o) => {
    seen.add(o.id);
    const sg = hnSigOf(o);
    if (hn.sig.get(o.id) !== sg) { o._ut = now; hn.sig.set(o.id, hnSigOf(o)); }
  };
  appState.wfCards.forEach(visit);
  appState.wfBriefItems.forEach((i) => { if (i.type !== 'presence') visit(i); });
  [...hn.sig.keys()].forEach((id) => { if (!seen.has(id)) { hn.sig.delete(id); hn.tomb[id] = now; } });
}

function hnPersist() {
  hnStamp();
  try {
    localStorage.setItem(HN_KEY, JSON.stringify({ ...hnDoc(), rev: hn.rev, dirty: hn.dirty }));
  } catch (e) {
    hnSetStatus('error', 'Penyimpanan perangkat penuh. Sambungkan Drive atau hapus gambar kecil.');
  }
}

let hnSaveT = 0, hnPushT = 0;
/** dipanggil brief.js & beranda setiap ada perubahan */
function syncToCloudIfConfigured() {
  clearTimeout(hnSaveT);
  hnSaveT = setTimeout(() => {
    hnPersist();
    hn.dirty = true;
    hnRefreshChip();
    if (hnDriveOn() && hnCfg.auto) { clearTimeout(hnPushT); hnPushT = setTimeout(() => hnCloudSync(), 2500); }
  }, 250);
}
function hnFlushNow() { clearTimeout(hnSaveT); hnPersist(); }

function hnLoadLocal() {
  let d = null;
  try { d = JSON.parse(localStorage.getItem(HN_KEY) || 'null'); } catch (e) { d = null; }
  if (!d) return;
  appState.wfCards = d.notes || [];
  appState.wfBriefItems = (d.items || []).filter((i) => i.type !== 'presence');
  hn.tomb = d.tomb || {};
  hn.rev = d.rev || 0;
  hn.dirty = !!d.dirty;
  appState.wfCards.forEach((o) => hn.sig.set(o.id, hnSigOf(o)));
  appState.wfBriefItems.forEach((o) => hn.sig.set(o.id, hnSigOf(o)));
}

/** gabung data dari Drive: objek dengan _ut lebih baru menang; hapusan ikut */
function hnMerge(remote) {
  const tomb = { ...(remote.tomb || {}) };
  Object.entries(hn.tomb).forEach(([id, t]) => { tomb[id] = Math.max(tomb[id] || 0, t); });
  const pick = (a, b) => {
    const map = new Map();
    [...a, ...b].forEach((o) => { const cur = map.get(o.id); if (!cur || (o._ut || 0) > (cur._ut || 0)) map.set(o.id, o); });
    return [...map.values()].filter((o) => !(tomb[o.id] && tomb[o.id] >= (o._ut || 0)));
  };
  let notes = pick(appState.wfCards, remote.notes || []);
  const alive = new Set(notes.map((n) => n.id));
  let items = pick(appState.wfBriefItems.filter((i) => i.type !== 'presence'), remote.items || []).filter((i) => alive.has(i.cardId));
  // pertahankan urutan lokal bila ada
  hn.tomb = tomb;
  appState.wfCards = notes;
  appState.wfBriefItems = items;
  hn.sig.clear();
  notes.forEach((o) => hn.sig.set(o.id, hnSigOf(o)));
  items.forEach((o) => hn.sig.set(o.id, hnSigOf(o)));
}

function hnSetStatus(s, msg) { hn.status = s; hn.statusMsg = msg || ''; hnRefreshChip(); }
function hnRefreshChip() {
  const chip = document.getElementById('sync-chip');
  if (!chip) return;
  const t = chip.querySelector('.txt');
  const map = {
    local: ['💾', hnDriveOn() ? 'Belum disinkron' : 'Hanya di perangkat ini'],
    saving: ['⏳', 'Menyinkron…'],
    saved: ['✓', 'Tersimpan di Drive'],
    error: ['⚠', 'Gagal sinkron'],
    offline: ['📴', 'Offline'],
  };
  const st = hn.dirty && hn.status === 'saved' ? 'local' : hn.status;
  const [ic, tx] = map[st] || map.local;
  chip.className = 'sync-chip ' + st;
  chip.querySelector('.ico').textContent = ic;
  t.textContent = tx;
  chip.title = hn.statusMsg || tx;
}

let hnSyncing = false;
async function hnCloudSync({ quiet = true } = {}) {
  if (!hnDriveOn() || hnSyncing) return;
  if (!navigator.onLine) { hnSetStatus('offline'); return; }
  if (dragActive || (typeof cv !== 'undefined' && cv && cv.dragging)) { clearTimeout(hnPushT); hnPushT = setTimeout(() => hnCloudSync({ quiet }), 1500); return; }
  hnSyncing = true; hnSetStatus('saving');
  try {
    hnFlushNow();
    for (let attempt = 0; attempt < 3; attempt++) {
      const r = await hnCall({ action: 'hn_load' });
      if (r.data) {
        let remote = null;
        try { remote = JSON.parse(r.data); } catch (e) { throw new Error('Data di Drive rusak.'); }
        const same = r.rev === hn.rev && !hn.dirty;
        if (!same) hnMerge(remote);
      }
      hn.rev = r.rev || 0;
      const body = JSON.stringify(hnDoc());
      const s = await hnCall({ action: 'hn_save', data: body, base: hn.rev });
      if (s.conflict) continue;
      hn.rev = s.rev; hn.dirty = false; hn.lastSync = Date.now();
      hnPersist();
      hnSetStatus('saved', 'Terakhir sinkron ' + new Date().toLocaleTimeString(uiLocale(), { hour: '2-digit', minute: '2-digit' }));
      if (typeof hnAfterRemote === 'function') hnAfterRemote();
      return;
    }
    throw new Error('Data berubah terus di perangkat lain. Coba lagi.');
  } catch (err) {
    const msg = /tidak dikenal/i.test(err.message) ? 'Skrip Drive ini bukan HadiNote.gs (belum bisa sinkron catatan). Pasang HadiNote.gs di Pengaturan.' : err.message;
    hnSetStatus('error', msg);
    if (!quiet) showToast(msg, 4500);
  } finally { hnSyncing = false; }
}

window.addEventListener('online', () => { if (hn.dirty) hnCloudSync(); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') hnFlushNow();
  else if (hnDriveOn() && hnCfg.auto && Date.now() - hn.lastSync > 30000) hnCloudSync();
});
window.addEventListener('pagehide', hnFlushNow);

/* ==========================================================================
   Ekspor kanvas jadi PNG (dari fitur ekspor brief Task Hub)
   ========================================================================== */
async function hnExportPng() {
  if (!cv) return;
  const note = cv.card, board = cv.board;
  showToast('Menyiapkan gambar…', 8000);
  const blob = await hnRenderCanvasPng(note, board);
  if (!blob) { showToast('Kanvas ini masih kosong.'); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = (String(note.title || 'HadiNote').replace(/[\\/:*?"<>|]/g, '-').trim() || 'HadiNote') + '.png';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  showToast(hn.missingImgs ? `Tersimpan. ${hn.missingImgs} gambar belum bisa tergambar (perbarui HadiNote.gs).` : 'Gambar tersimpan.', 4000);
}

async function hnRenderCanvasPng(card, board) {
  hn.missingImgs = 0;
  const all = appState.wfBriefItems.filter((i) => i.cardId === card.id && (i.board || '') === (board || '') && i.type !== 'presence');
  const free = all.filter((i) => i.type !== 'arrow' && !i.col);
  if (!free.length) return null;
  const kids = (id) => all.filter((i) => i.col === id && i.type !== 'arrow').sort((a, b) => (a.ord || 0) - (b.ord || 0));
  const measure = document.createElement('canvas').getContext('2d');
  measure.font = '13px sans-serif';
  const wrap = (ctx, text, w) => {
    const out = [];
    String(text || '').split('\n').forEach((para) => {
      let line = '';
      para.split(/\s+/).forEach((word) => { const t = line ? line + ' ' + word : word; if (ctx.measureText(t).width > w && line) { out.push(line); line = word; } else line = t; });
      out.push(line);
    });
    return out;
  };
  const hOf = (it, w) => {
    if (it.type === 'column') { let h = 44; kids(it.id).forEach((k) => { h += hOf(k, w - 20) + 8; }); return Math.max(h + 8, 80); }
    if (it.type === 'todo') return 40 + (it.items || []).length * 24;
    if (it.type === 'image') { const c = it.crop || { w: 1, h: 1 }; return it.ar ? Math.round(w / ((it.ar * c.w) / c.h)) : it.h || 150; }
    if (it.type === 'note' || it.type === 'text') return Math.max(it.h || 0, 24 + wrap(measure, it.text, w - 20).length * 18);
    if (it.type === 'link') return 64;
    if (it.type === 'color') return 90;
    if (it.type === 'board') return 70;
    return 60;
  };
  const rect = new Map();
  free.forEach((i) => rect.set(i.id, { x: i.x, y: i.y, w: i.w || 220, h: hOf(i, i.w || 220) }));
  let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
  rect.forEach((r) => { minX = Math.min(minX, r.x); minY = Math.min(minY, r.y); maxX = Math.max(maxX, r.x + r.w); maxY = Math.max(maxY, r.y + r.h); });
  const pad = 40;
  const W = maxX - minX + pad * 2, H = maxY - minY + pad * 2 + 30;
  const k = Math.min(2, 7000 / Math.max(W, H));
  const cv2 = document.createElement('canvas');
  cv2.width = Math.round(W * k); cv2.height = Math.round(H * k);
  const g = cv2.getContext('2d');
  g.scale(k, k);
  g.fillStyle = '#f7f3ff'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#8a829c'; g.font = 'bold 14px sans-serif'; g.fillText(`${card.title || 'HadiNote'} · ${new Date().toLocaleDateString(uiLocale())}`, pad, 26);
  g.translate(pad - minX, pad + 30 - minY);
  const rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  const text = (t, x, y, w, color, font) => { g.fillStyle = color || '#2d274b'; g.font = font || '13px sans-serif'; wrap(g, t, w).forEach((l, n) => g.fillText(l, x, y + n * 18)); };
  const loadImg0 = (src, cors) => new Promise((res) => { const im = new Image(); if (cors) im.crossOrigin = 'anonymous'; im.referrerPolicy = 'no-referrer'; im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
  const cache = new Map();
  /** gambar Drive tidak boleh digambar langsung ke canvas (CORS) → coba lh3, lalu lewat skrip Drive */
  const loadImg = (src) => {
    if (!cache.has(src)) cache.set(src, (async () => {
      if (/^(data|blob):/.test(src)) return loadImg0(src);
      const id = driveIdOf(src);
      if (!id) return loadImg0(src, true);
      let im = await loadImg0(`https://lh3.googleusercontent.com/d/${id}=w1200`, true);
      if (im) return im;
      if (hnDriveOn()) {
        for (const d of hnDrives()) {
          try { const j = await hnCall({ action: 'thumb', id, w: 1200 }, d); im = await loadImg0(`data:${j.mime || 'image/png'};base64,${j.data}`); if (im) return im; } catch (e) { /* coba Drive berikutnya */ }
        }
      }
      return null;
    })());
    return cache.get(src);
  };
  async function draw(it, x, y, w) {
    const h = hOf(it, w);
    if (it.type === 'column') {
      g.fillStyle = it.color || '#ece8ff'; rr(x, y, w, h, 12); g.fill();
      text(it.title || 'Kolom', x + 12, y + 24, w - 24, '#2d274b', 'bold 14px sans-serif');
      let cy = y + 40;
      for (const kid of kids(it.id)) { const kh = hOf(kid, w - 20); await draw(kid, x + 10, cy, w - 20); cy += kh + 8; }
      return h;
    }
    if (it.type === 'image') {
      const im = await loadImg(it.src);
      if (im) {
        g.save();
        if (it.rot && !it.col) { g.translate(x + w / 2, y + h / 2); g.rotate((it.rot * Math.PI) / 180); g.translate(-x - w / 2, -y - h / 2); }
        rr(x, y, w, h, 8); g.clip();
        const c = it.crop || { x: 0, y: 0, w: 1, h: 1 }, iw = im.naturalWidth, ih = im.naturalHeight;
        g.translate(x + (it.flipH ? w : 0), y + (it.flipV ? h : 0)); g.scale(it.flipH ? -1 : 1, it.flipV ? -1 : 1);
        g.drawImage(im, c.x * iw, c.y * ih, c.w * iw, c.h * ih, 0, 0, w, h);
        g.restore();
      } else { hn.missingImgs++; g.fillStyle = '#e9e1f4'; rr(x, y, w, h, 8); g.fill(); text('🖼 gambar (lihat di aplikasi)', x + 10, y + h / 2, w - 20, '#8a829c'); }
      return h;
    }
    if (it.type === 'color') { g.fillStyle = it.color || '#ccc'; rr(x, y, w, h, 10); g.fill(); text(it.color || '', x + 10, y + h - 12, w, '#fff', 'bold 12px sans-serif'); return h; }
    if (it.type === 'todo') {
      g.fillStyle = '#fff'; rr(x, y, w, h, 10); g.fill(); g.strokeStyle = '#e3dcee'; g.stroke();
      text(it.title || 'To-do', x + 12, y + 22, w - 24, '#2d274b', 'bold 13px sans-serif');
      (it.items || []).forEach((r, n) => text(`${r.d ? '☑' : '☐'} ${r.t || ''}`, x + 12, y + 46 + n * 24, w - 24, r.d ? '#8a829c' : '#2d274b'));
      return h;
    }
    if (it.type === 'link') { g.fillStyle = '#fff'; rr(x, y, w, h, 10); g.fill(); g.strokeStyle = '#e3dcee'; g.stroke(); text('🔗 ' + (it.title || it.url || ''), x + 12, y + 24, w - 24, '#2457d6', 'bold 13px sans-serif'); text(it.url || '', x + 12, y + 44, w - 24, '#8a829c', '11px sans-serif'); return h; }
    if (it.type === 'board') { g.fillStyle = '#d9ecff'; rr(x, y, w, h, 12); g.fill(); text('▦ ' + (it.title || 'Board'), x + 12, y + 30, w - 24, '#2d274b', 'bold 14px sans-serif'); return h; }
    if (it.type === 'note') { g.fillStyle = it.color || '#fff3a8'; rr(x, y, w, h, 8); g.fill(); }
    text(it.text || '', x + 10, y + 22, w - 20, '#2d274b', it.type === 'text' ? '15px sans-serif' : '13px sans-serif');
    return h;
  }
  for (const it of free) { const r = rect.get(it.id); await draw(it, r.x, r.y, r.w); }
  g.strokeStyle = '#6c63d6'; g.fillStyle = '#6c63d6'; g.lineWidth = 2;
  all.filter((i) => i.type === 'arrow').forEach((a) => {
    const end = (id, anc, x, y) => { if (id) { const r = rect.get(id); return r ? { rect: r, anc } : null; } return x === undefined ? null : { pt: { x, y } }; };
    const A = end(a.from, a.fa, a.x1, a.y1), B = end(a.to, a.ta, a.x2, a.y2);
    if (!A || !B) return;
    const geo = cvArrowGeom(A, B, a.bend), p1 = geo.p1, p2 = geo.p2;
    g.setLineDash(a.dash ? [9, 7] : []);
    g.beginPath(); g.moveTo(p1.x, p1.y); if (a.bend) g.quadraticCurveTo(geo.c.x, geo.c.y, p2.x, p2.y); else g.lineTo(p2.x, p2.y); g.stroke();
    g.setLineDash([]);
    const from = a.bend ? geo.c : p1, an = Math.atan2(p2.y - from.y, p2.x - from.x);
    g.beginPath(); g.moveTo(p2.x, p2.y); g.lineTo(p2.x - 12 * Math.cos(an - 0.4), p2.y - 12 * Math.sin(an - 0.4)); g.lineTo(p2.x - 12 * Math.cos(an + 0.4), p2.y - 12 * Math.sin(an + 0.4)); g.closePath(); g.fill();
  });
  return new Promise((res) => cv2.toBlob((b) => res(b), 'image/png'));
}
