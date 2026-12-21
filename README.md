# HadiNote

Kanvas catatan & referensi bergaya Milanote, berdiri sendiri (dipisah dari Studio Task Hub).
Kode kanvasnya sama dengan Brief Milanote di Task Hub (`brief.js`).

## Fitur kanvas
Catatan tempel, teks (4 ukuran), to-do, link, gambar (unggah / tempel / seret, crop, balik, putar), warna, kolom, board bersarang, panah yang menempel ke kartu, template (Model, Emote, Moodboard), pilih banyak, undo/redo, salin/tempel/duplikat, geser & zoom (roda mouse, pinch, klik kanan seret), galeri gambar dari folder Drive, ekspor PNG.

## Tambahan di HadiNote
Beranda daftar catatan (cari, sematkan, warna, duplikat, hapus), mode gelap, cadangan JSON, sinkron otomatis ke Google Drive antar perangkat.

## Pasang online (GitHub Pages)
1. Buat repo baru `hadinote` di GitHub, unggah semua isi folder ini.
2. Settings → Pages → Deploy from branch → `main` / root.
3. Buka `https://hadidhan.github.io/hadinote/`.

## Sambung Google Drive (bisa beberapa Drive; otomatis pindah bila penuh)
Buka `HadiNote.gs` dan ikuti petunjuk di bagian atas file (sekali saja), lalu isi URL + kata sandi di ⚙ Pengaturan. Data catatan jadi `hadinote-data.json` dan gambar masuk folder `HadiNote Files` di Drive.
Tanpa Drive, semua tetap tersimpan di perangkat (gambar kecil di-inline, maks 8 per catatan).
