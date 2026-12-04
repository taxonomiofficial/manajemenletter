-- =====================================================================
-- Skema database Management Letter Otomatis (Supabase / PostgreSQL)
-- Jalankan SEKALI di Supabase: SQL Editor -> New query -> tempel -> Run.
-- =====================================================================
-- Prinsip keamanan:
--   * Hanya email yang terdaftar di tabel ANGGOTA yang bisa melihat data,
--     walaupun seseorang berhasil membuat akun login.
--   * Peran: admin (kelola anggota, hapus ML apa pun, lihat log),
--            editor (buat & ubah ML, hapus ML buatannya sendiri),
--            pembaca (hanya melihat & mengunduh Word).
--   * Semua aturan ditegakkan oleh database (Row Level Security),
--     bukan oleh tampilan aplikasi, sehingga tidak bisa diakali dari browser.
--   * Setiap pembuatan, perubahan, dan penghapusan ML tercatat di LOG_AKTIVITAS.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Tabel ----------
create table if not exists public.anggota (
  email   text primary key check (email = lower(email)),
  nama    text,
  peran   text not null default 'editor' check (peran in ('admin', 'editor', 'pembaca')),
  dibuat  timestamptz not null default now()
);

create table if not exists public.ml (
  id                 uuid primary key default gen_random_uuid(),
  judul              text not null check (length(judul) between 1 and 200),
  klien              text,
  periode_pembanding text,
  periode_berjalan   text,
  data               jsonb not null default '{}'::jsonb,
  dibuat_oleh        text not null default lower(coalesce(auth.jwt() ->> 'email', '')),
  dibuat             timestamptz not null default now(),
  diperbarui_oleh    text,
  diperbarui         timestamptz not null default now()
);
create index if not exists ml_diperbarui_idx on public.ml (diperbarui desc);

create table if not exists public.log_aktivitas (
  id     bigserial primary key,
  waktu  timestamptz not null default now(),
  email  text,
  aksi   text not null,
  ml_id  uuid,
  judul  text
);

-- ---------- Fungsi bantu: peran pengguna yang sedang login ----------
create or replace function public.peran_saya()
returns text
language sql stable security definer
set search_path = public
as $$
  select peran from public.anggota
  where email = lower(coalesce(auth.jwt() ->> 'email', ''))
$$;
revoke all on function public.peran_saya() from public, anon;
grant execute on function public.peran_saya() to authenticated;

-- ---------- Trigger: cap waktu & pencatat perubahan ----------
create or replace function public.ml_sebelum_ubah()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.diperbarui := now();
  new.diperbarui_oleh := lower(coalesce(auth.jwt() ->> 'email', ''));
  if tg_op = 'UPDATE' then
    new.dibuat_oleh := old.dibuat_oleh;   -- pembuat tidak boleh diganti
    new.dibuat := old.dibuat;
  end if;
  return new;
end $$;

create or replace function public.ml_catat_log()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.log_aktivitas (email, aksi, ml_id, judul)
  values (
    lower(coalesce(auth.jwt() ->> 'email', '')),
    case tg_op when 'INSERT' then 'buat' when 'UPDATE' then 'ubah' else 'hapus' end,
    coalesce(new.id, old.id),
    coalesce(new.judul, old.judul)
  );
  return null;
end $$;

-- Fungsi trigger tidak boleh dipanggil langsung lewat API
revoke execute on function public.ml_catat_log() from public, anon, authenticated;
revoke execute on function public.ml_sebelum_ubah() from public, anon, authenticated;

drop trigger if exists ml_sebelum_ubah on public.ml;
create trigger ml_sebelum_ubah before insert or update on public.ml
  for each row execute function public.ml_sebelum_ubah();

drop trigger if exists ml_catat_log on public.ml;
create trigger ml_catat_log after insert or update or delete on public.ml
  for each row execute function public.ml_catat_log();

-- ---------- Row Level Security ----------
alter table public.anggota       enable row level security;
alter table public.ml            enable row level security;
alter table public.log_aktivitas enable row level security;

-- Project Supabase baru tidak otomatis memberi izin tabel ke pengguna login,
-- jadi izin diberikan eksplisit. Baris mana yang boleh dilihat tetap diatur RLS di bawah.
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.anggota, public.ml to authenticated;
grant select on public.log_aktivitas to authenticated;
revoke all on public.anggota, public.ml, public.log_aktivitas from anon;
revoke all on sequence public.log_aktivitas_id_seq from anon;

drop policy if exists anggota_lihat on public.anggota;
create policy anggota_lihat on public.anggota for select to authenticated
  using (public.peran_saya() is not null);

drop policy if exists anggota_kelola on public.anggota;
create policy anggota_kelola on public.anggota for all to authenticated
  using (public.peran_saya() = 'admin') with check (public.peran_saya() = 'admin');

drop policy if exists ml_lihat on public.ml;
create policy ml_lihat on public.ml for select to authenticated
  using (public.peran_saya() is not null);

drop policy if exists ml_buat on public.ml;
create policy ml_buat on public.ml for insert to authenticated
  with check (public.peran_saya() in ('admin', 'editor'));

drop policy if exists ml_ubah on public.ml;
create policy ml_ubah on public.ml for update to authenticated
  using (public.peran_saya() in ('admin', 'editor'))
  with check (public.peran_saya() in ('admin', 'editor'));

drop policy if exists ml_hapus on public.ml;
create policy ml_hapus on public.ml for delete to authenticated
  using (
    public.peran_saya() = 'admin'
    or (public.peran_saya() = 'editor' and dibuat_oleh = lower(coalesce(auth.jwt() ->> 'email', '')))
  );

drop policy if exists log_lihat on public.log_aktivitas;
create policy log_lihat on public.log_aktivitas for select to authenticated
  using (public.peran_saya() = 'admin');
-- Tidak ada kebijakan insert/update/delete untuk log: hanya trigger yang bisa menulis,
-- dan log tidak bisa diubah atau dihapus dari aplikasi.

-- =====================================================================
-- LANGKAH TERAKHIR: daftarkan diri Anda sebagai admin (ganti emailnya).
-- =====================================================================
-- Contoh (hapus tanda -- di depan dan GANTI emailnya dengan email Anda sebelum dijalankan):
-- insert into public.anggota (email, nama, peran) values ('ganti-dengan-email-anda@gmail.com', 'Nama Anda', 'admin');
