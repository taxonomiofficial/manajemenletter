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

  /** Saran alasan dari pola transaksi (dipakai sebagai bantuan, bukan otomatis masuk) */
  function saranAlasan(M, no, prev, cur) {
    var nrm = T.normalAkun(no) === 'K' ? 'K' : 'D';
    var acc = { kategori: nrm === 'K' ? 'pendapatan' : 'beban', periode: {} };
    [prev, cur].forEach(function (p) {
      acc.periode[p] = { tx: M.gl.filter(function (t) { return t[5] === no && t[0].slice(0, 7) === p; }).map(function (t) { return { ket: t[2], debit: t[3], kredit: t[4], tanggal: t[0] }; }) };
    });
    var drv = E.buildDrivers(acc, prev, cur);
    var tot = 0; [prev, cur].forEach(function (p) { acc.periode[p].tx.forEach(function () {}); });
    var vp = M.nilaiLR(prev, no), vc = M.nilaiLR(cur, no), d = vc - vp, sign = d >= 0 ? 1 : -1;
    var pilih = drv.filter(function (g) { return g.delta * sign > 0.5; }).slice(0, 3);
    if (!pilih.length) return '';
    return 'terdapat ' + pilih.map(function (g) {
      if (g.sifat === 'baru') return g.label + ' sebesar ' + rpPos(g.cur) + ' yang tidak ada pada bulan ' + bln(prev);
      if (g.sifat === 'tidak berulang') return 'tidak adanya lagi ' + g.label + ' (bulan ' + bln(prev) + ' ' + rpPos(g.prev) + ')';
      return (g.delta > 0 ? 'kenaikan ' : 'penurunan ') + g.label + ' dari ' + rpPos(g.prev) + ' menjadi ' + rpPos(g.cur);
    }).join(', ');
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
    var out = {};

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
      var pakai = cfg.pakai != null ? cfg.pakai : defaultPakai(r.no, r.label, a, b);
      var nama = cfg.nama || namaBiaya(r.label);
      var isBBM = r.no === T.AKUN.BBM, isOli = r.no === T.AKUN.PELUMAS;
      var rinc = cfg.rincian != null ? cfg.rincian : true;
      var kal = nama + ' pada bulan ' + CL + ' sebesar ' + rp(b) + (Math.abs(dd) < 0.5 ? ' tidak mengalami perubahan dibandingkan bulan ' + PL : ' ' + naik(dd) + ' sebesar ' + rpPos(dd) + ' dibandingkan pada bulan ' + PL + ' sebesar ' + rp(a));
      var al = bersihAlasan(cfg.alasan);
      var auto;
      if (isBBM) auto = kal + (rinc ? ' dengan rincian sebagai berikut:' : '.') + (al ? ' Hal ini disebabkan karena ' + al + '.' : '');
      else auto = kal + '.' + (al ? (/^hal ini/i.test(al) ? ' ' + al + '.' : ' Hal ini disebabkan karena ' + al + '.') : '') + (rinc ? (isOli ? ' Berikut rincian biaya:' : ' Berikut adalah rincian biayanya:') : '');
      return { key: key, no: r.no, label: r.label, nama: nama, p: a, c: b, pakai: pakai, rincian: rinc, maks: cfg.maks || 15, alasan: cfg.alasan || '', isBBM: isBBM, isOli: isOli, teks: o(key, auto), auto: auto, adaOverride: ov[key] != null && String(ov[key]).trim() !== '' };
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
    out.catatan = String(d.catatan || '').split(/\n+/).map(function (s) { return s.replace(/^[\s*•∗-]+/, '').trim(); }).filter(Boolean);
    out.rasio = R;
    return out;
  }
  function trip(t) { t = t || {}; return (+t.reg || 0) + (+t.nyisip || 0) + (+t.ekstra || 0); }

  /* ===================== Gaya dokumen ===================== */
  var F_BODY = 'Calibri', F_HEAD = 'Cambria', F_LAP = 'Arial', F_TITLE = 'Verdana';
  var MERAH = 'FF0000', NAVY = '000080', MAROON = '990000';
  var IND1 = 426, IND2 = 852, IND3 = 1278;
  var SP = { before: 0, after: 120, line: 336 };

  function par(teks, ind, opt) { return Object.assign({ t: 'P', runs: [{ teks: teks }], font: F_BODY, sz: 12, align: 'rata', ind: ind, sp: SP }, opt || {}); }
  function butir(label, teks, left, opt) { return par(teks, { left: left, hanging: 426 }, Object.assign({ label: label }, opt || {})); }
  function num(n, dec) { return T.ribuan(n, dec || 0); }
  function numP(n, dec) { return n < 0 ? '(' + T.ribuan(-n, dec || 0) + ')' : T.ribuan(n, dec || 0); }

  /* ---- tabel-tabel bagian A ---- */
  function tabelOmset(M, d) {
    var P = d.prev, C = d.cur, kapal = M.kapal();
    var head = { font: F_BODY, sz: 9, b: true, align: 'tengah', valign: 'center' };
    function h(t, o) { return Object.assign({ teks: t }, head, o || {}); }
    var rows = [
      { header: true, cells: [h('Keterangan', { vmerge: 'start' }), h('Omset', { span: 3 }), h('BBM', { span: 5 })] },
      { header: true, cells: [h('', { vmerge: 'cont' }), h(bln(P)), h(bln(C)), h('% Naik (Turun)'), h(bln(P), { span: 2 }), h(bln(C), { span: 2 }), h('% Naik (Turun)')] }
    ];
    var tot = { op: 0, oc: 0, bp: 0, bc: 0 };
    kapal.forEach(function (k) {
      var op = M.nilaiLR(P, T.AKUN.PENJUALAN, k), oc = M.nilaiLR(C, T.AKUN.PENJUALAN, k), bp = M.nilaiLR(P, T.AKUN.BBM, k), bc = M.nilaiLR(C, T.AKUN.BBM, k);
      tot.op += op; tot.oc += oc; tot.bp += bp; tot.bc += bc;
      rows.push({ cells: barisOmset(T.judulKapal(k), op, oc, bp, bc) });
    });
    rows.push({ b: true, cells: barisOmset('Total', tot.op, tot.oc, tot.bp, tot.bc) });
    return { t: 'T', kol: [1100, 1250, 1250, 700, 1250, 650, 1250, 650, 700], grid: true, font: F_BODY, sz: 9, rows: rows, indent: 0, pad: 50 };
  }
  function barisOmset(nm, op, oc, bp, bc) {
    function c(t) { return { teks: t, align: 'kanan' }; }
    return [{ teks: nm }, c(num(op)), c(num(oc)), c(T.ribuan(rel(oc, op) * 100, 1) + '%'), c(num(bp)), c(op ? T.ribuan(bp / op * 100, 2) + '%' : '-'), c(num(bc)), c(oc ? T.ribuan(bc / oc * 100, 2) + '%' : '-'), c(T.ribuan(rel(bc, bp) * 100, 1) + '%')];
  }
  function tabelTrip(M, d) {
    var P = d.prev, C = d.cur, kapal = M.kapal(), tr = (d.operasional || {}).trip || {};
    var head = { font: F_BODY, sz: 9, b: true, align: 'tengah', valign: 'center' };
    function h(t, o) { return Object.assign({ teks: t }, head, o || {}); }
    var rows = [
      { header: true, cells: [h('Keterangan', { vmerge: 'start' }), h(bln(P), { span: 4 }), h(bln(C), { span: 4 })] },
      { header: true, cells: [h('', { vmerge: 'cont' }), h('Reguler'), h('Nyisip'), h('Ekstra'), h('Total'), h('Reguler'), h('Nyisip'), h('Ekstra'), h('Total')] }
    ];
    var tot = [0, 0, 0, 0, 0, 0, 0, 0];
    function v(n) { return { teks: n ? String(n) : '', align: 'kanan' }; }
    kapal.forEach(function (k) {
      var t = tr[k] || {}, p = t.p || {}, c = t.c || {};
      var a = [+p.reg || 0, +p.nyisip || 0, +p.ekstra || 0, trip(p), +c.reg || 0, +c.nyisip || 0, +c.ekstra || 0, trip(c)];
      a.forEach(function (x, i) { tot[i] += x; });
      rows.push({ cells: [{ teks: T.judulKapal(k) }].concat(a.map(function (x, i) { var cc = v(x); if (i === 3 || i === 7) cc.b = true; return cc; })) });
    });
    rows.push({ b: true, cells: [{ teks: 'Total' }].concat(tot.map(function (x) { return { teks: x ? String(x) : '-', align: 'kanan' }; })) });
    return { t: 'T', kol: [1300, 780, 780, 780, 780, 780, 780, 780, 780], grid: true, font: F_BODY, sz: 9, rows: rows, indent: IND1, pad: 50 };
  }
  function tabelBBM(M, d) {
    var P = d.prev, C = d.cur, kapal = M.kapal(), lt = (d.operasional || {}).bbmLiter || {};
    var head = { font: F_BODY, sz: 9, b: true, align: 'tengah', valign: 'center' };
    function h(t, o) { return Object.assign({ teks: t }, head, o || {}); }
    var rows = [
      { header: true, cells: [h('Keterangan', { vmerge: 'start' }), h(bln(P), { span: 2 }), h(bln(C), { span: 2 }), h('Naik (Turun)', { span: 2 })] },
      { header: true, cells: [h('', { vmerge: 'cont' }), h('Nominal'), h('Liter'), h('Nominal'), h('Liter'), h('Nominal'), h('Liter')] }
    ];
    var tot = [0, 0, 0, 0];
    function c(t) { return { teks: t, align: 'kanan' }; }
    kapal.forEach(function (k) {
      var bp = M.nilaiLR(P, T.AKUN.BBM, k), bc = M.nilaiLR(C, T.AKUN.BBM, k), l = lt[k] || {}, lp = +l.p || 0, lc = +l.c || 0;
      tot[0] += bp; tot[1] += lp; tot[2] += bc; tot[3] += lc;
      rows.push({ cells: [{ teks: T.judulKapal(k) }, c(num(bp)), c(num(lp)), c(num(bc)), c(num(lc)), c(numP(bc - bp)), c(numP(lc - lp))] });
    });
    rows.push({ b: true, cells: [{ teks: 'Total' }, c(num(tot[0])), c(num(tot[1])), c(num(tot[2])), c(num(tot[3])), c(numP(tot[2] - tot[0])), c(numP(tot[3] - tot[1]))] });
    return { t: 'T', kol: [1300, 1350, 950, 1350, 950, 1350, 950], grid: true, font: F_BODY, sz: 9, rows: rows, indent: IND1, pad: 50 };
  }
  function tabelOli(M, d) {
    var P = d.prev, C = d.cur, kapal = M.kapal(), oli = (d.operasional || {}).oli || {};
    var head = { font: F_BODY, sz: 9, b: true, align: 'tengah' };
    var rows = [{ header: true, cells: [Object.assign({ teks: 'Keterangan', vmerge: 'start' }, head)].concat(kapal.map(function (k) { return Object.assign({ teks: T.judulKapal(k), span: 2 }, head); })) },
      { header: true, cells: [Object.assign({ teks: '', vmerge: 'cont' }, head)].concat([].concat.apply([], kapal.map(function () { return [Object.assign({ teks: 'Qty(liter)' }, head), Object.assign({ teks: 'Rp' }, head)]; }))) }];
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
    var w = Math.floor((8600 - 1400) / (kapal.length * 2));
    return { t: 'T', kol: [1400].concat(kapal.map(function () { return [Math.round(w * 0.75), Math.round(w * 1.25)]; }).reduce(function (a, b) { return a.concat(b); }, [])), grid: true, font: F_BODY, sz: 9, rows: rows, indent: IND1, pad: 50 };
  }
  function tabelRincian(M, no, p, maks, total) {
    var rows = M.rincian(p, no), tampil = rows.slice(0, maks || 15);
    var h = { font: F_LAP, sz: 8, b: true, color: NAVY, align: 'tengah', bottom: 1, bottomColor: '000000' };
    var out = [{ header: true, cells: [Object.assign({ teks: 'Date' }, h), Object.assign({ teks: 'Description' }, h), Object.assign({ teks: 'Debit Amount' }, h), Object.assign({ teks: 'Dept. No.' }, h)] },
      { cells: [{ teks: T.titik(no), b: true, span: 4 }] }];
    tampil.forEach(function (r) {
      out.push({ cells: [{ teks: T.tglPendek(r.tgl), align: 'kanan' }, { teks: r.ket.length > 60 ? r.ket.slice(0, 60) : r.ket }, { teks: T.ribuan(r.nilai, 2), align: 'kanan', color: r.nilai < 0 ? MERAH : null }, { teks: T.DEPT_SINGKAT[String(r.dept).toUpperCase()] || r.dept }] });
    });
    if (total !== false) {
      var s = rows.reduce(function (a, r) { return a + r.nilai; }, 0);
      out.push({ cells: [{ teks: rows.length > tampil.length ? '(' + tampil.length + ' dari ' + rows.length + ' transaksi)' : '', sz: 7, color: '666666' }, { teks: '' }, { teks: T.ribuan(s, 2), align: 'kanan', b: true, color: NAVY, top: 1 }, { teks: '' }] });
    }
    return { t: 'T', kol: [1250, 4400, 1500, 900], grid: false, font: F_LAP, sz: 7.5, rows: out, indent: IND2, pad: 40 };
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

  function laporanBanding(M, jenis, P, C, perusahaan) {
    var L = M.laporan(jenis, [{ p: P }, { p: C }]);
    var basis = jenis === 'LR' ? L.byLabel.map(function (b) { return b['Jumlah Pendapatan'] || 0; }) : L.byLabel.map(function (b) { return b['Jumlah Aktiva'] || 0; });
    var hdrP = jenis === 'LR' ? '01 ' + blnThn(P) + ' Ke ' + akhirBulan(P) + ' ' + blnThn(P) : blnThn(P);
    var hdrC = jenis === 'LR' ? '01 ' + blnThn(C) + ' Ke ' + akhirBulan(C) + ' ' + blnThn(C) : blnThn(C);
    var h = { font: F_LAP, sz: 8.5, b: true, color: NAVY, bottom: 1 };
    var rows = [{ header: true, cells: [Object.assign({ teks: 'Description', valign: 'bottom' }, h), Object.assign({ teks: hdrP, span: 2, align: 'tengah' }, h), { teks: '' }, Object.assign({ teks: hdrC, span: 2, align: 'tengah' }, h), Object.assign({ teks: 'Selisih', align: 'tengah', valign: 'bottom' }, h), Object.assign({ teks: '% Slsh', align: 'tengah', valign: 'bottom' }, h)] }];
    L.rows.forEach(function (r) {
      var v = r.vals, nol = Math.abs(v[0]) < 0.5 && Math.abs(v[1]) < 0.5;
      if ((r.t === 'acc' || r.t === 'sum') && nol) return;
      if (r.t === 'head' && !adaIsi(L.rows, r)) return;
      var bold = r.t !== 'acc' && r.t !== 'laba', tot = r.t === 'tot' || r.t === 'f';
      var ind = Math.max(0, (r.lv - 1)) * 160 + (r.t === 'acc' || r.t === 'laba' ? 160 : 0);
      var desc = { teks: r.label, ind: { left: ind }, b: bold };
      if (r.t === 'head') { rows.push({ cells: [desc, { teks: '' }, { teks: '' }, { teks: '' }, { teks: '' }, { teks: '' }, { teks: '' }, { teks: '' }] }); return; }
      var sel = v[1] - v[0], ps = Math.abs(v[0]) > 0.5 ? sel / Math.abs(v[0]) : (Math.abs(v[1]) > 0.5 ? (v[1] > 0 ? 1 : -1) : 0);
      rows.push({ cells: [desc, angka(v[0], { b: bold, top: tot }), persenSel(basis[0] ? v[0] / basis[0] : 0, bold), { teks: '' },
        angka(v[1], { b: bold, top: tot }), persenSel(basis[1] ? v[1] / basis[1] : 0, bold), angka(sel, { b: bold, top: tot }), { teks: T.ribuan(ps * 100, 2) + '%', align: 'kanan', b: bold }] });
    });
    var t = { t: 'T', kol: [3500, 1300, 820, 100, 1300, 820, 1250, 820], grid: false, font: F_LAP, sz: 8, rows: rows, pad: 40, cellSp: { before: 10, after: 10, line: 240 } };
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
    var h = { font: F_LAP, sz: 8.5, b: true, color: NAVY, bottom: 1, align: 'tengah' };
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
    var w = Math.floor((14200 - 3900) / (depts.length + 1));
    var t = { t: 'T', kol: [3900].concat(kol.map(function () { return w; })), grid: false, font: F_LAP, sz: 8, rows: rows, pad: 40, cellSp: { before: 10, after: 10, line: 240 } };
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

  /* ---- laporan impor Accurate ---- */
  function bacaLaporanAccurate(rows2d) {
    rows2d = (rows2d || []).map(function (r) { return (r || []).map(function (v) { return v == null ? '' : v; }); });
    var isNum = function (v) { return typeof v === 'number' || (v instanceof Date); };
    var hdr = -1;
    for (var r = 0; r < Math.min(rows2d.length, 25); r++) {
      var txt = rows2d[r].filter(function (v) { return typeof v === 'string' && v.trim(); }).length;
      var nextNum = (rows2d.slice(r + 1, r + 6)).some(function (row) { return row.some(function (v) { return typeof v === 'number'; }); });
      if (txt >= 2 && nextNum) { hdr = r; break; }
    }
    if (hdr < 0) throw new Error('Format laporan tidak dikenali (baris judul kolom tidak ditemukan).');
    var judul = rows2d.slice(0, hdr).map(function (row) { return row.filter(function (v) { return String(v).trim(); }).join(' ').trim(); }).filter(Boolean);
    var H = rows2d[hdr];
    var cols = []; H.forEach(function (v, j) { if (String(v).trim()) cols.push(j); });
    var descCol = cols[0], nextCol = cols[1] != null ? cols[1] : H.length;
    var rows = [];
    for (r = hdr + 1; r < rows2d.length; r++) {
      var row = rows2d[r];
      if (!row.some(function (v) { return String(v).trim(); })) continue;
      var lv = 0, desc = '';
      for (var j = 0; j < nextCol; j++) { var v = row[j]; if (String(v).trim() && !isNum(v)) { desc = String(v).trim(); lv = Math.max(0, j - Math.min(descCol, j)); break; } }
      var extra = [];
      for (j = j + 1; j < nextCol; j++) if (String(row[j]).trim() && !isNum(row[j])) extra.push(String(row[j]).trim());
      if (extra.length) desc = desc + '   ' + extra.join(' ');
      var cells = cols.slice(1).map(function (c) { return row[c]; });
      if (/^page \d+/i.test(desc)) continue;
      rows.push({ desc: desc, lv: lv, cells: cells });
    }
    return { judul: judul, header: cols.map(function (c) { return String(H[c]).trim(); }), rows: rows };
  }
  function laporanImpor(lap, perusahaan, judulDefault, periodeDefault, bm) {
    var j = lap.judul || [];
    var komp = j[0] || perusahaan, jd = j[1] || judulDefault, per = j[2] || periodeDefault;
    var n = lap.header.length;
    var h = { font: F_LAP, sz: 8.5, b: true, color: NAVY, bottom: 1 };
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
    return judulLap(komp, jd, per, bm).concat([{ t: 'T', kol: [3900].concat(lap.header.slice(1).map(function () { return w; })), grid: false, font: F_LAP, sz: 8, rows: rows, pad: 40, cellSp: { before: 10, after: 10, line: 240 } }]);
  }

  /* ===================== Dokumen lengkap ===================== */
  /**
   * gfx: {omset(dataTahunan) -> {png,w,h}, kapal(...)} (opsional, dari canvas di browser)
   */
  function blok(M, d, gfx) {
    var P = d.prev, C = d.cur, PL = blnThn(P), CL = blnThn(C);
    var per = d.perusahaan || 'PT. Trimitra Samudra';
    var N = narasi(M, d), B = [];
    var periodeTeks = 'Periode ' + PL + ' – ' + CL;

    // ---------- Cover ----------
    for (var i = 0; i < 14; i++) B.push({ t: 'P', runs: [{ teks: '' }], sp: { before: 0, after: 0, line: 360 } });
    ['Hasil Analisis Laporan Keuangan', periodeTeks, per].forEach(function (s) {
      B.push({ t: 'P', runs: [{ teks: s }], font: F_HEAD, sz: 14, b: true, align: 'tengah', sp: { before: 0, after: 240, line: 276 } });
    });
    B.push({ t: 'pb' });

    // ---------- Daftar isi ----------
    var bab = [{ k: 'A', judul: 'HASIL ANALISIS LAPORAN KEUANGAN PERIODE ' + PL.toUpperCase() + ' – ' + CL.toUpperCase(), satu: false }];
    if (d.impor && d.impor.akl) bab.push({ k: 'B', judul: 'LAPORAN ARUS KAS METODE LANGSUNG PER BULAN PERIODE ' + PL.toUpperCase() + ' – ' + CL.toUpperCase(), id: 'akl' });
    if (d.impor && d.impor.aktl) bab.push({ k: 'C', judul: 'LAPORAN ARUS KAS METODE TIDAK LANGSUNG PER BULAN PERIODE ' + PL.toUpperCase() + ' – ' + CL.toUpperCase(), id: 'aktl', satu: true });
    if (d.impor && d.impor.hutang) bab.push({ k: 'D', judul: 'HUTANG BEREDAR PER ' + akhirBulan(C) + ' ' + CL.toUpperCase(), id: 'hutang', satu: true });
    bab.push({ k: 'E', judul: 'ANALISIS RASIO PERIODE ' + PL.toUpperCase() + ' – ' + CL.toUpperCase(), id: 'rasio', satu: true });
    bab.push({ k: 'F', judul: 'LAPORAN LABA RUGI (PERBANDINGAN PERIODE) ' + PL.toUpperCase() + ' – ' + CL.toUpperCase(), id: 'lr' });
    bab.push({ k: 'G', judul: 'NERACA (PERBANDINGAN BULAN) PERIODE ' + PL.toUpperCase() + ' – ' + CL.toUpperCase(), id: 'nr' });
    bab.push({ k: 'H', judul: 'LABA RUGI PER DEPARTEMEN DARI 01 ' + CL.toUpperCase() + ' – ' + akhirBulan(C) + ' ' + CL.toUpperCase(), id: 'dept' });
    var huruf = 'ABCDEFGH';
    bab.forEach(function (b, i) { b.h = huruf.charAt(i); b.bm = 'bab_' + b.k; });

    B.push({ t: 'P', runs: [{ teks: 'DAFTAR ISI' }], font: F_LAP, sz: 18, b: true, align: 'tengah', sp: { before: 0, after: 360, line: 240 } });
    var hcell = { font: F_LAP, sz: 10.5, b: true, align: 'tengah', valign: 'center' };
    var toc = [{ h: 800, cells: [Object.assign({ teks: 'NO.' }, hcell), Object.assign({ teks: 'BAB PEMBAHASAN' }, hcell), Object.assign({ teks: 'HAL' }, hcell)] }, { h: 260, cells: [{ teks: '' }, { teks: '' }, { teks: '' }] }];
    bab.forEach(function (b) {
      var hal = b.satu ? [{ field: 'PAGEREF ' + b.bm + ' \\h', teks: '1' }] : [{ field: 'PAGEREF ' + b.bm + ' \\h', teks: '1' }, { teks: '-' }, { field: 'PAGEREF ' + b.bm + '_akhir \\h', teks: '1' }];
      toc.push({ h: 900, cells: [{ teks: b.h + '.', align: 'tengah', valign: 'center' }, { runs: [{ teks: b.judul + ' ' }, { tab: true }], align: 'rata', valign: 'center', sp: { before: 60, after: 60, line: 360 } }, { runs: hal, align: 'tengah', valign: 'center' }] });
    });
    B.push({ t: 'T', kol: [800, 7400, 1150], grid: true, font: F_LAP, sz: 10.5, rows: toc, pad: 90 });
    B.push({ t: 'sect', noFooter: true });

    // ---------- A. Narasi ----------
    function H1(no, teks, bm) { B.push({ t: 'P', label: no + '.', runs: [{ teks: teks }], font: F_HEAD, sz: 12, b: true, ind: { left: IND1, hanging: IND1 }, sp: { before: 240, after: 160, line: 276 }, keepNext: true, bm: bm }); }
    H1(1, 'Analisis Profitabilitas', 'bab_A');
    B.push(par('Rasio profitabilitas menunjukkan besarnya laba yang diperoleh sebuah perusahaan dalam periode tertentu. Rasio ini digunakan untuk menilai seberapa efisien pengelola perusahaan dapat mencari keuntungan atau laba untuk setiap pendapatan yang dilakukan.', { left: IND1 }));
    B.push(butir('a.', 'Pendapatan/Omset pada bulan ' + PL + ' – ' + CL + ' dapat dilihat pada tabel dan grafik sebagai berikut:', IND2, { keepNext: true }));
    B.push(tabelOmset(M, d));
    if (gfx) {
      var g1 = gfx.omset && gfx.omset(dataGrafikOmset(M, d)); if (g1) B.push({ t: 'img', png: g1.png, w: g1.w, h: g1.h });
      var g2 = gfx.kapal && gfx.kapal(dataGrafikKapal(M, d)); if (g2) B.push({ t: 'img', png: g2.png, w: g2.w, h: g2.h });
    }
    B.push(par('Selisih kenaikan/penurunan Omset per Kapal pada periode ' + PL + ' – ' + CL + ' dikarenakan jumlah trip yang dijalankan, yaitu sbb:', { left: IND2 }, { keepNext: true }));
    B.push(tabelTrip(M, d));
    N.kapal.forEach(function (k, i) { B.push(butir(roman(i + 1) + '.', k.teks, IND3)); });

    B.push(butir('b.', N.hpp.kalimat, IND2));
    var n = 0;
    N.hpp.items.filter(function (x) { return x.pakai; }).forEach(function (x) {
      n++; B.push(butir(roman(n) + '.', x.teks, IND3, { keepNext: x.rincian }));
      if (x.rincian) B.push(x.isBBM ? tabelBBM(M, d) : x.isOli ? tabelOli(M, d) : tabelRincian(M, x.no, C, x.maks));
    });
    n++; B.push(butir(roman(n) + '.', N.hpp.margin, IND3));

    B.push(butir('c.', N.bo.kalimat, IND2, { keepNext: true }));
    n = 0;
    N.bo.items.filter(function (x) { return x.pakai; }).forEach(function (x) {
      n++; B.push(butir(roman(n) + '.', x.teks, IND3, { keepNext: x.rincian }));
      if (x.rincian) B.push(tabelRincian(M, x.no, C, x.maks));
    });
    B.push(par(N.bo.margin, { left: IND2 }));
    B.push(butir('d.', N.lb, IND2));

    H1(2, 'Analisis Likuiditas');
    B.push(par(N.likIntro, { left: IND1 }));
    N.lik.forEach(function (t, i) { B.push(butir('abc'.charAt(i) + ')', t, IND2)); });
    H1(3, 'Analisis Solvabilitas');
    B.push(par(N.solIntro, { left: IND1 }));
    N.sol.forEach(function (t, i) { B.push(butir('abcd'.charAt(i) + ')', t, IND2)); });
    if (N.catatan.length) {
      H1(4, 'Catatan');
      N.catatan.forEach(function (t) { B.push(butir('∗', t, IND2, { font: F_BODY })); });
    }
    B.push({ t: 'P', runs: [{ teks: '' }], sz: 2, sp: { before: 0, after: 0, line: 240 }, bm: 'bab_A_akhir' });
    B.push({ t: 'sect', footer: true, start: 1 });

    // ---------- B–G laporan ----------
    var lap = [];
    function akhir(bm) { lap.push({ t: 'P', runs: [{ teks: '' }], sz: 2, sp: { before: 0, after: 0, line: 240 }, bm: bm + '_akhir' }); }
    function tambah(bl, bm) { if (lap.length) lap.push({ t: 'pb' }); bl[0].bm = bm; lap = lap.concat(bl); akhir(bm); }
    var periodeLap = 'Period ' + PL + ' to ' + CL;
    if (d.impor && d.impor.akl) tambah(laporanImpor(d.impor.akl, per.toUpperCase(), 'Laporan Arus Kas per Bulan (Metode Langsung)', periodeLap), 'bab_B');
    if (d.impor && d.impor.aktl) tambah(laporanImpor(d.impor.aktl, per.toUpperCase(), 'Laporan Arus Kas per Bulan (Metode Tak Langsung)', periodeLap), 'bab_C');
    if (d.impor && d.impor.hutang) tambah(laporanImpor(d.impor.hutang, per.toUpperCase(), 'Hutang Beredar', 'Per Tgl. ' + T.tglPendek(C + '-' + akhirBulan(C))), 'bab_D');
    tambah(halamanRasio(N.rasio, P, C, per), 'bab_E');
    tambah(laporanBanding(M, 'LR', P, C, per.toUpperCase()), 'bab_F');
    tambah(laporanBanding(M, 'NR', P, C, per.toUpperCase()), 'bab_G');
    B = B.concat(lap);
    B.push({ t: 'sect', footer: true, left: 850, right: 850, top: 1000, bottom: 900 });

    // ---------- H. Laba rugi per departemen (landscape) ----------
    var dl = laporanDept(M, C, per.toUpperCase());
    dl[0].bm = 'bab_H';
    B = B.concat(dl);
    B.push({ t: 'P', runs: [{ teks: '' }], sz: 2, sp: { before: 0, after: 0, line: 240 }, bm: 'bab_H_akhir' });
    return { blok: B, sectAkhir: { footer: true, orient: 'landscape', left: 1000, right: 1000, top: 1000, bottom: 900 }, narasi: N, bab: bab };
  }

  function dataGrafikOmset(M, d) {
    var y = +d.cur.slice(0, 4), hist = ((d.operasional || {}).omsetBulanan) || {};
    var s = [y - 1, y].map(function (th) {
      var src = hist[th] || [], arr = []; for (var i = 0; i < 12; i++) arr.push(src[i] == null || src[i] === '' ? null : +src[i]);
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

  return { narasi: narasi, blok: blok, bacaLaporanAccurate: bacaLaporanAccurate, saranAlasan: saranAlasan, AKUN_HPP: AKUN_HPP, AKUN_BO: AKUN_BO, dataGrafikOmset: dataGrafikOmset, dataGrafikKapal: dataGrafikKapal, blnThn: blnThn };
});
