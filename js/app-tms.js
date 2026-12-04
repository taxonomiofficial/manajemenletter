/* Editor "Laporan TMS": unggah GL & neraca, data operasional, alasan per akun, unduh Word */
(function () {
  'use strict';
  var A = window.MLApp, E = window.MLEngine, T = window.TMS, L = window.TMSLaporan;
  var $ = function (id) { return document.getElementById(id); };
  var esc = A.esc;
  var ml = null, d = null, model = null, modelVer = -1, ver = 0, tab = 'k1', neracaMentah = null;

  function rb(n, dec) { return T.ribuan(n || 0, dec || 0); }
  function blnThn(p) { return p ? L.blnThn(p) : ''; }
  function ubah() { A.ubah(); }
  function M() {
    if (!d.gl) return null;
    if (modelVer !== ver || !model) { model = new T.Model({ gl: d.gl, saldoAwal: d.saldoAwal }); modelVer = ver; }
    return model;
  }

  /* ============== data baru (dengan isian dari ML sebelumnya) ============== */
  function dataBaru(klien, list) {
    var base = { jenis: 'tms', versi: 1, perusahaan: klien || '', identitas: { klien: klien || '' }, prev: '', cur: '', gl: null, saldoAwal: null, impor: {},
      operasional: { trip: {}, bbmLiter: {}, oli: {}, omsetBulanan: {}, omsetKapal: {} }, item: {}, teks: {}, catatan: '' };
    var k = String(klien || '').trim().toLowerCase();
    var lalu = (list || []).filter(function (r) { return k && String(r.klien || '').trim().toLowerCase() === k; })[0];
    if (!lalu) return Promise.resolve(base);
    return A.ST.ambil(lalu.id).then(function (row) {
      var o = row.data || {};
      if (o.jenis === 'tms') {
        base.catatan = o.catatan || '';
        base.perusahaan = o.perusahaan || base.perusahaan;
        base.operasional.omsetBulanan = (o.operasional || {}).omsetBulanan || {};
        base.operasional.omsetKapal = (o.operasional || {}).omsetKapal || {};
        // trip & liter bulan berjalan ML lalu = periode pembanding ML baru
        ['trip', 'bbmLiter', 'oli'].forEach(function (key) {
          var src = (o.operasional || {})[key] || {};
          Object.keys(src).forEach(function (kp) { if (src[kp] && src[kp].c != null) base.operasional[key][kp] = { p: src[kp].c }; });
        });
        base.dariML = row.judul;
      }
      return base;
    }).catch(function () { return base; });
  }

  /* ============== buka editor ============== */
  function buka(m) {
    ml = m; d = m.data; ver++; neracaMentah = null;
    d.operasional = d.operasional || { trip: {}, bbmLiter: {}, oli: {}, omsetBulanan: {}, omsetKapal: {} };
    ['trip', 'bbmLiter', 'oli', 'omsetBulanan', 'omsetKapal'].forEach(function (k) { d.operasional[k] = d.operasional[k] || {}; });
    d.item = d.item || {}; d.teks = d.teks || {}; d.impor = d.impor || {};
    A.view('vTms');
    $('tmsJudul').value = m.judul;
    $('tmsPerusahaan').value = d.perusahaan || '';
    $('tmsCatatan').value = d.catatan || '';
    $('tmsReadonly').classList.toggle('hidden', A.bisaEdit());
    pilihTab(d.gl && d.saldoAwal ? 'k4' : d.gl ? 'k2' : 'k1');
  }

  function pilihTab(t) {
    tab = t;
    document.querySelectorAll('#tmsTabs button').forEach(function (b) { b.classList.toggle('aktif', b.dataset.tab === t); });
    ['k1', 'k2', 'k3', 'k4', 'k5', 'k6'].forEach(function (k) { $(k).classList.toggle('hidden', k !== t); });
    try {
      ({ k1: rIdentitas, k2: rData, k3: rOperasional, k4: rAnalisis, k6: rUnduh })[t] && ({ k1: rIdentitas, k2: rData, k3: rOperasional, k4: rAnalisis, k6: rUnduh })[t]();
    } catch (e) { console.error(e); A.gagal(e); }
    hakAkses();
  }
  $('tmsTabs').addEventListener('click', function (e) { if (e.target.dataset.tab) pilihTab(e.target.dataset.tab); });
  document.querySelectorAll('[data-tmske]').forEach(function (b) { b.addEventListener('click', function () { pilihTab(b.dataset.tmske); window.scrollTo(0, 0); }); });
  function hakAkses() {
    var ro = !A.bisaEdit();
    document.querySelectorAll('#vTms input, #vTms textarea, #vTms select').forEach(function (el) { if (!el.closest('.tabs')) el.disabled = ro; });
    document.querySelectorAll('#vTms .bisa-edit').forEach(function (el) { el.classList.toggle('hidden', ro); });
  }

  $('tmsKembali').addEventListener('click', function () {
    var lanjut = A.S.kotor ? A.simpanSekarang() : Promise.resolve();
    lanjut.then(A.tampilDaftar).catch(function (e) { if (confirm('Perubahan terakhir belum tersimpan (' + e.message + '). Tetap kembali?')) A.tampilDaftar(); });
  });
  $('tmsJudul').addEventListener('input', function () { ml.judul = this.value.trim() || 'Tanpa judul'; ubah(); });
  $('tmsPerusahaan').addEventListener('input', function () { d.perusahaan = this.value; d.identitas = { klien: this.value }; ubah(); });
  $('tmsCatatan').addEventListener('input', function () { d.catatan = this.value; ubah(); });

  /* ============== tab 1: identitas ============== */
  function rIdentitas() {
    var per = d.gl ? d.gl.periode : [];
    var opts = per.map(function (p) { return '<option value="' + p + '">' + blnThn(p) + '</option>'; }).join('') || '<option value="">(unggah GL dulu)</option>';
    $('tmsPrev').innerHTML = opts; $('tmsCur').innerHTML = opts;
    $('tmsPrev').value = d.prev || ''; $('tmsCur').value = d.cur || '';
  }
  ['tmsPrev', 'tmsCur'].forEach(function (id) {
    $(id).addEventListener('change', function () {
      var a = $('tmsPrev').value, b = $('tmsCur').value;
      if (a === b) { alert('Periode pembanding dan berjalan harus berbeda.'); rIdentitas(); return; }
      d.prev = a < b ? a : b; d.cur = a < b ? b : a; ver++; ubah(); rIdentitas();
    });
  });

  /* ============== tab 2: data ============== */
  function bacaWorkbook(file) {
    return new Promise(function (res, rej) {
      var ext = file.name.split('.').pop().toLowerCase(), rd = new FileReader();
      if (file.size > 30 * 1024 * 1024) return rej(new Error('File terlalu besar (maks. 30 MB).'));
      if (ext === 'csv' || ext === 'txt') { rd.onload = function () { res({ CSV: E.parseCSV(rd.result) }); }; rd.readAsText(file); return; }
      if (typeof XLSX === 'undefined') return rej(new Error('Pustaka pembaca Excel belum termuat (periksa koneksi internet).'));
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

  document.querySelectorAll('#k2 .unggah-kotak input[type=file]').forEach(function (inp) {
    inp.addEventListener('change', function () {
      var f = inp.files[0], jenis = inp.closest('.unggah-kotak').dataset.jenis; inp.value = '';
      if (!f) return;
      var st = inp.closest('.unggah-kotak').querySelector('.status'); st.innerHTML = 'Membaca ' + esc(f.name) + '…';
      bacaWorkbook(f).then(function (sheets) { prosesFile(jenis, f.name, sheets); }).catch(function (e) { st.innerHTML = '<span class="err">' + esc(e.message) + '</span>'; });
    });
  });

  function prosesFile(jenis, nama, sheets) {
    var names = Object.keys(sheets);
    if (jenis === 'gl') {
      var best = null;
      names.forEach(function (n) { try { var g = T.bacaGL(sheets[n]); if (!best || g.baris.length > best.baris.length) best = g; } catch (e) { /* lewati */ } });
      if (!best || !best.baris.length) throw new Error('Tidak ditemukan data GL di file ini.');
      best.nama = nama; d.gl = best;
      if (best.periode.indexOf(d.prev) < 0 || best.periode.indexOf(d.cur) < 0) {
        d.prev = best.periode[best.periode.length - 2] || best.periode[0]; d.cur = best.periode[best.periode.length - 1];
      }
      ver++; sinkronOmset();
      if (neracaMentah) pakaiKolomNeraca(defaultKolom(neracaMentah));
    } else if (jenis === 'neraca') {
      var pick = names.filter(function (n) { return /^nr$/i.test(n.trim()); })[0];
      var cand = pick ? [pick] : names, bestN = null;
      cand.forEach(function (n) { var r = T.bacaNeraca(sheets[n]); if (!bestN || Object.keys(r.akun).length > Object.keys(bestN.akun).length) bestN = r; });
      if (!bestN || !Object.keys(bestN.akun).length || !bestN.kolom.length) throw new Error('Tidak ditemukan saldo neraca (kolom nomor akun & nilai) di file ini.');
      bestN.nama = nama; neracaMentah = bestN; d.neracaFile = bestN;
      pakaiKolomNeraca(defaultKolom(bestN));
    } else {
      var lap = null, err = null;
      for (var i = 0; i < names.length && !lap; i++) { try { lap = L.bacaLaporanAccurate(sheets[names[i]]); } catch (e) { err = e; } }
      if (!lap) throw err || new Error('Format laporan tidak dikenali.');
      lap.nama = nama; d.impor[jenis] = lap;
    }
    ubah(); rData();
  }
  function defaultKolom(n) {
    var target = d.prev ? T.prevPeriod(d.prev) : null;
    var k = n.kolom.filter(function (c) { return c.periode === target; })[0] || n.kolom[0];
    return k.i;
  }
  function pakaiKolomNeraca(i) {
    var n = neracaMentah || d.neracaFile; if (!n) return;
    var k = n.kolom.filter(function (c) { return c.i === +i; })[0] || n.kolom[0];
    var sa = { periode: k.periode || (d.prev ? T.prevPeriod(d.prev) : ''), akun: {}, laba: n.laba[k.i] || 0, nama: n.nama, kolom: k.label, kolomI: k.i };
    Object.keys(n.akun).forEach(function (no) { sa.akun[no] = n.akun[no][k.i] || 0; });
    d.saldoAwal = sa; ver++;
  }

  function rData() {
    document.querySelectorAll('#k2 .unggah-kotak').forEach(function (box) {
      var j = box.dataset.jenis, st = box.querySelector('.status'), h = '', ada = false;
      if (j === 'gl' && d.gl) { ada = true; h = '<b>' + esc(d.gl.nama || 'GL') + '</b><br>' + rb(d.gl.baris.length) + ' baris · ' + d.gl.periode.map(blnThn).join(', '); }
      if (j === 'neraca' && d.saldoAwal) {
        ada = true;
        var n = neracaMentah || d.neracaFile;
        h = '<b>' + esc(d.saldoAwal.nama || 'Neraca') + '</b><br>Saldo per akhir <b>' + blnThn(d.saldoAwal.periode) + '</b> · ' + Object.keys(d.saldoAwal.akun).length + ' akun';
        if (n && n.kolom.length > 1) h += '<br><label class="inline">Kolom saldo <select data-kolom>' + n.kolom.map(function (c) { return '<option value="' + c.i + '"' + (c.i === d.saldoAwal.kolomI ? ' selected' : '') + '>' + esc(c.label) + '</option>'; }).join('') + '</select></label>';
        var harus = d.prev ? T.prevPeriod(d.prev) : null;
        if (harus && d.saldoAwal.periode !== harus) h += '<br><span class="warn">Saldo awal seharusnya per akhir ' + blnThn(harus) + ' (sebelum periode pembanding).</span>';
      }
      if (d.impor && d.impor[j]) { ada = true; h = '<b>' + esc(d.impor[j].nama || '') + '</b><br>' + d.impor[j].rows.length + ' baris · ' + esc((d.impor[j].judul || []).slice(1, 2).join('')); }
      if (ada) h += '<br><a href="#" class="bisa-edit" data-hapus="' + j + '">Hapus</a>';
      st.innerHTML = h || '<span class="hint">Belum ada file.</span>';
      box.classList.toggle('ada', ada);
    });
    rCek(); hakAkses();
  }
  $('k2').addEventListener('change', function (e) { if (e.target.dataset.kolom != null) { pakaiKolomNeraca(e.target.value); ubah(); rData(); } });
  $('k2').addEventListener('click', function (e) {
    var j = e.target.dataset.hapus; if (!j) return; e.preventDefault();
    if (!confirm('Hapus file ini dari laporan?')) return;
    if (j === 'gl') d.gl = null; else if (j === 'neraca') { d.saldoAwal = null; d.neracaFile = null; neracaMentah = null; } else delete d.impor[j];
    ver++; ubah(); rData();
  });

  function rCek() {
    var box = $('tmsCek'), m = M();
    if (!m) { box.classList.add('hidden'); return; }
    var h = [];
    if (m.akunTakDikenal.length) h.push('<span class="cek-gagal">Akun di GL yang belum ada di struktur laporan:</span> ' + m.akunTakDikenal.map(function (a) { return esc(T.titik(a.no) + ' ' + a.nama); }).join('; ') + '. Hubungi pengembang untuk menambahkannya.');
    else h.push('<span class="cek-ok">✓ Semua ' + Object.keys(m.namaAkun).length + ' akun di GL terpetakan.</span>');
    if (d.saldoAwal && d.prev && d.cur) {
      var N = m.laporan('NR', [{ p: d.prev }, { p: d.cur }]).byLabel;
      [0, 1].forEach(function (i) {
        var a = N[i]['Jumlah Aktiva'], k = N[i]['Jumlah Kewajiban dan Ekuitas'], ok = Math.abs(a - k) < 1;
        h.push((ok ? '<span class="cek-ok">✓ Neraca ' + blnThn(i ? d.cur : d.prev) + ' seimbang</span>' : '<span class="cek-gagal">✗ Neraca ' + blnThn(i ? d.cur : d.prev) + ' tidak seimbang (selisih ' + rb(a - k) + ')</span>') + ': Jumlah Aktiva ' + rb(a));
      });
    } else if (!d.saldoAwal) h.push('<span class="warn">Neraca saldo awal belum diunggah. Neraca dan rasio likuiditas/solvabilitas belum bisa dihitung.</span>');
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

  /* ============== tab 3: data operasional ============== */
  function inp(path, val, cls, auto) {
    return '<input data-op="' + esc(path) + '" class="' + (cls || '') + (auto ? ' auto' : '') + '" value="' + (val == null || val === '' ? '' : esc(rb(val, String(val).indexOf('.') >= 0 && Math.abs(val) < 1e7 ? 2 : 0))) + '"' + (auto ? ' readonly title="Otomatis dari GL"' : '') + ' inputmode="decimal">';
  }
  function get(path) { return path.split('|').reduce(function (o, k) { return o == null ? undefined : o[k]; }, d.operasional); }
  function set(path, v) {
    var ks = path.split('|'), o = d.operasional;
    for (var i = 0; i < ks.length - 1; i++) { if (o[ks[i]] == null || typeof o[ks[i]] !== 'object') o[ks[i]] = /^\d+$/.test(ks[i + 1]) ? [] : {}; o = o[ks[i]]; }
    o[ks[ks.length - 1]] = v;
  }
  function rOperasional() {
    var box = $('tmsOperasional'), m = M();
    if (!m || !d.prev) { box.innerHTML = '<p class="hint">Unggah GL di tab 2 terlebih dahulu.</p>'; return; }
    var kapal = m.kapal(), P = d.prev, C = d.cur, h = '';
    h += '<h3>Jumlah trip per kapal</h3><table class="op-tabel"><tr><th rowspan="2">Kapal</th><th colspan="3">' + blnThn(P) + '</th><th colspan="3">' + blnThn(C) + '</th></tr><tr><th>Reguler</th><th>Nyisip</th><th>Ekstra</th><th>Reguler</th><th>Nyisip</th><th>Ekstra</th></tr>' +
      kapal.map(function (k) { return '<tr><td class="kiri">' + esc(T.judulKapal(k)) + '</td>' + ['p', 'c'].map(function (s) { return ['reg', 'nyisip', 'ekstra'].map(function (f) { var pth = 'trip|' + k + '|' + s + '|' + f; return '<td>' + inp(pth, get(pth), 'kecil') + '</td>'; }).join(''); }).join('') + '</tr>'; }).join('') + '</table>';
    h += '<h3>Pemakaian BBM (liter)</h3><table class="op-tabel"><tr><th>Kapal</th><th>' + blnThn(P) + '</th><th>' + blnThn(C) + '</th></tr>' +
      kapal.map(function (k) { return '<tr><td class="kiri">' + esc(T.judulKapal(k)) + '</td>' + ['p', 'c'].map(function (s) { var pth = 'bbmLiter|' + k + '|' + s; return '<td>' + inp(pth, get(pth)) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table>';
    h += '<h3>Pemakaian pelumas</h3><table class="op-tabel"><tr><th>Kapal</th><th>Periode</th><th>SAE 40 (liter)</th><th>SAE 40 (Rp)</th><th>SAE 10 (liter)</th><th>SAE 10 (Rp)</th></tr>' +
      kapal.map(function (k) { return ['p', 'c'].map(function (s, i) { return '<tr>' + (i ? '' : '<td class="kiri" rowspan="2">' + esc(T.judulKapal(k)) + '</td>') + '<td class="kiri">' + blnThn(s === 'p' ? P : C) + '</td>' + ['q40', 'rp40', 'q10', 'rp10'].map(function (f) { var pth = 'oli|' + k + '|' + s + '|' + f; return '<td>' + inp(pth, get(pth), f.charAt(0) === 'q' ? 'kecil' : '') + '</td>'; }).join('') + '</tr>'; }).join(''); }).join('') + '</table>';
    var y = +C.slice(0, 4), glM = {}; m.periode.forEach(function (p) { glM[p] = 1; });
    var bl = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    function isAuto(th, i) { return !!glM[th + '-' + (i < 9 ? '0' : '') + (i + 1)]; }
    h += '<h3>Omset bulanan (grafik "Perbandingan Omset")</h3><div class="tablewrap"><table class="op-tabel"><tr><th>Tahun</th>' + bl.map(function (b) { return '<th>' + b + '</th>'; }).join('') + '</tr>' +
      [y - 1, y].map(function (th) { return '<tr><td>' + th + '</td>' + bl.map(function (b, i) { var pth = 'omsetBulanan|' + th + '|' + i; return '<td>' + inp(pth, get(pth), '', isAuto(th, i)) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table></div>';
    h += '<h3>Omset per kapal ' + y + ' (grafik "Omzet per Kapal")</h3><div class="tablewrap"><table class="op-tabel"><tr><th>Kapal</th>' + bl.map(function (b) { return '<th>' + b + '</th>'; }).join('') + '</tr>' +
      kapal.map(function (k) { return '<tr><td class="kiri">' + esc(T.judulKapal(k)) + '</td>' + bl.map(function (b, i) { var pth = 'omsetKapal|' + y + '|' + k + '|' + i; return '<td>' + inp(pth, get(pth), '', isAuto(y, i)) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table></div>';
    box.innerHTML = h; hakAkses();
  }
  $('tmsOperasional').addEventListener('change', function (e) {
    var t = e.target; if (!t.dataset.op || t.readOnly) return;
    var v = t.value.trim() === '' ? null : E.parseNumber(t.value);
    set(t.dataset.op, v); ubah();
    t.value = v == null ? '' : rb(v, Math.abs(v) < 1e7 && v % 1 ? 2 : 0);
  });

  /* ============== tab 4: analisis & alasan ============== */
  var nar = null;
  function hitungNarasi() { nar = L.narasi(M(), d); return nar; }

  function areaTeks(key, teks, label) {
    var diedit = d.teks[key] != null && String(d.teks[key]).trim() !== '';
    return '<div class="teks-edit" data-key="' + esc(key) + '">' + (label ? '<div class="opsi-kecil"><b>' + esc(label) + '</b>' + (diedit ? ' <span class="badge kuning">diedit</span> <a href="#" class="bisa-edit" data-reset="' + esc(key) + '">kembalikan otomatis</a>' : ' <span class="badge hijau">otomatis</span>') + '</div>' : '') +
      '<textarea rows="' + Math.max(3, Math.ceil(teks.length / 110)) + '" data-teks="' + esc(key) + '">' + esc(teks) + '</textarea></div>';
  }
  function itemAkun(x, m) {
    var dd = x.c - x.p, cls = dd > 0 ? 'naik' : dd < 0 ? 'turun' : '';
    var pct = x.p ? ' (' + (dd >= 0 ? '+' : '−') + T.ribuan(Math.abs(dd / x.p) * 100, 1) + '%)' : '';
    var n = m.rincian(d.cur, x.no).length;
    var h = '<div class="akun-item' + (x.pakai ? '' : ' mati') + '" data-key="' + esc(x.key) + '" data-no="' + x.no + '">' +
      '<div class="akun-baris"><label class="inline"><input type="checkbox" data-pakai' + (x.pakai ? ' checked' : '') + '> <span class="nm">' + esc(x.nama) + '</span></label>' +
      '<span class="hint">' + rb(x.p) + ' → ' + rb(x.c) + '</span> <span class="' + cls + '">' + (dd > 0 ? '▲ ' : dd < 0 ? '▼ ' : '') + rb(Math.abs(dd)) + pct + '</span></div>';
    if (x.pakai) {
      h += '<div class="akun-detail"><div><label>Alasan (lanjutan dari "Hal ini disebabkan karena …")<textarea data-alasan rows="3" placeholder="contoh: terdapat perpanjangan SNPP kapal Gemilang 8">' + esc(x.alasan) + '</textarea></label>' +
        '<div class="saran" data-saran></div>' +
        '<div class="opsi-kecil">' + (x.isBBM ? '<label><input type="checkbox" data-rincian' + (x.rincian ? ' checked' : '') + '> tabel BBM per kapal</label>' : x.isOli ? '<label><input type="checkbox" data-rincian' + (x.rincian ? ' checked' : '') + '> tabel pelumas per kapal</label>' :
          '<label><input type="checkbox" data-rincian' + (x.rincian ? ' checked' : '') + '> tabel rincian GL</label><label>maks. <input type="number" min="1" max="200" data-maks value="' + x.maks + '"> baris</label><span class="hint">(' + n + ' transaksi bulan ini)</span>') + '</div></div>' +
        '<div><div class="opsi-kecil"><b>Kalimat di laporan</b>' + (x.adaOverride ? ' <span class="badge kuning">diedit manual</span> <a href="#" class="bisa-edit" data-reset="' + esc(x.key) + '">kembalikan otomatis</a>' : '') + ' <a href="#" class="bisa-edit" data-editkal>edit kalimat lengkap</a></div>' +
        '<div class="kalimat" data-kalimat>' + esc(x.teks) + '</div></div></div>';
    }
    return h + '</div>';
  }
  function rAnalisis() {
    var box = $('tmsAnalisis'), m = M();
    if (!m || !d.prev) { box.innerHTML = '<p class="hint">Unggah GL di tab 2 terlebih dahulu.</p>'; return; }
    var N = hitungNarasi(), h = '';
    if (!d.saldoAwal) h += '<p class="banner">Neraca saldo awal belum diunggah, sehingga angka likuiditas dan solvabilitas belum benar.</p>';
    h += '<div class="bagian"><h3>a. Pendapatan / omset per kapal</h3><div class="isi">' + N.kapal.map(function (k) { return areaTeks(k.key, k.teks, k.nama); }).join('') + '</div></div>';
    h += '<div class="bagian"><h3>b. Harga pokok penjualan</h3><div class="isi">' + areaTeks('hpp', N.hpp.kalimat, 'Kalimat pembuka') +
      N.hpp.items.filter(function (x) { return Math.abs(x.p) > 0.5 || Math.abs(x.c) > 0.5; }).map(function (x) { return itemAkun(x, m); }).join('') + areaTeks('mlk', N.hpp.margin, 'Margin laba kotor') + '</div></div>';
    h += '<div class="bagian"><h3>c. Biaya operasional</h3><div class="isi">' + areaTeks('bo', N.bo.kalimat, 'Kalimat pembuka') +
      N.bo.items.filter(function (x) { return Math.abs(x.p) > 0.5 || Math.abs(x.c) > 0.5; }).map(function (x) { return itemAkun(x, m); }).join('') + areaTeks('mlo', N.bo.margin, 'Margin laba operasi') + '</div></div>';
    h += '<div class="bagian"><h3>d. Laba bersih</h3><div class="isi">' + areaTeks('lb', N.lb, '') + '</div></div>';
    h += '<div class="bagian"><h3>2. Analisis likuiditas</h3><div class="isi">' + areaTeks('likIntro', N.likIntro, 'Pengantar') + ['a', 'b', 'c'].map(function (k, i) { return areaTeks('lik.' + k, N.lik[i], k + ')'); }).join('') + '</div></div>';
    h += '<div class="bagian"><h3>3. Analisis solvabilitas</h3><div class="isi">' + areaTeks('solIntro', N.solIntro, 'Pengantar') + ['a', 'b', 'c', 'd'].map(function (k, i) { return areaTeks('sol.' + k, N.sol[i], k + ')'); }).join('') + '</div></div>';
    box.innerHTML = h;
    // saran alasan (dihitung setelah tampil agar tidak menahan layar)
    setTimeout(function () {
      box.querySelectorAll('.akun-item [data-saran]').forEach(function (el) {
        var it = el.closest('.akun-item'), s = L.saranAlasan(m, it.dataset.no, d.prev, d.cur);
        el.innerHTML = s ? 'Saran sistem: ' + esc(s) + ' <a href="#" class="bisa-edit" data-pakaisaran>Pakai saran</a>' : '';
        el.dataset.isi = s;
      });
      hakAkses();
    }, 0);
    hakAkses();
  }
  function cfg(key) { return d.item[key] || (d.item[key] = {}); }
  function perbaruiKalimat(itemEl) {
    var key = itemEl.dataset.key, N = hitungNarasi();
    var x = N.hpp.items.concat(N.bo.items).filter(function (i) { return i.key === key; })[0];
    var el = itemEl.querySelector('[data-kalimat]'); if (x && el) el.textContent = x.teks;
  }
  var tunda = null;
  $('tmsAnalisis').addEventListener('input', function (e) {
    var t = e.target, it = t.closest('.akun-item');
    if (t.dataset.teks != null) { d.teks[t.dataset.teks] = t.value; ubah(); return; }
    if (it && t.dataset.alasan != null) { cfg(it.dataset.key).alasan = t.value; ubah(); clearTimeout(tunda); tunda = setTimeout(function () { perbaruiKalimat(it); }, 250); }
    if (it && t.dataset.maks != null) { cfg(it.dataset.key).maks = Math.max(1, +t.value || 15); ubah(); }
  });
  $('tmsAnalisis').addEventListener('change', function (e) {
    var t = e.target, it = t.closest('.akun-item'); if (!it) return;
    if (t.dataset.pakai != null) { cfg(it.dataset.key).pakai = t.checked; ubah(); rAnalisisPertahankan(); }
    if (t.dataset.rincian != null) { cfg(it.dataset.key).rincian = t.checked; ubah(); perbaruiKalimat(it); }
  });
  $('tmsAnalisis').addEventListener('click', function (e) {
    var t = e.target, it = t.closest('.akun-item');
    if (t.dataset.reset) { e.preventDefault(); delete d.teks[t.dataset.reset]; ubah(); rAnalisisPertahankan(); }
    if (t.dataset.pakaisaran != null && it) {
      e.preventDefault();
      var s = t.closest('[data-saran]').dataset.isi, ta = it.querySelector('[data-alasan]');
      ta.value = s; cfg(it.dataset.key).alasan = s; ubah(); perbaruiKalimat(it);
    }
    if (t.dataset.editkal != null && it) {
      e.preventDefault();
      var key = it.dataset.key, kal = it.querySelector('[data-kalimat]');
      if (kal.tagName === 'TEXTAREA') return;
      var ta2 = document.createElement('textarea'); ta2.rows = 5; ta2.value = kal.textContent; ta2.dataset.teks = key; ta2.setAttribute('data-kalimat', '');
      kal.replaceWith(ta2); ta2.focus();
    }
  });
  function rAnalisisPertahankan() { var y = window.scrollY; rAnalisis(); window.scrollTo(0, y); }

  /* ============== tab 6: unduh ============== */
  function rUnduh() {
    var m = M(), box = $('tmsRingkas');
    if (!m || !d.prev) { box.innerHTML = '<p class="hint">Unggah GL di tab 2 terlebih dahulu.</p>'; return; }
    var R = m.rasio(d.prev, d.cur), a = R[0]._, b = R[1]._;
    function brs(l, x, y) { return '<tr><td>' + l + '</td><td class="n">' + rb(x) + '</td><td class="n">' + rb(y) + '</td><td class="n">' + rb(y - x) + '</td></tr>'; }
    var N = hitungNarasi();
    var nH = N.hpp.items.filter(function (x) { return x.pakai; }).length, nB = N.bo.items.filter(function (x) { return x.pakai; }).length;
    var tanpaAlasan = N.hpp.items.concat(N.bo.items).filter(function (x) { return x.pakai && !String(x.alasan).trim() && !x.adaOverride && !x.isBBM; }).map(function (x) { return x.nama; });
    box.innerHTML = '<table class="data ringkas"><tr><th></th><th class="n">' + blnThn(d.prev) + '</th><th class="n">' + blnThn(d.cur) + '</th><th class="n">Selisih</th></tr>' +
      brs('Pendapatan', a.pend, b.pend) + brs('Laba kotor', a.lk, b.lk) + brs('Laba operasi', a.lo, b.lo) + brs('Laba bersih', a.lb, b.lb) + (d.saldoAwal ? brs('Total aset', a.ta, b.ta) : '') + '</table>' +
      '<p>Bab yang akan dibuat: Cover, Daftar Isi, A (narasi: ' + N.kapal.length + ' kapal, ' + nH + ' akun HPP, ' + nB + ' akun biaya operasional)' +
      (d.impor.akl ? ', B Arus Kas Langsung' : '') + (d.impor.aktl ? ', C Arus Kas Tidak Langsung' : '') + (d.impor.hutang ? ', D Hutang Beredar' : '') + ', E Rasio, F Laba Rugi, G Neraca, H Laba Rugi per Departemen.</p>' +
      (tanpaAlasan.length ? '<p class="warn">Akun yang dibahas tetapi belum diberi alasan: ' + tanpaAlasan.map(esc).join(', ') + '.</p>' : '<p class="cek-ok">✓ Semua akun yang dibahas sudah memiliki alasan.</p>') +
      (!d.saldoAwal ? '<p class="cek-gagal">Neraca saldo awal belum diunggah: neraca dan rasio akan bernilai salah.</p>' : '');
  }
  $('tmsWord').addEventListener('click', function () {
    var m = M(); if (!m || !d.prev) { alert('Unggah GL terlebih dahulu.'); return; }
    try {
      var H = L.blok(m, d, window.TMSGrafik);
      var bytes = DocxMaker.buat(H.blok, { font: 'Calibri', sz: 12, sect: H.sectAkhir, updateFields: true, judul: 'Hasil Analisis Laporan Keuangan ' + blnThn(d.prev) + ' - ' + blnThn(d.cur) });
      var nama = (ml.judul || 'Laporan').replace(/[^A-Za-z0-9À-ž _.-]+/g, ' ').replace(/\s+/g, ' ').trim();
      A.unduh(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), nama + '.docx');
    } catch (e) { console.error(e); A.gagal(e); }
  });

  window.TMSUI = { buka: buka, dataBaru: dataBaru };
})();
