/* Aplikasi Management Letter: login, daftar ML, editor, simpan otomatis, unduh Word */
(function () {
  'use strict';
  var E = window.MLEngine, ST = window.MLStore, CFG = window.ML_CONFIG || {};
  var $ = function (id) { return document.getElementById(id); };
  var S = { user: null, peran: null, list: [], ml: null, semua: [], files: [], tab: 't1', kotor: false, menyimpan: false, konflik: false };

  /* =========================== util =========================== */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(n) { return E.rp(n).replace('Rp ', ''); }
  function fmtInput(n) { return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function show(el) { (typeof el === 'string' ? $(el) : el).classList.remove('hidden'); }
  function hide(el) { (typeof el === 'string' ? $(el) : el).classList.add('hidden'); }
  function view(id) { document.querySelectorAll('.view').forEach(function (v) { v.classList.toggle('hidden', v.id !== id); }); window.scrollTo(0, 0); }
  function waktu(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    return d.getDate() + ' ' + E.BULAN[d.getMonth()].slice(0, 3) + ' ' + d.getFullYear() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }
  function bisaEdit() { return S.peran === 'admin' || S.peran === 'editor'; }
  function gagal(e) { alert(e && e.message ? e.message : String(e)); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  /* =========================== otentikasi =========================== */
  function mulai() {
    if (ST.gagal) { $('pesanGagal').textContent = ST.gagal; show('pesanGagal'); return; }
    if (ST.mode === 'demo') show('bannerDemo');
    ST.onAuth(function (ev) {
      if (ev === 'PASSWORD_RECOVERY') { S.pemulihan = true; view('vSandiBaru'); }
      if (ev === 'SIGNED_OUT') { resetSesi(); view('vMasuk'); }
    });
    ST.sesi().then(function (u) {
      if (S.pemulihan || String(window.ML_HASH_AWAL || '').indexOf('type=recovery') >= 0) { view('vSandiBaru'); return; }
      if (u) setelahMasuk(u); else view('vMasuk');
    }).catch(gagal);
  }

  function setelahMasuk(u) {
    S.user = u;
    return ST.peran(u.email).then(function (p) {
      S.peran = p;
      $('akunEmail').textContent = u.email;
      $('akunPeran').textContent = p || 'tanpa akses';
      show('akunBar');
      $('btnKeluar').classList.toggle('hidden', ST.mode === 'demo');
      $('btnAnggota').classList.toggle('hidden', p !== 'admin' || ST.mode === 'demo');
      if (!p) { view('vTolak'); return; }
      document.querySelectorAll('.bisa-edit').forEach(function (el) { el.classList.toggle('hidden', !bisaEdit()); });
      mulaiPengawasDiam();
      var m = location.hash.match(/^#ml=([\w-]+)$/);
      if (m) bukaML(m[1]); else if (location.hash === '#master') ST.daftar().then(function (r) { S.list = r; window.TMSMasterUI.buka(); }).catch(gagal); else tampilDaftar();
    }).catch(gagal);
  }

  $('formMasuk').addEventListener('submit', function (e) {
    e.preventDefault();
    $('masukPesan').textContent = 'Memeriksa…';
    ST.masuk($('masukEmail').value.trim(), $('masukSandi').value).then(function () {
      $('masukSandi').value = ''; $('masukPesan').textContent = '';
      return ST.sesi().then(setelahMasuk);
    }).catch(function (err) { $('masukPesan').textContent = err.message; });
  });
  $('lupaSandi').addEventListener('click', function (e) {
    e.preventDefault();
    var email = $('masukEmail').value.trim();
    if (!email) { $('masukPesan').textContent = 'Isi email terlebih dahulu, lalu klik "Lupa kata sandi?" lagi.'; return; }
    ST.lupaSandi(email).then(function () { $('masukPesan').textContent = 'Jika email terdaftar, tautan untuk membuat kata sandi baru telah dikirim.'; })
      .catch(function (err) { $('masukPesan').textContent = err.message; });
  });
  $('formSandiBaru').addEventListener('submit', function (e) {
    e.preventDefault();
    var a = $('sandiBaru').value, b = $('sandiBaru2').value;
    if (a !== b) { $('sandiPesan').textContent = 'Kedua kata sandi tidak sama.'; return; }
    if (a.length < 12) { $('sandiPesan').textContent = 'Minimal 12 karakter.'; return; }
    ST.gantiSandi(a).then(function () {
      S.pemulihan = false; window.ML_HASH_AWAL = '';
      $('sandiBaru').value = $('sandiBaru2').value = '';
      history.replaceState(null, '', location.pathname);
      return ST.sesi().then(setelahMasuk);
    }).catch(function (err) { $('sandiPesan').textContent = err.message; });
  });

  function keluar(pesan) {
    var lanjut = S.kotor ? simpanSekarang().catch(function () {}) : Promise.resolve();
    lanjut.then(function () { return ST.keluar(); }).then(function () {
      resetSesi(); view('vMasuk');
      if (pesan) $('masukPesan').textContent = pesan;
    });
  }
  function resetSesi() {
    S.user = S.peran = S.ml = null; S.list = []; S.semua = []; S.files = []; S.kotor = false;
    hide('akunBar'); history.replaceState(null, '', location.pathname);
    ['tabelML', 'tabelAkun', 'daftarAlasan', 'pratinjau', 'daftarFile'].forEach(function (id) { $(id).innerHTML = ''; });
  }
  $('btnKeluar').addEventListener('click', function () { keluar(); });
  $('btnKeluar2').addEventListener('click', function () { keluar(); });

  // Keluar otomatis bila tidak ada aktivitas
  var timerDiam = null;
  function mulaiPengawasDiam() {
    if (ST.mode !== 'cloud') return;
    var ms = (CFG.BATAS_DIAM_MENIT || 30) * 60000;
    function reset() { clearTimeout(timerDiam); timerDiam = setTimeout(function () { if (S.user) keluar('Anda keluar otomatis karena tidak ada aktivitas selama ' + (CFG.BATAS_DIAM_MENIT || 30) + ' menit.'); }, ms); }
    ['click', 'keydown', 'mousemove', 'touchstart', 'scroll'].forEach(function (ev) { document.addEventListener(ev, reset, { passive: true }); });
    reset();
  }

  /* =========================== daftar ML =========================== */
  function tampilDaftar() {
    history.replaceState(null, '', location.pathname);
    S.ml = null; view('vDaftar');
    $('tabelML').innerHTML = '<tr><td class="hint">Memuat…</td></tr>';
    ST.daftar().then(function (rows) { S.list = rows; renderDaftar(); }).catch(gagal);
  }
  function renderDaftar() {
    var q = $('cariML').value.trim().toLowerCase();
    var ml = S.list.filter(function (r) { return String(r.klien || '').indexOf('#MASTER# ') !== 0; });
    var rows = ml.filter(function (r) { return !q || (r.judul + ' ' + (r.klien || '')).toLowerCase().indexOf(q) >= 0; });
    $('daftarKosong').classList.toggle('hidden', ml.length > 0);
    if (!rows.length) { $('tabelML').innerHTML = ''; return; }
    $('tabelML').innerHTML = '<tr><th>Judul</th><th>Klien</th><th>Periode</th><th>Terakhir diubah</th><th>Dibuat oleh</th><th></th></tr>' +
      rows.map(function (r) {
        var bolehHapus = S.peran === 'admin' || (S.peran === 'editor' && r.dibuat_oleh === S.user.email.toLowerCase());
        var per = r.periode_pembanding && r.periode_berjalan ? E.periodLabel(r.periode_pembanding) + ' – ' + E.periodLabel(r.periode_berjalan) : '<span class="hint">belum ada jurnal</span>';
        return '<tr><td><a href="#" data-buka="' + esc(r.id) + '"><b>' + esc(r.judul) + '</b></a></td><td>' + esc(r.klien || '') + '</td><td>' + per + '</td>' +
          '<td>' + waktu(r.diperbarui) + '<br><span class="hint kecil">' + esc(r.diperbarui_oleh || '') + '</span></td><td class="kecil">' + esc(r.dibuat_oleh) + '</td>' +
          '<td class="aksi-sel"><button class="btn kecil" data-buka="' + esc(r.id) + '">Buka</button>' +
          (bolehHapus ? ' <button class="btn kecil bahaya" data-hapus="' + esc(r.id) + '">Hapus</button>' : '') + '</td></tr>';
      }).join('');
  }
  $('cariML').addEventListener('input', renderDaftar);
  $('tabelML').addEventListener('click', function (e) {
    var t = e.target.closest('[data-buka],[data-hapus]'); if (!t) return;
    e.preventDefault();
    if (t.dataset.buka) bukaML(t.dataset.buka);
    if (t.dataset.hapus) {
      var r = S.list.find(function (x) { return x.id === t.dataset.hapus; });
      if (!confirm('Hapus "' + r.judul + '" secara permanen?\nSeluruh jurnal dan alasan di dalamnya akan terhapus dan tidak dapat dikembalikan.')) return;
      ST.hapus(r.id).then(tampilDaftar).catch(gagal);
    }
  });
  $('btnMaster').addEventListener('click', function () { history.replaceState(null, '', '#master'); window.TMSMasterUI.buka(); });
  $('btnBaru').addEventListener('click', function () { show('formBaru'); $('baruJudul').focus(); });
  $('btnBatalBaru').addEventListener('click', function () { hide('formBaru'); });
  $('btnBuat').addEventListener('click', function () {
    var judul = $('baruJudul').value.trim();
    if (!judul) { alert('Isi judul ML terlebih dahulu.'); return; }
    var klien = $('baruKlien').value.trim();
    var siap = $('baruJenis').value === 'tms' ? window.TMSUI.dataBaru(klien, S.list) : Promise.resolve((function () { var d0 = dataBaru(); d0.identitas.klien = klien; return d0; })());
    siap.then(function (data) { return ST.buat({ judul: judul, data: data }); }).then(function (row) {
      $('baruJudul').value = $('baruKlien').value = ''; hide('formBaru');
      bukaRow(row);
    }).catch(gagal);
  });

  function dataBaru() {
    return { versi: 1, identitas: {}, prev: '', cur: '', opsi: { cakupan: 'lr', minNominal: null, minPersen: 10, maksAkun: 10 },
      transaksi: [], overrides: {}, pilihan: {}, akun: {}, tampilkanRincian: true, penutup: '' };
  }

  /* =========================== editor ML =========================== */
  function bukaML(id) { ST.ambil(id).then(bukaRow).catch(function (e) { gagal(e); tampilDaftar(); }); }

  function bukaRow(row) {
    if (row.data && row.data.jenis === 'tms') {
      S.ml = { id: row.id, judul: row.judul, diperbarui: row.diperbarui, data: row.data };
      S.kotor = false; S.konflik = false;
      history.replaceState(null, '', '#ml=' + row.id);
      window.TMSUI.buka(S.ml);
      statusSimpan('Tersimpan ' + waktu(row.diperbarui));
      return;
    }
    var d = Object.assign(dataBaru(), row.data || {});
    d.opsi = Object.assign(dataBaru().opsi, d.opsi || {});
    S.ml = { id: row.id, judul: row.judul, diperbarui: row.diperbarui, data: d };
    S.semua = (d.transaksi || []).slice();
    S.files = []; S.kotor = false; S.konflik = false;
    aturPeriode();
    history.replaceState(null, '', '#ml=' + row.id);
    $('edJudul').value = row.judul;
    document.querySelectorAll('#t1 [data-id]').forEach(function (inp) { inp.value = d.identitas[inp.dataset.id] || ''; });
    $('tampilkanRincian').checked = d.tampilkanRincian !== false;
    $('penutup').value = d.penutup || '';
    $('infoReadonly').classList.toggle('hidden', bisaEdit());
    statusSimpan('Tersimpan ' + waktu(row.diperbarui));
    view('vEditor');
    pilihTab(S.semua.length ? 't3' : 't1');
  }

  $('btnKembali').addEventListener('click', function () {
    var lanjut = S.kotor ? simpanSekarang() : Promise.resolve();
    lanjut.then(tampilDaftar).catch(function (e) { if (confirm('Perubahan terakhir belum tersimpan (' + e.message + '). Tetap kembali?')) tampilDaftar(); });
  });

  // Tab
  function pilihTab(t) {
    S.tab = t;
    document.querySelectorAll('#tabs button').forEach(function (b) { b.classList.toggle('aktif', b.dataset.tab === t); });
    document.querySelectorAll('.tab').forEach(function (el) { el.classList.toggle('hidden', el.id !== t); });
    ({ t2: renderJurnal, t3: renderAnalisis, t4: renderAlasan, t5: renderSurat })[t] && ({ t2: renderJurnal, t3: renderAnalisis, t4: renderAlasan, t5: renderSurat })[t]();
    terapkanHakAkses();
  }
  $('tabs').addEventListener('click', function (e) { if (e.target.dataset.tab) pilihTab(e.target.dataset.tab); });
  document.querySelectorAll('[data-ke]').forEach(function (b) { b.addEventListener('click', function () { pilihTab(b.dataset.ke); window.scrollTo(0, 0); }); });

  function terapkanHakAkses() {
    var ro = !bisaEdit();
    document.querySelectorAll('#vEditor input, #vEditor textarea, #vEditor select').forEach(function (el) { el.disabled = ro; });
    document.querySelectorAll('#vEditor .bisa-edit').forEach(function (el) { el.classList.toggle('hidden', ro); });
  }

  /* ---------- simpan otomatis ---------- */
  var timerSimpan = null;
  function ubah() {
    if (!S.ml || !bisaEdit()) return;
    S.kotor = true; statusSimpan('Belum tersimpan…');
    clearTimeout(timerSimpan); timerSimpan = setTimeout(function () { simpanSekarang().catch(function () {}); }, S.ml.data.jenis === 'tms' ? 2500 : 1200);
  }
  function statusSimpan(t, cls) { ['statusSimpan', 'tmsStatus'].forEach(function (id) { var el = $(id); if (el) { el.textContent = t; el.className = 'status-simpan ' + (cls || ''); } }); }

  function dataUntukDisimpan() {
    if (S.ml.data.jenis === 'tms') return S.ml.data;
    var d = clone(S.ml.data);
    var per = [d.prev, d.cur].filter(Boolean);
    // Minimalkan data: hanya transaksi dua periode yang dibandingkan
    d.transaksi = per.length === 2 ? S.semua.filter(function (t) { return per.indexOf(t.periode) >= 0; }) : S.semua.slice();
    return d;
  }

  var antrean = Promise.resolve();
  function simpanSekarang() {
    clearTimeout(timerSimpan);
    if (!S.ml || !S.kotor || S.konflik) return Promise.resolve();
    antrean = antrean.then(function () {
      if (!S.kotor) return;
      S.kotor = false; statusSimpan('Menyimpan…');
      var ml = S.ml;
      return ST.simpan({ id: ml.id, judul: ml.judul, diperbarui: ml.diperbarui, data: dataUntukDisimpan() }).then(function (r) {
        ml.diperbarui = r.diperbarui;
        statusSimpan(S.kotor ? 'Belum tersimpan…' : 'Tersimpan ' + waktu(r.diperbarui), 'ok');
      }).catch(function (e) {
        S.kotor = true;
        if (e.konflik) {
          S.konflik = true;
          statusSimpan('Tidak tersimpan: ML ini telah diubah pengguna lain', 'err');
          alert('ML ini telah diubah oleh pengguna lain sejak Anda membukanya, sehingga perubahan Anda tidak disimpan agar tidak menimpa pekerjaan mereka.\n\nSalin teks yang Anda ubah bila perlu, lalu buka ulang ML ini dari daftar.');
        } else statusSimpan('Gagal menyimpan: ' + e.message, 'err');
        throw e;
      });
    });
    return antrean;
  }
  window.addEventListener('beforeunload', function (e) { if (S.kotor) { e.preventDefault(); e.returnValue = ''; } });

  $('edJudul').addEventListener('input', function () { S.ml.judul = $('edJudul').value.trim() || 'Tanpa judul'; ubah(); });
  document.querySelectorAll('#t1 [data-id]').forEach(function (inp) {
    inp.addEventListener('input', function () { S.ml.data.identitas[inp.dataset.id] = inp.value; ubah(); });
  });

  /* =========================== tab 2: jurnal =========================== */
  var dz = $('dropzone');
  ['dragenter', 'dragover'].forEach(function (ev) { dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add('over'); }); });
  ['dragleave', 'drop'].forEach(function (ev) { dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove('over'); }); });
  dz.addEventListener('drop', function (e) { if (bisaEdit()) bacaFile(e.dataTransfer.files); });
  $('fileInput').addEventListener('change', function (e) { bacaFile(e.target.files); e.target.value = ''; });
  $('pakaiContoh').addEventListener('click', function (e) {
    e.preventDefault(); e.stopPropagation();
    fetch('contoh/contoh-jurnal.csv').then(function (r) { if (!r.ok) throw new Error('Jurnal contoh tidak ditemukan'); return r.text(); })
      .then(function (t) { tambahFile('contoh-jurnal.csv', { CSV: E.parseCSV(t) }); }).catch(gagal);
  });

  function bacaFile(list) {
    Array.prototype.forEach.call(list, function (f) {
      if (f.size > 25 * 1024 * 1024) { alert(f.name + ' terlalu besar (maks. 25 MB).'); return; }
      var ext = f.name.split('.').pop().toLowerCase(), rd = new FileReader();
      if (ext === 'csv' || ext === 'txt') {
        rd.onload = function () { tambahFile(f.name, { CSV: E.parseCSV(rd.result) }); };
        rd.readAsText(f);
      } else {
        if (typeof XLSX === 'undefined') { alert('Pustaka pembaca Excel belum termuat (periksa internet). Simpan jurnal sebagai CSV lalu unggah ulang.'); return; }
        rd.onload = function () {
          try {
            var wb = XLSX.read(new Uint8Array(rd.result), { type: 'array', cellDates: true }), sh = {};
            wb.SheetNames.forEach(function (n) { sh[n] = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }); });
            tambahFile(f.name, sh);
          } catch (err) { alert('Gagal membaca ' + f.name + ': ' + err.message); }
        };
        rd.readAsArrayBuffer(f);
      }
    });
  }
  function skorSheet(rows) {
    var m = E.detectColumns(rows[E.findHeaderRow(rows)] || []);
    return (m.akun != null || m.kode != null ? 3 : 0) + (m.debit != null || m.jumlah != null ? 3 : 0) + (m.tanggal != null ? 2 : 0) + Object.keys(m).length;
  }
  function tambahFile(nama, sheets) {
    var names = Object.keys(sheets).filter(function (n) { return sheets[n].length > 1; });
    if (!names.length) { alert(nama + ' tidak berisi data.'); return; }
    var best = names.reduce(function (a, b) { return skorSheet(sheets[b]) > skorSheet(sheets[a]) ? b : a; });
    S.files = S.files.filter(function (f) { return f.nama !== nama; });
    var f = { nama: nama, sheets: sheets };
    aturSheet(f, best); S.files.push(f);
    prosesFile(f); renderJurnal();
  }
  function aturSheet(f, sh) { f.sheet = sh; f.rows = f.sheets[sh]; f.headerIdx = E.findHeaderRow(f.rows); f.mapping = E.detectColumns(f.rows[f.headerIdx] || []); }

  function prosesFile(f) {
    var kurang = [];
    if (f.mapping.akun == null && f.mapping.kode == null) kurang.push('Nama/Kode Akun');
    if (f.mapping.tanggal == null) kurang.push('Tanggal');
    if (f.mapping.debit == null && f.mapping.kredit == null && f.mapping.jumlah == null) kurang.push('Debit/Kredit atau Jumlah');
    S.semua = S.semua.filter(function (t) { return t.sumber !== f.nama; });
    if (kurang.length) { f.status = '<span class="err">Kolom belum dipetakan: ' + kurang.join(', ') + '</span>'; f.open = true; aturPeriode(); ubah(); return; }
    var map = Object.assign({}, f.mapping); if (map.akun == null) map.akun = map.kode;
    var r = E.normalizeRows(f.rows.slice(f.headerIdx + 1), map, f.nama);
    S.semua = S.semua.concat(r.transaksi);
    var d = 0, k = 0; r.transaksi.forEach(function (t) { d += t.debit; k += t.kredit; });
    f.status = '<span class="ok">' + r.transaksi.length + ' baris terbaca</span>' +
      (r.tanpaTanggal ? ' · <span class="warn">' + r.tanpaTanggal + ' baris tanpa tanggal valid dilewati</span>' : '') +
      (Math.abs(d - k) < 1 ? ' · debit = kredit ✓' : ' · <span class="warn">debit ≠ kredit (selisih ' + fmt(d - k) + ')</span>') +
      (f.mapping.ket == null ? ' · <span class="warn">tanpa kolom Keterangan, alasan tidak dapat dirinci</span>' : '');
    aturPeriode(); ubah();
  }

  function aturPeriode() {
    var per = E.listPeriods(S.semua), d = S.ml.data;
    if (per.length < 2) return;
    if (per.indexOf(d.prev) < 0 || per.indexOf(d.cur) < 0 || d.prev >= d.cur) { d.prev = per[per.length - 2]; d.cur = per[per.length - 1]; }
  }

  function renderJurnal() {
    var sumber = {};
    S.semua.forEach(function (t) { var s = sumber[t.sumber || '(tanpa nama)'] || (sumber[t.sumber || '(tanpa nama)'] = { n: 0, per: {} }); s.n++; s.per[t.periode] = 1; });
    var sesi = {}; S.files.forEach(function (f) { sesi[f.nama] = f; });
    var html = S.files.map(function (f) {
      var headers = (f.rows[f.headerIdx] || []).map(function (h, i) { return { i: i, h: String(h || '(kolom ' + (i + 1) + ')') }; });
      var shSel = Object.keys(f.sheets).length > 1 ? '<label class="inline">Sheet <select data-f="' + esc(f.nama) + '" data-act="sheet">' +
        Object.keys(f.sheets).map(function (n) { return '<option' + (n === f.sheet ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') + '</select></label>' : '';
      var peta = E.FIELDS.map(function (fd) {
        return '<label>' + esc(fd.label) + (fd.wajib ? ' *' : '') + '<select data-f="' + esc(f.nama) + '" data-act="map" data-key="' + fd.key + '"><option value="">— tidak ada —</option>' +
          headers.map(function (h) { return '<option value="' + h.i + '"' + (f.mapping[fd.key] === h.i ? ' selected' : '') + '>' + esc(h.h) + '</option>'; }).join('') + '</select></label>';
      }).join('');
      return '<div class="filecard"><div class="judul-baris"><div><b>' + esc(f.nama) + '</b> <span class="hint">' + (f.status || '') + '</span></div>' +
        '<div class="aksi">' + shSel + '<label class="inline">Baris judul <input type="number" min="1" class="angka-kecil" value="' + (f.headerIdx + 1) + '" data-f="' + esc(f.nama) + '" data-act="header"></label>' +
        '<button class="btn kecil bisa-edit" data-f="' + esc(f.nama) + '" data-act="hapus">Hapus</button></div></div>' +
        '<details' + (f.open ? ' open' : '') + '><summary class="hint">Periksa pemetaan kolom</summary><div class="peta">' + peta + '</div></details></div>';
    }).join('');
    html += Object.keys(sumber).filter(function (n) { return !sesi[n]; }).map(function (n) {
      return '<div class="filecard"><div class="judul-baris"><div><b>' + esc(n) + '</b> <span class="hint">' + sumber[n].n + ' baris tersimpan · ' +
        Object.keys(sumber[n].per).sort().map(E.periodLabel).join(', ') + '</span></div><button class="btn kecil bisa-edit" data-f="' + esc(n) + '" data-act="hapus">Hapus</button></div></div>';
    }).join('');
    $('daftarFile').innerHTML = html;
    var per = E.listPeriods(S.semua), info = $('ringkasJurnal');
    if (!S.semua.length) { hide(info); }
    else {
      info.innerHTML = '<b>' + S.semua.length + ' baris jurnal</b> · periode: ' + per.map(E.periodLabel).join(', ') +
        (per.length < 2 ? '<br><span class="warn">Dibutuhkan minimal dua bulan berbeda untuk perbandingan. Tambahkan jurnal bulan lainnya.</span>' :
          '<br>Yang dibandingkan: <b>' + E.periodLabel(S.ml.data.prev) + '</b> dan <b>' + E.periodLabel(S.ml.data.cur) + '</b> (bisa diubah di tab 3).');
      show(info);
    }
    terapkanHakAkses();
  }
  $('daftarFile').addEventListener('change', function (e) {
    var t = e.target, f = S.files.find(function (x) { return x.nama === t.dataset.f; }); if (!f) return;
    if (t.dataset.act === 'sheet') aturSheet(f, t.value);
    if (t.dataset.act === 'header') { f.headerIdx = Math.max(0, (+t.value || 1) - 1); f.mapping = E.detectColumns(f.rows[f.headerIdx] || []); }
    if (t.dataset.act === 'map') { if (t.value === '') delete f.mapping[t.dataset.key]; else f.mapping[t.dataset.key] = +t.value; f.open = true; }
    prosesFile(f); renderJurnal();
  });
  $('daftarFile').addEventListener('click', function (e) {
    var t = e.target; if (t.dataset.act !== 'hapus') return;
    if (!confirm('Hapus jurnal "' + t.dataset.f + '" dari ML ini?')) return;
    S.files = S.files.filter(function (x) { return x.nama !== t.dataset.f; });
    S.semua = S.semua.filter(function (x) { return (x.sumber || '(tanpa nama)') !== t.dataset.f; });
    aturPeriode(); ubah(); renderJurnal();
  });

  /* =========================== analisis =========================== */
  function hitung() {
    var d = S.ml.data, per = E.listPeriods(S.semua);
    if (per.length < 2 || !d.prev || !d.cur) return null;
    var accMap = E.aggregate(S.semua, d.overrides);
    var minN = d.opsi.minNominal != null && d.opsi.minNominal !== '' ? +d.opsi.minNominal : E.suggestMateriality(accMap, d.cur, d.opsi.cakupan);
    var opsi = { prev: d.prev, cur: d.cur, cakupan: d.opsi.cakupan, minNominal: minN, minPersen: +d.opsi.minPersen || 0, maksAkun: +d.opsi.maksAkun || 10 };
    var rows = E.analyze(accMap, opsi);
    rows.forEach(function (r) { if (d.pilihan[r.akun.key] != null) r.dibahas = d.pilihan[r.akun.key]; });
    return { accMap: accMap, rows: rows, opsi: opsi };
  }

  function renderAnalisis() {
    var d = S.ml.data, per = E.listPeriods(S.semua);
    if (per.length < 2) {
      $('tabelAkun').innerHTML = '<tr><td class="hint">Unggah jurnal minimal dua bulan di tab 2 terlebih dahulu.</td></tr>';
      $('ringkasanLR').innerHTML = ''; return;
    }
    var opts = per.map(function (p) { return '<option value="' + p + '">' + E.periodLabel(p) + '</option>'; }).join('');
    $('prev').innerHTML = opts; $('cur').innerHTML = opts;
    $('prev').value = d.prev; $('cur').value = d.cur; $('cakupan').value = d.opsi.cakupan;
    $('minPersen').value = d.opsi.minPersen; $('maksAkun').value = d.opsi.maksAkun;
    var h = hitung();
    $('minNominal').value = d.opsi.minNominal != null && d.opsi.minNominal !== '' ? fmtInput(d.opsi.minNominal) : '';
    $('minNominal').placeholder = 'otomatis: ' + fmtInput(h.opsi.minNominal);
    var s = E.summary(h.accMap, d.prev, d.cur), P = E.periodLabel(d.prev), C = E.periodLabel(d.cur);
    function brs(l, a) { return '<tr><td>' + l + '</td><td class="n">' + fmt(a[0]) + '</td><td class="n">' + fmt(a[1]) + '</td><td class="n">' + fmt(a[1] - a[0]) + '</td></tr>'; }
    $('ringkasanLR').innerHTML = (s.pendapatan[0] || s.pendapatan[1] || s.beban[0] || s.beban[1]) ?
      '<div class="tablewrap"><table class="data ringkas"><tr><th>Ringkasan laba rugi</th><th class="n">' + P + '</th><th class="n">' + C + '</th><th class="n">Selisih</th></tr>' +
      brs('Total pendapatan', s.pendapatan) + brs('Total beban', s.beban) + brs('<b>Laba (rugi)</b>', s.laba) + '</table></div>' : '';
    var kat = Object.keys(E.KATEGORI);
    $('tabelAkun').innerHTML = '<tr><th>Bahas</th><th>Akun</th><th>Kategori</th><th class="n">' + P + '</th><th class="n">' + C + '</th><th class="n">Selisih</th><th class="n">%</th><th>Catatan</th></tr>' +
      h.rows.map(function (r) {
        var cls = r.arah === 'naik' ? 'naik' : r.arah === 'turun' ? 'turun' : '';
        var note = (r.status === 'baru' ? '<span class="badge">baru</span> ' : r.status === 'nihil' ? '<span class="badge">nihil</span> ' : '') +
          (!r.lolos ? '<span class="badge">di bawah kriteria</span> ' : '') + (d.pilihan[r.akun.key] != null ? '<span class="badge biru">dipilih manual</span>' : '');
        return '<tr class="' + (r.dibahas ? 'dibahas' : '') + '"><td><input type="checkbox" data-pilih="' + esc(r.akun.key) + '"' + (r.dibahas ? ' checked' : '') + '></td>' +
          '<td>' + esc((r.akun.kode ? r.akun.kode + ' · ' : '') + r.akun.nama) + '</td>' +
          '<td><select data-kat="' + esc(r.akun.key) + '">' + kat.map(function (k) { return '<option value="' + k + '"' + (k === r.akun.kategori ? ' selected' : '') + '>' + E.KATEGORI[k].label + '</option>'; }).join('') + '</select></td>' +
          '<td class="n">' + fmt(r.prev) + '</td><td class="n">' + fmt(r.cur) + '</td><td class="n ' + cls + '">' + (r.delta > 0 ? '▲ ' : r.delta < 0 ? '▼ ' : '') + fmt(Math.abs(r.delta)) + '</td>' +
          '<td class="n ' + cls + '">' + (r.persen == null ? '–' : (r.persen > 0 ? '+' : r.persen < 0 ? '−' : '') + E.pctText(r.persen)) + '</td><td>' + note + '</td></tr>';
      }).join('');
    terapkanHakAkses();
  }
  document.querySelectorAll('[data-opsi]').forEach(function (el) {
    el.addEventListener('change', function () {
      var d = S.ml.data;
      if (el.id === 'prev' || el.id === 'cur') {
        var a = $('prev').value, b = $('cur').value;
        if (a === b) { alert('Periode pembanding dan periode berjalan harus berbeda.'); renderAnalisis(); return; }
        d.prev = a < b ? a : b; d.cur = a < b ? b : a;
      } else if (el.id === 'minNominal') d.opsi.minNominal = el.value.trim() ? E.parseNumber(el.value) : null;
      else d.opsi[el.id] = el.type === 'number' ? +el.value : el.value;
      ubah(); renderAnalisis();
    });
  });
  $('tabelAkun').addEventListener('change', function (e) {
    var t = e.target, d = S.ml.data;
    if (t.dataset.pilih) d.pilihan[t.dataset.pilih] = t.checked;
    if (t.dataset.kat) d.overrides[t.dataset.kat] = t.value;
    ubah(); renderAnalisis();
  });

  /* =========================== tab 4: alasan =========================== */
  function renderAlasan() {
    var h = hitung(), box = $('daftarAlasan');
    if (!h) { box.innerHTML = '<p class="hint">Unggah jurnal dan pilih akun di tab 3 terlebih dahulu.</p>'; return; }
    var pilih = h.rows.filter(function (r) { return r.dibahas; });
    if (!pilih.length) { box.innerHTML = '<p class="hint">Belum ada akun yang dipilih untuk dibahas (tab 3).</p>'; return; }
    var P = E.periodLabel(h.opsi.prev), C = E.periodLabel(h.opsi.cur), akun = S.ml.data.akun;
    box.innerHTML = pilih.map(function (r) {
      var sis = E.teksSistem(r, h.accMap, h.opsi.prev, h.opsi.cur), a = akun[r.akun.key] || {};
      var top = sis.drivers.filter(function (g) { return Math.abs(g.delta) > 0.5; }).slice(0, 6);
      var cls = r.arah === 'naik' ? 'naik' : 'turun';
      return '<div class="alasan-card" data-key="' + esc(r.akun.key) + '">' +
        '<div class="alasan-head"><div><b>' + esc(r.akun.nama) + '</b> <span class="' + cls + '">' + (r.delta > 0 ? '▲ ' : '▼ ') + fmt(Math.abs(r.delta)) + (r.persen == null ? '' : ' (' + E.pctText(r.persen) + ')') + '</span>' +
        ' <span class="hint">' + P + ': ' + fmt(r.prev) + ' → ' + C + ': ' + fmt(r.cur) + '</span></div>' + badgeAlasan(a, r) + '</div>' +
        '<div class="dua-kolom"><div class="kiri"><h4>Analisis sistem: pendorong perubahan</h4>' +
        (top.length ? '<table class="data mini"><tr><th>Kelompok keterangan</th><th class="n">' + P + '</th><th class="n">' + C + '</th><th class="n">Selisih</th></tr>' +
          top.map(function (g) { return '<tr><td>' + esc(g.label) + ' <span class="badge">' + g.sifat + '</span></td><td class="n">' + fmt(g.prev) + '</td><td class="n">' + fmt(g.cur) + '</td><td class="n">' + fmt(g.delta) + '</td></tr>'; }).join('') + '</table>' : '<p class="hint">Tidak ada rincian.</p>') +
        '<h4>Rekomendasi alasan dari sistem</h4><div class="teks-sistem">' + esc(sis.alasan) + '</div>' +
        '<h4>Rekomendasi tindak lanjut dari sistem</h4><div class="teks-sistem">' + esc(sis.rekomendasi) + '</div></div>' +
        '<div class="kanan"><label>Alasan yang masuk ke surat<textarea data-f="alasan" rows="12">' + esc(a.alasan != null ? a.alasan : sis.alasan) + '</textarea></label>' +
        '<label>Rekomendasi yang masuk ke surat<textarea data-f="rekomendasi" rows="4">' + esc(a.rekomendasi != null ? a.rekomendasi : sis.rekomendasi) + '</textarea></label>' +
        '<button class="btn kecil bisa-edit" data-act="reset">Kembalikan ke rekomendasi sistem</button></div></div></div>';
    }).join('');
    terapkanHakAkses();
  }
  function badgeAlasan(a, r) {
    var diedit = a.alasan != null || a.rekomendasi != null;
    var s = diedit ? '<span class="badge kuning">ditulis ulang</span>' : '<span class="badge hijau">memakai rekomendasi sistem</span>';
    if (diedit && a.deltaSaatEdit != null && Math.abs(a.deltaSaatEdit - r.delta) > 0.5) s += ' <span class="badge merah">angka berubah sejak alasan ditulis: periksa kembali</span>';
    return '<span class="status-alasan">' + s + '</span>';
  }
  $('daftarAlasan').addEventListener('input', function (e) {
    var t = e.target; if (!t.dataset.f) return;
    var card = t.closest('.alasan-card'), key = card.dataset.key, akun = S.ml.data.akun;
    var a = akun[key] || (akun[key] = {});
    a[t.dataset.f] = t.value;
    var h = hitung(), r = h.rows.find(function (x) { return x.akun.key === key; });
    a.deltaSaatEdit = r ? r.delta : null;
    card.querySelector('.status-alasan').outerHTML = badgeAlasan(a, r);
    ubah();
  });
  $('daftarAlasan').addEventListener('click', function (e) {
    if (e.target.dataset.act !== 'reset') return;
    var key = e.target.closest('.alasan-card').dataset.key;
    if (!confirm('Ganti teks dengan rekomendasi sistem? Teks yang Anda tulis untuk akun ini akan hilang.')) return;
    delete S.ml.data.akun[key]; ubah(); renderAlasan();
  });

  /* =========================== tab 5: surat =========================== */
  function mlUntukSurat(h) {
    var d = S.ml.data;
    return { identitas: d.identitas, prev: h.opsi.prev, cur: h.opsi.cur, opsi: h.opsi, akun: d.akun, tampilkanRincian: d.tampilkanRincian, penutup: d.penutup };
  }
  function renderSurat() {
    var h = hitung();
    if (!h) { $('pratinjau').innerHTML = '<p class="hint">Unggah jurnal terlebih dahulu.</p>'; return; }
    $('pratinjau').innerHTML = Surat.keHtml(Surat.susunBlok(mlUntukSurat(h), h));
  }
  $('tampilkanRincian').addEventListener('change', function () { S.ml.data.tampilkanRincian = this.checked; ubah(); renderSurat(); });
  $('penutup').addEventListener('input', function () { S.ml.data.penutup = this.value; ubah(); });
  $('penutup').addEventListener('change', renderSurat);

  function namaFile(prefix, ext) {
    var j = (S.ml.judul || 'ML').replace(/[^A-Za-z0-9À-ž _.-]+/g, ' ').replace(/\s+/g, ' ').trim();
    return (prefix ? prefix + ' ' : '') + j + '.' + ext;
  }
  function unduh(blob, nama) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nama;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  $('btnWord').addEventListener('click', function () {
    var h = hitung(); if (!h) { alert('Belum ada data jurnal.'); return; }
    var bytes = DocxMaker.buat(Surat.susunBlok(mlUntukSurat(h), h), { judul: S.ml.judul, penulis: S.ml.data.identitas.konsultan || '' });
    unduh(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), namaFile('', 'docx'));
  });
  $('btnExcel').addEventListener('click', function () {
    var h = hitung(); if (!h) { alert('Belum ada data jurnal.'); return; }
    var P = E.periodLabel(h.opsi.prev), C = E.periodLabel(h.opsi.cur);
    var akun = [['Dibahas', 'Kode', 'Akun', 'Kategori', P, C, 'Selisih', '%', 'Status']].concat(h.rows.map(function (r) {
      return [r.dibahas ? 'Ya' : '', r.akun.kode, r.akun.nama, E.KATEGORI[r.akun.kategori].label, Math.round(r.prev), Math.round(r.cur), Math.round(r.delta), r.persen == null ? '' : Math.round(r.persen * 10) / 10, r.status];
    }));
    var pend = [['Akun', 'Kelompok keterangan', P, C, 'Selisih', 'Sifat', 'Jml trx ' + P, 'Jml trx ' + C]];
    h.rows.filter(function (r) { return r.dibahas; }).forEach(function (r) {
      E.buildDrivers(r.akun, h.opsi.prev, h.opsi.cur).forEach(function (g) { pend.push([r.akun.nama, g.label, Math.round(g.prev), Math.round(g.cur), Math.round(g.delta), g.sifat, g.nPrev, g.nCur]); });
    });
    var jur = [['Tanggal', 'Periode', 'No Bukti', 'Kode', 'Akun', 'Keterangan', 'Debit', 'Kredit', 'File']].concat(
      S.semua.filter(function (t) { return t.periode === h.opsi.prev || t.periode === h.opsi.cur; }).map(function (t) { return [t.tanggal, t.periode, t.bukti, t.kode, t.akun, t.ket, t.debit, t.kredit, t.sumber]; }));
    if (typeof XLSX === 'undefined') { alert('Pustaka Excel belum termuat (periksa internet).'); return; }
    var wb = XLSX.utils.book_new();
    [['Analisis Akun', akun, [8, 10, 40, 12, 16, 16, 16, 8, 8]], ['Pendorong Perubahan', pend, [36, 60, 16, 16, 16, 14, 10, 10]], ['Jurnal', jur, [11, 9, 16, 9, 34, 60, 15, 15, 20]]].forEach(function (x) {
      var ws = XLSX.utils.aoa_to_sheet(x[1]); ws['!cols'] = x[2].map(function (w) { return { wch: w }; }); XLSX.utils.book_append_sheet(wb, ws, x[0]);
    });
    XLSX.writeFile(wb, namaFile('Kertas Kerja', 'xlsx'));
  });

  /* =========================== anggota & log =========================== */
  $('btnAnggota').addEventListener('click', function () {
    var lanjut = S.kotor ? simpanSekarang() : Promise.resolve();
    lanjut.then(function () { S.ml = null; history.replaceState(null, '', location.pathname); view('vAnggota'); muatAnggota(); });
  });
  $('btnKembaliAnggota').addEventListener('click', tampilDaftar);
  function muatAnggota() {
    ST.anggota().then(function (rows) {
      $('tabelAnggota').innerHTML = '<tr><th>Email</th><th>Nama</th><th>Peran</th><th></th></tr>' + rows.map(function (a) {
        return '<tr><td>' + esc(a.email) + '</td><td>' + esc(a.nama || '') + '</td><td>' + esc(a.peran) + '</td><td>' +
          (a.email === S.user.email.toLowerCase() ? '<span class="hint">Anda</span>' : '<button class="btn kecil bahaya" data-hapus-ag="' + esc(a.email) + '">Cabut akses</button>') + '</td></tr>';
      }).join('');
    }).catch(gagal);
    ST.log().then(function (rows) {
      $('tabelLog').innerHTML = '<tr><th>Waktu</th><th>Pengguna</th><th>Aksi</th><th>ML</th></tr>' + rows.map(function (l) {
        return '<tr><td>' + waktu(l.waktu) + '</td><td>' + esc(l.email) + '</td><td>' + esc(l.aksi) + '</td><td>' + esc(l.judul || '') + '</td></tr>';
      }).join('');
    }).catch(gagal);
  }
  $('btnTambahAnggota').addEventListener('click', function () {
    var email = $('agEmail').value.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { alert('Email tidak valid.'); return; }
    ST.simpanAnggota({ email: email, nama: $('agNama').value.trim(), peran: $('agPeran').value }).then(function () { $('agEmail').value = $('agNama').value = ''; muatAnggota(); }).catch(gagal);
  });
  $('tabelAnggota').addEventListener('click', function (e) {
    var em = e.target.dataset.hapusAg; if (!em) return;
    if (!confirm('Cabut akses ' + em + '? Pengguna ini tidak akan bisa melihat ML apa pun.')) return;
    ST.hapusAnggota(em).then(muatAnggota).catch(gagal);
  });

  window.MLApp = {
    S: S, ST: ST, ubah: ubah, simpanSekarang: simpanSekarang, bisaEdit: bisaEdit, esc: esc, fmt: fmt, unduh: unduh, view: view,
    tampilDaftar: tampilDaftar, waktu: waktu, gagal: gagal, statusSimpan: statusSimpan
  };
  // Tunggu semua skrip (termasuk editor TMS) termuat sebelum membuka ML dari alamat halaman
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mulai); else setTimeout(mulai, 0);
})();
