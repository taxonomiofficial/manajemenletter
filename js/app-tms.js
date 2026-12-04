/* Editor "Laporan TMS" */
(function () {
  'use strict';
  var A = window.MLApp, E = window.MLEngine, T = window.TMS, L = window.TMSLaporan;
  var $ = function (id) { return document.getElementById(id); };
  var esc = A.esc;
  var ml = null, d = null, model = null, modelVer = -1, ver = 0, subLap = 'lr', master = null;
  var NAMA_LAP = { akl: 'Arus Kas Metode Langsung', aktl: 'Arus Kas Metode Tidak Langsung', hutang: 'Hutang Beredar' };
  function imporLama(lap) { return !!lap && !lap.jenisLap; }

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
      operasional: { trip: {}, bbmLiter: {}, oli: {}, omsetKapal: {} }, item: {}, teks: {}, catatan: L.CATATAN_DEFAULT, asdp: {} };
    var k = String(klien || '').trim().toLowerCase();
    var lalu = (list || []).filter(function (r) { return k && String(r.klien || '').trim().toLowerCase() === k; })[0];
    if (!lalu) return Promise.resolve(base);
    return A.ST.ambil(lalu.id).then(function (row) {
      var o = row.data || {};
      if (o.jenis === 'tms') {
        if (o.catatan != null) base.catatan = L.catatanStandar(o.catatan);
        base.perusahaan = o.perusahaan || base.perusahaan;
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
    ['trip', 'bbmLiter', 'oli', 'omsetKapal'].forEach(function (k) { d.operasional[k] = d.operasional[k] || {}; });
    d.item = d.item || {}; d.teks = d.teks || {}; d.impor = d.impor || {}; d.asdp = d.asdp || {};
    if (d.catatan == null || L.catatanStandar(d.catatan) !== d.catatan) d.catatan = L.catatanStandar(d.catatan);
    A.view('vTms');
    $('tmsJudul').value = m.judul;
    $('tmsPerusahaan').value = d.perusahaan || '';
    $('tmsReadonly').classList.toggle('hidden', A.bisaEdit());
    $('tmsPratinjau').innerHTML = '';
    pilihTab(d.gl && d.saldoAwal ? 'k4' : d.gl ? 'k2' : 'k1');
    muatMaster();
  }
  /** master BBM & pelumas perusahaan ini (riwayat & jadwal UOB); tidak disimpan di ML */
  function muatMaster() {
    master = null;
    var per = (d.perusahaan || (d.identitas || {}).klien || '').trim(), id = ml.id;
    if (!per || !window.TMSMasterUI) return Promise.resolve();
    return window.TMSMasterUI.ambil(per).then(function (row) {
      if (!ml || ml.id !== id || !row) return;
      master = row.data;
      var g1 = isiUOBDariMaster(), g2 = isiOmsetDariMaster();
      if ((g1 || g2) && A.bisaEdit()) ubah();
      var aktif = document.querySelector('#tmsTabs button.aktif');
      if (aktif && (aktif.dataset.tab === 'k3' || aktif.dataset.tab === 'k5')) RENDER[aktif.dataset.tab]();
    }).catch(function (e) { console.warn('master', e); });
  }
  /** omset per kapal tahun lalu & tahun berjalan diambil dari Master (sumber tunggal); bulan GL tetap dari GL */
  function isiOmsetDariMaster() {
    if (!master || !master.omset || !Object.keys(master.omset).length || !d.cur) return false;
    var X = window.TMSMaster, y = +d.cur.slice(0, 4), baru = {};
    [y - 1, y].forEach(function (th) {
      var o = baru[th] = {};
      for (var i = 0; i < 12; i++) {
        var p = th + '-' + ('0' + (i + 1)).slice(-2), b = X.omsetBulan(master, p);
        Object.keys(b.kapal).forEach(function (k) {
          var v = b.kapal[k]; if (v == null || v === '') return;
          if (k !== '_TOTAL' && b.rinci === false) return;
          if (k === '_TOTAL' && b.rinci) return;
          var key = k === '_TOTAL' ? k : (M() ? M().kapal().filter(function (kk) { return X.kunciKapal(kk) === k; })[0] : null) || k;
          (o[key] = o[key] || [])[i] = +v;
        });
      }
    });
    var lama = JSON.stringify(d.operasional.omsetKapal || {});
    d.operasional.omsetKapal = baru; d.operasional.omsetDariMaster = true; delete d.operasional.omsetBulanan;
    sinkronOmset();
    return JSON.stringify(d.operasional.omsetKapal) !== lama;
  }
  function isiUOBDariMaster() {
    if (!master || !d.prev || !d.cur) return false;
    var u = window.TMSMaster.uobMap(master.uob), o = d.operasional.uob = d.operasional.uob || {}, ganti = false;
    [['p', d.prev], ['c', d.cur]].forEach(function (x) { if ((o[x[0]] == null || o[x[0]] === '') && u[x[1]] != null) { o[x[0]] = u[x[1]]; ganti = true; } });
    return ganti;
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
      if (d.operasional.uob) d.operasional.uob = {};
      isiUOBDariMaster();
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
      var NAMA = NAMA_LAP;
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
      if (d.impor[j]) { ada = true; h = imporLama(d.impor[j]) ? '<span class="cek-gagal">✗ Data ini dibaca oleh versi aplikasi lama sehingga formatnya salah (istilah Inggris &amp; angka mentah). Silakan hapus lalu unggah ulang file ' + NAMA_LAP[j] + '.</span>' : statusImpor(j, d.impor[j]); }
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
    var op = d.operasional; op.omsetKapal = op.omsetKapal || {};
    m.periode.forEach(function (p) {
      var y = p.slice(0, 4), i = +p.slice(5, 7) - 1;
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
    var m = M(), kapal = m.kapal(), P = d.prev, C = d.cur, h = '', ro = !A.bisaEdit();
    if (isiUOBDariMaster() && !ro) ubah();
    // trip
    h += '<h3>Jumlah trip per kapal</h3><table class="op-tabel"><tr><th rowspan="2">Kapal</th><th colspan="3">' + blnThn(P) + '</th><th colspan="3">' + blnThn(C) + '</th></tr><tr><th>Reguler</th><th>Nyisip</th><th>Ekstra</th><th>Reguler</th><th>Nyisip</th><th>Ekstra</th></tr>' +
      kapal.map(function (k, r) { var c = 0; return '<tr><td class="kiri">' + esc(T.judulKapal(k)) + '</td>' + ['p', 'c'].map(function (s) { return ['reg', 'nyisip', 'ekstra'].map(function (f) { return '<td>' + sel('trip', r, c++, 'trip|' + k + '|' + s + '|' + f, 'kecil') + '</td>'; }).join(''); }).join('') + '</tr>'; }).join('') + '</table>';
    // BBM
    var ops = L.opsBanding(m, d), so = ops.solar;
    h += '<h3>Pemakaian BBM (liter)</h3><div class="op-baris"><table class="op-tabel" id="tblBBM"><tr><th rowspan="2">Kapal</th><th colspan="3">' + blnThn(P) + '</th><th colspan="3">' + blnThn(C) + '</th></tr><tr><th>Liter</th><th>Rp (GL)</th><th>Rp/liter</th><th>Liter</th><th>Rp (GL)</th><th>Rp/liter</th></tr>' +
      so.kapal.map(function (x, r) {
        return '<tr><td class="kiri">' + esc(x.nama) + '</td><td>' + sel('bbm', r, 0, 'bbmLiter|' + x.k + '|p') + '</td><td class="n auto-teks">' + rb(x.bp) + '</td><td class="n">' + (x.lp ? rb(x.bp / x.lp) : '') + '</td>' +
          '<td>' + sel('bbm', r, 1, 'bbmLiter|' + x.k + '|c') + '</td><td class="n auto-teks">' + rb(x.bc) + '</td><td class="n">' + (x.lc ? rb(x.bc / x.lc) : '') + '</td></tr>';
      }).join('') + '<tr class="tot"><td class="kiri">Total</td><td class="n">' + rb(so.lp) + '</td><td class="n">' + rb(so.bp) + '</td><td class="n">' + (so.avgP ? rb(so.avgP) : '') + '</td><td class="n">' + rb(so.lc) + '</td><td class="n">' + rb(so.bc) + '</td><td class="n">' + (so.avgC ? rb(so.avgC) : '') + '</td></tr></table>' +
      (ro ? '' : '<div class="unggah-kotak kecil-kotak"><b>Isi liter dari mutasi gudang Accurate</b><span class="hint">Ringkasan Mutasi per Gudang per Barang; kolom Kts. Keluar solar per gudang kapal. Periode dibaca dari baris "From … to …".</span><label class="btn kecil">Pilih file<input type="file" id="opMutasi" accept=".xls,.xlsx,.csv" hidden></label><textarea id="opMutasiTempel" class="tempel" rows="1" placeholder="atau klik di sini lalu Ctrl+V"></textarea><div class="status" id="opMutasiStatus"></div></div>') + '</div>';
    if (so.sig) h += '<p class="banner">⚠ Pemakaian/harga solar berubah signifikan: ' + esc(peringatanSolar(ops)) + ' Akun Biaya BBM otomatis disarankan untuk dibahas.</p>';
    // pelumas: vertikal seperti sheet OLI (blok per bulan, kolom Qty & Rp per kapal)
    h += '<h3>Pemakaian pelumas</h3><p class="hint">Bentuk sama dengan sheet OLI: blok per bulan, baris Oli SAE 40 / Oli SAE 10, kolom Qty(liter) &amp; Rp per kapal. Boleh menempel blok dari Excel termasuk baris judul bulan dan baris Total (akan dilewati otomatis).</p>' +
      '<div class="tablewrap"><table class="op-tabel" id="tblOli"><tr><th rowspan="2" class="kiri">Keterangan</th>' + kapal.map(function (k) { return '<th colspan="2">' + esc(T.judulKapal(k)) + '</th>'; }).join('') + '<th colspan="3">Total</th></tr><tr>' +
      kapal.map(function () { return '<th>Qty(liter)</th><th>Rp</th>'; }).join('') + '<th>Qty</th><th>Rp</th><th>Rp/liter</th></tr>';
    [['p', P], ['c', C]].forEach(function (pr, bi) {
      h += '<tr class="hd"><td class="kiri" colspan="' + (1 + kapal.length * 2 + 3) + '"><b>' + blnThn(pr[1]) + '</b></td></tr>';
      var tq = 0, tr = 0;
      [['40', 'Oli SAE 40'], ['10', 'Oli SAE 10']].forEach(function (j, ji) {
        var row = bi * 2 + ji, sq = 0, sr = 0;
        h += '<tr><td class="kiri">' + j[1] + '</td>' + kapal.map(function (k, ki) {
          var o = ((d.operasional.oli[k] || {})[pr[0]] || {}); sq += +o['q' + j[0]] || 0; sr += +o['rp' + j[0]] || 0;
          return '<td>' + sel('oli', row, ki * 2, 'oli|' + k + '|' + pr[0] + '|q' + j[0], 'kecil') + '</td><td>' + sel('oli', row, ki * 2 + 1, 'oli|' + k + '|' + pr[0] + '|rp' + j[0]) + '</td>';
        }).join('') + '<td class="n">' + rb(sq) + '</td><td class="n">' + rb(sr) + '</td><td class="n">' + (sq ? rb(sr / sq) : '') + '</td></tr>';
        tq += sq; tr += sr;
      });
      h += '<tr class="tot"><td class="kiri">Total</td>' + kapal.map(function (k) {
        var o = ((d.operasional.oli[k] || {})[pr[0]] || {});
        return '<td class="n">' + rb((+o.q40 || 0) + (+o.q10 || 0)) + '</td><td class="n">' + rb((+o.rp40 || 0) + (+o.rp10 || 0), 2) + '</td>';
      }).join('') + '<td class="n">' + rb(tq) + '</td><td class="n">' + rb(tr) + '</td><td></td></tr>';
    });
    h += '</table></div>';
    // omset per kapal vertikal (sumber: Master Omset + GL ML ini), total = jumlah kapal
    var y = +C.slice(0, 4), glM = {}; m.periode.forEach(function (p) { glM[p] = 1; });
    var th = [y - 1, y], nk = kapal.length, okp = d.operasional.omsetKapal || {};
    h += '<h3>Omset per kapal &amp; total omset (grafik "Perbandingan Omset" dan "Omzet per Kapal")</h3><p class="hint">Diambil dari <b>Master Omset</b> (halaman Master BBM, Pelumas &amp; Omset); bulan yang ada di GL ML ini (biru) otomatis dari GL. Total = jumlah ketiga kapal. ' +
      (master ? '' : '<span class="warn">Master untuk perusahaan ini belum ada / belum termuat.</span> ') + '<a href="#" id="opBukaMaster">Ubah omset di Master &rarr;</a></p>' +
      '<div class="tablewrap"><table class="op-tabel" id="tblOmset"><tr><th rowspan="2">Bulan</th>' + th.map(function (t) { return '<th colspan="' + (nk + 1) + '">' + t + '</th>'; }).join('') + '</tr><tr>' +
      th.map(function () { return kapal.map(function (k) { return '<th>' + esc(T.DEPT_SINGKAT[k] === 'S77' ? 'S777' : (T.DEPT_SINGKAT[k] || T.judulKapal(k))) + '</th>'; }).join('') + '<th>Total</th>'; }).join('') + '</tr>';
    var totTh = th.map(function (t) { return L.omsetTotalTahun(d, t); });
    E.BULAN.forEach(function (b, i) {
      h += '<tr><td class="kiri">' + b + '</td>' + th.map(function (t, ti) {
        var gl = glM[t + '-' + ('0' + (i + 1)).slice(-2)];
        return kapal.map(function (k) { var v = ((okp[t] || {})[k] || [])[i]; return '<td class="n' + (gl ? ' dari-gl' : '') + '">' + (v == null || v === '' ? '' : rb(v)) + '</td>'; }).join('') +
          '<td class="n tot-sel">' + (totTh[ti][i] == null ? '' : rb(totTh[ti][i])) + '</td>';
      }).join('') + '</tr>';
    });
    h += '<tr class="tot"><td class="kiri">Jumlah</td>' + th.map(function (t, ti) {
      return kapal.map(function (k) { var a = ((okp[t] || {})[k] || []), s2 = 0; for (var i = 0; i < 12; i++) s2 += +a[i] || 0; return '<td class="n">' + rb(s2) + '</td>'; }).join('') + '<td class="n">' + rb(totTh[ti].reduce(function (a, v) { return a + (+v || 0); }, 0)) + '</td>';
    }).join('') + '</tr></table></div>';
    // Hutang UOB
    var adaMaster = master && (master.uob || []).length;
    h += '<h3>Hutang UOB SGD (akun 21.05.06 di neraca)</h3><p class="hint">Saldo outstanding SGD per akhir bulan, tampil sebagai "Hutang UOB SGD ( ' + E.BULAN[+P.slice(5, 7) - 1] + ' … ; ' + E.BULAN[+C.slice(5, 7) - 1] + ' … )". ' +
      (adaMaster ? 'Terisi otomatis dari jadwal UOB di Master BBM, Pelumas &amp; Omset.' : 'Jadwal UOB belum ada di Master BBM, Pelumas &amp; Omset; unggah sheet "Hutang UOB" kertas kerja di sana agar terisi otomatis tiap periode.') + '</p>' +
      '<table class="op-tabel"><tr><th>' + blnThn(P) + '</th><th>' + blnThn(C) + '</th></tr><tr><td>' + sel('uob', 0, 0, 'uob|p') + '</td><td>' + sel('uob', 0, 1, 'uob|c') + '</td></tr></table>' +
      '<p class="hint">Label di neraca: <b id="uobLabel">' + esc(L.uobLabel(d) || 'Hutang UOB SGD (tanpa angka)') + '</b>' + (adaMaster && !ro ? ' · <a href="#" id="uobUlang">ambil ulang dari master</a>' : '') + '</p>';
    // kirim ke master
    if (!ro) h += '<div class="unggah-kotak"><b>Master BBM, Pelumas &amp; Omset</b><span class="hint">Simpan liter &amp; Rp solar (GL) serta pelumas ' + blnThn(P) + ' dan ' + blnThn(C) + ' ke riwayat master perusahaan ini, untuk grafik tren dan peringatan bulan-bulan berikutnya.</span><div><button class="btn kecil" id="opKirimMaster">Simpan ke Master</button> <span id="opKirimStatus" class="hint"></span></div></div>';
    box.innerHTML = h; hakAkses();
  }
  function peringatanSolar(ops) {
    var s = ops.solar, t = [];
    if (Math.abs(s.dq) * 100 >= ops.ambang.qty) t.push('total liter ' + (s.dq > 0 ? 'naik ' : 'turun ') + T.ribuan(Math.abs(s.dq) * 100, 1) + '%');
    if (Math.abs(s.dh) * 100 >= ops.ambang.harga) t.push('harga rata-rata ' + (s.dh > 0 ? 'naik ' : 'turun ') + T.ribuan(Math.abs(s.dh) * 100, 1) + '%');
    s.kapalSig.forEach(function (x) { var r = (x.lc - x.lp) / x.lp; t.push(x.nama + ' ' + (r > 0 ? 'naik ' : 'turun ') + rb(Math.abs(x.lc - x.lp)) + ' liter (' + T.ribuan(Math.abs(r) * 100, 1) + '%)'); });
    return t.join('; ') + '.';
  }
  function isiMutasi(sheets) {
    var st = $('opMutasiStatus'), hasil = null;
    Object.keys(sheets).forEach(function (n) { if (hasil) return; try { hasil = window.TMSMaster.bacaMutasiGudang(sheets[n]); } catch (e) { /* lewati */ } });
    if (!hasil) { st.innerHTML = '<span class="err">Format mutasi gudang tidak dikenali (kolom "Kts. Keluar" tidak ditemukan).</span>'; return; }
    var s = hasil.periode === d.prev ? 'p' : hasil.periode === d.cur ? 'c' : null;
    if (!s) { st.innerHTML = '<span class="err">Periode mutasi (' + (hasil.periode ? blnThn(hasil.periode) : 'tidak terbaca') + ') bukan ' + blnThn(d.prev) + ' atau ' + blnThn(d.cur) + '.</span>'; return; }
    var n = 0, kapal = M().kapal();
    kapal.forEach(function (k) { var q = hasil.solar[window.TMSMaster.kunciKapal(k)]; if (q != null) { set('bbmLiter|' + k + '|' + s, q); n++; } });
    ubah(); rOperasional();
    $('opMutasiStatus').innerHTML = '<span class="cek-ok">✓ Liter solar ' + blnThn(hasil.periode) + ' terisi untuk ' + n + ' kapal.</span>';
  }
  /** tempel blok pelumas dari sheet OLI: baris judul bulan, label & Total dilewati */
  function tempelOli(t, teks) {
    var baris = teks.replace(/\r/g, '').replace(/\n$/, '').split('\n').map(function (b) { return b.split('\t'); });
    var adaBulan = baris.some(function (b) { var p = E.parseDate(String(b[0]).trim()); return p && /^[a-z]+\s+\d{4}$/i.test(String(b[0]).trim()); });
    var r = +t.dataset.r, c0 = +t.dataset.c, blok = null, n = 0;
    baris.forEach(function (b) {
      var a = String(b[0] || '').trim(), pd = /^[a-z]+\s+\d{4}$/i.test(a) ? E.parseDate(a) : null;
      if (pd) { blok = pd.period === d.prev ? 0 : pd.period === d.cur ? 1 : -1; return; }
      if (/^(total|keterangan)$/i.test(a) || (!a && b.every(function (v) { return !String(v).trim() || /qty|rp/i.test(v); }))) return;
      var jenis = /sae\s*40/i.test(a) ? 0 : /sae\s*10/i.test(a) ? 1 : null;
      var vals = jenis != null || (a && isNaN(E.parseNumber(a)) ) || /[a-z]/i.test(a) ? b.slice(1) : b;
      var row, c = jenis != null ? 0 : c0;
      if (adaBulan) { if (blok == null || blok < 0 || jenis == null) return; row = blok * 2 + jenis; }
      else row = jenis != null ? Math.floor(r / 2) * 2 + jenis : r;
      vals.forEach(function (v, j) { var x = document.querySelector('#tmsOperasional input[data-grid="oli"][data-r="' + row + '"][data-c="' + (c + j) + '"]'); if (x && !x.readOnly) { isiSel(x, v); n++; } });
      if (!adaBulan && jenis == null) r++;
      if (!adaBulan && jenis != null) r = row + 1;
    });
    return n;
  }
  function perbaruiTotal() {
    setTimeout(function () {
      var a = document.activeElement, op = a && a.closest && a.closest('#tmsOperasional') && a.dataset.op;
      var y = window.scrollY; rOperasional(); window.scrollTo(0, y);
      var b = op && document.querySelector('#tmsOperasional input[data-op="' + op.replace(/"/g, '\\"') + '"]'); if (b) b.focus();
    }, 0);
  }
  function isiSel(inp, teks) {
    if (inp.readOnly) return;
    var v = String(teks).trim() === '' ? null : E.parseNumber(teks);
    set(inp.dataset.op, v); inp.value = fmtIn(v);
  }
  $('tmsOperasional').addEventListener('change', function (e) {
    var t = e.target;
    if (t.id === 'opMutasi') { var f = t.files[0]; t.value = ''; if (f) bacaWorkbook(f).then(isiMutasi).catch(function (er) { $('opMutasiStatus').innerHTML = '<span class="err">' + esc(er.message) + '</span>'; }); return; }
    if (!t.dataset.op || t.readOnly) return;
    isiSel(t, t.value); ubah();
    if (t.dataset.grid !== 'trip') perbaruiTotal();
  });
  $('tmsOperasional').addEventListener('click', function (e) {
    var t = e.target;
    if (t.id === 'opBukaMaster') { e.preventDefault(); A.simpanSekarang().catch(function () {}).then(function () { history.replaceState(null, '', '#master'); window.TMSMasterUI.buka((d.perusahaan || '').trim()); }); return; }
    if (t.id === 'uobUlang') { e.preventDefault(); d.operasional.uob = {}; isiUOBDariMaster(); ubah(); perbaruiTotal(); }
    if (t.id === 'opKirimMaster') {
      var st = $('opKirimStatus'); st.textContent = 'Menyimpan ke master…';
      var per = (d.perusahaan || '').trim();
      window.TMSMasterUI.kirimDariML(per, window.TMSMaster.dariML(M(), d)).then(function (n) { var pesan = '<span class="cek-ok">✓ ' + n + ' isian tersimpan ke Master BBM, Pelumas &amp; Omset ' + esc(per) + '.</span>'; st.innerHTML = pesan; return muatMaster().then(function () { var s2 = $('opKirimStatus'); if (s2) s2.innerHTML = pesan; }); })
        .catch(function (er) { st.innerHTML = '<span class="err">' + esc(er.message) + '</span>'; });
    }
  });
  $('tmsOperasional').addEventListener('paste', function (e) {
    var t = e.target;
    if (t.id === 'opMutasiTempel') { e.preventDefault(); isiMutasi({ Tempel: T.tempel((e.clipboardData || window.clipboardData).getData('text/plain')) }); return; }
    if (!t.dataset.grid) return;
    var teks = (e.clipboardData || window.clipboardData).getData('text/plain');
    if (!/[\t\n]/.test(teks.trim())) return; // satu sel: biarkan perilaku biasa
    e.preventDefault();
    if (t.dataset.grid === 'oli') { var no = tempelOli(t, teks); ubah(); perbaruiTotal(); return; }
    var baris = teks.replace(/\r/g, '').replace(/\n$/, '').split('\n'), r0 = +t.dataset.r, c0 = +t.dataset.c, n = 0;
    baris.forEach(function (b, i) {
      var sl = b.split('\t');
      if (sl.length > 1 && /[a-z]/i.test(sl[0]) && !/^[\s\d.,()\-]+$/.test(sl[0])) sl = sl.slice(1);   // label bulan/kapal ikut tersalin
      sl.forEach(function (v, j) {
        var x = document.querySelector('#tmsOperasional input[data-grid="' + t.dataset.grid + '"][data-r="' + (r0 + i) + '"][data-c="' + (c0 + j) + '"]');
        if (x && !x.readOnly) { isiSel(x, v); n++; }
      });
    });
    ubah(); perbaruiTotal();
  });

  /* ============== 4. laporan keuangan: pratinjau + centang akun dibahas ============== */
  var HPP = {}, BO = {};
  L.AKUN_HPP.forEach(function (r) { HPP[r.no] = 1; }); L.AKUN_BO.forEach(function (r) { BO[r.no] = 1; });
  function pakaiAkun(no, nama, p, c) { var cfg = d.item['akun:' + no] || {}; return cfg.pakai != null ? cfg.pakai : L.rekomendasiOps(M(), d, no, nama, p, c); }
  function rLaporan() {
    var nav = $('tmsLapNav'), box = $('tmsLapIsi');
    if (!siap()) { nav.innerHTML = ''; return belum(box); }
    var tab = [['lr', 'Laba Rugi + akun dibahas'], ['nr', 'Neraca'], ['rasio', 'Rasio'], ['dept', 'Laba Rugi per Departemen'], ['akl', 'Arus Kas Langsung'], ['aktl', 'Arus Kas Tidak Langsung'], ['hutang', 'Hutang Beredar']];
    nav.innerHTML = tab.map(function (t) { return '<button data-sub="' + t[0] + '" class="' + (t[0] === subLap ? 'aktif' : '') + '">' + t[1] + '</button>'; }).join('');
    var m = M(), per = (d.perusahaan || 'PT. Trimitra Samudra').toUpperCase();
    if (subLap === 'lr') { box.innerHTML = tabelLRCentang(m); hakAkses(); return; }
    if (!d.saldoAwal && (subLap === 'nr' || subLap === 'rasio')) return belum(box, 'Isi saldo awal (Trial Balance) di tab 2 untuk menampilkan neraca dan rasio.');
    var bl;
    if (subLap === 'nr') bl = L.laporanBanding(m, 'NR', d.prev, d.cur, per, { labelUOB: L.uobLabel(d) });
    else if (subLap === 'rasio') bl = L.halamanRasio(m.rasio(d.prev, d.cur), d.prev, d.cur, d.perusahaan || 'PT. Trimitra Samudra');
    else if (subLap === 'dept') bl = L.laporanDept(m, d.cur, per);
    else if (imporLama(d.impor[subLap])) return belum(box, '<span class="cek-gagal">Data ' + NAMA_LAP[subLap] + ' tersimpan dari versi aplikasi lama sehingga formatnya salah. Buka tab 2, hapus, lalu unggah ulang file-nya.</span>');
    else if (d.impor[subLap]) bl = L.laporanAccurate(d.impor[subLap], per, {});
    else return belum(box, 'Data ini belum diisi di tab 2 (opsional; bila kosong, bab ini tidak dimasukkan ke laporan).');
    var land = subLap === 'dept';
    box.innerHTML = '<div class="pratinjau-halaman">' + L.keHtml(bl).map(function (h) { return halamanHtml(h.html, { left: 850, right: 850, top: 900, bottom: 900, orient: land ? 'landscape' : '' }); }).join('') + '</div>';
  }
  $('tmsLapNav').addEventListener('click', function (e) { if (e.target.dataset.sub) { subLap = e.target.dataset.sub; rLaporan(); } });
  function tabelLRCentang(m) {
    var Lp = m.laporan('LR', [{ p: d.prev }, { p: d.cur }]), pend = Lp.byLabel.map(function (b) { return b['Jumlah Pendapatan'] || 0; });
    var h = '<p class="hint">Akun yang dicentang akan dibahas di bagian A (narasi). Centang awal adalah <b>rekomendasi sistem</b> (perubahan ≥ Rp 1 juta dan ≥ 10%, kecuali gaji, penyusutan &amp; asuransi kapal; BBM &amp; pelumas juga disarankan bila liter atau harga rata-ratanya berubah signifikan). Silakan ubah. Alasan yang sudah ditulis tidak hilang walau centang dilepas.</p>' +
      '<div class="lap-scroll"><table class="lap"><tr><th class="kiri">Bahas</th><th class="kiri">Description</th><th>' + blnThn(d.prev) + '</th><th>%</th><th>' + blnThn(d.cur) + '</th><th>%</th><th>Selisih</th><th>% Slsh</th></tr>';
    Lp.rows.forEach(function (r) {
      var v = r.vals;
      if ((r.t === 'acc' || r.t === 'sum') && Math.abs(v[0]) < 0.5 && Math.abs(v[1]) < 0.5) return;
      var tb = r.t !== 'acc', tot = r.t === 'tot' || r.t === 'f';
      var ind = Math.max(0, r.lv - 1) * 14 + (r.t === 'acc' ? 14 : 0);
      if (r.t === 'head') { h += '<tr class="hd"><td></td><td class="ak" style="padding-left:' + (ind + 6) + 'px">' + esc(r.label) + '</td><td colspan="6"></td></tr>'; return; }
      var sel = v[1] - v[0], ps = Math.abs(v[0]) > 0.5 ? sel / Math.abs(v[0]) : (Math.abs(v[1]) > 0.5 ? 1 : 0);
      var bisa = r.t === 'acc' && (HPP[r.no] || BO[r.no]), dipilih = bisa && pakaiAkun(r.no, r.label, v[0], v[1]), saran = bisa && L.rekomendasiOps(m, d, r.no, r.label, v[0], v[1]);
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
    h += kotakPeringatanOps(m, N);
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
  /** peringatan BBM & pelumas: data ML ini + riwayat master (rata-rata 3 bulan) */
  function kotakPeringatanOps(m, N) {
    var X = window.TMSMaster, gab = JSON.parse(JSON.stringify(master || X.kosong()));
    gab.bulan = gab.bulan || {}; X.gabung(gab, X.dariML(m, d), {});
    var am = Object.assign({}, X.AMBANG, (master || {}).ambang || {}), w = X.peringatan(gab, d.cur, am);
    var bbm = N.hpp.items.filter(function (x) { return x.isBBM; })[0], oli = N.hpp.items.filter(function (x) { return x.isOli; })[0];
    var lt = d.operasional.bbmLiter || {}, kosongLiter = M().kapal().some(function (k) { return !(lt[k] || {}).c; });
    if (!w.length && !kosongLiter) return '';
    var h = '<div class="bagian peringatan-ops"><h3>⚠ Peringatan BBM &amp; pelumas</h3><div class="isi">';
    if (kosongLiter) h += '<p class="warn">Liter solar ' + blnThn(d.cur) + ' belum lengkap di tab 3, sehingga kenaikan pemakaian solar tidak bisa dideteksi.</p>';
    if (w.length) h += '<p class="hint">Perubahan di atas ambang (harga ≥ ' + am.harga + '%, pemakaian ≥ ' + am.qty + '%) dibanding bulan sebelumnya' + (master ? ', dengan riwayat dari Master BBM, Pelumas &amp; Omset' : '') + '. Pastikan hal ini disampaikan ke manajemen beserta alasannya.</p><ul>' +
      w.map(function (x) { return '<li><span class="badge ' + (x.pct > 0 ? 'merah' : 'biru') + '">' + (x.pct > 0 ? '▲' : '▼') + '</span> ' + esc(X.kalimatPeringatan(x)) + '</li>'; }).join('') + '</ul>';
    var adaSolar = w.some(function (x) { return x.item === 'solar'; }), adaOli = w.some(function (x) { return x.item !== 'solar'; });
    if (adaSolar && bbm && !bbm.pakai) h += '<p class="cek-gagal">Akun Biaya BBM tidak dicentang di tab 4 padahal ada perubahan signifikan.</p>';
    if (adaOli && oli && !oli.pakai) h += '<p class="cek-gagal">Akun Biaya Pemakaian Pelumas tidak dicentang di tab 4 padahal ada perubahan signifikan.</p>';
    return h + '</div></div>';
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
  function kalimatAsdp() { var c = L.catatan(M(), d)[0]; $('asdpKalimat').textContent = d.asdp.pakai === false ? '(tidak ditampilkan)' : (c ? '* ' + c.teks : ''); }
  $('asdpPakai').addEventListener('change', function () { d.asdp.pakai = this.checked; ubah(); kalimatAsdp(); });
  $('asdpNilai').addEventListener('change', function () { d.asdp.nilai = this.value.trim() === '' ? null : E.parseNumber(this.value); this.value = this.value.trim() === '' ? '' : rb(d.asdp.nilai); ubah(); kalimatAsdp(); });
  $('asdpTanggal').addEventListener('change', function () { d.asdp.tanggal = this.value; ubah(); kalimatAsdp(); });
  $('tmsCatatan').addEventListener('input', function () { d.catatan = this.value; ubah(); });
  $('catatanDefault').addEventListener('click', function () { if (!confirm('Ganti catatan dengan teks standar?')) return; d.catatan = L.CATATAN_DEFAULT; $('tmsCatatan').value = d.catatan; ubah(); });

  /* ============== 7. pratinjau & unduh ============== */
  function infoHalaman(H) {
    var el = $('tmsHalInfo');
    if (!el) { el = document.createElement('p'); el.id = 'tmsHalInfo'; $('tmsRingkas').appendChild(el); }
    el.className = H.galatHalaman || !H.halamanTerisi ? 'cek-gagal' : 'cek-ok';
    el.textContent = H.galatHalaman || !H.halamanTerisi ? 'Nomor halaman daftar isi tidak dapat dihitung' + (H.galatHalaman ? ' (' + H.galatHalaman + ')' : '') + '. Di Word: klik kanan tabel daftar isi, pilih Update Field.'
      : '✓ Nomor halaman daftar isi: ' + H.ringkasHalaman;
  }
  function bangun() { var H = L.blok(M(), d, window.TMSGrafik); isiNomorHalaman(H); return H; }
  /**
   * Perkiraan nomor halaman tiap bab untuk Daftar Isi (diisi sebagai nilai awal kolom HAL).
   * Isi tiap blok diukur di elemen tersembunyi seukuran halaman A4, lalu dipecah per halaman
   * seperti Word (baris tabel tidak terpotong, judul tabel diulang, bab laporan mulai halaman baru).
   * Word tetap memperbarui angka ini sendiri bila pengguna memilih "Yes" saat membuka file.
   */
  function isiNomorHalaman(H) {
    try {
      var bloks = H.blok, PX = 96 / 72, sect = [], cur = [];
      bloks.forEach(function (b) { if (b.t === 'sect') { cur.forEach(function (x) { x.s = b; }); sect.push(cur); cur = []; } else cur.push({ b: b }); });
      cur.forEach(function (x) { x.s = H.sectAkhir || {}; }); sect.push(cur);
      var ukur = document.createElement('div');
      ukur.style.cssText = 'position:absolute;left:-10000px;top:0;visibility:hidden;line-height:normal;font-size:12pt;';
      document.body.appendChild(ukur);
      var hal = {}, page = 0, dipakai = 0, mulaiHitung = false;
      sect.forEach(function (isi) {
        if (!isi.length) return;
        var s = isi[0].s || {}, land = s.orient === 'landscape';
        var lebarPt = ((land ? 16838 : 11906) - (s.left || 1418) - (s.right || 1418)) / 20;
        var tinggi = ((land ? 11906 : 16838) - (s.top || 1418) - (s.bottom || 1134)) / 20 * PX;
        if (s.start) mulaiHitung = true;
        ukur.style.width = lebarPt + 'pt';
        page++; dipakai = 0;
        isi.forEach(function (x, idx) {
          var b = x.b;
          if (b.pageBreakBefore && dipakai > 0) { page++; dipakai = 0; }
          if (b.t === 'pb') { page++; dipakai = 0; return; }
          var html = L.keHtml([b], { urlGambar: function () { return ''; } }).map(function (h) { return h.html; }).join('');
          ukur.innerHTML = '<div style="display:flow-root">' + html + '</div>';
          if (b.t === 'T') {
            var trs = ukur.querySelectorAll('tr'), kepala = 0, sp = (b.spAfter || 120) / 20 * PX;
            if (b.bm && mulaiHitung) hal[b.bm] = page;
            Array.prototype.forEach.call(trs, function (tr, i) {
              var hgt = tr.getBoundingClientRect().height;
              if (b.rows[i] && b.rows[i].header) kepala += hgt;
              if (dipakai + hgt > tinggi && dipakai > 0) { page++; dipakai = kepala && !(b.rows[i] && b.rows[i].header) ? kepala : 0; }
              dipakai += hgt;
            });
            dipakai += sp;
          } else {
            var hgt2 = ukur.firstChild.getBoundingClientRect().height;
            // judul dengan "keep with next": ikut pindah bila tak muat bersama awal blok berikutnya
            var tambahan = 0;
            if (b.keepNext && isi[idx + 1]) tambahan = Math.min(60, tinggi);
            if (dipakai + hgt2 + tambahan > tinggi && dipakai > 0) { page++; dipakai = 0; }
            if (b.bm && mulaiHitung) hal[b.bm] = page;
            dipakai += hgt2;
            while (dipakai > tinggi) { page++; dipakai -= tinggi; }
          }
        });
      });
      document.body.removeChild(ukur);
      // nomor halaman di footer mulai 1 pada bagian A
      var awal = hal.bab_A || 1, n = 0;
      bloks.forEach(function (b) {
        if (b.t !== 'T') return;
        b.rows.forEach(function (r) { r.cells.forEach(function (c) { (c.runs || []).forEach(function (rn) {
          var m = rn.field && /^PAGEREF (\S+)/.exec(rn.field);
          if (m && hal[m[1]] != null) { rn.teks = String(hal[m[1]] - awal + 1); n++; }
        }); }); });
      });
      H.perkiraanHalaman = hal; H.halamanTerisi = n;
      H.ringkasHalaman = Object.keys(hal).filter(function (k) { return /^bab_[A-H]$/.test(k); }).sort().map(function (k) {
        var a = hal[k] - awal + 1, z = hal[k + '_akhir'] != null ? hal[k + '_akhir'] - awal + 1 : a;
        return k.slice(4) + ' ' + (z > a ? a + '–' + z : a);
      }).join(' · ');
    } catch (e) { console.warn('perkiraan halaman', e); H.galatHalaman = e.message || String(e); }
  }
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
      '<p><b>Isi laporan:</b> Cover, Daftar Isi, A. Narasi (' + semua.length + ' akun dibahas)' + (d.impor.akl && !imporLama(d.impor.akl) ? ', B. Arus Kas Langsung' : '') + (d.impor.aktl && !imporLama(d.impor.aktl) ? ', C. Arus Kas Tidak Langsung' : '') + (d.impor.hutang && !imporLama(d.impor.hutang) ? ', D. Hutang Beredar' : '') + ', E. Rasio, F. Laba Rugi, G. Neraca, H. Laba Rugi per Departemen.</p>' +
      (tanpa.length ? '<p class="warn">Belum ada alasan: ' + tanpa.map(esc).join(', ') + '.</p>' : '<p class="cek-ok">✓ Semua akun yang dibahas sudah beralasan.</p>') +
      (N.ops.solar.sig && !N.hpp.items.some(function (x) { return x.isBBM && x.pakai; }) ? '<p class="cek-gagal">Pemakaian/harga solar berubah signifikan tetapi akun Biaya BBM tidak dibahas (tab 4).</p>' : '') +
      (['akl', 'aktl', 'hutang'].filter(function (j) { return imporLama(d.impor[j]); }).map(function (j) { return '<p class="cek-gagal">' + NAMA_LAP[j] + ' perlu diunggah ulang (tersimpan dari versi lama), bab ini belum dimasukkan.</p>'; }).join('')) +
      (!L.uobLabel(d) ? '<p class="warn">Saldo Hutang UOB SGD belum diisi (tab 3): label akun 21.05.06 di neraca tanpa angka SGD.</p>' : '') +
      (tripKosong.length ? '<p class="warn">Jumlah trip belum diisi untuk: ' + tripKosong.map(esc).join(', ') + ' (tab 3).</p>' : '') +
      (!d.saldoAwal ? '<p class="cek-gagal">Saldo awal belum diisi: neraca dan rasio akan salah.</p>' : '') + '</div></div>';
  }
  $('tmsPratinjauBtn').addEventListener('click', function () {
    if (!siap()) return;
    try {
      var H = bangun();
      infoHalaman(H);
      $('tmsPratinjau').innerHTML = L.keHtml(H.blok, { urlGambar: urlGambar, sectAkhir: H.sectAkhir }).map(function (h) { return halamanHtml(h.html, h.sect); }).join('');
    } catch (e) { console.error(e); A.gagal(e); }
  });
  $('tmsWord').addEventListener('click', function () {
    if (!siap()) { alert('Isi GL terlebih dahulu.'); return; }
    try {
      var H = bangun();
      var bytes = DocxMaker.buat(H.blok, { font: 'Calibri', sz: 12, sect: H.sectAkhir, updateFields: false, judul: 'Hasil Analisis Laporan Keuangan ' + blnThn(d.prev) + ' - ' + blnThn(d.cur) });
      var nama = (ml.judul || 'Laporan').replace(/[^A-Za-z0-9À-ž _.-]+/g, ' ').replace(/\s+/g, ' ').trim();
      A.unduh(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), nama + '.docx');
      infoHalaman(H);
    } catch (e) { console.error(e); A.gagal(e); }
  });

  window.TMSUI = { buka: buka, dataBaru: dataBaru, bacaWorkbook: bacaWorkbook };
})();
