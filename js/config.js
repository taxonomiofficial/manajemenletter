/*
 * PENGATURAN KONEKSI
 * ------------------
 * Isi dua nilai di bawah dari Supabase: Project Settings -> API.
 *   - SUPABASE_URL      : "Project URL", contoh https://abcdefgh.supabase.co
 *   - SUPABASE_ANON_KEY : kunci "anon public"
 *
 * Kunci "anon public" MEMANG dirancang untuk diletakkan di aplikasi web dan aman
 * dipublikasikan: tanpa login dan tanpa terdaftar di tabel anggota, kunci ini tidak
 * bisa membaca data apa pun (dijaga Row Level Security di database).
 * JANGAN PERNAH menaruh kunci "service_role" di sini.
 *
 * Jika dibiarkan kosong, aplikasi berjalan dalam MODE DEMO: data hanya tersimpan
 * di browser ini dan tidak ada login. Jangan gunakan mode demo untuk data klien.
 */
window.ML_CONFIG = {
  SUPABASE_URL: '',
  SUPABASE_ANON_KEY: '',
  // Keluar otomatis setelah tidak ada aktivitas selama (menit):
  BATAS_DIAM_MENIT: 30
};
