/* Antarmuka: unggah → pemetaan kolom → analisis → draf ML → ekspor */
(function () {
  'use strict';
  var E = window.MLEngine;
  var $ = function (id) { return document.getElementById(id); };
  var state = { files: [], trans: [], accMap: null, rows: [], overrides: {}, periods: [] };

  /* ---------------- util ---------------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }
  function fmt(n) { return E.rp(n).replace('Rp ', ''); }
  function fmtInput(n) { return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function show(id) { $(id).classList.remove('hidden'); }
  function hide(id) { $(id).classList.add('hidden'); }
  function store(k, v) { try { localStorage.setItem('mlo_' + k, v); } catch (e) { /* abaikan */ } }
  function load(k) { try { return localStorage.getItem('mlo_' + k); } catch (e) { return null; } }

  // Simpan isian identitas antar kunjungan (hanya di browser ini)
  ['klien', 'kepada', 'konsultan', 'tglsurat', 'nosurat', 'ttd'].forEach(function (id) {
    var v = load(id); if (v) $(id).value = v;
    $(id).addEventListener('input', function () { store(id, $(id).value); });
  });
  if (!$('tglsurat').value) {
    var d = new Date();
    $('tglsurat').placeholder = 'Jakarta, ' + d.getDate() + ' ' + E.BULAN[d.getMonth()] + ' ' + d.getFullYear();
  }

  /* ---------------- membaca file ---------------- */
  var dz = $('dropzone');
  ['dragenter', 'dragover'].forEach(function (ev) { dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add('over'); }); });
  ['dragleave', 'drop'].forEach(function (ev) { dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove('over'); }); });
  dz.addEventListener('drop', function (e) { handleFiles(e.dataTransfer.files); });
  $('fileInput').addEventListener('change', function (e) { handleFiles(e.target.files); e.target.value = ''; });
  $('pakaiContoh').addEventListener('click', function (e) {
    e.preventDefault(); e.stopPropagation();
    fetch('contoh/contoh-jurnal.csv').then(function (r) { if (!r.ok) throw new Error(); return r.text(); })
      .then(function (t) { addFile('contoh-jurnal.csv', { 'CSV': E.parseCSV(t) }); if (!$('klien').value) $('klien').value = 'PT Pelayaran Bahari Nusantara'; })
      .catch(function () { alert('Jurnal contoh tidak dapat dimuat. Buka aplikasi melalui GitHub Pages atau unggah file contoh/contoh-jurnal.xlsx secara manual.'); });
  });

  function handleFiles(list) {
    Array.prototype.forEach.call(list, function (f) {
      var ext = f.name.split('.').pop().toLowerCase();
      var reader = new FileReader();
      if (ext === 'csv' || ext === 'txt') {
        reader.onload = function () { addFile(f.name, { 'CSV': E.parseCSV(reader.result) }); };
        reader.readAsText(f);
      } else {
        if (typeof XLSX === 'undefined') {
          alert('Pustaka pembaca Excel belum termuat (periksa koneksi internet). Sementara itu, simpan jurnal sebagai CSV lalu unggah ulang.');
          return;
        }
        reader.onload = function () {
          try {
            var wb = XLSX.read(new Uint8Array(reader.result), { type: 'array', cellDates: true });
            var sheets = {};
            wb.SheetNames.forEach(function (n) {
              sheets[n] = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' });
            });
            addFile(f.name, sheets);
          } catch (err) { alert('Gagal membaca ' + f.name + ': ' + err.message); }
        };
        reader.readAsArrayBuffer(f);
      }
    });
  }

  function sheetScore(rows) {
    var h = E.findHeaderRow(rows);
    var m = E.detectColumns(rows[h] || []);
    return (m.akun != null || m.kode != null ? 3 : 0) + (m.debit != null || m.jumlah != null ? 3 : 0) + (m.tanggal != null ? 2 : 0) + Object.keys(m).length;
  }

  function addFile(name, sheets) {
    var names = Object.keys(sheets).filter(function (n) { return sheets[n].length > 1; });
    if (!names.length) { alert(name + ' tidak berisi data.'); return; }
    var best = names.reduce(function (a, b) { return sheetScore(sheets[b]) > sheetScore(sheets[a]) ? b : a; });
    var f = { id: 'f' + Date.now() + Math.random().toString(36).slice(2, 6), name: name, sheets: sheets, sheet: best };
    setSheet(f, best);
    state.files.push(f);
    renderFiles();
    rebuild();
  }

  function setSheet(f, sheet) {
    f.sheet = sheet;
    f.rows = f.sheets[sheet];
    f.headerIdx = E.findHeaderRow(f.rows);
    f.mapping = E.detectColumns(f.rows[f.headerIdx] || []);
  }

  function renderFiles() {
    var box = $('daftarFile');
    box.innerHTML = state.files.map(function (f) {
      var headers = (f.rows[f.headerIdx] || []).map(function (h, i) { return { i: i, h: String(h || '(kolom ' + (i + 1) + ')') }; });
      var sheetSel = Object.keys(f.sheets).length > 1
        ? '<label style="flex-direction:row;align-items:center;gap:6px">Sheet <select data-f="' + f.id + '" data-act="sheet">' +
          Object.keys(f.sheets).map(function (n) { return '<option' + (n === f.sheet ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') + '</select></label>'
        : '';
      var peta = E.FIELDS.map(function (fd) {
        var opts = '<option value="">— tidak ada —</option>' + headers.map(function (h) {
          return '<option value="' + h.i + '"' + (f.mapping[fd.key] === h.i ? ' selected' : '') + '>' + esc(h.h) + '</option>';
        }).join('');
        return '<label>' + esc(fd.label) + (fd.wajib ? ' *' : '') + '<select data-f="' + f.id + '" data-act="map" data-key="' + fd.key + '">' + opts + '</select></label>';
      }).join('');
      return '<div class="filecard"><div class="judul"><div><b>' + esc(f.name) + '</b> <span class="hint" id="stat_' + f.id + '"></span></div>' +
        '<div style="display:flex;gap:10px;align-items:center">' + sheetSel +
        '<label style="flex-direction:row;align-items:center;gap:6px">Baris judul kolom <input type="number" min="1" style="width:70px" value="' + (f.headerIdx + 1) + '" data-f="' + f.id + '" data-act="header"></label>' +
        '<button class="btn kecil" data-f="' + f.id + '" data-act="hapus">Hapus</button></div></div>' +
        '<details' + (f.open ? ' open' : '') + ' data-f="' + f.id + '"><summary class="hint">Periksa pemetaan kolom (terdeteksi otomatis)</summary><div class="peta">' + peta + '</div></details></div>';
    }).join('');
  }

  $('daftarFile').addEventListener('change', function (e) {
    var t = e.target, f = state.files.find(function (x) { return x.id === t.dataset.f; });
    if (!f) return;
    if (t.dataset.act === 'sheet') setSheet(f, t.value);
    if (t.dataset.act === 'header') { f.headerIdx = Math.max(0, (+t.value || 1) - 1); f.mapping = E.detectColumns(f.rows[f.headerIdx] || []); }
    if (t.dataset.act === 'map') { if (t.value === '') delete f.mapping[t.dataset.key]; else f.mapping[t.dataset.key] = +t.value; f.open = true; }
    renderFiles(); rebuild();
  });
  $('daftarFile').addEventListener('click', function (e) {
    var t = e.target;
    if (t.dataset.act === 'hapus') { state.files = state.files.filter(function (x) { return x.id !== t.dataset.f; }); renderFiles(); rebuild(); }
  });

  /* ---------------- gabung & siapkan periode ---------------- */
  function rebuild() {
    state.trans = [];
    var pesan = [];
    state.files.forEach(function (f) {
      var st = $('stat_' + f.id);
      var kurang = [];
      if (f.mapping.akun == null && f.mapping.kode == null) kurang.push('Nama/Kode Akun');
      if (f.mapping.tanggal == null) kurang.push('Tanggal');
      if (f.mapping.debit == null && f.mapping.kredit == null && f.mapping.jumlah == null) kurang.push('Debit/Kredit atau Jumlah');
      if (kurang.length) { st.innerHTML = '<span class="err">Kolom belum dipetakan: ' + kurang.join(', ') + '</span>'; return; }
      var map = Object.assign({}, f.mapping);
      if (map.akun == null) map.akun = map.kode;
      var r = E.normalizeRows(f.rows.slice(f.headerIdx + 1), map, f.name);
      state.trans = state.trans.concat(r.transaksi);
      var d = r.transaksi.reduce(function (s, x) { return s + x.debit; }, 0);
      var k = r.transaksi.reduce(function (s, x) { return s + x.kredit; }, 0);
      var seimbang = Math.abs(d - k) < 1;
      st.innerHTML = '<span class="ok">' + r.transaksi.length + ' baris terbaca</span>' +
        (r.tanpaTanggal ? ' · <span class="warn">' + r.tanpaTanggal + ' baris tanpa tanggal valid dilewati</span>' : '') +
        (seimbang ? ' · debit = kredit ✓' : ' · <span class="warn">debit ≠ kredit (selisih ' + fmt(d - k) + ')</span>');
      if (!f.mapping.ket && f.mapping.ket !== 0) pesan.push('File ' + f.name + ' tidak memiliki kolom Keterangan, sehingga alasan perubahan tidak dapat dirinci.');
    });
    state.periods = E.listPeriods(state.trans);
    var info = $('infoJurnal');
    if (!state.trans.length) { hide('infoJurnal'); hide('langkah3'); hide('langkah4'); hide('langkah5'); return; }
    info.innerHTML = '<b>' + state.trans.length + ' baris jurnal</b> siap dianalisis, mencakup periode: ' +
      state.periods.map(E.periodLabel).join(', ') + '.' +
      (state.periods.length < 2 ? '<br><span class="warn">Dibutuhkan minimal dua bulan berbeda untuk perbandingan. Tambahkan jurnal bulan lainnya.</span>' : '') +
      (pesan.length ? '<br><span class="warn">' + pesan.map(esc).join('<br>') + '</span>' : '');
    show('infoJurnal');
    if (state.periods.length < 2) { hide('langkah3'); return; }
    var opts = state.periods.map(function (p) { return '<option value="' + p + '">' + E.periodLabel(p) + '</option>'; }).join('');
    var pv = $('prev').value, cv = $('cur').value;
    $('prev').innerHTML = opts; $('cur').innerHTML = opts;
    $('prev').value = state.periods.indexOf(pv) >= 0 ? pv : state.periods[state.periods.length - 2];
    $('cur').value = state.periods.indexOf(cv) >= 0 ? cv : state.periods[state.periods.length - 1];
    state.accMap = E.aggregate(state.trans, state.overrides);
    $('minNominal').value = fmtInput(E.suggestMateriality(state.accMap, $('cur').value, $('cakupan').value));
    show('langkah3');
  }

  ['cur', 'cakupan'].forEach(function (id) {
    $(id).addEventListener('change', function () {
      if (!state.accMap) return;
      $('minNominal').value = fmtInput(E.suggestMateriality(state.accMap, $('cur').value, $('cakupan').value));
    });
  });
  $('minNominal').addEventListener('blur', function () { $('minNominal').value = fmtInput(E.parseNumber($('minNominal').value)); });

  /* ---------------- analisis ---------------- */
  function opsi() {
    return {
      prev: $('prev').value, cur: $('cur').value, cakupan: $('cakupan').value,
      minNominal: E.parseNumber($('minNominal').value),
      minPersen: +$('minPersen').value || 0,
      maksAkun: +$('maksAkun').value || 10
    };
  }

  function runAnalysis() {
    var o = opsi();
    if (o.prev === o.cur) { alert('Periode pembanding dan periode berjalan harus berbeda.'); return; }
    if (o.prev > o.cur) { var t = o.prev; o.prev = o.cur; o.cur = t; $('prev').value = o.prev; $('cur').value = o.cur; }
    state.accMap = E.aggregate(state.trans, state.overrides);
    state.rows = E.analyze(state.accMap, o);
    state.opsi = o;
    renderSummary(); renderTable();
    show('langkah4'); hide('langkah5');
    $('langkah4').scrollIntoView({ behavior: 'smooth' });
  }
  $('btnAnalisis').addEventListener('click', runAnalysis);

  function renderSummary() {
    var o = state.opsi, s = E.summary(state.accMap, o.prev, o.cur);
    if (!s.pendapatan[0] && !s.pendapatan[1] && !s.beban[0] && !s.beban[1]) { $('ringkasanLR').innerHTML = ''; return; }
    function row(label, a) {
      var d = a[1] - a[0];
      return '<tr><td>' + label + '</td><td class="n">' + fmt(a[0]) + '</td><td class="n">' + fmt(a[1]) + '</td><td class="n">' + fmt(d) + '</td></tr>';
    }
    $('ringkasanLR').innerHTML = '<div class="tablewrap"><table class="data"><tr><th>Ringkasan laba rugi</th><th class="n">' + E.periodLabel(o.prev) + '</th><th class="n">' + E.periodLabel(o.cur) + '</th><th class="n">Selisih</th></tr>' +
      row('Total pendapatan', s.pendapatan) + row('Total beban', s.beban) + row('<b>Laba (rugi)</b>', s.laba) + '</table></div>';
  }

  function renderTable() {
    var o = state.opsi;
    var katOpts = Object.keys(E.KATEGORI);
    var html = '<tr><th>Bahas</th><th>Akun</th><th>Kategori</th><th class="n">' + E.periodLabel(o.prev) + '</th><th class="n">' + E.periodLabel(o.cur) + '</th><th class="n">Selisih</th><th class="n">%</th><th>Catatan</th></tr>';
    html += state.rows.map(function (r, i) {
      var cls = r.arah === 'naik' ? 'naik' : r.arah === 'turun' ? 'turun' : '';
      var sel = katOpts.map(function (k) { return '<option value="' + k + '"' + (k === r.akun.kategori ? ' selected' : '') + '>' + E.KATEGORI[k].label + '</option>'; }).join('');
      var note = r.status === 'baru' ? '<span class="badge">akun baru bulan ini</span>' : r.status === 'nihil' ? '<span class="badge">nihil bulan ini</span>' : '';
      if (!r.lolos) note += ' <span class="badge">di bawah kriteria</span>';
      return '<tr class="' + (r.dibahas ? 'dibahas' : '') + '"><td><input type="checkbox" data-i="' + i + '"' + (r.dibahas ? ' checked' : '') + '></td>' +
        '<td>' + esc((r.akun.kode ? r.akun.kode + ' · ' : '') + r.akun.nama) + '</td>' +
        '<td><select data-key="' + esc(r.akun.key) + '">' + sel + '</select></td>' +
        '<td class="n">' + fmt(r.prev) + '</td><td class="n">' + fmt(r.cur) + '</td>' +
        '<td class="n ' + cls + '">' + (r.delta > 0 ? '▲ ' : r.delta < 0 ? '▼ ' : '') + fmt(Math.abs(r.delta)) + '</td>' +
        '<td class="n ' + cls + '">' + (r.persen == null ? '–' : (r.persen > 0 ? '+' : r.persen < 0 ? '−' : '') + E.pctText(r.persen)) + '</td>' +
        '<td>' + note + '</td></tr>';
    }).join('');
    $('tabelAkun').innerHTML = html;
  }

  $('tabelAkun').addEventListener('change', function (e) {
    var t = e.target;
    if (t.type === 'checkbox') {
      state.rows[+t.dataset.i].dibahas = t.checked;
      t.closest('tr').classList.toggle('dibahas', t.checked);
    } else if (t.tagName === 'SELECT') {
      state.overrides[t.dataset.key] = t.value;
      var keep = {};
      state.rows.forEach(function (r) { keep[r.akun.key] = r.dibahas; });
      state.accMap = E.aggregate(state.trans, state.overrides);
      state.rows = E.analyze(state.accMap, state.opsi);
      state.rows.forEach(function (r) { if (keep[r.akun.key] != null) r.dibahas = keep[r.akun.key]; });
      renderSummary(); renderTable();
    }
  });

  /* ---------------- draf management letter ---------------- */
  function v(id, def) { return esc($(id).value.trim() || def); }

  function buildDocument() {
    var o = state.opsi, P = E.periodLabel(o.prev), C = E.periodLabel(o.cur);
    var pilih = state.rows.filter(function (r) { return r.dibahas; });
    var klien = v('klien', '[Nama Klien]');
    var h = [];
    h.push('<h1>MANAGEMENT LETTER</h1>');
    h.push('<p style="text-align:center">Analisis Perubahan Akun ' + esc(C) + ' dibandingkan ' + esc(P) + '</p><br>');
    h.push('<table class="meta"><tr><td>Nomor</td><td>: ' + v('nosurat', '[Nomor Surat]') + '</td></tr>' +
      '<tr><td>Perihal</td><td>: Management Letter atas Perubahan Akun Periode ' + esc(C) + '</td></tr></table>');
    h.push('<p>' + v('tglsurat', $('tglsurat').placeholder) + '</p>');
    h.push('<p>Kepada Yth.<br>' + v('kepada', 'Direksi') + '<br>' + klien + '<br>di tempat</p>');
    h.push('<p>Dengan hormat,</p>');
    h.push('<p>Berdasarkan penelaahan kami atas jurnal ' + klien + ' untuk periode ' + esc(P) + ' dan ' + esc(C) +
      ', bersama ini kami sampaikan akun-akun yang mengalami kenaikan atau penurunan signifikan beserta penyebabnya. ' +
      'Suatu akun kami anggap signifikan apabila perubahannya sekurang-kurangnya ' + E.rp(o.minNominal) + ' dan ' + o.minPersen + '% dibandingkan periode sebelumnya.</p>');

    var s = E.summary(state.accMap, o.prev, o.cur);
    if (s.pendapatan[0] || s.pendapatan[1] || s.beban[0] || s.beban[1]) {
      h.push('<h2>A. Ringkasan Kinerja</h2>');
      var dl = s.laba[1] - s.laba[0];
      h.push('<p>Pada ' + esc(C) + ' perusahaan membukukan total pendapatan ' + E.rp(s.pendapatan[1]) + ' dan total beban ' + E.rp(s.beban[1]) +
        ', sehingga ' + (s.laba[1] >= 0 ? 'memperoleh laba' : 'mengalami rugi') + ' sebesar ' + E.rp(Math.abs(s.laba[1])) + '. ' +
        'Dibandingkan ' + esc(P) + ' yang ' + (s.laba[0] >= 0 ? 'mencatat laba' : 'mencatat rugi') + ' sebesar ' + E.rp(Math.abs(s.laba[0])) +
        ', hasil usaha ' + (dl >= 0 ? 'membaik' : 'memburuk') + ' sebesar ' + E.rp(Math.abs(dl)) + '.</p>');
      h.push('<table><tr><th>Uraian</th><th class="n">' + esc(P) + '</th><th class="n">' + esc(C) + '</th><th class="n">Selisih</th></tr>' +
        [['Total pendapatan', s.pendapatan], ['Total beban', s.beban], ['Laba (rugi)', s.laba]].map(function (x) {
          return '<tr><td>' + x[0] + '</td><td class="n">' + fmt(x[1][0]) + '</td><td class="n">' + fmt(x[1][1]) + '</td><td class="n">' + fmt(x[1][1] - x[1][0]) + '</td></tr>';
        }).join('') + '</table>');
    }

    h.push('<h2>' + (h.join('').indexOf('A. Ringkasan') >= 0 ? 'B' : 'A') + '. Akun yang Mengalami Perubahan Signifikan</h2>');
    if (!pilih.length) {
      h.push('<p>Tidak terdapat akun yang memenuhi kriteria signifikansi pada periode ini.</p>');
    } else {
      h.push('<table><tr><th>No</th><th>Akun</th><th class="n">' + esc(P) + '</th><th class="n">' + esc(C) + '</th><th class="n">Selisih</th><th class="n">%</th><th>Arah</th></tr>' +
        pilih.map(function (r, i) {
          return '<tr><td>' + (i + 1) + '</td><td>' + esc(r.akun.nama) + '</td><td class="n">' + fmt(r.prev) + '</td><td class="n">' + fmt(r.cur) + '</td><td class="n">' + fmt(r.delta) +
            '</td><td class="n">' + (r.persen == null ? '–' : E.pctText(r.persen)) + '</td><td>' + (r.status === 'baru' ? 'Baru' : r.status === 'nihil' ? 'Nihil' : r.arah === 'naik' ? 'Naik' : 'Turun') + '</td></tr>';
        }).join('') + '</table>');

      h.push('<h2>' + (h.join('').indexOf('A. Ringkasan') >= 0 ? 'C' : 'B') + '. Pembahasan per Akun</h2>');
      pilih.forEach(function (r, i) {
        var n = E.narrate(r, state.accMap, o.prev, o.cur);
        h.push('<h3>' + (i + 1) + '. ' + esc(r.akun.nama) + '</h3>');
        h.push('<p>' + esc(n.pembuka) + '</p>');
        if (n.alasan.length) {
          h.push('<p>' + esc(n.kalimatAlasan) + '</p><ol type="a">' + n.alasan.map(function (a) { return '<li>' + esc(a) + ';</li>'; }).join('') + '</ol>');
        } else {
          h.push('<p>[Penyebab perubahan belum dapat diidentifikasi dari keterangan jurnal. Mohon lengkapi berdasarkan konfirmasi dengan manajemen.]</p>');
        }
        n.catatan.forEach(function (c) { h.push('<p>' + esc(c) + '</p>'); });
        var top = n.drivers.filter(function (g) { return Math.abs(g.delta) > 0.5; }).slice(0, 5);
        if (top.length > 1) {
          h.push('<table><tr><th>Rincian transaksi (dikelompokkan per keterangan)</th><th class="n">' + esc(P) + '</th><th class="n">' + esc(C) + '</th><th class="n">Selisih</th></tr>' +
            top.map(function (g) { return '<tr><td>' + esc(g.label) + '</td><td class="n">' + fmt(g.prev) + '</td><td class="n">' + fmt(g.cur) + '</td><td class="n">' + fmt(g.delta) + '</td></tr>'; }).join('') + '</table>');
        }
        h.push('<p class="rekom"><b>Rekomendasi:</b> ' + esc(n.rekomendasi) + '</p>');
      });
    }

    h.push('<h2>' + (h.join('').indexOf('A. Ringkasan') >= 0 ? 'D' : 'C') + '. Penutup</h2>');
    h.push('<p>Analisis di atas disusun berdasarkan data jurnal yang kami terima dan belum seluruhnya dikonfirmasi dengan manajemen. Kami mengharapkan tanggapan manajemen atas hal-hal yang kami sampaikan, khususnya terkait penyebab perubahan dan rencana tindak lanjut. Atas perhatian dan kerja samanya, kami ucapkan terima kasih.</p>');
    h.push('<br><p>Hormat kami,<br>' + v('konsultan', '[Nama Konsultan / KAP]') + '</p><br><br><br><p><u>' + v('ttd', '[Nama Penanda Tangan]') + '</u></p>');
    $('dokumen').innerHTML = h.join('\n');
    state.pilih = pilih;
  }

  $('btnDraf').addEventListener('click', function () {
    buildDocument(); show('langkah5');
    $('langkah5').scrollIntoView({ behavior: 'smooth' });
  });

  /* ---------------- ekspor ---------------- */
  function namaFile(ext) {
    var k = ($('klien').value.trim() || 'Klien').replace(/[^A-Za-z0-9 _-]+/g, '').trim();
    return 'Management Letter ' + k + ' ' + E.periodLabel(state.opsi.cur) + '.' + ext;
  }
  function download(blob, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  $('btnWord').addEventListener('click', function () {
    var css = 'body{font-family:"Times New Roman";font-size:12pt;line-height:1.4}h1{font-size:15pt;text-align:center;margin:0}' +
      'h2{font-size:12.5pt;margin-top:16pt}h3{font-size:12pt;margin-top:12pt}p{margin:4pt 0;text-align:justify}' +
      'table{border-collapse:collapse;width:100%;font-size:10pt}th,td{border:1px solid #999;padding:3pt 5pt}th{background:#E8EDF5}' +
      'td.n,th.n{text-align:right}.meta td{border:none}.rekom{background:#F5F8FC;border-left:3px solid #2C5282;padding:4pt 8pt}' +
      '@page WordSection1{size:21cm 29.7cm;margin:2.5cm 2.5cm 2.5cm 2.5cm}div.WordSection1{page:WordSection1}';
    var html = '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">' +
      '<head><meta charset="utf-8"><title>Management Letter</title><!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->' +
      '<style>' + css + '</style></head><body><div class="WordSection1">' + $('dokumen').innerHTML + '</div></body></html>';
    download(new Blob(['﻿', html], { type: 'application/msword' }), namaFile('doc'));
  });

  $('btnCetak').addEventListener('click', function () { window.print(); });

  $('btnExcel').addEventListener('click', function () {
    var o = state.opsi, P = E.periodLabel(o.prev), C = E.periodLabel(o.cur);
    var akun = [['Dibahas', 'Kode', 'Akun', 'Kategori', P, C, 'Selisih', '%', 'Status']].concat(state.rows.map(function (r) {
      return [r.dibahas ? 'Ya' : '', r.akun.kode, r.akun.nama, E.KATEGORI[r.akun.kategori].label, Math.round(r.prev), Math.round(r.cur), Math.round(r.delta),
        r.persen == null ? '' : Math.round(r.persen * 10) / 10, r.status];
    }));
    var pend = [['Akun', 'Kelompok keterangan', P, C, 'Selisih', 'Sifat', 'Jml trx ' + P, 'Jml trx ' + C]];
    state.rows.filter(function (r) { return r.dibahas; }).forEach(function (r) {
      E.buildDrivers(r.akun, o.prev, o.cur).forEach(function (g) {
        pend.push([r.akun.nama, g.label, Math.round(g.prev), Math.round(g.cur), Math.round(g.delta), g.sifat, g.nPrev, g.nCur]);
      });
    });
    var jur = [['Tanggal', 'Periode', 'No Bukti', 'Kode', 'Akun', 'Keterangan', 'Debit', 'Kredit', 'File']].concat(
      state.trans.filter(function (t) { return t.periode === o.prev || t.periode === o.cur; })
        .map(function (t) { return [t.tanggal, t.periode, t.bukti, t.kode, t.akun, t.ket, t.debit, t.kredit, t.sumber]; }));
    if (typeof XLSX !== 'undefined') {
      var wb = XLSX.utils.book_new();
      [['Analisis Akun', akun, [8, 10, 40, 12, 16, 16, 16, 8, 8]], ['Pendorong Perubahan', pend, [36, 60, 16, 16, 16, 14, 10, 10]], ['Jurnal', jur, [11, 9, 16, 9, 34, 60, 15, 15, 20]]]
        .forEach(function (x) {
          var ws = XLSX.utils.aoa_to_sheet(x[1]);
          ws['!cols'] = x[2].map(function (w) { return { wch: w }; });
          XLSX.utils.book_append_sheet(wb, ws, x[0]);
        });
      XLSX.writeFile(wb, namaFile('xlsx').replace('Management Letter', 'Kertas Kerja ML'));
    } else {
      var csv = akun.map(function (r) { return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(';'); }).join('\n');
      download(new Blob(['﻿' + csv], { type: 'text/csv' }), namaFile('csv').replace('Management Letter', 'Kertas Kerja ML'));
    }
  });
})();
