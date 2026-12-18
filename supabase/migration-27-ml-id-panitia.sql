-- Migrasi 27: ID AKUN MOBILE LEGENDS PENGGANTI, DICATAT PANITIA. Arahan user 18 Des 2026: pemain yang pindah akun ML (akun
-- lamanya tidak bisa dibuka) melapor ke panitia, dan ID barunya dicatat. Peserta TIDAK mengisinya sendiri: halaman
-- esportsdesa.id/ubah tetap hanya nomor kapten + nickname (migrasi 26).
--
--  * tednas_pemain.ml_id — "ID (server)", mis. "123456789 (1234)". Kosong = bacaan AI dari screenshot profil ML saat daftar.
--    Bacaan AI itu tidak diubah: tetap jadi catatan isi berkas asli.
--  * tednas_mzone_tim memakai ml_id lebih dulu, jadi ID MLBB di roster MZone ikut berganti lewat sinkron berkala (10 menit).
--  * Bukan bagian sidik AI (tednas_ai_sidik memakai daftar kolom tetap), jadi status tim tidak berubah.
--  * Panitia mencatat perubahan di tednas_ubah2_jejak dengan apa = 'ml_id <urutan>'.
-- Aman dijalankan ulang.

alter table public.tednas_pemain add column if not exists ml_id text;
do $$ begin
  alter table public.tednas_pemain add constraint tednas_pemain_ml_id_cek
    check (ml_id is null or ml_id ~ '^[0-9]{5,12} \([0-9]{1,6}\)$');
exception when duplicate_object then null; end $$;

/* ── MZone: ID dari panitia lebih dulu, lalu bacaan AI (isi lain = migrasi 26) ─── */
create or replace function public.tednas_mzone_tim(p_kunci text, p_dari text default '', p_batas int default 100)
returns json language plpgsql stable security definer set search_path = public as $$
declare v_batas int := least(greatest(coalesce(p_batas, 100), 1), 500);
begin
  if not public.tednas_kunci_jalur_sah('mzone', p_kunci) then raise exception 'KUNCI_SALAH'; end if;
  return (
    with hal as (
      select t.* from public.tednas_tim t where t.kode > coalesce(p_dari, '') order by t.kode limit v_batas)
    select json_build_object(
      'total', (select count(*) from public.tednas_tim),
      'berikut', case when (select count(*) from hal) = v_batas then (select max(kode) from hal) end,
      'tim', coalesce((select json_agg(json_build_object(
          'id', h.id, 'kode', h.kode, 'nama_tim', h.nama_tim, 'status', h.status, 'created_at', h.created_at,
          'prov_kode', h.prov_kode, 'provinsi', h.provinsi, 'kab_kode', h.kab_kode, 'kabupaten', h.kabupaten,
          'kecamatan', h.kecamatan, 'desa_kode', h.desa_kode, 'desa', h.desa,
          'nama_kapten', h.nama_kapten, 'wa_kapten', h.wa_kapten,
          'komunitas', (select json_build_object('id', k.id, 'nama', k.nama) from public.tednas_komunitas k where k.id = h.komunitas_id),
          'ai_selesai', a.tim_id is not null and a.sidik = public.tednas_ai_sidik(h.id) and a.akhir <> 'galat',
          'pemain', (select json_agg(json_build_object(
              'urutan', p.urutan, 'nama', p.nama,
              'ml', public.tednas_ml_pecah(coalesce(p.ml_id, r.d->>'ml')),
              'ml_nick', coalesce(p.ml_nick, nullif(r.d->>'ml_nick', ''))) order by p.urutan)
            from public.tednas_pemain p
            left join lateral (
              select x->'data' as d from jsonb_array_elements(coalesce(a.rincian->'pemain', '[]'::jsonb)) x
              where (x->>'u')::int = p.urutan limit 1) r on true
            where p.tim_id = h.id)
        ) order by h.kode)
        from hal h left join public.tednas_ai a on a.tim_id = h.id), '[]'::json)));
end $$;
