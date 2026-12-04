// Jalankan: node tests/uji-mesin.js
const fs = require('fs');
const path = require('path');
const E = require('../js/engine.js');
let gagal = 0;
function cek(nama, kondisi) { console.log((kondisi ? 'OK   ' : 'GAGAL') + ' ' + nama); if (!kondisi) gagal++; }

cek('angka format Indonesia', E.parseNumber('1.250.000,50') === 1250000.5);
cek('angka format Inggris', E.parseNumber('1,250,000.50') === 1250000.5);
cek('angka ribuan titik', E.parseNumber('820.000.000') === 820000000);
cek('angka kurung = negatif', E.parseNumber('(5.000)') === -5000);
cek('tanggal dd/mm/yyyy', E.parseDate('05/11/2026').period === '2026-11');
cek('tanggal ISO', E.parseDate('2026-10-31').period === '2026-10');
cek('tanggal nama bulan', E.parseDate('3 Agustus 2026').period === '2026-08');
cek('tanggal seri Excel', E.parseDate(46327).period === '2026-11');
cek('klasifikasi beban penyisihan', E.classifyAccount('6501', 'Beban Penyisihan Piutang Tak Tertagih') === 'beban');
cek('klasifikasi akumulasi', E.classifyAccount('1502', 'Akumulasi Penyusutan Kapal') === 'aset');
cek('klasifikasi asuransi dibayar dimuka', E.classifyAccount('1301', 'Asuransi Dibayar di Muka') === 'aset');
cek('kelompok keterangan', E.groupKey('Pembelian solar MFO KM Bahari Jaya No 1234') === E.groupKey('Pembelian solar MFO KM Bahari Jaya No 9876'));

const rows = E.parseCSV(fs.readFileSync(path.join(__dirname, '../contoh/contoh-jurnal.csv'), 'utf8'));
const h = E.findHeaderRow(rows);
const map = E.detectColumns(rows[h]);
cek('deteksi kolom lengkap', ['tanggal', 'bukti', 'kode', 'akun', 'ket', 'debit', 'kredit'].every(k => map[k] != null));
const norm = E.normalizeRows(rows.slice(h + 1), map, 'contoh');
cek('semua baris terbaca', norm.transaksi.length === 92);
const td = norm.transaksi.reduce((s, t) => s + t.debit, 0), tk = norm.transaksi.reduce((s, t) => s + t.kredit, 0);
cek('jurnal seimbang', Math.abs(td - tk) < 1);
const acc = E.aggregate(norm.transaksi);
const per = E.listPeriods(norm.transaksi);
cek('dua periode', per.join() === '2026-10,2026-11');
const mat = E.suggestMateriality(acc, '2026-11', 'lr');
const hasil = E.analyze(acc, { prev: '2026-10', cur: '2026-11', minNominal: mat, minPersen: 10, maksAkun: 10, cakupan: 'lr' });
console.log('\nMaterialitas otomatis:', E.rp(mat));
console.log('Akun dibahas:');
hasil.filter(r => r.dibahas).forEach(r => console.log('  -', r.akun.nama, r.arah, E.rp(r.delta), E.pctText(r.persen), r.status));
const kapal = hasil.find(r => r.akun.kode === '5201');
cek('perawatan kapal terpilih', kapal && kapal.dibahas && kapal.arah === 'naik');
cek('gaji kantor (tetap) tidak terpilih', !hasil.find(r => r.akun.kode === '6102').dibahas);
const n = E.narrate(kapal, acc, '2026-10', '2026-11');
console.log('\n' + n.pembuka + '\n' + n.kalimatAlasan); n.alasan.forEach(a => console.log('  • ' + a)); n.catatan.forEach(c => console.log('  ' + c));
cek('alasan menyebut overhaul', n.alasan.some(a => /Overhaul mesin induk/.test(a)));
const pend = hasil.find(r => r.akun.kode === '4101');
const n2 = E.narrate(pend, acc, '2026-10', '2026-11');
console.log('\n' + n2.pembuka + '\n' + n2.kalimatAlasan); n2.alasan.forEach(a => console.log('  • ' + a)); n2.catatan.forEach(c => console.log('  ' + c));
const s = E.summary(acc, '2026-10', '2026-11');
console.log('\nLaba:', E.rp(s.laba[0]), '->', E.rp(s.laba[1]));
console.log(gagal ? `\n${gagal} uji GAGAL` : '\nSemua uji lulus');
process.exit(gagal ? 1 : 0);
