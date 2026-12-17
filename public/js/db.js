/* Lapisan data. Dua backend dengan antarmuka sama: Supabase (produksi) dan
   localStorage (mode lokal untuk uji tanpa server). */
(function () {
  const C = window.APP_CONFIG || {};
  // Hanya konfigurasi kosong yang boleh jatuh ke mode lokal. Kalau pustaka Supabase gagal dimuat
  // di produksi, pendaftar tidak boleh mengira datanya terkirim padahal hanya tersimpan di browsernya.
  const lokal = !C.SUPABASE_URL || C.SUPABASE_URL.startsWith('GANTI');
  if (!lokal && !window.supabase) {
    document.addEventListener('DOMContentLoaded', () => {
      document.body.innerHTML = '<p style="padding:40px;text-align:center;font:600 18px sans-serif">Koneksi ke server gagal dimuat. Periksa internet Anda lalu muat ulang halaman ini.</p>';
    });
    return;
  }
  const DOMAIN_ADMIN = '@tednas.id';
  const BUCKET_DOK = 'tednas-dokumen';
  const BUCKET_GAL = 'tednas-galeri';
  const KOLOM_PUBLIK = 'id,kode,nama_tim,prov_kode,provinsi,kab_kode,kabupaten,kecamatan,desa_kode,desa,status,created_at';

  const acakId = () => (crypto.randomUUID ? crypto.randomUUID() : 'x' + Date.now() + Math.random().toString(16).slice(2));
  const ekstensi = (f) => {
    const t = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' }[f.type];
    return t || (f.name.split('.').pop() || 'bin').toLowerCase();
  };
  const pola = (q) => '%' + String(q).replace(/[%_,()\\]/g, ' ').trim() + '%';

  /* ---------- SUPABASE ---------- */
  function buatSupabase() {
    const sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY);
    const cek = ({ data, error, count }) => { if (error) throw error; return count !== undefined && count !== null ? { data, count } : data; };

    function saringTim(q, o) {
      if (o.prov) q = q.eq('prov_kode', o.prov);
      if (o.status) q = q.eq('status', o.status);
      if (o.cari && o.cari.trim()) {
        const p = pola(o.cari);
        q = q.or(`nama_tim.ilike.${p},desa.ilike.${p},kecamatan.ilike.${p},kabupaten.ilike.${p},kode.ilike.${p}`);
      }
      return q;
    }

    return {
      lokal: false,
      async pengaturan() { return cek(await sb.from('tednas_pengaturan').select('*').eq('id', 1).single()); },
      async setPendaftaran(buka) { cek(await sb.from('tednas_pengaturan').update({ pendaftaran_buka: buka, updated_at: new Date().toISOString() }).eq('id', 1)); },
      async setJadwalBuka(iso) { cek(await sb.from('tednas_pengaturan').update({ buka_mulai: iso, updated_at: new Date().toISOString() }).eq('id', 1)); },
      async statistik() { return cek(await sb.rpc('tednas_statistik')); },
      async unggahDokumen(file) {
        // Google Drive (public/js/drive.js) bila DRIVE_URL diisi; bucket Supabase hanya cadangan lama.
        if (window.DRIVE && window.DRIVE.aktif) return window.DRIVE.unggah(file);
        const path = `dokumen/${acakId()}.${ekstensi(file)}`;
        cek(await sb.storage.from(BUCKET_DOK).upload(path, file, { contentType: file.type, upsert: false }));
        return path;
      },
      async daftar(d) {
        return cek(await sb.rpc('tednas_daftar', {
          p_nama_tim: d.nama_tim, p_wa: d.wa,
          p_prov_kode: d.prov_kode, p_provinsi: d.provinsi, p_kab_kode: d.kab_kode, p_kabupaten: d.kabupaten,
          p_kecamatan: d.kecamatan, p_desa_kode: d.desa_kode, p_desa: d.desa,
          p_pemain: d.pemain, p_captcha: d.captcha,
          ...(d.komunitas ? { p_komunitas: d.komunitas } : {}),
          p_twibbon: d.twibbon || null, // migrasi 16: bukti twibbon 1 per tim
          ...(d.pengajak ? { p_pengajak: d.pengajak } : {}) // migrasi 19: kode tim pengajak
        }));
      },
      /* Kode tim pengajak (migrasi 19): dicek ke data publik tim (yang sama dengan halaman Rekap Tim). */
      async timPengajak(kode) {
        const r = cek(await sb.from('tednas_tim_publik').select('kode,nama_tim,desa,kabupaten,status').eq('kode', kode).limit(1));
        return (r && r[0]) || null;
      },
      /* Komunitas ToT (migrasi 13) */
      async komunitasInfo(id) { return cek(await sb.rpc('tednas_komunitas_info', { p_id: id })); },
      async komunitasAdmin() { return cek(await sb.rpc('tednas_komunitas_admin')); },
      async simpanKomunitas(k) {
        const { id, ...isi } = k;
        if (id) cek(await sb.from('tednas_komunitas').update(isi).eq('id', id));
        else cek(await sb.from('tednas_komunitas').insert(isi));
      },
      async setKomunitasTim(timId, komunitasId) { cek(await sb.from('tednas_tim').update({ komunitas_id: komunitasId }).eq('id', timId)); },
      async timPublik(o) {
        const q = saringTim(sb.from('tednas_tim_publik').select(KOLOM_PUBLIK, { count: 'exact' }), o)
          .order('created_at', { ascending: false }).range(o.dari, o.dari + o.jumlah - 1);
        const r = cek(await q); return { baris: r.data || [], total: r.count || 0 };
      },
      /* Halaman Status Tim: semua tim (tanpa data pribadi), per 1000 baris. */
      async timSemuaPublik() {
        const semua = [];
        for (let dari = 0; ; dari += 1000) {
          const b = cek(await sb.from('tednas_tim_publik').select('kode,nama_tim,prov_kode,provinsi,kabupaten,desa,status').order('kode').range(dari, dari + 999));
          semua.push(...b); if (b.length < 1000) break;
        }
        return semua;
      },
      /* Kode tim yang belum punya perwakilan di grup WA (migrasi 25). null = belum tersedia → bagian grup disembunyikan. */
      async grupPublik() { const r = await sb.rpc('tednas_grup_publik'); return r.error ? null : r.data; },
      async matchPublik(o) {
        let q = sb.from('tednas_match_publik').select('*', { count: 'exact' });
        if (o.fase) q = q.eq('fase', o.fase);
        if (o.prov) q = q.eq('prov_kode', o.prov);
        q = q.order('fase', { ascending: false }).order('provinsi').order('ronde', { ascending: false }).order('jadwal', { nullsFirst: false }).order('id');
        const r = cek(await q.range(o.dari || 0, (o.dari || 0) + (o.jumlah || 1000) - 1));
        return { baris: r.data || [], total: r.count || 0 };
      },
      async galeri() { return cek(await sb.from('tednas_galeri').select('*').order('created_at', { ascending: false })); },

      /* --- admin --- */
      async masuk(pengguna, sandi) {
        const email = pengguna.includes('@') ? pengguna : pengguna.trim().toLowerCase() + DOMAIN_ADMIN;
        const { error } = await sb.auth.signInWithPassword({ email, password: sandi });
        if (error) throw error;
      },
      async keluar() { await sb.auth.signOut(); },
      async sesiAdmin() {
        const { data } = await sb.auth.getSession();
        if (!data.session) return false;
        const r = await sb.from('tednas_admin').select('user_id').eq('user_id', data.session.user.id).maybeSingle();
        return !!(r.data);
      },
      /* Hasil agen AI (tednas_ai, migrasi 10) ikut dimuat bila tabelnya sudah ada; belum ada = tanpa kolom AI. */
      aiAda: null,
      async timAdmin(o) {
        const ambil = (pakaiAi) => {
          const ai = pakaiAi ? (o.ai === 'lolos' || o.ai === 'cek' ? ',ai:tednas_ai!inner(*)' : ',ai:tednas_ai(*)') : '';
          let q = saringTim(sb.from('tednas_tim').select('*,pemain:tednas_pemain(*)' + ai, { count: 'exact' }), o);
          if (pakaiAi && (o.ai === 'lolos' || o.ai === 'cek')) q = q.eq('ai.akhir', o.ai);
          if (pakaiAi && o.ai === 'belum') q = q.is('ai', null);
          return q.order('created_at', { ascending: false }).range(o.dari, o.dari + o.jumlah - 1);
        };
        let r = this.aiAda === false ? null : await ambil(true);
        if (r && r.error && /tednas_ai|relationship/i.test(r.error.message || '')) { this.aiAda = false; r = null; }
        else if (r && !r.error) this.aiAda = true;
        r = cek(r || await ambil(false));
        (r.data || []).forEach((t) => t.pemain.sort((a, b) => a.urutan - b.urutan));
        return { baris: r.data || [], total: r.count || 0 };
      },
      async statistikAi() { return this.aiAda ? cek(await sb.rpc('tednas_ai_statistik')) : null; },
      async periksaUlangAi(timId) { cek(await sb.from('tednas_ai').delete().eq('tim_id', timId)); },
      /* Perbaikan berkas oleh kapten (migrasi 12): admin mengambil token tautan, kapten membuka & menyimpan. */
      async kabariKapten(timId) { return cek(await sb.rpc('tednas_kabari_kapten', { p_tim: timId })); },
      /* Admin ganti nomor WA kapten sesudah masa perbaikan (17 Des 2026): token tautan admin (tanpa catatan "kapten dikabari")
         + tednas_ubah_tim; database tetap mengizinkan admin lewat ubah_sampai (migrasi 24). Nomor tidak masuk sidik AI,
         jadi status tim tidak berubah. MZone ikut lewat sinkron berkala (10 menit). */
      /* Peserta ubah nomor kapten & nickname sesudah masa perbaikan (migrasi 26, halaman ubah.html). */
      async ubah2Masuk(kode, wa) { return cek(await sb.rpc('tednas_ubah2_masuk', { p_kode: kode, p_wa: wa })); },
      async ubah2Lihat(kode, token) { return cek(await sb.rpc('tednas_ubah2_lihat', { p_kode: kode, p_token: token })); },
      async ubah2Simpan(kode, token, wa, nick) { return cek(await sb.rpc('tednas_ubah2_simpan', { p_kode: kode, p_token: token, p_wa: wa, p_nick: nick })); },
      async gantiWaKapten(t, wa) {
        const { token } = cek(await sb.rpc('tednas_ubah_tautan', { p_tim: t.id }));
        return cek(await sb.rpc('tednas_ubah_tim', { p_kode: t.kode, p_token: token, p_pemain: [], p_tim: { wa } }));
      },
      async perbaikiLihat(kode, token) { return cek(await sb.rpc('tednas_perbaiki_lihat', { p_kode: kode, p_token: token })); },
      async perbaikiSimpan(kode, token, pemain) { return cek(await sb.rpc('tednas_perbaiki_simpan', { p_kode: kode, p_token: token, p_pemain: pemain })); },
      /* Ubah semua data tim (migrasi 15). Belum terpasang → jatuh ke fungsi migrasi 12 (hanya pemain & berkas). */
      ubahAda: null,
      async ubahLihat(kode, token) {
        if (this.ubahAda !== false) {
          const r = await sb.rpc('tednas_ubah_lihat', { p_kode: kode, p_token: token });
          if (!r.error) { this.ubahAda = true; return r.data; }
          if (!/tednas_ubah_lihat|function|schema cache/i.test(r.error.message || '')) throw r.error;
          this.ubahAda = false;
        }
        return this.perbaikiLihat(kode, token);
      },
      async ubahSimpan(kode, token, pemain, tim) {
        if (!this.ubahAda) return this.perbaikiSimpan(kode, token, pemain);
        return cek(await sb.rpc('tednas_ubah_tim', { p_kode: kode, p_token: token, p_pemain: pemain, p_tim: tim || null }));
      },
      async hapusTim(t) {
        cek(await sb.from('tednas_tim').delete().eq('id', t.id));
        // Berkas Google Drive tidak dihapus dari sini: Apps Script menandai tim & foldernya "[DIHAPUS]".
        const lama = t.pemain.flatMap((p) => [p.dokumen_path, p.profil_ml_path, p.follow_esports_path, p.follow_ppdt_path, p.izin_path]).filter((x) => x && !x.startsWith('gdrive/'));
        if (lama.length) await sb.storage.from(BUCKET_DOK).remove(lama);
      },
      async setStatusTim(id, status) { cek(await sb.from('tednas_tim').update({ status }).eq('id', id)); },
      async urlDokumen(path) {
        if (String(path).startsWith('gdrive/')) {
          const { data } = await sb.auth.getSession();
          if (!data.session) throw new Error('Sesi admin habis. Masuk lagi.');
          return window.DRIVE.buka(path, data.session.access_token);
        }
        const r = await sb.storage.from(BUCKET_DOK).createSignedUrl(path, 300);
        if (r.error) throw r.error; return r.data.signedUrl;
      },
      async timTerverifikasiProv(prov) {
        const semua = [];
        for (let dari = 0; ; dari += 1000) {
          const b = cek(await sb.from('tednas_tim').select('id,nama_tim,desa').eq('prov_kode', prov).eq('status', 'terverifikasi').range(dari, dari + 999));
          semua.push(...b); if (b.length < 1000) break;
        }
        return semua;
      },
      async matchSemua(fase, prov) {
        const semua = [];
        for (let dari = 0; ; dari += 1000) {
          const r = await this.matchPublik({ fase, prov, dari, jumlah: 1000 });
          semua.push(...r.baris); if (r.baris.length < 1000) break;
        }
        return semua;
      },
      async tambahMatch(baris) { for (let i = 0; i < baris.length; i += 500) cek(await sb.from('tednas_match').insert(baris.slice(i, i + 500))); },
      async ubahMatch(id, d) { cek(await sb.from('tednas_match').update(d).eq('id', id)); },
      async hapusMatch(id) { cek(await sb.from('tednas_match').delete().eq('id', id)); },
      async hapusRonde(fase, prov, ronde) {
        let q = sb.from('tednas_match').delete().eq('fase', fase).eq('ronde', ronde);
        q = prov ? q.eq('prov_kode', prov) : q.is('prov_kode', null);
        cek(await q);
      },
      async unggahGaleri(file, judul) {
        const path = `${acakId()}.${ekstensi(file)}`;
        cek(await sb.storage.from(BUCKET_GAL).upload(path, file, { contentType: file.type, upsert: false }));
        const url = sb.storage.from(BUCKET_GAL).getPublicUrl(path).data.publicUrl;
        cek(await sb.from('tednas_galeri').insert({ jenis: file.type.startsWith('video') ? 'video' : 'foto', judul, url, path }));
      },
      async tambahTautan(url, judul) { cek(await sb.from('tednas_galeri').insert({ jenis: 'tautan', judul, url })); },
      async hapusGaleri(g) {
        cek(await sb.from('tednas_galeri').delete().eq('id', g.id));
        if (g.path) await sb.storage.from(BUCKET_GAL).remove([g.path]);
      }
    };
  }

  /* ---------- MODE LOKAL ---------- */
  function buatLokal() {
    const baca = (k, d) => { try { return JSON.parse(localStorage.getItem('tednas_' + k)) ?? d; } catch (e) { return d; } };
    const tulis = (k, v) => localStorage.setItem('tednas_' + k, JSON.stringify(v));
    const tim = () => baca('tim', []);
    const match = () => baca('match', []);
    const gabungMatch = (m) => {
      const t = tim(); const a = t.find((x) => x.id === m.tim_a); const b = t.find((x) => x.id === m.tim_b);
      return { ...m, a_nama: a && a.nama_tim, a_desa: a && a.desa, a_kab: a && a.kabupaten, b_nama: b && b.nama_tim, b_desa: b && b.desa, b_kab: b && b.kabupaten };
    };
    const saring = (o) => tim().filter((t) => (!o.prov || t.prov_kode === o.prov) && (!o.status || t.status === o.status) &&
      (!o.cari || [t.nama_tim, t.desa, t.kecamatan, t.kabupaten, t.kode].join(' ').toLowerCase().includes(o.cari.toLowerCase().trim())))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    const pub = ({ wa_kapten, nama_kapten, pemain, ...r }) => r;
    const urut = (x) => x.sort((a, b) => (b.fase.localeCompare(a.fase)) || (a.provinsi || '').localeCompare(b.provinsi || '') || b.ronde - a.ronde);
    const keData = (f) => new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(f); });

    return {
      lokal: true,
      async pengaturan() { return baca('set', { pendaftaran_buka: true }); },
      async setPendaftaran(b) { tulis('set', { ...baca('set', { pendaftaran_buka: true }), pendaftaran_buka: b }); },
      async setJadwalBuka(iso) { tulis('set', { ...baca('set', { pendaftaran_buka: true }), buka_mulai: iso }); },
      async statistik() {
        const t = tim(); const per = {};
        t.forEach((x) => { per[x.prov_kode] = per[x.prov_kode] || { prov_kode: x.prov_kode, provinsi: x.provinsi, jumlah: 0 }; per[x.prov_kode].jumlah++; });
        return { total: t.length, terverifikasi: t.filter((x) => x.status === 'terverifikasi').length,
          kabupaten: new Set(t.map((x) => x.kab_kode)).size, provinsi: Object.keys(per).length,
          per_provinsi: Object.values(per).sort((a, b) => b.jumlah - a.jumlah || a.provinsi.localeCompare(b.provinsi)) };
      },
      async unggahDokumen(f) { const p = `dokumen/${acakId()}.${ekstensi(f)}`; const d = baca('dok', {}); d[p] = f.size < 50000 ? await keData(f) : ''; tulis('dok', d); return p; },
      async daftar(d) {
        const t = tim(); let wa = d.wa.replace(/\D/g, ''); if (wa.startsWith('08')) wa = '62' + wa.slice(1);
        const salah = (m) => { throw new Error(m); };
        const set = baca('set', { pendaftaran_buka: true });
        if (!set.pendaftaran_buka) salah('PENDAFTARAN_TUTUP');
        if (set.buka_mulai && Date.now() < new Date(set.buka_mulai).getTime()) salah('PENDAFTARAN_BELUM_DIBUKA');
        if (!/^628\d{7,12}$/.test(wa)) salah('WA_TIDAK_VALID');
        if (d.pemain.slice(1).some((p) => !/^628\d{7,12}$/.test(String(p.wa || '')))) salah('WA_PEMAIN_TIDAK_VALID');
        if (!d.twibbon) salah('TWIBBON_TIDAK_ADA');
        if (t.some((x) => x.wa_kapten === wa)) salah('WA_SUDAH_ADA');
        const seq = baca('seq', 0) + 1; tulis('seq', seq);
        const kode = 'TED-' + String(seq).padStart(5, '0');
        const semuaKom = baca('komunitas', []);
        const kom = semuaKom.find((k) => k.id === d.komunitas && k.aktif) || semuaKom.find((k) => k.bawaan);
        const ajak = d.pengajak ? t.find((x) => x.kode === d.pengajak) : null;
        if (d.pengajak && !ajak) salah('PENGAJAK_TIDAK_ADA');
        t.push({ id: acakId(), kode, nama_tim: d.nama_tim, nama_kapten: d.pemain[0].nama, wa_kapten: wa, prov_kode: d.prov_kode, provinsi: d.provinsi, kab_kode: d.kab_kode, kabupaten: d.kabupaten, kecamatan: d.kecamatan, desa_kode: d.desa_kode, desa: d.desa, pemain: d.pemain.map((p, i) => ({ ...p, urutan: i + 1 })), twibbon_path: d.twibbon, form_versi: 2, status: 'menunggu', komunitas_id: kom ? kom.id : null, pengajak_id: ajak ? ajak.id : null, created_at: new Date().toISOString() });
        tulis('tim', t); return { kode, komunitas: kom ? kom.id : null, pengajak: ajak ? ajak.kode : null };
      },
      async timPengajak(kode) { const x = tim().find((y) => y.kode === kode); return x ? { kode: x.kode, nama_tim: x.nama_tim, desa: x.desa, kabupaten: x.kabupaten, status: x.status } : null; },
      async komunitasInfo(id) { const k = baca('komunitas', []).find((x) => x.id === id && x.aktif); return k ? { id: k.id, nama: k.nama, kota: k.kota, provinsi: k.provinsi } : null; },
      async komunitasAdmin() {
        const t = tim();
        return baca('komunitas', []).map((k) => { const m = t.filter((x) => x.komunitas_id === k.id); return { ...k, mendaftar: m.length, terverifikasi: m.filter((x) => x.status === 'terverifikasi').length, menunggu: m.filter((x) => x.status === 'menunggu').length }; });
      },
      async simpanKomunitas(k) {
        const semua = baca('komunitas', []);
        if (k.id) tulis('komunitas', semua.map((x) => (x.id === k.id ? { ...x, ...k } : x)));
        else tulis('komunitas', semua.concat({ aktif: true, kota: '', provinsi: '', pic_nama: '', pic_wa: '', ...k, id: semua.reduce((n, x) => Math.max(n, x.id), 0) + 1, created_at: new Date().toISOString() }));
      },
      async setKomunitasTim(timId, komunitasId) { tulis('tim', tim().map((t) => (t.id === timId ? { ...t, komunitas_id: komunitasId } : t))); },
      async timPublik(o) { const a = saring(o); return { baris: a.slice(o.dari, o.dari + o.jumlah).map(pub), total: a.length }; },
      async timSemuaPublik() { return tim().map(pub); },
      async grupPublik() { return baca('grup', null); },
      async matchPublik(o) {
        const a = urut(match().filter((m) => (!o.fase || m.fase === o.fase) && (!o.prov || m.prov_kode === o.prov))).map(gabungMatch);
        const dari = o.dari || 0; return { baris: a.slice(dari, dari + (o.jumlah || 1000)), total: a.length };
      },
      async galeri() { return baca('galeri', []); },
      async masuk(u, p) { if (!u || !p) throw new Error('Isi nama pengguna dan sandi'); sessionStorage.setItem('tednas_admin', '1'); },
      async keluar() { sessionStorage.removeItem('tednas_admin'); },
      async sesiAdmin() { return sessionStorage.getItem('tednas_admin') === '1'; },
      async timAdmin(o) { const a = saring(o); return { baris: a.slice(o.dari, o.dari + o.jumlah), total: a.length }; },
      aiAda: false,
      async statistikAi() { return null; },
      async periksaUlangAi() {},
      // Mode lokal: token = kode tim (tanpa rahasia), cukup untuk mencoba alurnya di browser.
      async kabariKapten(id) { const t = tim().find((x) => x.id === id); tulis('tim', tim().map((x) => (x.id === id ? { ...x, kapten_dikabari: new Date().toISOString() } : x))); return { token: t.kode.toLowerCase() }; },
      async gantiWaKapten(t, wa) { return this.ubahSimpan(t.kode, t.kode.toLowerCase(), [], { wa }); },
      async ubah2Masuk(kode, wa) {
        let k = String(kode || '').trim().toUpperCase(); const d = k.replace(/\D/g, ''); if (!/^TED-\d{5}$/.test(k) && /^\d{1,5}$/.test(d)) k = 'TED-' + d.padStart(5, '0');
        let w = String(wa || '').replace(/\D/g, ''); if (w.startsWith('08')) w = '62' + w.slice(1);
        if (!/^628\d{7,12}$/.test(w)) return { galat: 'WA_TIDAK_VALID' };
        const t = tim().find((x) => x.kode === k && (x.wa_kapten === w || x.pemain.some((p) => p.wa === w)));
        return t ? { kode: k, token: k.toLowerCase() } : { galat: 'NOMOR_TIDAK_COCOK' };
      },
      async ubah2Lihat(kode, token) {
        const t = tim().find((x) => x.kode === kode && token === kode.toLowerCase()); if (!t) throw new Error('TAUTAN_TIDAK_SAH');
        return { kode: t.kode, nama_tim: t.nama_tim, status: t.status, desa: t.desa, kabupaten: t.kabupaten, wa_kapten: t.wa_kapten,
          pemain: t.pemain.map((p) => ({ urutan: p.urutan, nama: p.nama, ml_nick: p.ml_nick || null, nick_ai: null })) };
      },
      async ubah2Simpan(kode, token, wa, nick) {
        const t = tim().find((x) => x.kode === kode && token === kode.toLowerCase()); if (!t) throw new Error('TAUTAN_TIDAK_SAH');
        if (wa) { if (tim().some((x) => x.wa_kapten === wa && x.id !== t.id)) throw new Error('WA_SUDAH_ADA'); t.wa_kapten = wa; }
        (nick || []).forEach((n) => { const p = t.pemain.find((x) => x.urutan === n.urutan); if (!p) throw new Error('PEMAIN_TIDAK_ADA'); p.ml_nick = n.nick || null; });
        tulis('tim', tim().map((x) => (x.id === t.id ? t : x))); return { ok: true, diubah: (wa ? 1 : 0) + (nick || []).length };
      },
      async perbaikiLihat(kode, token) {
        const t = tim().find((x) => x.kode === kode && token === kode.toLowerCase()); if (!t) throw new Error('TAUTAN_TIDAK_SAH');
        return { ...pub(t), nama_kapten: t.nama_kapten, ai: null, pemain: t.pemain.map((p) => ({ urutan: p.urutan, nama: p.nama, dokumen_jenis: p.dokumen_jenis, ada_izin: !!p.izin_path })) };
      },
      async perbaikiSimpan(kode, token, ubah) { return this.ubahSimpan(kode, token, ubah, null); },
      ubahAda: true,
      async ubahLihat(kode, token) {
        const t = tim().find((x) => x.kode === kode && token === kode.toLowerCase()); if (!t) throw new Error('TAUTAN_TIDAK_SAH');
        return { ...(await this.perbaikiLihat(kode, token)), wa_kapten: t.wa_kapten, prov_kode: t.prov_kode, kab_kode: t.kab_kode, kecamatan: t.kecamatan, desa_kode: t.desa_kode,
          form_versi: t.form_versi || 1, ada_twibbon: !!t.twibbon_path,
          pemain: t.pemain.map((p) => ({ urutan: p.urutan, nama: p.nama, dokumen_jenis: p.dokumen_jenis, ada_izin: !!p.izin_path, wa: p.urutan === 1 ? t.wa_kapten : (p.wa || null) })) };
      },
      async ubahSimpan(kode, token, ubah, ubahTim) {
        const t = tim().find((x) => x.kode === kode && token === kode.toLowerCase()); if (!t) throw new Error('TAUTAN_TIDAK_SAH');
        if (ubahTim) {
          if (ubahTim.wa !== undefined) { let w = String(ubahTim.wa).replace(/\D/g, ''); if (w.startsWith('08')) w = '62' + w.slice(1); if (!/^628\d{7,12}$/.test(w)) throw new Error('WA_TIDAK_VALID'); if (tim().some((x) => x.wa_kapten === w && x.id !== t.id)) throw new Error('WA_SUDAH_ADA'); t.wa_kapten = w; }
          const { wa, ...lain } = ubahTim; Object.assign(t, lain);
        }
        for (const u of ubah) {
          if (u.wa !== undefined) {
            if (u.urutan === 1) delete u.wa; // pemain 1 = nomor kapten
            else { let w = String(u.wa || '').replace(/\D/g, ''); if (w.startsWith('08')) w = '62' + w.slice(1); if ((w && !/^628\d{7,12}$/.test(w)) || (!w && (t.form_versi || 1) >= 2)) throw new Error('WA_PEMAIN_TIDAK_VALID'); u.wa = w || null; }
          }
          // Cadangan di urutan 6 dan 7 (maksimal 2, migrasi 21).
          if (u.hapus) { if (u.urutan < 6) throw new Error('HANYA_CADANGAN'); t.pemain = t.pemain.filter((p) => p.urutan !== u.urutan); continue; }
          // Ganti pemain (migrasi 22): orang lain di slot yang sama; tim terverifikasi kembali menunggu.
          if (u.ganti) { if (!t.pemain.some((p) => p.urutan === u.urutan)) throw new Error('PEMAIN_TIDAK_ADA'); const { ganti, ...isi } = u; t.pemain = t.pemain.map((p) => (p.urutan === u.urutan ? { ...isi, nama: isi.nama.trim(), wa: u.urutan === 1 ? p.wa : isi.wa, izin_path: isi.izin_path || null } : p)); if (t.status === 'terverifikasi') t.status = 'menunggu'; continue; }
          if (u.baru) { if (u.urutan < 6 || u.urutan > 7) throw new Error('HANYA_CADANGAN'); if (t.pemain.some((p) => p.urutan === u.urutan)) throw new Error('CADANGAN_SUDAH_ADA'); const { baru, ...isi } = u; t.pemain.push({ ...isi, nama: isi.nama.trim() }); continue; }
          t.pemain = t.pemain.map((p) => (p.urutan === u.urutan ? { ...p, ...u, nama: (u.nama || p.nama).trim() } : p));
        }
        if (!t.pemain.some((p) => p.urutan === 6)) t.pemain = t.pemain.map((p) => (p.urutan === 7 ? { ...p, urutan: 6 } : p)); // urutan dirapatkan
        t.pemain.sort((a, b) => a.urutan - b.urutan);
        t.nama_kapten = t.pemain[0].nama; t.perbaiki_pada = new Date().toISOString();
        tulis('tim', tim().map((x) => (x.id === t.id ? t : x))); return { ok: true, diubah: ubah.length + (ubahTim ? Object.keys(ubahTim).length : 0) };
      },
      async hapusTim(t) {
        tulis('tim', tim().filter((x) => x.id !== t.id));
        tulis('match', match().map((m) => ({ ...m, tim_a: m.tim_a === t.id ? null : m.tim_a, tim_b: m.tim_b === t.id ? null : m.tim_b, pemenang: m.pemenang === t.id ? null : m.pemenang })));
        const d = baca('dok', {}); t.pemain.forEach((p) => { delete d[p.dokumen_path]; delete d[p.profil_ml_path]; delete d[p.follow_esports_path]; delete d[p.follow_ppdt_path]; delete d[p.izin_path]; }); tulis('dok', d);
      },
      async setStatusTim(id, status) { tulis('tim', tim().map((t) => (t.id === id ? { ...t, status } : t))); },
      async urlDokumen(p) { return baca('dok', {})[p] || 'about:blank'; },
      async timTerverifikasiProv(prov) { return tim().filter((t) => t.prov_kode === prov && t.status === 'terverifikasi'); },
      async matchSemua(fase, prov) { return (await this.matchPublik({ fase, prov, jumlah: 1e6 })).baris; },
      async tambahMatch(b) { tulis('match', match().concat(b.map((m) => ({ id: acakId(), skor_a: null, skor_b: null, jadwal: null, tautan_live: null, ...m })))); },
      async ubahMatch(id, d) { tulis('match', match().map((m) => (m.id === id ? { ...m, ...d } : m))); },
      async hapusMatch(id) { tulis('match', match().filter((m) => m.id !== id)); },
      async hapusRonde(fase, prov, ronde) { tulis('match', match().filter((m) => !(m.fase === fase && (m.prov_kode || null) === (prov || null) && m.ronde === ronde))); },
      async unggahGaleri(f, judul) { const g = baca('galeri', []); g.unshift({ id: acakId(), jenis: f.type.startsWith('video') ? 'video' : 'foto', judul, url: await keData(f) }); tulis('galeri', g); },
      async tambahTautan(url, judul) { const g = baca('galeri', []); g.unshift({ id: acakId(), jenis: 'tautan', judul, url }); tulis('galeri', g); },
      async hapusGaleri(x) { tulis('galeri', baca('galeri', []).filter((g) => g.id !== x.id)); }
    };
  }

  window.DB = lokal ? buatLokal() : buatSupabase();
})();
