-- Migrasi 25: status grup WhatsApp peserta per tim, untuk halaman publik "Status Tim" (user 11 Des:
-- "sama yang belum masuk grup, share link whatsapp communitynya di web").
--
--  * Siapa yang ada di grup WA dibaca oleh dashboard monitoring (gerbang WA listener dapur, dicocokkan dengan nomor
--    kapten/pemain di server dashboard). Nomor WA TIDAK pernah masuk ke sini: yang disimpan hanya per tim → ada
--    perwakilan di grup atau belum.
--  * Hanya admin (sesi akun admin esportsdesa.id) yang bisa menyimpan, lewat tednas_grup_simpan().
--  * Publik hanya membaca daftar KODE tim yang belum di grup + jam cek terakhir lewat tednas_grup_publik().
--  * Tabel terpisah dari tednas_tim supaya pembaruan berkala tidak memicu kabar Drive/Sheet milik tednas_tim.
--  Aman dijalankan ulang.

create table if not exists public.tednas_grup (
  tim_id uuid primary key references public.tednas_tim(id) on delete cascade,
  di_grup boolean not null,
  berubah_pada timestamptz not null default now()
);
alter table public.tednas_grup enable row level security;
revoke all on public.tednas_grup from anon, authenticated;

create table if not exists public.tednas_grup_cek (
  id int primary key default 1 check (id = 1),
  pada timestamptz not null
);
alter table public.tednas_grup_cek enable row level security;
revoke all on public.tednas_grup_cek from anon, authenticated;

-- p_data = {"TED-00001": true, "TED-00002": false, ...}; p_pada = jam bacaan grup (bacaan cadangan = jam bacaan aslinya).
-- Baris hanya ditulis bila statusnya berubah. → jumlah tim yang statusnya berubah.
create or replace function public.tednas_grup_simpan(p_data jsonb, p_pada timestamptz default null)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.tednas_is_admin() then raise exception 'KHUSUS_ADMIN'; end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then raise exception 'DATA_SALAH'; end if;
  insert into public.tednas_grup as g (tim_id, di_grup)
  select t.id, (e.value #>> '{}')::boolean
  from jsonb_each(p_data) e join public.tednas_tim t on t.kode = e.key
  where jsonb_typeof(e.value) = 'boolean'
  on conflict (tim_id) do update set di_grup = excluded.di_grup, berubah_pada = now()
    where g.di_grup is distinct from excluded.di_grup;
  get diagnostics n = row_count;
  insert into public.tednas_grup_cek (id, pada) values (1, least(coalesce(p_pada, now()), now()))
  on conflict (id) do update set pada = excluded.pada;
  return n;
end $$;
revoke all on function public.tednas_grup_simpan(jsonb, timestamptz) from public, anon;
grant execute on function public.tednas_grup_simpan(jsonb, timestamptz) to authenticated;

-- → {pada, dicek, belum: [kode...]}; pada null = belum pernah dicek.
create or replace function public.tednas_grup_publik()
returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'pada', (select pada from public.tednas_grup_cek where id = 1),
    'dicek', (select count(*) from public.tednas_grup),
    'belum', coalesce((select json_agg(t.kode order by t.kode) from public.tednas_grup g
                       join public.tednas_tim t on t.id = g.tim_id where not g.di_grup), '[]'::json));
$$;
revoke all on function public.tednas_grup_publik() from public;
grant execute on function public.tednas_grup_publik() to anon, authenticated;
