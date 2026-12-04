# Management Letter Otomatis

Aplikasi web untuk menyusun **draf management letter** langsung dari jurnal:

1. Unggah jurnal (Excel `.xlsx`/`.xls` atau CSV), boleh satu file atau beberapa file.
2. Sistem membaca jurnal, menjumlahkan nilai **per akun per bulan**, lalu membandingkan bulan berjalan dengan bulan pembanding.
3. Sistem **memilih akun yang layak dibahas**, yaitu akun yang naik atau turun signifikan menurut kriteria materialitas.
4. Untuk tiap akun, sistem **menyusun alasan** dari keterangan transaksi yang mendorong perubahan (transaksi baru, transaksi yang tidak berulang, nilai yang naik/turun, transaksi tunggal yang signifikan, jurnal penyesuaian), ditambah rekomendasi.
5. Draf bisa diedit langsung di layar, lalu diunduh sebagai **Word**, **kertas kerja Excel**, atau dicetak ke **PDF**.

🔒 **Kerahasiaan data klien:** seluruh proses berjalan di browser pengguna. Jurnal **tidak diunggah ke server mana pun**, termasuk GitHub. GitHub hanya menyimpan kode aplikasinya.

---

## Cara memasang di GitHub (sekali saja, tanpa instalasi apa pun)

1. Masuk ke [github.com](https://github.com) lalu klik **New repository**. Beri nama, misalnya `management-letter`, lalu klik **Create repository**.
2. Di halaman repository, klik **Add file → Upload files**. Seret **seluruh isi** folder ini (`index.html`, folder `css`, `js`, `contoh`, `tests`, dan `README.md`), lalu klik **Commit changes**.
3. Buka **Settings → Pages**. Pada *Build and deployment*, pilih **Source: Deploy from a branch**, **Branch: `main`**, folder **`/ (root)`**, lalu klik **Save**.
4. Tunggu 1–2 menit. Aplikasi akan tersedia di alamat
   `https://<nama-akun-github>.github.io/management-letter/`

> Bila repository dibuat **private**, GitHub Pages membutuhkan paket GitHub berbayar. Karena data jurnal tidak pernah tersimpan di GitHub, repository public tetap aman. Yang terlihat publik hanya kodenya.

Aplikasi juga bisa dipakai tanpa GitHub: buka `index.html` langsung di browser. Tombol "Coba dengan jurnal contoh" hanya berfungsi bila aplikasi dibuka lewat GitHub Pages; jika dibuka langsung, unggah `contoh/contoh-jurnal.xlsx` secara manual.

## Format jurnal

Kolom dikenali otomatis dari judulnya. Kalau ada yang tidak terdeteksi, pilih secara manual di bagian **Periksa pemetaan kolom**.

| Kolom | Wajib? | Contoh judul yang dikenali |
|---|---|---|
| Tanggal | Ya | Tanggal, Tgl, Date |
| Nama akun / Kode akun | Ya (salah satu) | Nama Akun, Perkiraan, Rekening / Kode Akun, No Akun, COA |
| Debit & Kredit | Ya | Debit/Debet, Kredit, **atau** Jumlah + kolom D/K |
| Keterangan | Sangat disarankan | Keterangan, Uraian, Deskripsi, Memo |
| No. bukti | Opsional | No Bukti, No Jurnal, Voucher, Ref |

- Baris judul laporan di atas tabel (nama perusahaan, judul) dilewati otomatis.
- Format angka Indonesia (`1.250.000,00`) maupun Inggris (`1,250,000.00`) didukung.
- Tanggal yang hanya diisi pada baris pertama satu voucher otomatis dipakai untuk baris-baris berikutnya.
- Kategori akun (aset, kewajiban, ekuitas, pendapatan, beban) ditebak dari nama akun, lalu dari digit pertama kode akun (1 aset, 2 kewajiban, 3 ekuitas, 4 pendapatan, 5–6 beban). Kategori bisa diubah di tabel hasil.

## Cara sistem memilih akun

Akun dibahas apabila:

- selisihnya ≥ **materialitas** (default otomatis: 1% dari total nilai akun pada periode berjalan), **dan**
- perubahannya ≥ **persentase minimal** (default 10%), **atau** selisihnya sangat besar (≥ 2× materialitas).

Akun diurutkan dari selisih terbesar dan dibatasi jumlah maksimal (default 10). Semua kriteria bisa diubah, dan setiap akun bisa dicentang atau dilepas secara manual.

## Cara sistem menyusun alasan

Transaksi pada akun yang dibahas dikelompokkan berdasarkan kemiripan keterangan. Angka, nomor invoice, dan nama bulan diabaikan, sehingga misalnya *"Pembelian solar No 1234"* dan *"Pembelian solar No 5678"* masuk satu kelompok. Kelompok yang paling banyak menjelaskan perubahan kemudian dinarasikan:

- **transaksi baru** yang tidak ada di bulan pembanding,
- **transaksi tidak berulang** yang ada bulan lalu tetapi tidak ada bulan ini,
- **kenaikan/penurunan nilai** pada transaksi rutin,
- **faktor pengimbang** (perubahan arah berlawanan),
- **transaksi tunggal yang signifikan** beserta nomor bukti dan tanggalnya,
- **jurnal penyesuaian/koreksi** (reklas, akrual, pencadangan, penyusutan).

Alasan ini berasal dari data jurnal. Hal yang hanya diketahui manajemen (misalnya *mengapa* overhaul dilakukan) tetap perlu dilengkapi atau dikonfirmasi sebelum surat dikirim.

## Struktur kode

```
index.html          Halaman aplikasi
css/style.css       Tampilan
js/engine.js        Mesin analisis (baca jurnal, agregasi, seleksi akun, narasi), tanpa ketergantungan
js/app.js           Antarmuka: unggah, pemetaan kolom, tabel, draf, ekspor
contoh/             Jurnal contoh (CSV & Excel)
tests/uji-mesin.js  Uji otomatis mesin analisis: node tests/uji-mesin.js
```

Pembacaan Excel memakai pustaka [SheetJS](https://sheetjs.com) dari CDN (butuh internet saat halaman dibuka). File CSV tetap bisa dibaca tanpa internet.
