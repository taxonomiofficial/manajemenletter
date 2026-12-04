/* Grafik omset untuk laporan TMS, digambar dengan canvas lalu disisipkan ke Word sebagai PNG */
(function (root) {
  'use strict';
  var BLN_PANJANG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  var BLN_PENDEK = ['JAN', 'FEB', 'MAR', 'APR', 'MEI', 'JUN', 'JUL', 'AGU', 'SEP', 'OKT', 'NOV', 'DES'];
  var WARNA_BAR = ['#4472C4', '#ED7D31'];
  var WARNA_LINE = ['#ED7D31', '#FFC000', '#70AD47', '#5B9BD5', '#A5A5A5'];
  var SKALA = 2;

  function ribuan(n) { return n === 0 ? '-' : Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function niceMax(v) { if (v <= 0) return 1; var p = Math.pow(10, Math.floor(Math.log10(v))), f = v / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 3 ? 3 : f <= 5 ? 5 : f <= 6 ? 6 : 10) * p; }
  function langkah(max) { var n = [6, 5, 4, 7, 8, 3]; for (var i = 0; i < n.length; i++) { var s = max / n[i]; var p = Math.pow(10, Math.floor(Math.log10(s))); if (Math.abs(s / p - Math.round(s / p)) < 1e-9 || s / p === 2.5) return s; } return max / 5; }
  function png(canvas, w, h) {
    var b64 = canvas.toDataURL('image/png').split(',')[1], bin = atob(b64), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return { png: out, w: w, h: h };
  }
  function siapkan(w, h) {
    var c = document.createElement('canvas'); c.width = w * SKALA; c.height = h * SKALA;
    var g = c.getContext('2d'); g.scale(SKALA, SKALA);
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.strokeStyle = '#d9d9d9'; g.lineWidth = 1; g.strokeRect(0.5, 0.5, w - 1, h - 1);
    return { c: c, g: g };
  }
  function sumbuY(g, x0, y0, y1, max, x1) {
    var st = langkah(max);
    g.font = '10px Calibri, Arial, sans-serif'; g.fillStyle = '#595959'; g.textAlign = 'right'; g.textBaseline = 'middle';
    for (var v = 0; v <= max + 1; v += st) {
      var y = y0 - (v / max) * (y0 - y1);
      g.fillText(ribuan(v), x0 - 6, y);
      if (x1) { g.strokeStyle = v === 0 ? '#bfbfbf' : '#ececec'; g.beginPath(); g.moveTo(x0, Math.round(y) + 0.5); g.lineTo(x1, Math.round(y) + 0.5); g.stroke(); }
    }
  }

  /** batang semu 3D seperti grafik Excel di PDF contoh: sisi depan, sisi kanan lebih gelap, atap lebih terang */
  function batang3D(g, x, y, w, h, warna) {
    var dx = Math.max(3, w * 0.28), dy = dx * 0.7;
    g.fillStyle = gelap(warna, 45); g.beginPath(); g.moveTo(x + w, y); g.lineTo(x + w + dx, y - dy); g.lineTo(x + w + dx, y + h - dy); g.lineTo(x + w, y + h); g.closePath(); g.fill();
    g.fillStyle = shade(warna, 40); g.beginPath(); g.moveTo(x, y); g.lineTo(x + dx, y - dy); g.lineTo(x + w + dx, y - dy); g.lineTo(x + w, y); g.closePath(); g.fill();
    g.fillStyle = warna; g.fillRect(x, y, w, h);
  }
  function gelap(hex, pct) {
    var n = parseInt(hex.slice(1), 16), r = Math.max(0, (n >> 16) - pct), gg = Math.max(0, ((n >> 8) & 255) - pct), b = Math.max(0, (n & 255) - pct);
    return 'rgb(' + r + ',' + gg + ',' + b + ')';
  }
  function omset(data) {
    if (typeof document === 'undefined') return null;
    var W = 600, H = 343, s = siapkan(W, H), g = s.g;   // rasio 14 × 8 cm
    var ada = data.seri.some(function (x) { return x.data.some(function (v) { return v; }); });
    if (!ada) return null;
    g.fillStyle = '#000'; g.font = 'bold 20px Calibri, Arial, sans-serif'; g.textAlign = 'center'; g.fillText(data.judul, W / 2, 30);
    var x0 = 112, x1 = W - 90, y0 = H - 100, y1 = 64;
    var tertinggi = Math.max.apply(null, data.seri.map(function (x) { return x.data.reduce(function (a, v) { return Math.max(a, +v || 0); }, 0); }));
    // skala seperti Excel: kelipatan 1/2/2,5/5 × 10^n, sekitar 6 garis bantu
    var kasar = tertinggi / 7, p10 = Math.pow(10, Math.floor(Math.log10(kasar))), st = [1, 2, 2.5, 5, 10].map(function (f) { return f * p10; }).filter(function (v) { return v >= kasar; })[0];
    var max = Math.ceil(tertinggi * 1.04 / st) * st;
    g.font = '12px Calibri, Arial, sans-serif'; g.textAlign = 'right'; g.textBaseline = 'middle';
    for (var v = 0; v <= max + 1; v += st) {
      var y = Math.round(y0 - (v / max) * (y0 - y1)) + 0.5;
      g.strokeStyle = v === 0 ? '#8c8c8c' : '#d0d0d0'; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke();
      g.fillStyle = '#262626'; g.fillText(ribuan(v), x0 - 8, y);
    }
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#262626'; g.font = '13px Calibri, Arial'; g.textAlign = 'left'; g.fillText('Rp', x0 - 66, y1 - 14);
    var gw = (x1 - x0) / 12, bw = gw * 0.3;
    for (var m = 0; m < 12; m++) {
      data.seri.forEach(function (sr, i) {
        var val = sr.data[m]; if (!val) return;
        var h = (val / max) * (y0 - y1), x = x0 + m * gw + gw * 0.14 + i * (bw + 1);
        batang3D(g, x, y0 - h, bw, h, WARNA_BAR[i]);
      });
      g.save(); g.translate(x0 + m * gw + gw / 2 + 2, y0 + 10); g.rotate(Math.PI / 3.6); g.fillStyle = '#262626'; g.font = '12px Calibri, Arial'; g.textAlign = 'left'; g.fillText(BLN_PANJANG[m], 0, 0); g.restore();
    }
    g.fillStyle = '#262626'; g.font = '13px Calibri, Arial'; g.textAlign = 'left'; g.fillText('Bulan', x1 + 14, y0 + 30);
    var lx = W / 2 - data.seri.length * 34;
    data.seri.forEach(function (sr, i) { g.fillStyle = WARNA_BAR[i]; g.fillRect(lx + i * 70, H - 24, 10, 10); g.fillStyle = '#262626'; g.font = '13px Calibri, Arial'; g.textAlign = 'left'; g.fillText(sr.nama, lx + i * 70 + 15, H - 15); });
    return png(s.c, W, H);
  }
  function kapal(data) {
    if (typeof document === 'undefined') return null;
    if (!data.seri.length) return null;
    var W = 540, H = 280, s = siapkan(W, H), g = s.g;   // rasio 13,5 × 7 cm
    g.fillStyle = '#404040'; g.font = 'bold 18px Calibri, Arial, sans-serif'; g.textAlign = 'center'; g.fillText(data.judul, W / 2, 26);
    var x0 = 96, x1 = W - 22, y0 = H - 36, y1 = 66;
    var max = niceMax(Math.max.apply(null, data.seri.map(function (x) { return x.data.reduce(function (a, v) { return Math.max(a, +v || 0); }, 0); })));
    sumbuY(g, x0, y0, y1, max, x1);
    var gw = (x1 - x0) / 12;
    // garis bantu vertikal per bulan agar titik tiap bulan mudah dibaca
    g.strokeStyle = '#d9d9d9'; g.lineWidth = 1; g.setLineDash([3, 3]);
    for (var m0 = 0; m0 < 12; m0++) { var gx = Math.round(x0 + m0 * gw + gw / 2) + 0.5; g.beginPath(); g.moveTo(gx, y1); g.lineTo(gx, y0); g.stroke(); }
    g.setLineDash([]);
    g.font = 'bold 11px Calibri, Arial'; g.fillStyle = '#404040'; g.textAlign = 'center';
    for (var m = 0; m < 12; m++) g.fillText(BLN_PENDEK[m], x0 + m * gw + gw / 2, y0 + 15);
    data.seri.forEach(function (sr, i) {
      var col = WARNA_LINE[i % WARNA_LINE.length];
      g.strokeStyle = col; g.lineWidth = 2.2; g.beginPath(); var on = false;
      sr.data.forEach(function (v, m) { if (v == null) { on = false; return; } var x = x0 + m * gw + gw / 2, y = y0 - (v / max) * (y0 - y1); if (on) g.lineTo(x, y); else g.moveTo(x, y); on = true; });
      g.stroke();
      sr.data.forEach(function (v, m) { if (v == null) return; penanda(g, i, x0 + m * gw + gw / 2, y0 - (v / max) * (y0 - y1), col); });
    });
    g.lineWidth = 1;
    var tot = data.seri.length * 70, lx = W / 2 - tot / 2;
    data.seri.forEach(function (sr, i) {
      var col = WARNA_LINE[i % WARNA_LINE.length], x = lx + i * 70;
      g.strokeStyle = col; g.lineWidth = 2.2; g.beginPath(); g.moveTo(x, 46); g.lineTo(x + 26, 46); g.stroke(); penanda(g, i, x + 13, 46, col);
      g.fillStyle = '#595959'; g.font = '11px Calibri, Arial'; g.textAlign = 'left'; g.fillText(sr.nama, x + 30, 50);
    });
    return png(s.c, W, H);
  }
  function penanda(g, i, x, y, col) {
    g.fillStyle = col; g.beginPath();
    if (i % 3 === 0) { g.moveTo(x, y - 4.5); g.lineTo(x + 4.5, y); g.lineTo(x, y + 4.5); g.lineTo(x - 4.5, y); }
    else if (i % 3 === 1) g.rect(x - 4, y - 4, 8, 8);
    else { g.moveTo(x, y - 5); g.lineTo(x + 5, y + 4); g.lineTo(x - 5, y + 4); }
    g.closePath(); g.fill();
  }
  function shade(hex, pct) {
    var n = parseInt(hex.slice(1), 16), r = Math.min(255, (n >> 16) + pct), gg = Math.min(255, ((n >> 8) & 255) + pct), b = Math.min(255, (n & 255) + pct);
    return 'rgb(' + r + ',' + gg + ',' + b + ')';
  }

  root.TMSGrafik = { omset: omset, kapal: kapal };
})(typeof self !== 'undefined' ? self : this);
