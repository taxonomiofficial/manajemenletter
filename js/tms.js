/*
 * Mesin laporan format PT Trimitra Samudra (TMS)
 *  - Membaca General Ledger ekspor Accurate
 *  - Membaca neraca saldo awal (sheet NR kertas kerja / ekspor Neraca Accurate)
 *  - Menghitung Laba Rugi, Neraca, Rasio, Laba Rugi per Departemen
 *  - Menyusun kalimat analisis seperti sheet "Export Word"
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'), require('./tms-template.js'));
  else root.TMS = factory(root.MLEngine, root.TMS_TEMPLATE);
})(typeof self !== 'undefined' ? self : this, function (E, TPL) {
  'use strict';

  var DEPT_URUT = ['WIHAN BAHARI', 'GEMILANG 8', 'KANTOR SURABAYA', 'KANTOR LEMBAR', 'SURYA 777'];
  var DEPT_SINGKAT = { 'WIHAN BAHARI': 'WB', 'GEMILANG 8': 'G8', 'SURYA 777': 'S77', 'KANTOR SURABAYA': 'SBY', 'KANTOR LEMBAR': 'LBR' };
  var AKUN = { PENJUALAN: '41010100', BBM: '41020300', PELUMAS: '41022900' };

  function digits(s) { return String(s == null ? '' : s).replace(/\.0+$/, function (m) { return /^\d+\.0+$/.test(String(s)) ? '' : m; }).replace(/\D/g, ''); }
  function noAkun(v) {
    if (typeof v === 'number') return String(Math.round(v));
    return String(v == null ? '' : v).replace(/\D/g, '');
  }
  function titik(no) { // 41021300 -> 41.02.13.00
    return String(no).replace(/(\d{2})(?=\d)/g, '$1.');
  }
  function judulKapal(d) { return String(d).toLowerCase().replace(/\b\w/g, function (c) { return c.toUpperCase(); }); }

  /* ======================= Pembacaan file ======================= */

  function cariHeader(rows2d, wajib) {
    for (var r = 0; r < Math.min(rows2d.length, 40); r++) {
      var low = (rows2d[r] || []).map(function (c) { return String(c == null ? '' : c).toLowerCase().trim(); });
      if (wajib.every(function (w) { return low.some(function (c) { return c === w || c.indexOf(w) === 0; }); })) return r;
    }
    return -1;
  }
  function idx(header, nama) {
    var low = header.map(function (c) { return String(c == null ? '' : c).toLowerCase().trim(); });
    for (var i = 0; i < nama.length; i++) { var k = low.indexOf(nama[i]); if (k >= 0) return k; }
    for (i = 0; i < nama.length; i++) for (var j = 0; j < low.length; j++) if (low[j].indexOf(nama[i]) === 0) return j;
    return -1;
  }

  /** GL Accurate -> {baris:[[tgl,bukti,ket,debit,kredit,no,nama,dept]], periode:[...]} */
  function bacaGL(rows2d) {
    var h = cariHeader(rows2d, ['date', 'debit', 'credit', 'account no']);
    if (h < 0) h = cariHeader(rows2d, ['tanggal', 'debit', 'kredit']);
    if (h < 0) throw new Error('Kolom GL tidak dikenali. Pastikan file adalah ekspor General Ledger Accurate (ada kolom Date, Debit, Credit, Account No, Account Name, Dept. Name).');
    var H = rows2d[h];
    var c = {
      tgl: idx(H, ['date', 'tanggal']), bukti: idx(H, ['source no.', 'source no', 'no. bukti', 'no bukti']),
      ket: idx(H, ['description', 'keterangan']), d: idx(H, ['debit']), k: idx(H, ['credit', 'kredit']),
      no: idx(H, ['account no', 'no. akun', 'no akun']), nama: idx(H, ['account name', 'nama akun']), dept: idx(H, ['dept. name', 'dept name', 'departemen', 'dept'])
    };
    var out = [], per = {};
    for (var r = h + 1; r < rows2d.length; r++) {
      var x = rows2d[r] || [];
      var no = noAkun(x[c.no]);
      if (!no) continue;
      var dt = E.parseDate(x[c.tgl]);
      if (!dt) continue;
      var d = E.parseNumber(x[c.d]), k = E.parseNumber(x[c.k]);
      if (!d && !k) continue;
      var dept = c.dept >= 0 ? String(x[c.dept] == null ? '' : x[c.dept]).trim() : '';
      out.push([dt.iso, c.bukti >= 0 ? String(x[c.bukti] == null ? '' : x[c.bukti]).replace(/\.0$/, '') : '', String(x[c.ket] == null ? '' : x[c.ket]).trim(), d, k, no, String(x[c.nama] == null ? '' : x[c.nama]).trim(), dept]);
      per[dt.period] = 1;
    }
    return { baris: out, periode: Object.keys(per).sort() };
  }

  /** Neraca (sheet NR / ekspor Accurate) -> {kolom:[{i,label}], akun:{no:[nilai per kolom]}, laba:[...]} */
  function bacaNeraca(rows2d) {
    var akun = {}, laba = null, kolom = [], numCols = {};
    rows2d.forEach(function (x, r) {
      x = x || [];
      var c0 = x[0], no = (typeof c0 === 'number' || /^\s*\d[\d.]*\s*$/.test(String(c0 == null ? '' : c0))) ? noAkun(c0) : '';
      var isLaba = x.some(function (v) { return /^\s*laba tahun ini\s*$/i.test(String(v == null ? '' : v)); });
      if (!no && !isLaba) return;
      var vals = {};
      x.forEach(function (v, j) {
        if (j === 0) return;
        if (typeof v === 'string' && /^\s*\(?-?[\d.,]+\)?\s*$/.test(v) && /\d/.test(v)) v = E.parseNumber(v);
        if (typeof v === 'number') { vals[j] = v; numCols[j] = (numCols[j] || 0) + 1; }
      });
      if (isLaba) laba = vals; else akun[no] = vals;
    });
    // Kolom nilai = kolom angka yang paling banyak terisi dan berlabel bulan di baris judul
    var cand = Object.keys(numCols).map(Number).filter(function (j) { return numCols[j] >= 3; }).sort(function (a, b) { return a - b; });
    var labelOf = function (j) {
      for (var r = 0; r < Math.min(rows2d.length, 15); r++) {
        var v = (rows2d[r] || [])[j];
        if (typeof v === 'string' && /(januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember|jan|feb|mar|apr|may|jun|jul|aug|agu|sep|oct|okt|nov|dec|des)\w*\s+\d{4}/i.test(v)) return v.trim();
      }
      return null;
    };
    cand.forEach(function (j) {
      var lb = labelOf(j);
      // abaikan kolom persentase (nilai kecil semua)
      var besar = Object.keys(akun).some(function (n) { return Math.abs(akun[n][j] || 0) > 1000; });
      if (besar) kolom.push({ i: j, label: lb || ('Kolom ' + (j + 1)), periode: lb ? (E.parseDate('1 ' + lb) || {}).period : null });
    });
    var res = { kolom: kolom, akun: {}, laba: {} };
    kolom.forEach(function (k) {
      res.laba[k.i] = laba ? (laba[k.i] || 0) : 0;
    });
    Object.keys(akun).forEach(function (n) { res.akun[n] = {}; kolom.forEach(function (k) { res.akun[n][k.i] = akun[n][k.i] || 0; }); });
    return res;
  }

  /**
   * Trial Balance Accurate (kolom Account No, Account Name, Op Bal Debit/Credit, End Bal Debit/Credit).
   * Hasil: {mulai:'YYYY-MM', buka:{no: debit-kredit}, akhir:{no: debit-kredit}, nama:{no:nama}}
   */
  function bacaTB(rows2d) {
    var h = -1;
    for (var r = 0; r < Math.min(rows2d.length, 30); r++) {
      var low = (rows2d[r] || []).map(function (c) { return String(c == null ? '' : c).toLowerCase().trim(); });
      if (low.some(function (c) { return c.indexOf('op bal') === 0 || c.indexOf('saldo awal') === 0; }) && low.some(function (c) { return c.indexOf('end bal') === 0 || c.indexOf('saldo akhir') === 0; })) { h = r; break; }
    }
    if (h < 0) return null;
    var H = rows2d[h].map(function (c) { return String(c == null ? '' : c).toLowerCase().trim(); });
    function col(re) { for (var j = 0; j < H.length; j++) if (re.test(H[j])) return j; return -1; }
    var c = { obd: col(/^(op bal debit|saldo awal debit)/), obk: col(/^(op bal credit|saldo awal kredit)/), ebd: col(/^(end bal debit|saldo akhir debit)/), ebk: col(/^(end bal credit|saldo akhir kredit)/),
      nama: col(/^(account name|nama akun)/), no: col(/^(account no|no\.? akun)/) };
    var mulai = null;
    for (r = 0; r < h; r++) (rows2d[r] || []).forEach(function (v) {
      var m = String(v || '').match(/(?:from|dari)\s+(\d{1,2}\s+\w+\s+\d{4})/i);
      if (m && !mulai) { var dt = E.parseDate(m[1]); if (dt) mulai = dt.period; }
    });
    var buka = {}, akhir = {}, nama = {};
    for (r = h + 1; r < rows2d.length; r++) {
      var x = rows2d[r] || [], no = '';
      for (var j = 0; j < (c.nama > 0 ? c.nama : 6); j++) {
        var v = x[j];
        if (v !== '' && v != null && /^\s*\d[\d.]*\s*$/.test(String(v))) { no = noAkun(typeof v === 'number' ? v : String(v).replace(/\.0+$/, '')); break; }
      }
      if (!no) continue;
      buka[no] = E.parseNumber(x[c.obd]) - E.parseNumber(x[c.obk]);
      akhir[no] = E.parseNumber(x[c.ebd]) - E.parseNumber(x[c.ebk]);
      nama[no] = String(x[c.nama] == null ? '' : x[c.nama]).trim();
    }
    if (!Object.keys(buka).length) return null;
    return { mulai: mulai, buka: buka, akhir: akhir, nama: nama };
  }

  /** Saldo awal (untuk Model) dari Trial Balance: memakai saldo pembukaan bulan pertama TB */
  function saldoDariTB(tb, cadanganPeriode) {
    var LR = {}; TPL.LR.forEach(function (r) { if (r.t === 'acc') LR[r.no] = 1; });
    var mulai = tb.mulai || cadanganPeriode;
    var sa = { periode: mulai ? prevPeriod(mulai) : null, akun: {}, laba: 0, sumber: 'tb' };
    Object.keys(tb.buka).forEach(function (no) {
      var v = tb.buka[no];
      if (LR[no]) { sa.laba += -v; return; }           // akun laba rugi: saldo awal tahun berjalan = laba tahun ini
      sa.akun[no] = normalAkun(no) === 'K' ? -v : v;    // nilai tampil
    });
    if (mulai && mulai.slice(5) === '01') sa.laba = 0;
    return sa;
  }

  /** Teks tempelan dari Excel (tab-separated) -> baris sel */
  function tempel(teks) {
    var t = String(teks || '').replace(/\r/g, '');
    if (t.indexOf('\t') < 0) return E.parseCSV(t);
    return t.split('\n').filter(function (l) { return l.trim(); }).map(function (l) {
      return l.split('\t').map(function (c) { c = c.trim(); if (/^".*"$/.test(c)) c = c.slice(1, -1).replace(/""/g, '"'); return c; });
    });
  }

  /* ======================= Perhitungan ======================= */

  var NORMAL = {};
  TPL.NR.concat(TPL.LR).forEach(function (r) { if (r.t === 'acc') NORMAL[r.no] = r.n; });
  function normalAkun(no) { return NORMAL[no] || ({ '1': 'D', '2': 'K', '3': 'K', '4': /^4(1|3)01/.test(no) ? 'K' : 'D' })[String(no).charAt(0)] || 'D'; }
  function prevPeriod(p) { var y = +p.slice(0, 4), m = +p.slice(5, 7) - 1; if (m === 0) { y--; m = 12; } return y + '-' + (m < 10 ? '0' : '') + m; }

  /**
   * data: {gl:{baris}, saldoAwal:{akun:{no:nilaiTampil}, laba:nilai, periode:'YYYY-MM' (akhir bulan saldo)}}
   */
  function Model(data) {
    var gl = data.gl.baris;
    var mov = {}, movDept = {}, depts = {}, namaAkun = {};
    gl.forEach(function (t) {
      var p = t[0].slice(0, 7), no = t[5], v = t[3] - t[4], dp = String(t[7] || '').toUpperCase() || '(TANPA DEPT)';
      (mov[p] = mov[p] || {})[no] = (mov[p][no] || 0) + v;
      var md = (movDept[p] = movDept[p] || {}); (md[dp] = md[dp] || {})[no] = (md[dp][no] || 0) + v;
      depts[dp] = 1; namaAkun[no] = t[6];
    });
    this.gl = gl; this.mov = mov; this.movDept = movDept; this.namaAkun = namaAkun;
    this.periode = Object.keys(mov).sort();
    this.depts = Object.keys(depts).sort(function (a, b) {
      var ia = DEPT_URUT.indexOf(a), ib = DEPT_URUT.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || (a < b ? -1 : 1);
    });
    this.saldoAwal = data.saldoAwal || null;
    var known = {}; TPL.NR.concat(TPL.LR).forEach(function (r) { if (r.t === 'acc') known[r.no] = 1; });
    this.akunTakDikenal = Object.keys(namaAkun).filter(function (n) { return !known[n]; }).map(function (n) { return { no: n, nama: namaAkun[n] }; });
  }

  // Nilai tampil akun LR pada periode p (opsional dept)
  Model.prototype.nilaiLR = function (p, no, dept) {
    var m = dept ? ((this.movDept[p] || {})[dept] || {}) : (this.mov[p] || {});
    var v = m[no] || 0;
    return normalAkun(no) === 'K' ? -v : v;
  };
  Model.prototype.labaBersih = function (p) {
    return evalTpl(TPL.LR, (function (self) { return function (r) { return self.nilaiLR(p, r.no); }; })(this)).byLabel['LABA(RUGI) BERSIH (After Tax)'];
  };
  // Saldo neraca tampil pada akhir periode p
  Model.prototype.nilaiNR = function (p, no) {
    var sa = this.saldoAwal; if (!sa) return 0;
    var awal = sa.akun[no] || 0;
    var internal = normalAkun(no) === 'K' ? -awal : awal;
    var self = this;
    this.periode.forEach(function (q) { if (q > sa.periode && q <= p) internal += (self.mov[q] || {})[no] || 0; });
    return normalAkun(no) === 'K' ? -internal : internal;
  };
  Model.prototype.labaTahunIni = function (p) {
    var sa = this.saldoAwal; if (!sa) return 0;
    var v = sa.laba || 0, self = this;
    this.periode.forEach(function (q) {
      if (q > sa.periode && q <= p) { if (q.slice(5) === '01') v = 0; v += self.labaBersih(q); }
    });
    return v;
  };

  function evalTpl(rows, leaf) {
    var out = rows.map(function (r) { return Object.assign({}, r, { val: 0 }); });
    var byLabel = {};
    out.forEach(function (r, i) {
      if (r.t === 'acc' || r.t === 'laba') r.val = leaf(r) || 0;
    });
    out.forEach(function (r, i) {
      if (r.t === 'sum') {
        var s = 0;
        for (var j = i + 1; j < out.length && out[j].t === 'acc' && out[j].lv >= r.lv; j++) s += out[j].val;
        r.val = s;
      }
    });
    out.forEach(function (r, i) {
      if (r.t === 'tot') {
        var of = r.of.toLowerCase(), h = -1;
        for (var j = i - 1; j >= 0; j--) if ((out[j].t === 'head' || out[j].t === 'sum') && out[j].label.toLowerCase() === of && out[j].lv === r.lv) { h = j; break; }
        if (h < 0) for (j = i - 1; j >= 0; j--) if ((out[j].t === 'head' || out[j].t === 'sum') && out[j].label.toLowerCase() === of) { h = j; break; }
        var s = 0;
        for (j = h + 1; j < i; j++) if (out[j].t === 'acc' || out[j].t === 'laba') s += out[j].val;
        r.val = s; byLabel[r.label] = s;
      } else if (r.t === 'f') {
        r.val = r.f.reduce(function (s, x) { return s + (x.charAt(0) === '-' ? -1 : 1) * (byLabel[x.slice(1)] || 0); }, 0);
        byLabel[r.label] = r.val;
      } else if (r.t === 'sum' || r.t === 'head') { if (byLabel[r.label] == null) byLabel['#' + r.label] = r.val; }
    });
    return { rows: out, byLabel: byLabel };
  }

  /** Laba rugi untuk beberapa periode (kolom) -> baris dengan vals[] */
  Model.prototype.laporan = function (jenis, kolom) {
    var self = this, hasil = kolom.map(function (k) {
      return evalTpl(TPL[jenis], function (r) {
        if (jenis === 'LR') return self.nilaiLR(k.p, r.no, k.dept);
        return r.t === 'laba' ? self.labaTahunIni(k.p) : self.nilaiNR(k.p, r.no);
      });
    });
    var rows = hasil[0].rows.map(function (r, i) {
      var c = Object.assign({}, r); delete c.val;
      c.vals = hasil.map(function (h) { return h.rows[i].val; });
      return c;
    });
    return { rows: rows, byLabel: hasil.map(function (h) { return h.byLabel; }) };
  };

  Model.prototype.rasio = function (p, c) {
    var L = this.laporan('LR', [{ p: p }, { p: c }]).byLabel, N = this.laporan('NR', [{ p: p }, { p: c }]).byLabel;
    function r(i) {
      var l = L[i], n = N[i];
      var pend = l['Jumlah Pendapatan'], ta = n['Jumlah Aktiva'], eq = n['Jumlah Ekuitas'], kl = n['Jumlah Kewajiban lancar'];
      var al = n['Jumlah Aktiva Lancar'], bdm = n['#Biaya Dibayar Dimuka'] || 0, pers = n['Jumlah Persediaan'] || 0;
      function d(a, b) { return b ? a / b : 0; }
      return {
        mlk: d(l['LABA KOTOR'], pend), mlo: d(l['PENDAPATAN OPERASI'], pend), mlb: d(l['LABA(RUGI) BERSIH (After Tax)'], pend),
        tpa: d(pend, ta), roa: d(l['LABA(RUGI) BERSIH (After Tax)'], ta), roe: d(l['LABA(RUGI) BERSIH (After Tax)'], eq),
        lancar: d(al, kl), cepat: d(al - pers - bdm, kl), kas: d(n['Jumlah Kas dan Bank'], kl),
        der: d(n['Jumlah Kewajiban'], eq), ltlta: d(n['Jumlah Kewajiban jangka panjang'], ta), ltleq: d(n['Jumlah Kewajiban jangka panjang'], eq), flr: d(ta, eq),
        _: { pend: pend, ta: ta, eq: eq, kl: kl, al: al, ltl: n['Jumlah Kewajiban jangka panjang'], tl: n['Jumlah Kewajiban'], kas: n['Jumlah Kas dan Bank'],
          lk: l['LABA KOTOR'], lo: l['PENDAPATAN OPERASI'], lb: l['LABA(RUGI) BERSIH (After Tax)'], hpp: l['Jumlah Harga Pokok Penjualan'], bo: l['Jumlah Beban Operasi'] }
      };
    }
    return [r(0), r(1)];
  };

  /** Transaksi satu akun pada periode p (untuk tabel rincian) */
  Model.prototype.rincian = function (p, no) {
    var n = normalAkun(no);
    return this.gl.filter(function (t) { return t[5] === no && t[0].slice(0, 7) === p; })
      .map(function (t) { return { tgl: t[0], bukti: t[1], ket: t[2], nilai: n === 'K' ? t[4] - t[3] : t[3] - t[4], debit: t[3], kredit: t[4], dept: t[7] }; })
      .sort(function (a, b) { return b.nilai - a.nilai; });
  };

  Model.prototype.debitBulan = function (p, no) {
    return this.gl.filter(function (t) { return t[5] === no && t[0].slice(0, 7) === p; }).reduce(function (a, t) { return a + t[3]; }, 0);
  };
  /** Omset & BBM per kapal */
  Model.prototype.kapal = function () {
    var self = this, set = {};
    this.periode.forEach(function (p) { Object.keys(self.movDept[p] || {}).forEach(function (d) { if (((self.movDept[p][d] || {})[AKUN.PENJUALAN] || 0) !== 0) set[d] = 1; }); });
    return this.depts.filter(function (d) { return set[d]; });
  };

  /* ======================= Format angka ======================= */
  function ribuan(n, dec) {
    var neg = n < 0; n = Math.abs(n);
    var s = dec ? n.toFixed(dec) : String(Math.round(n));
    var parts = s.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (neg ? '-' : '') + parts.join(',');
  }
  /** Rp 1,3 M / Rp 187 juta / Rp 502 ribu (gaya kertas kerja) */
  function rpSingkat(n) {
    var a = Math.abs(n), s;
    if (a >= 1e9) { s = (Math.round(a / 1e8) / 10).toString().replace('.', ',') + ' M'; }
    else if (a >= 1e6) { s = Math.round(a / 1e6) + ' juta'; if (s === '1000 juta') s = '1 M'; }
    else if (a >= 1e3) { s = Math.round(a / 1e3) + ' ribu'; if (s === '1000 ribu') s = '1 juta'; }
    else s = String(Math.round(a));
    return 'Rp ' + s;
  }
  function persen(x, dec) { return ribuan(x * 100, dec == null ? 2 : dec) + '%'; }
  function tglPendek(iso) { var p = iso.split('-'); return p[2] + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'][+p[1] - 1] + ' ' + p[0]; }

  return {
    TPL: TPL, AKUN: AKUN, DEPT_SINGKAT: DEPT_SINGKAT, bacaGL: bacaGL, bacaNeraca: bacaNeraca, bacaTB: bacaTB, saldoDariTB: saldoDariTB, tempel: tempel, Model: Model, evalTpl: evalTpl,
    normalAkun: normalAkun, prevPeriod: prevPeriod, titik: titik, judulKapal: judulKapal,
    ribuan: ribuan, rpSingkat: rpSingkat, persen: persen, tglPendek: tglPendek, digits: digits
  };
});
