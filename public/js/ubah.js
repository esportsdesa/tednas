/* Ubah nomor kapten & nickname (migrasi 26, arahan user 17 Des 2026: "yang dibuka akses untuk ganti data nomor kapten
   sama nick aja, lainnya gabisa"). Masuk: kode tim + nomor WA kapten ATAU nomor WA pemain lain yang terdaftar (kapten
   yang salah mengisi nomornya masuk lewat rekan setimnya), atau tautan ubah data dari panitia (#KODE.token).
   Sesi di sessionStorage (hilang saat browser ditutup). MZone (Lapor, Bagan, AI wasit) ikut lewat sinkron berkala ≤10 menit. */
(function () {
  const { $, esc } = U;
  const KUNCI = 'tednas_ubah';
  const GALAT = {
    KODE_TIDAK_VALID: 'Kode tim belum benar. Contoh: TED-00123.',
    WA_TIDAK_VALID: 'Nomor WhatsApp belum benar. Contoh: 0812xxxxxxx.',
    NOMOR_TIDAK_COCOK: 'Nomor ini tidak terdaftar di tim itu. Pakai nomor WhatsApp kapten, atau nomor salah satu pemain yang diisi saat mendaftar.',
    TERLALU_SERING: 'Terlalu banyak percobaan salah untuk tim ini. Coba lagi 1 jam lagi.',
    TAUTAN_TIDAK_SAH: 'Sesi berakhir. Masuk lagi pakai kode tim.',
    WA_SUDAH_ADA: 'Nomor ini sudah dipakai kapten tim lain.',
    NICK_TIDAK_VALID: 'Nickname paling panjang 30 huruf.',
    ISIAN_TIDAK_SAH: 'Belum ada yang diubah.',
    PEMAIN_TIDAK_ADA: 'Data pemain berubah. Muat ulang halaman ini.'
  };
  const teksGalat = (e) => {
    const m = String((e && e.message) || e || '');
    const k = Object.keys(GALAT).find((x) => m.includes(x));
    return k ? GALAT[k] : 'Gagal tersambung. Periksa internet lalu coba lagi.';
  };
  const waTampil = (w) => (w ? '0' + String(w).replace(/^62/, '') : '');
  const waNormal = (v) => { let w = String(v || '').replace(/\D/g, ''); if (w.startsWith('08')) w = '62' + w.slice(1); else if (w.startsWith('8')) w = '62' + w; return w; };
  const label = (u) => (u === 1 ? 'Kapten' : u === 6 ? 'Cadangan 1' : u === 7 ? 'Cadangan 2' : `Pemain ${u}`);
  const nickSekarang = (p) => p.ml_nick || p.nick_ai || '';

  let sesi = null, data = null;

  function tampil(bagian) {
    $('#muat').hidden = bagian !== 'muat';
    $('#masuk').hidden = bagian !== 'masuk';
    $('#ubah').hidden = bagian !== 'ubah';
  }
  function keluar(pesan) {
    sesi = null; data = null; sessionStorage.removeItem(KUNCI);
    tampil('masuk');
    const s = $('#masuk-salah'); s.textContent = pesan || ''; s.hidden = !pesan;
    $('#kode').focus();
  }

  async function muat(kabar) {
    tampil('muat');
    try { data = await DB.ubah2Lihat(sesi.kode, sesi.token); }
    catch (e) { keluar(teksGalat(e)); return; }
    gambar(kabar);
  }

  function gambar(kabar) {
    const d = data;
    $('#tim-kode').textContent = d.kode;
    $('#tim-nama').textContent = d.nama_tim;
    $('#tim-desa').textContent = `Desa ${d.desa}, ${d.kabupaten}`;
    $('#wa-kapten').value = waTampil(d.wa_kapten);
    $('#nick').innerHTML = (d.pemain || []).map((p) => `<label class="isian ub-nick">${esc(label(p.urutan))} · ${esc(p.nama)}
        <input type="text" data-u="${p.urutan}" value="${esc(nickSekarang(p))}" maxlength="30" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Nickname di profil Mobile Legends">
        <small>${p.ml_nick ? 'Diubah timmu sendiri.' + (p.nick_ai ? ` Terbaca dari screenshot profil: ${esc(p.nick_ai)}.` : '') : p.nick_ai ? 'Terbaca dari screenshot profil saat mendaftar.' : 'Belum terbaca dari screenshot profil. Isi nickname-nya.'}</small>
      </label>`).join('');
    const k = $('#kabar');
    const catatan = d.status === 'terverifikasi' ? '' : '<b>Tim ini tidak terverifikasi</b>, jadi tidak ada di bagan. Perubahan tetap tersimpan, tapi tidak dipakai di pertandingan.';
    const isi = [kabar, catatan].filter(Boolean).join('<br>');
    k.className = 'pb-kabar ' + (kabar ? 'pb-ok' : 'pb-info'); k.innerHTML = isi; k.hidden = !isi;
    $('#ubah-salah').hidden = true;
    tampil('ubah');
  }

  $('#masuk').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const s = $('#masuk-salah'), b = $('#masuk-tombol');
    s.hidden = true; b.disabled = true; b.textContent = 'Memeriksa...';
    try {
      const r = await DB.ubah2Masuk($('#kode').value, $('#wa').value);
      if (r.galat) { s.textContent = teksGalat(r.galat); s.hidden = false; return; }
      sesi = { kode: r.kode, token: r.token };
      sessionStorage.setItem(KUNCI, JSON.stringify(sesi));
      $('#wa').value = '';
      await muat();
    } catch (e) { s.textContent = teksGalat(e); s.hidden = false; }
    finally { b.disabled = false; b.textContent = 'Buka Data Timku'; }
  });

  $('#keluar').addEventListener('click', () => keluar());

  $('#ubah').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const s = $('#ubah-salah'), b = $('#ubah-tombol');
    const galat = (t) => { s.textContent = t; s.hidden = false; };
    s.hidden = true;
    const waBaru = waNormal($('#wa-kapten').value);
    if (!/^628\d{7,12}$/.test(waBaru)) return galat(GALAT.WA_TIDAK_VALID);
    const nick = [];
    for (const p of data.pemain || []) {
      const v = $(`#nick input[data-u="${p.urutan}"]`).value.trim();
      if (v.length > 30) return galat(GALAT.NICK_TIDAK_VALID);
      if (v !== nickSekarang(p)) nick.push({ urutan: p.urutan, nick: v });
    }
    const gantiWa = waBaru !== data.wa_kapten;
    if (!gantiWa && !nick.length) return galat(GALAT.ISIAN_TIDAK_SAH);
    b.disabled = true; b.textContent = 'Menyimpan...';
    try {
      await DB.ubah2Simpan(sesi.kode, sesi.token, gantiWa ? waBaru : null, nick);
      const bagian = [gantiWa && `Kapten sekarang masuk Lapor Hasil pakai nomor <b>${esc(waTampil(waBaru))}</b>.`, nick.length && `${nick.length} nickname diperbarui.`].filter(Boolean).join(' ');
      await muat(`<b>Tersimpan.</b> ${bagian} Lapor Hasil, Bagan, dan AI wasit ikut berubah paling lama 10 menit.`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) { galat(teksGalat(e)); }
    finally { b.disabled = false; b.textContent = 'Simpan Perubahan'; }
  });

  // Tautan ubah data dari panitia (#KODE.token) → langsung masuk; token dihapus dari alamat.
  const [hKode, hToken] = decodeURIComponent(location.hash.slice(1)).split('.');
  if (hKode && /^[0-9a-f]{40}$/.test(hToken || '')) {
    sesi = { kode: hKode, token: hToken };
    sessionStorage.setItem(KUNCI, JSON.stringify(sesi));
    history.replaceState(null, '', location.pathname + location.search);
  } else {
    try { sesi = JSON.parse(sessionStorage.getItem(KUNCI) || 'null'); } catch (e) { sesi = null; }
  }
  if (sesi && sesi.kode && sesi.token) muat();
  else keluar();
})();
