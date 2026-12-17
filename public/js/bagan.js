/* Bagan TEDNas dari MZone (API /tednas/lapor/bagan): per bagian A–D dan babak, dengan kode tim supaya kapten
   mudah mencocokkan lawan saat melapor. Pencarian kode/nama menampilkan semua laga tim itu. Diperbarui tiap menit. */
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
  let data = null, bagian = 'A', babak = null;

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
    return `<div class="bg-sisi ${m.done ? (menang ? 'menang' : 'kalah') : ''}"><small>${esc(t.code)}</small><b>${esc(t.name)}</b><em>${skor === null ? '' : skor}</em></div>`;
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

  $('#tab').addEventListener('click', (ev) => { const b = ev.target.closest('[data-b]'); if (!b) return; bagian = b.dataset.b; pasangKontrol(); gambar(); });
  $('#babak').addEventListener('change', () => { babak = Number($('#babak').value); gambar(); });
  let tunda; $('#cari').addEventListener('input', () => { clearTimeout(tunda); tunda = setTimeout(() => data && data.started && gambar(), 150); });
  const kode = new URLSearchParams(location.search).get('kode'); if (kode) $('#cari').value = kode;
  muat();
})();
