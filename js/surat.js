/*
 * Menyusun isi surat management letter sebagai daftar blok.
 * Blok yang sama dipakai untuk pratinjau di layar (keHtml) dan file Word (DocxMaker.buat),
 * sehingga yang dilihat di layar sama dengan yang diunduh.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'));
  else root.Surat = factory(root.MLEngine);
})(typeof self !== 'undefined' ? self : this, function (E) {
  'use strict';

  function fmt(n) { return E.rp(n).replace('Rp ', ''); }
  function isi(v, def) { v = String(v == null ? '' : v).trim(); return v || def; }

  /** Teks bebas -> blok. Baris berawalan "a." "1." "-" "•" menjadi butir. */
  function teksKeBlok(teks) {
    var out = [];
    String(teks || '').replace(/\r/g, '').split(/\n\s*\n/).forEach(function (par) {
      var lines = par.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
      var buf = [];
      function flush() { if (buf.length) { out.push({ t: 'p', teks: buf.join(' ') }); buf = []; } }
      lines.forEach(function (l) {
        var m = l.match(/^([a-z]\.|\d{1,2}\.|[-•*])\s+(.*)$/i);
        if (m) { flush(); out.push({ t: 'butir', label: /^[-•*]$/.test(m[1]) ? '•' : m[1], teks: m[2] }); }
        else buf.push(l);
      });
      flush();
    });
    return out;
  }

  /**
   * ml: {identitas, prev, cur, opsi, akun: {key: {alasan, rekomendasi}}, tampilkanRincian}
   * hasil: {rows, accMap}  (dari MLEngine.analyze / aggregate)
   */
  function susunBlok(ml, hasil) {
    var id = ml.identitas || {}, o = ml.opsi || {};
    var P = E.periodLabel(ml.prev), C = E.periodLabel(ml.cur);
    var klien = isi(id.klien, '[Nama Klien]');
    var pilih = hasil.rows.filter(function (r) { return r.dibahas; });
    var B = [];
    var huruf = 'ABCDEFG'.split(''), hi = 0;
    function bab(judul) { B.push({ t: 'h1', teks: huruf[hi++] + '. ' + judul }); }

    B.push({ t: 'judul', teks: 'MANAGEMENT LETTER' });
    B.push({ t: 'tengah', teks: 'Analisis Perubahan Akun ' + C + ' dibandingkan ' + P });
    B.push({ t: 'spasi' });
    B.push({ t: 'tabel', tanpaGaris: true, tanpaHeader: true, kolom: [{ lebar: 1.3 }, { lebar: 8 }], baris: [
      ['Nomor', ': ' + isi(id.nosurat, '[Nomor Surat]')],
      ['Perihal', ': Management Letter atas Perubahan Akun Periode ' + C]
    ] });
    B.push({ t: 'p', teks: isi(id.tglsurat, '[Kota, tanggal]') });
    B.push({ t: 'p', teks: 'Kepada Yth.\n' + isi(id.kepada, 'Direksi') + '\n' + klien + '\ndi tempat' });
    B.push({ t: 'p', teks: 'Dengan hormat,' });
    B.push({ t: 'p', teks: 'Berdasarkan penelaahan kami atas jurnal ' + klien + ' untuk periode ' + P + ' dan ' + C +
      ', bersama ini kami sampaikan akun-akun yang mengalami kenaikan atau penurunan signifikan beserta penyebabnya. ' +
      'Suatu akun kami anggap signifikan apabila perubahannya sekurang-kurangnya ' + E.rp(o.minNominal || 0) + ' dan ' + (o.minPersen || 0) + '% dibandingkan periode sebelumnya.' });

    var s = E.summary(hasil.accMap, ml.prev, ml.cur);
    if (s.pendapatan[0] || s.pendapatan[1] || s.beban[0] || s.beban[1]) {
      bab('Ringkasan Kinerja');
      var dl = s.laba[1] - s.laba[0];
      B.push({ t: 'p', teks: 'Pada ' + C + ' perusahaan membukukan total pendapatan ' + E.rp(s.pendapatan[1]) + ' dan total beban ' + E.rp(s.beban[1]) +
        ', sehingga ' + (s.laba[1] >= 0 ? 'memperoleh laba' : 'mengalami rugi') + ' sebesar ' + E.rp(Math.abs(s.laba[1])) + '. Dibandingkan ' + P +
        ' yang ' + (s.laba[0] >= 0 ? 'mencatat laba' : 'mencatat rugi') + ' sebesar ' + E.rp(Math.abs(s.laba[0])) + ', hasil usaha ' +
        (dl >= 0 ? 'membaik' : 'memburuk') + ' sebesar ' + E.rp(Math.abs(dl)) + '.' });
      B.push({ t: 'tabel', kolom: [{ teks: 'Uraian', lebar: 3 }, { teks: P, lebar: 2, kanan: true }, { teks: C, lebar: 2, kanan: true }, { teks: 'Selisih', lebar: 2, kanan: true }],
        baris: [['Total pendapatan', s.pendapatan], ['Total beban', s.beban], ['Laba (rugi)', s.laba]].map(function (r) {
          return [r[0], fmt(r[1][0]), fmt(r[1][1]), fmt(r[1][1] - r[1][0])];
        }) });
    }

    bab('Akun yang Mengalami Perubahan Signifikan');
    if (!pilih.length) {
      B.push({ t: 'p', teks: 'Tidak terdapat akun yang memenuhi kriteria signifikansi pada periode ini.' });
    } else {
      B.push({ t: 'tabel', kolom: [{ teks: 'No', lebar: 0.6 }, { teks: 'Akun', lebar: 4 }, { teks: P, lebar: 2, kanan: true }, { teks: C, lebar: 2, kanan: true },
        { teks: 'Selisih', lebar: 2, kanan: true }, { teks: '%', lebar: 1.4, kanan: true }, { teks: 'Arah', lebar: 1.1 }],
        baris: pilih.map(function (r, i) {
          return [String(i + 1), r.akun.nama, fmt(r.prev), fmt(r.cur), fmt(r.delta), r.persen == null ? '–' : E.pctText(r.persen),
            r.status === 'baru' ? 'Baru' : r.status === 'nihil' ? 'Nihil' : r.arah === 'naik' ? 'Naik' : 'Turun'];
        }) });

      bab('Pembahasan per Akun');
      pilih.forEach(function (r, i) {
        var a = (ml.akun || {})[r.akun.key] || {};
        var sistem = null;
        function sis() { return sistem || (sistem = E.teksSistem(r, hasil.accMap, ml.prev, ml.cur)); }
        B.push({ t: 'h2', teks: (i + 1) + '. ' + r.akun.nama });
        teksKeBlok(a.alasan != null ? a.alasan : sis().alasan).forEach(function (b) { B.push(b); });
        if (ml.tampilkanRincian !== false) {
          var top = sis().drivers.filter(function (g) { return Math.abs(g.delta) > 0.5; }).slice(0, 5);
          if (top.length > 1) {
            B.push({ t: 'tabel', kolom: [{ teks: 'Rincian transaksi (per kelompok keterangan)', lebar: 5 }, { teks: P, lebar: 2, kanan: true }, { teks: C, lebar: 2, kanan: true }, { teks: 'Selisih', lebar: 2, kanan: true }],
              baris: top.map(function (g) { return [g.label, fmt(g.prev), fmt(g.cur), fmt(g.delta)]; }) });
          }
        }
        var rek = a.rekomendasi != null ? a.rekomendasi : sis().rekomendasi;
        if (String(rek).trim()) B.push({ t: 'kotak', runs: [{ teks: 'Rekomendasi: ', b: true }, { teks: rek }] });
      });
    }

    bab('Penutup');
    B.push({ t: 'p', teks: isi(ml.penutup, 'Analisis di atas disusun berdasarkan data jurnal yang kami terima. Kami mengharapkan tanggapan manajemen atas hal-hal yang kami sampaikan, khususnya terkait penyebab perubahan dan rencana tindak lanjut. Atas perhatian dan kerja samanya, kami ucapkan terima kasih.') });
    B.push({ t: 'spasi' });
    B.push({ t: 'p', teks: 'Hormat kami,\n' + isi(id.konsultan, '[Nama Konsultan / KAP]') });
    B.push({ t: 'spasi', n: 3 });
    B.push({ t: 'p', runs: [{ teks: isi(id.ttd, '[Nama Penanda Tangan]'), u: true }] });
    return B;
  }

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function runsHtml(b) {
    return (b.runs || [{ teks: b.teks }]).map(function (r) {
      var t = esc(r.teks).replace(/\n/g, '<br>');
      if (r.b) t = '<b>' + t + '</b>'; if (r.i) t = '<i>' + t + '</i>'; if (r.u) t = '<u>' + t + '</u>';
      return t;
    }).join('');
  }
  function keHtml(bloks) {
    return bloks.map(function (b) {
      switch (b.t) {
        case 'judul': return '<h1>' + esc(b.teks) + '</h1>';
        case 'tengah': return '<p style="text-align:center">' + runsHtml(b) + '</p>';
        case 'h1': return '<h2>' + runsHtml(b) + '</h2>';
        case 'h2': return '<h3>' + runsHtml(b) + '</h3>';
        case 'butir': return '<p class="butir"><span>' + esc(b.label) + '</span>' + runsHtml(b) + '</p>';
        case 'kotak': return '<p class="rekom">' + runsHtml(b) + '</p>';
        case 'spasi': return new Array((b.n || 1) + 1).join('<p>&nbsp;</p>');
        case 'tabel':
          var h = '<table class="' + (b.tanpaGaris ? 'meta' : '') + '">';
          if (!b.tanpaHeader) h += '<tr>' + b.kolom.map(function (k) { return '<th' + (k.kanan ? ' class="n"' : '') + '>' + esc(k.teks) + '</th>'; }).join('') + '</tr>';
          h += b.baris.map(function (r) { return '<tr>' + r.map(function (c, i) { return '<td' + (b.kolom[i].kanan ? ' class="n"' : '') + '>' + esc(c) + '</td>'; }).join('') + '</tr>'; }).join('');
          return h + '</table>';
        default: return '<p>' + runsHtml(b) + '</p>';
      }
    }).join('\n');
  }

  return { susunBlok: susunBlok, keHtml: keHtml, teksKeBlok: teksKeBlok };
});
