// Jalankan: node tests/uji-word.js  -> menghasilkan tests/hasil-uji.docx
const fs = require('fs'), path = require('path');
const E = require('../js/engine.js'), S = require('../js/surat.js'), D = require('../js/docx.js');
const rows = E.parseCSV(fs.readFileSync(path.join(__dirname, '../contoh/contoh-jurnal.csv'), 'utf8'));
const h = E.findHeaderRow(rows), map = E.detectColumns(rows[h]);
const trans = E.normalizeRows(rows.slice(h + 1), map).transaksi;
const accMap = E.aggregate(trans);
const opsi = { prev: '2026-10', cur: '2026-11', cakupan: 'lr', minNominal: 50e6, minPersen: 10, maksAkun: 10 };
const hasil = { accMap, rows: E.analyze(accMap, opsi) };
const kapal = hasil.rows.find(r => r.akun.kode === '5201');
const ml = {
  identitas: { klien: 'PT Pelayaran Bahari Nusantara', kepada: 'Direksi', konsultan: 'Kantor Konsultan Uji', tglsurat: 'Jakarta, 4 Desember 2026', nosurat: '001/ML/XII/2026', ttd: 'Nama Penanda Tangan' },
  prev: opsi.prev, cur: opsi.cur, opsi,
  akun: { [kapal.akun.key]: { alasan: 'Alasan ditulis ulang oleh pengguna: overhaul terjadwal 5 tahunan <uji & karakter khusus>.\n\na. Overhaul mesin induk Rp 287 juta;\nb. Penggantian propeller.', rekomendasi: 'Rekomendasi buatan pengguna.' } }
};
const out = D.buat(S.susunBlok(ml, hasil), { judul: 'Management Letter' });
fs.writeFileSync(path.join(__dirname, 'hasil-uji.docx'), out);
console.log('docx', out.length, 'byte');
