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
  SUPABASE_URL: 'https://xudcedzjlbchlywtdeip.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inh1ZGNlZHpqbGJjaGx5d3RkZWlwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYzMjgxNDAsImV4cCI6MjExMTkwNDE0MH0.DHWchfbIhPDOIgN7jpGzXGRpF8Cc3XTcZfCqGEih9ZA',
  // Keluar otomatis setelah tidak ada aktivitas selama (menit):
  BATAS_DIAM_MENIT: 30
};
