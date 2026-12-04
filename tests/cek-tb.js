// Uji: saldo awal dari Trial Balance Okt 2026 (Op Bal = akhir Sep) -> Neraca Sep harus sama dengan NR kertas kerja
const T = require('../js/tms.js'), fs = require('fs');
const tb = T.bacaTB(JSON.parse(fs.readFileSync('/home/claude/tmswork/tb.json')));
console.log('TB mulai', tb.mulai, 'akun', Object.keys(tb.buka).length);
const sa = T.saldoDariTB(tb);
const gl = T.bacaGL(JSON.parse(fs.readFileSync('/home/claude/tmswork/gl.json')));
const M = new T.Model({ gl, saldoAwal: sa });
const kk = JSON.parse(fs.readFileSync('/home/claude/tmswork/kk_values.json'));
let beda = 0; for (const [no, v] of Object.entries(kk.NR)) { if (no === 'LABA') continue; const g = M.nilaiNR('2026-09', no); if (Math.abs(g - (v[1] || 0)) > 1) { beda++; console.log('beda', no, g, v[1]); } }
console.log('Neraca Sep beda:', beda, '| laba tahun ini Sep', M.labaTahunIni('2026-09'), 'KK', kk.NR.LABA[1]);
const N = M.laporan('NR', [{ p: '2026-10' }]).byLabel[0];
console.log('Okt: aktiva', N['Jumlah Aktiva'], 'kew+ek', N['Jumlah Kewajiban dan Ekuitas']);
// bandingkan saldo akhir Okt dari TB vs hitungan
let b2 = 0; Object.keys(tb.akhir).forEach(no => { const nrm = T.normalAkun(no); const tampil = nrm === 'K' ? -tb.akhir[no] : tb.akhir[no]; if (T.TPL.NR.some(r => r.no === no)) { const g = M.nilaiNR('2026-10', no); if (Math.abs(g - tampil) > 1) { b2++; if (b2 < 5) console.log('Okt beda', no, g, tampil); } } });
console.log('Neraca Okt vs End Bal TB beda:', b2);
