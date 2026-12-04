/*
 * Lapisan penyimpanan.
 *  - Mode cloud : Supabase (login + database dengan Row Level Security)
 *  - Mode demo  : localStorage browser (tanpa login, hanya untuk mencoba)
 * Keduanya punya fungsi yang sama sehingga app.js tidak perlu tahu bedanya.
 */
(function () {
  'use strict';
  var C = window.ML_CONFIG || {};
  var KOLOM_DAFTAR = 'id, judul, klien, periode_pembanding, periode_berjalan, dibuat_oleh, dibuat, diperbarui, diperbarui_oleh';

  function ringkas(ml) {
    return {
      judul: ml.judul, klien: (ml.data.identitas || {}).klien || null,
      periode_pembanding: ml.data.prev || null, periode_berjalan: ml.data.cur || null, data: ml.data
    };
  }

  // Simpan hash awal sebelum Supabase membersihkannya (tautan atur ulang kata sandi)
  window.ML_HASH_AWAL = location.hash;

  /* ---------------- Supabase ---------------- */
  function Cloud() {
    var sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
    function cek(res) { if (res.error) throw new Error(terjemah(res.error.message)); return res.data; }
    return {
      mode: 'cloud',
      onAuth: function (cb) { sb.auth.onAuthStateChange(function (ev, sesi) { cb(ev, sesi && sesi.user ? { email: sesi.user.email } : null); }); },
      sesi: function () { return sb.auth.getSession().then(function (r) { var u = r.data.session && r.data.session.user; return u ? { email: u.email } : null; }); },
      masuk: function (email, sandi) { return sb.auth.signInWithPassword({ email: email, password: sandi }).then(cek); },
      keluar: function () { return sb.auth.signOut(); },
      lupaSandi: function (email) { return sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }).then(cek); },
      gantiSandi: function (sandi) { return sb.auth.updateUser({ password: sandi }).then(cek); },
      peran: function (email) {
        return sb.from('anggota').select('peran').eq('email', String(email).toLowerCase()).maybeSingle()
          .then(cek).then(function (d) { return d ? d.peran : null; });
      },
      daftar: function () { return sb.from('ml').select(KOLOM_DAFTAR).order('diperbarui', { ascending: false }).then(cek); },
      ambil: function (id) { return sb.from('ml').select('*').eq('id', id).single().then(cek); },
      buat: function (ml) { return sb.from('ml').insert(ringkas(ml)).select('*').single().then(cek); },
      simpan: function (ml) {
        // Penguncian optimistis: gagal bila ML sudah diubah orang lain sejak dibuka
        return sb.from('ml').update(ringkas(ml)).eq('id', ml.id).eq('diperbarui', ml.diperbarui)
          .select('diperbarui, diperbarui_oleh').then(cek).then(function (d) {
            if (!d || !d.length) { var e = new Error('KONFLIK'); e.konflik = true; throw e; }
            return d[0];
          });
      },
      hapus: function (id) { return sb.from('ml').delete().eq('id', id).select('id').then(cek).then(function (d) { if (!d || !d.length) throw new Error('ML tidak dapat dihapus (hak akses tidak cukup).'); }); },
      anggota: function () { return sb.from('anggota').select('*').order('email').then(cek); },
      simpanAnggota: function (a) { return sb.from('anggota').upsert({ email: a.email.toLowerCase().trim(), nama: a.nama || null, peran: a.peran }).then(cek); },
      hapusAnggota: function (email) { return sb.from('anggota').delete().eq('email', email).then(cek); },
      log: function () { return sb.from('log_aktivitas').select('*').order('waktu', { ascending: false }).limit(200).then(cek); }
    };
  }

  function terjemah(m) {
    if (/Invalid login credentials/i.test(m)) return 'Email atau kata sandi salah.';
    if (/Email not confirmed/i.test(m)) return 'Email belum dikonfirmasi. Periksa kotak masuk Anda.';
    if (/rate limit|too many/i.test(m)) return 'Terlalu banyak percobaan. Tunggu beberapa menit lalu coba lagi.';
    if (/Password should be at least/i.test(m)) return 'Kata sandi terlalu pendek.';
    if (/row-level security|permission denied/i.test(m)) return 'Akses ditolak: akun Anda tidak memiliki hak untuk tindakan ini.';
    if (/Failed to fetch|NetworkError/i.test(m)) return 'Tidak dapat terhubung ke server. Periksa koneksi internet.';
    return m;
  }

  /* ---------------- Demo lokal ---------------- */
  function Demo() {
    var KEY = 'mlo_demo_db';
    function db() { try { return JSON.parse(localStorage.getItem(KEY)) || { ml: [] }; } catch (e) { return { ml: [] }; } }
    function tulis(d) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { throw new Error('Penyimpanan browser penuh. Hapus beberapa ML demo.'); } }
    function now() { return new Date().toISOString(); }
    var USER = { email: 'demo@lokal' };
    function P(v) { return Promise.resolve(v); }
    function uuid() { return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }); }
    return {
      mode: 'demo',
      onAuth: function () {},
      sesi: function () { return P(USER); },
      masuk: function () { return P(USER); }, keluar: function () { return P(); },
      lupaSandi: function () { return P(); }, gantiSandi: function () { return P(); },
      peran: function () { return P('admin'); },
      daftar: function () {
        return P(db().ml.map(function (m) { var c = Object.assign({}, m); delete c.data; return c; })
          .sort(function (a, b) { return a.diperbarui < b.diperbarui ? 1 : -1; }));
      },
      ambil: function (id) { var m = db().ml.find(function (x) { return x.id === id; }); return m ? P(JSON.parse(JSON.stringify(m))) : Promise.reject(new Error('ML tidak ditemukan')); },
      buat: function (ml) {
        var d = db(), t = now();
        var row = Object.assign({ id: uuid(), dibuat_oleh: USER.email, dibuat: t, diperbarui: t, diperbarui_oleh: USER.email }, ringkas(ml));
        d.ml.push(row); tulis(d); return P(JSON.parse(JSON.stringify(row)));
      },
      simpan: function (ml) {
        var d = db(), m = d.ml.find(function (x) { return x.id === ml.id; });
        if (!m) return Promise.reject(new Error('ML tidak ditemukan'));
        if (m.diperbarui !== ml.diperbarui) { var e = new Error('KONFLIK'); e.konflik = true; return Promise.reject(e); }
        Object.assign(m, ringkas(ml), { diperbarui: now(), diperbarui_oleh: USER.email });
        tulis(d); return P({ diperbarui: m.diperbarui, diperbarui_oleh: m.diperbarui_oleh });
      },
      hapus: function (id) { var d = db(); d.ml = d.ml.filter(function (x) { return x.id !== id; }); tulis(d); return P(); },
      anggota: function () { return P([{ email: USER.email, nama: 'Mode demo', peran: 'admin' }]); },
      simpanAnggota: function () { return Promise.reject(new Error('Pengelolaan anggota hanya tersedia di mode cloud.')); },
      hapusAnggota: function () { return Promise.reject(new Error('Pengelolaan anggota hanya tersedia di mode cloud.')); },
      log: function () { return P([]); }
    };
  }

  var cloudSiap = C.SUPABASE_URL && C.SUPABASE_ANON_KEY;
  if (cloudSiap && !window.supabase) {
    window.MLStore = { gagal: 'Pustaka Supabase tidak termuat. Periksa koneksi internet lalu muat ulang halaman.' };
  } else {
    window.MLStore = cloudSiap ? Cloud() : Demo();
  }
})();
