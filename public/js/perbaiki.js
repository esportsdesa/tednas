/* Halaman ubah data tim untuk kapten (migrasi 12 + 15). Dibuka dari tautan di pesan WhatsApp panitia:
   perbaiki#<kode tim>.<token>. Token ada di bagian # supaya tidak ikut terkirim ke server mana pun.
   Semua data bisa diubah (user 18 Nov: "biarin aja semua data bisa diedit"): nama tim, nomor WA kapten, desa, data &
   berkas pemain, serta tambah/hapus pemain cadangan — juga setelah tim terverifikasi.
   Ganti pemain (migrasi 22; user 3 Des: "kadang ada juga yang mau ganti player padahal timnya sudah terverifikasi"):
   kartu pemain → "Ganti dengan pemain lain" → isian kosong + 4 berkas wajib untuk orang penggantinya. Tim terverifikasi
   kembali Menunggu sampai pemain pengganti dicek AI, lalu terverifikasi lagi otomatis bila semua sesuai. Berkas diunggah ke Web App Drive
   seperti saat mendaftar → tednas_ubah_tim. Agen AI lalu memeriksa ulang tim itu dengan sendirinya.
   Bila migrasi 15 belum terpasang, halaman jatuh ke mode lama (hanya pemain & berkas, tim Menunggu saja). */
(function () {
  const { $, $$, esc } = U;
  const MAKS_BERKAS = 5 * 1024 * 1024;
  const MAKS_FOTO_ASLI = 25 * 1024 * 1024;
  const FOTO = ['image/jpeg', 'image/png'];
  const PESAN_GALAT = {
    TAUTAN_TIDAK_SAH: 'Tautan ini tidak berlaku. Buka lagi tautan dari pesan WhatsApp panitia, jangan diketik ulang.',
    SUDAH_TERVERIFIKASI: 'Tim ini sudah terverifikasi, jadi datanya tidak bisa diubah lagi.',
    PEMAIN_TIDAK_LENGKAP: 'Nama pemain minimal 2 huruf.',
    PEMAIN_TIDAK_ADA: 'Data pemain tidak cocok. Muat ulang halaman ini.',
    DOKUMEN_TIDAK_ADA: 'Kartu identitas gagal tersimpan, atau berkas yang sama sudah dipakai pemain lain. Unggah lagi.',
    PROFIL_ML_TIDAK_ADA: 'Screenshot profil ML gagal tersimpan. Unggah lagi.',
    FOLLOW_TIDAK_ADA: 'Bukti follow Instagram gagal tersimpan. Unggah lagi.',
    IZIN_TIDAK_ADA: 'Surat izin gagal tersimpan. Unggah lagi.',
    WA_PEMAIN_TIDAK_VALID: 'Nomor WhatsApp pemain belum benar (contoh 0812xxxxxxx). Untuk tim yang mendaftar sejak 18 November, nomor tiap pemain wajib diisi.',
    TWIBBON_TIDAK_ADA: 'Screenshot post twibbon gagal tersimpan. Unggah lagi.',
    NAMA_TIM_TIDAK_VALID: 'Nama tim 2–60 huruf.',
    WA_TIDAK_VALID: 'Nomor WhatsApp kapten tidak valid. Pakai nomor HP Indonesia, contoh 0812xxxxxxx.',
    WA_SUDAH_ADA: 'Nomor WhatsApp ini sudah dipakai kapten tim lain.',
    WILAYAH_TIDAK_VALID: 'Desa tidak valid. Pilih ulang provinsi, kabupaten/kota, dan desanya (kelurahan dan DKI Jakarta tidak bisa).',
    HANYA_CADANGAN: 'Pemain inti tidak bisa dihapus. Kalau orangnya diganti, tekan "Ganti dengan pemain lain" di kartu pemain itu.',
    CADANGAN_SUDAH_ADA: 'Slot pemain cadangan itu sudah terisi. Muat ulang halaman ini.',
    ISIAN_TIDAK_SAH: 'Belum ada yang diubah.',
    DRIVE_SIBUK: 'Server berkas sedang ramai. Tunggu sebentar lalu tekan Simpan lagi, berkas yang sudah terunggah tidak diulang.',
    DRIVE_JARINGAN: 'Koneksi terputus saat mengunggah. Tekan Simpan lagi, berkas yang sudah terunggah tidak diulang.',
    DRIVE_ISI_TIDAK_SAH: 'Ada berkas yang rusak atau bukan foto/PDF asli. Unggah ulang berkas itu.',
    DRIVE_TERLALU_BESAR: 'Ada berkas yang lebih dari 5 MB. Foto ulang atau perkecil dulu.',
    DRIVE_JENIS_TIDAK_SAH: 'Ada berkas yang bukan JPG, PNG, atau PDF.',
    REVISI_DITUTUP: 'Masa perbaikan data sudah berakhir, jadi data tim tidak bisa diubah lagi.'
  };
  // [kunci, kolom database, judul, keterangan, boleh PDF, wajib untuk pemain baru]
  const BERKAS = [
    ['dok', 'dokumen_path', 'Kartu identitas', 'Foto atau PDF', true, true],
    ['ml', 'profil_ml_path', 'Profil Mobile Legends', 'Screenshot, ID & server terlihat', false, true],
    ['ig1', 'follow_esports_path', 'Follow @esportsdesa.official', 'Screenshot, tombol "Mengikuti"', false, true],
    ['ig2', 'follow_ppdt_path', 'Follow @ditjen_ppdt', 'Screenshot, tombol "Mengikuti"', false, true],
    ['izin', 'izin_path', 'Surat izin orang tua/wali', 'Wajib bila di bawah 17 tahun', true, false]
  ];
  const JENIS_DOK = [['KTP', 'KTP'], ['KK', 'KK'], ['KIA', 'KIA (Kartu Identitas Anak)'], ['SIM', 'SIM'], ['Kartu Pelajar', 'Kartu Pelajar'], ['Suket RT/RW', 'Surat keterangan domisili'], ['Lainnya', 'Identitas/surat lain']];

  const [kode, token] = decodeURIComponent(location.hash.slice(1)).split('.');
  let data = null, sibuk = false, cadanganBaru = false, desaBaru = null, desaSemua = [], timTerbuka = false;
  const gantiU = new Set(); // urutan pemain yang sedang diganti orang lain (migrasi 22)
  const berkas = {}; // berkas[urutan][kunci] = { f: File, path: '' } — path tersimpan supaya Simpan ulang tidak mengunggah lagi
  const bisaUbahTim = () => Boolean(DB.ubahAda && data && data.wa_kapten !== undefined);
  // Migrasi 16: nomor WA tiap pemain (2–6) + bukti twibbon 1 per tim. Wajib untuk tim form v2 (daftar sejak 18 Nov).
  const adaV16 = () => Boolean(bisaUbahTim() && data.form_versi !== undefined);
  const wajibV2 = () => adaV16() && data.form_versi >= 2;
  let twBaru = null; // { f: File, path: '' }
  // Migrasi 23/24: batas perbaikan data (ubah_sampai). Lewat batas: formulir disembunyikan; database juga menolak (REVISI_DITUTUP).
  let ubahSampai = 0;
  const revisiLewat = () => Boolean(ubahSampai && Date.now() >= ubahSampai);
  const teksBatas = () => U.jadwalWib(ubahSampai - 60000);

  const galat = (t) => { $('#salah').textContent = t || ''; $('#salah').hidden = !t; };
  const teksGalat = (e) => { const k = Object.keys(PESAN_GALAT).find((x) => String(e && e.message).includes(x)); return k ? PESAN_GALAT[k] : ''; };
  const waTampil = (w) => (w ? '0' + String(w).replace(/^62/, '') : '');
  const waNormal = (v) => { let w = String(v || '').replace(/\D/g, ''); if (w.startsWith('08')) w = '62' + w.slice(1); return w; };

  function gagalMuat(t) { $('#pb-muat').hidden = true; $('#pb').hidden = true; const g = $('#pb-galat'); g.textContent = t; g.hidden = false; }

  async function muat(kabarSimpan) {
    if (!kode || !token) { gagalMuat('Tautannya tidak lengkap. Buka lagi tautan dari pesan WhatsApp panitia.'); return; }
    const atur = DB.pengaturan().catch(() => ({}));
    try { data = await DB.ubahLihat(kode, token); }
    catch (e) { gagalMuat(teksGalat(e) || 'Data tim gagal dimuat. Cek koneksi lalu muat ulang halaman ini.'); return; }
    const set = (await atur) || {};
    ubahSampai = set.ubah_sampai ? new Date(set.ubah_sampai).getTime() : 0;
    Object.keys(berkas).forEach((k) => delete berkas[k]);
    cadanganBaru = false; desaBaru = null; timTerbuka = false; twBaru = null; gantiU.clear();
    gambar(kabarSimpan);
  }

  function gambar(kabarSimpan) {
    const d = data, ai = d.ai, saran = SARAN.daftar(ai, d.pemain);
    $('#pb-muat').hidden = true; $('#pb-galat').hidden = true; $('#pb').hidden = false;
    $('#pb-kode').textContent = d.kode;
    $('#pb-nama').textContent = d.nama_tim;
    $('#pb-desa').textContent = `Desa ${d.desa}, ${d.kabupaten}, ${d.provinsi}`;
    const grup = (window.APP_CONFIG || {}).WA_GRUP;
    if (grup) { $('#wa-grup-link').href = grup; $('#wa-grup').hidden = false; }

    const terverifikasi = d.status === 'terverifikasi', lewat = revisiLewat(), terkunci = lewat || (terverifikasi && !bisaUbahTim());
    const nCatatan = saran.tim.length + saran.pemain.reduce((n, p) => n + p.saran.length, 0);
    let kabar, kelas = 'pb-info';
    if (kabarSimpan === 'ganti') { kabar = '<b>Pemain pengganti tersimpan.</b> Berkasnya dicek otomatis, biasanya beberapa menit sampai satu jam. Selama dicek, status tim Menunggu; kalau semuanya sesuai, tim langsung terverifikasi lagi. Buka lagi tautan ini nanti untuk melihat hasilnya.'; kelas = 'pb-ok'; }
    else if (kabarSimpan) { kabar = '<b>Perubahan tersimpan.</b> Data dicek ulang otomatis, biasanya beberapa menit sampai satu jam. Buka lagi tautan ini nanti untuk melihat hasilnya.'; kelas = 'pb-ok'; }
    else if (terverifikasi) { kabar = `<b>Tim kamu sudah TERVERIFIKASI.</b> ${terkunci ? 'Sampai jumpa di pertandingan!' : `Kalau ada data yang perlu diubah, ubah di bawah. Setelah disimpan, data dicek ulang otomatis.${bisaUbahTim() ? ' Mau mengganti pemain dengan orang lain? Tekan <b>Ganti dengan pemain lain</b> di kartu pemain itu.' : ''}`}`; kelas = 'pb-ok'; }
    else if (ai && !ai.segar) { kabar = '<b>Perubahan sudah diterima.</b> Data sedang dicek ulang otomatis. Kalau semuanya sesuai, tim langsung terverifikasi.' + (nCatatan ? ' Catatan di bawah adalah hasil pemeriksaan sebelum perubahan.' : ''); kelas = 'pb-ok'; }
    else if (!ai || ai.akhir === 'galat') kabar = 'Berkas tim kamu sedang diperiksa. Kalau ada data yang ingin diubah, kamu tetap bisa mengubahnya di bawah.';
    else if (!nCatatan) kabar = 'Dari pemeriksaan berkas tidak ada yang perlu diperbaiki. Kalau ada data yang ingin diubah, ubah di bawah.';
    else { kabar = `<b>Ada ${nCatatan} catatan.</b> Perbaiki yang ditandai di bawah, lalu tekan <b>Simpan Perubahan</b>.`; kelas = 'pb-perlu'; }
    if (lewat) {
      kabar = `<b>Masa perbaikan data sudah berakhir</b> (${esc(teksBatas())}). Data tim tidak bisa diubah lagi. Status tim saat ini: <b>${terverifikasi ? 'Terverifikasi' : 'Tidak terverifikasi'}</b>.`
        + `<br>Nomor WhatsApp kapten dan nickname pemain masih bisa diubah: <a href="ubah#${esc(kode)}.${esc(token)}">buka halaman Ubah Nomor &amp; Nick</a>.`;
      kelas = terverifikasi ? 'pb-ok' : 'pb-info';
    } else if (ubahSampai) kabar += `<br><small>Perbaikan data bisa dilakukan sampai ${esc(teksBatas())}.</small>`;
    const k = $('#pb-kabar'); k.className = 'pb-kabar ' + kelas; k.innerHTML = kabar;

    const st = $('#pb-saran-tim');
    st.innerHTML = saran.tim.map((s) => `<li>${esc(s.teks)}</li>`).join(''); st.hidden = !saran.tim.length;
    $('#pb-form').hidden = terkunci;
    if (terkunci) return;

    $('#pb-data-tim').innerHTML = bisaUbahTim() ? `<fieldset class="blok-pemain pb-pemain pb-tim-form"><legend>Data tim</legend>
        <details${saran.tim.length || timTerbuka ? ' open' : ''}><summary>Ubah nama tim, nomor WhatsApp kapten, atau desa</summary>
        <label class="isian">Nama tim<input type="text" id="pb-nama-tim" maxlength="60" value="${esc(d.nama_tim)}" autocomplete="off"></label>
        <label class="isian">Nomor WhatsApp kapten<input type="tel" id="pb-wa" inputmode="tel" maxlength="20" value="${esc(waTampil(d.wa_kapten))}" autocomplete="off"><small>Pesan panitia dikirim ke nomor ini.</small></label>
        <div class="isian">Desa yang diwakili
          <div class="pb-desa-kini" id="pb-desa-kini">${desaBaru ? `<b>Desa ${esc(desaBaru.desa)} (baru)</b><small>Kec. ${esc(desaBaru.kecamatan)}, ${esc(desaBaru.kabupaten)}, ${esc(desaBaru.provinsi)}</small><button type="button" class="tautan" id="pb-batal-desa">Batal ganti desa</button>` : `<b>Desa ${esc(d.desa)}</b><small>Kec. ${esc(d.kecamatan || '')}, ${esc(d.kabupaten)}, ${esc(d.provinsi)}</small><button type="button" class="tautan" id="pb-ganti-desa">Ganti desa</button>`}</div>
          <div class="pb-desa-pilih" id="pb-desa-pilih" hidden>
            <select id="pb-prov" aria-label="Provinsi"><option value="">Memuat provinsi...</option></select>
            <select id="pb-kab" aria-label="Kabupaten/kota" disabled><option value="">Pilih provinsi dulu</option></select>
            <input type="search" id="pb-cari-desa" placeholder="Pilih kabupaten/kota dulu" disabled autocomplete="off" aria-label="Cari desa">
            <div class="desa-daftar" id="pb-daftar-desa" hidden></div>
            <button type="button" class="tautan" id="pb-batal-desa">Batal ganti desa</button>
          </div>
          <small>Semua pemain harus berdomisili di kabupaten/kota yang sama dengan desa ini.</small></div>
        </details></fieldset>` : '';
    if (adaV16()) $('#pb-data-tim').insertAdjacentHTML('beforeend', `<fieldset class="blok-pemain pb-pemain pb-twibbon${!d.ada_twibbon && wajibV2() ? ' ada-catatan' : ''}"><legend>Bukti twibbon tim</legend>
        <p class="bantu">${d.ada_twibbon ? 'Screenshot post twibbon sudah ada. Unggah lagi hanya kalau mau mengganti.' : wajibV2() ? '<b>Belum ada.</b> Wajib 1 per tim: post foto/video bertwibbon di story atau feed Instagram dengan tag @esportsdesa.official, lalu unggah screenshot-nya.' : 'Tidak wajib untuk tim yang mendaftar sebelum 18 November, tapi boleh ditambahkan.'}
          <a href="twibbon.html" target="_blank" rel="noopener">Pasang foto di twibbon</a> · <a href="unduhan/twibbon-tednas-2027.png" download>unduh bingkainya</a></p>
        <label class="jatuhan"><input type="file" data-tw accept="image/jpeg,image/png">Screenshot post twibbon<small>Story/feed yang memperlihatkan twibbon dan tag @esportsdesa.official</small><span id="pb-tw-status">${twBaru ? `<span class="berkas-ok">${esc(twBaru.f.name)}</span>` : ''}</span></label>
      </fieldset>`);

    const per = new Map(saran.pemain.map((p) => [p.urutan, p.saran]));
    // Maksimal 2 cadangan (urutan 6 dan 7, migrasi 21); cadangan baru masuk ke slot kosong berikutnya.
    const nCadangan = d.pemain.filter((p) => p.urutan >= 6).length;
    $('#pb-pemain').innerHTML = d.pemain.map((p) => {
      if (gantiU.has(p.urutan)) return blokGanti(p);
      const s = per.get(p.urutan) || [], perlu = new Set(s.map((x) => x.kolom));
      const tanda = (k) => (perlu.has(k) ? ' perlu' : '');
      return `<fieldset class="blok-pemain pb-pemain${s.length ? ' ada-catatan' : ''}" data-u="${p.urutan}">
        <legend>${esc(SARAN.labelPemain(p.urutan))}: ${esc(p.nama)}</legend>
        ${s.length ? `<ul class="pb-saran">${s.map((x) => `<li>${esc(x.teks)}</li>`).join('')}</ul>` : '<p class="bantu">Tidak ada catatan untuk pemain ini.</p>'}
        <details ${s.length ? 'open' : ''}><summary>${s.length ? 'Perbaiki data pemain ini' : 'Ubah data pemain ini'}</summary>
          <label class="isian${tanda('nama')}">Nama lengkap sesuai kartu identitas
            <input type="text" data-nama maxlength="80" value="${esc(p.nama)}" autocomplete="off"></label>
          ${adaV16() && p.urutan > 1 ? `<label class="isian">Nomor WhatsApp pemain
            <input type="tel" data-wa inputmode="tel" maxlength="20" value="${esc(waTampil(p.wa))}" placeholder="08xxxxxxxxxx" autocomplete="off">${wajibV2() ? '' : '<small>Boleh dikosongkan untuk tim yang mendaftar sebelum 18 November.</small>'}</label>` : ''}
          <label class="isian">Jenis kartu identitas
            <select data-jenis>${JENIS_DOK.map(([v, t]) => `<option value="${v}" ${p.dokumen_jenis === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
          <div class="dua-unggah">${BERKAS.map(([kunci, , judul, ket, pdf]) => `<label class="jatuhan${tanda(kunci)}"><input type="file" data-file="${kunci}" accept="${pdf ? 'application/pdf,' : ''}image/jpeg,image/png">${esc(judul)}<small>${esc(kunci === 'izin' && p.ada_izin ? 'Sudah ada; unggah untuk mengganti' : ket)}</small><span data-status="${kunci}">${statusBerkas(p.urutan, kunci)}</span></label>`).join('')}</div>
          ${perlu.has('izin') ? `<p class="bantu">Format surat izin: ${U.unduhIzin}</p>` : ''}
          ${p.urutan >= 6 && bisaUbahTim() ? '<label class="pb-hapus"><input type="checkbox" data-hapus> Hapus pemain cadangan ini dari tim</label>' : ''}
        </details>
        ${bisaUbahTim() ? `<button type="button" class="tautan pb-ganti-buka" data-ganti-buka="${p.urutan}">Ganti dengan pemain lain</button>` : ''}
      </fieldset>`;
    }).join('') + (bisaUbahTim() && nCadangan < 2 ? (cadanganBaru ? blokCadanganBaru() : `<button type="button" class="btn btn-garis-gelap pb-tambah" id="pb-tambah-cadangan">+ Tambah pemain cadangan${nCadangan ? ' kedua' : ''} (maksimal 2)</button>`) : '');
    ringkas();
  }

  const slotCadangan = () => (data.pemain.some((p) => p.urutan === 6) ? 7 : 6);
  const statusBerkas = (u, kunci) => (berkas[u] && berkas[u][kunci] ? `<span class="berkas-ok">${esc(berkas[u][kunci].f.name)}</span>` : '');
  // Isian orang baru (cadangan baru atau pemain pengganti): semua kosong, 4 berkas wajib. Pemain 1 = nomor kapten di data tim.
  const isianOrangBaru = (u) => `
      <label class="isian">Nama lengkap sesuai kartu identitas<input type="text" data-nama maxlength="80" value="" autocomplete="off"></label>
      ${adaV16() && u > 1 ? `<label class="isian">Nomor WhatsApp pemain${wajibV2() ? ' *' : ''}<input type="tel" data-wa inputmode="tel" maxlength="20" value="" placeholder="08xxxxxxxxxx" autocomplete="off"></label>` : ''}
      <label class="isian">Jenis kartu identitas<select data-jenis>${JENIS_DOK.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label>
      <div class="dua-unggah">${BERKAS.map(([kunci, , judul, ket, pdf, wajib]) => `<label class="jatuhan"><input type="file" data-file="${kunci}" accept="${pdf ? 'application/pdf,' : ''}image/jpeg,image/png">${esc(judul)}${wajib ? ' *' : ''}<small>${esc(ket)}</small><span data-status="${kunci}">${statusBerkas(u, kunci)}</span></label>`).join('')}</div>
      <p class="bantu">Format surat izin: ${U.unduhIzin}</p>`;
  function blokCadanganBaru() {
    return `<fieldset class="blok-pemain pb-pemain pb-baru" data-u="${slotCadangan()}" data-baru>
      <legend>${esc(SARAN.labelPemain(slotCadangan()))} baru</legend>${isianOrangBaru(slotCadangan())}
      <button type="button" class="tautan" id="pb-batal-cadangan">Batal menambah cadangan</button>
    </fieldset>`;
  }
  function blokGanti(p) {
    const u = p.urutan;
    return `<fieldset class="blok-pemain pb-pemain pb-baru pb-ganti" data-u="${u}" data-ganti>
      <legend>${esc(SARAN.labelPemain(u))}: pengganti ${esc(p.nama)}</legend>
      <p class="bantu"><b>${esc(p.nama)}</b> keluar dari tim. Isi data orang yang menggantikannya dan unggah semua berkasnya (tanda *).${data.status === 'terverifikasi' ? ' Setelah disimpan, status tim kembali Menunggu sampai pemain pengganti selesai dicek otomatis; kalau semuanya sesuai, tim terverifikasi lagi.' : ''}${u === 1 ? ' Nomor WhatsApp kapten diubah di bagian Data tim.' : ''}</p>${isianOrangBaru(u)}
      <button type="button" class="tautan" data-ganti-batal="${u}">Batal, ${esc(p.nama)} tetap di tim</button>
    </fieldset>`;
  }

  /* ── pilih desa baru (sama dengan formulir daftar: provinsi → kabupaten/kota → cari desa) ── */
  const normal = (t) => t.toLowerCase().replace(/[^a-z0-9]/g, '');
  async function bukaPilihDesa() {
    $('#pb-desa-kini').hidden = true; $('#pb-desa-pilih').hidden = false;
    const p = await U.provinsi();
    $('#pb-prov').innerHTML = '<option value="">Pilih provinsi</option>' + p.map(([k, n]) => `<option value="${esc(k)}">${esc(n)}</option>`).join('');
  }
  function gambarDesa() {
    const mentah = $('#pb-cari-desa').value.trim(), q = normal(mentah);
    const cocok = desaSemua.filter((r) => !q || normal(r[1]).includes(q) || normal(r[2]).includes(q)).slice(0, 60);
    const daftar = $('#pb-daftar-desa'); daftar.hidden = false;
    daftar.innerHTML = cocok.map((r) => `<button type="button" class="desa-opsi" data-k="${esc(r[0])}">${esc(r[1])}<small>Kec. ${esc(r[2])}</small></button>`).join('') || `<div class="desa-info">"${esc(mentah)}" tidak ketemu.</div>`;
  }
  $('#pb-form').addEventListener('change', async (e) => {
    if (e.target.id === 'pb-prov') {
      const kab = $('#pb-kab'); kab.disabled = true; desaSemua = []; $('#pb-cari-desa').disabled = true; $('#pb-daftar-desa').hidden = true;
      if (!e.target.value) return;
      const k = await U.jsonData(`data/kab/${e.target.value}.json`);
      kab.innerHTML = '<option value="">Pilih kabupaten/kota</option>' + k.map(([a, n]) => `<option value="${esc(a)}">${esc(n)}</option>`).join(''); kab.disabled = false;
    } else if (e.target.id === 'pb-kab' && e.target.value) {
      desaSemua = await U.jsonData(`data/desa/${e.target.value}.json`);
      const c = $('#pb-cari-desa'); c.disabled = false; c.placeholder = `Ketik nama desa (ada ${U.angka(desaSemua.length)})`; gambarDesa(); c.focus();
    }
  });
  $('#pb-form').addEventListener('input', (e) => { if (e.target.id === 'pb-cari-desa') gambarDesa(); else ringkas(); });
  $('#pb-form').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'pb-ganti-desa') return bukaPilihDesa();
    if (b.id === 'pb-batal-desa') { desaBaru = null; simpanIsianLalu(gambar); return; }
    if (b.id === 'pb-tambah-cadangan') { cadanganBaru = true; simpanIsianLalu(gambar); return; }
    if (b.id === 'pb-batal-cadangan') { cadanganBaru = false; delete berkas[slotCadangan()]; simpanIsianLalu(gambar); return; }
    // Berkas yang dipilih sebelum berpindah mode milik orang yang lain, jadi dibuang.
    if (b.dataset.gantiBuka) { const u = Number(b.dataset.gantiBuka); gantiU.add(u); delete berkas[u]; simpanIsianLalu(gambar); $(`[data-u="${u}"][data-ganti] [data-nama]`)?.focus(); return; }
    if (b.dataset.gantiBatal) { const u = Number(b.dataset.gantiBatal); gantiU.delete(u); delete berkas[u]; simpanIsianLalu(gambar); return; }
    if (b.dataset.k) {
      const r = desaSemua.find((x) => x[0] === b.dataset.k); if (!r) return;
      const prov = $('#pb-prov'), kab = $('#pb-kab');
      desaBaru = { prov_kode: prov.value, provinsi: prov.selectedOptions[0].textContent, kab_kode: kab.value, kabupaten: kab.selectedOptions[0].textContent, kecamatan: r[2], desa_kode: r[0], desa: r[1] };
      $('#pb-desa-pilih').hidden = true; $('#pb-desa-kini').hidden = false;
      $('#pb-desa-kini').innerHTML = `<b>Desa ${esc(r[1])} (baru)</b><small>Kec. ${esc(r[2])}, ${esc(desaBaru.kabupaten)}, ${esc(desaBaru.provinsi)}</small><button type="button" class="tautan" id="pb-batal-desa">Batal ganti desa</button>`;
      ringkas();
    }
  });
  // Menggambar ulang daftar pemain tanpa kehilangan isian yang sudah diketik.
  function simpanIsianLalu(f) {
    const nilai = { tim: $('#pb-nama-tim')?.value, wa: $('#pb-wa')?.value, pemain: $$('[data-u]').map((b) => ({ u: b.dataset.u, baru: b.hasAttribute('data-baru'), ganti: b.hasAttribute('data-ganti'), nama: $('[data-nama]', b)?.value, jenis: $('[data-jenis]', b)?.value, waP: $('[data-wa]', b)?.value, hapus: $('[data-hapus]', b)?.checked })) };
    timTerbuka = Boolean($('#pb-data-tim details')?.open);
    f();
    if ($('#pb-nama-tim') && nilai.tim !== undefined) $('#pb-nama-tim').value = nilai.tim;
    if ($('#pb-wa') && nilai.wa !== undefined) $('#pb-wa').value = nilai.wa;
    for (const p of nilai.pemain) { const b = $(`[data-u="${p.u}"]${p.baru ? '[data-baru]' : ':not([data-baru])'}`); if (!b || b.hasAttribute('data-ganti') !== p.ganti) continue; if ($('[data-nama]', b)) $('[data-nama]', b).value = p.nama; if ($('[data-jenis]', b)) $('[data-jenis]', b).value = p.jenis; if ($('[data-wa]', b) && p.waP !== undefined) $('[data-wa]', b).value = p.waP; if ($('[data-hapus]', b)) $('[data-hapus]', b).checked = p.hapus; }
    ringkas();
  }

  /* Apa saja yang akan diubah, supaya kapten tahu tombol Simpan akan mengirim apa. */
  function perubahan() {
    const ubah = [], unggah = [], tim = {};
    if (bisaUbahTim()) {
      const nt = $('#pb-nama-tim').value.trim(), wa = $('#pb-wa').value.trim();
      if (nt !== data.nama_tim) tim.nama_tim = nt;
      if (waNormal(wa) !== data.wa_kapten) tim.wa = wa;
      if (desaBaru && desaBaru.desa_kode !== data.desa_kode) Object.assign(tim, desaBaru);
      if (twBaru) tim.twibbon_path = twBaru.path || '(diunggah saat simpan)';
    }
    for (const blok of $$('[data-u]')) {
      const u = Number(blok.dataset.u), baru = blok.hasAttribute('data-baru'), ganti = blok.hasAttribute('data-ganti'), p = data.pemain.find((x) => x.urutan === u);
      const x = { urutan: u };
      if ($('[data-hapus]', blok)?.checked) { ubah.push({ urutan: u, hapus: true }); continue; }
      const nama = $('[data-nama]', blok).value.trim(), jenis = $('[data-jenis]', blok).value;
      const waIn = $('[data-wa]', blok), waP = waIn ? waNormal(waIn.value) : undefined;
      if (baru || ganti) { Object.assign(x, { [baru ? 'baru' : 'ganti']: true, nama, dokumen_jenis: jenis }); if (waP !== undefined) x.wa = waP; }
      else {
        if (nama !== p.nama) x.nama = nama; if (jenis !== p.dokumen_jenis) x.dokumen_jenis = jenis;
        if (waP !== undefined && (waP || null) !== (p.wa || null)) x.wa = waP;
      }
      for (const [kunci, kolom] of BERKAS) if (berkas[u] && berkas[u][kunci]) unggah.push({ x, u, kunci, kolom });
      if (baru || ganti || Object.keys(x).length > 1 || unggah.some((t) => t.x === x)) ubah.push(x);
    }
    return { ubah, unggah, tim };
  }
  function ringkas() {
    const { ubah, unggah, tim } = perubahan(), nTim = Object.keys(tim).length ? 1 : 0;
    const nGanti = ubah.filter((x) => x.ganti).length, nUbah = ubah.length - nGanti;
    const bagian = [nTim && 'data tim', unggah.length && `${unggah.length} berkas baru`, nUbah && `${nUbah} pemain diubah`, nGanti && `${nGanti} pemain diganti`].filter(Boolean);
    $('#pb-ringkas').textContent = bagian.length ? bagian.join(', ') : 'Belum ada yang diubah';
  }

  $('#pb-form').addEventListener('change', async (e) => {
    if (e.target.matches('[data-tw]')) {
      const f = e.target.files && e.target.files[0]; if (!f) return;
      if (!FOTO.includes(f.type)) { galat('Screenshot twibbon harus JPG atau PNG.'); return; }
      if (f.size > MAKS_FOTO_ASLI) { galat('Gambarnya terlalu besar. Coba screenshot ulang.'); return; }
      galat(''); $('#pb-tw-status').textContent = 'Menyiapkan...';
      const siap = await U.kecilkanFoto(f);
      if (siap.size > MAKS_BERKAS) { $('#pb-tw-status').textContent = ''; galat('Berkasnya masih lebih dari 5 MB. Coba screenshot ulang.'); return; }
      twBaru = { f: siap, path: '' };
      $('#pb-tw-status').innerHTML = `<span class="berkas-ok">${esc(siap.name)}</span>`;
      ringkas(); return;
    }
    const blok = e.target.closest('[data-u]'); if (!blok) return;
    if (e.target.matches('[data-jenis], [data-hapus]')) { ringkas(); return; }
    const kunci = e.target.dataset.file, f = e.target.files && e.target.files[0];
    if (!kunci || !f) return;
    const u = Number(blok.dataset.u), bolehPdf = kunci === 'dok' || kunci === 'izin';
    if (!FOTO.includes(f.type) && !(bolehPdf && f.type === 'application/pdf')) {
      galat(bolehPdf ? 'Berkas ini harus berupa foto (JPG/PNG) atau PDF.' : 'Screenshot harus JPG atau PNG.'); return;
    }
    if (f.size > (f.type === 'application/pdf' ? MAKS_BERKAS : MAKS_FOTO_ASLI)) {
      galat(f.type === 'application/pdf' ? 'PDF-nya lebih dari 5 MB. Perkecil dulu ya.' : 'Fotonya terlalu besar. Coba foto ulang.'); return;
    }
    galat('');
    const status = $(`[data-status="${kunci}"]`, blok);
    status.textContent = 'Menyiapkan...';
    const siap = await U.kecilkanFoto(f);
    if (siap.size > MAKS_BERKAS) { status.textContent = ''; galat('Berkasnya masih lebih dari 5 MB. Coba foto ulang.'); return; }
    (berkas[u] = berkas[u] || {})[kunci] = { f: siap, path: '' };
    status.innerHTML = `<span class="berkas-ok">${esc(siap.name)}</span>`;
    ringkas();
  });

  $('#pb-form').onsubmit = async (e) => {
    e.preventDefault();
    if (sibuk) return;
    galat('');
    if (revisiLewat()) { galat(PESAN_GALAT.REVISI_DITUTUP); return; }
    const { ubah, unggah, tim } = perubahan();
    if (!ubah.length && !Object.keys(tim).length) { galat('Belum ada yang diubah. Ganti data atau unggah berkas baru dulu.'); return; }
    if (tim.nama_tim !== undefined && tim.nama_tim.length < 2) { galat(PESAN_GALAT.NAMA_TIM_TIDAK_VALID); return; }
    if (tim.wa !== undefined && !/^628\d{7,12}$/.test(waNormal(tim.wa))) { galat(PESAN_GALAT.WA_TIDAK_VALID); return; }
    const waSalah = ubah.find((x) => x.wa !== undefined && ((x.wa && !/^628\d{7,12}$/.test(x.wa)) || (!x.wa && wajibV2())));
    if (waSalah) { galat(`Nomor WhatsApp ${SARAN.labelPemain(waSalah.urutan).toLowerCase()} ${waSalah.wa ? 'belum benar. Contoh: 0812xxxxxxx.' : 'wajib diisi.'}`); return; }
    const pendek = ubah.find((x) => x.nama !== undefined && x.nama.length < 2);
    if (pendek) { galat(`Nama ${SARAN.labelPemain(pendek.urutan).toLowerCase()} minimal 2 huruf.`); return; }
    for (const x of ubah.filter((y) => y.baru || y.ganti)) {
      const kurang = BERKAS.filter(([k, , , , , wajib]) => wajib && !(berkas[x.urutan] && berkas[x.urutan][k])).map((b) => b[2]);
      if (kurang.length) { galat(`${x.baru ? 'Pemain cadangan baru' : `Pengganti ${SARAN.labelPemain(x.urutan).toLowerCase()}`} belum lengkap: ${kurang.join(', ')}.`); return; }
    }
    if (ubah.some((x) => x.hapus) && !confirm('Hapus pemain cadangan dari tim? Data dan berkasnya ikut dilepas dari tim ini.')) return;
    const nGanti = ubah.filter((x) => x.ganti).length;
    if (nGanti && data.status === 'terverifikasi' && !confirm(`Ganti ${nGanti} pemain? Status tim kembali Menunggu sampai pemain pengganti selesai dicek otomatis (biasanya beberapa menit sampai 1 jam). Kalau berkasnya sesuai, tim terverifikasi lagi.`)) return;
    sibuk = true;
    const tombol = $('#pb-simpan'); tombol.disabled = true;
    try {
      // Dua berkas sekaligus, seperti di halaman daftar. Yang sudah terunggah tidak diulang saat Simpan ditekan lagi.
      const antre = unggah.filter((t) => !berkas[t.u][t.kunci].path);
      let selesai = unggah.length - antre.length;
      if (unggah.length) tombol.textContent = `Mengunggah ${selesai} dari ${unggah.length}...`;
      const kerja = async () => {
        while (antre.length) {
          const t = antre.shift(), b = berkas[t.u][t.kunci];
          try { b.path = await DB.unggahDokumen(b.f); }
          catch (err) { antre.length = 0; err.berkas = `${BERKAS.find((x) => x[0] === t.kunci)[2]} ${SARAN.labelPemain(t.u)}`; throw err; }
          tombol.textContent = `Mengunggah ${++selesai} dari ${unggah.length}...`;
        }
      };
      await Promise.all([kerja(), kerja()]);
      for (const t of unggah) t.x[t.kolom] = berkas[t.u][t.kunci].path;
      if (twBaru) {
        if (!twBaru.path) {
          try { twBaru.path = await DB.unggahDokumen(twBaru.f); } catch (err) { err.berkas = 'screenshot post twibbon'; throw err; }
        }
        tim.twibbon_path = twBaru.path;
      }
      tombol.textContent = 'Menyimpan...';
      await DB.ubahSimpan(data.kode, token, ubah, Object.keys(tim).length ? tim : null);
      await muat(nGanti ? 'ganti' : true);
      window.scrollTo(0, 0);
    } catch (err) {
      galat((teksGalat(err) || 'Belum tersimpan. Cek koneksi lalu coba lagi.') + (err.berkas ? ` (berkas: ${err.berkas})` : ''));
    } finally { sibuk = false; tombol.disabled = false; tombol.textContent = 'Simpan Perubahan'; }
  };

  muat();
})();
