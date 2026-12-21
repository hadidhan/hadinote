/* HadiNote — beranda (daftar catatan), pengaturan Drive, cadangan. Dimuat setelah core.js & brief.js */

const HN_COLORS = ['#fff3a8', '#ffd6e0', '#cfeaff', '#d6f5d6', '#e6dcff', '#ffe0b3'];
const $ = (id) => document.getElementById(id);
const hq = { q: '' };

function hnApplyTheme() {
  document.documentElement.setAttribute('data-theme', hnCfg.theme === 'dark' ? 'dark' : 'light');
  const m = document.querySelector('meta[name=theme-color]');
  if (m) m.content = hnCfg.theme === 'dark' ? '#1b1830' : '#ffe278';
  const b = $('btn-theme'); if (b) b.textContent = hnCfg.theme === 'dark' ? '☀️' : '🌙';
}

function hnCount(n) { return appState.wfBriefItems.filter((i) => i.cardId === n.id && i.type !== 'arrow').length; }
function hnAgo(t) {
  if (!t) return '';
  const d = Date.now() - t;
  if (d < 60000) return 'baru saja';
  if (d < 3600000) return Math.round(d / 60000) + ' mnt lalu';
  if (d < 86400000) return Math.round(d / 3600000) + ' jam lalu';
  if (d < 7 * 86400000) return Math.round(d / 86400000) + ' hari lalu';
  return new Date(t).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'short', year: 'numeric' });
}
function hnTouchNote(n) { n.updated = Date.now(); syncToCloudIfConfigured(); }

/** ubah waktu terakhir dibuka/diubah saat isi kanvas berubah */
function hnNoteUpdatedAt(n) {
  let t = n.updated || n.created || 0;
  appState.wfBriefItems.forEach((i) => { if (i.cardId === n.id && (i._ut || 0) > t) t = i._ut; });
  return t;
}

function renderWorkflow() { renderHome(); } // dipanggil brief.js saat kanvas ditutup

function renderHome() {
  const box = $('notes');
  const q = hq.q.trim().toLowerCase();
  let list = appState.wfCards.slice();
  if (q) list = list.filter((n) => (n.title || '').toLowerCase().includes(q) || appState.wfBriefItems.some((i) => i.cardId === n.id && ((i.text || '') + (i.title || '') + (i.url || '')).toLowerCase().includes(q)));
  list.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (hnCfg.sort === 'name' ? (a.title || '').localeCompare(b.title || '') : hnNoteUpdatedAt(b) - hnNoteUpdatedAt(a)));
  $('empty').classList.toggle('hidden', appState.wfCards.length > 0);
  $('noresult').classList.toggle('hidden', !(appState.wfCards.length && !list.length));
  box.innerHTML = list.map((n) => {
    const cnt = hnCount(n);
    const thumbs = appState.wfBriefItems.filter((i) => i.cardId === n.id && i.type === 'image' && !i.board && i.src).slice(0, 3);
    return `<div class="hn-card" data-id="${escapeHTML(n.id)}" style="--c:${escapeHTML(n.color || HN_COLORS[0])}" tabindex="0">
      <div class="hn-band">${thumbs.length ? thumbs.map((t) => `<img loading="lazy" referrerpolicy="no-referrer" alt="" src="${escapeHTML(t.src)}" />`).join('') : `<span class="hn-emoji">${escapeHTML(n.emoji || '📝')}</span>`}</div>
      <div class="hn-body">
        <div class="hn-title">${n.pinned ? '📌 ' : ''}${escapeHTML(n.title || 'Tanpa judul')}</div>
        <div class="hn-meta">${cnt} elemen · ${hnAgo(hnNoteUpdatedAt(n))}</div>
      </div>
      <button type="button" class="hn-more" data-more="${escapeHTML(n.id)}" title="Menu">⋯</button>
    </div>`;
  }).join('');
  box.querySelectorAll('.hn-card').forEach((el) => {
    el.addEventListener('click', (e) => { if (e.target.closest('[data-more]')) return; hnOpen(el.dataset.id); });
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter') hnOpen(el.dataset.id); });
  });
  box.querySelectorAll('[data-more]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); hnCardMenu(b, b.dataset.more); }));
  hnRefreshChip();
}

function hnOpen(id) {
  const n = appState.wfCards.find((x) => x.id === id);
  if (!n) return;
  n.opened = Date.now();
  history.replaceState(null, '', '#n=' + encodeURIComponent(id));
  openBrief(n);
}
const _closeBrief0 = closeBrief;
closeBrief = function () { // eslint-disable-line no-global-assign
  if (location.hash.startsWith('#n=')) history.replaceState(null, '', location.pathname + location.search);
  _closeBrief0();
};

function hnNewNote(title, color) {
  const n = { id: uid('n'), title: title || 'Catatan baru', color: color || HN_COLORS[appState.wfCards.length % HN_COLORS.length], created: Date.now(), updated: Date.now(), marketId: 'hn', files: [] };
  appState.wfCards.push(n);
  syncToCloudIfConfigured();
  return n;
}

/* ---------- dialog kecil ---------- */
function hnModal(html, { wide } = {}) {
  const o = document.createElement('div');
  o.className = 'hn-ov';
  o.innerHTML = `<div class="hn-modal ${wide ? 'wide' : ''}" role="dialog">${html}</div>`;
  document.body.appendChild(o);
  const close = () => o.remove();
  o.addEventListener('mousedown', (e) => { if (e.target === o) close(); });
  o.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  return { o, close, q: (s) => o.querySelector(s) };
}

function hnAskName(title, value, cb) {
  const m = hnModal(`<h3>${escapeHTML(title)}</h3><input class="hn-input" id="hn-name" maxlength="80" value="${escapeHTML(value || '')}" /><div class="hn-row end"><button class="btn btn-ghost btn-sm" data-x>Batal</button><button class="btn btn-primary btn-sm" data-ok>Simpan</button></div>`);
  const inp = m.q('#hn-name'); inp.focus(); inp.select();
  const ok = () => { const v = inp.value.trim(); if (!v) return; m.close(); cb(v); };
  m.q('[data-ok]').addEventListener('click', ok);
  m.q('[data-x]').addEventListener('click', m.close);
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') ok(); });
}

function hnConfirm(msg, okLabel, cb) {
  const m = hnModal(`<p class="hn-p">${escapeHTML(msg)}</p><div class="hn-row end"><button class="btn btn-ghost btn-sm" data-x>Batal</button><button class="btn btn-primary btn-sm danger" data-ok>${escapeHTML(okLabel)}</button></div>`);
  m.q('[data-ok]').addEventListener('click', () => { m.close(); cb(); });
  m.q('[data-x]').addEventListener('click', m.close);
}

/* ---------- menu kartu ---------- */
function hnCardMenu(btn, id) {
  document.querySelectorAll('.hn-pop').forEach((p) => p.remove());
  const n = appState.wfCards.find((x) => x.id === id); if (!n) return;
  const pop = document.createElement('div');
  pop.className = 'hn-pop';
  pop.innerHTML = `<button data-a="open">📂 Buka</button><button data-a="rename">✏️ Ubah nama</button><button data-a="pin">${n.pinned ? '📍 Lepas sematan' : '📌 Sematkan'}</button><button data-a="dup">⧉ Duplikat</button>
    <div class="hn-sw">${HN_COLORS.map((c) => `<i data-c="${c}" style="background:${c}"></i>`).join('')}</div><button data-a="del" class="dng">🗑 Hapus</button>`;
  document.body.appendChild(pop);
  const r = btn.getBoundingClientRect();
  pop.style.top = Math.min(window.innerHeight - pop.offsetHeight - 8, r.bottom + 4) + 'px';
  pop.style.left = Math.max(8, Math.min(window.innerWidth - pop.offsetWidth - 8, r.right - pop.offsetWidth)) + 'px';
  const off = () => { pop.remove(); document.removeEventListener('mousedown', away, true); };
  const away = (e) => { if (!pop.contains(e.target)) off(); };
  setTimeout(() => document.addEventListener('mousedown', away, true), 0);
  pop.querySelectorAll('[data-c]').forEach((s) => s.addEventListener('click', () => { n.color = s.dataset.c; hnTouchNote(n); off(); renderHome(); }));
  pop.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => {
    const a = b.dataset.a; off();
    if (a === 'open') hnOpen(id);
    else if (a === 'rename') hnAskName('Ubah nama catatan', n.title, (v) => { n.title = v; hnTouchNote(n); renderHome(); });
    else if (a === 'pin') { n.pinned = !n.pinned; hnTouchNote(n); renderHome(); }
    else if (a === 'dup') { hnDuplicate(n); renderHome(); showToast('Catatan diduplikat'); }
    else if (a === 'del') hnConfirm(`Hapus "${n.title}" beserta isi kanvasnya? Ini tidak bisa dibatalkan.`, 'Hapus', () => {
      appState.wfCards = appState.wfCards.filter((x) => x.id !== id);
      appState.wfBriefItems = appState.wfBriefItems.filter((i) => i.cardId !== id);
      syncToCloudIfConfigured(); renderHome();
    });
  }));
}

function hnDuplicate(n) {
  const map = new Map();
  const nid = uid('n');
  const copy = { ...JSON.parse(JSON.stringify(n)), id: nid, title: n.title + ' (salinan)', created: Date.now(), updated: Date.now(), pinned: false };
  delete copy._ut;
  const src = appState.wfBriefItems.filter((i) => i.cardId === n.id && i.type !== 'presence');
  src.forEach((i) => map.set(i.id, uid('bf')));
  const items = src.map((i) => {
    const c = JSON.parse(JSON.stringify(i));
    c.id = map.get(i.id); c.cardId = nid;
    if (c.board) c.board = map.get(c.board) || '';
    if (c.col) c.col = map.get(c.col) || '';
    if (c.from) c.from = map.get(c.from) || '';
    if (c.to) c.to = map.get(c.to) || '';
    delete c._ut;
    return c;
  });
  appState.wfCards.push(copy);
  appState.wfBriefItems.push(...items);
  syncToCloudIfConfigured();
}

/* ---------- pengaturan ---------- */
let hnGsCache = '';
async function hnCopyScript() {
  try {
    if (!hnGsCache) hnGsCache = await (await fetch('HadiNote.gs', { cache: 'no-store' })).text();
    await navigator.clipboard.writeText(hnGsCache);
    showToast('Skrip HadiNote.gs disalin. Tempel di script.google.com');
  } catch (e) { showToast('Tidak bisa menyalin. Buka file HadiNote.gs di folder aplikasi.'); }
}

function hnOpenSettings() {
  const m = hnModal(`
    <div class="hn-mh"><h3>⚙ Pengaturan</h3><button class="btn btn-ghost btn-sm" data-x>✕</button></div>
    <div class="hn-sec">
      <h4>☁ Google Drive (bisa lebih dari satu)</h4>
      <p class="hn-p sm">Catatan dan gambar disimpan di Drive-mu lewat skrip <b>HadiNote.gs</b> (sama seperti Storage.gs di Task Hub). Tanpa Drive, semuanya tetap tersimpan di perangkat ini.</p>
      <div id="s-drives"></div>
      <div class="hn-row"><button class="btn btn-secondary btn-sm" id="s-add">＋ Tambah Drive</button></div>
      <p class="hn-p sm">Drive 1 = utama (menyimpan data catatan). Gambar baru masuk ke Drive pertama yang masih lega; kalau penuh otomatis pindah ke Drive berikutnya. Semua tetap satu kanvas.</p>
      <label class="hn-ck"><input type="checkbox" id="s-auto" ${hnCfg.auto ? 'checked' : ''} /> Sinkron otomatis setelah mengedit</label>
      <div class="hn-row"><button class="btn btn-primary btn-sm" id="s-test">Simpan &amp; tes semua</button><button class="btn btn-secondary btn-sm" id="s-sync">🔄 Sinkron sekarang</button><button class="btn btn-ghost btn-sm" id="s-copy">📋 Salin skrip HadiNote.gs</button></div>
      <p class="hn-p sm" id="s-msg"></p>
      <details class="hn-det"><summary>Cara pasang skrip (sekali saja)</summary>
        <ol>
          <li>Buka <b>script.google.com</b> di akun Google yang Drive-nya mau dipakai → Proyek baru.</li>
          <li>Hapus isi editor, tempel skrip (tombol Salin di atas). Ganti <code>SECRET</code> dengan kata sandi bebas. Simpan.</li>
          <li>Pilih fungsi <code>izinkan</code> → Jalankan → setujui izin.</li>
          <li>Deploy → Deployment baru → Aplikasi web → Jalankan sebagai: <b>Saya</b>, akses: <b>Siapa saja</b>.</li>
          <li>Salin URL <code>…/exec</code> ke kolom di atas, isi kata sandi yang sama, lalu <b>Simpan &amp; tes</b>.</li>
          <li><b>Drive penuh?</b> Ulangi langkah 1–5 di akun Google lain, lalu klik <b>＋ Tambah Drive</b>.</li>
        </ol>
        <p class="hn-p sm">Skrip lama (Storage.gs / HadiNote v1) masih bisa dipakai untuk gambar, tetapi info sisa ruang dan pindah otomatis saat penuh butuh HadiNote.gs v2 — perbarui lewat Deploy → Kelola deployment → Versi baru.</p>
      </details>
    </div>
    <div class="hn-sec">
      <h4>💾 Cadangan</h4>
      <div class="hn-row"><button class="btn btn-secondary btn-sm" id="s-exp">⬇ Ekspor JSON</button><button class="btn btn-secondary btn-sm" id="s-imp">⬆ Impor JSON</button><input type="file" id="s-impf" accept=".json,application/json" hidden /></div>
      <p class="hn-p sm">Impor menggabungkan dengan data yang ada (tidak menimpa).</p>
    </div>
    <div class="hn-sec">
      <h4>Tampilan</h4>
      <div class="hn-row"><label class="hn-ck"><input type="checkbox" id="s-dark" ${hnCfg.theme === 'dark' ? 'checked' : ''} /> Mode gelap</label>
      <select class="hn-input slim" id="s-sort"><option value="updated" ${hnCfg.sort === 'updated' ? 'selected' : ''}>Urut: terbaru diubah</option><option value="name" ${hnCfg.sort === 'name' ? 'selected' : ''}>Urut: nama</option></select></div>
    </div>`, { wide: true });
  const msg = (t, bad) => { const e = m.q('#s-msg'); e.textContent = t; e.className = 'hn-p sm' + (bad ? ' bad' : ''); };
  const drawDrives = () => {
    const box = m.q('#s-drives');
    if (!hnCfg.drives.length) hnCfg.drives.push({ id: uid('d'), name: 'Drive 1', url: '', token: '' });
    box.innerHTML = hnCfg.drives.map((d, i) => {
      const pct = d.limit ? Math.min(100, Math.round((d.used / d.limit) * 100)) : 0;
      return `<div class="hn-drive" data-i="${i}">
        <div class="hn-dh"><input class="hn-input slim" data-f="name" value="${escapeHTML(d.name || 'Drive ' + (i + 1))}" />${i === 0 ? '<span class="hn-tag">utama</span>' : ''}<span class="hn-sp"></span>${hnCfg.drives.length > 1 ? '<button class="btn btn-ghost btn-sm" data-del title="Hapus Drive ini dari daftar">✕</button>' : ''}</div>
        <label class="hn-l">URL Aplikasi Web (…/exec)<input class="hn-input" data-f="url" placeholder="https://script.google.com/macros/s/…/exec" value="${escapeHTML(d.url || '')}" /></label>
        <label class="hn-l">Kata sandi<input class="hn-input" data-f="token" type="password" autocomplete="off" value="${escapeHTML(d.token || '')}" /></label>
        <div class="hn-q">${d.limit ? `<div class="hn-bar"><i style="width:${pct}%" class="${pct > 90 ? 'hot' : ''}"></i></div><small>${hnFmtBytes(d.used)} dari ${hnFmtBytes(d.limit)} terpakai${d.fullAt && Date.now() - d.fullAt < 1800000 ? ' · penuh, dilewati' : ''}</small>` : '<small>Belum dicek</small>'}</div>
      </div>`;
    }).join('');
    box.querySelectorAll('.hn-drive').forEach((el) => {
      const d = hnCfg.drives[+el.dataset.i];
      el.querySelectorAll('[data-f]').forEach((inp) => inp.addEventListener('input', () => { d[inp.dataset.f] = inp.dataset.f === 'token' ? inp.value : inp.value.trim(); hnSaveCfg(); }));
      const del = el.querySelector('[data-del]');
      if (del) del.addEventListener('click', () => { hnCfg.drives.splice(+el.dataset.i, 1); hnSaveCfg(); drawDrives(); });
    });
  };
  const read = () => { hnCfg.auto = m.q('#s-auto').checked; hnCfg.drives = hnCfg.drives.filter((d, i) => d.url || i === 0); hnSaveCfg(); };
  drawDrives();
  m.q('[data-x]').addEventListener('click', () => { read(); m.close(); hnRefreshChip(); });
  m.q('#s-copy').addEventListener('click', hnCopyScript);
  m.q('#s-add').addEventListener('click', () => { hnCfg.drives.push({ id: uid('d'), name: 'Drive ' + (hnCfg.drives.length + 1), url: '', token: '' }); hnSaveCfg(); drawDrives(); });
  m.q('#s-test').addEventListener('click', async () => {
    read(); if (!hnDriveOn()) { msg('Isi URL dulu.', true); return; }
    msg('Menghubungi Drive…');
    const out = []; let bad = false;
    for (const d of hnDrives()) {
      try {
        const r = await hnCall({ action: 'ping' }, d);
        d.used = r.used; d.limit = r.limit; d.qAt = Date.now(); d.free = r.limit ? r.limit - r.used : null; d.fullAt = 0;
        if (!r.hn) { bad = true; out.push(`${d.name}: tersambung, tapi skrip belum HadiNote.gs.`); } else out.push(`${d.name}: ✓`);
      } catch (e) { bad = true; out.push(`${d.name}: ⚠ ${e.message}`); }
    }
    hnSaveCfg(); drawDrives(); msg(out.join('  ·  '), bad);
    if (!bad) hnCloudSync({ quiet: false });
  });
  m.q('#s-sync').addEventListener('click', async () => { read(); if (!hnDriveOn()) { msg('Isi URL dulu.', true); return; } msg('Menyinkron…'); await hnCloudSync({ quiet: false }); msg(hn.status === 'saved' ? '✓ Sinkron selesai.' : '⚠ ' + hn.statusMsg, hn.status !== 'saved'); renderHome(); });
  m.q('#s-dark').addEventListener('change', (e) => { hnCfg.theme = e.target.checked ? 'dark' : 'light'; hnSaveCfg(); hnApplyTheme(); });
  m.q('#s-sort').addEventListener('change', (e) => { hnCfg.sort = e.target.value; hnSaveCfg(); renderHome(); });
  m.q('#s-exp').addEventListener('click', () => {
    hnFlushNow();
    const blob = new Blob([JSON.stringify(hnDoc())], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = 'HadiNote-cadangan-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  });
  m.q('#s-imp').addEventListener('click', () => m.q('#s-impf').click());
  m.q('#s-impf').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (!d || !Array.isArray(d.notes) || !Array.isArray(d.items)) throw new Error('Bukan file cadangan HadiNote.');
      hnMerge({ notes: d.notes, items: d.items, tomb: {} });
      syncToCloudIfConfigured(); renderHome(); msg(`✓ ${d.notes.length} catatan digabung.`);
    } catch (err) { msg('⚠ ' + err.message, true); }
    e.target.value = '';
  });
}

/* ---------- sinkron dari Drive mengubah data ---------- */
function hnAfterRemote() {
  if (typeof cv !== 'undefined' && cv) cvRefreshIfOpen(); else renderHome();
}

/* ---------- mulai ---------- */
function hnInit() {
  hnLoadLocal();
  hnApplyTheme();
  $('btn-theme').addEventListener('click', () => { hnCfg.theme = hnCfg.theme === 'dark' ? 'light' : 'dark'; hnSaveCfg(); hnApplyTheme(); });
  $('btn-settings').addEventListener('click', hnOpenSettings);
  $('sync-chip').addEventListener('click', () => { if (!hnDriveOn()) hnOpenSettings(); else hnCloudSync({ quiet: false }); });
  const add = () => hnAskName('Catatan baru', '', (v) => { const n = hnNewNote(v); renderHome(); hnOpen(n.id); });
  $('btn-new').addEventListener('click', add);
  $('btn-new2').addEventListener('click', add);
  $('btn-connect').addEventListener('click', hnOpenSettings);
  $('search').addEventListener('input', (e) => { hq.q = e.target.value; renderHome(); });
  renderHome();
  const m = /#n=([^&]+)/.exec(location.hash);
  if (m) hnOpen(decodeURIComponent(m[1]));
  if (hnDriveOn()) hnCloudSync();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
}
document.addEventListener('DOMContentLoaded', hnInit);
