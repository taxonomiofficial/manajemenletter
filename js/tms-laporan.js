/*
 * Penyusun laporan "Hasil Analisis Laporan Keuangan" format PT Trimitra Samudra.
 *  - narasi(): daftar butir kalimat bagian A (bisa diedit / diberi alasan di aplikasi)
 *  - blok():   isi dokumen Word lengkap (cover, daftar isi, A–H)
 *  - bacaLaporanAccurate(): membaca ekspor laporan Accurate (Arus Kas, Hutang Beredar)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'), require('./tms.js'));
  else root.TMSLaporan = factory(root.MLEngine, root.TMS);
})(typeof self !== 'undefined' ? self : this, function (E, T) {
  'use strict';

  var BULAN = E.BULAN;
  function bln(p) { return BULAN[+p.slice(5, 7) - 1]; }
  function blnThn(p) { return bln(p) + ' ' + p.slice(0, 4); }
  function rp(n) { return n < -0.5 ? '(' + T.rpSingkat(n) + ')' : T.rpSingkat(n); }
  function rpPos(n) { return T.rpSingkat(Math.abs(n)); }
  function pct(x) { return T.ribuan(x * 100, 2) + '%'; }
  function pctP(x) { return x < 0 ? '(' + T.ribuan(-x * 100, 2) + '%)' : T.ribuan(x * 100, 2) + '%'; }
  function pp(a, b) { return T.ribuan(Math.abs(a - b) * 100, 2) + '%'; } // selisih poin persen
  function naik(d) { return d > 0 ? 'naik' : d < 0 ? 'turun' : 'tetap'; }
  function ning(d) { return d > 0 ? 'peningkatan' : d < 0 ? 'penurunan' : 'perubahan'; }
  function rel(a, b) { return b ? (a - b) / Math.abs(b) : 0; }
  function namaBiaya(n) { n = String(n).trim(); return /^(biaya|beban|gaji|thr|bonus|pendapatan|asuransi|listrik|air|telepon)/i.test(n) ? (/^(listrik|air|telepon)/i.test(n) ? 'Biaya ' + n : n) : 'Biaya ' + n; }
  function roman(n) { var r = '', v = [[10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]; v.forEach(function (p) { while (n >= p[0]) { r += p[1]; n -= p[0]; } }); return r; }
  function bersihAlasan(a) { a = String(a || '').trim().replace(/[.\s]+$/, ''); return a; }

  /* ===================== Akun HPP & Beban Operasi ===================== */
  function akunDi(tplRows, headLabel, totLabel) {
    var on = false, out = [];
    tplRows.forEach(function (r) {
      if (r.t === 'head' && r.label === headLabel && r.lv === 1) on = true;
      else if (r.t === 'tot' && r.label === totLabel) on = false;
      else if (on && r.t === 'acc') out.push(r);
    });
    return out;
  }
  var AKUN_HPP = akunDi(T.TPL.LR, 'Harga Pokok Penjualan', 'Jumlah Harga Pokok Penjualan');
  var AKUN_BO = akunDi(T.TPL.LR, 'Beban Operasi', 'Jumlah Beban Operasi').filter(function (r) { return !/^9/.test(r.no); });

  function defaultPakai(no, nama, p, c) {
    if (/penyusutan|asuransi kapal|gaji|thr|bonus/i.test(nama)) return false;
    var d = c - p;
    if (Math.abs(d) < 0.5) return false;
    return Math.abs(d) >= 1e6 && (p === 0 || Math.abs(d / p) >= 0.1);
  }

  /* ===== BBM & pelumas: liter, harga rata-rata, perubahan signifikan ===== */
  var AMBANG_OPS = { harga: 5, qty: 20 };
  function opsBanding(M, d) {
    var op = d.operasional || {}, lt = op.bbmLiter || {}, oli = op.oli || {}, P = d.prev, C = d.cur, kapal = M.kapal();
    var am = Object.assign({}, AMBANG_OPS, d.ambangOps || {});
    var solar = { kapal: [], lp: 0, lc: 0, bp: 0, bc: 0 };
    kapal.forEach(function (k) {
      var l = lt[k] || {}, x = { k: k, nama: T.judulKapal(k), lp: +l.p || 0, lc: +l.c || 0, bp: M.nilaiLR(P, T.AKUN.BBM, k), bc: M.nilaiLR(C, T.AKUN.BBM, k) };
      solar.kapal.push(x); solar.lp += x.lp; solar.lc += x.lc; solar.bp += x.bp; solar.bc += x.bc;
    });
    solar.ada = solar.lp > 0 && solar.lc > 0;
    solar.avgP = solar.lp ? solar.bp / solar.lp : null; solar.avgC = solar.lc ? solar.bc / solar.lc : null;
    solar.dq = solar.ada ? rel(solar.lc, solar.lp) : 0; solar.dh = solar.avgP && solar.avgC ? rel(solar.avgC, solar.avgP) : 0;
    solar.kapalSig = solar.kapal.filter(function (x) { return x.lp > 0 && x.lc > 0 && Math.abs(rel(x.lc, x.lp)) * 100 >= am.qty && Math.abs(x.lc - x.lp) >= 1000; })
      .sort(function (a, b) { return Math.abs(b.lc - b.lp) - Math.abs(a.lc - a.lp); });
    solar.sig = solar.ada && (Math.abs(solar.dq) * 100 >= am.qty || Math.abs(solar.dh) * 100 >= am.harga || solar.kapalSig.length > 0);
    var pel = {};
    ['40', '10'].forEach(function (j) {
      var o = { qp: 0, qc: 0, rp: 0, rc: 0 };
      kapal.forEach(function (k) { var a = (oli[k] || {}).p || {}, b = (oli[k] || {}).c || {}; o.qp += +a['q' + j] || 0; o.rp += +a['rp' + j] || 0; o.qc += +b['q' + j] || 0; o.rc += +b['rp' + j] || 0; });
      o.avgP = o.qp ? o.rp / o.qp : null; o.avgC = o.qc ? o.rc / o.qc : null;
      o.dh = o.avgP && o.avgC ? rel(o.avgC, o.avgP) : 0; o.dq = o.qp && o.qc ? rel(o.qc, o.qp) : 0;
      o.ada = o.qp > 0 && o.qc > 0;
      o.sig = o.ada && (Math.abs(o.dh) * 100 >= am.harga || Math.abs(o.dq) * 100 >= am.qty);
      pel[j] = o;
    });
    return { solar: solar, oli: pel, ambang: am };
  }
  function kalimatSolar(s, PL, CL) {
    if (!s.ada) return '';
    var t = 'Pemakaian solar pada bulan ' + CL + ' sebanyak ' + num(s.lc) + ' liter, ' + (Math.abs(s.lc - s.lp) < 0.5 ? 'sama dengan' : naik(s.lc - s.lp) + ' sebanyak ' + num(Math.abs(s.lc - s.lp)) + ' liter (' + T.ribuan(Math.abs(s.dq) * 100, 2) + '%) dibandingkan') + ' bulan ' + PL + ' sebanyak ' + num(s.lp) + ' liter.';
    if (s.avgP && s.avgC) t += ' Harga rata-rata solar per liter pada bulan ' + CL + ' sebesar Rp ' + num(s.avgC) + ', ' + (Math.abs(s.avgC - s.avgP) < 0.5 ? 'sama dengan' : naik(s.avgC - s.avgP) + ' ' + T.ribuan(Math.abs(s.dh) * 100, 2) + '% dari') + ' Rp ' + num(s.avgP) + ' pada bulan ' + PL + '.';
    if (s.kapalSig.length) t += ' ' + (s.kapalSig.length > 1 ? 'Perubahan pemakaian yang signifikan terjadi pada kapal ' : 'Perubahan pemakaian yang signifikan terjadi pada kapal ') +
      s.kapalSig.map(function (x) { return x.nama + ' (' + naik(x.lc - x.lp) + ' ' + num(Math.abs(x.lc - x.lp)) + ' liter atau ' + T.ribuan(Math.abs(rel(x.lc, x.lp)) * 100, 2) + '%)'; }).join(', ').replace(/, ([^,]*)$/, ' dan $1') + '.';
    return t;
  }
  function kalimatOli(o, PL, CL) {
    var bag = [];
    [['40', 'oli SAE 40'], ['10', 'oli SAE 10']].forEach(function (j) {
      var x = o[j[0]]; if (!x.ada || !x.avgP || !x.avgC) return;
      bag.push('harga rata-rata ' + j[1] + ' pada bulan ' + CL + ' sebesar Rp ' + num(x.avgC) + ' per liter ' + (Math.abs(x.avgC - x.avgP) < 0.5 ? 'sama dengan' : naik(x.avgC - x.avgP) + ' ' + T.ribuan(Math.abs(x.dh) * 100, 2) + '% dari') + ' Rp ' + num(x.avgP) + ' pada bulan ' + PL + ' dengan pemakaian ' + num(x.qc) + ' liter (bulan ' + PL + ' ' + num(x.qp) + ' liter)');
    });
    if (!bag.length) return '';
    var t = bag.join('; ') + '.'; return t.charAt(0).toUpperCase() + t.slice(1);
  }
  /** rekomendasi centang akun, termasuk BBM/pelumas bila liter atau harga rata-ratanya berubah signifikan */
  function rekomendasiOps(M, d, no, nama, p, c) {
    if (defaultPakai(no, nama, p, c)) return true;
    if (no !== T.AKUN.BBM && no !== T.AKUN.PELUMAS) return false;
    var o = opsBanding(M, d);
    return no === T.AKUN.BBM ? o.solar.sig : (o.oli['40'].sig || o.oli['10'].sig);
  }
  function uobLabel(d) {
    var u = (d.operasional || {}).uob || {};
    if (u.p == null || u.c == null || u.p === '' || u.c === '') return null;
    return 'Hutang UOB SGD ( ' + bln(d.prev) + ' ' + T.ribuan(+u.p, 2) + ' ; ' + bln(d.cur) + ' ' + T.ribuan(+u.c, 2) + ' )';
  }

  /** Saran alasan dari pola transaksi (dipakai sebagai bantuan, bukan otomatis masuk) */
  function saranAlasan(M, no, prev, cur, drv) {
    if (!drv) return analisisAkun(M, no, prev, cur).saran;
    var vp = M.nilaiLR(prev, no), vc = M.nilaiLR(cur, no), d = vc - vp, sign = d >= 0 ? 1 : -1;
    var pilih = drv.filter(function (g) { return g.delta * sign > 0.5; }).slice(0, 3);
    if (!pilih.length) return '';
    return 'terdapat ' + pilih.map(function (g) {
      if (g.sifat === 'baru') return g.label + ' sebesar ' + rpPos(g.cur) + ' yang tidak ada pada bulan ' + bln(prev);
      if (g.sifat === 'tidak berulang') return 'tidak adanya lagi ' + g.label + ' (bulan ' + bln(prev) + ' ' + rpPos(g.prev) + ')';
      return (g.delta > 0 ? 'kenaikan ' : 'penurunan ') + g.label + ' dari ' + rpPos(g.prev) + ' menjadi ' + rpPos(g.cur);
    }).join(', ');
  }

  /** Analisis sistem satu akun: pendorong perubahan per kelompok keterangan + saran alasan */
  function analisisAkun(M, no, prev, cur) {
    var nrm = T.normalAkun(no);
    var acc = { kategori: nrm === 'K' ? 'pendapatan' : 'beban', periode: {} };
    [prev, cur].forEach(function (p) {
      acc.periode[p] = { tx: M.gl.filter(function (t) { return t[5] === no && t[0].slice(0, 7) === p; }).map(function (t) { return { ket: t[2], debit: t[3], kredit: t[4], tanggal: t[0], bukti: t[1] }; }) };
    });
    var drv = E.buildDrivers(acc, prev, cur);
    return { drivers: drv, saran: saranAlasan(M, no, prev, cur, drv), nPrev: acc.periode[prev].tx.length, nCur: acc.periode[cur].tx.length };
  }

  var CATATAN_DEFAULT = [
    'Hutang Lain merupakan hutang kepada Pak Win/ Pak Johan atas transaksi yang menggunakan uang Pak Johan/ Pak Win terlebih dahulu, seperti listrik pajajaran, dll; serta atas transaksi ayat silang seperti saat pengeluaran uang untuk pembayaran hutang bca ke rekening Bu Leny pada akhir bulan padahal uang tersebut digunakan untuk hutang pada bulan depannya. Atas hutang kepada Pak Winarto/ Pak Johan untuk pembayaran biaya operasional perusahaan akan dikenai bunga 0% per bulan.',
    'Hutang Pinjaman Pak Winarto meningkat sebesar Rp 21.290.677.155 dikarenakan adanya penjualan asset Pak Winarto untuk melunasi hutang Panin. Disisi lain pembayaran ke Broker atas pembelian Kapal Revo 8 merupakan pengembalian pinjaman Pak Winarto sebesar Rp 16,2 M sehingga penambahan hutang pinjaman pak Winarto adalah sebesar Rp 5,08 M. Atas hutang pinjaman pak Win pada Tahun 2022 dikenakan bunga sebesar 5% per tahun s.d. bulan Juli 2023 dan menjadi 4,5% per Tahun mulai bulan Juli 2023.',
    '    Beban dan utang bunga pada pemegang saham diakui mulai bulan Juli 2021 saat pak Win telah melunasi utang Panin dan menjadi Utang TMS ke pemegang saham (hutang pinjaman pak Winarto). Utang bunga yang terkait pinjaman ini yang belum dibayar diakui utang pada akun Hutang Pinjaman Pak Winarto juga.',
    'Biaya Operasional kapal merupakan biaya untuk uang makan anak buah kapal.'
  ].join('\n');
  /** teks catatan standar versi sebelumnya: bila ML masih memakai salah satunya, diganti otomatis dengan standar terbaru */
  var CATATAN_LAMA = [CATATAN_DEFAULT.replace('s.d. bulan Juli 2023 dan menjadi 4,5% per Tahun mulai bulan Juli 2023.', 's.d. bulan September 2023, menjadi 4,5% per Tahun mulai bulan September 2023, dan menjadi 5% per tahun mulai September 2025.').replace('mulai bulan Juli 2021 saat', 'mulai bulan September 2021 saat')];
  function catatanStandar(teks) { return teks == null || CATATAN_LAMA.indexOf(String(teks).replace(/\r/g, '')) >= 0 ? CATATAN_DEFAULT : teks; }
  var AKUN_ASDP = '12020105';
  function asdpDefault(M, d) {
    var c = d.cur, y = +c.slice(0, 4), m = +c.slice(5, 7) + 1; if (m > 12) { m = 1; y++; }
    return { nilai: Math.round(M.debitBulan(c, AKUN_ASDP)), tanggal: y + '-' + (m < 10 ? '0' : '') + m + '-02' };
  }
  function catatan(M, d) {
    var out = [], a = d.asdp || {}, def = asdpDefault(M, d);
    if (a.pakai !== false) {
      var nilai = a.nilai != null && a.nilai !== '' ? +a.nilai : def.nilai, tgl = a.tanggal || def.tanggal;
      out.push({ teks: 'Piutang ASDP bulan ' + blnThn(d.cur) + ' telah dilunasi pada tanggal ' + E.formatTanggal(tgl) + ' sebesar Rp ' + T.ribuan(nilai) + '.' });
    }
    String(d.catatan == null ? CATATAN_DEFAULT : d.catatan).replace(/\r/g, '').split('\n').forEach(function (l) {
      if (!l.trim()) return;
      out.push({ teks: l.replace(/^[\s*•∗-]+/, '').trim(), lanjut: /^\s/.test(l) });
    });
    return out;
  }

  /* ===================== Narasi bagian A ===================== */
  /**
   * d: data TMS {prev, cur, operasional:{trip, bbmLiter, oli}, item:{key:{pakai, alasan, rincian, maks, teks}}, teks:{key:override}, catatan}
   * Hasil: {kapal:[], hpp:{kalimat, items[], margin}, bo:{items[], margin}, lb, lik:[], solIntro, sol:[], catatan:[]}
   */
  function narasi(M, d) {
    var P = d.prev, C = d.cur, PL = blnThn(P), CL = blnThn(C);
    var it = d.item || {}, ov = d.teks || {}, op = d.operasional || {};
    function o(key, auto) { return ov[key] != null && String(ov[key]).trim() ? ov[key] : auto; }
    var R = M.rasio(P, C), rp0 = R[0], rc = R[1];
    var out = {}, ops = opsBanding(M, d);
    out.ops = ops;

    // a. Omset per kapal
    var kapal = M.kapal();
    out.kapal = kapal.map(function (k) {
      var a = M.nilaiLR(P, T.AKUN.PENJUALAN, k), b = M.nilaiLR(C, T.AKUN.PENJUALAN, k), dd = b - a;
      var tr = (op.trip || {})[k] || {}, tp = trip(tr.p), tc = trip(tr.c);
      var avgP = tp ? a / tp : 0, avgC = tc ? b / tc : 0;
      var nama = T.judulKapal(k), sebab;
      if (!tp && !tc) sebab = '[isi jumlah trip di tab Data Operasional]';
      else if (tc === tp) sebab = 'tidak ada perubahan jumlah trip (' + tc + ' trip), namun terdapat ' + ning(avgC - avgP) + ' pendapatan rata-rata per trip';
      else if ((tc - tp) * dd >= 0) sebab = (tc < tp ? 'adanya penurunan' : 'adanya peningkatan') + ' jumlah trip sebanyak ' + Math.abs(tc - tp) + ' trip dari ' + tp + ' trip menjadi ' + tc + ' trip';
      else sebab = 'terdapat ' + ning(avgC - avgP) + ' pendapatan rata-rata per trip';
      var auto = 'Pendapatan kapal ' + nama + ' pada ' + CL + ' sebesar ' + rp(b) + ' ' + naik(dd) + ' sebesar ' + rpPos(dd) + ' dibandingkan bulan ' + PL + ' sebesar ' + rp(a) + '. Hal ini dikarenakan ' + sebab + '.' +
        (tp && tc ? ' Pendapatan rata-rata per trip pada bulan ' + PL + ' sebesar ' + rp(avgP) + ' dan bulan ' + CL + ' sebesar ' + rp(avgC) + '.' : '');
      return { key: 'kapal:' + k, kapal: k, nama: nama, p: a, c: b, tp: tp, tc: tc, teks: o('kapal:' + k, auto), auto: auto };
    });

    function akunItem(r) {
      var key = 'akun:' + r.no, cfg = it[key] || {};
      var a = M.nilaiLR(P, r.no), b = M.nilaiLR(C, r.no), dd = b - a;
      var isBBM = r.no === T.AKUN.BBM, isOli = r.no === T.AKUN.PELUMAS;
      var pakai = cfg.pakai != null ? cfg.pakai : (isBBM || isOli ? rekomendasiOps(M, d, r.no, r.label, a, b) : defaultPakai(r.no, r.label, a, b));
      var nama = cfg.nama || namaBiaya(r.label);
      var adaTx = isBBM || isOli || M.rincian(C, r.no).length > 0;
      var rinc = (cfg.rincian != null ? cfg.rincian : true) && adaTx;
      var kal = nama + ' pada bulan ' + CL + ' sebesar ' + rp(b) + (Math.abs(dd) < 0.5 ? ' tidak mengalami perubahan dibandingkan bulan ' + PL : ' ' + naik(dd) + ' sebesar ' + rpPos(dd) + ' dibandingkan pada bulan ' + PL + ' sebesar ' + rp(a));
      var al = bersihAlasan(cfg.alasan);
      var auto;
      var tambahan = isBBM ? kalimatSolar(ops.solar, PL, CL) : isOli ? kalimatOli(ops.oli, PL, CL) : '';
      if (isBBM && !tambahan) auto = kal + (rinc ? ' dengan rincian sebagai berikut:' : '.') + (al ? ' Hal ini disebabkan karena ' + al + '.' : '');
      else if (isBBM) auto = kal + '. ' + tambahan + (al ? ' Hal ini disebabkan karena ' + al + '.' : '') + (rinc ? ' Rincian per kapal sebagai berikut:' : '');
      else if (isOli && tambahan) auto = kal + '. ' + tambahan + (al ? (/^hal ini/i.test(al) ? ' ' + al + '.' : ' Hal ini disebabkan karena ' + al + '.') : '') + (rinc ? ' Berikut rincian biaya:' : '');
      else auto = kal + '.' + (al ? (/^hal ini/i.test(al) ? ' ' + al + '.' : ' Hal ini disebabkan karena ' + al + '.') : '') + (rinc ? (isOli ? ' Berikut rincian biaya:' : ' Berikut adalah rincian biayanya:') : '');
      return { key: key, no: r.no, label: r.label, nama: nama, p: a, c: b, pakai: pakai, sigOps: isBBM ? ops.solar.sig : isOli ? (ops.oli['40'].sig || ops.oli['10'].sig) : false, rincian: rinc, maks: cfg.maks || 15, alasan: cfg.alasan || '', isBBM: isBBM, isOli: isOli, teks: o(key, auto), auto: auto, adaOverride: ov[key] != null && String(ov[key]).trim() !== '' };
    }

    var l0 = rp0._, l1 = rc._;
    out.hpp = {
      kalimat: o('hpp', 'Jumlah harga pokok pada bulan ' + CL + ' sebesar ' + rp(l1.hpp) + ' ' + naik(l1.hpp - l0.hpp) + ' sebesar ' + rpPos(l1.hpp - l0.hpp) + ' dibandingkan dengan ' + PL + ' sebesar ' + rp(l0.hpp) + '. Adapun rincian kenaikan atau penurunan yang signifikan pada komponen biaya HPP adalah sebagai berikut:'),
      items: AKUN_HPP.map(akunItem),
      margin: o('mlk', 'Margin laba kotor mengalami ' + ning(rc.mlk - rp0.mlk) + ' sebesar ' + pp(rc.mlk, rp0.mlk) + ' dari ' + pct(rp0.mlk) + ' pada bulan ' + PL + ' dan menjadi ' + pct(rc.mlk) + ' pada bulan ' + CL + '. Secara nominal laba kotor mengalami ' + ning(l1.lk - l0.lk) + ' sebesar ' + rpPos(l1.lk - l0.lk) + ' atau ' + pct(Math.abs(rel(l1.lk, l0.lk))) + ' dari ' + rp(l0.lk) + ' menjadi ' + rp(l1.lk) + '.')
    };
    out.bo = {
      kalimat: o('bo', 'Adapun biaya operasional adalah sebagai berikut:'),
      items: AKUN_BO.map(akunItem),
      margin: o('mlo', 'Margin laba operasi ' + naik(rc.mlo - rp0.mlo) + ' sebesar ' + pp(rc.mlo, rp0.mlo) + ' dari sebelumnya yang sebesar ' + pct(rp0.mlo) + ' pada ' + PL + ' menjadi ' + pct(rc.mlo) + ' pada bulan ' + CL + '. Secara nominal, laba operasi mengalami ' + ning(l1.lo - l0.lo) + ' sebesar ' + rpPos(l1.lo - l0.lo) + ' dari ' + rp(l0.lo) + ' pada bulan ' + PL + ' menjadi ' + rp(l1.lo) + ' pada bulan ' + CL + '.')
    };
    out.lb = o('lb', 'Laba bersih pada bulan ' + CL + ' sebesar ' + rp(l1.lb) + ' ' + naik(l1.lb - l0.lb) + ' sebesar ' + rpPos(l1.lb - l0.lb) + ' jika dibandingkan dengan ' + PL + ' sebesar ' + rp(l0.lb) + '. Margin laba bersih ' + naik(rc.mlb - rp0.mlb) + ' sebesar ' + pp(rc.mlb, rp0.mlb) + ' dari ' + pct(rp0.mlb) + ' pada ' + PL + ' menjadi ' + pct(rc.mlb) + ' pada ' + CL + '.');

    out.likIntro = o('likIntro', 'Rasio likuiditas menunjukkan kemampuan perusahaan dalam memenuhi kewajiban atau membayar utang jangka pendeknya dengan menggunakan aset lancar yang dimiliki. Jika perusahaan mampu membayar utang jangka pendeknya maka perusahaan dinilai sebagai perusahaan yang mempunyai likuiditas tinggi dan sedikitnya resiko pada jangka pendek.');
    out.lik = [
      o('lik.a', 'Rasio lancar dihitung dari nilai aktiva lancar dibagi dengan kewajiban lancar jika rasio lancar perusahaan dibawah 100% berarti total utang lancar masih lebih besar dibandingkan nilai aset lancarnya; terjadi ' + ning(rc.lancar - rp0.lancar) + ' untuk rasio lancar pada periode ' + PL + ' - ' + CL + ' sebesar ' + pp(rc.lancar, rp0.lancar) + ' dimana pada bulan ' + PL + ' sebesar ' + pct(rp0.lancar) + ' sedangkan pada bulan ' + CL + ' sebesar ' + pct(rc.lancar) + '. Jumlah aktiva lancar ' + naik(l1.al - l0.al) + ' sebesar ' + rpPos(l1.al - l0.al) + ' atau ' + pct(Math.abs(rel(l1.al, l0.al))) + ' dan jumlah kewajiban lancar ' + naik(l1.kl - l0.kl) + ' sebesar ' + rpPos(l1.kl - l0.kl) + ' atau ' + pct(Math.abs(rel(l1.kl, l0.kl))) + '.'),
      o('lik.b', 'Rasio cepat dihitung dari jumlah seluruh aset lancar dikurangkan persediaan dan prepayment kemudian dibagi dengan kewajiban lancar. Pada bulan ' + CL + ' angka rasio cepat sebesar ' + pct(rc.cepat) + ' dan pada bulan ' + PL + ' sebesar ' + pct(rp0.cepat) + ' ' + naik(rc.cepat - rp0.cepat) + ' sebesar ' + pp(rc.cepat, rp0.cepat) + '. ' + (rc.cepat >= rp0.cepat ? 'Kenaikan' : 'Penurunan') + ' rasio cepat menunjukkan bahwa kemampuan perusahaan untuk memenuhi kewajiban jangka pendek menggunakan setara kas dan piutang mengalami ' + ning(rc.cepat - rp0.cepat) + '.'),
      o('lik.c', 'Rasio kas dihitung dari jumlah kas/bank dibagi dengan jumlah kewajiban lancar. Nilai rasio kas pada bulan ' + CL + ' adalah ' + pct(rc.kas) + ' kemudian pada bulan ' + PL + ' adalah ' + pct(rp0.kas) + ' yang artinya ada ' + ning(rc.kas - rp0.kas) + ' sebesar ' + pp(rc.kas, rp0.kas) + '. ' + (rc.kas >= rp0.kas ? 'Peningkatan' : 'Penurunan') + ' rasio kas juga menunjukkan bahwa kemampuan perusahaan untuk memenuhi kewajiban jangka pendek menggunakan setara kas mengalami ' + ning(rc.kas - rp0.kas) + '.')
    ];
    var hutangLebih = l1.tl > l1.ta;
    out.solIntro = o('solIntro', 'Rasio solvabilitas menunjukkan besarnya aktiva perusahaan yang didanai dengan utang. ' + (hutangLebih
      ? 'Rasio solvabilitas perusahaan menunjukkan rasio diatas 100% yang menunjukkan bahwa hutang perusahaan lebih besar dibandingkan total asset.'
      : 'Total hutang perusahaan sebesar ' + pct(l1.tl / l1.ta) + ' dari total asset, yang menunjukkan bahwa sebagian besar aset perusahaan dibiayai oleh hutang.'));
    out.sol = [
      o('sol.a', 'Rasio utang terhadap ekuitas dihitung berdasarkan jumlah kewajiban lancar dan tidak lancar dibagi dengan jumlah ekuitas termasuk modal yang disetor dan retained earnings atau laba/rugi tahun berjalan. Menurut perhitungan rasio yang ditunjukkan pada bulan ' + CL + ' di angka ' + pctP(rc.der) + ' dan bulan ' + PL + ' sebesar ' + pctP(rp0.der) + ' yang artinya ada ' + ning(rc.der - rp0.der) + ' sebesar ' + pctP(rc.der - rp0.der) + '.' + (l1.eq < 0 ? ' Angka negatif pada rasio ini disebabkan oleh retained earnings atau laba/rugi tahun berjalan dalam keadaan negatif sehingga menyebabkan jumlah ekuitas negatif.' : '')),
      o('sol.b', 'Rasio liabilitas jangka panjang terhadap total asset sebesar ' + pct(rc.ltlta) + ' pada ' + CL + ' ' + naik(rc.ltlta - rp0.ltlta) + ' sebesar ' + pp(rc.ltlta, rp0.ltlta) + ' dibandingkan pada bulan ' + PL + ' sebesar ' + pct(rp0.ltlta) + '. Total liabilitas jangka panjang ' + naik(l1.ltl - l0.ltl) + ' ' + rpPos(l1.ltl - l0.ltl) + ' atau ' + pct(Math.abs(rel(l1.ltl, l0.ltl))) + '. Total asset ' + naik(l1.ta - l0.ta) + ' sebesar ' + rpPos(l1.ta - l0.ta) + ' atau ' + pct(Math.abs(rel(l1.ta, l0.ta))) + '.'),
      o('sol.c', 'Rasio liabilitas jangka panjang terhadap total modal sendiri mengalami ' + ning(rc.ltleq - rp0.ltleq) + ' dari bulan ' + PL + ' ke bulan ' + CL + ' sebanyak ' + pctP(rc.ltleq - rp0.ltleq) + ' dari ' + pctP(rp0.ltleq) + ' pada bulan ' + PL + ' menjadi ' + pctP(rc.ltleq) + ' pada bulan ' + CL + '. Rasio ini menunjukkan bahwa berjalannya perusahaan di jangka panjang hampir seluruhnya bergantung pada hutang.'),
      o('sol.d', 'Finansial Leverage rasio menunjukkan berapa persen jumlah aset yang menjadi milik shareholder yang dibiayai oleh modal yang disetor, dan sisa persentase adalah sebagian aset milik pihak ketiga kreditur. Rasio yang di tunjukkan adalah ' + pctP(rp0.flr) + ' pada bulan ' + PL + ' dan ' + pctP(rc.flr) + ' pada ' + CL + ' yang artinya ' + naik(rc.flr - rp0.flr) + ' sebesar ' + pctP(rc.flr - rp0.flr) + ' dari rumus jumlah aktiva/jumlah ekuitas.')
    ];
    out.catatan = catatan(M, d);
    out.rasio = R;
    return out;
  }
  function trip(t) { t = t || {}; return (+t.reg || 0) + (+t.nyisip || 0) + (+t.ekstra || 0); }

  /* ===================== Gaya dokumen (mengikuti Word & PDF contoh) ===================== */
  // Halaman A4, margin atas/bawah/kiri 2,54 cm, kanan 2 cm; Calibri 12 rata kanan-kiri, spasi 1,15, after 10 pt.
  var F_BODY = 'Calibri', F_HEAD = 'Cambria', F_LAP = 'Arial', F_TITLE = 'Verdana';
  var MERAH = 'FF0000', NAVY = '000080', MAROON = '990000';
  var LEBAR_TEKS = 9332;                  // 11906 - 1440 - 1134
  var X_H1 = 431, X_A = 720, X_KAPAL = 1440, X_HPP = 1134, X_BO = 1440, X_RASIO = 786;
  var SP = { before: 0, after: 200, line: 276 };
  var SP_RAPAT = { before: 0, after: 80, line: 276 };

  /** "Rp 91 juta" tidak boleh terpotong ganti baris: spasi di dalam nilai rupiah diganti spasi tak terputus */
  function utuhRp(t) {
    return String(t == null ? '' : t).replace(/Rp\s+(?=[\d(-])/g, 'Rp\u00A0').replace(/(\d)\s+(juta|ribu|M|miliar|triliun)(?=[\s.,;:)]|$)/g, '$1\u00A0$2');
  }
  function par(teks, ind, opt) { return Object.assign({ t: 'P', runs: [{ teks: utuhRp(teks) }], font: F_BODY, sz: 12, align: 'rata', ind: ind, sp: SP }, opt || {}); }
  function butir(label, teks, left, opt) { return par(teks, { left: left, hanging: 360 }, Object.assign({ label: label }, opt || {})); }
  function butirKanan(label, teks, left, opt) { return par(teks, { left: left }, Object.assign({ labelKanan: label }, opt || {})); }
  function kosong(h) { return { t: 'P', runs: [{ teks: '' }], font: F_BODY, sz: h || 6, sp: { before: 0, after: 0, line: 240 } }; }
  function num(n, dec) { return T.ribuan(n, dec || 0); }
  function numP(n, dec) { return n < 0 ? '(' + T.ribuan(-n, dec || 0) + ')' : T.ribuan(n, dec || 0); }
  function skala(kol, lebar) { var t = kol.reduce(function (a, b) { return a + b; }, 0); return kol.map(function (w) { return Math.floor(w / t * lebar); }); }
  var SZ_LAP = 9;      // ukuran huruf tabel lain: rincian transaksi, arus kas, hutang beredar, laba rugi, neraca, per departemen
  var SZ_TABEL = 10;   // ukuran huruf tabel di narasi (omset, trip, BBM, pelumas, rincian)
  var HEADT = { font: F_BODY, sz: SZ_TABEL, b: true, align: 'tengah', valign: 'center' };
  function hc(t, o) { return Object.assign({ teks: t }, HEADT, o || {}); }

  /* ---- tabel-tabel bagian A (dimulai sejajar dengan teks paragraf di atasnya) ---- */
  function tabelOmset(M, d, x) {
    var P = d.prev, C = d.cur, kapal = M.kapal();
    var rows = [
      { header: true, cells: [hc('Keterangan', { vmerge: 'start' }), hc('Omset', { span: 3 }), hc('BBM', { span: 5 })] },
      { header: true, cells: [hc('', { vmerge: 'cont' }), hc(bln(P)), hc(bln(C)), hc('% Naik (Turun)'), hc(bln(P), { span: 2 }), hc(bln(C), { span: 2 }), hc('% Naik (Turun)')] }
    ];
    var tot = { op: 0, oc: 0, bp: 0, bc: 0 };
    kapal.forEach(function (k) {
      var op = M.nilaiLR(P, T.AKUN.PENJUALAN, k), oc = M.nilaiLR(C, T.AKUN.PENJUALAN, k), bp = M.nilaiLR(P, T.AKUN.BBM, k), bc = M.nilaiLR(C, T.AKUN.BBM, k);
      tot.op += op; tot.oc += oc; tot.bp += bp; tot.bc += bc;
      rows.push({ cells: barisOmset(T.judulKapal(k), op, oc, bp, bc) });
    });
    rows.push({ b: true, cells: barisOmset('Total', tot.op, tot.oc, tot.bp, tot.bc) });
    var xi = 0;   // huruf 10 pt: tabel selebar margin agar angka & persen tidak terlipat
    return { t: 'T', kol: skala([1150, 1290, 1290, 740, 1290, 740, 1290, 740, 740], LEBAR_TEKS - xi), grid: true, font: F_BODY, sz: SZ_TABEL, rows: rows, indent: xi, pad: 30, spAfter: 200 };
  }
  function barisOmset(nm, op, oc, bp, bc) {
    function c(t) { return { teks: t, align: 'kanan' }; }
    return [{ teks: nm }, c(num(op)), c(num(oc)), c(T.ribuan(rel(oc, op) * 100, 1) + '%'), c(num(bp)), c(op ? T.ribuan(bp / op * 100, 2) + '%' : '-'), c(num(bc)), c(oc ? T.ribuan(bc / oc * 100, 2) + '%' : '-'), c(T.ribuan(rel(bc, bp) * 100, 1) + '%')];
  }
  function tabelTrip(M, d, x) {
    var P = d.prev, C = d.cur, kapal = M.kapal(), tr = (d.operasional || {}).trip || {};
    var rows = [
      { header: true, cells: [hc('Keterangan', { vmerge: 'start' }), hc(bln(P), { span: 4 }), hc(bln(C), { span: 4 })] },
      { header: true, cells: [hc('', { vmerge: 'cont' }), hc('Reguler'), hc('Nyisip'), hc('Ekstra'), hc('Total'), hc('Reguler'), hc('Nyisip'), hc('Ekstra'), hc('Total')] }
    ];
    var tot = [0, 0, 0, 0, 0, 0, 0, 0];
    kapal.forEach(function (k) {
      var t = tr[k] || {}, p = t.p || {}, c = t.c || {};
      var a = [+p.reg || 0, +p.nyisip || 0, +p.ekstra || 0, trip(p), +c.reg || 0, +c.nyisip || 0, +c.ekstra || 0, trip(c)];
      a.forEach(function (v, i) { tot[i] += v; });
      rows.push({ cells: [{ teks: T.judulKapal(k) }].concat(a.map(function (v, i) { return { teks: v ? String(v) : '', align: 'kanan', b: i === 3 || i === 7 }; })) });
    });
    rows.push({ b: true, cells: [{ teks: 'Total' }].concat(tot.map(function (v) { return { teks: v ? String(v) : '-', align: 'kanan' }; })) });
    return { t: 'T', kol: skala([1500, 800, 800, 800, 800, 800, 800, 800, 800], Math.min(LEBAR_TEKS - x, 8000)), grid: true, font: F_BODY, sz: SZ_TABEL, rows: rows, indent: x, pad: 40, spAfter: 200 };
  }
  function tabelBBM(M, d, x) {
    var P = d.prev, C = d.cur, kapal = M.kapal(), lt = (d.operasional || {}).bbmLiter || {};
    var rows = [
      { header: true, cells: [hc('Keterangan', { vmerge: 'start' }), hc(bln(P), { span: 2 }), hc(bln(C), { span: 2 }), hc('Naik (Turun)', { span: 2 })] },
      { header: true, cells: [hc('', { vmerge: 'cont' }), hc('Nominal'), hc('Liter'), hc('Nominal'), hc('Liter'), hc('Nominal'), hc('Liter')] }
    ];
    var tot = [0, 0, 0, 0];
    function c(t) { return { teks: t, align: 'kanan' }; }
    kapal.forEach(function (k) {
      var bp = M.nilaiLR(P, T.AKUN.BBM, k), bc = M.nilaiLR(C, T.AKUN.BBM, k), l = lt[k] || {}, lp = +l.p || 0, lc = +l.c || 0;
      tot[0] += bp; tot[1] += lp; tot[2] += bc; tot[3] += lc;
      rows.push({ cells: [{ teks: T.judulKapal(k) }, c(num(bp)), c(num(lp)), c(num(bc)), c(num(lc)), c(numP(bc - bp)), c(numP(lc - lp))] });
    });
    rows.push({ b: true, cells: [{ teks: 'Total' }, c(num(tot[0])), c(num(tot[1])), c(num(tot[2])), c(num(tot[3])), c(numP(tot[2] - tot[0])), c(numP(tot[3] - tot[1]))] });
    return { t: 'T', kol: skala([1300, 1350, 950, 1350, 950, 1350, 950], LEBAR_TEKS - x), grid: true, font: F_BODY, sz: SZ_TABEL, rows: rows, indent: x, pad: 40, spAfter: 200 };
  }
  function tabelOli(M, d, x) {
    var P = d.prev, C = d.cur, kapal = M.kapal(), oli = (d.operasional || {}).oli || {};
    var rows = [{ header: true, cells: [hc('Keterangan', { vmerge: 'start', align: 'kiri' })].concat(kapal.map(function (k) { return hc(T.judulKapal(k), { span: 2 }); })) },
      { header: true, cells: [hc('', { vmerge: 'cont' })].concat([].concat.apply([], kapal.map(function () { return [hc('Qty(liter)'), hc('Rp')]; }))) }];
    [['p', P], ['c', C]].forEach(function (pr) {
      rows.push({ b: true, cells: [{ teks: blnThn(pr[1]), span: 1 + kapal.length * 2 }] });
      var tq = kapal.map(function () { return 0; }), trp = kapal.map(function () { return 0; });
      [['40', 'Oli SAE 40'], ['10', 'Oli SAE 10']].forEach(function (j) {
        rows.push({ cells: [{ teks: j[1] }].concat([].concat.apply([], kapal.map(function (k, i) {
          var o = ((oli[k] || {})[pr[0]] || {}), q = +o['q' + j[0]] || 0, r = +o['rp' + j[0]] || 0; tq[i] += q; trp[i] += r;
          return [{ teks: q ? num(q) : '', align: 'kanan' }, { teks: r ? num(r, 2) : '', align: 'kanan' }];
        }))) });
      });
      rows.push({ b: true, cells: [{ teks: 'Total' }].concat([].concat.apply([], kapal.map(function (k, i) { return [{ teks: num(tq[i]), align: 'kanan' }, { teks: num(trp[i], 2), align: 'kanan' }]; }))) });
    });
    var kol = [1400]; kapal.forEach(function () { kol.push(900, 1500); });
    return { t: 'T', kol: skala(kol, LEBAR_TEKS - x), grid: true, font: F_BODY, sz: SZ_TABEL, rows: rows, indent: x, pad: 40, spAfter: 200 };
  }
  /** Rincian transaksi GL bulan berjalan, gaya laporan Accurate, dimulai sejajar teks butir */
  function tabelRincian(M, no, p, maks, x) {
    var rows = M.rincian(p, no), tampil = rows.slice(0, maks || 15);
    var lebar = LEBAR_TEKS - x, kol = skala([1250, 4400, 1650, 700], lebar);
    var maxChar = Math.floor(kol[1] / 101) * 2;  // perkiraan karakter Arial 9 pt, maksimal dua baris
    var h = { font: F_LAP, sz: SZ_LAP, b: true, color: NAVY, bottom: 1, bottomColor: '000000' };
    var out = [{ header: true, cells: [Object.assign({ teks: 'Date', align: 'tengah' }, h), Object.assign({ teks: 'Description', align: 'tengah' }, h), Object.assign({ teks: 'Debit Amount', align: 'kanan' }, h), Object.assign({ teks: 'Dept. No.', align: 'tengah' }, h)] },
      { cells: [{ teks: T.titik(no), b: true, span: 4 }] }];
    tampil.forEach(function (r) {
      var ket0 = String(r.ket).replace(/\s+/g, ' ').trim();
      var ket = ket0.length > maxChar ? ket0.slice(0, maxChar).replace(/\s+\S*$/, '') : ket0;
      out.push({ cells: [{ teks: T.tglPendek(r.tgl), align: 'kanan' }, { teks: ket }, { teks: T.ribuan(r.nilai, 2), align: 'kanan', color: r.nilai < 0 ? MERAH : null }, { teks: T.DEPT_SINGKAT[String(r.dept).toUpperCase()] || r.dept, align: 'tengah' }] });
    });
    var s = rows.reduce(function (a, r) { return a + r.nilai; }, 0);
    out.push({ cells: [{ teks: '' }, { teks: rows.length > tampil.length ? '(' + tampil.length + ' transaksi terbesar dari ' + rows.length + ')' : '', sz: 8, color: '666666', i: true }, { teks: T.ribuan(s, 2), align: 'kanan', b: true, color: NAVY, top: 1 }, { teks: '' }] });
    return { t: 'T', kol: kol, grid: false, font: F_LAP, sz: SZ_LAP, rows: out, indent: x, pad: 40, spAfter: 240, cellSp: { before: 0, after: 0, line: 240 } };
  }

  /* ---- laporan gaya Accurate ---- */
  function judulLap(perusahaan, judul, periode, bm) {
    return [
      { t: 'P', runs: [{ teks: perusahaan }], font: F_TITLE, sz: 11, b: true, align: 'tengah', sp: { before: 0, after: 0, line: 240 }, bm: bm },
      { t: 'P', runs: [{ teks: judul }], font: F_LAP, sz: 16, b: true, color: MAROON, align: 'tengah', sp: { before: 0, after: 40, line: 240 } },
      { t: 'P', runs: [{ teks: periode }], font: F_TITLE, sz: 10, b: true, align: 'tengah', sp: { before: 0, after: 200, line: 240 } }
    ];
  }
  function angka(v, opt) { opt = opt || {}; var c = { teks: T.ribuan(v, 0), align: 'kanan' }; if (v < -0.5) c.color = MERAH; if (opt.b) c.b = true; if (opt.top) c.top = 1; return c; }
  function persenSel(v, b) { return { teks: T.ribuan(v * 100, 2) + '%', align: 'kanan', b: b, color: v < -0.00005 && b ? MERAH : null }; }

  function laporanBanding(M, jenis, P, C, perusahaan, opsi) {
    opsi = opsi || {};
    var L = M.laporan(jenis, [{ p: P }, { p: C }]);
    var basis = jenis === 'LR' ? L.byLabel.map(function (b) { return b['Jumlah Pendapatan'] || 0; }) : L.byLabel.map(function (b) { return b['Jumlah Aktiva'] || 0; });
    var hdrP = jenis === 'LR' ? '01 ' + blnThn(P) + ' Ke ' + akhirBulan(P) + ' ' + blnThn(P) : blnThn(P);
    var hdrC = jenis === 'LR' ? '01 ' + blnThn(C) + ' Ke ' + akhirBulan(C) + ' ' + blnThn(C) : blnThn(C);
    var h = { font: F_LAP, sz: SZ_LAP, b: true, color: NAVY, bottom: 1 };
    var rows = [{ header: true, cells: [Object.assign({ teks: 'Description', valign: 'bottom' }, h), Object.assign({ teks: hdrP, span: 2, align: 'tengah' }, h), { teks: '' }, Object.assign({ teks: hdrC, span: 2, align: 'tengah' }, h), Object.assign({ teks: 'Selisih', align: 'tengah', valign: 'bottom' }, h), Object.assign({ teks: '% Slsh', align: 'tengah', valign: 'bottom' }, h)] }];
    L.rows.forEach(function (r) {
      var v = r.vals, nol = Math.abs(v[0]) < 0.5 && Math.abs(v[1]) < 0.5;
      if ((r.t === 'acc' || r.t === 'sum') && nol) return;
      if (r.t === 'head' && !adaIsi(L.rows, r)) return;
      var bold = r.t !== 'acc' && r.t !== 'laba', tot = r.t === 'tot' || r.t === 'f';
      var ind = Math.max(0, (r.lv - 1)) * 160 + (r.t === 'acc' || r.t === 'laba' ? 160 : 0);
      var desc = { teks: r.no === '210506' && opsi.labelUOB ? opsi.labelUOB : r.label, ind: { left: ind }, b: bold };
      if (r.t === 'head') { rows.push({ cells: [desc, { teks: '' }, { teks: '' }, { teks: '' }, { teks: '' }, { teks: '' }, { teks: '' }, { teks: '' }] }); return; }
      var sel = v[1] - v[0], ps = Math.abs(v[0]) > 0.5 ? sel / Math.abs(v[0]) : (Math.abs(v[1]) > 0.5 ? (v[1] > 0 ? 1 : -1) : 0);
      rows.push({ cells: [desc, angka(v[0], { b: bold, top: tot }), persenSel(basis[0] ? v[0] / basis[0] : 0, bold), { teks: '' },
        angka(v[1], { b: bold, top: tot }), persenSel(basis[1] ? v[1] / basis[1] : 0, bold), angka(sel, { b: bold, top: tot }), { teks: T.ribuan(ps * 100, 2) + '%', align: 'kanan', b: bold }] });
    });
    var t = { t: 'T', kol: [3420, 1400, 820, 60, 1400, 820, 1400, 880], grid: false, font: F_LAP, sz: SZ_LAP, rows: rows, pad: 40, cellSp: { before: 10, after: 10, line: 240 } };
    return judulLap(perusahaan, jenis === 'LR' ? 'Laba/Rugi (Perbandingan Periode)' : 'Neraca (Perbandingan Bulan)', jenis === 'LR' ? 'Periode ' + blnThn(P) + ' - ' + blnThn(C) : 'Periode ' + blnThn(P) + ' & ' + blnThn(C)).concat([t]);
  }
  function adaIsi(rows, head) {
    var i = rows.indexOf(head);
    for (var j = i + 1; j < rows.length; j++) {
      var r = rows[j];
      if ((r.t === 'head' || r.t === 'tot') && r.lv <= head.lv && j > i + 0) { if (r.t === 'tot') return rows.slice(i + 1, j).some(function (x) { return (x.t === 'acc' || x.t === 'laba' || x.t === 'sum') && x.vals.some(function (v) { return Math.abs(v) >= 0.5; }); }); if (r.lv <= head.lv) break; }
      if ((r.t === 'acc' || r.t === 'laba' || r.t === 'sum') && r.vals.some(function (v) { return Math.abs(v) >= 0.5; })) return true;
    }
    return false;
  }
  function akhirBulan(p) { return new Date(+p.slice(0, 4), +p.slice(5, 7), 0).getDate(); }

  function laporanDept(M, C, perusahaan) {
    var depts = M.depts.filter(function (dp) { return dp !== '(TANPA DEPT)' || Object.keys((M.movDept[C] || {})[dp] || {}).some(function (n) { return /^4/.test(n); }); });
    var kol = depts.map(function (dp) { return { p: C, dept: dp }; }).concat([{ p: C }]);
    var L = M.laporan('LR', kol);
    var h = { font: F_LAP, sz: SZ_LAP, b: true, color: NAVY, bottom: 1, align: 'tengah' };
    var rows = [{ header: true, cells: [Object.assign({}, h, { teks: 'Description', align: 'kiri' })].concat(depts.map(function (dp) { return Object.assign({ teks: dp === dp.toUpperCase() && /^KANTOR/.test(dp) ? dp.charAt(0) + dp.slice(1).toLowerCase() : dp }, h); })).concat([Object.assign({ teks: 'Total' }, h)]) }];
    L.rows.forEach(function (r) {
      var v = r.vals, nol = v.every(function (x) { return Math.abs(x) < 0.5; });
      if ((r.t === 'acc' || r.t === 'sum') && nol) return;
      if (r.t === 'sum') return; // Accurate tidak menampilkan subtotal kelompok pada laporan per departemen
      if (r.t === 'head' && !adaIsi(L.rows, r)) return;
      var bold = r.t !== 'acc', tot = r.t === 'tot' || r.t === 'f';
      var ind = Math.max(0, (r.lv - 1)) * 160 + (r.t === 'acc' ? 160 : 0);
      var cells = [{ teks: r.label, ind: { left: ind }, b: bold }];
      if (r.t === 'head') cells = cells.concat(v.map(function () { return { teks: '' }; }));
      else cells = cells.concat(v.map(function (x) { return angka(x, { b: bold, top: tot }); }));
      rows.push({ cells: cells });
    });
    var w = Math.floor((15000 - 3700) / (depts.length + 1));
    var t = { t: 'T', kol: [3700].concat(kol.map(function () { return w; })), grid: false, font: F_LAP, sz: SZ_LAP, rows: rows, pad: 40, cellSp: { before: 10, after: 10, line: 240 } };
    return judulLap(perusahaan, 'Laba & Rugi per Departemen', 'Dari 01 ' + T.tglPendek(C + '-01').slice(3) + ' ke ' + T.tglPendek(C + '-' + akhirBulan(C))).concat([t]);
  }

  function halamanRasio(R, P, C, perusahaan) {
    var p = R[0], c = R[1];
    var items = [['ANALISIS PROFITABILITAS'], [1, 'Margin Laba Kotor', 'mlk'], [2, 'Margin Laba Operasi', 'mlo'], [3, 'Margin Laba Bersih', 'mlb'], [4, 'Tingkat Perputaran Aset', 'tpa'], [5, 'Rasio Laba Bersih terhadap Aset', 'roa'], [6, 'Rasio Laba Bersih terhadap Ekuitas', 'roe'],
      ['ANALISIS LIKUIDITAS'], [7, 'Rasio Lancar', 'lancar'], [8, 'Rasio Cepat', 'cepat'], [9, 'Rasio Kas', 'kas'],
      ['ANALISIS SOLVABILITAS DAN STRUKTUR MODAL'], [10, 'Rasio Utang terhadap Ekuitas', 'der'], [11, 'Liabilitas Jangka Panjang terhadap Total Asset', 'ltlta'], [12, 'Liabilitas Jangka Panjang terhadap Modal', 'ltleq'], [13, 'Financial Leverage Ratio', 'flr']];
    var rows = [{ cells: [{ teks: '' }, { teks: '' }, { teks: bln(P), b: true, align: 'tengah' }, { teks: bln(C), b: true, align: 'tengah' }, { teks: 'Selisih', b: true, align: 'tengah' }] }];
    items.forEach(function (it) {
      if (it.length === 1) { rows.push({ h: 560, cells: [{ teks: it[0], b: true, span: 2, valign: 'center' }, { teks: '' }, { teks: '' }, { teks: '' }] }); return; }
      var a = p[it[2]], b = c[it[2]];
      function v(x) { return { teks: T.ribuan(x * 100, 2) + '%', align: 'tengah', color: x < 0 ? MERAH : null, valign: 'center' }; }
      rows.push({ h: 560, cells: [{ teks: String(it[0]), valign: 'center' }, { teks: it[1], valign: 'center' }, v(a), v(b), { teks: T.ribuan((b - a) * 100, 2), align: 'tengah', valign: 'center' }] });
    });
    return [
      { t: 'P', runs: [{ teks: perusahaan.replace(/^PT\.\s*/i, 'PT ').toUpperCase() }], font: F_BODY, sz: 14, b: true, align: 'tengah', sp: { before: 0, after: 0, line: 240 }, bm: 'bab_E' },
      { t: 'P', runs: [{ teks: 'ANALISIS RASIO' }], font: F_BODY, sz: 14, b: true, align: 'tengah', sp: { before: 0, after: 60, line: 240 } },
      { t: 'P', runs: [{ teks: 'Periode ' + bln(P) + ' & ' + blnThn(C) }], font: F_BODY, sz: 12, b: true, align: 'tengah', sp: { before: 0, after: 200, line: 240 } },
      { t: 'T', kol: [450, 4300, 1400, 1400, 1100], grid: false, font: F_BODY, sz: 10.5, rows: rows, indent: 300, pad: 40 }
    ];
  }

  /* ===================== Laporan ekspor Accurate (Arus Kas & Hutang Beredar) ===================== */
  var KAMUS = {
    'monthly statement of cash flows (direct method)': 'Laporan Arus Kas per Bulan (Metode Langsung)',
    'monthly statement of cash flow': 'Laporan Arus Kas per Bulan (Metode Langsung)',
    'monthly statement of cash flows detail (indirect method)': 'Laporan Arus Kas per Bulan (Metode Tak Langsung)',
    'monthly statement of cash flows (indirect method)': 'Laporan Arus Kas per Bulan (Metode Tak Langsung)',
    'outstanding payable': 'Hutang Beredar',
    'description': 'Description',
    'cash flows from operating activities': 'Arus Kas dari Aktivitas Operasi',
    'cash to cogs': 'Kas untuk Pembelian',
    'operating profit(loss) before changes in operating assets and liabilities': 'Laba(Rugi) Operasi sebelum berubah di Operasi Aktiva dan Kewajiban',
    'decrease (increase) in operating assets': 'Berkurang(Bertambah) pada Operasi Aktiva',
    'total decrease (increase) in operating assets': 'Jumlah Berkurang(Bertambah) pada Operasi Aktiva',
    'increase (decrease) in operating liabilities': 'Bertambah (berkurang) pada Operasi Kewajiban',
    'total increase (decrease) in operating liabilities': 'Jumlah Bertambah (berkurang) pada Operasi Kewajiban',
    'net cash (used in) / provided by operating activities': 'Kas bersih (dipakai)/ dihasilkan oleh Aktivitas Operasi',
    'cash flows from investing activities': 'Arus Kas dari Aktivitas Investasi',
    'net cash provided by / (used in) investing activities': 'Kas bersih yg dihasilkan / (dipakai) oleh Aktivitas Investasi',
    'cash flows from financing activities': 'Arus Kas dari Aktivitas Pendanaan',
    'net cash provided by / (used in) financing activities': 'Kas bersih yg dihasilkan dari / (dipakai) oleh Aktivitas Pendanaan',
    'net cash provided / (used in) in this period': 'Kas bersih dihasilkan oleh / (dipakai) di Period ini',
    'cash & equivalent at the beginning of period': 'Kas & Setara Kas pada Awal Periode',
    'cash & equivalent at the end of period': 'Kas & Setara Kas pada Akhir Periode',
    'historical fa value': 'Nilai Histori Aktiva Tetap',
    'account no. no.': 'No. No. Akun', 'account no. name': 'Nama No. Akun',
    'operating activities': 'Aktivitas Operasi', 'net income': 'Laba Bersih', '(from profit & loss statement)': '(Dari Laporan Laba & Rugi)',
    'added': 'Tambah', 'deduct': 'Kurang', 'accumulated depreciation': 'Akumulasi Penyusutan', 'except depreciation': 'Selain Penyusutan',
    'investing': 'Investasi', 'financing': 'Pendanaan', 'operating': 'Operasi',
    'net cash provide (used) in this period': 'Arus Kas Bersih yang digunakan (dipakai) di periode ini',
    'cash & cash equivalent at beginning of period': 'Kas & Setara Kas di Awal period',
    'cash & cash equivalent at end of period': 'Kas & Setara Kas di Akhir period',
    'invoice no.': 'No. Faktur', 'invoice date': 'Tgl Faktur', 'due date': 'Jatuh Tempo', 'invoice amount': 'Nilai Faktur',
    'prime owing': 'Nilai Hutang', 'tax owing': 'Pajak Terutang', 'age fr due': 'Umur bdsr Jatuh Tempo'
  };
  var BLN_EN = { jan: 'Jan', feb: 'Feb', mar: 'Mar', apr: 'Apr', may: 'Mei', jun: 'Jun', jul: 'Jul', aug: 'Agu', sep: 'Sep', oct: 'Okt', nov: 'Nov', dec: 'Des' };
  var BLN_EN_PANJANG = { january: 'Januari', february: 'Februari', march: 'Maret', april: 'April', may: 'Mei', june: 'Juni', july: 'Juli', august: 'Agustus', september: 'September', october: 'Oktober', november: 'November', december: 'Desember' };
  function idTeks(s) {
    var t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(), k = t.toLowerCase();
    if (KAMUS[k]) return KAMUS[k];
    var m = t.match(/^total of (.*)$/i); if (m) return 'Total dari ' + idTeks(m[1]);
    if ((m = t.match(/^(-?\d+) days?$/i))) return m[1] + ' hari';
    if ((m = t.match(/^period (.+) to (.+)$/i))) return 'Period ' + idBulan(m[1]) + ' to ' + idBulan(m[2]);
    if ((m = t.match(/^as of (.+)$/i))) return 'Per Tgl. ' + idBulan(m[1]);
    return idBulan(t);
  }
  function idBulan(t) {
    return String(t).replace(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\b/gi, function (w) { return BLN_EN_PANJANG[w.toLowerCase()]; })
      .replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b(?=\s+\d{4})/g, function (w) { return BLN_EN[w.toLowerCase()]; });
  }
  function teks(v) { return v == null ? '' : (v instanceof Date ? T.tglPendek(v.getFullYear() + '-' + ('0' + (v.getMonth() + 1)).slice(-2) + '-' + ('0' + v.getDate()).slice(-2)) : String(v).trim()); }
  var RE_BLN = /^(jan|feb|mar|apr|may|mei|jun|jul|aug|agu|sep|oct|okt|nov|dec|des)\w*\s+\d{4}$/i;
  function periodeDari(label) { var d = E.parseDate('1 ' + String(label).replace(/\bMay\b/i, 'Mei')); return d ? d.period : null; }

  /** Membaca ekspor Accurate: Arus Kas Langsung, Arus Kas Tidak Langsung, atau Hutang Beredar */
  function bacaLaporanAccurate(rows2d) {
    rows2d = (rows2d || []).map(function (r) { return (r || []).map(function (v) { return v == null ? '' : v; }); });
    // buang kolom kosong di sisi kiri (SheetJS kadang mulai dari kolom A walau isi mulai di kolom B)
    var kiri = Infinity;
    rows2d.forEach(function (r) { for (var j = 0; j < r.length && j < kiri; j++) if (teks(r[j]) !== '') { kiri = j; break; } });
    if (kiri > 0 && kiri < Infinity) rows2d = rows2d.map(function (r) { return r.slice(kiri); });
    var judul = [];
    for (var r = 0; r < Math.min(6, rows2d.length) && judul.length < 3; r++) { var t0 = teks(rows2d[r][0]); if (t0) judul.push(t0); else if (judul.length) break; }
    var isHutang = rows2d.some(function (row) { return row.some(function (v) { return /^(invoice no\.?|no\. faktur)$/i.test(teks(v)); }); });
    var isIndirect = rows2d.some(function (row) { return row.some(function (v) { return /^(account no\. no\.|no\. no\. akun)$/i.test(teks(v)); }); });
    var hdr = -1;
    for (r = 0; r < Math.min(rows2d.length, 30) && hdr < 0; r++) {
      var tx = rows2d[r].map(teks);
      if (isHutang ? tx.some(function (v) { return /^(invoice no\.?|no\. faktur)$/i.test(v); }) : tx.some(function (v) { return RE_BLN.test(v); }) && tx.some(function (v) { return /^(description|keterangan|account no\. no\.|no\. no\. akun)$/i.test(v); })) hdr = r;
    }
    if (hdr < 0) throw new Error('Format laporan tidak dikenali. Pastikan menempel/mengunggah ekspor Arus Kas atau Hutang Beredar dari Accurate lengkap dengan baris judul kolomnya.');
    var H = rows2d[hdr].map(teks), Hlow = H.map(function (v) { return v.toLowerCase(); });
    // baris yang harus dibuang: judul berulang, header berulang, footer Accurate
    var sampah = function (row) {
      var a = teks(row[0]);
      if (a && (judul.indexOf(a) >= 0 || /^(accurate accounting|printed on|page \d+ of \d+|dicetak)/i.test(a))) return true;
      var tx = row.map(teks); return tx.join('|') === H.join('|') || (isHutang && tx.some(function (v) { return /^(invoice amount|nilai faktur)$/i.test(v); }) && tx.filter(Boolean).length === 1);
    };
    var data = rows2d.slice(hdr + 1).filter(function (row) { return row.some(function (v) { return teks(v); }) && !sampah(row); });
    var out = { judul: judul, jenisLap: isHutang ? 'hutang' : isIndirect ? 'aktl' : 'akl', rows: [] };
    if (isHutang) {
      var c = function (re) { for (var j = 0; j < Hlow.length; j++) if (re.test(Hlow[j])) return j; return -1; };
      var ci = { inv: c(/^(invoice no|no\. faktur)/), tgl: c(/^(invoice date|tgl faktur)/), jt: c(/^(due date|jatuh tempo)/), hutang: c(/^(prime owing|nilai hutang)/), pajak: c(/^(tax owing|pajak)/), umur: c(/^(age|umur)/) };
      var rowAtas = rows2d[hdr - 1] ? rows2d[hdr - 1].map(teks) : [];
      ci.nilai = rowAtas.findIndex(function (v) { return /^(invoice amount|nilai faktur)$/i.test(v); });
      if (ci.nilai < 0) ci.nilai = c(/^(invoice amount|nilai faktur)/);
      out.kolom = ['No. Faktur', 'Tgl Faktur', 'Jatuh Tempo', 'Nilai Faktur', 'Nilai Hutang', 'Pajak Terutang', 'Umur bdsr Jatuh Tempo'];
      data.forEach(function (row) {
        var tx = row.map(teks), num = function (j) { return j >= 0 && tx[j] !== '' ? E.parseNumber(row[j]) : null; };
        var adaAngka = [ci.nilai, ci.hutang, ci.pajak].some(function (j) { return j >= 0 && tx[j] !== '' && /\d/.test(tx[j]); });
        if (ci.inv >= 0 && tx[ci.inv]) out.rows.push({ t: 'faktur', no: tx[ci.inv], tgl: idBulan(tx[ci.tgl] || ''), jt: idBulan(tx[ci.jt] || ''), nilai: num(ci.nilai), hutang: num(ci.hutang), pajak: num(ci.pajak), umur: idTeks(tx[ci.umur] || '') });
        else if (adaAngka) out.rows.push({ t: 'subtotal', nilai: num(ci.nilai), hutang: num(ci.hutang), pajak: num(ci.pajak) });
        else {
          var isi = tx.map(function (v, j) { return { v: v, j: j }; }).filter(function (x) { return x.v; });
          if (!isi.length) return;
          if (isi[0].j <= 1 && isi.length === 1) out.rows.push({ t: 'grup', label: isi[0].v });
          else out.rows.push({ t: 'pemasok', label: (isi.length > 1 ? isi[isi.length - 1].v : isi[0].v), kode: isi.length > 1 ? isi[0].v : '' });
        }
      });
      out.adaPajak = out.rows.some(function (x) { return Math.abs(x.pajak || 0) > 0.5; });
      var asof = judul[2] || ''; out.periodeJudul = idTeks(asof);
      var dAs = E.parseDate(String(asof).replace(/^as of\s+/i, '').replace(/^per tgl\.?\s+/i, '')); out.tanggal = dAs ? dAs.iso : null;
      return out;
    }
    var valCols = []; H.forEach(function (v, j) { if (RE_BLN.test(v)) valCols.push(j); });
    out.kolom = valCols.map(function (j) { return idBulan(H[j]); });
    out.periode = valCols.map(function (j) { return periodeDari(H[j]); });
    out.periodeJudul = idTeks(judul[2] || '');
    var noCol = Hlow.findIndex(function (v) { return /^(account no\. no\.|no\. no\. akun)$/.test(v); });
    var nameCol = Hlow.findIndex(function (v) { return /^(account no\. name|nama no\. akun)$/.test(v); });
    data.forEach(function (row) {
      var vals = valCols.map(function (j) { return teks(row[j]) === '' ? null : E.parseNumber(row[j]); });
      var j0 = -1;
      for (var j = 0; j < valCols[0]; j++) if (teks(row[j]) !== '') { j0 = j; break; }
      if (j0 < 0) return;
      var v0 = row[j0], txt = teks(v0);
      if (isIndirect && j0 === noCol && /^\d[\d.]*$/.test(txt.replace(/\.0+$/, ''))) {
        out.rows.push({ t: 'akun', no: T.titik(String(typeof v0 === 'number' ? Math.round(v0) : txt.replace(/\.0+$/, '')).replace(/\D/g, '')), nama: teks(row[nameCol]), vals: vals });
        return;
      }
      var label = idTeks(txt), extra = isIndirect && nameCol >= 0 && j0 !== nameCol ? teks(row[nameCol]) : '';
      var total = /^(total|jumlah|kas bersih|laba\(rugi\) operasi|kas & setara)/i.test(label);
      var lv = isIndirect ? (total && j0 >= 2 ? j0 - 2 : j0 - 1) : j0 - 1;
      out.rows.push({ t: total ? 'total' : 'label', label: label, nama: extra ? idTeks(extra) : '', lv: Math.max(0, lv), vals: vals, kosong: vals.every(function (v) { return v == null; }) });
    });
    return out;
  }

  function nilaiSel(v, opt) {
    opt = opt || {};
    if (v == null) return { teks: '' };
    var c = { teks: T.ribuan(v, 0), align: 'kanan' };
    if (v < -0.5) c.color = MERAH;
    if (opt.b) c.b = true; if (opt.top) c.top = 1; if (opt.navy && !(v < -0.5)) c.color = NAVY;
    return c;
  }
  /** Tata letak laporan Accurate seperti PDF */
  function laporanAccurate(lap, perusahaan, cadangan) {
    cadangan = cadangan || {};
    var jenis = lap.jenisLap || 'umum';
    if (jenis === 'umum' || !lap.rows || !lap.kolom) return laporanImpor(lap, perusahaan, cadangan.judul || '', cadangan.periode || '');
    var judulLaporan = jenis === 'hutang' ? 'Hutang Beredar' : jenis === 'aktl' ? 'Laporan Arus Kas per Bulan (Metode Tak Langsung)' : 'Laporan Arus Kas per Bulan (Metode Langsung)';
    var kepala = judulLap((lap.judul && lap.judul[0]) || perusahaan, judulLaporan, lap.periodeJudul || cadangan.periode || '');
    var h = { font: F_LAP, sz: SZ_LAP, b: true, color: NAVY, bottom: 1, valign: 'bottom' };
    var rows = [], kol;
    if (jenis === 'akl') {
      kol = [6700].concat(lap.kolom.map(function () { return 1600; }));
      rows.push({ header: true, cells: [Object.assign({ teks: 'Description' }, h)].concat(lap.kolom.map(function (k) { return Object.assign({ teks: k, align: 'kanan' }, h); })) });
      var bagian = [rows], kepalaRow = rows[0];
      lap.rows.forEach(function (r) {
        var bold = r.lv <= 1, tot = r.t === 'total';
        rows.push({ cells: [{ teks: r.label, b: bold, ind: { left: r.lv * 170 } }].concat(r.vals.map(function (v) { return nilaiSel(v, { b: bold, top: tot }); })) });
      });
      if (bagian.length > 1) {
        var hasil = [];
        bagian.forEach(function (rs, i) {
          var jd = judulLap((lap.judul && lap.judul[0]) || perusahaan, judulLaporan, lap.periodeJudul || cadangan.periode || '');
          if (i) jd[0].pageBreakBefore = true;
          hasil = hasil.concat(jd);
          hasil.push({ t: 'T', kol: kol, grid: false, font: F_LAP, sz: SZ_LAP, rows: rs, pad: 40, noAfter: true, cellSp: { before: 10, after: 10, line: 240 } });
        });
        return hasil;
      }
    } else if (jenis === 'aktl') {
      kol = [1750, 4250].concat(lap.kolom.map(function () { return 1600; }));
      rows.push({ header: true, cells: [Object.assign({ teks: 'No. No. Akun' }, h), Object.assign({ teks: 'Nama No. Akun' }, h)].concat(lap.kolom.map(function (k) { return Object.assign({ teks: k, align: 'kanan' }, h); })) });
      lap.rows.forEach(function (r) {
        if (r.t === 'akun') { rows.push({ cells: [{ teks: r.no, ind: { left: 3 * 150 } }, { teks: r.nama }].concat(r.vals.map(function (v) { return nilaiSel(v); })) }); return; }
        var tot = r.t === 'total';
        if (r.nama) rows.push({ cells: [{ teks: r.label, ind: { left: (r.lv + 1) * 150 } }, { teks: r.nama }].concat(r.vals.map(function (v) { return nilaiSel(v); })) });
        else rows.push({ cells: [{ teks: r.label, span: 2, b: true, color: tot ? NAVY : null, ind: { left: r.lv * 150 } }].concat(r.vals.map(function (v) { return nilaiSel(v, { b: tot, top: tot, navy: tot }); })) });
      });
    } else {
      var adaPajak = lap.adaPajak;
      kol = adaPajak ? [2600, 1250, 1250, 1400, 1400, 1200, 1100] : [2950, 1300, 1300, 1500, 1500, 1250];
      var kepalaKol = ['No. Faktur', 'Tgl Faktur', 'Jatuh Tempo', 'Nilai Faktur', 'Nilai Hutang'].concat(adaPajak ? ['Pajak Terutang'] : []).concat(['Umur bdsr Jatuh Tempo']);
      rows.push({ header: true, cells: kepalaKol.map(function (k, i) { return Object.assign({ teks: k, align: i === 0 ? 'kiri' : i <= 2 || i === kepalaKol.length - 1 ? 'tengah' : 'kanan' }, h); }) });
      var n = kol.length;
      lap.rows.forEach(function (r) {
        if (r.t === 'grup') { rows.push({ cells: [{ teks: r.label, b: true, span: n }] }); return; }
        if (r.t === 'pemasok') { rows.push({ cells: [{ teks: r.label, b: true, span: n, ind: { left: 150 }, sp: { before: 80, after: 0, line: 240 } }] }); return; }
        var ang = [r.nilai, r.hutang].concat(adaPajak ? [r.pajak] : []);
        if (r.t === 'faktur') { rows.push({ cells: [{ teks: r.no, ind: { left: 300 } }, { teks: r.tgl, align: 'tengah' }, { teks: r.jt, align: 'tengah' }].concat(ang.map(function (v) { return nilaiSel(v); })).concat([{ teks: r.umur, align: 'tengah' }]) }); return; }
        rows.push({ cells: [{ teks: '' }, { teks: '' }, { teks: '' }].concat(ang.map(function (v) { return nilaiSel(v, { b: true, top: true, navy: true }); })).concat([{ teks: '' }]) });
      });
    }
    return kepala.concat([{ t: 'T', kol: kol, grid: false, font: F_LAP, sz: SZ_LAP, rows: rows, pad: 40, cellSp: { before: 10, after: 10, line: 240 } }]);
  }

  function laporanImpor(lap, perusahaan, judulDefault, periodeDefault, bm) {
    var j = lap.judul || [];
    var komp = j[0] || perusahaan, jd = j[1] || judulDefault, per = j[2] || periodeDefault;
    var n = lap.header.length;
    var h = { font: F_LAP, sz: SZ_LAP, b: true, color: NAVY, bottom: 1 };
    var lebarSisa = 10000 - 3900, w = n > 1 ? Math.floor(lebarSisa / (n - 1)) : 0;
    var rows = [{ header: true, cells: lap.header.map(function (t, i) { return Object.assign({ teks: t, align: i ? 'tengah' : 'kiri' }, h); }) }];
    lap.rows.forEach(function (r) {
      var adaAngka = r.cells.some(function (v) { return typeof v === 'number'; });
      var tot = /^(jumlah|total|kas bersih|kas & setara|net |saldo akhir)/i.test(r.desc);
      var bold = !adaAngka || tot || /^(total|jumlah)/i.test(r.desc);
      var cells = [{ teks: r.desc, b: bold, ind: { left: r.lv * 160 }, color: tot && /^total dari/i.test(r.desc) ? NAVY : null }];
      r.cells.forEach(function (v) {
        if (typeof v === 'number') cells.push(angka(v, { b: bold, top: tot }));
        else if (v instanceof Date) cells.push({ teks: T.tglPendek(v.getFullYear() + '-' + ('0' + (v.getMonth() + 1)).slice(-2) + '-' + ('0' + v.getDate()).slice(-2)), align: 'tengah' });
        else cells.push({ teks: String(v || ''), align: 'tengah' });
      });
      rows.push({ cells: cells });
    });
    return judulLap(komp, jd, per, bm).concat([{ t: 'T', kol: [3900].concat(lap.header.slice(1).map(function () { return w; })), grid: false, font: F_LAP, sz: SZ_LAP, rows: rows, pad: 40, cellSp: { before: 10, after: 10, line: 240 } }]);
  }

  /* ===================== Dokumen lengkap ===================== */
  /**
   * gfx: {omset(data) -> {png,w,h}, kapal(data)} (opsional, digambar dengan canvas di browser)
   */
  function blok(M, d, gfx) {
    var P = d.prev, C = d.cur, PL = blnThn(P), CL = blnThn(C);
    var per = d.perusahaan || 'PT. Trimitra Samudra';
    var N = narasi(M, d), B = [];

    // ---------- Cover ----------
    for (var i = 0; i < 17; i++) B.push({ t: 'P', runs: [{ teks: '' }], font: F_BODY, sz: 12, sp: { before: 0, after: 0, line: 276 } });
    ['Hasil Analisis Laporan Keuangan', 'Periode ' + PL + ' – ' + CL, per].forEach(function (s) {
      B.push({ t: 'P', runs: [{ teks: s }], font: F_HEAD, sz: 16, b: true, align: 'tengah', sp: { before: 0, after: 240, line: 276 } });
    });
    B.push({ t: 'pb' });

    // ---------- Daftar isi ----------
    var up = function (s) { return s.toUpperCase(); };
    var bab = [{ k: 'A', judul: 'HASIL ANALISIS LAPORAN KEUANGAN PERIODE ' + up(PL) + ' – ' + up(CL) }];
    if (d.impor && d.impor.akl) bab.push({ k: 'B', judul: 'LAPORAN ARUS KAS METODE LANGSUNG PER BULAN PERIODE ' + up(PL) + ' – ' + up(CL) });
    if (d.impor && d.impor.aktl) bab.push({ k: 'C', judul: 'LAPORAN ARUS KAS METODE TIDAK LANGSUNG PER BULAN PERIODE ' + up(PL) + ' – ' + up(CL), satu: true });
    if (d.impor && d.impor.hutang) bab.push({ k: 'D', judul: 'HUTANG BEREDAR PER ' + akhirBulan(C) + ' ' + up(CL), satu: true });
    bab.push({ k: 'E', judul: 'ANALISIS RASIO PERIODE ' + up(PL) + ' – ' + up(CL), satu: true });
    bab.push({ k: 'F', judul: 'LAPORAN LABA RUGI (PERBANDINGAN PERIODE) ' + up(PL) + ' – ' + up(CL) });
    bab.push({ k: 'G', judul: 'NERACA (PERBANDINGAN BULAN) PERIODE ' + up(PL) + ' – ' + up(CL) });
    bab.push({ k: 'H', judul: 'LABA RUGI PER DEPARTEMEN DARI 01 ' + up(CL) + ' – ' + akhirBulan(C) + ' ' + up(CL) });
    bab.forEach(function (b, i) { b.h = 'ABCDEFGH'.charAt(i); b.bm = 'bab_' + b.k; });

    B.push({ t: 'P', runs: [{ teks: 'DAFTAR ISI' }], font: F_LAP, sz: 18, b: true, align: 'tengah', sp: { before: 0, after: 360, line: 240 } });
    var hcell = { font: F_LAP, sz: 10.5, b: true, align: 'tengah', valign: 'center' };
    var toc = [{ h: 800, cells: [Object.assign({ teks: 'NO.' }, hcell), Object.assign({ teks: 'BAB PEMBAHASAN' }, hcell), Object.assign({ teks: 'HAL' }, hcell)] }, { h: 260, cells: [{ teks: '' }, { teks: '' }, { teks: '' }] }];
    bab.forEach(function (b) {
      var hal = b.satu ? [{ field: 'PAGEREF ' + b.bm + ' \\h', teks: '1' }] : [{ field: 'PAGEREF ' + b.bm + ' \\h', teks: '1' }, { teks: '-' }, { field: 'PAGEREF ' + b.bm + '_akhir \\h', teks: '1' }];
      toc.push({ h: 900, cells: [{ teks: b.h + '.', align: 'tengah', valign: 'center' }, { runs: [{ teks: b.judul }], align: 'rata', valign: 'center', sp: { before: 60, after: 60, line: 360 } }, { runs: hal, align: 'tengah', valign: 'center' }] });
    });
    B.push({ t: 'T', kol: [800, 7400, 1150], grid: true, font: F_LAP, sz: 10.5, rows: toc, pad: 90 });
    B.push({ t: 'sect', noFooter: true, top: 1440, right: 1134, bottom: 1440, left: 1440 });

    // ---------- A. Narasi ----------
    function H1(no, teks, bm) { B.push({ t: 'P', label: no + '.', runs: [{ teks: teks }], font: F_HEAD, sz: 14, b: true, ind: { left: X_H1, hanging: X_H1 }, sp: { before: 480, after: 240, line: 276 }, keepNext: true, bm: bm }); }
    H1(1, 'Analisis Profitabilitas', 'bab_A');
    B[B.length - 1].sp.before = 0;
    B.push(par('Rasio profitabilitas menunjukkan besarnya laba yang diperoleh sebuah perusahaan dalam periode tertentu. Rasio ini digunakan untuk menilai seberapa efisien pengelola perusahaan dapat mencari keuntungan atau laba untuk setiap pendapatan yang dilakukan.', { left: X_H1 }));
    B.push(butir('a.', 'Pendapatan/Omset pada bulan ' + PL + ' – ' + CL + ' dapat dilihat pada tabel dan grafik sebagai berikut:', X_A, { keepNext: true, sp: SP_RAPAT }));
    B.push(tabelOmset(M, d, X_A));
    if (gfx) {
      // ukuran di Word: Perbandingan Omset 14 × 8 cm, Omzet per Kapal 13,5 × 7 cm (w/h dalam piksel 96 dpi)
      var cm = function (v) { return v / 2.54 * 96; };
      var g1 = gfx.omset && gfx.omset(dataGrafikOmset(M, d)); if (g1) B.push({ t: 'img', png: g1.png, w: cm(14), h: cm(8), sp: { before: 0, after: 120 } });
      var g2 = gfx.kapal && gfx.kapal(dataGrafikKapal(M, d)); if (g2) B.push({ t: 'img', png: g2.png, w: cm(13.5), h: cm(7), sp: { before: 0, after: 200 } });
    }
    B.push(par('Selisih kenaikan/penurunan Omset per Kapal pada periode ' + PL + ' – ' + CL + ' dikarenakan jumlah trip yang dijalankan, yaitu sbb:', { left: X_A }, { keepNext: true, sp: SP_RAPAT }));
    B.push(tabelTrip(M, d, X_A));
    N.kapal.forEach(function (k, i) { B.push(butirKanan(roman(i + 1) + '.', k.teks, X_KAPAL)); });

    B.push(butir('b.', N.hpp.kalimat, X_A));
    var n = 0;
    N.hpp.items.filter(function (x) { return x.pakai; }).forEach(function (x) {
      n++; B.push(butirKanan(roman(n) + '.', x.teks, X_HPP, { keepNext: x.rincian, sp: x.rincian ? SP_RAPAT : SP }));
      if (x.rincian) B.push(x.isBBM ? tabelBBM(M, d, X_HPP) : x.isOli ? tabelOli(M, d, X_HPP) : tabelRincian(M, x.no, C, x.maks, X_HPP));
    });
    n++; B.push(butirKanan(roman(n) + '.', N.hpp.margin, X_HPP));

    B.push(butir('c.', N.bo.kalimat, X_A, { keepNext: true }));
    n = 0;
    N.bo.items.filter(function (x) { return x.pakai; }).forEach(function (x) {
      n++; B.push(butirKanan(roman(n) + '.', x.teks, X_BO, { keepNext: x.rincian, sp: x.rincian ? SP_RAPAT : SP }));
      if (x.rincian) B.push(tabelRincian(M, x.no, C, x.maks, X_BO));
    });
    B.push(par(N.bo.margin, { left: X_A }));
    B.push(butir('d.', N.lb, X_A));

    H1(2, 'Analisis Likuiditas');
    B.push(par(N.likIntro, { left: X_H1 }));
    N.lik.forEach(function (t, i) { B.push(butir('abc'.charAt(i) + ')', t, X_RASIO)); });
    H1(3, 'Analisis Solvabilitas');
    B.push(par(N.solIntro, { left: X_H1 }));
    N.sol.forEach(function (t, i) { B.push(butir('abcd'.charAt(i) + ')', t, X_RASIO)); });
    if (N.catatan.length) {
      H1(4, 'Catatan');
      N.catatan.forEach(function (c) { B.push(c.lanjut ? par(c.teks, { left: X_A }) : butir('*', c.teks, X_A, { sp: SP })); });
    }
    B.push(Object.assign(kosong(2), { bm: 'bab_A_akhir' }));
    B.push({ t: 'sect', footer: true, start: 1, top: 1440, right: 1134, bottom: 1440, left: 1440 });

    // ---------- B–G laporan ----------
    var lap = [];
    function tambah(bl, bm) { if (lap.length) bl[0].pageBreakBefore = true; bl[0].bm = bm; lap = lap.concat(bl); lap.push(Object.assign(kosong(2), { bm: bm + '_akhir' })); }
    var periodeLap = 'Period ' + PL + ' to ' + CL;
    if (d.impor && d.impor.akl && d.impor.akl.jenisLap) tambah(laporanAccurate(d.impor.akl, per.toUpperCase(), { judul: 'Laporan Arus Kas per Bulan (Metode Langsung)', periode: periodeLap }), 'bab_B');
    if (d.impor && d.impor.aktl && d.impor.aktl.jenisLap) tambah(laporanAccurate(d.impor.aktl, per.toUpperCase(), { judul: 'Laporan Arus Kas per Bulan (Metode Tak Langsung)', periode: periodeLap }), 'bab_C');
    if (d.impor && d.impor.hutang && d.impor.hutang.jenisLap) tambah(laporanAccurate(d.impor.hutang, per.toUpperCase(), { judul: 'Hutang Beredar', periode: 'Per Tgl. ' + T.tglPendek(C + '-' + akhirBulan(C)) }), 'bab_D');
    tambah(halamanRasio(N.rasio, P, C, per), 'bab_E');
    tambah(laporanBanding(M, 'LR', P, C, per.toUpperCase()), 'bab_F');
    tambah(laporanBanding(M, 'NR', P, C, per.toUpperCase(), { labelUOB: uobLabel(d) }), 'bab_G');
    B = B.concat(lap);
    B.push({ t: 'sect', footer: true, left: 850, right: 850, top: 1000, bottom: 900 });

    // ---------- H. Laba rugi per departemen (landscape) ----------
    var dl = laporanDept(M, C, per.toUpperCase());
    dl[0].bm = 'bab_H';
    B = B.concat(dl);
    B.push(Object.assign(kosong(2), { bm: 'bab_H_akhir' }));
    return { blok: B, sectAkhir: { footer: true, orient: 'landscape', left: 1000, right: 1000, top: 1000, bottom: 900 }, narasi: N, bab: bab };
  }

  /* ===================== Pratinjau HTML dari blok dokumen ===================== */
  function keHtml(bloks, opsi) {
    opsi = opsi || {};
    var pt = function (tw) { return (tw / 20).toFixed(1) + 'pt'; };
    var warna = function (c) { return c ? '#' + c : ''; };
    var urlGambar = opsi.urlGambar || function () { return ''; };
    function runsH(b, def) {
      return (b.runs || [{ teks: b.teks }]).map(function (r) {
        if (r.tab) return '&emsp;';
        var t = esc(r.field ? (r.teks || '#') : r.teks).replace(/\n/g, '<br>');
        var st = (r.b || def.b ? 'font-weight:bold;' : '') + (r.i ? 'font-style:italic;' : '') + (r.u ? 'text-decoration:underline;' : '') + (r.color || def.color ? 'color:' + warna(r.color || def.color) + ';' : '') + (r.sz ? 'font-size:' + r.sz + 'pt;' : '');
        return st ? '<span style="' + st + '">' + t + '</span>' : t;
      }).join('');
    }
    var halaman = [], cur = [], tunda = [];
    function tutup() { if (cur.length) { var h = { html: cur.join(''), sect: null }; halaman.push(h); tunda.push(h); } cur = []; }
    bloks.forEach(function (b) {
      if (b.t === 'pb') { tutup(); return; }
      if (b.t === 'sect') { tutup(); tunda.forEach(function (h) { h.sect = b; }); tunda = []; return; }
      if (b.t === 'P') {
        var ind = b.ind || {}, left = ind.left || 0, hang = ind.hanging || 0;
        var st = 'margin:' + pt((b.sp || {}).before || 0) + ' 0 ' + pt((b.sp || {}).after || 0) + ' ' + pt(left) + ';' + (hang || b.labelKanan != null ? 'text-indent:-' + pt(b.labelKanan != null ? 360 : hang) + ';' : '') +
          'font-family:' + (b.font || F_BODY) + ';font-size:' + (b.sz || 12) + 'pt;line-height:' + (((b.sp || {}).line || 276) / 240 * 1.17).toFixed(2) + ';' +
          'text-align:' + ({ rata: 'justify', tengah: 'center', kanan: 'right' }[b.align] || 'left') + ';' + (b.b ? 'font-weight:bold;' : '') + (b.color ? 'color:#' + b.color + ';' : '');
        var lbl = b.label != null ? '<span style="display:inline-block;width:' + pt(hang || 360) + ';text-indent:0">' + esc(b.label) + '</span>' : b.labelKanan != null ? '<span style="display:inline-block;width:' + pt(360) + ';text-align:right;padding-right:6pt;box-sizing:border-box;text-indent:0">' + esc(b.labelKanan) + '</span>' : '';
        cur.push('<p style="' + st + '">' + lbl + (runsH(b, b) || '&nbsp;') + '</p>');
      } else if (b.t === 'T') {
        var h = '<table style="border-collapse:collapse;table-layout:fixed;margin-left:' + pt(b.indent || 0) + ';width:' + pt(b.kol.reduce(function (a, c) { return a + c; }, 0)) + ';font-family:' + (b.font || F_BODY) + ';font-size:' + (b.sz || 10) + 'pt">';
        h += '<colgroup>' + b.kol.map(function (w) { return '<col style="width:' + pt(w) + '">'; }).join('') + '</colgroup>';
        b.rows.forEach(function (row) {
          h += '<tr' + (row.h ? ' style="height:' + pt(row.h) + '"' : '') + '>';
          row.cells.forEach(function (c) {
            if (c.vmerge === 'cont') return;
            var span = c.span || 1, rs = c.vmerge === 'start' ? 2 : 1;
            var cs = b.cellSp || {}, s = 'padding:' + ((cs.before || 0) / 20) + 'pt ' + ((b.pad || 108) / 20) + 'pt ' + ((cs.after || 0) / 20) + 'pt;line-height:' + (cs.line ? (cs.line / 240 * 1.15).toFixed(2) : '1.15') + ';vertical-align:' + (c.valign === 'center' ? 'middle' : c.valign || 'top') + ';' + (b.grid ? 'border:0.5pt solid #000;' : '') +
              (c.top ? 'border-top:0.75pt solid #000;' : '') + (c.bottom ? 'border-bottom:0.75pt solid #000;' : '') + (c.fill ? 'background:#' + c.fill + ';' : '') +
              'text-align:' + ({ kanan: 'right', tengah: 'center', rata: 'justify' }[c.align] || 'left') + ';' + (c.b || row.b ? 'font-weight:bold;' : '') + ((c.color || row.color) ? 'color:#' + (c.color || row.color) + ';' : '') +
              (c.sz ? 'font-size:' + c.sz + 'pt;' : '') + (c.font ? 'font-family:' + c.font + ';' : '') + ((c.ind || {}).left ? 'padding-left:' + pt(c.ind.left + 60) + ';' : '') + 'overflow:hidden;';
            h += '<td' + (span > 1 ? ' colspan="' + span + '"' : '') + (rs > 1 ? ' rowspan="2"' : '') + ' style="' + s + '">' + (runsH(c, c) || '') + '</td>';
          });
          h += '</tr>';
        });
        cur.push(h + '</table><div style="height:' + pt(b.spAfter || 120) + '"></div>');
      } else if (b.t === 'img') {
        cur.push('<p style="text-align:center;margin:0 0 6pt"><img src="' + urlGambar(b.png) + '" style="width:' + (b.w * 0.75) + 'pt;height:' + (b.h * 0.75) + 'pt"></p>');
      }
    });
    tutup();
    tunda.forEach(function (h) { h.sect = opsi.sectAkhir || {}; });
    return halaman;
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  /** omset total per bulan = jumlah omset seluruh kapal (bila tanpa rincian kapal: _TOTAL dari master) */
  function omsetTotalTahun(d, th) {
    var op = d.operasional || {}, ok = (op.omsetKapal || {})[th] || {}, tot = ok._TOTAL || [], arr = [];
    for (var i = 0; i < 12; i++) {
      var ada = false, s = 0;
      Object.keys(ok).forEach(function (k) { if (k === '_TOTAL') return; var v = (ok[k] || [])[i]; if (v != null && v !== '') { ada = true; s += +v || 0; } });
      arr.push(ada ? s : (tot[i] == null || tot[i] === '' ? null : +tot[i]));
    }
    return arr;
  }
  function dataGrafikOmset(M, d) {
    var y = +d.cur.slice(0, 4);
    var s = [y - 1, y].map(function (th) {
      var arr = omsetTotalTahun(d, th);
      M.periode.forEach(function (p) { if (+p.slice(0, 4) === th) arr[+p.slice(5, 7) - 1] = M.nilaiLR(p, T.AKUN.PENJUALAN); });
      return { nama: String(th), data: arr.map(function (v) { return v == null || v === '' ? null : +v; }) };
    });
    return { judul: 'Perbandingan Omset', seri: s };
  }
  function dataGrafikKapal(M, d) {
    var y = +d.cur.slice(0, 4), hist = (((d.operasional || {}).omsetKapal) || {})[y] || {};
    var seri = M.kapal().map(function (k) {
      var src = hist[k] || [], arr = []; for (var i = 0; i < 12; i++) arr.push(src[i] == null || src[i] === '' ? null : +src[i]);
      M.periode.forEach(function (p) { if (+p.slice(0, 4) === y) arr[+p.slice(5, 7) - 1] = M.nilaiLR(p, T.AKUN.PENJUALAN, k); });
      return { nama: T.DEPT_SINGKAT[k] === 'S77' ? 'S777' : (T.DEPT_SINGKAT[k] || k), data: arr.map(function (v) { return v == null || v === '' ? null : +v; }) };
    });
    return { judul: 'OMZET PER KAPAL ' + y, seri: seri };
  }

  return { narasi: narasi, blok: blok, keHtml: keHtml, laporanBanding: laporanBanding, halamanRasio: halamanRasio, laporanDept: laporanDept, laporanImpor: laporanImpor, laporanAccurate: laporanAccurate, idTeks: idTeks, catatan: catatan, asdpDefault: asdpDefault, CATATAN_DEFAULT: CATATAN_DEFAULT, catatanStandar: catatanStandar, analisisAkun: analisisAkun, rekomendasi: defaultPakai, bacaLaporanAccurate: bacaLaporanAccurate, saranAlasan: saranAlasan, AKUN_HPP: AKUN_HPP, AKUN_BO: AKUN_BO, dataGrafikOmset: dataGrafikOmset, dataGrafikKapal: dataGrafikKapal, blnThn: blnThn,
    opsBanding: opsBanding, rekomendasiOps: rekomendasiOps, uobLabel: uobLabel, omsetTotalTahun: omsetTotalTahun };
});
