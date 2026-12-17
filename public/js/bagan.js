/* Bagan TEDNas dari MZone (API /tednas/lapor/bagan): per bagian A–D dan babak, dengan kode tim supaya kapten
   mudah mencocokkan lawan saat melapor. Pencarian kode/nama menampilkan semua laga tim itu. Diperbarui tiap menit.
   Klik nama tim = chat WhatsApp kaptennya: khusus kapten yang sudah masuk (kode tim + WA kapten, sesi sama dengan
   Lapor Hasil); nomor diambil satu per satu dari /tednas/lapor/kontak, tidak pernah ikut di data bagan publik. */
(function () {
  const { $, esc } = U;
  const C = window.APP_CONFIG || {};
  const lokal = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const API = (lokal && new URLSearchParams(location.search).get('api')) || C.MZONE_API || 'https://jaring-ai.com/mzone/api/v1';
  const BAGIAN = ['A', 'B', 'C', 'D'];
  // Laga yang disiarkan langsung (hasil undian panitia, sama dengan PDF bagan).
  const LIVE = new Set(['M1-21', 'M1-100', 'M1-190', 'M1-194', 'M2-3', 'M2-44', 'M3-34', 'M3-63', 'M4-5', 'M4-16', 'M5-10', 'M5-16', 'M6-2', 'M6-3', 'M7-3', 'M7-4', 'M8-1', 'M8-2', 'TP-1']);
  // Bagan dibagikan panitia Kamis 17 Des 2026 pukul 18.00 WIB; sebelum itu halaman hanya menampilkan jamnya.
  // ?pratinjau=1 untuk panitia memeriksa tampilan sebelum jam itu.
  const BUKA = Date.parse('2026-12-17T11:00:00Z');
  const pratinjau = new URLSearchParams(location.search).has('pratinjau');
  const KUNCI = 'tednas_lapor_token';
  // 17 Des 2026 (migrasi 26): kapten yang salah mengisi nomor saat daftar menggantinya sendiri di esportsdesa.id/ubah,
  // masuk pakai nomor salah satu pemain timnya. Tim tanpa nomor pemain lain: panitia (admin: tombol Ganti di kolom WA).
  const SALAH_NOMOR = 'Nomor kapten salah waktu daftar? Ganti sendiri di <a href="ubah">esportsdesa.id/ubah</a>: masuk pakai kode tim dan nomor WhatsApp salah satu pemain timmu.';
  let data = null, bagian = 'A', babak = null, saya = null;

  const jam = (iso) => {
    const d = new Date(iso), z = { timeZone: 'Asia/Jakarta' };
    return `${d.toLocaleDateString('id-ID', { ...z, weekday: 'short', day: 'numeric', month: 'short' })} ${d.toLocaleTimeString('id-ID', { ...z, hour: '2-digit', minute: '2-digit' }).replace(':', '.')}`;
  };
  const jumlahBabak = (r) => data.matches.filter((m) => m.bracket === 'MAIN' && m.round === r).length;
  /* Bagian sebuah laga: posisinya dalam babak (babak 1 = 64 laga per bagian). Pendahuluan ikut laga babak 1-nya. */
  function bagianOf(m) {
    if (m.bracket !== 'MAIN') return 'F';
    if (m.round === 0) return BAGIAN[Math.floor((Math.ceil(m.position / 2) - 1) / (jumlahBabak(1) / 4))];
    const n = jumlahBabak(m.round);
    return n >= 4 ? BAGIAN[Math.floor((m.position - 1) / (n / 4))] : 'F';
  }

  function sisi(m, s) {
    const t = m[s], menang = m.winner === s.toUpperCase();
    const skor = m[`score${s.toUpperCase()}`];
    if (!t) return `<div class="bg-sisi kosong"><span>${esc(m[`hint${s.toUpperCase()}`] || 'Menunggu')}</span></div>`;
    return `<div class="bg-sisi ${m.done ? (menang ? 'menang' : 'kalah') : ''}"><small>${esc(t.code)}</small><button type="button" class="bg-nama" data-kode="${esc(t.code)}" data-nama="${esc(t.name)}" title="Chat WhatsApp kapten ${esc(t.name)}">${esc(t.name)}</button><em>${skor === null ? '' : skor}</em></div>`;
  }
  function kartu(m) {
    return `<article class="bg-laga"><p><span>${esc(m.label)} · laga ${esc(m.key)}</span>${LIVE.has(m.key) ? '<span class="bg-live">LIVE</span>' : ''}<span>${m.done ? (m.walkover ? 'WO' : 'Selesai') : m.scheduledAt ? jam(m.scheduledAt) : ''}</span></p>${sisi(m, 'a')}${sisi(m, 'b')}</article>`;
  }

  function gambar() {
    if (!data.started) { $('#isi').innerHTML = '<p class="kartu">Bagan dibuka panitia sebelum babak 1 dimulai. Pantau halaman ini dan grup WhatsApp peserta.</p>'; return; }
    const q = $('#cari').value.trim().toLowerCase();
    let laga;
    if (q) {
      laga = data.matches.filter((m) => [m.a, m.b].some((t) => t && (t.code.toLowerCase().includes(q) || t.name.toLowerCase().includes(q))));
      $('#tab').hidden = true; $('#babak').hidden = true;
    } else {
      $('#tab').hidden = false; $('#babak').hidden = false; $('#babak').disabled = bagian === 'F';
      laga = data.matches.filter((m) => bagianOf(m) === bagian && (bagian === 'F' || m.round === babak || (babak === 1 && m.round === 0)));
    }
    $('#isi').innerHTML = laga.length ? `<div class="bg-grid">${laga.map(kartu).join('')}</div>` : '<p class="kosong">Tidak ada laga yang cocok.</p>';
  }

  function pasangKontrol() {
    const rounds = [...new Set(data.matches.filter((m) => m.bracket === 'MAIN' && m.round >= 1 && jumlahBabak(m.round) >= 4).map((m) => m.round))];
    const nama = (r) => data.matches.find((m) => m.round === r && m.bracket === 'MAIN').label;
    // Babak bawaan: babak terawal yang masih punya laga belum selesai.
    const jalan = rounds.find((r) => data.matches.some((m) => m.round === r && !m.done)) || rounds[rounds.length - 1];
    if (babak === null) babak = jalan;
    $('#babak').innerHTML = rounds.map((r) => `<option value="${r}" ${r === babak ? 'selected' : ''}>${esc(nama(r))}</option>`).join('');
    $('#tab').innerHTML = [...BAGIAN.map((b) => [b, `Bagian ${b}`]), ['F', 'Semifinal & Final']].map(([k, n]) => `<button type="button" role="tab" aria-selected="${k === bagian}" data-b="${k}">${n}</button>`).join('');
  }

  async function muat() {
    const sisa = BUKA - Date.now();
    if (sisa > 0 && !pratinjau) {
      $('#isi').innerHTML = '<p class="kartu"><b>Bagan dibagikan hari ini, Kamis 17 Desember 2026 pukul 18.00 WIB.</b><br>Halaman ini terbuka sendiri pada jam itu. Siapkan kode timmu (TED-xxxxx) untuk mencari lawan.</p>';
      $('#segar').textContent = '';
      $('#tab').hidden = true; $('#babak').hidden = true; $('#cari').disabled = true;
      setTimeout(muat, Math.min(sisa + 1500, 3600000));
      return;
    }
    $('#cari').disabled = false;
    try {
      const r = await fetch(`${API}/tednas/lapor/bagan`);
      if (!r.ok) throw new Error();
      data = await r.json();
      if (data.started) pasangKontrol();
      gambar();
      $('#segar').textContent = `Diperbarui ${new Date().toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' }).replace(':', '.')} WIB · otomatis tiap menit`;
    } catch (e) {
      $('#segar').textContent = data ? 'Gagal memperbarui, mencoba lagi sebentar lagi.' : 'Bagan gagal dimuat. Coba muat ulang halaman ini.';
    }
    setTimeout(muat, 60000);
  }

  /* ---------- Chat WhatsApp kapten ---------- */
  const dlg = $('#d-kontak');
  async function panggil(path, opsi = {}) {
    const token = localStorage.getItem(KUNCI), headers = { ...(opsi.headers || {}) };
    if (token) headers['x-tim-token'] = token;
    let r;
    try { r = await fetch(API + path, { ...opsi, headers }); } catch (e) { throw new Error('Tidak tersambung ke server. Periksa internet lalu coba lagi.'); }
    const isi = await r.json().catch(() => ({}));
    if (r.status === 401) { localStorage.removeItem(KUNCI); saya = null; throw Object.assign(new Error(isi.message || 'Masuk lagi.'), { masuk: true }); }
    if (r.status === 429) throw new Error('Terlalu sering. Tunggu beberapa menit lalu coba lagi.');
    if (!r.ok) throw new Error(isi.message || 'Gagal. Coba lagi sebentar.');
    return isi;
  }
  const tutup = '<div class="dialog-aksi"><button type="button" class="btn btn-garis-gelap btn-kecil" data-tutup>Tutup</button></div>';
  function formMasuk(t, pesan) {
    dlg.innerHTML = `<h3 id="k-judul">Chat kapten ${esc(t.nama)}</h3><p class="bantu">Khusus kapten peserta. Masuk dulu pakai kode timmu dan nomor WhatsApp kapten yang didaftarkan, sama seperti di Lapor Hasil. Cukup sekali di HP ini.</p>
      <form id="k-masuk" novalidate><label class="isian">Kode timmu<input type="text" id="k-kode" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="TED-00123" maxlength="16"></label>
      <label class="isian">Nomor WhatsApp kapten<input type="tel" id="k-wa" inputmode="tel" autocomplete="off" placeholder="0812..."></label>
      <p class="salah" id="k-salah" role="alert" ${pesan ? '' : 'hidden'}>${esc(pesan || '')}</p>
      <div class="dialog-aksi"><button type="button" class="btn btn-garis-gelap btn-kecil" data-tutup>Batal</button><button type="submit" class="btn btn-emas btn-kecil" id="k-tombol">Masuk</button></div></form>`;
    $('#k-masuk').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const b = $('#k-tombol'); b.disabled = true; b.textContent = 'Memeriksa...';
      try {
        const r = await panggil('/tednas/lapor/masuk', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: $('#k-kode').value, phone: $('#k-wa').value }) });
        localStorage.setItem(KUNCI, r.token); saya = { code: r.team.code, name: r.team.name };
        tampilKontak(t);
      } catch (e) { const s = $('#k-salah'); s.innerHTML = esc(e.message) + (/bukan nomor kapten/i.test(e.message) ? ' ' + SALAH_NOMOR : ''); s.hidden = false; b.disabled = false; b.textContent = 'Masuk'; }
    });
    $('#k-kode').focus();
  }
  async function tampilKontak(t) {
    dlg.innerHTML = `<h3 id="k-judul">Chat kapten ${esc(t.nama)}</h3><p class="bantu">Memuat nomor kapten...</p>`;
    if (!dlg.open) dlg.showModal();
    if (!localStorage.getItem(KUNCI)) return formMasuk(t);
    try {
      if (!saya) { const tim = await panggil('/tednas/lapor'); saya = { code: tim.code, name: tim.name }; }
      if (saya.code === t.kode) { dlg.innerHTML = `<h3 id="k-judul">${esc(t.nama)}</h3><p class="bantu">Ini timmu sendiri (${esc(t.kode)}).</p>${tutup}`; return; }
      const k = await panggil(`/tednas/lapor/kontak/${encodeURIComponent(t.kode)}`);
      if (!k.whatsapp) { dlg.innerHTML = `<h3 id="k-judul">Chat kapten ${esc(k.name)}</h3><p class="bantu">Nomor WhatsApp kapten tim ini tidak tercatat. Hubungi lewat grup WhatsApp peserta.</p>${tutup}`; return; }
      const teks = `Halo kapten ${k.name} (${k.code}), saya kapten ${saya.name} (${saya.code}), peserta TEDNas 2027.`;
      dlg.innerHTML = `<h3 id="k-judul">Chat kapten ${esc(k.name)}</h3><p class="bantu">${esc(k.code)} · nomor kapten yang didaftarkan. Pakai untuk urusan laga saja, misalnya koordinasi room.</p>
        <div class="dialog-aksi"><button type="button" class="btn btn-garis-gelap btn-kecil" data-tutup>Tutup</button><a class="btn btn-wa btn-kecil" href="https://wa.me/${esc(k.whatsapp)}?text=${encodeURIComponent(teks)}" target="_blank" rel="noopener">Chat WhatsApp Kapten</a></div>
        <p class="bantu" style="margin-top:10px">Masuk sebagai ${esc(saya.name)} (${esc(saya.code)}). <button type="button" class="tautan" data-keluar>Bukan timmu?</button></p>`;
    } catch (e) {
      if (e.masuk) return formMasuk(t, 'Masuk lagi pakai kode timmu.');
      dlg.innerHTML = `<h3 id="k-judul">Chat kapten ${esc(t.nama)}</h3><p class="salah" role="alert">${esc(e.message)}</p>${tutup}`;
    }
  }
  $('#isi').addEventListener('click', (ev) => { const b = ev.target.closest('.bg-nama'); if (b) tampilKontak({ kode: b.dataset.kode, nama: b.dataset.nama }); });
  dlg.addEventListener('click', (ev) => {
    if (ev.target === dlg || ev.target.closest('[data-tutup]')) dlg.close();
    else if (ev.target.closest('[data-keluar]')) { localStorage.removeItem(KUNCI); saya = null; dlg.close(); }
  });

  $('#tab').addEventListener('click', (ev) => { const b = ev.target.closest('[data-b]'); if (!b) return; bagian = b.dataset.b; pasangKontrol(); gambar(); });
  $('#babak').addEventListener('change', () => { babak = Number($('#babak').value); gambar(); });
  let tunda; $('#cari').addEventListener('input', () => { clearTimeout(tunda); tunda = setTimeout(() => data && data.started && gambar(), 150); });
  const kode = new URLSearchParams(location.search).get('kode'); if (kode) $('#cari').value = kode;
  muat();
})();
