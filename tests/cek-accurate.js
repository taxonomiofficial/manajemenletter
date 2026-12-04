// Uji pembaca ekspor Accurate (arus kas & hutang beredar) dari file contoh di /home/claude/tmswork
const L = require('../js/tms-laporan.js'), fs = require('fs');
for (const f of ['direct', 'indirect', 'hutang']) {
  const lap = L.bacaLaporanAccurate(JSON.parse(fs.readFileSync('/home/claude/tmswork/' + f + '.json')));
  console.log('==', f, lap.jenisLap, '|', lap.judul.join(' / '), '|', lap.periodeJudul, '| kolom', lap.kolom.join(', '), '| baris', lap.rows.length, '| periode', lap.periode || lap.tanggal);
  lap.rows.slice(0, 4).concat(lap.rows.slice(-3)).forEach(r => console.log('   ', JSON.stringify(r).slice(0, 150)));
}
