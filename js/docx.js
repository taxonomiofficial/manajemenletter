/*
 * Pembuat file Word (.docx) tanpa pustaka luar.
 *
 * Blok sederhana (dipakai surat umum):
 *   judul, tengah, h1, h2, p, butir, kotak, tabel, spasi
 * Blok lengkap (dipakai laporan TMS):
 *   {t:'P', runs:[{teks,b,i,u,font,sz,color}], align, ind:{left,hanging,firstLine}, sp:{before,after,line},
 *        font, sz, keepNext, bm:'nama-bookmark', label:'a.' (butir menjorok)}
 *   {t:'T', kol:[lebarTwip], rows:[{header, cells:[{teks|runs, align, b, color, font, sz, ind, span, top, bottom, fill}]}],
 *        grid:true|false, font, sz, indent}
 *   {t:'img', png:Uint8Array, w:px, h:px, align}
 *   {t:'pb'}                      ganti halaman
 *   {t:'sect', orient:'portrait'|'landscape', footer:true, start:1}   akhir bagian (pengaturan berlaku untuk blok SEBELUMNYA)
 * Field: run {field:'PAGE'} atau {field:'PAGEREF nama'} menghasilkan nomor halaman otomatis.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DocxMaker = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------------- ZIP (tanpa kompresi) ---------------- */
  var CRC = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(buf) { var c = 0xFFFFFFFF; for (var i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  var enc = new TextEncoder();

  function zip(files) {
    var parts = [], central = [], offset = 0, d = new Date();
    var dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    var dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    files.forEach(function (f) {
      var name = enc.encode(f.name), data = typeof f.data === 'string' ? enc.encode(f.data) : f.data, crc = crc32(data);
      var h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint16(10, dosTime, true); h.setUint16(12, dosDate, true); h.setUint32(14, crc, true);
      h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
      parts.push(new Uint8Array(h.buffer), name, data);
      var c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
      c.setUint16(12, dosTime, true); c.setUint16(14, dosDate, true); c.setUint32(16, crc, true);
      c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, offset, true);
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

  /* ---------------- XML ---------------- */
  function x(s) {
    return String(s == null ? '' : s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function rpr(r, def) {
    def = def || {};
    var font = r.font || def.font, sz = r.sz || def.sz, color = r.color || def.color;
    return (font ? rFonts(font) : '') +
      (r.b || def.b ? '<w:b/>' : '') + (r.i ? '<w:i/>' : '') + (r.u ? '<w:u w:val="single"/>' : '') +
      (color ? '<w:color w:val="' + color + '"/>' : '') +
      (sz ? '<w:sz w:val="' + Math.round(sz * 2) + '"/><w:szCs w:val="' + Math.round(sz * 2) + '"/>' : '');
  }
  /** Calibri memakai font tema "body" (tampil sebagai "Calibri (Body)" di Word) */
  function rFonts(f) {
    if (f === 'Calibri') return '<w:rFonts w:asciiTheme="minorHAnsi" w:hAnsiTheme="minorHAnsi" w:eastAsiaTheme="minorHAnsi" w:cstheme="minorHAnsi"/>';
    return '<w:rFonts w:ascii="' + f + '" w:hAnsi="' + f + '" w:cs="' + f + '"/>';
  }
  function tema() {
    var sys = function (n, c) { return '<a:' + n + '><a:srgbClr val="' + c + '"/></a:' + n + '>'; };
    var fill = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>', ln = '<a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>';
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Office Theme"><a:themeElements>' +
      '<a:clrScheme name="Office"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1>' + sys('dk2', '44546A') + sys('lt2', 'E7E6E6') + sys('accent1', '4472C4') + sys('accent2', 'ED7D31') + sys('accent3', 'A5A5A5') + sys('accent4', 'FFC000') + sys('accent5', '5B9BD5') + sys('accent6', '70AD47') + sys('hlink', '0563C1') + sys('folHlink', '954F72') + '</a:clrScheme>' +
      '<a:fontScheme name="Office"><a:majorFont><a:latin typeface="Calibri Light"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme>' +
      '<a:fmtScheme name="Office"><a:fillStyleLst>' + fill + fill + fill + '</a:fillStyleLst><a:lnStyleLst>' + ln + ln + ln + '</a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst>' + fill + fill + fill + '</a:bgFillStyleLst></a:fmtScheme>' +
      '</a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>';
  }
  function run(r, def) {
    var pr = rpr(r, def), prx = pr ? '<w:rPr>' + pr + '</w:rPr>' : '';
    if (r.field) {
      return '<w:r>' + prx + '<w:fldChar w:fldCharType="begin"/></w:r><w:r>' + prx + '<w:instrText xml:space="preserve"> ' + x(r.field) + ' </w:instrText></w:r>' +
        '<w:r>' + prx + '<w:fldChar w:fldCharType="separate"/></w:r><w:r>' + prx + '<w:t>' + x(r.teks || '1') + '</w:t></w:r><w:r>' + prx + '<w:fldChar w:fldCharType="end"/></w:r>';
    }
    if (r.tab) return '<w:r>' + prx + '<w:tab/></w:r>';
    return String(r.teks == null ? '' : r.teks).split('\n').map(function (line, i) {
      return (i ? '<w:r>' + prx + '<w:br/></w:r>' : '') + '<w:r>' + prx + '<w:t xml:space="preserve">' + x(line) + '</w:t></w:r>';
    }).join('');
  }
  function runsOf(b, def) { return (b.runs || [{ teks: b.teks }]).map(function (r) { return run(r, def); }).join(''); }
  function para(inner, ppr) { return '<w:p>' + (ppr ? '<w:pPr>' + ppr + '</w:pPr>' : '') + inner + '</w:p>'; }

  var bmId = 1;
  function bookmark(name) { var id = bmId++; return '<w:bookmarkStart w:id="' + id + '" w:name="' + x(name) + '"/><w:bookmarkEnd w:id="' + id + '"/>'; }

  function pprOf(b) {
    var s = '';
    if (b.keepNext) s += '<w:keepNext/>';
    if (b.pageBreakBefore) s += '<w:pageBreakBefore/>';
    if (b.tabs) s += '<w:tabs>' + b.tabs.map(function (t) { return '<w:tab w:val="' + (t.val || 'left') + '"' + (t.leader ? ' w:leader="' + t.leader + '"' : '') + ' w:pos="' + t.pos + '"/>'; }).join('') + '</w:tabs>';
    var sp = b.sp || {};
    if (sp.before != null || sp.after != null || sp.line != null) {
      s += '<w:spacing' + (sp.before != null ? ' w:before="' + sp.before + '"' : '') + (sp.after != null ? ' w:after="' + sp.after + '"' : '') +
        (sp.line != null ? ' w:line="' + sp.line + '" w:lineRule="auto"' : '') + '/>';
    }
    var ind = b.ind;
    if (ind) s += '<w:ind' + (ind.left != null ? ' w:left="' + ind.left + '"' : '') + (ind.hanging ? ' w:hanging="' + ind.hanging + '"' : '') + (ind.firstLine ? ' w:firstLine="' + ind.firstLine + '"' : '') + '/>';
    if (b.align) s += '<w:jc w:val="' + ({ kanan: 'right', tengah: 'center', rata: 'both', kiri: 'left' }[b.align] || b.align) + '"/>';
    if (b.font || b.sz || b.b) s += '<w:rPr>' + rpr({}, b) + '</w:rPr>';
    return s;
  }
  function P(b) {
    var def = { font: b.font, sz: b.sz, b: b.b, color: b.color };
    var tabRun = '<w:r>' + (rpr({}, def) ? '<w:rPr>' + rpr({}, def) + '</w:rPr>' : '') + '<w:tab/></w:r>';
    var bb = Object.assign({}, b), lbl = '';
    if (b.labelKanan != null && b.ind) {
      // label rata kanan (seperti penomoran romawi Word): tab kanan sebelum posisi teks
      lbl = tabRun + run({ teks: b.labelKanan }, def) + tabRun;
      bb.tabs = [{ val: 'right', pos: b.ind.left - 120 }, { pos: b.ind.left }];
      bb.ind = { left: b.ind.left, hanging: b.ind.left - 200 };
    } else if (b.label != null) {
      lbl = run({ teks: b.label }, def) + tabRun;
      if (!b.tabs && b.ind) bb.tabs = [{ pos: b.ind.left }];
    }
    var inner = (b.bm ? bookmark(b.bm) : '') + lbl + runsOf(b, def);
    return para(inner, pprOf(bb));
  }

  function T(b) {
    var kol = b.kol, total = kol.reduce(function (s, w) { return s + w; }, 0);
    var g = b.grid ? 'single' : 'nil';
    var borders = '<w:tblBorders>' + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(function (s) {
      return '<w:' + s + ' w:val="' + g + '" w:sz="4" w:space="0" w:color="' + (b.gridColor || '000000') + '"/>';
    }).join('') + '</w:tblBorders>';
    var def = { font: b.font, sz: b.sz };
    var rows = b.rows.map(function (row) {
      var ci = 0;
      var cells = row.cells.map(function (c) {
        var span = c.span || 1, w = 0;
        for (var k = 0; k < span; k++) w += kol[ci + k] || 0;
        ci += span;
        var tcb = '';
        if (c.top || c.bottom || c.topDouble || c.bottomDouble) {
          tcb = '<w:tcBorders>' + (c.top ? '<w:top w:val="single" w:sz="' + (c.top === 2 ? 12 : 6) + '" w:space="0" w:color="000000"/>' : '') +
            (c.topDouble ? '<w:top w:val="double" w:sz="4" w:space="0" w:color="000000"/>' : '') +
            (c.bottom ? '<w:bottom w:val="single" w:sz="' + (c.bottom === 2 ? 12 : 6) + '" w:space="0" w:color="' + (c.bottomColor || '000000') + '"/>' : '') +
            (c.bottomDouble ? '<w:bottom w:val="double" w:sz="4" w:space="0" w:color="000000"/>' : '') + '</w:tcBorders>';
        }
        var tcpr = '<w:tcW w:w="' + w + '" w:type="dxa"/>' + (span > 1 ? '<w:gridSpan w:val="' + span + '"/>' : '') + (c.vmerge ? '<w:vMerge' + (c.vmerge === 'start' ? ' w:val="restart"' : '') + '/>' : '') + tcb +
          (c.fill ? '<w:shd w:val="clear" w:color="auto" w:fill="' + c.fill + '"/>' : '') + (c.valign ? '<w:vAlign w:val="' + c.valign + '"/>' : '');
        var cdef = { font: c.font || def.font, sz: c.sz || def.sz, b: c.b || row.b, color: c.color || row.color };
        var pp = { align: c.align, ind: c.ind, sp: c.sp || b.cellSp || { before: 0, after: 0, line: 240 } };
        return '<w:tc><w:tcPr>' + tcpr + '</w:tcPr>' + para(runsOf(c, cdef), pprOf(pp) + '<w:rPr>' + rpr({}, cdef) + '</w:rPr>') + '</w:tc>';
      }).join('');
      return '<w:tr><w:trPr>' + (row.header ? '<w:tblHeader/>' : '') + '<w:cantSplit/>' + (row.h ? '<w:trHeight w:val="' + row.h + '"/>' : '') + '</w:trPr>' + cells + '</w:tr>';
    }).join('');
    return '<w:tbl><w:tblPr><w:tblW w:w="' + total + '" w:type="dxa"/>' + (b.align ? '<w:jc w:val="' + b.align + '"/>' : '') + (b.indent ? '<w:tblInd w:w="' + b.indent + '" w:type="dxa"/>' : '') + borders +
      '<w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="' + (b.pad == null ? 70 : b.pad) + '" w:type="dxa"/><w:right w:w="' + (b.pad == null ? 70 : b.pad) + '" w:type="dxa"/></w:tblCellMar></w:tblPr>' +
      '<w:tblGrid>' + kol.map(function (w) { return '<w:gridCol w:w="' + w + '"/>'; }).join('') + '</w:tblGrid>' + rows + '</w:tbl>' +
      (b.noAfter ? '' : para('', '<w:spacing w:before="0" w:after="0" w:line="' + (b.spAfter || 120) + '" w:lineRule="auto"/>'));
  }

  /* ---------- tabel & blok sederhana (kompatibel versi lama) ---------- */
  var LEBAR = 9071;
  function tabelLama(b) {
    var kol = b.kolom, total = kol.reduce(function (s, k) { return s + (k.lebar || 1); }, 0);
    var lebar = kol.map(function (k) { return Math.round((k.lebar || 1) / total * LEBAR); });
    var rows = [];
    if (!b.tanpaHeader) rows.push({ header: true, cells: kol.map(function (k) { return { teks: k.teks, b: !b.tanpaGaris, fill: b.tanpaGaris ? null : 'E8EDF5', align: k.kanan ? 'kanan' : null }; }) });
    b.baris.forEach(function (r) { rows.push({ cells: r.map(function (c, i) { return { teks: c, align: kol[i].kanan ? 'kanan' : null }; }) }); });
    return T({ kol: lebar, rows: rows, grid: !b.tanpaGaris, gridColor: '8C8C8C', sz: b.tanpaGaris ? null : 10, cellSp: { before: 20, after: 20, line: 240 } }) + para('', '<w:spacing w:after="60"/>');
  }

  /* ---------------- gambar ---------------- */
  function gambar(b, ctx) {
    ctx.img.push(b.png);
    var n = ctx.img.length, rid = 'rIdImg' + n;
    var cx = Math.round(b.w * 9525), cy = Math.round(b.h * 9525);
    return para('<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="' + cx + '" cy="' + cy + '"/><wp:docPr id="' + n + '" name="Gambar ' + n + '"/>' +
      '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
      '<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="' + n + '" name="grafik' + n + '.png"/><pic:cNvPicPr/></pic:nvPicPr>' +
      '<pic:blipFill><a:blip r:embed="' + rid + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
      '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>' +
      '</a:graphicData></a:graphic></wp:inline></w:drawing></w:r>', pprOf({ align: b.align || 'tengah', sp: b.sp || { before: 0, after: 60 } }));
  }

  function sectPr(s) {
    var land = s.orient === 'landscape';
    return '<w:sectPr>' + (s.footer ? '<w:footerReference w:type="default" r:id="rIdFooter"/>' : '') +
      (s.noFooter ? '<w:footerReference w:type="default" r:id="rIdFooterKosong"/>' : '') +
      (land ? '<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>' : '<w:pgSz w:w="11906" w:h="16838"/>') +
      '<w:pgMar w:top="' + (s.top || 1418) + '" w:right="' + (s.right || 1418) + '" w:bottom="' + (s.bottom || 1134) + '" w:left="' + (s.left || 1418) + '" w:header="708" w:footer="567" w:gutter="0"/>' +
      (s.start ? '<w:pgNumType w:start="' + s.start + '"/>' : '') + '</w:sectPr>';
  }

  function blok(b, ctx) {
    switch (b.t) {
      case 'judul': return para(run({ teks: b.teks, b: true, sz: 15 }), '<w:jc w:val="center"/><w:spacing w:after="0"/>');
      case 'tengah': return para(runsOf(b), '<w:jc w:val="center"/>');
      case 'h1': return para(runsOf(b), '<w:pStyle w:val="Heading1"/>');
      case 'h2': return para(runsOf(b), '<w:pStyle w:val="Heading2"/>');
      case 'butir': return para(run({ teks: b.label + '\t' }) + runsOf(b), '<w:tabs><w:tab w:val="left" w:pos="714"/></w:tabs><w:ind w:left="714" w:hanging="357"/><w:jc w:val="both"/>');
      case 'kotak': return para(runsOf(b), '<w:pBdr><w:left w:val="single" w:sz="18" w:space="6" w:color="2C5282"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="F2F6FB"/><w:ind w:left="170"/><w:jc w:val="both"/>');
      case 'tabel': return tabelLama(b);
      case 'spasi': var s = ''; for (var i = 0; i < (b.n || 1); i++) s += para(''); return s;
      case 'P': return P(b);
      case 'T': return T(b);
      case 'img': return gambar(b, ctx);
      case 'pb': return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
      case 'sect': return '<w:p><w:pPr>' + sectPr(b) + '</w:pPr></w:p>';
      default:
        var adaBaris = (b.runs || [{ teks: b.teks }]).some(function (r) { return /\n/.test(String(r.teks)); });
        return para(runsOf(b), adaBaris ? '' : '<w:jc w:val="both"/>');
    }
  }

  function styles(o) {
    var f = o.font || 'Times New Roman', sz = Math.round((o.sz || 12) * 2);
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      '<w:docDefaults><w:rPrDefault><w:rPr>' + (f === 'Calibri' ? rFonts(f) : '<w:rFonts w:ascii="' + f + '" w:hAnsi="' + f + '" w:eastAsia="' + f + '" w:cs="' + f + '"/>') + '<w:sz w:val="' + sz + '"/><w:szCs w:val="' + sz + '"/><w:lang w:val="id-ID"/></w:rPr></w:rPrDefault>' +
      '<w:pPrDefault><w:pPr><w:spacing w:after="100" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
      '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
      '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="280" w:after="100"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="25"/><w:szCs w:val="25"/></w:rPr></w:style>' +
      '<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="220" w:after="80"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/></w:rPr></w:style>' +
      '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblCellMar><w:left w:w="108" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>' +
      '</w:styles>';
  }

  function buat(bloks, opsi) {
    opsi = opsi || {};
    bmId = 1;
    var ctx = { img: [] };
    var body = bloks.map(function (b) { return blok(b, ctx); }).join('');
    var akhir = opsi.sect || { footer: !!opsi.footer };
    var NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
      'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
    var doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ' + NS + '><w:body>' + body + sectPr(akhir) + '</w:body></w:document>';
    var fsz = Math.round((opsi.footerSz || 9) * 2), ff = opsi.footerFont || 'Arial';
    var footer = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr ' + NS + '><w:p><w:pPr><w:jc w:val="center"/></w:pPr>' +
      run({ teks: 'Page ', font: ff, sz: fsz / 2 }) + run({ field: 'PAGE', teks: '1', font: ff, sz: fsz / 2 }) + '</w:p></w:ftr>';
    var footerKosong = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr ' + NS + '><w:p/></w:ftr>';
    var now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    var rels = '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>' +
      '<Relationship Id="rIdTema" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>' +
      '<Relationship Id="rIdFooter" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>' +
      '<Relationship Id="rIdFooterKosong" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer2.xml"/>' +
      ctx.img.map(function (_, i) { return '<Relationship Id="rIdImg' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/grafik' + (i + 1) + '.png"/>'; }).join('');
    var files = [
      { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/><Override PartName="/word/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override PartName="/word/footer2.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>' },
      { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>' },
      { name: 'word/_rels/document.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + rels + '</Relationships>' },
      { name: 'word/document.xml', data: doc },
      { name: 'word/styles.xml', data: styles(opsi) },
      { name: 'word/settings.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' + (opsi.updateFields ? '<w:updateFields w:val="true"/>' : '') + '<w:defaultTabStop w:val="720"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>' },
      { name: 'word/theme/theme1.xml', data: tema() },
      { name: 'word/footer1.xml', data: footer },
      { name: 'word/footer2.xml', data: footerKosong },
      { name: 'docProps/core.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>' + x(opsi.judul || 'Management Letter') + '</dc:title><dc:creator>' + x(opsi.penulis || '') + '</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">' + now + '</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">' + now + '</dcterms:modified></cp:coreProperties>' }
    ];
    ctx.img.forEach(function (png, i) { files.push({ name: 'word/media/grafik' + (i + 1) + '.png', data: png }); });
    return zip(files);
  }

  return { buat: buat, zip: zip, crc32: crc32 };
});
