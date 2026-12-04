// node tests/uji-tms.js -> tests/hasil-tms.docx (memakai GL & NR asli di /home/claude/tmswork)
const fs = require('fs'), path = require('path');
const T = require('../js/tms.js'), L = require('../js/tms-laporan.js'), D = require('../js/docx.js');
const W = '/home/claude/tmswork/';
const gl = T.bacaGL(JSON.parse(fs.readFileSync(W + 'gl.json')));
const nr = T.bacaNeraca(JSON.parse(fs.readFileSync(W + 'nr.json')));
const k = nr.kolom[0].i, sa = { periode: '2026-08', akun: {}, laba: nr.laba[k] };
Object.keys(nr.akun).forEach(n => sa.akun[n] = nr.akun[n][k]);
const M = new T.Model({ gl, saldoAwal: sa });
const d = {
  perusahaan: 'PT. Trimitra Samudra', prev: '2026-09', cur: '2026-10',
  operasional: {
    trip: { 'WIHAN BAHARI': { p: { reg: 46 }, c: { reg: 48 } }, 'GEMILANG 8': { p: { reg: 43, nyisip: 2 }, c: { reg: 45, nyisip: 3 } }, 'SURYA 777': { p: { reg: 44, nyisip: 4 }, c: { reg: 47, nyisip: 4 } } },
    uob: { p: 451272.46, c: 436562.27 },
    bbmLiter: { 'WIHAN BAHARI': { p: 21590, c: 63000 }, 'GEMILANG 8': { p: 54492, c: 55000 }, 'SURYA 777': { p: 53570, c: 56000 } },
    oli: { 'WIHAN BAHARI': { p: { q40: 318, rp40: 12638039.95, q10: 25, rp10: 725721.03 }, c: { q40: 300, rp40: 11900000, q10: 20, rp10: 600000 } } },
    omsetBulanan: { 2025: [3082967861, 3606436887, 4061826240, 4519076090, 3182595624, 3290108907, 4618866843, 5488989132, 4553054570, 5044101002, 4803667313, 5078753858], 2026: [3786563870, 2701076182, 4022923995, 3950484948, 4008971245, 3403733107, 4808894213, 5823960604] }
  },
  item: { 'akun:41021300': { alasan: 'terdapat pembelian perlengkapan untuk mesin dan deck kapal Surya 777 dan Gemilang 8' } },
  catatan: undefined
};
const t0 = Date.now();
const H = L.blok(M, d, null);
const bytes = D.buat(H.blok, { font: 'Calibri', sz: 12, sect: H.sectAkhir, updateFields: true, judul: 'Hasil Analisis Laporan Keuangan' });
fs.writeFileSync(path.join(__dirname, 'hasil-tms.docx'), bytes);
console.log('docx', bytes.length, 'byte,', (Date.now() - t0) + ' ms; butir HPP dipakai:', H.narasi.hpp.items.filter(x => x.pakai).map(x => x.nama).join(', '));
console.log('BO dipakai:', H.narasi.bo.items.filter(x => x.pakai).map(x => x.nama).join(', '));
H.narasi.hpp.items.filter(x => x.isBBM || x.isOli).forEach(x => console.log('>>', x.pakai, x.sigOps, x.teks));
console.log('UOB:', L.uobLabel(d), '| grafik 2026:', L.dataGrafikOmset(M, d).seri[1].data.slice(0, 3));
console.log(H.narasi.kapal[0].teks); console.log(H.narasi.lik[0]);
