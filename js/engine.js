/*
 * Mesin Analisis Management Letter
 * --------------------------------
 * Membaca baris jurnal, menjumlahkan per akun per bulan, memilih akun yang
 * layak dibahas (naik/turun material), lalu menyusun alasan berdasarkan
 * keterangan transaksi yang mendorong perubahan.
 *
 * Berjalan di browser (window.MLEngine) maupun Node.js (require).
 * Tidak ada data yang dikirim ke server mana pun.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MLEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ------------------------------------------------------------------ */
  /* 1. Pemetaan kolom                                                   */
  /* ------------------------------------------------------------------ */

  var FIELDS = [
    { key: 'tanggal', label: 'Tanggal', wajib: true,
      sinonim: ['tanggal', 'tgl', 'date', 'tanggal transaksi', 'tgl transaksi', 'tanggal jurnal', 'tgl jurnal', 'posting date', 'tanggal bukti', 'tgl bukti'] },
    { key: 'bukti', label: 'No. Bukti', wajib: false,
      sinonim: ['no bukti', 'nomor bukti', 'no. bukti', 'bukti', 'no jurnal', 'nomor jurnal', 'no voucher', 'voucher', 'no ref', 'ref', 'referensi', 'journal no', 'no transaksi', 'nomor transaksi'] },
    { key: 'kode', label: 'Kode Akun', wajib: false,
      sinonim: ['kode akun', 'no akun', 'nomor akun', 'no. akun', 'kode perkiraan', 'no perkiraan', 'nomor perkiraan', 'kode rekening', 'no rekening', 'account code', 'account no', 'kode coa', 'coa', 'kode'] },
    { key: 'akun', label: 'Nama Akun', wajib: true,
      sinonim: ['nama akun', 'akun', 'nama perkiraan', 'perkiraan', 'nama rekening', 'rekening', 'account name', 'account', 'nama coa'] },
    { key: 'ket', label: 'Keterangan', wajib: false,
      sinonim: ['keterangan', 'uraian', 'deskripsi', 'description', 'memo', 'narasi', 'remark', 'remarks', 'ket', 'keterangan transaksi'] },
    { key: 'debit', label: 'Debit', wajib: false,
      sinonim: ['debit', 'debet', 'dr', 'mutasi debit', 'mutasi debet', 'jumlah debit', 'jumlah debet', 'debit (rp)', 'debet (rp)'] },
    { key: 'kredit', label: 'Kredit', wajib: false,
      sinonim: ['kredit', 'credit', 'cr', 'mutasi kredit', 'jumlah kredit', 'kredit (rp)'] },
    { key: 'jumlah', label: 'Jumlah (jika tanpa kolom Debit/Kredit)', wajib: false,
      sinonim: ['jumlah', 'nominal', 'amount', 'nilai', 'jumlah (rp)', 'nilai (rp)'] },
    { key: 'dk', label: 'Posisi D/K (jika memakai kolom Jumlah)', wajib: false,
      sinonim: ['d/k', 'dk', 'd/c', 'dr/cr', 'posisi', 'saldo normal', 'tipe'] }
  ];

  function normHeader(h) {
    return String(h == null ? '' : h).toLowerCase().replace(/[^a-z0-9/() ]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  /** Menebak kolom mana yang berisi tanggal, akun, debit, dst. */
  function detectColumns(headers) {
    var mapping = {};
    var used = {};
    var normed = headers.map(normHeader);
    // Tahap 1: cocok persis; Tahap 2: header mengandung sinonim (sinonim >= 3 huruf)
    [true, false].forEach(function (exact) {
      FIELDS.forEach(function (f) {
        if (mapping[f.key] != null) return;
        for (var s = 0; s < f.sinonim.length; s++) {
          var syn = f.sinonim[s];
          for (var i = 0; i < normed.length; i++) {
            if (used[i] || !normed[i]) continue;
            var hit = exact ? normed[i] === syn
              : (syn.length >= 3 && (' ' + normed[i] + ' ').indexOf(' ' + syn + ' ') >= 0);
            if (hit) { mapping[f.key] = i; used[i] = true; return; }
          }
        }
      });
    });
    return mapping;
  }

  /** Mencari baris judul kolom (file Excel sering punya judul laporan di atasnya). */
  function findHeaderRow(rows2d) {
    var best = 0, bestScore = -1;
    var limit = Math.min(rows2d.length, 30);
    for (var r = 0; r < limit; r++) {
      var m = detectColumns(rows2d[r] || []);
      var score = Object.keys(m).length;
      if (m.akun != null) score += 1;
      if (m.debit != null || m.jumlah != null) score += 1;
      if (score > bestScore) { bestScore = score; best = r; }
    }
    return best;
  }

  /* ------------------------------------------------------------------ */
  /* 2. Angka & tanggal                                                  */
  /* ------------------------------------------------------------------ */

  function parseNumber(v) {
    if (v == null || v === '') return 0;
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    var s = String(v).trim();
    if (!s || s === '-' || s === '–') return 0;
    var neg = false;
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    s = s.replace(/rp\.?/ig, '').replace(/idr/ig, '').replace(/\s/g, '');
    if (s.charAt(0) === '-') { neg = !neg; s = s.slice(1); }
    if (s.slice(-1) === '-') { neg = !neg; s = s.slice(0, -1); }
    var lastDot = s.lastIndexOf('.'), lastComma = s.lastIndexOf(',');
    if (lastDot >= 0 && lastComma >= 0) {
      if (lastComma > lastDot) s = s.replace(/\./g, '').replace(',', '.');
      else s = s.replace(/,/g, '');
    } else if (lastComma >= 0) {
      s = /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
    } else if (lastDot >= 0) {
      if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    }
    var n = parseFloat(s.replace(/[^0-9.]/g, ''));
    if (!isFinite(n)) return 0;
    return neg ? -n : n;
  }

  var BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  var BULAN_SINGKAT = {
    jan: 1, januari: 1, january: 1, feb: 2, februari: 2, february: 2, peb: 2, mar: 3, maret: 3, march: 3,
    apr: 4, april: 4, mei: 5, may: 5, jun: 6, juni: 6, june: 6, jul: 7, juli: 7, july: 7,
    agu: 8, agt: 8, ags: 8, agustus: 8, aug: 8, august: 8, sep: 9, sept: 9, september: 9,
    okt: 10, oct: 10, oktober: 10, october: 10, nov: 11, nop: 11, november: 11, nopember: 11,
    des: 12, dec: 12, desember: 12, december: 12
  };

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function mk(y, m, d) {
    if (!(y > 1900 && y < 2200 && m >= 1 && m <= 12)) return null;
    return { y: y, m: m, d: d || 1, period: y + '-' + pad2(m), iso: y + '-' + pad2(m) + '-' + pad2(d || 1) };
  }

  /** Mengembalikan {y, m, d, period:'YYYY-MM', iso} atau null. Format Indonesia: hari dulu. */
  function parseDate(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date && !isNaN(v)) {
      var t = new Date(v.getTime() + 12 * 3600 * 1000); // hindari geser hari karena zona waktu
      return mk(t.getFullYear(), t.getMonth() + 1, t.getDate());
    }
    if (typeof v === 'number') {
      if (v > 20000 && v < 80000) { // nomor seri tanggal Excel
        var dt = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
        return mk(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
      }
      return null;
    }
    var s = String(v).trim().toLowerCase();
    var m;
    if ((m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/))) return mk(+m[1], +m[2], +m[3]);
    if ((m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})/))) {
      var y = +m[3]; if (y < 100) y += 2000;
      var a = +m[1], b = +m[2];
      if (a > 12 && b <= 12) return mk(y, b, a);
      if (b > 12 && a <= 12) return mk(y, a, b); // format bulan/hari
      return mk(y, b, a);
    }
    if ((m = s.match(/^(\d{1,2})[\s\-\/.]+([a-z]+)[\s\-\/.,]+(\d{2,4})/))) {
      var mo = BULAN_SINGKAT[m[2]]; var yy = +m[3]; if (yy < 100) yy += 2000;
      if (mo) return mk(yy, mo, +m[1]);
    }
    if ((m = s.match(/^([a-z]+)[\s\-\/.,]+(\d{4})$/))) {
      var mo2 = BULAN_SINGKAT[m[1]]; if (mo2) return mk(+m[2], mo2, 1);
    }
    if (/^\d{5}(\.\d+)?$/.test(s)) return parseDate(parseFloat(s));
    return null;
  }

  function periodLabel(p) {
    if (!p) return '';
    var parts = p.split('-');
    return BULAN[+parts[1] - 1] + ' ' + parts[0];
  }

  /* ------------------------------------------------------------------ */
  /* 3. CSV sederhana (agar CSV tetap bisa dibaca tanpa pustaka luar)    */
  /* ------------------------------------------------------------------ */

  function parseCSV(text) {
    text = String(text).replace(/^﻿/, '');
    var firstLine = text.split(/\r?\n/)[0] || '';
    var delim = [';', ',', '\t', '|'].reduce(function (best, d) {
      return firstLine.split(d).length > firstLine.split(best).length ? d : best;
    }, ',');
    var rows = [], row = [], field = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var c = text.charAt(i);
      if (q) {
        if (c === '"') { if (text.charAt(i + 1) === '"') { field += '"'; i++; } else q = false; }
        else field += c;
      } else if (c === '"') q = true;
      else if (c === delim) { row.push(field); field = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text.charAt(i + 1) === '\n') i++;
        row.push(field); rows.push(row); row = []; field = '';
      } else field += c;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (x) { return String(x).trim() !== ''; }); });
  }

  /* ------------------------------------------------------------------ */
  /* 4. Normalisasi jurnal                                               */
  /* ------------------------------------------------------------------ */

  /**
   * rows2d: array baris (array sel) TANPA baris judul.
   * mapping: {tanggal: idx, akun: idx, ...}
   * Hasil: {transaksi: [...], dilewati: n, tanpaTanggal: n}
   */
  function normalizeRows(rows2d, mapping, sumber) {
    var out = [], skipped = 0, noDate = 0;
    var lastDate = null, lastBukti = '';
    function cell(r, k) { return mapping[k] == null ? '' : r[mapping[k]]; }
    rows2d.forEach(function (r) {
      var d = parseDate(cell(r, 'tanggal'));
      var bukti = String(cell(r, 'bukti') == null ? '' : cell(r, 'bukti')).trim();
      var tglKosong = !String(cell(r, 'tanggal') == null ? '' : cell(r, 'tanggal')).trim();
      if (d) { lastDate = d; } else if (lastDate && tglKosong) { d = lastDate; }
      if (bukti) lastBukti = bukti; else if (tglKosong) bukti = lastBukti;
      var kode = String(cell(r, 'kode') == null ? '' : cell(r, 'kode')).trim();
      var akun = String(cell(r, 'akun') == null ? '' : cell(r, 'akun')).trim();
      var ket = String(cell(r, 'ket') == null ? '' : cell(r, 'ket')).trim();
      var debit = 0, kredit = 0;
      if (mapping.debit != null || mapping.kredit != null) {
        debit = parseNumber(cell(r, 'debit'));
        kredit = parseNumber(cell(r, 'kredit'));
      } else if (mapping.jumlah != null) {
        var j = parseNumber(cell(r, 'jumlah'));
        var dk = String(cell(r, 'dk') || '').trim().toLowerCase();
        if (dk) { if (dk.charAt(0) === 'd') debit = j; else kredit = j; }
        else if (j >= 0) debit = j; else kredit = -j;
      }
      if (debit < 0) { kredit -= debit; debit = 0; }
      if (kredit < 0) { debit -= kredit; kredit = 0; }
      if (!akun && kode) akun = kode;
      if (!akun || (debit === 0 && kredit === 0) || /^(sub ?)?total\b|^jumlah\b|^grand total/.test(akun.toLowerCase())) { skipped++; return; }
      if (!d) { noDate++; return; }
      out.push({
        tanggal: d.iso, periode: d.period, bukti: bukti, kode: kode, akun: akun,
        ket: ket, debit: debit, kredit: kredit, sumber: sumber || ''
      });
    });
    return { transaksi: out, dilewati: skipped, tanpaTanggal: noDate };
  }

  /* ------------------------------------------------------------------ */
  /* 5. Klasifikasi akun                                                 */
  /* ------------------------------------------------------------------ */

  var KATEGORI = {
    aset: { label: 'Aset', normal: 'D', lr: false },
    kewajiban: { label: 'Kewajiban', normal: 'K', lr: false },
    ekuitas: { label: 'Ekuitas', normal: 'K', lr: false },
    pendapatan: { label: 'Pendapatan', normal: 'K', lr: true },
    beban: { label: 'Beban', normal: 'D', lr: true },
    lainnya: { label: 'Lainnya', normal: 'D', lr: false }
  };

  function classifyAccount(kode, nama) {
    var n = (' ' + String(nama || '').toLowerCase() + ' ');
    if (/^ (beban|biaya) /.test(n)) return 'beban';
    if (/akumulasi|cadangan kerugian|penyisihan piutang/.test(n)) return 'aset';
    if (/\b(beban|biaya|expense|hpp|harga pokok|rugi|gaji|upah|honor|penyusutan|amortisasi|sewa dibayar)\b/.test(n) && !/dibayar di ?muka|yang masih harus|ymh|terutang|accrued/.test(n)) return 'beban';
    if (/\b(pendapatan|penjualan|revenue|income|laba selisih|keuntungan)\b/.test(n) && !/diterima di ?muka|ditangguhkan/.test(n)) return 'pendapatan';
    if (/\b(utang|hutang|kewajiban|liabilitas|payable|diterima di ?muka|yang masih harus dibayar|ymh)\b/.test(n)) return 'kewajiban';
    if (/\b(modal|ekuitas|laba ditahan|saldo laba|prive|dividen|agio)\b/.test(n)) return 'ekuitas';
    if (/\b(kas|bank|piutang|persediaan|aset|aktiva|uang muka|dibayar di ?muka|investasi|deposito|tanah|gedung|bangunan|kendaraan|peralatan|mesin|kapal|inventaris|ppn masukan|pajak dibayar)\b/.test(n)) return 'aset';
    var k = String(kode || '').replace(/[^0-9]/g, '').charAt(0);
    return { '1': 'aset', '2': 'kewajiban', '3': 'ekuitas', '4': 'pendapatan', '5': 'beban', '6': 'beban', '7': 'pendapatan', '8': 'beban', '9': 'beban' }[k] || 'lainnya';
  }

  /* ------------------------------------------------------------------ */
  /* 6. Agregasi                                                         */
  /* ------------------------------------------------------------------ */

  function accountKey(t) { return (t.kode ? t.kode + '|' : '') + t.akun.toLowerCase(); }

  function signed(t, normal) { return normal === 'K' ? t.kredit - t.debit : t.debit - t.kredit; }

  function aggregate(trans, overrides) {
    overrides = overrides || {};
    var map = {};
    trans.forEach(function (t) {
      var key = accountKey(t);
      var a = map[key];
      if (!a) {
        var kat = overrides[key] || classifyAccount(t.kode, t.akun);
        a = map[key] = { key: key, kode: t.kode, nama: t.akun, kategori: kat, periode: {} };
      }
      var p = a.periode[t.periode] || (a.periode[t.periode] = { nilai: 0, debit: 0, kredit: 0, jumlahTx: 0, tx: [] });
      p.debit += t.debit; p.kredit += t.kredit; p.jumlahTx++;
      p.nilai += signed(t, KATEGORI[a.kategori].normal);
      p.tx.push(t);
    });
    return map;
  }

  function listPeriods(trans) {
    var s = {};
    trans.forEach(function (t) { s[t.periode] = (s[t.periode] || 0) + 1; });
    return Object.keys(s).sort();
  }

  /* ------------------------------------------------------------------ */
  /* 7. Pendorong perubahan (alasan)                                     */
  /* ------------------------------------------------------------------ */

  var STOP = ['no', 'nomor', 'tgl', 'tanggal', 'bulan', 'periode', 'an', 'a/n', 'atas', 'nama', 'untuk', 'dan', 'yang', 'di', 'ke', 'dari', 'the', 'of', 'for', 'tahun', 'bln', 'thn', 'inv', 'invoice', 'faktur', 'kwitansi', 'kw', 'via', 'ref', 'tf', 'trf'];
  var BULAN_KATA = Object.keys(BULAN_SINGKAT);
  var PENYESUAIAN = /koreksi|reklas|reklasifikasi|penyesuaian|adjust|ajp|jurnal balik|reversal|akrual|accrual|pencadangan|cadangan|penyusutan|amortisasi|alokasi/i;

  /** Menyamakan keterangan yang mirip, mis. "Perbaikan mesin KM Bahari Inv 0231" -> "perbaikan mesin km bahari". */
  function groupKey(ket) {
    var words = String(ket || '').toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(function (w) {
        return w && !/\d/.test(w) && w.length > 1 && STOP.indexOf(w) < 0 && BULAN_KATA.indexOf(w) < 0;
      });
    return words.slice(0, 5).join(' ') || '(tanpa keterangan)';
  }

  function shortText(s, n) {
    s = String(s || '').replace(/\s+/g, ' ').trim();
    return s.length > n ? s.slice(0, n - 1).trim() + '…' : s;
  }

  function buildDrivers(account, prev, cur) {
    var normal = KATEGORI[account.kategori].normal;
    var groups = {};
    function add(tx, which) {
      var k = groupKey(tx.ket);
      var g = groups[k] || (groups[k] = { key: k, label: '', labelNilai: -1, prev: 0, cur: 0, nPrev: 0, nCur: 0 });
      var v = signed(tx, normal);
      g[which] += v;
      if (which === 'prev') g.nPrev++; else g.nCur++;
      // Label: keterangan asli dari transaksi terbesar pada kelompok ini
      if (Math.abs(v) > g.labelNilai) { g.labelNilai = Math.abs(v); g.label = shortText(tx.ket || '(tanpa keterangan)', 90); }
    }
    var pp = account.periode[prev], cp = account.periode[cur];
    (pp ? pp.tx : []).forEach(function (t) { add(t, 'prev'); });
    (cp ? cp.tx : []).forEach(function (t) { add(t, 'cur'); });
    return Object.keys(groups).map(function (k) {
      var g = groups[k];
      g.delta = g.cur - g.prev;
      g.sifat = Math.abs(g.prev) < 0.5 && Math.abs(g.cur) >= 0.5 ? 'baru'
        : Math.abs(g.cur) < 0.5 && Math.abs(g.prev) >= 0.5 ? 'tidak berulang'
        : g.delta > 0 ? 'naik' : g.delta < 0 ? 'turun' : 'tetap';
      g.penyesuaian = PENYESUAIAN.test(g.label) || PENYESUAIAN.test(g.key);
      delete g.labelNilai;
      return g;
    }).sort(function (a, b) { return Math.abs(b.delta) - Math.abs(a.delta); });
  }

  /* ------------------------------------------------------------------ */
  /* 8. Analisis utama                                                   */
  /* ------------------------------------------------------------------ */

  function niceRound(x) {
    if (x <= 0) return 0;
    var p = Math.pow(10, Math.floor(Math.log10(x)));
    var f = x / p;
    return (f < 1.5 ? 1 : f < 3.5 ? 2.5 : f < 7.5 ? 5 : 10) * p;
  }

  /** Materialitas otomatis: 1% dari total nilai akun dalam cakupan pada periode berjalan. */
  function suggestMateriality(accMap, cur, cakupan) {
    var total = 0;
    Object.keys(accMap).forEach(function (k) {
      var a = accMap[k];
      if (cakupan === 'lr' && !KATEGORI[a.kategori].lr) return;
      var p = a.periode[cur];
      if (p) total += Math.abs(p.nilai);
    });
    return niceRound(total * 0.01);
  }

  /**
   * opsi: {prev, cur, minNominal, minPersen, maksAkun, cakupan: 'lr'|'semua'}
   */
  function analyze(accMap, opsi) {
    var prev = opsi.prev, cur = opsi.cur;
    var rows = [];
    Object.keys(accMap).forEach(function (k) {
      var a = accMap[k];
      if (opsi.cakupan === 'lr' && !KATEGORI[a.kategori].lr) return;
      var pv = a.periode[prev] ? a.periode[prev].nilai : 0;
      var cv = a.periode[cur] ? a.periode[cur].nilai : 0;
      if (Math.abs(pv) < 0.5 && Math.abs(cv) < 0.5) return;
      var delta = cv - pv;
      var pct = Math.abs(pv) >= 0.5 ? delta / Math.abs(pv) * 100 : null;
      var status = Math.abs(pv) < 0.5 ? 'baru' : Math.abs(cv) < 0.5 ? 'nihil' : '';
      // Lolos jika selisih >= materialitas DAN persentase >= batas;
      // selisih yang sangat besar (>= 2x materialitas) tetap dibahas walau persentasenya kecil.
      var minN = opsi.minNominal || 0;
      var lolos = Math.abs(delta) >= minN &&
        (pct === null || Math.abs(pct) >= (opsi.minPersen || 0) || (minN > 0 && Math.abs(delta) >= 2 * minN));
      rows.push({
        akun: a, prev: pv, cur: cv, delta: delta, persen: pct,
        arah: delta > 0 ? 'naik' : delta < 0 ? 'turun' : 'tetap',
        status: status, lolos: lolos,
        nPrev: a.periode[prev] ? a.periode[prev].jumlahTx : 0,
        nCur: a.periode[cur] ? a.periode[cur].jumlahTx : 0
      });
    });
    rows.sort(function (x, y) { return Math.abs(y.delta) - Math.abs(x.delta); });
    var dipilih = 0;
    rows.forEach(function (r) {
      r.dibahas = r.lolos && dipilih < (opsi.maksAkun || 10);
      if (r.dibahas) dipilih++;
    });
    return rows;
  }

  /** Ringkasan laba rugi kedua periode. */
  function summary(accMap, prev, cur) {
    var s = { pendapatan: [0, 0], beban: [0, 0] };
    Object.keys(accMap).forEach(function (k) {
      var a = accMap[k];
      if (a.kategori !== 'pendapatan' && a.kategori !== 'beban') return;
      s[a.kategori][0] += a.periode[prev] ? a.periode[prev].nilai : 0;
      s[a.kategori][1] += a.periode[cur] ? a.periode[cur].nilai : 0;
    });
    s.laba = [s.pendapatan[0] - s.beban[0], s.pendapatan[1] - s.beban[1]];
    return s;
  }

  /* ------------------------------------------------------------------ */
  /* 9. Narasi                                                           */
  /* ------------------------------------------------------------------ */

  function rp(n) {
    var v = Math.round(Math.abs(n));
    var s = v.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (n < -0.5 ? '(Rp ' + s + ')' : 'Rp ' + s);
  }
  function pctText(p) {
    if (p == null) return '-';
    return (Math.round(Math.abs(p) * 10) / 10).toString().replace('.', ',') + '%';
  }

  function namaAkun(a) { return a.nama; }

  function rekomendasi(row) {
    var kat = row.akun.kategori, arah = row.arah;
    if (kat === 'beban' && arah === 'naik') return 'Kami menyarankan manajemen menelaah kewajaran kenaikan ini, memastikan setiap pengeluaran didukung dokumen dan persetujuan yang memadai, serta menilai apakah kenaikan bersifat berulang atau insidental agar dapat diperhitungkan dalam anggaran periode berikutnya.';
    if (kat === 'beban' && arah === 'turun') return 'Manajemen perlu memastikan penurunan ini mencerminkan efisiensi yang sebenarnya, bukan karena biaya yang belum dicatat pada periode berjalan (cut-off) atau tagihan yang tertunda.';
    if (kat === 'pendapatan' && arah === 'naik') return 'Kami menyarankan manajemen memastikan pendapatan diakui pada periode yang tepat dan didukung dokumen penagihan, serta menjaga faktor-faktor pendorong kenaikan agar berkelanjutan.';
    if (kat === 'pendapatan' && arah === 'turun') return 'Manajemen perlu mengidentifikasi penyebab utama penurunan pendapatan dan menyiapkan langkah perbaikan, termasuk memastikan tidak ada pendapatan yang belum ditagih atau belum dicatat.';
    if (kat === 'aset') return 'Manajemen perlu memastikan mutasi akun ini didukung dokumen sumber yang memadai dan direkonsiliasi secara berkala dengan saldo pendukung (rekening koran, kartu piutang, kartu persediaan, atau daftar aset).';
    if (kat === 'kewajiban') return 'Manajemen perlu memastikan mutasi kewajiban ini sesuai dengan dokumen tagihan dan jadwal pembayaran, serta direkonsiliasi dengan konfirmasi pihak ketiga secara berkala.';
    return 'Manajemen perlu menelaah mutasi akun ini dan memastikan pencatatannya didukung dokumen yang memadai.';
  }

  /**
   * Menyusun paragraf pembahasan untuk satu akun.
   * Hasil: {pembuka, alasan: [kalimat], catatan: [kalimat], rekomendasi, drivers}
   */
  function narrate(row, accMap, prev, cur) {
    var a = row.akun;
    var P = periodLabel(prev), C = periodLabel(cur);
    var nama = namaAkun(a);
    var drivers = buildDrivers(a, prev, cur);
    var pembuka;
    var mutasi = KATEGORI[a.kategori].lr ? '' : 'mutasi bersih ';
    if (row.status === 'baru') {
      pembuka = nama + ' pada ' + C + ' tercatat ' + mutasi + 'sebesar ' + rp(row.cur) + ', sedangkan pada ' + P + ' tidak terdapat transaksi pada akun ini.';
    } else if (row.status === 'nihil') {
      pembuka = 'Pada ' + C + ' tidak terdapat transaksi pada akun ' + nama + ', sedangkan pada ' + P + ' tercatat ' + mutasi + 'sebesar ' + rp(row.prev) + '.';
    } else {
      pembuka = nama + ' pada ' + C + ' tercatat ' + mutasi + 'sebesar ' + rp(row.cur) + ', ' +
        (row.arah === 'naik' ? 'naik' : 'turun') + ' sebesar ' + rp(Math.abs(row.delta)) + ' (' + pctText(row.persen) + ') dibandingkan ' + P + ' sebesar ' + rp(row.prev) + '.';
    }

    // Pendorong searah perubahan: ambil sampai menjelaskan ±80% perubahan, maks. 3
    var sign = row.delta >= 0 ? 1 : -1;
    var searah = drivers.filter(function (g) { return g.delta * sign > 0.5; });
    var terpilih = [], kumulatif = 0, target = Math.abs(row.delta) * 0.8;
    for (var i = 0; i < searah.length && terpilih.length < 3; i++) {
      terpilih.push(searah[i]); kumulatif += Math.abs(searah[i].delta);
      if (kumulatif >= target) break;
    }
    var alasan = terpilih.map(function (g) {
      var lbl = '"' + g.label + '"';
      if (g.sifat === 'baru') return 'adanya transaksi ' + lbl + ' sebesar ' + rp(g.cur) + ' (' + g.nCur + ' transaksi) yang tidak terjadi pada ' + P;
      if (g.sifat === 'tidak berulang') return 'tidak adanya lagi transaksi ' + lbl + ' yang pada ' + P + ' tercatat sebesar ' + rp(g.prev);
      if (g.sifat === 'naik') return 'meningkatnya transaksi ' + lbl + ' dari ' + rp(g.prev) + ' menjadi ' + rp(g.cur) + '';
      return 'menurunnya transaksi ' + lbl + ' dari ' + rp(g.prev) + ' menjadi ' + rp(g.cur);
    });
    var porsi = Math.abs(row.delta) > 0 ? Math.min(100, Math.round(kumulatif / Math.abs(row.delta) * 100)) : 0;

    var catatan = [];
    var lawan = drivers.filter(function (g) { return g.delta * sign < -0.5 && Math.abs(g.delta) >= Math.abs(row.delta) * 0.25; })[0];
    if (lawan) {
      catatan.push((row.arah === 'naik' ? 'Kenaikan' : 'Penurunan') + ' tersebut sebagian diimbangi oleh ' +
        (lawan.delta < 0 ? 'berkurangnya' : 'bertambahnya') + ' transaksi "' + lawan.label + '" sebesar ' + rp(Math.abs(lawan.delta)) + '.');
    }
    if (row.nPrev !== row.nCur && row.status === '') {
      catatan.push('Jumlah transaksi ' + (row.nCur > row.nPrev ? 'meningkat' : 'menurun') + ' dari ' + row.nPrev + ' menjadi ' + row.nCur + ' transaksi.');
    }
    var cp = a.periode[cur];
    if (cp && row.delta > 0) {
      var normal = KATEGORI[a.kategori].normal;
      var terbesar = cp.tx.slice().sort(function (x, y) { return signed(y, normal) - signed(x, normal); })[0];
      // Hanya ditandai bila tidak biasa: kelompoknya baru, atau nilainya > 1,5x rata-rata transaksi bulan lalu
      var pp2 = a.periode[prev];
      var rata = pp2 && pp2.jumlahTx ? Math.abs(pp2.nilai) / pp2.jumlahTx : 0;
      var grpT = terbesar ? drivers.filter(function (g) { return g.key === groupKey(terbesar.ket); })[0] : null;
      var tidakBiasa = terbesar && ((grpT && grpT.sifat === 'baru' && !grpT.penyesuaian) || (rata > 0 && signed(terbesar, normal) > rata * 1.5));
      if (terbesar && tidakBiasa && signed(terbesar, normal) >= Math.abs(row.delta) * 0.5) {
        catatan.push('Terdapat satu transaksi signifikan' + (terbesar.bukti ? ' dengan No. Bukti ' + terbesar.bukti : '') +
          ' tanggal ' + formatTanggal(terbesar.tanggal) + ' sebesar ' + rp(signed(terbesar, normal)) +
          (terbesar.ket ? ' ("' + shortText(terbesar.ket, 80) + '")' : '') + ' yang perlu dipastikan kewajaran dan dokumen pendukungnya.');
      }
    }
    var adj = drivers.filter(function (g) { return g.penyesuaian && Math.abs(g.cur) >= Math.abs(row.delta) * 0.1 && Math.abs(g.cur) > 0.5; })[0];
    if (adj) {
      catatan.push('Perubahan ini juga dipengaruhi jurnal penyesuaian/koreksi "' + adj.label + '" sebesar ' + rp(adj.cur) + ' pada ' + C + '.');
    }

    return {
      pembuka: pembuka,
      kalimatAlasan: alasan.length
        ? (row.arah === 'naik' ? 'Kenaikan' : 'Penurunan') + ' tersebut terutama disebabkan oleh' + (porsi >= 50 && porsi < 100 ? ' (menjelaskan sekitar ' + porsi + '% dari perubahan)' : '') + ':'
        : '',
      alasan: alasan,
      catatan: catatan,
      rekomendasi: rekomendasi(row),
      drivers: drivers
    };
  }

  /** Rekomendasi alasan sistem dalam bentuk teks biasa yang bisa diedit pengguna. */
  function teksSistem(row, accMap, prev, cur) {
    var n = narrate(row, accMap, prev, cur);
    var bagian = [n.pembuka];
    if (n.alasan.length) {
      bagian.push(n.kalimatAlasan + '\n' + n.alasan.map(function (a, i) {
        return String.fromCharCode(97 + i) + '. ' + a.charAt(0).toUpperCase() + a.slice(1) + (i < n.alasan.length - 1 ? ';' : '.');
      }).join('\n'));
    } else {
      bagian.push('[Penyebab perubahan belum dapat diidentifikasi dari keterangan jurnal. Mohon dilengkapi berdasarkan konfirmasi dengan manajemen.]');
    }
    if (n.catatan.length) bagian.push(n.catatan.join(' '));
    return { alasan: bagian.join('\n\n'), rekomendasi: n.rekomendasi, drivers: n.drivers };
  }

  function formatTanggal(iso) {
    var p = String(iso).split('-');
    if (p.length < 3) return iso;
    return (+p[2]) + ' ' + BULAN[+p[1] - 1] + ' ' + p[0];
  }

  return {
    FIELDS: FIELDS, KATEGORI: KATEGORI, BULAN: BULAN,
    detectColumns: detectColumns, findHeaderRow: findHeaderRow,
    parseNumber: parseNumber, parseDate: parseDate, parseCSV: parseCSV,
    normalizeRows: normalizeRows, classifyAccount: classifyAccount,
    aggregate: aggregate, listPeriods: listPeriods, suggestMateriality: suggestMateriality,
    analyze: analyze, summary: summary, narrate: narrate, teksSistem: teksSistem, buildDrivers: buildDrivers,
    groupKey: groupKey, periodLabel: periodLabel, formatTanggal: formatTanggal,
    rp: rp, pctText: pctText
  };
});
