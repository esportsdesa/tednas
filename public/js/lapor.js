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
  // 17 Des 2026 (migrasi 26): kapten yang salah mengisi nomor saat daftar menggantinya sendiri di esportsdesa.id/ubah,
  // masuk pakai nomor salah satu pemain timnya. Tim tanpa nomor pemain lain: panitia (admin: tombol Ganti di kolom WA).
  const SALAH_NOMOR = 'Nomor kapten salah waktu daftar? Ganti sendiri di <a href="ubah">esportsdesa.id/ubah</a>: masuk pakai kode tim dan nomor WhatsApp salah satu pemain timmu.';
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
    // Sekali coba ulang bila jaringan HP putus sesaat. Klaim/akui tidak diulang supaya tidak terkirim dobel.
    const bolehUlang = !opsi.method || opsi.method === 'GET' || path.startsWith('/tednas/lapor/hasil');
    for (let coba = 0; !r; coba++) {
      try { r = await fetch(API + path, { ...opsi, headers }); } catch (e) {
        if (coba >= 1 || !bolehUlang) throw new Error('Tidak tersambung ke server. Periksa internet lalu coba lagi.');
        await new Promise((ok) => setTimeout(ok, 1500));
      }
    }
    const isi = await r.json().catch(() => ({}));
    if (r.status === 401) { keluar(); throw new Error(isi.message || 'Isi kode tim lagi.'); }
    if (r.status === 429) throw new Error('Terlalu sering mencoba. Tunggu beberapa menit.');
    if (!r.ok) throw Object.assign(new Error(isi.message || 'Gagal. Coba lagi sebentar.'), { rincian: isi.details });
    return isi;
  }

  /* Screenshot diperkecil di HP sebelum dikirim: hemat kuota, nickname tetap terbaca. */
  /* Server menolak kiriman di atas ±4 MB tanpa header CORS, sehingga peramban hanya melihat "tidak tersambung".
     Karena itu gambar selalu dikecilkan sampai di bawah BATAS_KIRIM, dan yang tetap terlalu besar ditolak di sini dengan pesan jelas. */
  const BATAS_KIRIM = 3 * 1024 * 1024, TARGET = 1.2 * 1024 * 1024;
  const keBlob = (c, q) => new Promise((ok) => c.toBlob(ok, 'image/jpeg', q));
  async function gambarKeCanvas(f, cara) {
    if (cara === 'bitmap') {
      if (!window.createImageBitmap) return null;
      try { const g = await createImageBitmap(f); return { src: g, w: g.width, h: g.height, tutup: () => g.close && g.close() }; } catch (e) { return null; }
    }
    const url = URL.createObjectURL(f);
    try {
      const img = await new Promise((ok, gagal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = gagal; i.src = url; });
      if (img.decode) await img.decode().catch(() => {});
      return { src: img, w: img.naturalWidth, h: img.naturalHeight, tutup: () => URL.revokeObjectURL(url) };
    } catch (e) { URL.revokeObjectURL(url); return null; }
  }
  /* Sebagian HP/peramban gagal menggambar ke kanvas tanpa galat: kanvas tetap kosong lalu terkirim sebagai JPEG hitam polos
     (19 Des 2026: 26 kiriman; AI menolak dengan alasan menyesatkan, wasit melihat bukti hitam). Kanvas diperiksa lewat contoh
     24×24 titik; screenshot asli tidak pernah satu warna. Tidak bisa diperiksa = dianggap gagal. */
  function kanvasKosong(c) {
    try {
      const k = document.createElement('canvas'); k.width = 24; k.height = 24;
      const x = k.getContext('2d'); x.drawImage(c, 0, 0, 24, 24);
      const d = x.getImageData(0, 0, 24, 24).data;
      let min = 255, max = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 250) return true; // ada bagian yang tidak tergambar
        for (let j = 0; j < 3; j++) { if (d[i + j] < min) min = d[i + j]; if (d[i + j] > max) max = d[i + j]; }
      }
      return max - min <= 12;
    } catch (e) { return true; }
  }
  async function kecilkan(f) {
    let hasil = f, kanvasGagal = false;
    // Lewat createImageBitmap dulu; kanvasnya kosong → coba lewat <img>; tetap kosong → kirim berkas aslinya.
    for (const cara of ['bitmap', 'img']) {
      const g = await gambarKeCanvas(f, cara);
      if (!g) continue;
      kanvasGagal = false;
      try {
        for (const [sisi, q] of [[1920, 0.85], [1600, 0.75], [1280, 0.65]]) {
          const s = Math.min(1, sisi / Math.max(g.w, g.h));
          const c = document.createElement('canvas'); c.width = Math.round(g.w * s); c.height = Math.round(g.h * s);
          c.getContext('2d').drawImage(g.src, 0, 0, c.width, c.height);
          if (kanvasKosong(c)) { kanvasGagal = true; break; }
          const b = await keBlob(c, q);
          if (b && b.size < hasil.size) hasil = b;
          if (hasil.size <= TARGET) break;
        }
      } catch (e) { kanvasGagal = hasil === f; /* tetap pakai hasil terbaik yang ada */ }
      g.tutup();
      if (!kanvasGagal) break;
    }
    if (hasil.size > BATAS_KIRIM) {
      throw new Error(kanvasGagal
        ? 'HP ini gagal memperkecil screenshot. Muat ulang halaman lalu pilih lagi; kalau tetap gagal, buka halaman ini di Chrome.'
        : 'Screenshot terlalu besar untuk dikirim. Ambil screenshot biasa dari HP (bukan foto layar), lalu pilih lagi.');
    }
    return hasil;
  }

  const NAMA_STATUS = { WAITING_OPPONENT: 'Menunggu lawan', SCHEDULED: 'Terjadwal', OPEN: 'Saatnya main', CLAIMED: 'Menunggu jawaban lawan', CLAIM_AGAINST: 'Perlu jawabanmu', IN_REVIEW: 'Diperiksa', WON: 'Menang', LOST: 'Kalah' };
  const KELAS = { WON: 'terverifikasi', LOST: 'bahaya', OPEN: 'terjadwal', CLAIM_AGAINST: 'bahaya', CLAIMED: 'menunggu', IN_REVIEW: 'menunggu' };
  const jamSaja = (iso) => new Date(iso).toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' }).replace(':', '.');

  function kirimanHtml(s) {
    if (!s) return '';
    if (s.status === 'QUEUED') return `<p class="lp-kiriman antre">Screenshot diterima, menunggu giliran diperiksa AI wasit${s.ahead ? ` (${s.ahead} laporan lebih dulu)` : ''}. Halaman ini diperbarui sendiri.</p>`;
    if (s.status === 'READING') return '<p class="lp-kiriman antre">AI wasit sedang membaca screenshot...</p>';
    if (s.status === 'ACCEPTED') return `<p class="lp-kiriman ok">${esc(s.message || 'Hasil tercatat.')}</p>`;
    return `<p class="lp-kiriman tolak"><b>Ditolak:</b> ${esc(s.message || 'Screenshot tidak bisa dipakai.')}</p>`;
  }

  // Batas jawab bisa besok pagi (panitia menahan keputusan otomatis saat gangguan), jadi tulis lengkap dengan harinya.
  const batas = (iso) => jam(iso);

  function klaimHtml(m) {
    if (m.state === 'CLAIMED' && m.claim) {
      return `<p class="lp-kiriman antre">${m.claim.kind === 'NO_SHOW' ? 'Laporan lawan tidak datang' : 'Klaim menang'} timmu menunggu jawaban lawan sampai <b>${batas(m.claim.deadlineAt)}</b>. Kalau lawan tidak menjawab, timmu menang. Kalau lawan banding, wasit panitia yang memutuskan.</p>`;
    }
    if (m.state === 'CLAIM_AGAINST' && m.claim) {
      // "Benar, Kami Kalah" sengaja tidak ada (19 Des 2026): nomor kapten didapat lawan lewat tombol chat di bagan,
      // jadi lawan bisa menekannya atas nama timmu. Tim yang memang kalah cukup diam.
      return `<div class="lp-kiriman tolak"><p><b>${m.claim.kind === 'NO_SHOW' ? 'Lawan melaporkan timmu tidak datang.' : 'Lawan mengklaim menang.'}</b> Jawab sebelum <b>${batas(m.claim.deadlineAt)}</b>, kalau tidak, lawan yang menang.</p>
        <p>Timmu main dan menang? Kirim screenshot VICTORY di bawah. Laporannya tidak benar (misalnya kalian sudah janjian main jam lain)? Ajukan banding ke wasit dengan bukti chat atau layar game.</p></div>`;
    }
    if (m.state === 'IN_REVIEW') {
      return '<p class="lp-kiriman antre">Laga ini sedang diperiksa wasit panitia. Keputusannya muncul di halaman ini.</p>';
    }
    return '';
  }

  /* Banding (19 Des 2026): diputus wasit manusia di MZone, bukan AI. Bukti = screenshot chat atau layar di dalam game. */
  function bandingHtml(m) {
    if (!m.canAppeal) return '';
    return `<details class="lp-banding" data-laga="${m.id}"${m.state === 'CLAIM_AGAINST' ? ' open' : ''}>
        <summary>Ajukan Banding ke Wasit</summary>
        <p class="bantu">Yang memutuskan wasit panitia (orang), bukan AI. Ceritakan yang terjadi dan lampirkan bukti: screenshot chat dengan kapten lawan, atau layar di dalam game.${m.appealUntil ? ` Bisa diajukan sampai <b>${batas(m.appealUntil)}</b>.` : ''}</p>
        <label>Alasan
          <textarea data-alasan rows="4" maxlength="2000" placeholder="Contoh: kami sudah sepakat dengan kapten lawan main jam 19.30 (bukti chat terlampir), tapi lawan melaporkan kami tidak datang."></textarea>
        </label>
        <label class="jatuhan">Bukti, maksimal 5 gambar
          <input type="file" accept="image/*" multiple data-bukti>
          <small>Screenshot chat WhatsApp, atau layar di dalam game.</small>
        </label>
        <div class="pratinjau" data-pratinjau-bukti hidden></div>
        <button type="button" class="btn btn-emas" data-banding>Kirim Banding</button>
      </details>`;
  }

  function lagaHtml(m) {
    const lawan = m.opponent ? `<b>${esc(m.opponent)}</b>${m.opponentCode ? ` <small class="lp-kode">${esc(m.opponentCode)}</small>` : ''}` : `<span class="lp-hint">${esc(m.opponentHint || 'belum ada')}</span>`;
    const skor = m.score ? ` <span class="lp-skor">${m.score.mine}–${m.score.theirs}${m.walkover ? ' (WO)' : ''}</span>` : '';
    const sedang = m.submission && (m.submission.status === 'QUEUED' || m.submission.status === 'READING');
    const bisaKirim = (m.state === 'OPEN' || m.state === 'CLAIM_AGAINST') && !sedang;
    const kirim = bisaKirim
      ? `<div class="lp-kirim" data-laga="${m.id}">
          <label class="jatuhan">Pilih screenshot kemenangan
            <input type="file" accept="image/*" data-pilih>
            <small>Layar VICTORY${m.bestOf > 1 ? ` game ${(m.score ? m.score.mine + m.score.theirs : 0) + 1}` : ''}, dari HP pemain timmu.</small>
          </label>
          <div class="pratinjau" data-pratinjau hidden></div>
          <button type="button" class="btn btn-emas" data-kirim disabled>Kirim ke AI Wasit</button>
          ${m.canClaimWin ? '<button type="button" class="btn btn-garis-gelap" data-klaim="WIN">Tetap Klaim Menang</button><small class="bantu">AI menolak screenshot timmu. Klaim menang: lawan diberi waktu membantah dengan screenshot yang lolos AI atau banding ke wasit. Kalau lawan diam, timmu menang.</small>' : ''}
        </div>` : '';
    // Tanpa room (H217): kedua tim bisa melaporkan lawan tidak datang sesudah toleransi panitia (30 menit sejak 19 Des 2026).
    const wo = m.state === 'OPEN' && !sedang
      ? (m.canClaimNoShow
        ? `<div class="lp-kirim" data-laga="${m.id}">
            <label class="jatuhan">Bukti (boleh dikosongkan)
              <input type="file" accept="image/*" multiple data-bukti>
              <small>Screenshot chat dengan kapten lawan, atau layar room yang kosong.</small>
            </label>
            <div class="pratinjau" data-pratinjau-bukti hidden></div>
            <button type="button" class="btn btn-garis-gelap" data-klaim="NO_SHOW">Lawan Tidak Datang</button>
            <small class="bantu">Kalian janjian main di jam lain? Tidak apa-apa, main dulu lalu kirim screenshot VICTORY. Laporan ini memberi lawan waktu membantah atau banding; kalau ada banding, wasit panitia yang memutuskan.</small></div>`
        : m.noShowAt ? `<p class="bantu">Lawan tidak datang sampai ${jamSaja(m.noShowAt)} WIB? Tombol <b>Lawan Tidak Datang</b> muncul di sini.</p>` : '')
      : '';
    return `<article class="kartu lp-laga ${m.state === 'OPEN' || m.state === 'CLAIM_AGAINST' ? 'aktif' : ''}" data-laga="${m.id}">
      <p class="lp-babak">${esc(m.round)} · laga ${esc(m.key)}${m.bestOf > 1 ? ` · Bo${m.bestOf}` : ''}<span class="lencana ${KELAS[m.state] || ''}">${NAMA_STATUS[m.state] || ''}</span></p>
      <p class="lp-lawan">Lawan: ${lawan}${skor}</p>
      ${m.scheduledAt && m.state !== 'WON' && m.state !== 'LOST' ? `<p class="lp-jam">${jam(m.scheduledAt)}</p>` : ''}
      ${klaimHtml(m)}${kirimanHtml(m.submission)}${kirim}${wo}${bandingHtml(m)}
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
    const antre = tim && tim.matches.some((m) => (m.submission && (m.submission.status === 'QUEUED' || m.submission.status === 'READING')) || m.state === 'CLAIMED' || m.state === 'CLAIM_AGAINST' || m.state === 'OPEN');
    tunda = setTimeout(segarkan, antre ? SEGAR_CEPAT : SEGAR_BIASA);
  }

  async function segarkan() {
    if (!token || sibuk || document.hidden) return jadwalkan();
    // Jangan menimpa formulir yang sedang diisi.
    if (document.activeElement && document.activeElement.closest('.lp-kirim, .lp-banding')) return jadwalkan();
    if (U.$$('[data-pilih], [data-bukti]').some((i) => i.files && i.files.length)) return jadwalkan();
    if (U.$$('[data-alasan]').some((t) => t.value.trim())) return jadwalkan();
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
      s.innerHTML = U.esc(e.message) + (/bukan nomor kapten/i.test(e.message) ? ' ' + SALAH_NOMOR : ''); s.hidden = false;
    } finally { b.disabled = false; b.textContent = 'Buka Laga Timku'; }
  });

  $('#keluar').addEventListener('click', keluar);

  const salahDi = (el, pesan) => { const s = el.closest('article.lp-laga').querySelector('[data-salah]'); s.textContent = pesan || ''; s.hidden = !pesan; };
  const dipilih = new WeakMap();
  const MAKS_BUKTI = 5;

  /* Bukti diunggah satu per satu (diperkecil dulu), lalu kuncinya dikirim bersama klaim atau banding. */
  async function unggahBukti(laga, blok) {
    const i = blok.querySelector('[data-bukti]');
    const berkas = i && i.files ? [...i.files] : [];
    if (berkas.length > MAKS_BUKTI) throw new Error(`Maksimal ${MAKS_BUKTI} gambar bukti.`);
    const kunci = [];
    for (const f of berkas) {
      const g = await kecilkan(f);
      const r = await api(`/tednas/lapor/bukti?laga=${encodeURIComponent(laga)}`, { method: 'POST', headers: { 'content-type': g.type || 'image/jpeg' }, body: g });
      kunci.push(r.key);
    }
    return kunci;
  }

  $('#laga').addEventListener('change', (ev) => {
    const i = ev.target;
    if (i.matches('[data-bukti]')) {
      salahDi(i, '');
      const berkas = [...(i.files || [])];
      const p = i.closest('[data-laga]').querySelector('[data-pratinjau-bukti]');
      if (berkas.some((f) => !/^image\//.test(f.type))) { salahDi(i, 'Bukti harus berupa gambar (JPG atau PNG).'); i.value = ''; p.hidden = true; return; }
      if (berkas.length > MAKS_BUKTI) { salahDi(i, `Maksimal ${MAKS_BUKTI} gambar bukti.`); i.value = ''; p.hidden = true; return; }
      p.hidden = !berkas.length;
      p.innerHTML = berkas.map((f) => `<img alt="" src="${URL.createObjectURL(f)}">`).join('');
      return;
    }
    if (!i.matches('[data-pilih]')) return;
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
    const t = ev.target.closest('[data-kirim], [data-klaim], [data-banding]');
    if (!t) return;
    const blok = t.closest('[data-laga]'), laga = blok.dataset.laga;
    const json = (path, body) => api(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ matchId: laga, ...body }) });
    salahDi(t, ''); sibuk = true; t.disabled = true;
    const semula = t.textContent;
    try {
      if (t.matches('[data-kirim]')) {
        t.textContent = 'Mengirim...';
        const f = await kecilkan(dipilih.get(blok));
        tim = await api(`/tednas/lapor/hasil?laga=${encodeURIComponent(laga)}`, { method: 'POST', headers: { 'content-type': f.type || 'image/jpeg' }, body: f });
      } else if (t.matches('[data-klaim]')) {
        const wo = t.dataset.klaim === 'NO_SHOW';
        if (!confirm(wo ? 'Laporkan lawan tidak datang? Lawan diberi waktu membantah atau banding ke wasit.' : 'Kirim klaim menang? Lawan diberi waktu membantah dengan screenshot yang lolos AI atau banding ke wasit.')) return;
        t.textContent = 'Mengirim...';
        const bukti = wo ? await unggahBukti(laga, blok) : [];
        tim = await json('/tednas/lapor/klaim', { kind: t.dataset.klaim, evidenceKeys: bukti });
      } else {
        const alasan = (blok.querySelector('[data-alasan]').value || '').trim();
        if (alasan.length < 20) throw new Error('Ceritakan alasan banding minimal 20 huruf, supaya wasit bisa menilai.');
        if (!confirm('Kirim banding ke wasit panitia? Laga ini diperiksa wasit dan keputusannya muncul di halaman ini.')) return;
        t.textContent = 'Mengirim...';
        const bukti = await unggahBukti(laga, blok);
        tim = await json('/tednas/lapor/banding', { reason: alasan, evidenceKeys: bukti });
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
