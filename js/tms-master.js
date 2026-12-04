/*
 * Master BBM & Pelumas (di luar ML): riwayat bulanan qty & nilai solar, oli SAE 40, oli SAE 10,
 * harga rata-rata, peringatan kenaikan signifikan, dan jadwal Hutang UOB.
 * Berjalan di browser (window.TMSMaster) maupun Node.js (require) untuk pengujian.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'), require('./tms.js'));
  else root.TMSMaster = factory(root.MLEngine, root.TMS);
})(typeof self !== 'undefined' ? self : this, function (E, T) {
  'use strict';

  var ITEM = [
    { id: 'solar', nama: 'Solar', satuan: 'liter' },
    { id: 'sae40', nama: 'Oli SAE 40', satuan: 'liter' },
    { id: 'sae10', nama: 'Oli SAE 10', satuan: 'liter' }
  ];
  var AMBANG = { harga: 5, qty: 20 };   // persen
  var AWALAN = '#MASTER# ';

  function teks(v) { return v == null ? '' : (v instanceof Date ? v.toISOString() : String(v).trim()); }
  function angka(v) { if (v == null || v === '') return null; var n = E.parseNumber(v); return isFinite(n) ? n : null; }
  function kunciKapal(n) { return String(n || '').trim().replace(/\s+/g, ' ').toUpperCase(); }
  function periodeDari(v) { var d = E.parseDate(v); return d ? d.period : null; }
  function prev(p) { return T.prevPeriod(p); }
  function next(p) { var y = +p.slice(0, 4), m = +p.slice(5, 7) + 1; if (m > 12) { y++; m = 1; } return y + '-' + (m < 10 ? '0' : '') + m; }
  var BLN = ['januari', 'februari', 'maret', 'april', 'mei', 'juni', 'juli', 'agustus', 'september', 'oktober', 'november', 'desember'];
  function idxBulan(s) {
    s = teks(s).toLowerCase(); if (!s) return -1;
    for (var i = 0; i < 12; i++) if (s === BLN[i] || (s.length >= 3 && BLN[i].indexOf(s) === 0)) return i;
    var en = { may: 4, aug: 7, oct: 9, dec: 11, august: 7, october: 9, december: 11, june: 5, july: 6, january: 0, february: 1, march: 2 };
    return en[s] != null ? en[s] : -1;
  }

  function kosong() { return { jenis: 'master', versi: 1, perusahaan: '', bulan: {}, omset: {}, uob: [], ambang: { harga: AMBANG.harga, qty: AMBANG.qty } }; }
  var ALIAS = { WB: 'WIHAN BAHARI', G8: 'GEMILANG 8', S77: 'SURYA 777', S777: 'SURYA 777', 'WIHAN': 'WIHAN BAHARI', 'GEMILANG': 'GEMILANG 8', 'SURYA': 'SURYA 777' };
  function namaKapal(t) { var k = kunciKapal(t).replace(/\.$/, ''); return ALIAS[k] || (/^(WIHAN BAHARI|GEMILANG 8|SURYA 777)$/.test(k) ? k : null); }

  /* ===================== Omset ===================== */
  /** baca tabel omset dari Support Data: total per tahun (kolom tahun) & JUMLAH OMSET per kapal (kolom WB/G8/S77) */
  function bacaOmset(sheets, cadThn) {
    var total = {}, blokKapal = [];
    Object.keys(sheets).forEach(function (n) {
      var rows = sheets[n] || [];
      for (var r = 0; r < rows.length; r++) {
        var row = rows[r] || [], nxt = rows[r + 1] || [];
        if (idxBulan(teks(nxt[0])) !== 0) continue;           // baris berikutnya harus Januari
        var thnCol = [], kapCol = [];
        row.forEach(function (v, j) {
          if (j === 0) return;
          var t = teks(v);
          if (/^20\d\d(\.0)?$/.test(t)) thnCol.push({ j: j, y: Math.round(+t) });
          else if (namaKapal(t)) kapCol.push({ j: j, k: namaKapal(t) });
        });
        if (thnCol.length >= 1 && !kapCol.length) {
          thnCol.forEach(function (c) { var arr = total[c.y] = total[c.y] || []; for (var i = 0; i < 12; i++) { var rw = rows[r + 1 + i] || []; if (idxBulan(teks(rw[0])) !== i) break; arr[i] = angka(rw[c.j]); } });
        } else if (kapCol.length >= 2) {
          var b = { kap: kapCol, v: [] };
          for (var i2 = 0; i2 < 12; i2++) { var rw2 = rows[r + 1 + i2] || []; if (idxBulan(teks(rw2[0])) !== i2) break; b.v.push(kapCol.map(function (c) { return angka(rw2[c.j]); })); }
          blokKapal.push(b);
        }
      }
    });
    var out = {}, thnTotal = Object.keys(total).map(Number);
    function p(y, i) { return y + '-' + ('0' + (i + 1)).slice(-2); }
    var thnKapal = {};
    blokKapal.forEach(function (b) {
      // tahun = tahun total yang jumlah per bulannya cocok
      var best = null, skor = -1;
      thnTotal.forEach(function (y) {
        var n = 0; b.v.forEach(function (vals, i) { var s = vals.reduce(function (a, v) { return a + (v || 0); }, 0), t = (total[y] || [])[i]; if (s && t && Math.abs(s - t) < 1) n++; });
        if (n > skor) { skor = n; best = y; }
      });
      var y = skor > 0 ? best : cadThn;
      thnKapal[y] = 1;
      b.v.forEach(function (vals, i) { var o = out[p(y, i)] = out[p(y, i)] || {}; b.kap.forEach(function (c, j) { if (vals[j] != null && vals[j] !== 0) o[c.k] = vals[j]; }); });
    });
    thnTotal.forEach(function (y) {
      (total[y] || []).forEach(function (v, i) { if (!v) return; var o = out[p(y, i)] = out[p(y, i)] || {}; if (!Object.keys(o).some(function (k) { return k !== '_TOTAL'; })) o._TOTAL = v; });
    });
    Object.keys(out).forEach(function (k) { if (!Object.keys(out[k]).length) delete out[k]; });
    return out;
  }
  function omsetBulan(master, p) {
    var o = (master.omset || {})[p] || {}, kap = Object.keys(o).filter(function (k) { return k !== '_TOTAL' && o[k] != null && o[k] !== ''; });
    var tot = kap.length ? kap.reduce(function (a, k) { return a + (+o[k] || 0); }, 0) : (o._TOTAL != null && o._TOTAL !== '' ? +o._TOTAL : null);
    return { kapal: o, total: tot, rinci: kap.length > 0 };
  }
  function gabungOmset(master, baru) {
    var n = 0; master.omset = master.omset || {};
    Object.keys(baru || {}).forEach(function (p) {
      var o = master.omset[p] = master.omset[p] || {};
      Object.keys(baru[p]).forEach(function (k) { var v = baru[p][k]; if (v == null || v === '') return; o[k] = v; n++; });
      if (Object.keys(o).some(function (k) { return k !== '_TOTAL'; })) delete o._TOTAL;
    });
    return n;
  }
  function sel(m, p, item, kapal) {
    var b = m.bulan[p] = m.bulan[p] || {}, it = b[item] = b[item] || {};
    return (it[kapal] = it[kapal] || {});
  }
  /** isi nilai bila ada (null tidak menimpa) */
  function isi(m, p, item, kapal, q, rp, sumber) {
    if (!p || !kapal) return;
    var c = sel(m, p, item, kunciKapal(kapal));
    if (q != null) c.q = q;
    if (rp != null) c.rp = rp;
    if (sumber) c.s = sumber;
  }

  /* ===================== Pembaca file ===================== */

  /** Support Data (sheet OLI & TABEL bagian SOLAR). sheets = { nama: rows2d } */
  function bacaSupport(sheets, namaFile) {
    var hasil = kosong(), nOli = 0, nSolar = 0, thnMaks = 0;
    Object.keys(sheets).forEach(function (n) {
      var rows = sheets[n] || [], kapalCol = null, per = null;
      rows.forEach(function (row) {
        row = row || [];
        var a = teks(row[0]);
        if (/^keterangan$/i.test(a)) {
          kapalCol = []; var last = 0;
          for (var j = 1; j < row.length; j++) {
            var t = teks(row[j]);
            if (t && !/^[\d.,\-]+$/.test(t)) { if (j - last > 2 && kapalCol.length) break; kapalCol.push({ k: kunciKapal(t), j: j }); last = j; }
          }
          return;
        }
        var p = /^[a-z]+\s+\d{4}$/i.test(a) ? periodeDari(a) : null;
        if (p) { per = p; thnMaks = Math.max(thnMaks, +p.slice(0, 4)); return; }
        var item = /sae\s*40/i.test(a) ? 'sae40' : /sae\s*10/i.test(a) ? 'sae10' : null;
        if (item && per && kapalCol) {
          kapalCol.forEach(function (kc) { var q = angka(row[kc.j]), rp = angka(row[kc.j + 1]); if (q != null || rp != null) { isi(hasil, per, item, kc.k, q || 0, rp || 0, 'support'); nOli++; } });
        }
      });
    });
    // blok SOLAR: baris "Keterangan | <bulan> | | <bulan>" diikuti "Nominal | Liter | Nominal | Liter"
    var blok = [];
    Object.keys(sheets).forEach(function (n) {
      var rows = sheets[n] || [];
      for (var r = 0; r + 1 < rows.length; r++) {
        var row = rows[r] || [], sub = rows[r + 1] || [];
        for (var c = 0; c < row.length; c++) {
          if (!/^keterangan$/i.test(teks(row[c]))) continue;
          if (!/^nominal$/i.test(teks(sub[c + 1])) || !/^liter$/i.test(teks(sub[c + 2]))) continue;
          var m1 = idxBulan(row[c + 1]), m2 = idxBulan(row[c + 3]);
          if (m1 < 0 || m2 < 0) continue;
          var isiBlok = [];
          for (var k = r + 2; k < rows.length; k++) {
            var nm = teks((rows[k] || [])[c]);
            if (!nm) break;
            if (/^total$/i.test(nm)) break;
            isiBlok.push({ k: kunciKapal(nm), v: [angka(rows[k][c + 1]), angka(rows[k][c + 2]), angka(rows[k][c + 3]), angka(rows[k][c + 4])] });
          }
          if (isiBlok.length) blok.push({ m1: m1, m2: m2, isi: isiBlok });
        }
      }
    });
    if (blok.length) {
      // bulan tanpa tahun: urut kronologis, tahun ditentukan mundur dari blok terakhir
      var thnFile = (String(namaFile || '').match(/20\d\d/) || [])[0];
      var Y = thnMaks || (thnFile ? +thnFile : new Date().getFullYear());
      var y2 = Y;
      for (var i = blok.length - 1; i >= 0; i--) {
        var b = blok[i];
        b.y2 = y2; b.y1 = b.m1 > b.m2 ? y2 - 1 : y2;
        if (i > 0) y2 = blok[i - 1].m2 <= b.m1 ? b.y1 : b.y1 - 1;
      }
      blok.forEach(function (b) {
        var p1 = b.y1 + '-' + ('0' + (b.m1 + 1)).slice(-2), p2 = b.y2 + '-' + ('0' + (b.m2 + 1)).slice(-2);
        b.isi.forEach(function (x) {
          if (x.v[0] != null || x.v[1] != null) { isi(hasil, p1, 'solar', x.k, x.v[1] || 0, x.v[0] || 0, 'support'); nSolar++; }
          if (x.v[2] != null || x.v[3] != null) { isi(hasil, p2, 'solar', x.k, x.v[3] || 0, x.v[2] || 0, 'support'); nSolar++; }
        });
      });
    }
    // buang bulan yang seluruhnya nol (kolom bantu di Excel)
    Object.keys(hasil.bulan).forEach(function (p) {
      var b = hasil.bulan[p], ada = false;
      Object.keys(b).forEach(function (it) { Object.keys(b[it]).forEach(function (k) { if (b[it][k].q || b[it][k].rp) ada = true; }); });
      if (!ada) delete hasil.bulan[p];
    });
    var thnFile2 = (String(namaFile || '').match(/20\d\d/) || [])[0];
    var omset = bacaOmset(sheets, thnMaks || (thnFile2 ? +thnFile2 : new Date().getFullYear()));
    return { bulan: hasil.bulan, nOli: nOli, nSolar: nSolar, omset: omset, nOmset: Object.keys(omset).length };
  }

  /** Jadwal Hutang UOB (sheet "Hutang UOB" kertas kerja): kolom Date & Outstanding */
  function bacaUOB(rows2d) {
    rows2d = rows2d || [];
    var hdr = -1, cTgl = -1, cOut = -1;
    for (var r = 0; r < Math.min(rows2d.length, 40) && hdr < 0; r++) {
      var row = (rows2d[r] || []).map(function (v) { return teks(v).toLowerCase(); });
      var a = row.findIndex(function (v) { return /^(date|tanggal|tgl|periode|bulan)$/.test(v); });
      var b = row.findIndex(function (v) { return /^(outstanding|saldo|sisa pokok|sisa hutang|outstanding sgd)/.test(v); });
      if (a >= 0 && b >= 0) { hdr = r; cTgl = a; cOut = b; }
    }
    var mulai = hdr >= 0 ? hdr + 1 : 0;
    if (hdr < 0) { cTgl = 0; cOut = -1; } // tempelan dua kolom: periode | saldo SGD
    var out = {};
    for (var i = mulai; i < rows2d.length; i++) {
      var rw = rows2d[i] || [], tg = rw[cTgl];
      var d = E.parseDate(tg); if (!d) continue;
      var v = cOut >= 0 ? rw[cOut] : rw.slice(cTgl + 1).filter(function (x) { return teks(x) !== ''; }).pop();
      var n = angka(v); if (n == null) continue;
      out[d.period] = Math.round(n * 100) / 100;
    }
    return Object.keys(out).sort().map(function (p) { return { p: p, sgd: out[p] }; });
  }

  /** Ringkasan Mutasi per Gudang (Accurate): Kts. Keluar solar per kapal & pelumas */
  function bacaMutasiGudang(rows2d) {
    rows2d = rows2d || [];
    var periode = null, hdr = -1, H = [];
    for (var r = 0; r < Math.min(rows2d.length, 30); r++) {
      var tx = (rows2d[r] || []).map(teks);
      tx.forEach(function (t) { var m = t.match(/(?:to|s\.?d\.?|sampai|hingga)\s+(\d{1,2}\s+\w+\s+\d{4})/i); if (m && !periode) periode = periodeDari(m[1]); });
      if (hdr < 0 && tx.some(function (t) { return /^(kts\.?\s*keluar|qty\.?\s*out|quantity out)/i.test(t); })) { hdr = r; H = tx.map(function (t) { return t.toLowerCase(); }); }
    }
    if (hdr < 0) throw new Error('Format mutasi gudang tidak dikenali (kolom "Kts. Keluar" tidak ditemukan).');
    var c = function (re) { return H.findIndex(function (t) { return re.test(t); }); };
    var cNo = c(/^(no\.?\s*barang|item no)/), cDesk = c(/^(deskripsi|description|nama barang|item desc)/), cKel = c(/^(kts\.?\s*keluar|qty\.?\s*out|quantity out)/);
    var gudang = null, hasil = { periode: periode, solar: {}, sae40: 0, sae10: 0, n: 0 };
    rows2d.slice(hdr + 1).forEach(function (row) {
      row = row || [];
      var no = teks(row[cNo]), desk = teks(row[cDesk]);
      if (!no && !desk) {
        for (var j = 0; j < (cNo >= 0 ? cNo : 2); j++) { var t = teks(row[j]); if (t && !/^[\d.,\-]+$/.test(t)) { gudang = t; break; } }
        return;
      }
      var q = angka(row[cKel]) || 0, s = (no + ' ' + desk).toLowerCase();
      if (/solar|bbm|\bhsd\b|biosolar/.test(s)) { if (gudang) { var k = kunciKapal(gudang); hasil.solar[k] = (hasil.solar[k] || 0) + q; hasil.n++; } }
      else if (/sae\s*40|oil\s*40/.test(s)) { hasil.sae40 += q; hasil.n++; }
      else if (/10w|s-?10|sae\s*10/.test(s)) { hasil.sae10 += q; hasil.n++; }
    });
    return hasil;
  }

  /** Tempelan tabel vertikal: Periode | (per kapal) Qty | Rp | Qty | Rp … */
  function bacaTempelVertikal(rows2d, kapal) {
    var out = [];
    (rows2d || []).forEach(function (row) {
      var p = periodeDari(row[0]); if (!p) return;
      var v = []; kapal.forEach(function (k, i) { v.push({ k: k, q: angka(row[1 + i * 2]), rp: angka(row[2 + i * 2]) }); });
      out.push({ p: p, v: v });
    });
    return out;
  }

  /* ===================== Penggabungan & perhitungan ===================== */

  function gabung(master, bulanBaru, opsi) {
    opsi = opsi || {}; var n = 0, om = {};
    Object.keys(bulanBaru || {}).forEach(function (p) { if (bulanBaru[p] && bulanBaru[p].omset && Object.keys(bulanBaru[p].omset).length) om[p] = bulanBaru[p].omset; });
    n += gabungOmset(master, om);
    Object.keys(bulanBaru || {}).forEach(function (p) {
      ITEM.forEach(function (it) {
        var src = (bulanBaru[p] || {})[it.id] || {};
        Object.keys(src).forEach(function (k) {
          var s = src[k], d = sel(master, p, it.id, k);
          if (opsi.jangan && d.s === 'manual') return;    // isian manual tidak ditimpa
          var adaBaru = (s.q != null && s.q !== 0) || (s.rp != null && s.rp !== 0);
          if (!adaBaru && (d.q || d.rp)) return;
          if (s.q != null) d.q = s.q; if (s.rp != null) d.rp = s.rp; if (s.s) d.s = s.s; n++;
        });
      });
    });
    return n;
  }
  function kapalDi(master) {
    var set = {};
    Object.keys(master.bulan || {}).forEach(function (p) { ITEM.forEach(function (it) { Object.keys((master.bulan[p] || {})[it.id] || {}).forEach(function (k) { set[k] = 1; }); }); });
    var urut = ['WIHAN BAHARI', 'GEMILANG 8', 'SURYA 777'];
    return Object.keys(set).sort(function (a, b) { var i = urut.indexOf(a), j = urut.indexOf(b); return (i < 0 ? 99 : i) - (j < 0 ? 99 : j) || (a < b ? -1 : 1); });
  }
  function periodeDi(master) { return Object.keys(master.bulan || {}).sort(); }
  /** total & per kapal untuk satu bulan/item */
  function nilai(master, p, item, kapal) {
    var src = ((master.bulan || {})[p] || {})[item] || {}, q = 0, rp = 0, ada = false;
    Object.keys(src).forEach(function (k) { if (kapal && k !== kapal) return; var c = src[k]; if (c.q || c.rp) ada = true; q += +c.q || 0; rp += +c.rp || 0; });
    return { q: q, rp: rp, avg: q > 0 && rp > 0 ? rp / q : null, ada: ada };
  }
  function seri(master, item, kapal) {
    return periodeDi(master).map(function (p) { var v = nilai(master, p, item, kapal); v.p = p; return v; }).filter(function (v) { return v.ada; });
  }
  function rel(a, b) { return b ? (a - b) / Math.abs(b) : null; }

  /** Peringatan perubahan signifikan bulan p dibanding bulan sebelumnya (dan rata-rata 3 bulan) */
  function peringatan(master, p, ambang) {
    ambang = ambang || master.ambang || AMBANG;
    var hasil = [], p0 = prev(p), kapal = kapalDi(master);
    ITEM.forEach(function (it) {
      var a = nilai(master, p0, it.id), b = nilai(master, p, it.id);
      if (!a.ada || !b.ada) return;
      var dh = a.avg && b.avg ? rel(b.avg, a.avg) : null, dq = rel(b.q, a.q);
      // rata-rata 3 bulan sebelumnya
      var tiga = [p0, prev(p0), prev(prev(p0))].map(function (x) { return nilai(master, x, it.id); }).filter(function (v) { return v.ada && v.avg; });
      var avg3 = tiga.length ? tiga.reduce(function (s, v) { return s + v.rp; }, 0) / tiga.reduce(function (s, v) { return s + v.q; }, 0) : null;
      if (dh != null && Math.abs(dh) * 100 >= ambang.harga) hasil.push({ item: it.id, nama: it.nama, jenis: 'harga', p0: p0, p: p, dari: a.avg, ke: b.avg, pct: dh, avg3: avg3 });
      if (dq != null && Math.abs(dq) * 100 >= ambang.qty) hasil.push({ item: it.id, nama: it.nama, jenis: 'qty', p0: p0, p: p, dari: a.q, ke: b.q, pct: dq });
      kapal.forEach(function (k) {
        var x = nilai(master, p0, it.id, k), y = nilai(master, p, it.id, k);
        if (!x.ada || !y.ada || !x.q) return;
        var d = rel(y.q, x.q);
        if (d != null && Math.abs(d) * 100 >= ambang.qty && Math.abs(y.q - x.q) >= (it.id === 'solar' ? 1000 : 50)) hasil.push({ item: it.id, nama: it.nama, jenis: 'qty', kapal: k, p0: p0, p: p, dari: x.q, ke: y.q, pct: d });
      });
    });
    return hasil;
  }
  function kalimatPeringatan(w) {
    var bl = function (p) { return E.BULAN[+p.slice(5, 7) - 1] + ' ' + p.slice(0, 4); };
    var arah = w.pct > 0 ? 'naik' : 'turun', nm = w.item === 'solar' ? 'solar' : w.nama;
    if (w.jenis === 'harga') return 'Harga rata-rata ' + nm + ' ' + bl(w.p) + ' Rp ' + T.ribuan(w.ke, 0) + '/liter, ' + arah + ' ' + T.ribuan(Math.abs(w.pct) * 100, 1) + '% dari Rp ' + T.ribuan(w.dari, 0) + '/liter di ' + bl(w.p0) + (w.avg3 ? ' (rata-rata 3 bulan sebelumnya Rp ' + T.ribuan(w.avg3, 0) + '/liter)' : '') + '.';
    return 'Pemakaian ' + nm + (w.kapal ? ' kapal ' + T.judulKapal(w.kapal) : ' (total)') + ' ' + bl(w.p) + ' ' + T.ribuan(w.ke, 0) + ' liter, ' + arah + ' ' + T.ribuan(Math.abs(w.ke - w.dari), 0) + ' liter (' + T.ribuan(Math.abs(w.pct) * 100, 1) + '%) dari ' + T.ribuan(w.dari, 0) + ' liter di ' + bl(w.p0) + '.';
  }

  /** Data per bulan dari satu ML TMS (GL untuk Rp solar, tab 3 untuk liter & pelumas) */
  function dariML(M, d) {
    var out = {}, op = d.operasional || {}, lt = op.bbmLiter || {}, oli = op.oli || {};
    if (!M || !d.prev || !d.cur) return out;
    [['p', d.prev], ['c', d.cur]].forEach(function (s) {
      var p = s[1], b = out[p] = { solar: {}, sae40: {}, sae10: {}, omset: {} };
      M.kapal().forEach(function (k) {
        var om = M.nilaiLR(p, T.AKUN.PENJUALAN, k); if (om) b.omset[kunciKapal(k)] = Math.round(om * 100) / 100;
        var rp = M.nilaiLR(p, T.AKUN.BBM, k), q = +((lt[k] || {})[s[0]]) || 0;
        if (rp || q) b.solar[kunciKapal(k)] = { q: q || null, rp: rp ? Math.round(rp * 100) / 100 : null, s: 'ml' };
        var o = (oli[k] || {})[s[0]] || {};
        if (+o.q40 || +o.rp40) b.sae40[kunciKapal(k)] = { q: +o.q40 || 0, rp: +o.rp40 || 0, s: 'ml' };
        if (+o.q10 || +o.rp10) b.sae10[kunciKapal(k)] = { q: +o.q10 || 0, rp: +o.rp10 || 0, s: 'ml' };
      });
    });
    return out;
  }
  function uobMap(list) { var m = {}; (list || []).forEach(function (x) { m[x.p] = x.sgd; }); return m; }

  return {
    ITEM: ITEM, AMBANG: AMBANG, AWALAN: AWALAN, kosong: kosong, kunciKapal: kunciKapal, isi: isi, next: next,
    bacaSupport: bacaSupport, bacaUOB: bacaUOB, bacaMutasiGudang: bacaMutasiGudang, bacaTempelVertikal: bacaTempelVertikal,
    gabung: gabung, kapalDi: kapalDi, periodeDi: periodeDi, nilai: nilai, seri: seri, peringatan: peringatan, kalimatPeringatan: kalimatPeringatan,
    dariML: dariML, uobMap: uobMap, bacaOmset: bacaOmset, omsetBulan: omsetBulan, gabungOmset: gabungOmset, namaKapal: namaKapal
  };
});
