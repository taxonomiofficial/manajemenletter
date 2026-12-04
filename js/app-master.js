/* Halaman "Master BBM & Pelumas": riwayat, grafik tren, peringatan, jadwal Hutang UOB (di luar ML) */
(function () {
  'use strict';
  var A = window.MLApp, X = window.TMSMaster, T = window.TMS, E = window.MLEngine;
  var $ = function (id) { return document.getElementById(id); };
  var esc = A.esc;
  var MS = { per: '', row: null, data: null, kotor: false, timer: null, item: 'solar', semua: false };
  var WARNA = ['#257de0', '#f47230', '#00b894', '#f2a600', '#6a4ce2'];   // urutan kategori tetap
  var KRITIS = '#d03b3b';

  function rb(n, dec) { return T.ribuan(n || 0, dec || 0); }
  /** gambar ulang setelah event selesai, lalu kembalikan fokus ke sel yang sedang dituju pengguna */
  function nanti(fn) {
    setTimeout(function () {
      var a = document.activeElement, sel = null;
      if (a && a.tagName === 'INPUT' && a.closest('#msIsi')) sel = a.dataset.om ? 'input[data-om="' + a.dataset.om + '"]' : a.dataset.r != null ? '#' + a.closest('table').id + ' input[data-r="' + a.dataset.r + '"][data-c="' + a.dataset.c + '"]' : null;
      var y = window.scrollY; fn(); window.scrollTo(0, y);
      var b = sel && document.querySelector(sel); if (b) b.focus();
    }, 0);
  }
  function bl(p) { return E.BULAN[+p.slice(5, 7) - 1].slice(0, 3) + ' ' + p.slice(2, 4); }
  function blPanjang(p) { return E.BULAN[+p.slice(5, 7) - 1] + ' ' + p.slice(0, 4); }
  function sama(a, b) { return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase(); }
  function klienMaster(per) { return X.AWALAN + per; }
  function isMaster(r) { return String(r.klien || '').indexOf(X.AWALAN) === 0; }

  /* ===================== simpan / muat ===================== */
  function daftar() { return A.S.list && A.S.list.length ? Promise.resolve(A.S.list) : A.ST.daftar().then(function (r) { A.S.list = r; return r; }); }
  function cariRow(per, list) { return (list || []).filter(function (r) { return isMaster(r) && sama(r.klien, klienMaster(per)); })[0]; }
  /** ambil data master sebuah perusahaan (null bila belum ada) */
  function ambil(per) {
    return daftar().then(function (list) { var r = cariRow(per, list); return r ? A.ST.ambil(r.id) : null; });
  }
  function status(t, cls) { var el = $('msStatus'); if (el) { el.textContent = t; el.className = 'status-simpan ' + (cls || ''); } }
  function ubah() {
    if (!A.bisaEdit()) return;
    MS.kotor = true; status('Belum tersimpan…');
    clearTimeout(MS.timer); MS.timer = setTimeout(function () { simpan().catch(function () {}); }, 1500);
  }
  var antre = Promise.resolve();
  function tulis(row, per, data) {
    data.identitas = { klien: klienMaster(per) }; data.perusahaan = per;
    if (!row) return A.ST.buat({ judul: 'Master BBM, Pelumas & Omset – ' + per, data: data });
    return A.ST.simpan({ id: row.id, judul: row.judul, diperbarui: row.diperbarui, data: data }).then(function (r) { row.diperbarui = r.diperbarui; return row; });
  }
  function simpan() {
    clearTimeout(MS.timer);
    if (!MS.kotor) return Promise.resolve();
    antre = antre.then(function () {
      if (!MS.kotor) return;
      MS.kotor = false; status('Menyimpan…');
      return tulis(MS.row, MS.per, MS.data).then(function (row) {
        if (!MS.row) { MS.row = row; A.S.list = null; }
        status('Tersimpan ' + A.waktu(MS.row.diperbarui), 'ok');
      }).catch(function (e) {
        MS.kotor = true;
        status(e.konflik ? 'Diubah orang lain. Muat ulang halaman.' : 'Gagal menyimpan: ' + e.message, 'gagal');
        throw e;
      });
    });
    return antre;
  }
  /** dipanggil dari ML (tab 3): gabungkan data bulan ML ke master lalu simpan */
  function kirimDariML(per, bulan) {
    if (!per) return Promise.reject(new Error('Isi nama perusahaan di ML terlebih dahulu.'));
    return ambil(per).then(function (row) {
      var data = row ? row.data : X.kosong();
      var n = X.gabung(data, bulan, { jangan: true });
      return tulis(row ? { id: row.id, judul: row.judul, diperbarui: row.diperbarui } : null, per, data).then(function () { A.S.list = null; return n; });
    });
  }

  /* ===================== buka halaman ===================== */
  function buka(per) {
    A.view('vMaster');
    $('msIsi').innerHTML = '<p class="hint">Memuat…</p>';
    daftar().then(function (list) {
      var pers = {};
      list.forEach(function (r) { if (isMaster(r)) pers[r.klien.slice(X.AWALAN.length)] = 1; else if (r.klien) pers[r.klien.trim()] = 1; });
      var nama = Object.keys(pers).sort();
      per = per || MS.per || nama.filter(function (n) { return /trimitra/i.test(n); })[0] || nama[0] || 'PT. Trimitra Samudra';
      if (!nama.some(function (n) { return sama(n, per); })) nama.push(per);
      $('msPerusahaan').innerHTML = nama.map(function (n) { return '<option' + (sama(n, per) ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('');
      var r = cariRow(per, list);
      return (r ? A.ST.ambil(r.id) : Promise.resolve(null)).then(function (row) {
        MS.per = per; MS.row = row ? { id: row.id, judul: row.judul, diperbarui: row.diperbarui } : null;
        MS.data = row ? row.data : X.kosong(); MS.data.bulan = MS.data.bulan || {}; MS.data.omset = MS.data.omset || {}; MS.data.uob = MS.data.uob || []; MS.data.ambang = MS.data.ambang || { harga: X.AMBANG.harga, qty: X.AMBANG.qty };
        MS.kotor = false; status(row ? 'Tersimpan ' + A.waktu(row.diperbarui) : 'Belum ada data master untuk perusahaan ini');
        $('msReadonly').classList.toggle('hidden', A.bisaEdit());
        render();
      });
    }).catch(function (e) { A.gagal(e); });
  }
  $('msPerusahaan').addEventListener('change', function () { var v = this.value; (MS.kotor ? simpan() : Promise.resolve()).then(function () { buka(v); }); });
  $('msKembali').addEventListener('click', function () { (MS.kotor ? simpan() : Promise.resolve()).then(A.tampilDaftar).catch(function (e) { if (confirm('Perubahan belum tersimpan (' + e.message + '). Tetap kembali?')) A.tampilDaftar(); }); });

  /* ===================== tampilan ===================== */
  function render() {
    var m = MS.data, per = X.periodeDi(m), ro = !A.bisaEdit();
    var h = '';
    h += '<div class="card"><div class="judul-baris"><h3>Grafik tren harga &amp; pemakaian</h3><div class="ms-kontrol">' +
      '<label class="inline">Rentang <select id="msRentang"><option value="12">12 bulan</option><option value="24">24 bulan</option><option value="0">semua</option></select></label>' +
      '<label class="inline">Tampilan <select id="msTampil"><option value="total">total semua kapal</option><option value="kapal">per kapal</option></select></label></div></div>' +
      (per.length ? '<div id="msGrafik" class="ms-grafik"></div><p class="hint">Titik merah = perubahan signifikan dibanding bulan sebelumnya (sesuai ambang di bawah). Arahkan kursor ke grafik untuk melihat angkanya.</p>'
        : '<p class="hint">Belum ada riwayat. Isi lewat bagian <b>Sumber data</b> di bawah.</p>') + '</div>';
    h += '<div class="card"><div class="judul-baris"><h3>Peringatan perubahan signifikan</h3><div class="ms-kontrol">' +
      '<label class="inline">Ambang harga rata-rata ≥ <input id="msAmbangH" type="number" min="0" step="1" value="' + m.ambang.harga + '" class="kecil"> %</label>' +
      '<label class="inline">Ambang pemakaian ≥ <input id="msAmbangQ" type="number" min="0" step="1" value="' + m.ambang.qty + '" class="kecil"> %</label></div></div><div id="msPeringatan"></div></div>';
    h += '<div class="card"><div class="judul-baris"><h3>Riwayat bulanan</h3><div class="ms-kontrol"><label class="inline">Jenis <select id="msItem">' +
      X.ITEM.map(function (it) { return '<option value="' + it.id + '"' + (it.id === MS.item ? ' selected' : '') + '>' + it.nama + '</option>'; }).join('') + '</select></label>' +
      '<label class="inline"><input type="checkbox" id="msSemua"' + (MS.semua ? ' checked' : '') + '> tampilkan semua bulan</label></div></div>' +
      '<p class="hint">Format vertikal: satu baris per bulan, kolom Liter dan Rp per kapal. Bisa tempel dari Excel (klik sel pertama lalu Ctrl+V). Harga rata-rata = Rp ÷ liter.</p><div id="msTabel"></div>' +
      (ro ? '' : '<div class="ms-tambah"><label class="inline">Tambah bulan <input type="month" id="msBulanBaru"></label> <button class="btn kecil" id="msTambahBulan">Tambah</button></div>') + '</div>';
    var thnOm = {}; Object.keys(MS.data.omset).forEach(function (p) { thnOm[p.slice(0, 4)] = 1; }); var yNow = new Date().getFullYear(); thnOm[yNow] = 1;
    var thnList = Object.keys(thnOm).sort(); if (!MS.thnOmset) MS.thnOmset = String(Math.max.apply(null, Object.keys(MS.data.omset).map(function (p) { return +p.slice(0, 4); }).concat([yNow])));
    h += '<div class="card"><div class="judul-baris"><h3>Omset per kapal (Master Omset)</h3><div class="ms-kontrol"><label class="inline">Tahun <select id="msThnOmset">' + thnList.map(function (y) { return '<option' + (y === MS.thnOmset ? ' selected' : '') + '>' + y + '</option>'; }).join('') + '</select></label></div></div>' +
      '<p class="hint">Sumber grafik "Perbandingan Omset" dan "Omzet per Kapal" di semua ML perusahaan ini. Satu baris per bulan, kolom per kapal (bisa tempel dari tabel JUMLAH OMSET di Excel). Total = jumlah kapal; kolom Total hanya bisa diisi untuk bulan tanpa rincian kapal. Kosongkan sel untuk menghapus.</p><div id="msOmset"></div></div>';
    h += '<div class="card' + (ro ? ' hidden' : '') + '"><h3>Sumber data</h3><div class="ms-sumber">' +
      '<div class="unggah-kotak"><h3>Dari Management Letter</h3><p class="hint">Mengumpulkan liter solar &amp; pelumas (tab 3) dan Rp solar (GL) dari semua ML perusahaan ini. Isian manual di master tidak ditimpa.</p><button class="btn kecil" id="msTarik">Tarik dari semua ML</button><div class="status" id="msTarikStatus"></div></div>' +
      '<div class="unggah-kotak"><h3>Support Data (Excel)</h3><p class="hint">File seperti <i>Support Data_PENJUALAN</i>: sheet <b>OLI</b> (blok per bulan: Oli SAE 40 / SAE 10, Qty &amp; Rp per kapal) dan sheet <b>TABEL</b> bagian <b>SOLAR</b> (Nominal &amp; Liter), serta tabel <b>JUMLAH OMSET</b> per kapal dan total omset per tahun.</p><label class="btn kecil">Pilih file<input type="file" id="msFileSupport" accept=".xls,.xlsx" hidden></label><div class="status" id="msSupportStatus"></div></div>' +
      '<div class="unggah-kotak"><h3>Mutasi gudang Accurate</h3><p class="hint"><i>Ringkasan Mutasi per Gudang per Barang</i>: kolom <b>Kts. Keluar</b> solar per gudang kapal diisi sebagai liter solar bulan tersebut.</p><label class="btn kecil">Pilih file<input type="file" id="msFileMutasi" accept=".xls,.xlsx,.csv" hidden></label><div class="status" id="msMutasiStatus"></div></div>' +
      '</div></div>';
    h += '<div class="card"><div class="judul-baris"><h3>Jadwal Hutang UOB (SGD)</h3>' + (ro ? '' : '<label class="btn kecil">Unggah kertas kerja (sheet Hutang UOB)<input type="file" id="msFileUOB" accept=".xls,.xlsx" hidden></label>') + '</div>' +
      '<p class="hint">Saldo outstanding SGD per bulan. Dipakai otomatis untuk label akun <b>21.05.06 Hutang UOB SGD</b> di neraca ML sesuai periode. Bisa juga tempel dua kolom (bulan | outstanding) ke kotak di bawah.</p>' +
      (ro ? '' : '<textarea id="msTempelUOB" class="tempel" rows="2" placeholder="Klik di sini lalu Ctrl+V: kolom tanggal/bulan dan outstanding SGD"></textarea>') + '<div id="msUOB"></div></div>';
    $('msIsi').innerHTML = h;
    if ($('msRentang')) $('msRentang').value = String(MS.rentang == null ? 12 : MS.rentang);
    if ($('msTampil')) $('msTampil').value = MS.tampil || 'total';
    if (per.length) gambar();
    rPeringatan(); rTabel(); rOmset(); rUOB();
    if (ro) document.querySelectorAll('#msIsi input:not([type=checkbox]):not(#msRentang), #msIsi textarea').forEach(function (el) { if (el.id !== 'msSemua') el.disabled = true; });
  }

  /* ---------- grafik (SVG garis, satu sumbu per grafik) ---------- */
  function periodeTampil() {
    var per = X.periodeDi(MS.data), n = MS.rentang == null ? 12 : MS.rentang;
    return n ? per.slice(-n) : per;
  }
  function gambar() {
    var box = $('msGrafik'); if (!box) return;
    var per = periodeTampil(), perKapal = (MS.tampil || 'total') === 'kapal', kapal = X.kapalDi(MS.data);
    var flags = {}; per.forEach(function (p) { X.peringatan(MS.data, p, MS.data.ambang).forEach(function (w) { flags[w.item + '|' + w.jenis + '|' + (w.kapal || '') + '|' + p] = w; }); });
    function seri(item, jenis) {
      var list = perKapal ? kapal.map(function (k, i) { return { nama: T.judulKapal(k), k: k, warna: WARNA[i % WARNA.length] }; }) : [{ nama: 'Total', k: null, warna: WARNA[0] }];
      return list.map(function (s) {
        s.data = per.map(function (p) {
          var v = X.nilai(MS.data, p, item, s.k), val = jenis === 'harga' ? v.avg : (v.ada ? v.q : null);
          return { p: p, v: val, flag: flags[item + '|' + jenis + '|' + (s.k || '') + '|' + p] };
        });
        return s;
      }).filter(function (s) { return s.data.some(function (x) { return x.v != null; }); });
    }
    var grafik = [
      { judul: 'Harga rata-rata solar', sat: 'Rp/liter', s: seri('solar', 'harga') },
      { judul: 'Harga rata-rata oli SAE 40', sat: 'Rp/liter', s: seri('sae40', 'harga') },
      { judul: 'Harga rata-rata oli SAE 10', sat: 'Rp/liter', s: seri('sae10', 'harga') },
      { judul: 'Pemakaian solar', sat: 'liter', s: seri('solar', 'qty') },
      { judul: 'Pemakaian oli SAE 40', sat: 'liter', s: seri('sae40', 'qty') },
      { judul: 'Pemakaian oli SAE 10', sat: 'liter', s: seri('sae10', 'qty') }
    ];
    box.innerHTML = grafik.map(function (g, i) { return '<figure class="ms-fig" data-g="' + i + '"><figcaption><b>' + g.judul + '</b> <span class="hint">(' + g.sat + ')</span></figcaption>' + (g.s.length ? svgGaris(g, per) : '<p class="hint">Belum ada data.</p>') + '<div class="ms-tip hidden"></div></figure>'; }).join('');
    box.querySelectorAll('.ms-fig').forEach(function (fig) {
      var g = grafik[+fig.dataset.g]; if (!g.s.length) return;
      var svg = fig.querySelector('svg'), tip = fig.querySelector('.ms-tip'), garis = svg.querySelector('.ms-cross');
      svg.addEventListener('mousemove', function (e) {
        var r = svg.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 600;
        var i = Math.round((x - GX0) / ((GX1 - GX0) / Math.max(1, per.length - 1)));
        i = Math.max(0, Math.min(per.length - 1, i));
        var xx = per.length > 1 ? GX0 + i * (GX1 - GX0) / (per.length - 1) : (GX0 + GX1) / 2;
        garis.setAttribute('x1', xx); garis.setAttribute('x2', xx); garis.style.display = '';
        tip.innerHTML = '<b>' + blPanjang(per[i]) + '</b>' + g.s.map(function (s) { var d = s.data[i]; return '<div><span class="ms-sw" style="background:' + s.warna + '"></span>' + esc(s.nama) + ': ' + (d.v == null ? '–' : rb(d.v)) + (d.flag ? ' <span class="ms-flag">▲▼ ' + (d.flag.pct > 0 ? '+' : '') + T.ribuan(d.flag.pct * 100, 1) + '%</span>' : '') + '</div>'; }).join('');
        tip.classList.remove('hidden');
        var px = (xx / 600) * r.width; tip.style.left = Math.min(Math.max(0, px + 12), r.width - 190) + 'px';
      });
      svg.addEventListener('mouseleave', function () { garis.style.display = 'none'; tip.classList.add('hidden'); });
    });
  }
  var GX0 = 64, GX1 = 570, GY0 = 220, GY1 = 18;
  function skalaMax(v) { if (v <= 0) return 1; var p = Math.pow(10, Math.floor(Math.log10(v))), f = v / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p; }
  function singkat(v) { return v >= 1e6 ? T.ribuan(v / 1e6, v % 1e6 ? 1 : 0) + ' jt' : v >= 1e3 ? T.ribuan(v / 1e3, v % 1e3 ? 1 : 0) + ' rb' : T.ribuan(v, 0); }
  function svgGaris(g, per) {
    var semua = []; g.s.forEach(function (s) { s.data.forEach(function (d) { if (d.v != null) semua.push(d.v); }); });
    var lo = Math.min.apply(null, semua), hi = Math.max.apply(null, semua);
    var min = lo > 0 && (hi - lo) / hi < 0.5 ? Math.floor(lo * 0.9 / Math.pow(10, Math.floor(Math.log10(lo)))) * Math.pow(10, Math.floor(Math.log10(lo))) : 0;
    var max = min + skalaMax((hi - min) * 1.05 || 1);
    var x = function (i) { return per.length > 1 ? GX0 + i * (GX1 - GX0) / (per.length - 1) : (GX0 + GX1) / 2; };
    var y = function (v) { return GY0 - (v - min) / (max - min) * (GY0 - GY1); };
    var h = '<svg viewBox="0 0 600 258" class="ms-svg" role="img" aria-label="' + esc(g.judul) + '">';
    for (var k = 0; k <= 4; k++) { var v = min + (max - min) * k / 4, yy = Math.round(y(v)) + 0.5; h += '<line x1="' + GX0 + '" x2="' + GX1 + '" y1="' + yy + '" y2="' + yy + '" stroke="' + (k ? '#ececec' : '#c8c8c8') + '"/><text x="' + (GX0 - 6) + '" y="' + (yy + 4) + '" text-anchor="end" class="ms-ax">' + singkat(v) + '</text>'; }
    var langkah = Math.ceil(per.length / 12);
    per.forEach(function (p, i) { if (i % langkah === 0 || i === per.length - 1) h += '<text x="' + x(i) + '" y="' + (GY0 + 16) + '" text-anchor="middle" class="ms-ax">' + bl(p) + '</text>'; });
    h += '<line class="ms-cross" x1="0" x2="0" y1="' + GY1 + '" y2="' + GY0 + '" stroke="#999" stroke-dasharray="3 3" style="display:none"/>';
    g.s.forEach(function (s) {
      var d = '', putus = true;
      s.data.forEach(function (pt, i) { if (pt.v == null) { putus = true; return; } d += (putus ? 'M' : 'L') + x(i).toFixed(1) + ' ' + y(pt.v).toFixed(1) + ' '; putus = false; });
      h += '<path d="' + d + '" fill="none" stroke="' + s.warna + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>';
      s.data.forEach(function (pt, i) {
        if (pt.v == null) return;
        if (pt.flag) h += '<circle cx="' + x(i) + '" cy="' + y(pt.v) + '" r="5" fill="' + KRITIS + '" stroke="#fff" stroke-width="2"/>';
        else if (per.length <= 24) h += '<circle cx="' + x(i) + '" cy="' + y(pt.v) + '" r="3" fill="' + s.warna + '" stroke="#fff" stroke-width="1.5"/>';
      });
    });
    h += '</svg>';
    if (g.s.length > 1) h += '<div class="ms-legend">' + g.s.map(function (s) { return '<span><span class="ms-sw" style="background:' + s.warna + '"></span>' + esc(s.nama) + '</span>'; }).join('') + '</div>';
    return h;
  }

  /* ---------- peringatan ---------- */
  function rPeringatan() {
    var box = $('msPeringatan'); if (!box) return;
    var per = X.periodeDi(MS.data).slice(-6).reverse(), h = '';
    per.forEach(function (p) {
      var w = X.peringatan(MS.data, p, MS.data.ambang); if (!w.length) return;
      h += '<div class="ms-per"><b>' + blPanjang(p) + '</b><ul>' + w.map(function (x) { return '<li class="' + (x.pct > 0 ? 'naik' : 'turun') + '"><span class="badge ' + (x.pct > 0 ? 'merah' : 'biru') + '">' + (x.pct > 0 ? '▲ naik' : '▼ turun') + '</span> ' + esc(X.kalimatPeringatan(x)) + '</li>'; }).join('') + '</ul></div>';
    });
    box.innerHTML = h || '<p class="hint">Tidak ada perubahan di atas ambang pada 6 bulan terakhir.</p>';
  }

  /* ---------- tabel riwayat vertikal ---------- */
  function rTabel() {
    var box = $('msTabel'); if (!box) return;
    var kapal = X.kapalDi(MS.data); if (!kapal.length) kapal = ['WIHAN BAHARI', 'GEMILANG 8', 'SURYA 777'];
    MS.kapal = kapal;
    var per = X.periodeDi(MS.data); if (!MS.semua) per = per.slice(-12);
    var it = MS.item, ro = !A.bisaEdit();
    var h = '<div class="tablewrap"><table class="op-tabel ms-tabel" id="msTblRiwayat"><tr><th rowspan="2">Bulan</th>' + kapal.map(function (k) { return '<th colspan="2">' + esc(T.judulKapal(k)) + '</th>'; }).join('') + '<th colspan="3">Total</th><th rowspan="2">Δ harga</th>' + (ro ? '' : '<th rowspan="2"></th>') + '</tr><tr>' +
      kapal.map(function () { return '<th>Liter</th><th>Rp</th>'; }).join('') + '<th>Liter</th><th>Rp</th><th>Rp/liter</th></tr>';
    per.forEach(function (p, r) {
      var b = ((MS.data.bulan[p] || {})[it]) || {}, tot = X.nilai(MS.data, p, it), sbl = X.nilai(MS.data, T.prevPeriod(p), it);
      var dh = tot.avg && sbl.avg ? (tot.avg - sbl.avg) / sbl.avg : null;
      var sig = dh != null && Math.abs(dh) * 100 >= MS.data.ambang.harga;
      h += '<tr data-p="' + p + '"><td class="kiri">' + blPanjang(p) + '</td>' + kapal.map(function (k, i) {
        var c = b[k] || {};
        return ['q', 'rp'].map(function (f, j) { var v = c[f]; return '<td><input data-r="' + r + '" data-c="' + (i * 2 + j) + '" data-k="' + esc(k) + '" data-f="' + f + '" class="' + (f === 'q' ? 'kecil' : '') + (c.s === 'manual' ? ' manual' : '') + '" value="' + (v == null || v === '' ? '' : rb(v, f === 'rp' && v % 1 ? 2 : 0)) + '" inputmode="decimal" title="' + (c.s ? 'sumber: ' + c.s : '') + '"></td>'; }).join('');
      }).join('') + '<td class="n">' + (tot.ada ? rb(tot.q) : '') + '</td><td class="n">' + (tot.ada ? rb(tot.rp) : '') + '</td><td class="n"><b>' + (tot.avg ? rb(tot.avg) : '') + '</b></td>' +
        '<td class="n ' + (sig ? (dh > 0 ? 'naik' : 'turun') : '') + '">' + (dh == null ? '' : (dh > 0 ? '+' : '') + T.ribuan(dh * 100, 1) + '%') + '</td>' + (ro ? '' : '<td><a href="#" data-hapusbulan="' + p + '" title="hapus bulan ini">✕</a></td>') + '</tr>';
    });
    h += '</table></div>';
    if (!per.length) h = '<p class="hint">Belum ada data.</p>';
    box.innerHTML = h;
  }
  function setSel(inp, teks) {
    var p = inp.closest('tr').dataset.p, k = inp.dataset.k, f = inp.dataset.f;
    var v = String(teks).trim() === '' ? null : E.parseNumber(teks);
    var b = MS.data.bulan[p] = MS.data.bulan[p] || {}, it = b[MS.item] = b[MS.item] || {}, c = it[k] = it[k] || {};
    c[f] = v; c.s = 'manual';
    inp.value = v == null ? '' : rb(v, f === 'rp' && v % 1 ? 2 : 0);
  }
  $('msIsi').addEventListener('change', function (e) {
    var t = e.target;
    if (t.id === 'msRentang') { MS.rentang = +t.value; gambar(); return; }
    if (t.id === 'msTampil') { MS.tampil = t.value; gambar(); return; }
    if (t.id === 'msItem') { MS.item = t.value; rTabel(); return; }
    if (t.id === 'msSemua') { MS.semua = t.checked; rTabel(); return; }
    if (t.id === 'msAmbangH' || t.id === 'msAmbangQ') { MS.data.ambang[t.id === 'msAmbangH' ? 'harga' : 'qty'] = Math.max(0, +t.value || 0); ubah(); rPeringatan(); gambar(); rTabel(); return; }
    if (t.dataset.f && t.closest('#msTabel')) { setSel(t, t.value); ubah(); segarkan(); return; }
    if (t.dataset.uob != null) { var x = MS.data.uob[+t.dataset.uob]; x.sgd = t.value.trim() === '' ? null : E.parseNumber(t.value); ubah(); rUOB(); return; }
    if (t.type === 'file') { var f = t.files[0]; t.value = ''; if (f) bacaFile(t.id, f); }
  });
  function segarkan() { nanti(function () { rTabel(); rPeringatan(); gambar(); }); }
  $('msIsi').addEventListener('paste', function (e) {
    var t = e.target;
    if (t.id === 'msTempelUOB') {
      e.preventDefault();
      var u = X.bacaUOB(T.tempel((e.clipboardData || window.clipboardData).getData('text/plain')));
      if (!u.length) { alert('Tidak ada baris tanggal + outstanding yang terbaca.'); return; }
      gabungUOB(u); t.value = ''; return;
    }
    if (!t.dataset.f || !t.closest('#msTabel')) return;
    var teks = (e.clipboardData || window.clipboardData).getData('text/plain');
    if (!/[\t\n]/.test(teks.trim())) return;
    e.preventDefault();
    var baris = teks.replace(/\r/g, '').replace(/\n$/, '').split('\n'), r0 = +t.dataset.r, c0 = +t.dataset.c;
    baris.forEach(function (b, i) {
      var sel = b.split('\t');
      if (sel.length && E.parseDate(sel[0]) && c0 === 0) sel = sel.slice(1);   // kolom bulan ikut tersalin
      sel.forEach(function (v, j) { var x = document.querySelector('#msTabel input[data-r="' + (r0 + i) + '"][data-c="' + (c0 + j) + '"]'); if (x) setSel(x, v); });
    });
    ubah(); segarkan();
  });
  $('msIsi').addEventListener('click', function (e) {
    var t = e.target;
    if (t.dataset.hapusbulan) {
      e.preventDefault();
      if (!confirm('Hapus seluruh data ' + blPanjang(t.dataset.hapusbulan) + ' (solar & pelumas) dari master?')) return;
      delete MS.data.bulan[t.dataset.hapusbulan]; ubah(); segarkan(); return;
    }
    if (t.dataset.hapusuob != null) { e.preventDefault(); MS.data.uob.splice(+t.dataset.hapusuob, 1); ubah(); rUOB(); return; }
    if (t.id === 'msTambahBulan') {
      var p = $('msBulanBaru').value; if (!/^\d{4}-\d{2}$/.test(p)) { alert('Pilih bulannya dahulu.'); return; }
      MS.data.bulan[p] = MS.data.bulan[p] || {}; MS.semua = true;
      (MS.kapal || []).forEach(function (k) { var it = MS.data.bulan[p][MS.item] = MS.data.bulan[p][MS.item] || {}; it[k] = it[k] || { s: 'manual' }; });
      ubah(); render(); return;
    }
    if (t.id === 'msTarik') tarikML();
  });

  /* ---------- master omset ---------- */
  function rOmset() {
    var box = $('msOmset'); if (!box) return;
    var Y = +MS.thnOmset, th = [Y - 1, Y], ro = !A.bisaEdit();
    var set = {}; Object.keys(MS.data.omset).forEach(function (p) { Object.keys(MS.data.omset[p]).forEach(function (k) { if (k !== '_TOTAL') set[k] = 1; }); });
    var urut = ['WIHAN BAHARI', 'GEMILANG 8', 'SURYA 777'], kapal = urut.concat(Object.keys(set).filter(function (k) { return urut.indexOf(k) < 0; }).sort()), nk = kapal.length;
    MS.kapalOmset = kapal;
    function singk(k) { return { 'WIHAN BAHARI': 'WB', 'GEMILANG 8': 'G8', 'SURYA 777': 'S777' }[k] || T.judulKapal(k); }
    var h = '<div class="tablewrap"><table class="op-tabel ms-tabel" id="msTblOmset"><tr><th rowspan="2">Bulan</th>' + th.map(function (t) { return '<th colspan="' + (nk + 1) + '">' + t + '</th>'; }).join('') + '</tr><tr>' +
      th.map(function () { return kapal.map(function (k) { return '<th>' + esc(singk(k)) + '</th>'; }).join('') + '<th>Total</th>'; }).join('') + '</tr>';
    var jml = th.map(function () { return kapal.map(function () { return 0; }).concat([0]); });
    E.BULAN.forEach(function (b, i) {
      h += '<tr><td class="kiri">' + b + '</td>' + th.map(function (t, ti) {
        var p = t + '-' + ('0' + (i + 1)).slice(-2), ob = X.omsetBulan(MS.data, p), o = ob.kapal;
        if (ob.total != null) jml[ti][nk] += ob.total;
        return kapal.map(function (k, ki) { var v = o[k]; if (v) jml[ti][ki] += +v; return '<td><input data-om="' + p + '|' + esc(k) + '" data-r="' + i + '" data-c="' + (ti * (nk + 1) + ki) + '" value="' + (v == null || v === '' ? '' : rb(v)) + '"' + (ro ? ' disabled' : '') + '></td>'; }).join('') +
          '<td><input data-om="' + p + '|_TOTAL" data-r="' + i + '" data-c="' + (ti * (nk + 1) + nk) + '" class="' + (ob.rinci ? 'auto' : '') + '" value="' + (ob.total == null ? '' : rb(ob.total)) + '"' + (ob.rinci || ro ? ' readonly' : '') + ' title="' + (ob.rinci ? 'jumlah kapal' : 'total tanpa rincian kapal') + '"></td>';
      }).join('') + '</tr>';
    });
    h += '<tr class="tot"><td class="kiri">Jumlah</td>' + jml.map(function (a) { return a.map(function (v) { return '<td class="n">' + rb(v) + '</td>'; }).join(''); }).join('') + '</tr></table></div>';
    box.innerHTML = h;
  }
  function setOmset(inp, teks) {
    if (inp.readOnly) return;
    var pk = inp.dataset.om.split('|'), p = pk[0], k = pk[1], v = String(teks).trim() === '' ? null : E.parseNumber(teks);
    var o = MS.data.omset[p] = MS.data.omset[p] || {};
    if (v == null) delete o[k]; else o[k] = v;
    if (k !== '_TOTAL' && Object.keys(o).some(function (x) { return x !== '_TOTAL'; })) delete o._TOTAL;
    if (!Object.keys(o).length) delete MS.data.omset[p];
  }
  $('msIsi').addEventListener('change', function (e) {
    var t = e.target;
    if (t.id === 'msThnOmset') { MS.thnOmset = t.value; rOmset(); return; }
    if (t.dataset.om) { setOmset(t, t.value); ubah(); nanti(rOmset); }
  });
  $('msIsi').addEventListener('paste', function (e) {
    var t = e.target; if (!t.dataset.om) return;
    var teks = (e.clipboardData || window.clipboardData).getData('text/plain');
    if (!/[\t\n]/.test(teks.trim())) return;
    e.preventDefault();
    var r0 = +t.dataset.r, c0 = +t.dataset.c;
    teks.replace(/\r/g, '').replace(/\n$/, '').split('\n').forEach(function (b, i) {
      var sl = b.split('\t'); if (sl.length > 1 && /[a-z]/i.test(sl[0])) sl = sl.slice(1);
      sl.forEach(function (v, j) { var x = document.querySelector('#msTblOmset input[data-r="' + (r0 + i) + '"][data-c="' + (c0 + j) + '"]'); if (x) setOmset(x, v); });
    });
    ubah(); nanti(rOmset);
  });

  /* ---------- sumber data ---------- */
  function tarikML() {
    var st = $('msTarikStatus'); st.textContent = 'Mengumpulkan…';
    A.ST.daftar().then(function (list) {
      var rows = list.filter(function (r) { return !isMaster(r) && sama(r.klien, MS.per); }), n = 0, nML = 0;
      return rows.reduce(function (pr, r) {
        return pr.then(function () {
          return A.ST.ambil(r.id).then(function (row) {
            var d = row.data || {};
            if (d.jenis !== 'tms' || !d.gl || !d.prev || !d.cur) return;
            var M = new T.Model({ gl: d.gl, saldoAwal: d.saldoAwal });
            n += X.gabung(MS.data, X.dariML(M, d), { jangan: true }); nML++;
          });
        });
      }, Promise.resolve()).then(function () {
        st.innerHTML = '<span class="cek-ok">✓ ' + nML + ' ML dibaca, ' + n + ' isian diperbarui.</span>';
        if (n) { ubah(); render(); $('msTarikStatus') && ($('msTarikStatus').innerHTML = st.innerHTML); }
      });
    }).catch(function (e) { st.innerHTML = '<span class="err">' + esc(e.message) + '</span>'; });
  }
  function bacaFile(id, f) {
    var stId = { msFileSupport: 'msSupportStatus', msFileMutasi: 'msMutasiStatus', msFileUOB: 'msUOB' }[id];
    var st = $(stId); if (id !== 'msFileUOB') st.textContent = 'Membaca ' + f.name + '…';
    window.TMSUI.bacaWorkbook(f).then(function (sh) {
      if (id === 'msFileSupport') {
        var r = X.bacaSupport(sh, f.name);
        if (!r.nOli && !r.nSolar && !r.nOmset) throw new Error('Tidak menemukan blok OLI (Oli SAE 40/10) maupun blok SOLAR (Nominal/Liter).');
        var n = X.gabung(MS.data, r.bulan, { jangan: true }) + X.gabungOmset(MS.data, r.omset);
        ubah(); render();
        $('msSupportStatus').innerHTML = '<span class="cek-ok">✓ ' + Object.keys(r.bulan).length + ' bulan terbaca (' + r.nOli + ' isian pelumas, ' + r.nSolar + ' isian solar, omset ' + r.nOmset + ' bulan); ' + n + ' isian masuk ke master.</span> <span class="hint">Bulan di blok SOLAR tanpa tahun; tahun ditentukan mundur dari bulan terakhir. Periksa tabel riwayat.</span>';
      } else if (id === 'msFileMutasi') {
        var hasil = null;
        Object.keys(sh).forEach(function (n) { if (hasil) return; try { hasil = X.bacaMutasiGudang(sh[n]); } catch (e) { /* lewati */ } });
        if (!hasil) throw new Error('Format mutasi gudang tidak dikenali (kolom "Kts. Keluar" tidak ditemukan).');
        if (!hasil.periode) throw new Error('Periode tidak terbaca (baris "From … to …").');
        var bulan = {}; bulan[hasil.periode] = { solar: {} };
        Object.keys(hasil.solar).forEach(function (k) { bulan[hasil.periode].solar[k] = { q: hasil.solar[k], s: 'mutasi' }; });
        X.gabung(MS.data, bulan, {}); ubah(); render();
        $('msMutasiStatus').innerHTML = '<span class="cek-ok">✓ ' + blPanjang(hasil.periode) + ': liter solar ' + Object.keys(hasil.solar).map(function (k) { return T.judulKapal(k) + ' ' + rb(hasil.solar[k]); }).join(', ') + '.</span> <span class="hint">Pelumas di gudang pusat (SAE 40 ' + rb(hasil.sae40) + ' liter, SAE 10 ' + rb(hasil.sae10) + ' liter) tidak dibagi per kapal; isi per kapal di ML tab 3.</span>';
      } else {
        var nama = Object.keys(sh).filter(function (n) { return /uob/i.test(n); });
        var u = []; (nama.length ? nama : Object.keys(sh)).forEach(function (n) { if (!u.length) u = X.bacaUOB(sh[n]); });
        if (!u.length) throw new Error('Sheet "Hutang UOB" (kolom Date & Outstanding) tidak ditemukan.');
        gabungUOB(u);
      }
    }).catch(function (e) { if (st) st.insertAdjacentHTML('afterbegin', '<p class="err">' + esc(e.message) + '</p>'); else alert(e.message); });
  }
  function gabungUOB(u) {
    var m = X.uobMap(MS.data.uob); u.forEach(function (x) { m[x.p] = x.sgd; });
    MS.data.uob = Object.keys(m).sort().map(function (p) { return { p: p, sgd: m[p] }; });
    ubah(); rUOB();
  }
  function rUOB() {
    var box = $('msUOB'); if (!box) return;
    var u = MS.data.uob || [], ro = !A.bisaEdit();
    if (!u.length) { box.innerHTML = '<p class="hint">Belum ada jadwal.</p>'; return; }
    var now = new Date(), kini = now.getFullYear() + '-' + ('0' + (now.getMonth() + 1)).slice(-2);
    var idx = u.map(function (x, i) { return i; }).filter(function (i) { return Math.abs(+u[i].p.slice(0, 4) - +kini.slice(0, 4)) <= 1; });
    if (!idx.length) idx = u.map(function (x, i) { return i; }).slice(-24);
    box.innerHTML = '<p class="hint">' + u.length + ' bulan tersimpan (' + blPanjang(u[0].p) + ' – ' + blPanjang(u[u.length - 1].p) + '); ditampilkan sekitar tahun berjalan.</p><div class="tablewrap tinggi"><table class="op-tabel"><tr><th>Bulan</th><th>Outstanding SGD</th>' + (ro ? '' : '<th></th>') + '</tr>' +
      idx.map(function (i) { var x = u[i]; return '<tr><td class="kiri">' + blPanjang(x.p) + '</td><td><input data-uob="' + i + '" value="' + (x.sgd == null ? '' : rb(x.sgd, 2)) + '"' + (ro ? ' disabled' : '') + '></td>' + (ro ? '' : '<td><a href="#" data-hapusuob="' + i + '">✕</a></td>') + '</tr>'; }).join('') + '</table></div>';
  }

  window.TMSMasterUI = { buka: buka, ambil: ambil, kirimDariML: kirimDariML, isMaster: isMaster };
})();
