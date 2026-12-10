-- Migrasi 23: pendaftaran tutup otomatis + batas revisi data.
-- Arahan Kemendes (10 Des 2026): pendaftaran ditutup 10 Des 2026 pukul 23.59 WIB; tim yang sudah terdaftar
-- masih boleh memperbaiki data sampai 15 Des 2026 pukul 23.59 WIB.
-- tutup_pada  : sejak waktu ini database menolak pendaftaran baru (PENDAFTARAN_TUTUP), walau pendaftaran_buka masih true.
--               Admin (tednas_is_admin) tetap bisa menambah tim bila panitia mengizinkan.
-- ubah_sampai : batas perbaikan data lewat tautan ubah data. Di migrasi ini hanya disimpan & ditampilkan;
--               penjaga di tednas_ubah_tim menyusul (migrasi 24) sebelum 15 Des.
-- Kosongkan (null) = tanpa batas. Idempoten.
-- 11 Des 2026 00.14 WIB (user): pendaftaran DIPERPANJANG sampai 11 Des 00.59 WIB → produksi tutup_pada = 2026-12-11 01:00+07
-- (UPDATE langsung). Jangan jalankan ulang migrasi ini di produksi tanpa menyesuaikan nilai di bawah.

alter table public.tednas_pengaturan
  add column if not exists tutup_pada timestamptz,
  add column if not exists ubah_sampai timestamptz;

update public.tednas_pengaturan
   set tutup_pada = '2026-12-11 00:00:00+07', ubah_sampai = '2026-12-16 00:00:00+07', updated_at = now()
 where id = 1;

create or replace function public.tednas_cek_jadwal_buka()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.tednas_pengaturan where id = 1 and buka_mulai is not null and now() < buka_mulai) then
    raise exception 'PENDAFTARAN_BELUM_DIBUKA';
  end if;
  if exists (select 1 from public.tednas_pengaturan where id = 1 and tutup_pada is not null and now() >= tutup_pada)
     and not public.tednas_is_admin() then
    raise exception 'PENDAFTARAN_TUTUP';
  end if;
  return new;
end $$;
