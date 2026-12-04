/* Editor "Laporan TMS" */
(function () {
  'use strict';
  var A = window.MLApp, E = window.MLEngine, T = window.TMS, L = window.TMSLaporan;
  var $ = function (id) { return document.getElementById(id); };
  var esc = A.esc;
  var ml = null, d = null, model = null, modelVer = -1, ver = 0, subLap = 'lr';

  function rb(n, dec) { return T.ribuan(n || 0, dec || 0); }
  function blnThn(p) { return p ? L.blnThn(p) : ''; }
  function ubah() { A.ubah(); }
  function M() {
    if (!d || !d.gl) return null;
    if (modelVer !== ver || !model) { model = new T.Model({ gl: d.gl, saldoAwal: d.saldoAwal }); modelVer = ver; }
    return model;
  }
  function siap() { return !!(M() && d.prev && d.cur); }
  function belum(box, pesan) { box.innerHTML = '<p class="hint">' + (pesan || 'Lengkapi GL di tab 2 terlebih dahulu.') + '</p>'; }
  function urlGambar(png) { return URL.createObjectURL(new Blob([png], { type: 'image/png' })); }

  /* ============== data baru (dengan isian dari ML sebelumnya) ============== */
  function dataBaru(klien, list) {
    var base = { jenis: 'tms', versi: 2, perusahaan: klien || '', identitas: { klien: klien || '' }, prev: '', cur: '', gl: null, saldoAwal: null, impor: {},
      operasional: { trip: {}, bbmLiter: {}, oli: {}, omsetBulanan: {}, omsetKapal: {} }, item: {}, teks: {}, catatan: L.CATATAN_DEFAULT, asdp: {} };
    var k = String(klien || '').trim().toLowerCase();
    var lalu = (list || []).filter(function (r) { return k && String(r.klien || '').trim().toLowerCase() === k; })[0];
    if (!lalu) return Promise.resolve(base);
    return A.ST.ambil(lalu.id).then(function (row) {
      var o = row.data || {};
      if (o.jenis === 'tms') {
        if (o.catatan != null) base.catatan = o.catatan;
        base.perusahaan = o.perusahaan || base.perusahaan;
        base.operasional.omsetBulanan = (o.operasional || {}).omsetBulanan || {};
        base.operasional.omsetKapal = (o.operasional || {}).omsetKapal || {};
        ['trip', 'bbmLiter', 'oli'].forEach(function (key) {
          var src = (o.operasional || {})[key] || {};
          Object.keys(src).forEach(function (kp) { if (src[kp] && src[kp].c != null) base.operasional[key][kp] = { p: src[kp].c }; });
        });
      }
      return base;
    }).catch(function () { return base; });
  }

  /* ============== buka editor ============== */
  function buka(m) {
    ml = m; d = m.data; ver++;
    d.operasional = d.operasional || {};
    ['trip', 'bbmLiter', 'oli', 'omsetBulanan', 'omsetKapal'].forEach(function (k) { d.operasional[k] = d.operasional[k] || {}; });
    d.item = d.item || {}; d.teks = d.teks || {}; d.impor = d.impor || {}; d.asdp = d.asdp || {};
    if (d.catatan == null) d.catatan = L.CATATAN_DEFAULT;
    A.view('vTms');
    $('tmsJudul').value = m.judul;
    $('tmsPerusahaan').value = d.perusahaan || '';
    $('tmsReadonly').classList.toggle('hidden', A.bisaEdit());
    $('tmsPratinjau').innerHTML = '';
    pilihTab(d.gl && d.saldoAwal ? 'k4' : d.gl ? 'k2' : 'k1');
  }
  var RENDER = { k1: rIdentitas, k2: rData, k3: rOperasional, k4: rLaporan, k5: rAnalisis, k6: rCatatan, k7: rUnduh };
  function pilihTab(t) {
    document.querySelectorAll('#tmsTabs button').forEach(function (b) { b.classList.toggle('aktif', b.dataset.tab === t); });
    Object.keys(RENDER).forEach(function (k) { $(k).classList.toggle('hidden', k !== t); });
    try { RENDER[t](); } catch (e) { console.error(e); A.gagal(e); }
    hakAkses();
  }
  $('tmsTabs').addEventListener('click', function (e) { if (e.target.dataset.tab) pilihTab(e.target.dataset.tab); });
  document.querySelectorAll('[data-tmske]').forEach(function (b) { b.addEventListener('click', function () { pilihTab(b.dataset.tmske); window.scrollTo(0, 0); }); });
  function hakAkses() {
    var ro = !A.bisaEdit();
    document.querySelectorAll('#vTms input, #vTms textarea, #vTms select').forEach(function (el) { el.disabled = ro; });
    document.querySelectorAll('#vTms .bisa-edit').forEach(function (el) { el.classList.toggle('hidden', ro); });
  }
  $('tmsKembali').addEventListener('click', function () {
    var lanjut = A.S.kotor ? A.simpanSekarang() : Promise.resolve();
    lanjut.then(A.tampilDaftar).catch(function (e) { if (confirm('Perubahan terakhir belum tersimpan (' + e.message + '). Tetap kembali?')) A.tampilDaftar(); });
  });
  $('tmsJudul').addEventListener('input', function () { ml.judul = this.value.trim() || 'Tanpa judul'; ubah(); });
  $('tmsPerusahaan').addEventListener('input', function () { d.perusahaan = this.value; d.identitas = { klien: this.value }; ubah(); });

  /* ============== 1. identitas ============== */
  function rIdentitas() {
    var per = d.gl ? d.gl.periode : [];
    var opts = per.map(function (p) { return '<option value="' + p + '">' + blnThn(p) + '</option>'; }).join('') || '<option value="">(isi GL dulu)</option>';
    $('tmsPrev').innerHTML = opts; $('tmsCur').innerHTML = opts;
    $('tmsPrev').value = d.prev || ''; $('tmsCur').value = d.cur || '';
  }
  ['tmsPrev', 'tmsCur'].forEach(function (id) {
    $(id).addEventListener('change', function () {
      var a = $('tmsPrev').value, b = $('tmsCur').value;
      if (a === b) { alert('Periode pembanding dan berjalan harus berbeda.'); rIdentitas(); return; }
      d.prev = a < b ? a : b; d.cur = a < b ? b : a;
      if (d.tb) pakaiTB(d.tb.bulan);
      ver++; ubah(); rIdentitas();
    });
  });

  /* ============== 2. data ============== */
  function bacaWorkbook(file) {
    return new Promise(function (res, rej) {
      var ext = file.name.split('.').pop().toLowerCase(), rd = new FileReader();
      if (file.size > 30 * 1024 * 1024) return rej(new Error('File terlalu besar (maks. 30 MB).'));
      if (ext === 'csv' || ext === 'txt') { rd.onload = function () { res({ CSV: E.parseCSV(rd.result) }); }; rd.readAsText(file); return; }
      if (typeof XLSX === 'undefined') return rej(new Error('Pustaka pembaca Excel belum termuat (periksa koneksi internet). Sebagai gantinya, salin tabel dari Excel lalu tempel di kotak abu-abu.'));
      rd.onload = function () {
        try {
          var wb = XLSX.read(new Uint8Array(rd.result), { type: 'array', cellDates: true }), sh = {};
          wb.SheetNames.forEach(function (n) { sh[n] = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }); });
          res(sh);
        } catch (e) { rej(e); }
      };
      rd.onerror = function () { rej(rd.error); };
      rd.readAsArrayBuffer(file);
    });
  }
  function statusKotak(jenis, html) { var b = document.querySelector('#k2 [data-jenis="' + jenis + '"] .status'); if (b) b.innerHTML = html; }
  function jalankan(jenis, nama, sheets) {
    try { prosesData(jenis, nama, sheets); ubah(); rData(); }
    catch (e) { statusKotak(jenis, '<span class="err">' + esc(e.message) + '</span>'); }
  }
  document.querySelectorAll('#k2 .unggah-kotak').forEach(function (box) {
    var jenis = box.dataset.jenis;
    box.querySelector('input[type=file]').addEventListener('change', function () {
      var f = this.files[0]; this.value = ''; if (!f) return;
      statusKotak(jenis, 'Membaca ' + esc(f.name) + '…');
      bacaWorkbook(f).then(function (sh) { jalankan(jenis, f.name, sh); }).catch(function (e) { statusKotak(jenis, '<span class="err">' + esc(e.message) + '</span>'); });
    });
    box.querySelector('textarea.tempel').addEventListener('paste', function (e) {
      e.preventDefault();
      var teks = (e.clipboardData || window.clipboardData).getData('text/plain');
      if (!teks.trim()) return;
      statusKotak(jenis, 'Membaca data tempelan…');
      setTimeout(function () { jalankan(jenis, 'Tempelan dari Excel', { Tempel: T.tempel(teks) }); }, 10);
      this.value = '';
    });
  });

  function prosesData(jenis, nama, sheets) {
    var names = Object.keys(sheets);
    if (jenis === 'gl') {
      var best = null;
      names.forEach(function (n) { try { var g = T.bacaGL(sheets[n]); if (!best || g.baris.length > best.baris.length) best = g; } catch (e) { /* lewati */ } });
      if (!best || !best.baris.length) throw new Error('Data GL tidak dikenali. Pastikan baris judul kolom (Date, Debit, Credit, Account No, …) ikut disalin.');
      best.nama = nama; d.gl = best;
      if (best.periode.indexOf(d.prev) < 0 || best.periode.indexOf(d.cur) < 0) {
        d.prev = best.periode[best.periode.length - 2] || best.periode[0]; d.cur = best.periode[best.periode.length - 1];
      }
      ver++; sinkronOmset();
      if (d.tb) pakaiTB(d.tb.bulan);
    } else if (jenis === 'saldo') {
      var tb = null;
      names.forEach(function (n) { var x = T.bacaTB(sheets[n]); if (x && (!tb || Object.keys(x.buka).length > Object.keys(tb.buka).length)) tb = x; });
      if (tb) {
        d.tb = { nama: nama, mulai: tb.mulai, buka: tb.buka, akhir: tb.akhir, bulan: tb.mulai || d.cur || null };
        d.neracaFile = null; pakaiTB(d.tb.bulan);
      } else {
        var pick = names.filter(function (n) { return /^nr$/i.test(n.trim()); })[0], bestN = null;
        (pick ? [pick] : names).forEach(function (n) { var r = T.bacaNeraca(sheets[n]); if (!bestN || Object.keys(r.akun).length > Object.keys(bestN.akun).length) bestN = r; });
        if (!bestN || !Object.keys(bestN.akun).length || !bestN.kolom.length) throw new Error('Saldo tidak dikenali. Tempelkan Trial Balance Accurate (dengan kolom Op Bal & End Bal) atau sheet NR kertas kerja.');
        bestN.nama = nama; d.neracaFile = bestN; d.tb = null;
        pakaiKolomNeraca(defaultKolom(bestN));
      }
    } else {
      var lap = null, err = null;
      for (var i = 0; i < names.length && !lap; i++) { try { lap = L.bacaLaporanAccurate(sheets[names[i]]); } catch (e) { err = e; } }
      if (!lap) throw err || new Error('Format laporan tidak dikenali.');
      var NAMA = { akl: 'Arus Kas Metode Langsung', aktl: 'Arus Kas Metode Tidak Langsung', hutang: 'Hutang Beredar' };
      if (lap.jenisLap && lap.jenisLap !== jenis) {
        if (!confirm('Data ini terbaca sebagai "' + NAMA[lap.jenisLap] + '", bukan "' + NAMA[jenis] + '". Pindahkan ke kotak ' + NAMA[lap.jenisLap] + '?')) throw new Error('Dibatalkan: jenis laporan tidak sesuai kotak.');
        jenis = lap.jenisLap;
      }
      lap.nama = nama; d.impor[jenis] = lap;
    }
  }
  function pakaiTB(bulan) {
    var tb = d.tb; if (!tb) return;
    tb.bulan = bulan || tb.mulai || d.cur;
    var sa = T.saldoDariTB({ buka: tb.buka, mulai: tb.bulan });
    sa.nama = tb.nama; d.saldoAwal = sa; ver++;
  }
  function defaultKolom(n) {
    var target = d.prev ? T.prevPeriod(d.prev) : null;
    return (n.kolom.filter(function (c) { return c.periode === target; })[0] || n.kolom[0]).i;
  }
  function pakaiKolomNeraca(i) {
    var n = d.neracaFile; if (!n) return;
    var k = n.kolom.filter(function (c) { return c.i === +i; })[0] || n.kolom[0];
    var sa = { periode: k.periode || (d.prev ? T.prevPeriod(d.prev) : ''), akun: {}, laba: n.laba[k.i] || 0, nama: n.nama, kolomI: k.i };
    Object.keys(n.akun).forEach(function (no) { sa.akun[no] = n.akun[no][k.i] || 0; });
    d.saldoAwal = sa; ver++;
  }
  function rData() {
    document.querySelectorAll('#k2 .unggah-kotak').forEach(function (box) {
      var j = box.dataset.jenis, h = '', ada = false;
      if (j === 'gl' && d.gl) { ada = true; h = '<b>' + esc(d.gl.nama || 'GL') + '</b> · ' + rb(d.gl.baris.length) + ' baris · ' + d.gl.periode.map(blnThn).join(', '); }
      if (j === 'saldo' && d.saldoAwal) {
        ada = true;
        if (d.tb) {
          var opsi = (d.gl ? d.gl.periode : [d.tb.bulan]).map(function (p) { return '<option value="' + p + '"' + (p === d.tb.bulan ? ' selected' : '') + '>' + blnThn(p) + '</option>'; }).join('');
          h = '<b>Trial Balance</b> · ' + Object.keys(d.tb.buka).length + ' akun<br><label class="inline">Trial Balance ini untuk bulan <select data-tbbulan class="bisa-edit">' + opsi + '</select></label>' +
            (d.tb.mulai ? '' : '<br><span class="warn">Baris judul "From … to …" tidak ikut tersalin; pastikan bulan di atas benar.</span>');
        } else {
          var n = d.neracaFile;
          h = '<b>' + esc(d.saldoAwal.nama || 'Neraca') + '</b> · saldo per akhir ' + blnThn(d.saldoAwal.periode);
          if (n && n.kolom.length > 1) h += '<br><label class="inline">Kolom saldo <select data-kolom>' + n.kolom.map(function (c) { return '<option value="' + c.i + '"' + (c.i === d.saldoAwal.kolomI ? ' selected' : '') + '>' + esc(c.label) + '</option>'; }).join('') + '</select></label>';
        }
      }
      if (d.impor[j]) { ada = true; h = statusImpor(j, d.impor[j]); }
      if (ada) h += ' · <a href="#" class="bisa-edit" data-hapus="' + j + '">hapus</a>';
      box.querySelector('.status').innerHTML = h || '<span class="hint">Belum ada data.</span>';
      box.classList.toggle('ada', ada);
    });
    rCek(); hakAkses();
  }
  function statusImpor(j, lap) {
    var h = '<b>' + esc(lap.periodeJudul || (lap.judul || [])[2] || '') + '</b> · ' + lap.rows.length + ' baris';
    if (lap.periode && d.prev && d.cur) {
      var cocok = lap.periode[0] === d.prev && lap.periode[lap.periode.length - 1] === d.cur;
      h += cocok ? '<br><span class="cek-ok">✓ Periode sesuai (' + blnThn(d.prev) + ' – ' + blnThn(d.cur) + ')</span>' : '<br><span class="cek-gagal">✗ Periode laporan (' + lap.kolom.join(', ') + ') tidak sama dengan periode ML (' + blnThn(d.prev) + ' – ' + blnThn(d.cur) + ')</span>';
      var m = M();
      if (m && d.saldoAwal && j === 'akl') {
        var akhir = lap.rows.filter(function (r) { return /akhir/i.test(r.label); }).pop();
        if (akhir) {
          var kas = m.laporan('NR', [{ p: d.cur }]).byLabel[0]['Jumlah Kas dan Bank'], v = akhir.vals[akhir.vals.length - 1];
          h += Math.abs(kas - v) < 1 ? '<br><span class="cek-ok">✓ Kas akhir ' + rb(v) + ' = Kas dan Bank di neraca</span>' : '<br><span class="warn">Kas akhir arus kas ' + rb(v) + ' berbeda dengan Kas dan Bank di neraca ' + rb(kas) + '</span>';
        }
      }
    }
    if (lap.tanggal && d.cur) {
      var akhirBln = d.cur + '-' + new Date(+d.cur.slice(0, 4), +d.cur.slice(5, 7), 0).getDate();
      h += lap.tanggal === akhirBln ? '<br><span class="cek-ok">✓ Per tanggal ' + E.formatTanggal(lap.tanggal) + '</span>' : '<br><span class="cek-gagal">✗ Tanggal laporan ' + E.formatTanggal(lap.tanggal) + ', seharusnya ' + E.formatTanggal(akhirBln) + '</span>';
      var tot = lap.rows.filter(function (r) { return r.t === 'subtotal'; }).pop();
      if (tot) h += ' · total hutang ' + rb(tot.hutang);
    }
    return h;
  }
  $('k2').addEventListener('change', function (e) {
    if (e.target.dataset.kolom != null) { pakaiKolomNeraca(e.target.value); ubah(); rData(); }
    if (e.target.dataset.tbbulan != null) { pakaiTB(e.target.value); ubah(); rData(); }
  });
  $('k2').addEventListener('click', function (e) {
    var j = e.target.dataset.hapus; if (!j) return; e.preventDefault();
    if (!confirm('Hapus data ini dari laporan?')) return;
    if (j === 'gl') d.gl = null; else if (j === 'saldo') { d.saldoAwal = null; d.tb = null; d.neracaFile = null; } else delete d.impor[j];
    ver++; ubah(); rData();
  });
  function rCek() {
    var box = $('tmsCek'), m = M();
    if (!m) { box.classList.add('hidden'); return; }
    var h = [];
    h.push(m.akunTakDikenal.length ? '<span class="cek-gagal">Akun di GL yang belum ada di struktur laporan:</span> ' + m.akunTakDikenal.map(function (a) { return esc(T.titik(a.no) + ' ' + a.nama); }).join('; ')
      : '<span class="cek-ok">✓ Semua ' + Object.keys(m.namaAkun).length + ' akun di GL terpetakan ke struktur laporan.</span>');
    if (d.saldoAwal && d.prev && d.cur) {
      var N = m.laporan('NR', [{ p: d.prev }, { p: d.cur }]).byLabel;
      [0, 1].forEach(function (i) {
        var a = N[i]['Jumlah Aktiva'], k = N[i]['Jumlah Kewajiban dan Ekuitas'], ok = Math.abs(a - k) < 1;
        h.push((ok ? '<span class="cek-ok">✓ Neraca ' + blnThn(i ? d.cur : d.prev) + ' seimbang</span>' : '<span class="cek-gagal">✗ Neraca ' + blnThn(i ? d.cur : d.prev) + ' tidak seimbang (selisih ' + rb(a - k) + ')</span>') + ', jumlah aktiva ' + rb(a));
      });
      if (d.tb && d.tb.bulan === d.cur) {
        var beda = 0;
        Object.keys(d.tb.akhir).forEach(function (no) { if (T.TPL.NR.some(function (r) { return r.no === no; })) { var tampil = T.normalAkun(no) === 'K' ? -d.tb.akhir[no] : d.tb.akhir[no]; if (Math.abs(m.nilaiNR(d.cur, no) - tampil) > 1) beda++; } });
        h.push(beda ? '<span class="cek-gagal">✗ ' + beda + ' akun neraca ' + blnThn(d.cur) + ' berbeda dengan saldo akhir Trial Balance.</span>' : '<span class="cek-ok">✓ Neraca ' + blnThn(d.cur) + ' sama dengan saldo akhir Trial Balance.</span>');
      }
    } else if (!d.saldoAwal) h.push('<span class="warn">Saldo awal belum diisi: neraca dan rasio belum bisa dihitung.</span>');
    box.innerHTML = h.join('<br>'); box.classList.remove('hidden');
  }
  function sinkronOmset() {
    var m = M(); if (!m) return;
    var op = d.operasional;
    m.periode.forEach(function (p) {
      var y = p.slice(0, 4), i = +p.slice(5, 7) - 1;
      (op.omsetBulanan[y] = op.omsetBulanan[y] || [])[i] = Math.round(m.nilaiLR(p, T.AKUN.PENJUALAN));
      m.kapal().forEach(function (k) { var ok = (op.omsetKapal[y] = op.omsetKapal[y] || {}); (ok[k] = ok[k] || [])[i] = Math.round(m.nilaiLR(p, T.AKUN.PENJUALAN, k)); });
    });
  }

  /* ============== 3. data operasional (bisa tempel dari Excel) ============== */
  function fmtIn(v) { return v == null || v === '' ? '' : rb(v, Math.abs(v) < 1e7 && v % 1 ? 2 : 0); }
  function get(path) { return path.split('|').reduce(function (o, k) { return o == null ? undefined : o[k]; }, d.operasional); }
  function set(path, v) {
    var ks = path.split('|'), o = d.operasional;
    for (var i = 0; i < ks.length - 1; i++) { if (o[ks[i]] == null || typeof o[ks[i]] !== 'object') o[ks[i]] = /^\d+$/.test(ks[i + 1]) ? [] : {}; o = o[ks[i]]; }
    o[ks[ks.length - 1]] = v;
  }
  function sel(grid, r, c, path, cls, auto) {
    return '<input data-grid="' + grid + '" data-r="' + r + '" data-c="' + c + '" data-op="' + esc(path) + '" class="' + (cls || '') + (auto ? ' auto' : '') + '" value="' + esc(fmtIn(get(path))) + '"' + (auto ? ' readonly title="Otomatis dari GL"' : '') + ' inputmode="decimal">';
  }
  function rOperasional() {
    var box = $('tmsOperasional'); if (!siap()) return belum(box);
    var m = M(), kapal = m.kapal(), P = d.prev, C = d.cur, h = '';
    h += '<h3>Jumlah trip per kapal</h3><table class="op-tabel"><tr><th rowspan="2">Kapal</th><th colspan="3">' + blnThn(P) + '</th><th colspan="3">' + blnThn(C) + '</th></tr><tr><th>Reguler</th><th>Nyisip</th><th>Ekstra</th><th>Reguler</th><th>Nyisip</th><th>Ekstra</th></tr>' +
      kapal.map(function (k, r) { var c = 0; return '<tr><td class="kiri">' + esc(T.judulKapal(k)) + '</td>' + ['p', 'c'].map(function (s) { return ['reg', 'nyisip', 'ekstra'].map(function (f) { return '<td>' + sel('trip', r, c++, 'trip|' + k + '|' + s + '|' + f, 'kecil') + '</td>'; }).join(''); }).join('') + '</tr>'; }).join('') + '</table>';
    h += '<h3>Pemakaian BBM (liter)</h3><table class="op-tabel"><tr><th>Kapal</th><th>' + blnThn(P) + '</th><th>' + blnThn(C) + '</th></tr>' +
      kapal.map(function (k, r) { return '<tr><td class="kiri">' + esc(T.judulKapal(k)) + '</td>' + ['p', 'c'].map(function (s, c) { return '<td>' + sel('bbm', r, c, 'bbmLiter|' + k + '|' + s) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table>';
    var r = 0;
    h += '<h3>Pemakaian pelumas</h3><table class="op-tabel"><tr><th>Kapal</th><th>Periode</th><th>SAE 40 (liter)</th><th>SAE 40 (Rp)</th><th>SAE 10 (liter)</th><th>SAE 10 (Rp)</th></tr>' +
      kapal.map(function (k) { return ['p', 'c'].map(function (s, i) { var row = r++; return '<tr>' + (i ? '' : '<td class="kiri" rowspan="2">' + esc(T.judulKapal(k)) + '</td>') + '<td class="kiri">' + blnThn(s === 'p' ? P : C) + '</td>' + ['q40', 'rp40', 'q10', 'rp10'].map(function (f, c) { return '<td>' + sel('oli', row, c, 'oli|' + k + '|' + s + '|' + f, f.charAt(0) === 'q' ? 'kecil' : '') + '</td>'; }).join('') + '</tr>'; }).join(''); }).join('') + '</table>';
    var y = +C.slice(0, 4), glM = {}; m.periode.forEach(function (p) { glM[p] = 1; });
    var bl = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    function isAuto(th, i) { return !!glM[th + '-' + (i < 9 ? '0' : '') + (i + 1)]; }
    h += '<h3>Omset bulanan (grafik "Perbandingan Omset")</h3><div class="tablewrap"><table class="op-tabel"><tr><th>Tahun</th>' + bl.map(function (b) { return '<th>' + b + '</th>'; }).join('') + '</tr>' +
      [y - 1, y].map(function (th, r2) { return '<tr><td>' + th + '</td>' + bl.map(function (b, i) { return '<td>' + sel('omset', r2, i, 'omsetBulanan|' + th + '|' + i, '', isAuto(th, i)) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table></div>';
    h += '<h3>Omset per kapal ' + y + ' (grafik "Omzet per Kapal")</h3><div class="tablewrap"><table class="op-tabel"><tr><th>Kapal</th>' + bl.map(function (b) { return '<th>' + b + '</th>'; }).join('') + '</tr>' +
      kapal.map(function (k, r3) { return '<tr><td class="kiri">' + esc(T.judulKapal(k)) + '</td>' + bl.map(function (b, i) { return '<td>' + sel('okapal', r3, i, 'omsetKapal|' + y + '|' + k + '|' + i, '', isAuto(y, i)) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table></div>';
    box.innerHTML = h; hakAkses();
  }
  function isiSel(inp, teks) {
    if (inp.readOnly) return;
    var v = String(teks).trim() === '' ? null : E.parseNumber(teks);
    set(inp.dataset.op, v); inp.value = fmtIn(v);
  }
  $('tmsOperasional').addEventListener('change', function (e) { var t = e.target; if (!t.dataset.op || t.readOnly) return; isiSel(t, t.value); ubah(); });
  $('tmsOperasional').addEventListener('paste', function (e) {
    var t = e.target; if (!t.dataset.grid) return;
    var teks = (e.clipboardData || window.clipboardData).getData('text/plain');
    if (!/[\t\n]/.test(teks.trim())) return; // satu sel: biarkan perilaku biasa
    e.preventDefault();
    var baris = teks.replace(/\r/g, '').replace(/\n$/, '').split('\n'), r0 = +t.dataset.r, c0 = +t.dataset.c, n = 0;
    baris.forEach(function (b, i) {
      b.split('\t').forEach(function (v, j) {
        var x = document.querySelector('#tmsOperasional input[data-grid="' + t.dataset.grid + '"][data-r="' + (r0 + i) + '"][data-c="' + (c0 + j) + '"]');
        if (x && !x.readOnly) { isiSel(x, v); n++; }
      });
    });
    ubah();
    t.title = n + ' sel terisi dari tempelan';
  });

  /* ============== 4. laporan keuangan: pratinjau + centang akun dibahas ============== */
  var HPP = {}, BO = {};
  L.AKUN_HPP.forEach(function (r) { HPP[r.no] = 1; }); L.AKUN_BO.forEach(function (r) { BO[r.no] = 1; });
  function pakaiAkun(no, nama, p, c) { var cfg = d.item['akun:' + no] || {}; return cfg.pakai != null ? cfg.pakai : L.rekomendasi(no, nama, p, c); }
  function rLaporan() {
    var nav = $('tmsLapNav'), box = $('tmsLapIsi');
    if (!siap()) { nav.innerHTML = ''; return belum(box); }
    var tab = [['lr', 'Laba Rugi + akun dibahas'], ['nr', 'Neraca'], ['rasio', 'Rasio'], ['dept', 'Laba Rugi per Departemen'], ['akl', 'Arus Kas Langsung'], ['aktl', 'Arus Kas Tidak Langsung'], ['hutang', 'Hutang Beredar']];
    nav.innerHTML = tab.map(function (t) { return '<button data-sub="' + t[0] + '" class="' + (t[0] === subLap ? 'aktif' : '') + '">' + t[1] + '</button>'; }).join('');
    var m = M(), per = (d.perusahaan || 'PT. Trimitra Samudra').toUpperCase();
    if (subLap === 'lr') { box.innerHTML = tabelLRCentang(m); hakAkses(); return; }
    if (!d.saldoAwal && (subLap === 'nr' || subLap === 'rasio')) return belum(box, 'Isi saldo awal (Trial Balance) di tab 2 untuk menampilkan neraca dan rasio.');
    var bl;
    if (subLap === 'nr') bl = L.laporanBanding(m, 'NR', d.prev, d.cur, per);
    else if (subLap === 'rasio') bl = L.halamanRasio(m.rasio(d.prev, d.cur), d.prev, d.cur, d.perusahaan || 'PT. Trimitra Samudra');
    else if (subLap === 'dept') bl = L.laporanDept(m, d.cur, per);
    else if (d.impor[subLap]) bl = L.laporanAccurate(d.impor[subLap], per, {});
    else return belum(box, 'Data ini belum diisi di tab 2 (opsional; bila kosong, bab ini tidak dimasukkan ke laporan).');
    var land = subLap === 'dept';
    box.innerHTML = '<div class="pratinjau-halaman">' + L.keHtml(bl).map(function (h) { return halamanHtml(h.html, { left: 850, right: 850, top: 900, bottom: 900, orient: land ? 'landscape' : '' }); }).join('') + '</div>';
  }
  $('tmsLapNav').addEventListener('click', function (e) { if (e.target.dataset.sub) { subLap = e.target.dataset.sub; rLaporan(); } });
  function tabelLRCentang(m) {
    var Lp = m.laporan('LR', [{ p: d.prev }, { p: d.cur }]), pend = Lp.byLabel.map(function (b) { return b['Jumlah Pendapatan'] || 0; });
    var h = '<p class="hint">Akun yang dicentang akan dibahas di bagian A (narasi). Centang awal adalah <b>rekomendasi sistem</b> (perubahan ≥ Rp 1 juta dan ≥ 10%, kecuali gaji, penyusutan &amp; asuransi kapal). Silakan ubah. Alasan yang sudah ditulis tidak hilang walau centang dilepas.</p>' +
      '<div class="lap-scroll"><table class="lap"><tr><th class="kiri">Bahas</th><th class="kiri">Description</th><th>' + blnThn(d.prev) + '</th><th>%</th><th>' + blnThn(d.cur) + '</th><th>%</th><th>Selisih</th><th>% Slsh</th></tr>';
    Lp.rows.forEach(function (r) {
      var v = r.vals;
      if ((r.t === 'acc' || r.t === 'sum') && Math.abs(v[0]) < 0.5 && Math.abs(v[1]) < 0.5) return;
      var tb = r.t !== 'acc', tot = r.t === 'tot' || r.t === 'f';
      var ind = Math.max(0, r.lv - 1) * 14 + (r.t === 'acc' ? 14 : 0);
      if (r.t === 'head') { h += '<tr class="hd"><td></td><td class="ak" style="padding-left:' + (ind + 6) + 'px">' + esc(r.label) + '</td><td colspan="6"></td></tr>'; return; }
      var sel = v[1] - v[0], ps = Math.abs(v[0]) > 0.5 ? sel / Math.abs(v[0]) : (Math.abs(v[1]) > 0.5 ? 1 : 0);
      var bisa = r.t === 'acc' && (HPP[r.no] || BO[r.no]), dipilih = bisa && pakaiAkun(r.no, r.label, v[0], v[1]), saran = bisa && L.rekomendasi(r.no, r.label, v[0], v[1]);
      function td(x, pc) { return '<td class="' + (x < -0.5 ? 'neg' : '') + '">' + (pc ? T.ribuan(x * 100, 2) + '%' : rb(x)) + '</td>'; }
      h += '<tr class="' + (tb ? 'tb ' : '') + (tot ? 'tot ' : '') + (dipilih ? 'dipilih' : '') + '"><td class="cek">' + (bisa ? '<input type="checkbox" data-bahas="' + r.no + '"' + (dipilih ? ' checked' : '') + '>' : '') + '</td>' +
        '<td class="ak" style="padding-left:' + (ind + 6) + 'px">' + esc(r.label) + (saran ? '<span class="badge-saran">disarankan</span>' : '') + '</td>' +
        td(v[0]) + td(pend[0] ? v[0] / pend[0] : 0, 1) + td(v[1]) + td(pend[1] ? v[1] / pend[1] : 0, 1) + td(sel) + td(ps, 1) + '</tr>';
    });
    return h + '</table></div>';
  }
  $('tmsLapIsi').addEventListener('change', function (e) {
    var no = e.target.dataset.bahas; if (!no) return;
    (d.item['akun:' + no] = d.item['akun:' + no] || {}).pakai = e.target.checked;
    e.target.closest('tr').classList.toggle('dipilih', e.target.checked); ubah();
  });
  function halamanHtml(html, s) {
    s = s || {}; var land = s.orient === 'landscape';
    var pt = function (tw) { return (tw / 20) + 'pt'; };
    return '<div class="hal" style="width:' + (land ? 842 : 595) + 'pt;min-height:' + (land ? 595 : 842) + 'pt;padding:' + pt(s.top || 1440) + ' ' + pt(s.right || 1134) + ' ' + pt(s.bottom || 1440) + ' ' + pt(s.left || 1440) + '">' + html + '</div>';
  }

  /* ============== 5. analisis & alasan ============== */
  function cfg(key) { return d.item[key] || (d.item[key] = {}); }
  function rAnalisis() {
    var box = $('tmsAnalisis'); if (!siap()) return belum(box);
    var m = M(), N = L.narasi(m, d), P = blnThn(d.prev), C = blnThn(d.cur), h = '';
    if (!d.saldoAwal) h += '<p class="banner">Saldo awal belum diisi: angka likuiditas dan solvabilitas belum benar.</p>';
    // a. kapal
    h += '<div class="bagian"><h3>a. Pendapatan per kapal</h3><div class="isi"><table class="kapal-tbl"><tr><th>Kapal</th><th>' + P + '</th><th>' + C + '</th><th>Trip</th><th class="kiri">Kalimat di laporan</th></tr>' +
      N.kapal.map(function (k) {
        return '<tr><td><b>' + esc(k.nama) + '</b></td><td>' + rb(k.p) + '</td><td>' + rb(k.c) + '</td><td>' + (k.tp || '–') + ' → ' + (k.tc || '–') + '</td><td class="teks">' + kotakTeks(k.key, k.teks) + '</td></tr>';
      }).join('') + '</table><p class="hint">Jumlah trip diisi di tab 3.</p></div></div>';
    // b & c akun
    h += bagianAkun('b. Harga pokok penjualan', N.hpp, 'hpp', 'mlk', 'Margin laba kotor', m);
    h += bagianAkun('c. Biaya operasional', N.bo, 'bo', 'mlo', 'Margin laba operasi', m);
    // kalimat lain
    var lain = [['lb', 'd. Laba bersih', N.lb], ['likIntro', '2. Likuiditas: pengantar', N.likIntro], ['lik.a', 'a) Rasio lancar', N.lik[0]], ['lik.b', 'b) Rasio cepat', N.lik[1]], ['lik.c', 'c) Rasio kas', N.lik[2]],
      ['solIntro', '3. Solvabilitas: pengantar', N.solIntro], ['sol.a', 'a) Utang terhadap ekuitas', N.sol[0]], ['sol.b', 'b) Liabilitas jk. panjang / aset', N.sol[1]], ['sol.c', 'c) Liabilitas jk. panjang / modal', N.sol[2]], ['sol.d', 'd) Financial leverage', N.sol[3]]];
    h += '<div class="bagian"><h3>Laba bersih, likuiditas &amp; solvabilitas</h3><div class="isi">' + lain.map(function (x) { return barisTeks(x[0], x[1], x[2]); }).join('') + '</div></div>';
    box.innerHTML = h; hakAkses();
  }
  function kotakTeks(key, teks) {
    var diedit = d.teks[key] != null && String(d.teks[key]).trim() !== '';
    return '<textarea rows="' + Math.max(3, Math.ceil(teks.length / 95)) + '" data-teks="' + esc(key) + '">' + esc(teks) + '</textarea>' +
      '<div class="saran">' + (diedit ? '<span class="badge kuning">diedit</span> <a href="#" class="bisa-edit" data-reset="' + esc(key) + '">kembalikan ke kalimat otomatis</a>' : '<span class="badge hijau">otomatis dari data</span>') + '</div>';
  }
  function barisTeks(key, label, teks) { return '<div class="baris-teks"><div class="lbl">' + esc(label) + '</div><div>' + kotakTeks(key, teks) + '</div></div>'; }
  function bagianAkun(judul, grp, kunciPembuka, kunciMargin, labelMargin, m) {
    var pakai = grp.items.filter(function (x) { return x.pakai; });
    var h = '<div class="bagian"><h3>' + judul + ' <span class="hint">(' + pakai.length + ' akun dibahas, atur di tab 4)</span></h3><div class="isi">' + barisTeks(kunciPembuka, 'Kalimat pembuka', grp.kalimat);
    if (!pakai.length) h += '<p class="hint">Belum ada akun yang dicentang di tab 4.</p>';
    pakai.forEach(function (x, i) { h += kartuAkun(x, i, m); });
    return h + barisTeks(kunciMargin, labelMargin, grp.margin) + '</div></div>';
  }
  function kartuAkun(x, i, m) {
    var dd = x.c - x.p, cls = dd > 0 ? 'naik' : dd < 0 ? 'turun' : '';
    var an = L.analisisAkun(m, x.no, d.prev, d.cur), top = an.drivers.filter(function (g) { return Math.abs(g.delta) > 0.5; }).slice(0, 6);
    var pct = x.p ? T.ribuan(Math.abs(dd / x.p) * 100, 1) + '%' : 'baru';
    var status = String(x.alasan).trim() || x.adaOverride || x.isBBM ? '<span class="badge hijau">siap</span>' : '<span class="badge kuning">alasan belum diisi</span>';
    var roman = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii', 'xiii', 'xiv', 'xv', 'xvi', 'xvii', 'xviii', 'xix', 'xx'][i] || (i + 1);
    var h = '<div class="kartu" data-key="' + esc(x.key) + '" data-no="' + x.no + '">' +
      '<div class="kartu-kepala"><span class="no">' + roman + '.</span><span class="nm">' + esc(x.nama) + '<br><small class="hint">' + T.titik(x.no) + '</small></span>' +
      '<span class="ang"><small>' + blnThn(d.prev) + '</small>' + rb(x.p) + '</span><span class="ang"><small>' + blnThn(d.cur) + '</small>' + rb(x.c) + '</span>' +
      '<span class="ang ' + cls + '"><small>Selisih</small>' + (dd > 0 ? '▲ ' : dd < 0 ? '▼ ' : '') + rb(Math.abs(dd)) + '</span><span class="ang ' + cls + '"><small>%</small>' + pct + '</span><span>' + status + '</span></div>' +
      '<div class="kartu-isi"><div class="kiri"><h4>Analisis sistem: pendorong perubahan</h4>' +
      (top.length ? '<table class="drv"><tr><th>Kelompok keterangan transaksi</th><th>' + blnThn(d.prev) + '</th><th>' + blnThn(d.cur) + '</th><th>Selisih</th></tr>' +
        top.map(function (g) { return '<tr><td>' + esc(g.label) + ' <span class="badge">' + g.sifat + '</span></td><td>' + rb(g.prev) + '</td><td>' + rb(g.cur) + '</td><td class="' + (g.delta > 0 ? 'naik' : 'turun') + '">' + rb(g.delta) + '</td></tr>'; }).join('') + '</table>' : '<p class="hint">Tidak ada transaksi.</p>') +
      '<p class="hint">Jumlah transaksi: ' + an.nPrev + ' → ' + an.nCur + '</p>' +
      '<h4>Saran alasan dari sistem</h4><div class="saran-box">' + (an.saran ? esc(an.saran) + '<div class="mt" style="margin-top:6px"><button class="btn kecil bisa-edit" data-pakaisaran>Pakai saran ini →</button></div>' : '<span class="hint">Tidak ada saran.</span>') + '</div>' +
      '<span hidden data-saranisi>' + esc(an.saran || '') + '</span></div>' +
      '<div class="kanan"><label>Alasan <span class="hint">(lanjutan dari "Hal ini disebabkan karena …")</span><textarea data-alasan rows="4" placeholder="contoh: terdapat perpanjangan SNPP kapal Gemilang 8">' + esc(x.alasan) + '</textarea></label>' +
      '<div class="opsi-kecil">' + (x.isBBM ? '<label><input type="checkbox" data-rincian' + (x.rincian ? ' checked' : '') + '> tampilkan tabel BBM per kapal</label>' : x.isOli ? '<label><input type="checkbox" data-rincian' + (x.rincian ? ' checked' : '') + '> tampilkan tabel pelumas</label>' :
        '<label><input type="checkbox" data-rincian' + (x.rincian ? ' checked' : '') + '> tampilkan tabel rincian GL</label><label>maks. <input type="number" min="1" max="200" data-maks value="' + x.maks + '"> baris</label>') + '</div>' +
      '<div><div class="opsi-kecil"><b>Kalimat di laporan</b>' + (x.adaOverride ? '<span class="badge kuning">diedit manual</span><a href="#" class="bisa-edit" data-reset="' + esc(x.key) + '">kembalikan otomatis</a>' : '<a href="#" class="bisa-edit" data-editkal>edit manual</a>') + '</div>' +
      (x.adaOverride ? '<textarea rows="5" data-teks="' + esc(x.key) + '">' + esc(x.teks) + '</textarea>' : '<div class="kalimat" data-kalimat>' + esc(x.teks) + '</div>') + '</div></div></div></div>';
    return h;
  }
  function perbaruiKalimat(kartu) {
    var key = kartu.dataset.key, N = L.narasi(M(), d);
    var x = N.hpp.items.concat(N.bo.items).filter(function (i) { return i.key === key; })[0];
    var el = kartu.querySelector('[data-kalimat]'); if (x && el) el.textContent = x.teks;
    var st = kartu.querySelector('.kartu-kepala > span:last-child');
    if (x && st) st.innerHTML = String(x.alasan).trim() || x.adaOverride || x.isBBM ? '<span class="badge hijau">siap</span>' : '<span class="badge kuning">alasan belum diisi</span>';
  }
  var tunda = null;
  $('tmsAnalisis').addEventListener('input', function (e) {
    var t = e.target, k = t.closest('.kartu');
    if (t.dataset.teks != null) { d.teks[t.dataset.teks] = t.value; ubah(); return; }
    if (k && t.dataset.alasan != null) { cfg(k.dataset.key).alasan = t.value; ubah(); clearTimeout(tunda); tunda = setTimeout(function () { perbaruiKalimat(k); }, 250); }
    if (k && t.dataset.maks != null) { cfg(k.dataset.key).maks = Math.max(1, +t.value || 15); ubah(); }
  });
  $('tmsAnalisis').addEventListener('change', function (e) {
    var t = e.target, k = t.closest('.kartu');
    if (k && t.dataset.rincian != null) { cfg(k.dataset.key).rincian = t.checked; ubah(); perbaruiKalimat(k); }
  });
  $('tmsAnalisis').addEventListener('click', function (e) {
    var t = e.target, k = t.closest('.kartu');
    if (t.dataset.reset) { e.preventDefault(); delete d.teks[t.dataset.reset]; ubah(); var y = window.scrollY; rAnalisis(); window.scrollTo(0, y); }
    if (t.dataset.pakaisaran != null && k) {
      var s = k.querySelector('[data-saranisi]').textContent, ta = k.querySelector('[data-alasan]');
      ta.value = s; cfg(k.dataset.key).alasan = s; ubah(); perbaruiKalimat(k); ta.focus();
    }
    if (t.dataset.editkal != null && k) {
      e.preventDefault();
      var kal = k.querySelector('[data-kalimat]'), ta2 = document.createElement('textarea');
      ta2.rows = 5; ta2.value = kal.textContent; ta2.dataset.teks = k.dataset.key; kal.replaceWith(ta2); ta2.focus();
    }
  });

  /* ============== 6. catatan ============== */
  function rCatatan() {
    $('tmsCatatan').value = d.catatan == null ? L.CATATAN_DEFAULT : d.catatan;
    if (!siap()) { $('asdpInfo').textContent = 'Isi GL untuk menghitung piutang ASDP otomatis.'; return; }
    var def = L.asdpDefault(M(), d);
    $('asdpPakai').checked = d.asdp.pakai !== false;
    $('asdpNilai').value = rb(d.asdp.nilai != null && d.asdp.nilai !== '' ? d.asdp.nilai : def.nilai);
    $('asdpTanggal').value = d.asdp.tanggal || def.tanggal;
    $('asdpInfo').innerHTML = 'Otomatis: piutang ASDP yang terbentuk (debit) di ' + blnThn(d.cur) + ' = Rp ' + rb(def.nilai) + '; tanggal pelunasan standar tanggal 2 bulan berikutnya. Silakan ubah bila berbeda.';
    kalimatAsdp();
  }
  function kalimatAsdp() { var c = L.catatan(M(), d)[0]; $('asdpKalimat').textContent = d.asdp.pakai === false ? '(tidak ditampilkan)' : (c ? '∗ ' + c.teks : ''); }
  $('asdpPakai').addEventListener('change', function () { d.asdp.pakai = this.checked; ubah(); kalimatAsdp(); });
  $('asdpNilai').addEventListener('change', function () { d.asdp.nilai = this.value.trim() === '' ? null : E.parseNumber(this.value); this.value = this.value.trim() === '' ? '' : rb(d.asdp.nilai); ubah(); kalimatAsdp(); });
  $('asdpTanggal').addEventListener('change', function () { d.asdp.tanggal = this.value; ubah(); kalimatAsdp(); });
  $('tmsCatatan').addEventListener('input', function () { d.catatan = this.value; ubah(); });
  $('catatanDefault').addEventListener('click', function () { if (!confirm('Ganti catatan dengan teks standar?')) return; d.catatan = L.CATATAN_DEFAULT; $('tmsCatatan').value = d.catatan; ubah(); });

  /* ============== 7. pratinjau & unduh ============== */
  function bangun() { var H = L.blok(M(), d, window.TMSGrafik); return H; }
  function rUnduh() {
    var box = $('tmsRingkas'); $('tmsPratinjau').innerHTML = '';
    if (!siap()) return belum(box);
    var m = M(), R = m.rasio(d.prev, d.cur), a = R[0]._, b = R[1]._, N = L.narasi(m, d);
    function brs(l, x, y) { return '<tr><td>' + l + '</td><td class="n">' + rb(x) + '</td><td class="n">' + rb(y) + '</td><td class="n">' + rb(y - x) + '</td></tr>'; }
    var semua = N.hpp.items.concat(N.bo.items).filter(function (x) { return x.pakai; });
    var tanpa = semua.filter(function (x) { return !String(x.alasan).trim() && !x.adaOverride && !x.isBBM; }).map(function (x) { return x.nama; });
    var tripKosong = N.kapal.filter(function (k) { return !k.tp || !k.tc; }).map(function (k) { return k.nama; });
    box.innerHTML = '<div class="ringkas-grid"><div><table class="data ringkas"><tr><th></th><th class="n">' + blnThn(d.prev) + '</th><th class="n">' + blnThn(d.cur) + '</th><th class="n">Selisih</th></tr>' +
      brs('Pendapatan', a.pend, b.pend) + brs('Laba kotor', a.lk, b.lk) + brs('Laba operasi', a.lo, b.lo) + brs('Laba bersih', a.lb, b.lb) + (d.saldoAwal ? brs('Total aset', a.ta, b.ta) : '') + '</table></div><div>' +
      '<p><b>Isi laporan:</b> Cover, Daftar Isi, A. Narasi (' + semua.length + ' akun dibahas)' + (d.impor.akl ? ', B. Arus Kas Langsung' : '') + (d.impor.aktl ? ', C. Arus Kas Tidak Langsung' : '') + (d.impor.hutang ? ', D. Hutang Beredar' : '') + ', E. Rasio, F. Laba Rugi, G. Neraca, H. Laba Rugi per Departemen.</p>' +
      (tanpa.length ? '<p class="warn">Belum ada alasan: ' + tanpa.map(esc).join(', ') + '.</p>' : '<p class="cek-ok">✓ Semua akun yang dibahas sudah beralasan.</p>') +
      (tripKosong.length ? '<p class="warn">Jumlah trip belum diisi untuk: ' + tripKosong.map(esc).join(', ') + ' (tab 3).</p>' : '') +
      (!d.saldoAwal ? '<p class="cek-gagal">Saldo awal belum diisi: neraca dan rasio akan salah.</p>' : '') + '</div></div>';
  }
  $('tmsPratinjauBtn').addEventListener('click', function () {
    if (!siap()) return;
    try {
      var H = bangun();
      $('tmsPratinjau').innerHTML = L.keHtml(H.blok, { urlGambar: urlGambar, sectAkhir: H.sectAkhir }).map(function (h) { return halamanHtml(h.html, h.sect); }).join('');
    } catch (e) { console.error(e); A.gagal(e); }
  });
  $('tmsWord').addEventListener('click', function () {
    if (!siap()) { alert('Isi GL terlebih dahulu.'); return; }
    try {
      var H = bangun();
      var bytes = DocxMaker.buat(H.blok, { font: 'Calibri', sz: 12, sect: H.sectAkhir, updateFields: true, judul: 'Hasil Analisis Laporan Keuangan ' + blnThn(d.prev) + ' - ' + blnThn(d.cur) });
      var nama = (ml.judul || 'Laporan').replace(/[^A-Za-z0-9À-ž _.-]+/g, ' ').replace(/\s+/g, ' ').trim();
      A.unduh(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), nama + '.docx');
    } catch (e) { console.error(e); A.gagal(e); }
  });

  window.TMSUI = { buka: buka, dataBaru: dataBaru };
})();
