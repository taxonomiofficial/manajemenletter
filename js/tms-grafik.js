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

  function omset(data) {
    if (typeof document === 'undefined') return null;
    var W = 560, H = 330, s = siapkan(W, H), g = s.g;
    var ada = data.seri.some(function (x) { return x.data.some(function (v) { return v; }); });
    if (!ada) return null;
    g.fillStyle = '#404040'; g.font = 'bold 17px Calibri, Arial, sans-serif'; g.textAlign = 'center'; g.fillText(data.judul, W / 2, 24);
    var x0 = 92, x1 = W - 70, y0 = H - 92, y1 = 52;
    var max = niceMax(Math.max.apply(null, data.seri.map(function (x) { return x.data.reduce(function (a, v) { return Math.max(a, +v || 0); }, 0); })));
    sumbuY(g, x0, y0, y1, max, null);
    g.fillStyle = '#595959'; g.font = '11px Calibri, Arial'; g.textAlign = 'left'; g.fillText('Rp', x0 - 60, y1 - 12);
    var gw = (x1 - x0) / 12, bw = gw * 0.32;
    for (var m = 0; m < 12; m++) {
      data.seri.forEach(function (sr, i) {
        var v = sr.data[m]; if (!v) return;
        var h = (v / max) * (y0 - y1), x = x0 + m * gw + gw / 2 - bw + i * bw;
        var grd = g.createLinearGradient(x, 0, x + bw, 0); grd.addColorStop(0, WARNA_BAR[i]); grd.addColorStop(0.5, shade(WARNA_BAR[i], 25)); grd.addColorStop(1, WARNA_BAR[i]);
        g.fillStyle = grd; g.fillRect(x, y0 - h, bw - 1.5, h);
      });
      g.save(); g.translate(x0 + m * gw + gw / 2 + 4, y0 + 8); g.rotate(-Math.PI / 4); g.fillStyle = '#595959'; g.font = '11px Calibri, Arial'; g.textAlign = 'right'; g.fillText(BLN_PANJANG[m], 0, 0); g.restore();
    }
    g.strokeStyle = '#bfbfbf'; g.beginPath(); g.moveTo(x0, y0 + 0.5); g.lineTo(x1, y0 + 0.5); g.stroke();
    g.fillStyle = '#595959'; g.font = '11px Calibri, Arial'; g.textAlign = 'left'; g.fillText('Bulan', x1 + 12, y0 + 10);
    var lx = W / 2 - 50;
    data.seri.forEach(function (sr, i) { g.fillStyle = WARNA_BAR[i]; g.fillRect(lx + i * 60, H - 22, 9, 9); g.fillStyle = '#595959'; g.textAlign = 'left'; g.fillText(sr.nama, lx + i * 60 + 13, H - 17); });
    return png(s.c, W, H);
  }

  function kapal(data) {
    if (typeof document === 'undefined') return null;
    if (!data.seri.length) return null;
    var W = 530, H = 290, s = siapkan(W, H), g = s.g;
    g.fillStyle = '#404040'; g.font = 'bold 18px Calibri, Arial, sans-serif'; g.textAlign = 'center'; g.fillText(data.judul, W / 2, 26);
    var x0 = 96, x1 = W - 22, y0 = H - 36, y1 = 66;
    var max = niceMax(Math.max.apply(null, data.seri.map(function (x) { return x.data.reduce(function (a, v) { return Math.max(a, +v || 0); }, 0); })));
    sumbuY(g, x0, y0, y1, max, x1);
    var gw = (x1 - x0) / 12;
    g.font = '10px Calibri, Arial'; g.fillStyle = '#595959'; g.textAlign = 'center';
    for (var m = 0; m < 12; m++) g.fillText(BLN_PENDEK[m], x0 + m * gw + gw / 2, y0 + 14);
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
