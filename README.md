# Management Letter Otomatis

Aplikasi web untuk menyusun management letter dari jurnal, dengan login dan penyimpanan cloud.

1. **Banyak ML tersimpan.** Contohnya "ML Juni–Juli 2026" dan "ML Agustus–September 2026". Setiap ML tersimpan dan bisa dibuka kembali kapan saja.
2. **Unggah jurnal.** Format Excel atau CSV, satu file atau beberapa file. Kolom dikenali otomatis.
3. **Tabel analisis.** Menampilkan nilai per akun pada kedua periode, selisih, dan persentase. Sistem memilih akun yang layak dibahas, dan pilihannya bisa diubah dengan mencentang atau melepas akun.
4. **Alasan per akun.** Analisis dan rekomendasi alasan dari sistem tampil di sebelah kiri, teks untuk surat di sebelah kanan. Rekomendasi bisa langsung dipakai atau ditulis ulang.
5. **Unduh Word.** File `.docx` asli, isinya sama dengan pratinjau di layar. Kertas kerja juga bisa diunduh dalam format Excel.

---

## Arsitektur & keamanan

```
Browser pengguna ──HTTPS──> GitHub Pages     (hanya kode aplikasi, tanpa data)
        │
        └──────HTTPS──> Supabase             (login + database PostgreSQL)
                         • Row Level Security
                         • tabel anggota (daftar email yang diizinkan)
                         • log aktivitas yang tidak bisa diubah
```

| Lapisan | Pengamanan |
|---|---|
| Login | Email + kata sandi melalui Supabase Auth. **Pendaftaran publik dimatikan**, sehingga akun hanya bisa dibuat lewat undangan admin. |
| Hak akses | Walaupun seseorang berhasil memiliki akun login, ia **tidak melihat data apa pun** kecuali emailnya terdaftar di tabel `anggota`. Aturan ini ditegakkan oleh database, bukan oleh tampilan, sehingga tidak bisa diakali dari browser. |
| Peran | **Admin**: semua hak, kelola anggota, lihat log. **Editor**: buat dan ubah ML, hapus ML buatannya sendiri. **Pembaca** (misalnya SPV): hanya melihat dan mengunduh Word. |
| Jejak audit | Setiap pembuatan, perubahan, dan penghapusan ML tercatat (siapa dan kapan) di `log_aktivitas`. Log ini tidak bisa diubah atau dihapus dari aplikasi. |
| Minimalisasi data | Hanya transaksi pada dua periode yang dibandingkan yang disimpan. Jurnal tidak pernah disimpan di GitHub. |
| Sesi | Keluar otomatis setelah 30 menit tidak aktif (bisa diatur di `js/config.js`). |
| Tabrakan edit | Jika dua orang mengubah ML yang sama, perubahan yang belakangan **ditolak**, bukan menimpa pekerjaan orang lain. |
| Browser | Content-Security-Policy membatasi skrip hanya dari situs ini dan CDN jsDelivr, dan data hanya dikirim ke Supabase. Seluruh teks pengguna di-*escape* untuk mencegah XSS. |
| Penyimpanan | Koneksi HTTPS (TLS). Database Supabase terenkripsi saat tersimpan (AES-256). |

Aturan database sudah diuji di PostgreSQL. Hasil uji: pembaca tidak bisa mengubah data, orang yang tidak terdaftar melihat 0 data, pengunjung tanpa login ditolak, dan log tidak bisa dihapus.

---

## Pemasangan (sekali saja, ±20 menit)

### 1. Buat project Supabase
1. Daftar di [supabase.com](https://supabase.com) (paket gratis cukup), lalu klik **New project**.
2. Pilih **Region: Southeast Asia (Singapore)**. Buat **database password** yang kuat dan simpan baik-baik.

### 2. Pasang skema database
1. Buka **SQL Editor → New query**.
2. Salin seluruh isi file [`supabase/skema.sql`](supabase/skema.sql), tempel, lalu klik **Run**.
3. Daftarkan diri Anda sebagai admin. Jalankan perintah ini (ganti emailnya):
   ```sql
   insert into public.anggota (email, nama, peran) values ('email.anda@contoh.com', 'Nama Anda', 'admin');
   ```

### 3. Atur login
1. **Authentication → Sign In / Providers → Email**: pastikan *Email* aktif.
2. **Authentication → Sign In / Providers**: matikan **Allow new users to sign up**. Ini penting agar orang lain tidak bisa mendaftar sendiri.
3. **Authentication → URL Configuration**: isi *Site URL* dengan `https://taxonomiofficial.github.io/manajemenletter/`, lalu tambahkan alamat yang sama ke *Redirect URLs*.
4. Disarankan: di **Authentication → Policies/Passwords**, atur panjang kata sandi minimal 12 karakter.

### 4. Buat akun untuk Anda sendiri
**Authentication → Users → Invite user**, lalu masukkan email Anda. Buka email undangan, klik tautannya, lalu buat kata sandi.

### 5. Hubungkan aplikasi
1. Di Supabase, buka **Project Settings → API**, lalu salin **Project URL** dan kunci **anon public**.
2. Di GitHub, buka file `js/config.js`, klik ikon pensil (Edit), isi kedua nilai tersebut, lalu klik **Commit changes**.
   > Kunci *anon public* memang dirancang untuk aplikasi web dan aman dipublikasikan, karena perlindungan datanya ada di aturan database. **Jangan pernah** memasukkan kunci *service_role*.

### 6. Aktifkan GitHub Pages
**Settings → Pages → Deploy from a branch → `main` / root → Save.**
Aplikasi tersedia di `https://taxonomiofficial.github.io/manajemenletter/`.

### Menambah anggota tim (misalnya SPV)
Ada dua langkah, dan keduanya dilakukan oleh admin:
1. Di aplikasi: klik **Anggota & log**, lalu isi email, nama, dan peran (misalnya **Pembaca** untuk SPV).
2. Di Supabase: **Authentication → Users → Invite user** dengan email yang sama.

Untuk mencabut akses, klik **Cabut akses** di halaman Anggota. Akses langsung hilang walaupun akun loginnya masih ada.

---

---

## Laporan TMS (format "Hasil Analisis Laporan Keuangan" PT Trimitra Samudra)

Saat membuat ML baru, pilih jenis **Laporan TMS**. Hasil Word-nya mengikuti format laporan bulanan TMS:
Cover → Daftar Isi (nomor halaman otomatis) → A. Narasi analisis (profitabilitas, likuiditas, solvabilitas, catatan) → B. Arus Kas Langsung → C. Arus Kas Tidak Langsung → D. Hutang Beredar → E. Analisis Rasio → F. Laba Rugi Perbandingan → G. Neraca Perbandingan → H. Laba Rugi per Departemen (landscape).

| Tab | Isi |
|---|---|
| 1. Identitas | Nama perusahaan, periode pembanding & berjalan |
| 2. Data | Tempel (Ctrl+V) dari Excel atau pilih file: **GL Accurate** (dua bulan), **Trial Balance** bulan berjalan sebagai saldo awal, serta Arus Kas Langsung, Arus Kas Tidak Langsung & Hutang Beredar (opsional). Contoh format ada di aplikasi |
| 3. Data operasional | Trip, liter BBM, pelumas, omset historis; blok sel dari Excel bisa ditempel sekaligus |
| 4. Laporan keuangan | Laba rugi dengan centang akun yang dibahas (rekomendasi sistem), pratinjau neraca, rasio, LR per departemen, arus kas, hutang beredar |
| 5. Analisis & alasan | Hanya akun yang dicentang: analisis sistem (pendorong perubahan + saran) di kiri, alasan & kalimat laporan di kanan |
| 6. Catatan | Catatan standar sesuai laporan; Piutang ASDP otomatis dari GL, tanggal pelunasan default tgl 2 bulan berikutnya |
| 7. Pratinjau & unduh | Pratinjau seluruh dokumen & unduh .docx |

**Perhitungan.** Laba rugi dihitung dari GL. Neraca dihitung dari saldo awal ditambah mutasi GL. Hasilnya sudah dicocokkan dengan kertas kerja Agustus–September 2026: 70/70 akun laba rugi dan 84/84 akun neraca sama persis. Rasio memakai rumus yang sama dengan sheet RASIO.

**Arus Kas & Hutang Beredar.** Unggah file ekspor Accurate apa adanya (.xls, bahasa Inggris maupun Indonesia): *Monthly Statement of Cash Flows (Direct Method)*, *Monthly Statement of Cash Flows Detail (Indirect Method)*, dan *Outstanding Payable*. Judul dan footer per halaman dibuang otomatis, istilah diterjemahkan seperti laporan, lalu sistem memeriksa periode, tanggal, dan kecocokan kas akhir dengan neraca.

**Struktur akun.** Struktur akun ada di `js/tms-template.js` (diambil dari sheet NR & LR kertas kerja). Jika ada akun baru di Accurate yang belum terdaftar, tab Data akan menampilkan peringatan.

## Mode demo

Selama `js/config.js` belum diisi, aplikasi berjalan dalam **mode demo**: tanpa login, dan data tersimpan di browser saja. Mode ini cocok untuk mencoba alur kerja dengan jurnal contoh. **Jangan gunakan mode demo untuk data klien.**

## Format jurnal

| Kolom | Wajib? | Contoh judul yang dikenali |
|---|---|---|
| Tanggal | Ya | Tanggal, Tgl, Date |
| Nama akun / Kode akun | Ya (salah satu) | Nama Akun, Perkiraan, Rekening / Kode Akun, No Akun, COA |
| Debit & Kredit | Ya | Debit/Debet, Kredit, **atau** Jumlah + kolom D/K |
| Keterangan | Sangat disarankan | Keterangan, Uraian, Deskripsi, Memo |
| No. bukti | Opsional | No Bukti, No Jurnal, Voucher, Ref |

Baris judul laporan di atas tabel dilewati otomatis. Format angka Indonesia dan Inggris sama-sama didukung. Kategori akun ditebak dari nama akun dan digit pertama kode akun, dan bisa diubah di tabel analisis.

## Cara sistem memilih akun & menyusun alasan

- **Akun dibahas** apabila selisihnya ≥ materialitas (default 1% dari total nilai akun pada periode berjalan) **dan** perubahannya ≥ persentase minimal (default 10%), atau apabila selisihnya ≥ 2× materialitas.
- **Alasan:** transaksi dikelompokkan berdasarkan kemiripan keterangan. Angka, nomor invoice, dan nama bulan diabaikan. Kelompok yang paling menjelaskan perubahan kemudian dinarasikan: transaksi baru, transaksi tidak berulang, transaksi yang naik atau turun, faktor pengimbang, transaksi tunggal yang signifikan (beserta nomor bukti), dan jurnal penyesuaian.
- Jika alasan sudah ditulis ulang lalu angka analisisnya berubah (misalnya jurnal diganti), sistem memberi tanda **"angka berubah sejak alasan ditulis"**.

## Struktur kode

```
index.html            Halaman aplikasi
css/style.css         Tampilan
js/config.js          Pengaturan koneksi Supabase
js/store.js           Penyimpanan (Supabase / mode demo)
js/engine.js          Mesin analisis: baca jurnal, agregasi, seleksi akun, alasan
js/surat.js           Penyusun isi surat (dipakai untuk pratinjau & Word)
js/docx.js            Pembuat file Word .docx tanpa pustaka luar
js/app.js             Antarmuka (surat umum)
js/app-tms.js         Antarmuka Laporan TMS
js/tms*.js            Mesin, struktur akun, penyusun laporan & grafik TMS
supabase/skema.sql    Tabel, Row Level Security, trigger audit
contoh/               Jurnal contoh
tests/                node tests/uji-mesin.js · node tests/uji-word.js
```
