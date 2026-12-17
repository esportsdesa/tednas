/* Halaman Lapor Hasil: kapten membuka laga timnya dengan kode tim + nomor WhatsApp kapten, lalu mengirim
   screenshot kemenangan. Semua data dan pemeriksaannya di MZone (API /tednas/lapor): screenshot diterima dulu,
   dibaca AI wasit di antrean, lalu bagan maju. Token tim disimpan di browser ini supaya tidak mengisi ulang. */
(function () {
  const { $, esc } = U;
  const C = window.APP_CONFIG || {};
  const lokal = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  // Uji lokal boleh menunjuk API lain lewat ?api=...; situs asli selalu ke MZone produksi.
  const API = (lokal && new URLSearchParams(location.search).get('api')) || C.MZONE_API || 'https://jaring-ai.com/mzone/api/v1';
  const KUNCI = 'tednas_lapor_token';
  const SEGAR_CEPAT = 6000, SEGAR_BIASA = 60000;
  let token = localStorage.getItem(KUNCI), tim = null, tunda = null, sibuk = false;

  const jam = (iso) => {
    const d = new Date(iso), z = { timeZone: 'Asia/Jakarta' };
    return `${d.toLocaleDateString('id-ID', { ...z, weekday: 'long', day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString('id-ID', { ...z, hour: '2-digit', minute: '2-digit' }).replace(':', '.')} WIB`;
  };

  async function api(path, opsi = {}) {
    const headers = { ...(opsi.headers || {}) };
    if (token) headers['x-tim-token'] = token;
    let r;
    try { r = await fetch(API + path, { ...opsi, headers }); } catch (e) { throw new Error('Tidak tersambung ke server. Periksa internet lalu coba lagi.'); }
    const isi = await r.json().catch(() => ({}));
    if (r.status === 401) { keluar(); throw new Error(isi.message || 'Isi kode tim lagi.'); }
    if (r.status === 429) throw new Error('Terlalu sering mencoba. Tunggu beberapa menit.');
    if (!r.ok) throw Object.assign(new Error(isi.message || 'Gagal. Coba lagi sebentar.'), { rincian: isi.details });
    return isi;
  }

  /* Screenshot diperkecil di HP sebelum dikirim: hemat kuota, nickname tetap terbaca. */
  async function kecilkan(f) {
    try {
      const g = await createImageBitmap(f), s = Math.min(1, 1920 / Math.max(g.width, g.height));
      const c = document.createElement('canvas'); c.width = Math.round(g.width * s); c.height = Math.round(g.height * s);
      c.getContext('2d').drawImage(g, 0, 0, c.width, c.height); g.close();
      const b = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.85));
      if (b && b.size < f.size) return b;
    } catch (e) { /* format tak terbaca peramban: dikirim apa adanya */ }
    return f;
  }

  const NAMA_STATUS = { WAITING_OPPONENT: 'Menunggu lawan', SCHEDULED: 'Terjadwal', OPEN: 'Saatnya main', IN_REVIEW: 'Diperiksa wasit', WON: 'Menang', LOST: 'Kalah' };
  const KELAS = { WON: 'terverifikasi', LOST: 'bahaya', OPEN: 'terjadwal', IN_REVIEW: 'menunggu' };

  function kirimanHtml(s) {
    if (!s) return '';
    if (s.status === 'QUEUED') return `<p class="lp-kiriman antre">Screenshot diterima, menunggu giliran diperiksa AI wasit${s.ahead ? ` (${s.ahead} laporan lebih dulu)` : ''}. Halaman ini diperbarui sendiri.</p>`;
    if (s.status === 'READING') return '<p class="lp-kiriman antre">AI wasit sedang membaca screenshot...</p>';
    if (s.status === 'ACCEPTED') return `<p class="lp-kiriman ok">${esc(s.message || 'Hasil tercatat.')}</p>`;
    if (s.status === 'REFEREE') return '<p class="lp-kiriman antre">Diteruskan ke wasit. Hasilnya diputuskan wasit dan muncul di sini.</p>';
    return `<p class="lp-kiriman tolak"><b>Ditolak:</b> ${esc(s.message || 'Screenshot tidak bisa dipakai.')}</p>`;
  }

  function lagaHtml(m) {
    const lawan = m.opponent ? `<b>${esc(m.opponent)}</b>` : `<span class="lp-hint">${esc(m.opponentHint || 'belum ada')}</span>`;
    const skor = m.score ? ` <span class="lp-skor">${m.score.mine}–${m.score.theirs}${m.walkover ? ' (WO)' : ''}</span>` : '';
    const room = m.room && (m.room.id || m.room.password || m.room.link)
      ? `<div class="lp-room"><div><small>Room ID</small><b>${esc(m.room.id || '-')}</b></div><div><small>Password</small><b>${esc(m.room.password || '-')}</b></div>${m.room.link ? `<p><a href="${esc(m.room.link)}" target="_blank" rel="noopener">Buka undangan room</a></p>` : ''}${m.room.note ? `<p>${esc(m.room.note)}</p>` : ''}</div>`
      : m.room ? '<p class="bantu">Room ID dan password belum diisi panitia. Pantau grup WhatsApp peserta.</p>'
        : m.roomOpensAt && (m.state === 'SCHEDULED' || m.state === 'OPEN') ? `<p class="bantu">Room ID dan password muncul di sini mulai ${jam(m.roomOpensAt)}.</p>` : '';
    const sedang = m.submission && (m.submission.status === 'QUEUED' || m.submission.status === 'READING');
    const kirim = m.state === 'OPEN' && !sedang
      ? `<div class="lp-kirim" data-laga="${m.id}">
          <label class="jatuhan">Pilih screenshot kemenangan
            <input type="file" accept="image/*" data-pilih>
            <small>Layar VICTORY${m.bestOf > 1 ? ` game ${(m.score ? m.score.mine + m.score.theirs : 0) + 1}` : ''}, dari HP pemain timmu.</small>
          </label>
          <div class="pratinjau" data-pratinjau hidden></div>
          <button type="button" class="btn btn-emas" data-kirim disabled>Kirim ke AI Wasit</button>
          ${m.canAskReferee ? '<button type="button" class="btn btn-garis-gelap" data-wasit>Minta Wasit Memeriksa</button>' : ''}
        </div>` : '';
    const keberatan = m.canObject
      ? `<details class="lp-keberatan" data-laga="${m.id}"><summary>Ada yang keliru dengan hasil ini?</summary>
          <label class="isian">Apa yang keliru?<textarea rows="3" maxlength="1000" data-alasan placeholder="Contoh: skornya terbalik, timku yang menang. Screenshot terlampir."></textarea><small>Minimal 20 karakter. Wasit yang memutuskan.</small></label>
          <label class="jatuhan">Bukti (opsional)<input type="file" accept="image/*" data-bukti><small>Screenshot hasil yang benar.</small></label>
          <button type="button" class="btn btn-bahaya" data-keberatan>Kirim Keberatan</button></details>` : '';
    return `<article class="kartu lp-laga ${m.state === 'OPEN' ? 'aktif' : ''}">
      <p class="lp-babak">${esc(m.round)} · laga ${esc(m.key)}${m.bestOf > 1 ? ` · Bo${m.bestOf}` : ''}<span class="lencana ${KELAS[m.state] || ''}">${NAMA_STATUS[m.state] || ''}</span></p>
      <p class="lp-lawan">Lawan: ${lawan}${skor}</p>
      ${m.scheduledAt && m.state !== 'WON' && m.state !== 'LOST' ? `<p class="lp-jam">${jam(m.scheduledAt)}</p>` : ''}
      ${room}${kirimanHtml(m.submission)}${kirim}${keberatan}
      <p class="salah" data-salah role="alert" hidden></p>
    </article>`;
  }

  function gambar() {
    $('#masuk').hidden = true; $('#muat').hidden = true; $('#tim').hidden = false;
    $('#tim-kode').textContent = tim.code; $('#tim-nama').textContent = tim.name;
    const nasib = !tim.started
      ? '<p class="kartu">Bagan belum dibuka panitia. Laga timmu muncul di sini begitu turnamen dimulai.</p>'
      : tim.outcome === 'ELIMINATED' ? '<p class="kartu">Perjalanan timmu sudah selesai. Terima kasih sudah bertanding!</p>'
        : tim.outcome === 'CHAMPION' ? '<p class="kartu"><b>Selamat, timmu juara TEDNas 2027!</b></p>' : '';
    $('#nasib').innerHTML = nasib;
    $('#laga').innerHTML = tim.matches.map(lagaHtml).join('');
    $('#segar').textContent = `Diperbarui ${new Date().toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' }).replace(':', '.')} WIB`;
  }

  function jadwalkan() {
    clearTimeout(tunda);
    const antre = tim && tim.matches.some((m) => m.submission && (m.submission.status === 'QUEUED' || m.submission.status === 'READING'));
    tunda = setTimeout(segarkan, antre ? SEGAR_CEPAT : SEGAR_BIASA);
  }

  async function segarkan() {
    if (!token || sibuk || document.hidden) return jadwalkan();
    // Jangan menimpa formulir yang sedang diisi.
    if (document.activeElement && document.activeElement.closest('.lp-keberatan, .lp-kirim')) return jadwalkan();
    try { tim = await api('/tednas/lapor'); gambar(); } catch (e) { if (token) $('#segar').textContent = e.message; }
    jadwalkan();
  }

  function keluar() {
    token = null; tim = null; localStorage.removeItem(KUNCI); clearTimeout(tunda);
    $('#tim').hidden = true; $('#muat').hidden = true; $('#masuk').hidden = false;
  }

  $('#masuk').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const s = $('#masuk-salah'), b = $('#masuk-tombol');
    s.hidden = true; b.disabled = true; b.textContent = 'Memeriksa...';
    try {
      const r = await api('/tednas/lapor/masuk', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: $('#kode').value, phone: $('#wa').value }) });
      token = r.token; tim = r.team; localStorage.setItem(KUNCI, token); gambar(); jadwalkan();
    } catch (e) {
      s.textContent = e.message; s.hidden = false;
    } finally { b.disabled = false; b.textContent = 'Buka Laga Timku'; }
  });

  $('#keluar').addEventListener('click', keluar);

  const salahDi = (el, pesan) => { const s = el.closest('.lp-laga').querySelector('[data-salah]'); s.textContent = pesan || ''; s.hidden = !pesan; };
  const dipilih = new WeakMap();

  $('#laga').addEventListener('change', (ev) => {
    const i = ev.target;
    if (!i.matches('[data-pilih], [data-bukti]')) return;
    const f = i.files && i.files[0];
    salahDi(i, '');
    if (!f) return;
    if (!/^image\//.test(f.type)) { salahDi(i, 'Pilih gambar screenshot (JPG atau PNG).'); return; }
    dipilih.set(i.closest('[data-laga]'), f);
    if (i.matches('[data-pilih]')) {
      const blok = i.closest('[data-laga]'), p = blok.querySelector('[data-pratinjau]');
      p.hidden = false; p.innerHTML = `<img alt="" src="${URL.createObjectURL(f)}"><span>${esc(f.name)}</span>`;
      blok.querySelector('[data-kirim]').disabled = false;
    }
  });

  $('#laga').addEventListener('click', async (ev) => {
    const t = ev.target.closest('[data-kirim], [data-wasit], [data-keberatan]');
    if (!t) return;
    const blok = t.closest('[data-laga]'), laga = blok.dataset.laga;
    salahDi(t, ''); sibuk = true; t.disabled = true;
    const semula = t.textContent;
    try {
      if (t.matches('[data-kirim]')) {
        t.textContent = 'Mengirim...';
        const f = await kecilkan(dipilih.get(blok));
        tim = await api(`/tednas/lapor/hasil?laga=${encodeURIComponent(laga)}`, { method: 'POST', headers: { 'content-type': f.type || 'image/jpeg' }, body: f });
      } else if (t.matches('[data-wasit]')) {
        if (!confirm('Teruskan ke wasit? Hasil laga ini diputuskan wasit dari screenshot yang sudah dikirim.')) return;
        tim = await api('/tednas/lapor/wasit', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ matchId: laga }) });
      } else {
        const alasan = blok.querySelector('[data-alasan]').value.trim();
        if (alasan.length < 20) throw new Error('Jelaskan minimal 20 karakter.');
        t.textContent = 'Mengirim...';
        let evidence;
        const f = dipilih.get(blok);
        if (f) {
          const k = await kecilkan(f);
          evidence = (await api('/tednas/lapor/bukti', { method: 'POST', headers: { 'content-type': k.type || 'image/jpeg' }, body: k })).evidence;
        }
        tim = await api('/tednas/lapor/keberatan', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ matchId: laga, reason: alasan, ...(evidence ? { evidence } : {}) }) });
      }
      gambar();
    } catch (e) {
      salahDi(t, e.message); t.disabled = false; t.textContent = semula;
    } finally { sibuk = false; jadwalkan(); }
  });

  document.addEventListener('visibilitychange', () => { if (!document.hidden && token) segarkan(); });

  if (token) { segarkan(); } else { $('#muat').hidden = true; $('#masuk').hidden = false; }
  const k = new URLSearchParams(location.search).get('kode');
  if (k) $('#kode').value = k;
})();
