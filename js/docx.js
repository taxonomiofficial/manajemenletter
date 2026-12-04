/*
 * Pembuat file Word (.docx) tanpa pustaka luar.
 * Dokumen disusun dari daftar "blok":
 *   {t:'judul', teks}            judul besar di tengah
 *   {t:'tengah', teks}           paragraf rata tengah
 *   {t:'h1', teks} / {t:'h2', teks}
 *   {t:'p', teks | runs:[{teks, b, i, u}]}
 *   {t:'butir', label:'a.', teks} paragraf menjorok bergaya daftar
 *   {t:'kotak', runs}            paragraf berlatar (mis. rekomendasi)
 *   {t:'tabel', kolom:[{teks, lebar, kanan}], baris:[[...]], tanpaGaris}
 *   {t:'spasi', n}
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DocxMaker = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------------- ZIP (metode simpan, tanpa kompresi) ---------------- */
  var CRC = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(buf) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  var enc = new TextEncoder();

  function zip(files) { // files: [{name, data(string)}]
    var parts = [], central = [], offset = 0;
    var d = new Date();
    var dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    var dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    files.forEach(function (f) {
      var name = enc.encode(f.name), data = enc.encode(f.data), crc = crc32(data);
      var h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true);
      h.setUint16(8, 0, true); h.setUint16(10, dosTime, true); h.setUint16(12, dosDate, true);
      h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true);
      h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
      parts.push(new Uint8Array(h.buffer), name, data);
      var c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
      c.setUint16(10, 0, true); c.setUint16(12, dosTime, true); c.setUint16(14, dosDate, true);
      c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true);
      c.setUint16(28, name.length, true); c.setUint32(42, offset, true);
      central.push(new Uint8Array(c.buffer), name);
      offset += 30 + name.length + data.length;
    });
    var cdSize = central.reduce(function (s, p) { return s + p.length; }, 0);
    var e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
    e.setUint32(12, cdSize, true); e.setUint32(16, offset, true);
    var all = parts.concat(central, [new Uint8Array(e.buffer)]);
    var out = new Uint8Array(all.reduce(function (s, p) { return s + p.length; }, 0)), pos = 0;
    all.forEach(function (p) { out.set(p, pos); pos += p.length; });
    return out;
  }

  /* ---------------- XML Word ---------------- */
  function x(s) {
    return String(s == null ? '' : s)
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function run(r, ukuran) {
    var pr = (r.b ? '<w:b/>' : '') + (r.i ? '<w:i/>' : '') + (r.u ? '<w:u w:val="single"/>' : '') +
      (ukuran ? '<w:sz w:val="' + ukuran + '"/><w:szCs w:val="' + ukuran + '"/>' : '');
    return String(r.teks == null ? '' : r.teks).split('\n').map(function (line, i) {
      return (i ? '<w:r><w:br/></w:r>' : '') + '<w:r>' + (pr ? '<w:rPr>' + pr + '</w:rPr>' : '') +
        '<w:t xml:space="preserve">' + x(line) + '</w:t></w:r>';
    }).join('');
  }
  function runs(b, ukuran) {
    var rs = b.runs || [{ teks: b.teks }];
    return rs.map(function (r) { return run(r, ukuran); }).join('');
  }
  function para(inner, ppr) { return '<w:p>' + (ppr ? '<w:pPr>' + ppr + '</w:pPr>' : '') + inner + '</w:p>'; }

  var LEBAR_HALAMAN = 9071; // A4 dikurangi margin 2,5 cm kiri-kanan (twip)

  function tabel(b) {
    var kol = b.kolom;
    var total = kol.reduce(function (s, k) { return s + (k.lebar || 1); }, 0);
    var lebar = kol.map(function (k) { return Math.round((k.lebar || 1) / total * LEBAR_HALAMAN); });
    var garis = b.tanpaGaris ? 'nil' : 'single';
    var borders = '<w:tblBorders>' + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(function (s) {
      return '<w:' + s + ' w:val="' + garis + '" w:sz="4" w:space="0" w:color="8C8C8C"/>';
    }).join('') + '</w:tblBorders>';
    function sel(teks, i, header) {
      var shade = header && !b.tanpaGaris ? '<w:shd w:val="clear" w:color="auto" w:fill="E8EDF5"/>' : '';
      var jc = kol[i].kanan ? '<w:jc w:val="right"/>' : '';
      return '<w:tc><w:tcPr><w:tcW w:w="' + lebar[i] + '" w:type="dxa"/>' + shade + '</w:tcPr>' +
        para(run({ teks: teks, b: header && !b.tanpaGaris }, b.tanpaGaris ? 0 : 20), '<w:spacing w:before="20" w:after="20"/>' + jc) + '</w:tc>';
    }
    var rows = [];
    if (!b.tanpaHeader) rows.push('<w:tr><w:trPr><w:tblHeader/></w:trPr>' + kol.map(function (k, i) { return sel(k.teks, i, true); }).join('') + '</w:tr>');
    b.baris.forEach(function (r) { rows.push('<w:tr><w:trPr><w:cantSplit/></w:trPr>' + r.map(function (c, i) { return sel(c, i, false); }).join('') + '</w:tr>'); });
    return '<w:tbl><w:tblPr><w:tblW w:w="' + LEBAR_HALAMAN + '" w:type="dxa"/>' + borders +
      '<w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr>' +
      '<w:tblGrid>' + lebar.map(function (w) { return '<w:gridCol w:w="' + w + '"/>'; }).join('') + '</w:tblGrid>' +
      rows.join('') + '</w:tbl>' + para('', '<w:spacing w:after="60"/>');
  }

  function blok(b) {
    switch (b.t) {
      case 'judul': return para(run({ teks: b.teks, b: true }, 30), '<w:jc w:val="center"/><w:spacing w:after="0"/>');
      case 'tengah': return para(runs(b), '<w:jc w:val="center"/>');
      case 'h1': return para(runs(b), '<w:pStyle w:val="Heading1"/>');
      case 'h2': return para(runs(b), '<w:pStyle w:val="Heading2"/>');
      case 'butir': return para(run({ teks: b.label + '\t' }) + runs(b), '<w:tabs><w:tab w:val="left" w:pos="714"/></w:tabs><w:ind w:left="714" w:hanging="357"/><w:jc w:val="both"/>');
      case 'kotak': return para(runs(b), '<w:pBdr><w:left w:val="single" w:sz="18" w:space="6" w:color="2C5282"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="F2F6FB"/><w:ind w:left="170"/><w:jc w:val="both"/>');
      case 'tabel': return tabel(b);
      case 'spasi': var s = ''; for (var i = 0; i < (b.n || 1); i++) s += para(''); return s;
      default:
        var adaBaris = (b.runs || [{ teks: b.teks }]).some(function (r) { return /\n/.test(String(r.teks)); });
        return para(runs(b), adaBaris ? '' : '<w:jc w:val="both"/>');
    }
  }

  var STYLES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/>' +
    '<w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="id-ID"/></w:rPr></w:rPrDefault>' +
    '<w:pPrDefault><w:pPr><w:spacing w:after="100" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>' +
    '<w:pPr><w:keepNext/><w:spacing w:before="280" w:after="100"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="25"/><w:szCs w:val="25"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>' +
    '<w:pPr><w:keepNext/><w:spacing w:before="220" w:after="80"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/></w:rPr></w:style>' +
    '</w:styles>';

  function buat(bloks, opsi) {
    opsi = opsi || {};
    var body = bloks.map(blok).join('');
    var doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<w:body>' + body +
      '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1418" w:right="1418" w:bottom="1418" w:left="1418" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>' +
      '</w:body></w:document>';
    var now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    return zip([
      { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>' },
      { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>' },
      { name: 'word/_rels/document.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
      { name: 'word/document.xml', data: doc },
      { name: 'word/styles.xml', data: STYLES },
      { name: 'docProps/core.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>' + x(opsi.judul || 'Management Letter') + '</dc:title><dc:creator>' + x(opsi.penulis || '') + '</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">' + now + '</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">' + now + '</dcterms:modified></cp:coreProperties>' }
    ]);
  }

  return { buat: buat, zip: zip, crc32: crc32 };
});
