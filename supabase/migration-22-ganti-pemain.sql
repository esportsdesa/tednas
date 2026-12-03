-- Migrasi 22 (3 Des 2026): GANTI PEMAIN, juga setelah tim terverifikasi (user: "kadang ada juga yang mau ganti player
-- padahal timnya sudah terverifikasi, buatin fiturnya"). Jalankan SETELAH migrasi 21. Idempoten.
--  - tednas_ubah_tim menerima {"urutan":u,"ganti":true,"nama","dokumen_jenis","wa","dokumen_path","profil_ml_path",
--    "follow_esports_path","follow_ppdt_path"[,"izin_path"]}: pemain urutan u (1–7) keluar, orang lain masuk di slot yang
--    sama. Semua isian & 4 berkas wajib baru; surat izin pemain lama dilepas; kunci ganda pemain lama dihapus.
--  - Tiap penggantian dicatat di tednas_ganti_pemain (hanya admin yang bisa membaca; ditulis hanya lewat fungsi ini).
--  - Tim terverifikasi yang mengganti pemain kembali MENUNGGU (status_oleh = 'ai') sampai agen AI memeriksa pemain
--    pengganti: semua sesuai → terverifikasi lagi otomatis; ada catatan → kapten dikabari seperti biasa. Berlaku juga untuk
--    tim yang dulu diverifikasi admin, karena pemain pengganti belum pernah dicek.
--  Selain itu tednas_ubah_tim sama persis dengan migrasi 21.

create table if not exists public.tednas_ganti_pemain (
  id bigserial primary key,
  tim_id uuid not null references public.tednas_tim(id) on delete cascade,
  urutan int not null check (urutan between 1 and 7),
  nama_lama text not null,
  nama_baru text not null,
  status_sebelum text,
  status_oleh_sebelum text,
  pada timestamptz not null default now()
);
create index if not exists tednas_ganti_pemain_tim on public.tednas_ganti_pemain (tim_id, pada);
alter table public.tednas_ganti_pemain enable row level security;
revoke all on public.tednas_ganti_pemain from anon, authenticated;
grant select on public.tednas_ganti_pemain to authenticated;
drop policy if exists ganti_admin_baca on public.tednas_ganti_pemain;
create policy ganti_admin_baca on public.tednas_ganti_pemain for select to authenticated using (public.tednas_is_admin());

create or replace function public.tednas_ubah_tim(p_kode text, p_token text, p_pemain jsonb, p_tim jsonb default null)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare
  v_tim uuid := public.tednas_perbaiki_tim(p_kode, p_token);
  v_t jsonb := coalesce(p_tim, '{}'::jsonb);
  v_p jsonb; v_u int; v_kolom text; v_path text; v_nama text; v_wa text; v_wap text;
  v_baru text[] := '{}';
  v_ubah int := 0; v_baris int := 0;
  v_dok text; v_ml text; v_ig1 text; v_ig2 text; v_izin text;
  v_versi smallint;
  v_status text; v_lama text; v_ganti int := 0;
  v_pesan constant jsonb := '{"dokumen_path":"DOKUMEN_TIDAK_ADA","profil_ml_path":"PROFIL_ML_TIDAK_ADA",
    "follow_esports_path":"FOLLOW_TIDAK_ADA","follow_ppdt_path":"FOLLOW_TIDAK_ADA","izin_path":"IZIN_TIDAK_ADA"}';
begin
  select form_versi, status into v_versi, v_status from public.tednas_tim where id = v_tim for update;
  if p_pemain is null then p_pemain := '[]'::jsonb; end if;
  if jsonb_typeof(p_pemain) is distinct from 'array' or jsonb_array_length(p_pemain) > 7
     or jsonb_typeof(v_t) is distinct from 'object' or (jsonb_array_length(p_pemain) = 0 and v_t = '{}'::jsonb) then
    raise exception 'ISIAN_TIDAK_SAH';
  end if;

  -- ── data tim ──
  if v_t ? 'nama_tim' then
    v_nama := trim(coalesce(v_t->>'nama_tim', ''));
    if char_length(v_nama) not between 2 and 60 then raise exception 'NAMA_TIM_TIDAK_VALID'; end if;
    update public.tednas_tim set nama_tim = v_nama where id = v_tim and nama_tim is distinct from v_nama;
    v_ubah := v_ubah + (case when found then 1 else 0 end);
  end if;
  if v_t ? 'wa' then
    v_wa := public.tednas_wa_bersih(v_t->>'wa');
    if v_wa is null or v_wa = 'X' then raise exception 'WA_TIDAK_VALID'; end if;
    if exists (select 1 from public.tednas_tim where wa_kapten = v_wa and id <> v_tim) then raise exception 'WA_SUDAH_ADA'; end if;
    update public.tednas_tim set wa_kapten = v_wa where id = v_tim and wa_kapten is distinct from v_wa;
    v_ubah := v_ubah + (case when found then 1 else 0 end);
  end if;
  if v_t ? 'desa_kode' then
    if coalesce(v_t->>'prov_kode', '') !~ '^[0-9]{2}$' or coalesce(v_t->>'kab_kode', '') !~ '^[0-9]{2}\.[0-9]{2}$'
       or coalesce(v_t->>'desa_kode', '') !~ '^[0-9]{2}\.[0-9]{2}\.[0-9]{2}\.[0-9]{4}$'
       or left(v_t->>'desa_kode', 5) <> v_t->>'kab_kode' or left(v_t->>'kab_kode', 2) <> v_t->>'prov_kode'
       or char_length(trim(coalesce(v_t->>'provinsi', ''))) < 2 or char_length(trim(coalesce(v_t->>'kabupaten', ''))) < 2
       or char_length(trim(coalesce(v_t->>'kecamatan', ''))) < 2 or char_length(trim(coalesce(v_t->>'desa', ''))) < 2 then
      raise exception 'WILAYAH_TIDAK_VALID';
    end if;
    update public.tednas_tim set prov_kode = v_t->>'prov_kode', provinsi = trim(v_t->>'provinsi'), kab_kode = v_t->>'kab_kode',
        kabupaten = trim(v_t->>'kabupaten'), kecamatan = trim(v_t->>'kecamatan'), desa_kode = v_t->>'desa_kode', desa = trim(v_t->>'desa')
      where id = v_tim and (prov_kode, kab_kode, kecamatan, desa_kode, desa) is distinct from
        (v_t->>'prov_kode', v_t->>'kab_kode', trim(v_t->>'kecamatan'), v_t->>'desa_kode', trim(v_t->>'desa'));
    v_ubah := v_ubah + (case when found then 1 else 0 end);
  end if;
  if nullif(v_t->>'twibbon_path', '') is not null then
    v_path := public.tednas_berkas_sah(v_t->>'twibbon_path', false);
    if v_path is null or v_path !~ '^gdrive/' then raise exception 'TWIBBON_TIDAK_ADA'; end if;
    v_baru := v_baru || v_path;
    update public.tednas_tim set twibbon_path = v_path where id = v_tim and twibbon_path is distinct from v_path;
    v_ubah := v_ubah + (case when found then 1 else 0 end);
  end if;

  -- ── pemain ──
  for v_p in select * from jsonb_array_elements(p_pemain) loop
    v_u := case when coalesce(v_p->>'urutan', '') ~ '^[1-7]$' then (v_p->>'urutan')::int end;
    if v_u is null then raise exception 'PEMAIN_TIDAK_ADA'; end if;

    -- Ganti pemain (migrasi 22): orang lain menggantikan pemain di urutan ini (inti maupun cadangan). Isian & 4 berkas wajib
    -- baru semua, seperti cadangan baru: tidak ada nama baru dengan kartu identitas pemain lama. Surat izin lama dilepas.
    if coalesce((v_p->>'ganti')::boolean, false) then
      select nama into v_lama from public.tednas_pemain where tim_id = v_tim and urutan = v_u;
      if not found then raise exception 'PEMAIN_TIDAK_ADA'; end if;
      v_nama := trim(coalesce(v_p->>'nama', ''));
      if char_length(v_nama) not between 2 and 80 then raise exception 'PEMAIN_TIDAK_LENGKAP'; end if;
      if not public.tednas_jenis_dok_sah(v_p->>'dokumen_jenis') then raise exception 'DOKUMEN_TIDAK_ADA'; end if;
      v_wap := null;
      if v_u > 1 then -- pemain 1 = nomor kapten di data tim
        v_wap := public.tednas_wa_bersih(v_p->>'wa');
        if v_wap = 'X' or (v_wap is null and v_versi >= 2) then raise exception 'WA_PEMAIN_TIDAK_VALID'; end if;
      end if;
      v_dok := public.tednas_berkas_sah(v_p->>'dokumen_path', true);
      if v_dok is null or v_dok !~ '^gdrive/' then raise exception 'DOKUMEN_TIDAK_ADA'; end if;
      v_ml := public.tednas_berkas_sah(v_p->>'profil_ml_path', false);
      if v_ml is null or v_ml !~ '^gdrive/' then raise exception 'PROFIL_ML_TIDAK_ADA'; end if;
      v_ig1 := public.tednas_berkas_sah(v_p->>'follow_esports_path', false);
      v_ig2 := public.tednas_berkas_sah(v_p->>'follow_ppdt_path', false);
      if v_ig1 is null or v_ig2 is null or v_ig1 !~ '^gdrive/' or v_ig2 !~ '^gdrive/' then raise exception 'FOLLOW_TIDAK_ADA'; end if;
      v_izin := null;
      if nullif(v_p->>'izin_path', '') is not null then
        v_izin := public.tednas_berkas_sah(v_p->>'izin_path', true);
        if v_izin is null or v_izin !~ '^gdrive/' then raise exception 'IZIN_TIDAK_ADA'; end if;
      end if;
      update public.tednas_pemain set nama = v_nama, dokumen_jenis = v_p->>'dokumen_jenis', wa = case when v_u > 1 then v_wap else wa end,
          dokumen_path = v_dok, profil_ml_path = v_ml, follow_esports_path = v_ig1, follow_ppdt_path = v_ig2, izin_path = v_izin
        where tim_id = v_tim and urutan = v_u;
      if v_u = 1 then update public.tednas_tim set nama_kapten = v_nama where id = v_tim; end if;
      -- Kunci ganda (NIK/ID ML) pemain lama dilepas sekarang: pemain yang keluar bisa langsung didaftarkan tim lain tanpa
      -- tertahan "pemain ada di tim lain". Kunci pemain pengganti ditulis agen AI saat memeriksa ulang.
      delete from public.tednas_ai_kunci where tim_id = v_tim and u = v_u;
      insert into public.tednas_ganti_pemain (tim_id, urutan, nama_lama, nama_baru, status_sebelum, status_oleh_sebelum)
        select v_tim, v_u, v_lama, v_nama, t.status, t.status_oleh from public.tednas_tim t where t.id = v_tim;
      v_baru := v_baru || v_dok || v_ml || v_ig1 || v_ig2;
      if v_izin is not null then v_baru := v_baru || v_izin; end if;
      v_ubah := v_ubah + 1; v_ganti := v_ganti + 1;
      continue;
    end if;

    if coalesce((v_p->>'hapus')::boolean, false) then
      if v_u < 6 then raise exception 'HANYA_CADANGAN'; end if;
      delete from public.tednas_pemain where tim_id = v_tim and urutan = v_u;
      if not found then raise exception 'PEMAIN_TIDAK_ADA'; end if;
      v_ubah := v_ubah + 1; v_baris := v_baris + 1;
      continue;
    end if;

    if coalesce((v_p->>'baru')::boolean, false) then
      if v_u < 6 then raise exception 'HANYA_CADANGAN'; end if;
      if exists (select 1 from public.tednas_pemain where tim_id = v_tim and urutan = v_u) then raise exception 'CADANGAN_SUDAH_ADA'; end if;
      v_nama := trim(coalesce(v_p->>'nama', ''));
      if char_length(v_nama) not between 2 and 80 then raise exception 'PEMAIN_TIDAK_LENGKAP'; end if;
      if not public.tednas_jenis_dok_sah(v_p->>'dokumen_jenis') then raise exception 'DOKUMEN_TIDAK_ADA'; end if;
      v_wap := public.tednas_wa_bersih(v_p->>'wa');
      if v_wap = 'X' or (v_wap is null and v_versi >= 2) then raise exception 'WA_PEMAIN_TIDAK_VALID'; end if;
      v_dok := public.tednas_berkas_sah(v_p->>'dokumen_path', true);
      if v_dok is null or v_dok !~ '^gdrive/' then raise exception 'DOKUMEN_TIDAK_ADA'; end if;
      v_ml := public.tednas_berkas_sah(v_p->>'profil_ml_path', false);
      if v_ml is null or v_ml !~ '^gdrive/' then raise exception 'PROFIL_ML_TIDAK_ADA'; end if;
      v_ig1 := public.tednas_berkas_sah(v_p->>'follow_esports_path', false);
      v_ig2 := public.tednas_berkas_sah(v_p->>'follow_ppdt_path', false);
      if v_ig1 is null or v_ig2 is null or v_ig1 !~ '^gdrive/' or v_ig2 !~ '^gdrive/' then raise exception 'FOLLOW_TIDAK_ADA'; end if;
      v_izin := null;
      if nullif(v_p->>'izin_path', '') is not null then
        v_izin := public.tednas_berkas_sah(v_p->>'izin_path', true);
        if v_izin is null or v_izin !~ '^gdrive/' then raise exception 'IZIN_TIDAK_ADA'; end if;
      end if;
      insert into public.tednas_pemain (tim_id, urutan, nama, dokumen_jenis, wa, dokumen_path, profil_ml_path, follow_esports_path, follow_ppdt_path, izin_path)
        values (v_tim, v_u, v_nama, v_p->>'dokumen_jenis', v_wap, v_dok, v_ml, v_ig1, v_ig2, v_izin);
      v_baru := v_baru || v_dok || v_ml || v_ig1 || v_ig2;
      if v_izin is not null then v_baru := v_baru || v_izin; end if;
      v_ubah := v_ubah + 1; v_baris := v_baris + 1;
      continue;
    end if;

    if not exists (select 1 from public.tednas_pemain where tim_id = v_tim and urutan = v_u) then raise exception 'PEMAIN_TIDAK_ADA'; end if;
    if v_p ? 'nama' then
      v_nama := trim(coalesce(v_p->>'nama', ''));
      if char_length(v_nama) not between 2 and 80 then raise exception 'PEMAIN_TIDAK_LENGKAP'; end if;
      update public.tednas_pemain set nama = v_nama where tim_id = v_tim and urutan = v_u and nama is distinct from v_nama;
      v_ubah := v_ubah + (case when found then 1 else 0 end);
      if v_u = 1 then update public.tednas_tim set nama_kapten = v_nama where id = v_tim and nama_kapten is distinct from v_nama; end if;
    end if;
    -- Nomor WA pemain 2–7 (pemain 1 = nomor kapten di data tim; isian wa pemain 1 diabaikan).
    if v_p ? 'wa' and v_u > 1 then
      v_wap := public.tednas_wa_bersih(v_p->>'wa');
      if v_wap = 'X' or (v_wap is null and v_versi >= 2) then raise exception 'WA_PEMAIN_TIDAK_VALID'; end if;
      update public.tednas_pemain set wa = v_wap where tim_id = v_tim and urutan = v_u and wa is distinct from v_wap;
      v_ubah := v_ubah + (case when found then 1 else 0 end);
    end if;
    if v_p ? 'dokumen_jenis' then
      if not public.tednas_jenis_dok_sah(v_p->>'dokumen_jenis') then raise exception 'DOKUMEN_TIDAK_ADA'; end if;
      update public.tednas_pemain set dokumen_jenis = v_p->>'dokumen_jenis'
        where tim_id = v_tim and urutan = v_u and dokumen_jenis is distinct from v_p->>'dokumen_jenis';
      v_ubah := v_ubah + (case when found then 1 else 0 end);
    end if;
    foreach v_kolom in array array['dokumen_path','profil_ml_path','follow_esports_path','follow_ppdt_path','izin_path'] loop
      continue when nullif(v_p->>v_kolom, '') is null;
      v_path := public.tednas_berkas_sah(v_p->>v_kolom, v_kolom in ('dokumen_path','izin_path'));
      if v_path is null or v_path !~ '^gdrive/' then raise exception '%', v_pesan->>v_kolom; end if;
      v_baru := v_baru || v_path;
      execute format('update public.tednas_pemain set %I = $1 where tim_id = $2 and urutan = $3', v_kolom) using v_path, v_tim, v_u;
      v_ubah := v_ubah + 1;
    end loop;
  end loop;

  -- Dua slot cadangan (migrasi 21): nomor dirapatkan — cadangan 1 dihapus sementara cadangan 2 ada, atau cadangan baru
  -- dikirim ke slot 7 padahal slot 6 kosong → pemain urutan 7 pindah ke 6.
  if not exists (select 1 from public.tednas_pemain where tim_id = v_tim and urutan = 6) then
    update public.tednas_pemain set urutan = 6 where tim_id = v_tim and urutan = 7;
    if found then v_baris := v_baris + 1; end if;
  end if;

  -- Satu berkas hanya boleh dipakai sekali di seluruh pendaftaran (berkas pemain + bukti twibbon tim).
  if exists (select 1 from unnest(v_baru) b
             where (select count(*) from public.tednas_pemain x
                    cross join lateral (values (x.dokumen_path), (x.profil_ml_path), (x.follow_esports_path),
                                               (x.follow_ppdt_path), (x.izin_path)) v(p)
                    where v.p = b)
                 + (select count(*) from public.tednas_tim x where x.twibbon_path = b) > 1) then
    raise exception 'DOKUMEN_TIDAK_ADA';
  end if;

  -- Tim TERVERIFIKASI yang mengganti pemain kembali Menunggu: pemain pengganti belum dicek siapa pun. Diubah sebagai
  -- keputusan sistem (status_oleh = 'ai'), jadi agen AI boleh memverifikasinya lagi otomatis bila semua berkas sesuai.
  if v_ganti > 0 and v_status = 'terverifikasi' then
    perform set_config('tednas.agen', '1', true);
    update public.tednas_tim set status = 'menunggu' where id = v_tim;
    perform set_config('tednas.agen', '', true);
  end if;

  if v_ubah > 0 then
    -- Pemicu Drive hanya menangkap UPDATE pemain: tambah/hapus cadangan menaikkan versi sendiri supaya Sheet ikut berubah.
    update public.tednas_tim set perbaiki_pada = now(), drive_rapi = 0, drive_versi = drive_versi + (case when v_baris > 0 then 1 else 0 end)
      where id = v_tim;
  end if;
  return json_build_object('ok', true, 'diubah', v_ubah, 'diganti', v_ganti);
exception
  when unique_violation then raise exception 'DOKUMEN_TIDAK_ADA';
  when check_violation then
    if sqlerrm like '%wa_cek%' then raise exception 'WA_PEMAIN_TIDAK_VALID'; end if;
    if sqlerrm like '%dokumen_jenis%' then raise exception 'DOKUMEN_TIDAK_ADA'; end if;
    raise exception 'WILAYAH_TIDAK_VALID';
end $$;
