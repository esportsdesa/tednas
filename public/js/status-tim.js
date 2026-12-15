/* Halaman Status Verifikasi Tim: dua daftar (terverifikasi / belum) + kabupaten/kota, dikelompokkan per provinsi,
   plus tim yang belum punya wakil di grup WhatsApp peserta dan tautan gabung grupnya.
   Status tim dibaca langsung dari tabel publik yang sama dengan dashboard (tednas_tim_publik); status grup dikirim
   dashboard monitoring tiap 10 menit (migrasi 25, hanya kode tim, tanpa nomor). Halaman memuat ulang tiap menit. */
(function () {
  const { $, esc, angka } = U;
  const SEGAR_MS = 60000;
  let semua = [], grup = null, tundaCari;
  const GRUP_URL = (window.APP_CONFIG || {}).WA_GRUP;
  const jamWib = (d, tgl) => d.toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', ...(tgl ? { day: 'numeric', month: 'long' } : {}), hour: '2-digit', minute: '2-digit' }).replace(/(\d{2})[.:](\d{2})$/, '$1.$2').replace(' pukul', ',');
  const kecil = (s) => String(s || '').toLowerCase();

  function daftarHtml(tim) {
    if (!tim.length) return '<p class="kosong">Tidak ada tim yang cocok.</p>';
    const per = new Map();
    for (const t of tim) { const k = t.provinsi || '-'; if (!per.has(k)) per.set(k, []); per.get(k).push(t); }
    return [...per.entries()].sort((a, b) => a[0].localeCompare(b[0], 'id')).map(([prov, isi]) => {
      isi.sort((a, b) => String(a.kabupaten).localeCompare(String(b.kabupaten), 'id') || String(a.nama_tim).localeCompare(String(b.nama_tim), 'id'));
      return `<h3 class="st-prov">${esc(prov)} <span>${angka(isi.length)}</span></h3><ul class="st-daftar">${isi.map((t) =>
        `<li><span class="st-tim"><b>${esc(t.nama_tim)}</b><small>${esc(t.kode)}</small></span><span class="st-kota">${esc(t.kabupaten)}</span></li>`).join('')}</ul>`;
    }).join('');
  }

  function gambar() {
    const q = kecil($('#cari').value.trim()), p = $('#f-prov').value;
    const cocok = semua.filter((t) => (!p || t.prov_kode === p) && (!q || kecil(t.nama_tim).includes(q) || kecil(t.kode).includes(q) || kecil(t.kabupaten).includes(q) || kecil(t.desa).includes(q)));
    const ver = cocok.filter((t) => t.status === 'terverifikasi'), belum = cocok.filter((t) => t.status !== 'terverifikasi');
    $('#n-ver').textContent = angka(ver.length); $('#n-belum').textContent = angka(belum.length);
    $('#d-ver').innerHTML = daftarHtml(ver); $('#d-belum').innerHTML = daftarHtml(belum);
    if (grup) {
      const luar = cocok.filter((t) => grup.belum.has(t.kode));
      $('#n-grup').textContent = angka(luar.length);
      $('#d-grup').innerHTML = luar.length || q || p ? daftarHtml(luar) : '<p class="kosong">Semua tim sudah punya wakil di grup WhatsApp peserta.</p>';
    }
  }

  /* Status grup: null / belum pernah dicek = bagiannya disembunyikan, tautan gabung tetap tampil. */
  function pasangGrup(g) {
    grup = g && g.pada ? { pada: new Date(g.pada), belum: new Set(g.belum || []) } : null;
    $('#k-grup').hidden = $('#s-grup-kotak').hidden = !grup;
    if (!grup) return;
    $('#s-grup').textContent = angka(semua.filter((t) => grup.belum.has(t.kode)).length);
    const lama = Date.now() - grup.pada.getTime() > 6 * 3600e3;
    $('#grup-catatan').textContent = `Belum ada kapten atau pemain dari tim ini yang terlihat di grup peserta dengan nomor yang didaftarkan. ` +
      `Dicek ${jamWib(grup.pada, lama)} WIB${lama ? '' : ', diperbarui tiap 10 menit'}. Sudah gabung? Nama timmu hilang dari daftar ini pada pengecekan berikutnya.`;
  }

  async function muat() {
    try {
      const [t, g] = await Promise.all([DB.timSemuaPublik(), DB.grupPublik().catch(() => null)]);
      semua = t;
      pasangGrup(g);
      $('#s-total').textContent = angka(semua.length);
      $('#s-ver').textContent = angka(semua.filter((t) => t.status === 'terverifikasi').length);
      $('#s-belum').textContent = angka(semua.filter((t) => t.status !== 'terverifikasi').length);
      $('#segar').textContent = `Diperbarui ${jamWib(new Date())} WIB · otomatis tiap menit`;
      gambar();
    } catch (e) {
      $('#segar').textContent = semua.length ? 'Gagal memperbarui, mencoba lagi sebentar lagi.' : 'Datanya gagal dimuat. Coba muat ulang halaman ini.';
    }
  }

  if (GRUP_URL) { $('#gabung-link').href = $('#gabung-link2').href = GRUP_URL; $('#gabung').hidden = false; }
  else $('#gabung-link2').parentElement.hidden = true;
  U.provinsi().then((prov) => $('#f-prov').insertAdjacentHTML('beforeend', prov.map(([k, n]) => `<option value="${esc(k)}">${esc(n)}</option>`).join(''))).catch(() => {});
  $('#cari').oninput = () => { clearTimeout(tundaCari); tundaCari = setTimeout(gambar, 200); };
  $('#f-prov').onchange = gambar;
  muat();
  setInterval(() => { if (!document.hidden) muat(); }, SEGAR_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) muat(); });
})();
