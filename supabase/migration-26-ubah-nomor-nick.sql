-- Migrasi 26: SESUDAH MASA PERBAIKAN, PESERTA MASIH BISA MENGUBAH DUA HAL SENDIRI — nomor WhatsApp kapten dan nickname
-- Mobile Legends tiap pemain. Arahan user 17 Des 2026 malam: "maksudnya si peserta yang mau edit data. tapi yang dibuka
-- akses untuk ganti data nomor kapten sama nick aja, lainnya gabisa". Halaman: esportsdesa.id/ubah.
--
--  * tednas_pemain.ml_nick — nickname isian peserta. Kosong = bacaan AI dari screenshot profil ML (seperti sebelumnya).
--    tednas_mzone_tim memakai isian ini lebih dulu, jadi roster MZone (dan AI wasit yang mencocokkan nickname di
--    screenshot hasil) ikut berubah lewat sinkron berkala MZone (10 menit).
--  * tednas_ubah2_masuk(kode, wa) — anon. Kode tim + nomor WA kapten ATAU nomor WA pemain lain yang terdaftar di tim itu
--    (kapten yang salah mengisi nomornya masuk lewat nomor rekan setimnya). Cocok → token tautan ubah data tim itu (sama
--    dengan tautan dari panitia). Tidak cocok → dicatat; 10 kali salah per kode tim dalam 1 jam → TERLALU_SERING.
--    Galat dikembalikan sebagai JSON {galat}, bukan exception, supaya catatan salah tidak ikut dibatalkan.
--  * tednas_ubah2_lihat(kode, token) — nomor kapten + nama & nickname tiap pemain (nama hanya dibaca).
--  * tednas_ubah2_simpan(kode, token, p_wa, p_nick) — HANYA dua hal itu, tanpa batas ubah_sampai. Keduanya bukan bagian
--    sidik AI, jadi status tim tidak berubah. Tiap perubahan dicatat di tednas_ubah2_jejak (hanya admin yang membaca).
-- Aman dijalankan ulang.

alter table public.tednas_pemain add column if not exists ml_nick text;
do $$ begin
  alter table public.tednas_pemain add constraint tednas_pemain_ml_nick_cek
    check (ml_nick is null or char_length(ml_nick) between 1 and 30);
exception when duplicate_object then null; end $$;

create table if not exists public.tednas_ubah2_gagal (
  id bigserial primary key,
  kode text not null,
  pada timestamptz not null default now()
);
create index if not exists tednas_ubah2_gagal_kode on public.tednas_ubah2_gagal (kode, pada);
alter table public.tednas_ubah2_gagal enable row level security;
revoke all on public.tednas_ubah2_gagal from anon, authenticated;

create table if not exists public.tednas_ubah2_jejak (
  id bigserial primary key,
  tim_id uuid not null references public.tednas_tim(id) on delete cascade,
  apa text not null,      -- 'wa_kapten' | 'nick <urutan>'
  lama text,
  baru text,
  pada timestamptz not null default now()
);
create index if not exists tednas_ubah2_jejak_tim on public.tednas_ubah2_jejak (tim_id, pada);
alter table public.tednas_ubah2_jejak enable row level security;
revoke all on public.tednas_ubah2_jejak from anon, authenticated;
grant select on public.tednas_ubah2_jejak to authenticated;
drop policy if exists ubah2_jejak_admin on public.tednas_ubah2_jejak;
create policy ubah2_jejak_admin on public.tednas_ubah2_jejak for select to authenticated using (public.tednas_is_admin());

/* ── masuk: kode tim + nomor WA kapten / pemain ─────────────────────────── */
create or replace function public.tednas_ubah2_masuk(p_kode text, p_wa text)
returns json language plpgsql volatile security definer set search_path = public as $$
declare
  v_kode text := upper(trim(coalesce(p_kode, '')));
  v_angka text := regexp_replace(coalesce(p_kode, ''), '[^0-9]', '', 'g');
  v_wa text := public.tednas_wa_bersih(p_wa);
  v_tim uuid;
begin
  -- "TED-00391", "ted00391", "391" → TED-00391
  if v_kode !~ '^TED-[0-9]{5}$' and v_angka ~ '^[0-9]{1,5}$' then v_kode := 'TED-' || lpad(v_angka, 5, '0'); end if;
  if v_kode !~ '^TED-[0-9]{5}$' then return json_build_object('galat', 'KODE_TIDAK_VALID'); end if;
  if v_wa is null or v_wa = 'X' then return json_build_object('galat', 'WA_TIDAK_VALID'); end if;
  if (select count(*) from public.tednas_ubah2_gagal where kode = v_kode and pada > now() - interval '1 hour') >= 10 then
    return json_build_object('galat', 'TERLALU_SERING');
  end if;
  select t.id into v_tim from public.tednas_tim t
    where t.kode = v_kode
      and (t.wa_kapten = v_wa or exists (select 1 from public.tednas_pemain p where p.tim_id = t.id and p.wa = v_wa));
  if v_tim is null then
    insert into public.tednas_ubah2_gagal (kode) values (v_kode);
    delete from public.tednas_ubah2_gagal where pada < now() - interval '1 day';
    return json_build_object('galat', 'NOMOR_TIDAK_COCOK');
  end if;
  return json_build_object('kode', v_kode, 'token', public.tednas_perbaiki_token(v_tim));
end $$;

/* ── lihat ───────────────────────────────────────────────────────────── */
create or replace function public.tednas_ubah2_lihat(p_kode text, p_token text)
returns json language plpgsql stable security definer set search_path = public as $$
declare v_tim uuid := public.tednas_perbaiki_tim(p_kode, p_token);
begin
  return (select json_build_object(
      'kode', t.kode, 'nama_tim', t.nama_tim, 'status', t.status, 'desa', t.desa, 'kabupaten', t.kabupaten,
      'wa_kapten', t.wa_kapten,
      'pemain', (select json_agg(json_build_object(
          'urutan', p.urutan, 'nama', p.nama, 'ml_nick', p.ml_nick, 'nick_ai', nullif(r.d->>'ml_nick', '')) order by p.urutan)
        from public.tednas_pemain p
        left join lateral (
          select x->'data' as d from jsonb_array_elements(coalesce(a.rincian->'pemain', '[]'::jsonb)) x
          where (x->>'u')::int = p.urutan limit 1) r on true
        where p.tim_id = t.id))
    from public.tednas_tim t left join public.tednas_ai a on a.tim_id = t.id
    where t.id = v_tim);
end $$;

/* ── simpan: hanya nomor kapten + nickname ───────────────────────────── */
-- p_wa null = nomor tidak diubah. p_nick = [{"urutan":1,"nick":"..."}]; nick kosong = kembali ke bacaan AI.
create or replace function public.tednas_ubah2_simpan(p_kode text, p_token text, p_wa text default null, p_nick jsonb default null)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_tim uuid := public.tednas_perbaiki_tim(p_kode, p_token);
  v_wa text; v_lama text; v_x jsonb; v_u int; v_nick text; v_ubah int := 0;
begin
  if p_nick is not null and jsonb_typeof(p_nick) is distinct from 'array' then raise exception 'ISIAN_TIDAK_SAH'; end if;
  if p_nick is not null and jsonb_array_length(p_nick) > 7 then raise exception 'ISIAN_TIDAK_SAH'; end if;
  if p_wa is null and coalesce(jsonb_array_length(p_nick), 0) = 0 then raise exception 'ISIAN_TIDAK_SAH'; end if;

  select wa_kapten into v_lama from public.tednas_tim where id = v_tim for update;
  if p_wa is not null then
    v_wa := public.tednas_wa_bersih(p_wa);
    if v_wa is null or v_wa = 'X' then raise exception 'WA_TIDAK_VALID'; end if;
    if v_wa is distinct from v_lama then
      if exists (select 1 from public.tednas_tim where wa_kapten = v_wa and id <> v_tim) then raise exception 'WA_SUDAH_ADA'; end if;
      update public.tednas_tim set wa_kapten = v_wa where id = v_tim;
      insert into public.tednas_ubah2_jejak (tim_id, apa, lama, baru) values (v_tim, 'wa_kapten', v_lama, v_wa);
      v_ubah := v_ubah + 1;
    end if;
  end if;

  for v_x in select * from jsonb_array_elements(coalesce(p_nick, '[]'::jsonb)) loop
    v_u := case when jsonb_typeof(v_x) = 'object' and coalesce(v_x->>'urutan', '') ~ '^[1-7]$' then (v_x->>'urutan')::int end;
    if v_u is null then raise exception 'PEMAIN_TIDAK_ADA'; end if;
    v_nick := nullif(btrim(coalesce(v_x->>'nick', '')), '');
    if v_nick is not null and (char_length(v_nick) > 30 or v_nick ~ '[[:cntrl:]]') then raise exception 'NICK_TIDAK_VALID'; end if;
    select ml_nick into v_lama from public.tednas_pemain where tim_id = v_tim and urutan = v_u;
    if not found then raise exception 'PEMAIN_TIDAK_ADA'; end if;
    if v_nick is distinct from v_lama then
      update public.tednas_pemain set ml_nick = v_nick where tim_id = v_tim and urutan = v_u;
      insert into public.tednas_ubah2_jejak (tim_id, apa, lama, baru) values (v_tim, 'nick ' || v_u, v_lama, v_nick);
      v_ubah := v_ubah + 1;
    end if;
  end loop;
  return json_build_object('ok', true, 'diubah', v_ubah);
exception
  when unique_violation then raise exception 'WA_SUDAH_ADA';
end $$;

/* ── MZone: nickname isian peserta lebih dulu, lalu bacaan AI (isi lain = migrasi 14) ─── */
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
              'ml', public.tednas_ml_pecah(r.d->>'ml'),
              'ml_nick', coalesce(p.ml_nick, nullif(r.d->>'ml_nick', ''))) order by p.urutan)
            from public.tednas_pemain p
            left join lateral (
              select x->'data' as d from jsonb_array_elements(coalesce(a.rincian->'pemain', '[]'::jsonb)) x
              where (x->>'u')::int = p.urutan limit 1) r on true
            where p.tim_id = h.id)
        ) order by h.kode)
        from hal h left join public.tednas_ai a on a.tim_id = h.id), '[]'::json)));
end $$;

revoke all on function public.tednas_ubah2_masuk(text, text) from public;
revoke all on function public.tednas_ubah2_lihat(text, text) from public;
revoke all on function public.tednas_ubah2_simpan(text, text, text, jsonb) from public;
grant execute on function public.tednas_ubah2_masuk(text, text) to anon, authenticated;                  -- dijaga nomor tim + batas salah
grant execute on function public.tednas_ubah2_lihat(text, text) to anon, authenticated;                  -- dijaga token
grant execute on function public.tednas_ubah2_simpan(text, text, text, jsonb) to anon, authenticated;    -- dijaga token
