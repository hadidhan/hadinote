/**
 * HadiNote — skrip Google Drive (HadiNote.gs v2: tambah info sisa ruang & tolak unggah bila Drive penuh)
 *
 * Satu skrip ini mengurus dua hal di Google Drive milikmu:
 *   1. Gambar & file kanvas  → folder "HadiNote Files" (satu subfolder per catatan)
 *   2. Data catatan (JSON)   → file "hadinote-data.json" di folder yang sama,
 *                              supaya semua perangkat melihat catatan yang sama.
 * Aksi gambar sama dengan Storage.gs di Task Hub (upload, list, thumb, folder, ping).
 *
 * Cara pasang (sekali saja):
 * 1. Buka script.google.com (akun Google yang Drive-nya mau dipakai) → Proyek baru → hapus isi editor,
 *    tempel SELURUH file ini.
 * 2. Ganti SECRET di bawah dengan kata sandi bebas, mis. "kopi-susu-123". Simpan.
 * 3. Pilih fungsi `izinkan` di bar atas editor → Jalankan → Tinjau izin → pilih akun →
 *    Lanjutan → "Buka … (tidak aman)" → Izinkan. (Wajib SEBELUM deploy.)
 * 4. Deploy → Deployment baru → jenis "Aplikasi web"
 *      Jalankan sebagai: Saya
 *      Yang memiliki akses: Siapa saja
 * 5. Salin URL Aplikasi Web (…/exec).
 * 6. Di HadiNote: ⚙ Pengaturan → tempel URL dan kata sandi → "Simpan & tes".
 *
 * Drive penuh? Pasang salinan skrip ini di akun Google lain (langkah 1–5), lalu tambahkan sebagai
 * Drive kedua di ⚙ Pengaturan. Gambar baru otomatis masuk ke Drive yang masih lega; data catatan
 * tetap di Drive pertama. Gambar lama tetap tampil dari Drive asalnya.
 *
 * Kalau skrip ini diperbarui: Deploy → Kelola deployment → ✏️ → Versi: Versi baru → Deploy
 * (URL tetap sama).
 *
 * Catatan: file gambar diatur "siapa saja dengan link bisa melihat" agar pratinjau tampil di kanvas.
 * File data catatan (hadinote-data.json) tetap privat. Batas unggah ± 18 MB per file.
 */

const SECRET = 'GANTI-DENGAN-KATA-SANDI-KAMU';
const ROOT_FOLDER_NAME = 'HadiNote Files';
const DATA_FILE_NAME = 'hadinote-data.json';
const MAX_BYTES = 18 * 1024 * 1024;

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
function safeName_(s) {
  return String(s || 'file').replace(/[\\/:*?"<>|#%]/g, '-').trim().slice(0, 120) || 'file';
}
function getFolder_(parent, name) {
  const it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}
function rootFolder_() {
  const it = DriveApp.getFoldersByName(ROOT_FOLDER_NAME);
  return it.hasNext() ? it.next() : DriveApp.createFolder(ROOT_FOLDER_NAME);
}
function dataFile_(create) {
  const root = rootFolder_();
  const it = root.getFilesByName(DATA_FILE_NAME);
  if (it.hasNext()) return it.next();
  return create ? root.createFile(DATA_FILE_NAME, '', 'application/json') : null;
}

/** Jalankan SEKALI dari editor untuk memberi izin akses Drive. */
function izinkan() {
  const root = rootFolder_();
  UrlFetchApp.fetch('https://www.google.com/generate_204', { muteHttpExceptions: true });
  Logger.log('Izin Drive OK. Folder: ' + root.getUrl());
}

function doGet() {
  return json_({ ok: true, service: 'hadinote', version: 2 });
}

function doPost(e) {
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (!req.token || req.token !== SECRET) return json_({ ok: false, error: 'Kata sandi salah.' });

    if (req.action === 'ping') {
      return json_({ ok: true, hn: true, v: 2, folder: rootFolder_().getUrl(), used: DriveApp.getStorageUsed(), limit: DriveApp.getStorageLimit() });
    }
    if (req.action === 'quota') {
      return json_({ ok: true, used: DriveApp.getStorageUsed(), limit: DriveApp.getStorageLimit() });
    }

    /* ----- data catatan ----- */
    if (req.action === 'hn_load') {
      const f = dataFile_(false);
      const rev = Number(PropertiesService.getScriptProperties().getProperty('rev') || 0);
      if (!f || !rev) return json_({ ok: true, data: null, rev: 0 });
      return json_({ ok: true, data: f.getBlob().getDataAsString(), rev: rev });
    }
    if (req.action === 'hn_save') {
      const lock = LockService.getScriptLock();
      lock.waitLock(20000);
      try {
        const props = PropertiesService.getScriptProperties();
        const cur = Number(props.getProperty('rev') || 0);
        if (cur && Number(req.base || 0) !== cur) return json_({ ok: false, conflict: true, rev: cur });
        const f = dataFile_(true);
        f.setContent(String(req.data || ''));
        const rev = Date.now();
        props.setProperty('rev', String(rev));
        return json_({ ok: true, rev: rev });
      } finally { lock.releaseLock(); }
    }

    /* ----- gambar & file ----- */
    if (req.action === 'folder') {
      const f = getFolder_(rootFolder_(), safeName_(req.folder || 'Umum'));
      return json_({ ok: true, folderUrl: f.getUrl() });
    }
    if (req.action === 'list') {
      const it = rootFolder_().getFoldersByName(safeName_(req.folder || 'Umum'));
      if (!it.hasNext()) return json_({ ok: true, files: [] });
      const fi = it.next().getFiles();
      const files = [];
      while (fi.hasNext() && files.length < 500) {
        const f = fi.next();
        try { if (f.getSharingAccess() !== DriveApp.Access.ANYONE_WITH_LINK) f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (err) {}
        const id = f.getId();
        files.push({ id: id, name: f.getName(), size: f.getSize(), mime: f.getMimeType(), at: f.getDateCreated().getTime(), url: 'https://drive.google.com/file/d/' + id + '/view' });
      }
      files.sort(function (a, b) { return b.at - a.at; });
      return json_({ ok: true, files: files });
    }
    if (req.action === 'thumb') {
      const file = DriveApp.getFileById(String(req.id || ''));
      const w = Math.max(200, Math.min(2000, Number(req.w) || 1200));
      let blob = null;
      try {
        const r = UrlFetchApp.fetch('https://drive.google.com/thumbnail?id=' + encodeURIComponent(file.getId()) + '&sz=w' + w,
          { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true, followRedirects: true });
        if (r.getResponseCode() === 200 && /^image\//.test(String(r.getHeaders()['Content-Type'] || r.getBlob().getContentType()))) blob = r.getBlob();
      } catch (err) {}
      if (!blob && /^image\//.test(file.getMimeType()) && file.getSize() < 6 * 1024 * 1024) blob = file.getBlob();
      if (!blob) return json_({ ok: false, error: 'Pratinjau gambar tidak tersedia.' });
      return json_({ ok: true, mime: blob.getContentType() || 'image/png', data: Utilities.base64Encode(blob.getBytes()) });
    }
    if (req.action === 'upload') {
      const bytes = Utilities.base64Decode(String(req.data || ''));
      if (!bytes.length) return json_({ ok: false, error: 'File kosong.' });
      if (bytes.length > MAX_BYTES) return json_({ ok: false, error: 'File terlalu besar (maks 18 MB). Unggah lewat Drive lalu tempel linknya.' });
      const lim = DriveApp.getStorageLimit();
      if (lim && lim - DriveApp.getStorageUsed() < bytes.length + 20 * 1024 * 1024) return json_({ ok: false, error: 'Drive penuh.' });
      const folder = getFolder_(rootFolder_(), safeName_(req.folder || 'Umum'));
      const file = folder.createFile(Utilities.newBlob(bytes, String(req.mime || 'application/octet-stream'), safeName_(req.name)));
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      const id = file.getId();
      return json_({
        ok: true, id: id, name: file.getName(), size: bytes.length,
        url: 'https://drive.google.com/file/d/' + id + '/view',
        thumb: 'https://drive.google.com/thumbnail?id=' + id + '&sz=w1200',
        folderUrl: folder.getUrl(),
      });
    }
    return json_({ ok: false, error: 'Aksi tidak dikenal.' });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}
