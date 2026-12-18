(function () {
  const { $, $$, esc, angka } = U;
  const PER_HAL = 25;
  const LABEL_J3 = 'Perebutan Juara 3';
  let dari = 0, tundaCari, timHal = [], matchHal = [], galeriHal = [], matchEdit = null, timHapus = null, timDialog = null;

  /* ---------- Masuk ---------- */
  async function mulai() {
    const admin = await DB.sesiAdmin().catch(() => false);
    $('#masuk').hidden = admin;
    $('#panel').hidden = !admin;
    // Daftar komunitas dulu: label "via komunitas" di tabel tim memakai namanya.
    if (admin) { isiProvinsi(); muatKomunitas().finally(() => muatTim().then(muatRingkas)); }
  }
  $('#masuk').onsubmit = async (e) => {
    e.preventDefault();
    const s = $('#masuk-salah'); s.hidden = true;
    try {
      await DB.masuk($('#u').value, $('#p').value);
      $('#p').value = '';
      if (!(await DB.sesiAdmin())) { await DB.keluar(); throw new Error('bukan admin'); }
      mulai();
    } catch (err) { s.textContent = 'Nama pengguna atau kata sandi salah, atau akun ini bukan admin.'; s.hidden = false; }
  };
  $('#keluar').onclick = async () => { await DB.keluar(); location.reload(); };

  async function isiProvinsi() {
    const p = await U.provinsi();
    const op = p.map(([k, n]) => `<option value="${esc(k)}">${esc(n)}</option>`).join('');
    $('#t-prov').insertAdjacentHTML('beforeend', op);
    $('#m-prov').insertAdjacentHTML('beforeend', op);
    $('#k-prov').insertAdjacentHTML('beforeend', p.map(([, n]) => `<option>${esc(n)}</option>`).join(''));
  }

  /* ---------- Tab ---------- */
  $$('[data-tab]').forEach((b) => {
    b.onclick = () => {
      $$('[data-tab]').forEach((x) => x.setAttribute('aria-selected', x === b));
      $$('[data-isi]').forEach((s) => { s.hidden = s.dataset.isi !== b.dataset.tab; });
      if (b.dataset.tab === 'match') muatMatch();
      if (b.dataset.tab === 'galeri') muatGaleri();
      if (b.dataset.tab === 'atur') muatAtur();
      if (b.dataset.tab === 'komunitas') muatKomunitas();
    };
  });

  /* ---------- Komunitas ToT (migrasi 13): tautan pendaftaran per komunitas, skor = tim terverifikasi ---------- */
  let komunitasDaftar = null; // null = migrasi 13 belum ada / gagal dimuat
  const namaKomunitas = (id) => ((komunitasDaftar || []).find((k) => k.id === id) || {}).nama || `komunitas #${id}`;
  const tautanKomunitas = (id) => new URL(`k/${id}`, location.href).href;
  const waNormal = (w) => { w = String(w || '').replace(/\D/g, ''); return w.startsWith('08') ? '62' + w.slice(1) : w; };
  const waPic = (k) => `https://wa.me/${k.pic_wa}?text=${encodeURIComponent([
    `Halo Kak ${k.pic_nama || ''}, ini tautan pendaftaran khusus komunitas *${k.nama}* untuk Turnamen Esports Desa Nasional 2027:`,
    tautanKomunitas(k.id), '',
    'Setiap tim desa yang mendaftar lewat tautan ini tercatat untuk komunitas kakak. Skor komunitas = jumlah tim yang terverifikasi (berkasnya lolos pemeriksaan).',
    '', 'Panitia TEDNas 2027'].join('\n'))}`;

  async function muatKomunitas() {
    try { komunitasDaftar = await DB.komunitasAdmin(); }
    catch (e) { komunitasDaftar = null; $('#k-baris').innerHTML = `<tr><td colspan="6">Daftar komunitas gagal dimuat: ${esc(e.message)}</td></tr>`; return; }
    const aktif = komunitasDaftar.filter((k) => k.aktif);
    $('#k-ringkas').innerHTML = [[aktif.length, 'Komunitas aktif'], [aktif.reduce((n, k) => n + Number(k.terverifikasi), 0), 'Tim terverifikasi lewat komunitas'],
      [aktif.reduce((n, k) => n + Number(k.mendaftar), 0), 'Tim mendaftar lewat komunitas']].map(([a, b]) => `<div><b>${angka(a)}</b><span>${b}</span></div>`).join('');
    $('#k-baris').innerHTML = komunitasDaftar.length ? komunitasDaftar.map((k) => `<tr${k.aktif ? '' : ' class="nonaktif"'}>
      <td>${k.id}</td>
      <td><b>${esc(k.nama)}</b><small>${esc([k.kota, k.provinsi].filter(Boolean).join(', '))}${k.bawaan ? ' · BAWAAN: tim tanpa tautan komunitas masuk sini' : ''}${k.mzone_id ? ' · dibuat pengurusnya dari MZone' : ''}${k.aktif ? '' : ' · NONAKTIF'}</small></td>
      <td>${esc(k.pic_nama || '-')}${k.pic_wa ? `<small>+${esc(k.pic_wa)}</small>` : ''}</td>
      <td><code class="tautan-k">${esc(tautanKomunitas(k.id).replace(/^https?:\/\//, ''))}</code></td>
      <td><b>${angka(k.terverifikasi)}</b> terverifikasi<small>${angka(k.mendaftar)} mendaftar · ${angka(k.menunggu)} menunggu</small></td>
      <td><div class="aksi-sel">
        <button class="btn btn-garis-gelap btn-kecil" data-k-salin="${k.id}">Salin Tautan</button>
        ${k.pic_wa ? `<a class="btn btn-wa btn-kecil" target="_blank" rel="noopener" href="${esc(waPic(k))}" title="Kirim tautan ke PIC lewat WhatsApp">WA PIC</a>` : ''}
        <button class="btn btn-garis-gelap btn-kecil" data-k-ubah="${k.id}">Ubah</button>
        ${k.bawaan ? '' : `<button class="btn btn-kecil ${k.aktif ? 'btn-bahaya' : ''}" data-k-aktif="${k.id}">${k.aktif ? 'Nonaktifkan' : 'Aktifkan'}</button>`}</div></td></tr>`).join('')
      : '<tr><td colspan="6">Belum ada komunitas. Tambahkan lewat formulir di atas.</td></tr>';
  }

  function isiFormKomunitas(k) {
    $('#k-id').value = k ? k.id : '';
    $('#k-nama').value = k ? k.nama : ''; $('#k-kota').value = k ? k.kota : ''; $('#k-prov').value = k ? k.provinsi : '';
    $('#k-pic').value = k ? k.pic_nama : ''; $('#k-wa').value = k && k.pic_wa ? '0' + k.pic_wa.slice(2) : '';
    $('#k-simpan').textContent = k ? `Simpan Perubahan #${k.id}` : 'Tambah Komunitas';
    $('#k-batal').hidden = !k; $('#k-salah').hidden = true;
  }
  $('#k-batal').onclick = () => isiFormKomunitas(null);
  $('#k-form').onsubmit = async (e) => {
    e.preventDefault();
    const salah = (t) => { $('#k-salah').textContent = t; $('#k-salah').hidden = !t; };
    const k = { nama: $('#k-nama').value.trim(), kota: $('#k-kota').value.trim(), provinsi: $('#k-prov').value, pic_nama: $('#k-pic').value.trim(), pic_wa: waNormal($('#k-wa').value) };
    if (k.nama.length < 2) return salah('Nama komunitas belum diisi.');
    if (k.pic_wa && !/^628\d{7,12}$/.test(k.pic_wa)) return salah('Nomor WA PIC belum benar. Contoh: 081234567890.');
    salah('');
    try {
      const id = Number($('#k-id').value) || null;
      await DB.simpanKomunitas(id ? { id, ...k } : k);
      U.pesan(id ? `Komunitas #${id} diperbarui.` : `Komunitas ${k.nama} ditambahkan.`, 'ok');
      isiFormKomunitas(null); muatKomunitas();
    } catch (err) { salah('Gagal menyimpan: ' + err.message); }
  };
  $('#k-baris').onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const k = (komunitasDaftar || []).find((x) => x.id === Number(b.dataset.kSalin || b.dataset.kUbah || b.dataset.kAktif));
    if (!k) return;
    if (b.dataset.kSalin) {
      try { await navigator.clipboard.writeText(tautanKomunitas(k.id)); U.pesan(`Tautan ${k.nama} disalin.`, 'ok'); }
      catch (err) { window.prompt('Salin tautan ini:', tautanKomunitas(k.id)); }
    } else if (b.dataset.kUbah) { isiFormKomunitas(k); $('#k-form').scrollIntoView({ block: 'center' }); }
    else if (b.dataset.kAktif) {
      try { await DB.simpanKomunitas({ id: k.id, aktif: !k.aktif }); muatKomunitas(); }
      catch (err) { U.pesan('Gagal: ' + err.message, 'gagal'); }
    }
  };
  $$('dialog [data-batal]').forEach((b) => { b.onclick = () => b.closest('dialog').close(); });

  /* ---------- Tim ---------- */
  async function muatRingkas() {
    const s = await DB.statistik();
    $('#adm-ringkas').innerHTML = [[s.total, 'Tim terdaftar'], [s.terverifikasi, 'Terverifikasi'], [s.total - s.terverifikasi, 'Menunggu verifikasi'], [s.provinsi, 'Provinsi']]
      .map(([a, b]) => `<div><b>${angka(a)}</b><span>${b}</span></div>`).join('');
    muatRingkasAi();
  }

  /* ---------- Cek AI (agen AI panitia di server): lolos semua = langsung Terverifikasi; perlu dicek = admin memutuskan ---------- */
  async function muatRingkasAi() {
    $('#t-ai').hidden = $('#t-ai-bar').hidden = !DB.aiAda;
    if (!DB.aiAda) return;
    try {
      const a = await DB.statistikAi();
      $('#t-ai-teks').innerHTML = `<b>Cek AI</b> · <b>${angka(a.otomatis)}</b> tim diverifikasi otomatis, <b>${angka(a.cek)}</b> menunggu dicek admin`
        + (a.galat ? `, <b>${angka(a.galat)}</b> sedang diulang` : '') + (a.antre ? ` · <b>${angka(a.antre)}</b> tim dalam antrean agen` : '') + '.'
        + ' <small>Tim yang lolos semua pemeriksaan langsung Terverifikasi. Status yang diubah admin tidak pernah ditimpa AI.</small>';
    } catch (e) { $('#t-ai-teks').textContent = 'Cek AI: ringkasan gagal dimuat (' + e.message + ').'; }
  }

  const JENIS_GANDA = { nik: 'NIK', ml: 'ID Mobile Legends', berkas: 'Berkas yang sama persis' };
  // 1 orang hanya boleh di 1 tim: yang ditandai tim yang mendaftar belakangan (g.dulu = pasangannya lebih dulu / satu tim).
  const gandaCek = (g) => g.dulu !== false;
  const teksGanda = (g, t) => {
    const sama = `${JENIS_GANDA[g.jenis] || g.jenis} sama dengan`;
    if (g.kode === t.kode) return `${sama} pemain ${g.u_lain} di tim ini. 1 orang hanya boleh terdaftar sekali.`;
    return gandaCek(g) ? `${sama} ${g.kode} pemain ${g.u_lain}, yang mendaftar lebih dulu. 1 orang hanya boleh di 1 tim.`
      : `${sama} ${g.kode} pemain ${g.u_lain}, yang mendaftar belakangan (tim itu yang ditandai).`;
  };
  const jumlahCekAi = (a) => [...((a.rincian && a.rincian.tim) || []), ...((a.rincian && a.rincian.pemain) || []).flatMap((p) => p.butir)]
    .filter((b) => b.s === 'cek').length + (a.ganda || []).filter(gandaCek).length;

  function selAi(t) {
    if (!DB.aiAda) return '';
    const a = t.ai, id = esc(t.id);
    if (!a) return '<td><span class="lencana ai-belum" title="Agen AI memeriksa tim ini dalam beberapa menit">Antre</span></td>';
    if (a.akhir === 'galat') return `<td><span class="lencana ai-belum" title="${esc(a.ringkas)}">Diulang</span></td>`;
    if (a.akhir === 'lolos') return `<td><button class="lencana-ai ai-lolos" data-pemain="${id}">✓ Lolos AI</button></td>`;
    const tunggu = a.rincian && a.rincian.tunggu;
    return `<td><button class="lencana-ai ai-cek" data-pemain="${id}">Perlu dicek · ${jumlahCekAi(a)}</button>`
      + (tunggu ? `<small class="ai-tunggu" title="Berkas yang ditolak model cepat sedang menunggu dibaca ulang model besar (pool GPU). Hasil bisa berubah.">${tunggu} berkas dicek ulang</small>` : '') + '</td>';
  }

  function aiTim(t) {
    if (!DB.aiAda) return '';
    const a = t.ai;
    if (!a) return '<div class="ai-kotak ai-belum">Belum dicek AI. Agen memeriksa tim baru dalam beberapa menit.</div>';
    const timCek = ((a.rincian && a.rincian.tim) || []).filter((b) => b.s === 'cek');
    const judul = a.akhir === 'lolos' ? '✓ Lolos semua pemeriksaan AI' : a.akhir === 'galat' ? 'Pemeriksaan AI belum selesai' : `Perlu dicek: ${jumlahCekAi(a)} catatan AI`;
    return `<div class="ai-kotak ai-${esc(a.akhir)}"><b>${judul}</b>`
      + (a.akhir === 'galat' ? `<small>${esc(a.ringkas)}</small>` : '')
      + (a.rincian && a.rincian.tunggu ? `<small class="ai-tunggu">${esc(a.rincian.tunggu)} berkas yang ditolak model cepat (qwen3.5:9b) menunggu dibaca ulang model besar (Qwen3.6-35B di pool GPU). Hasil bisa berubah, dan tim langsung Terverifikasi bila semuanya ternyata sesuai.</small>` : '')
      + (timCek.length ? `<ul>${timCek.map((b) => `<li class="ai-cek">${esc(b.t)}</li>`).join('')}</ul>` : '')
      + `<small>Diperiksa ${esc(U.waktu(a.pada))} · ${esc(a.model)}. Lolos semua pemeriksaan = otomatis Terverifikasi; catatan "perlu dicek" diputuskan admin.</small></div>`;
  }

  function aiPemain(t, p) {
    const a = t.ai;
    if (!DB.aiAda || !a || !a.rincian || !a.rincian.pemain) return '';
    const r = a.rincian.pemain.find((x) => x.u === p.urutan);
    const ganda = (a.ganda || []).filter((g) => g.u === p.urutan);
    if (!r && !ganda.length) return '';
    const d = (r && r.data) || {};
    const info = [d.dok, d.nik && 'NIK ' + d.nik, d.lahir && `lahir ${d.lahir}${d.umur != null ? ` (${d.umur} th)` : ''}`, d.alamat,
      d.ml && 'ML ' + d.ml + (d.ml_nick ? ' · ' + d.ml_nick : '')].filter(Boolean).join(' · ');
    const butir = r ? r.butir.filter((b) => b.s !== 'ok') : [];
    const nOk = r ? r.butir.filter((b) => b.s === 'ok').length : 0;
    return `<div class="ai-pemain">${info ? `<small>${esc(info)}</small>` : ''}<ul>`
      + butir.map((b) => `<li class="ai-${esc(b.s)}">${esc(b.t)}</li>`).join('')
      + ganda.map((g) => `<li class="ai-${gandaCek(g) ? 'cek' : 'info'}">${esc(teksGanda(g, t))}</li>`).join('')
      + (nOk ? `<li class="ai-ok">${nOk} pemeriksaan sesuai</li>` : '') + '</ul></div>';
  }

  $('#d-komunitas').onchange = async (e) => {
    const t = timDialog; if (!t) return;
    const id = Number(e.target.value) || null;
    if (!id) return;
    try {
      await DB.setKomunitasTim(t.id, id);
      t.komunitas_id = id;
      U.pesan(`${t.nama_tim} dicatat untuk ${namaKomunitas(id)}.`, 'ok');
      muatTim(); muatKomunitas();
    } catch (err) { U.pesan('Gagal mengubah komunitas: ' + err.message, 'gagal'); e.target.value = t.komunitas_id || ''; }
  };

  $('#d-pemain-ulang').onclick = async () => {
    const t = timDialog; if (!t) return;
    try { await DB.periksaUlangAi(t.id); $('#d-pemain').close(); U.pesan(`${t.nama_tim} akan diperiksa ulang AI dalam beberapa menit.`, 'ok'); muatTim(); muatRingkasAi(); }
    catch (e) { U.pesan('Gagal: ' + e.message, 'gagal'); }
  };

  /* ---------- WA Kapten (migrasi 12): satu klik → WhatsApp admin terbuka dengan pesan siap kirim ---------- */
  const jejakKapten = (t) => [t.kapten_dikabari && `Dikabari ${U.waktu(t.kapten_dikabari)}`, t.perbaiki_pada && `Diperbaiki kapten ${U.waktu(t.perbaiki_pada)}`]
    .filter(Boolean).map((x) => `<small class="jejak-kapten">${esc(x)}</small>`).join('');
  // Bentuk catatan AI yang sama dengan tednas_perbaiki_lihat: ganda hanya yang membuat tim ini "cek", tanpa kode tim lain.
  const aiUntukKapten = (t) => (t.ai && t.ai.rincian ? {
    tim: t.ai.rincian.tim || [], pemain: t.ai.rincian.pemain || [],
    ganda: (t.ai.ganda || []).filter(gandaCek).map((g) => ({ u: g.u, jenis: g.jenis, u_lain: g.kode === t.kode ? g.u_lain : null }))
  } : null);
  async function waKapten(t) {
    const w = window.open('', '_blank'); // dibuka lebih dulu: browser memblokir window.open setelah await
    try {
      const { token } = await DB.kabariKapten(t.id);
      const tautan = new URL(`perbaiki.html#${t.kode}.${token}`, location.href).href;
      // info: hasil AI terakhir → kasus pesan (minta perbaikan / ingatkan / perbaikan lagi / sedang dicek), lihat SARAN.kasus.
      const info = DB.aiAda ? (t.ai ? { akhir: t.ai.akhir, pada: t.ai.pada, tunggu: t.ai.rincian && t.ai.rincian.tunggu } : null) : undefined;
      const teks = SARAN.pesanWa({ tim: t, ai: aiUntukKapten(t), tautan, grup: (window.APP_CONFIG || {}).WA_GRUP, info });
      const url = `https://wa.me/${t.wa_kapten}?text=${encodeURIComponent(teks)}`;
      if (w) { w.opener = null; w.location = url; } else location.href = url;
      muatTim();
    } catch (e) { if (w) w.close(); U.pesan('Pesan WA gagal disiapkan: ' + e.message, 'gagal'); }
  }

  /* ---------- Ganti nomor kapten (17 Des 2026): kapten salah mengisi nomor, jadi tidak bisa masuk Lapor/Bagan ----------
     Kode tim publik; nomor kapten = kunci masuk Lapor. Admin mencocokkan pengirim permintaan dengan nomor pemain lain di tim. */
  let timWa = null;
  const waTampil = (w) => (w ? '0' + String(w).replace(/^62/, '') : '');
  const GALAT_WA = {
    WA_TIDAK_VALID: 'Nomor belum benar. Contoh: 0812xxxxxxx.',
    WA_SUDAH_ADA: 'Nomor ini sudah tercatat sebagai nomor kapten tim lain. Cek dulu ke tim itu sebelum memindahkannya.',
    BUKAN_ADMIN: 'Sesi admin habis. Muat ulang halaman lalu masuk lagi.'
  };
  function bukaGantiWa(t) {
    timWa = t;
    const lain = t.pemain.filter((p) => p.urutan > 1 && p.wa);
    $('#d-wa-tim').innerHTML = `<b>${esc(t.kode)} · ${esc(t.nama_tim)}</b><br>Kapten: ${esc(t.nama_kapten)} · nomor sekarang <b>${esc(waTampil(t.wa_kapten))}</b>`;
    $('#d-wa-cek').innerHTML = 'Kode tim bisa dilihat semua orang, dan nomor kapten adalah kunci masuk Lapor tim ini. Ganti hanya kalau permintaannya datang dari orang tim ini. '
      + (lain.length
        ? `Cocokkan pengirimnya dengan nomor pemain lain di tim ini: ${lain.map((p) => `<b>${esc(waTampil(p.wa))}</b> (${esc(p.nama)})`).join(', ')}.`
        : 'Tim ini tidak mencatat nomor pemain lain (formulir lama). Cocokkan nama pengirim dengan nama pemain di tim ini.')
      + ' Sesudah disimpan, MZone ikut berubah paling lama 10 menit. Sesudah itu kapten masuk esportsdesa.id/lapor pakai nomor baru.';
    $('#d-wa-baru').value = '';
    $('#d-wa-salah').hidden = true;
    $('#d-wa').showModal();
    $('#d-wa-baru').focus();
  }
  $('#d-wa-simpan').onclick = async () => {
    const t = timWa; if (!t) return;
    const s = $('#d-wa-salah'), b = $('#d-wa-simpan');
    let w = $('#d-wa-baru').value.replace(/\D/g, ''); if (w.startsWith('08')) w = '62' + w.slice(1);
    if (!/^628\d{7,12}$/.test(w)) { s.textContent = GALAT_WA.WA_TIDAK_VALID; s.hidden = false; return; }
    if (w === t.wa_kapten) { s.textContent = 'Nomor ini sama dengan nomor kapten yang sekarang.'; s.hidden = false; return; }
    s.hidden = true; b.disabled = true; b.textContent = 'Menyimpan...';
    try {
      await DB.gantiWaKapten(t, w);
      $('#d-wa').close();
      U.pesan(`Nomor kapten ${t.kode} diganti ke ${waTampil(w)}. MZone ikut berubah paling lama 10 menit.`, 'ok');
      muatTim();
    } catch (err) {
      const k = Object.keys(GALAT_WA).find((x) => String(err && err.message).includes(x));
      s.textContent = k ? GALAT_WA[k] : 'Gagal menyimpan: ' + err.message; s.hidden = false;
    } finally { b.disabled = false; b.textContent = 'Simpan Nomor Baru'; }
  };

  const saringTim = () => ({ cari: $('#t-cari').value, prov: $('#t-prov').value, status: $('#t-status').value, ai: DB.aiAda ? $('#t-ai').value : '' });

  async function muatTim() {
    try {
      const { baris, total } = await DB.timAdmin({ ...saringTim(), dari, jumlah: PER_HAL });
      timHal = baris;
      $('#t-baris').innerHTML = baris.length ? baris.map((t) => `<tr>
        <td>${esc(t.kode)}<small>${esc(U.tanggal(t.created_at))}</small></td>
        <td><b>${esc(t.nama_tim)}</b><small>${esc(t.nama_kapten)}</small>${t.komunitas_id ? `<small class="via-komunitas">via ${esc(namaKomunitas(t.komunitas_id))}</small>` : ''}</td>
        <td><a href="https://wa.me/${esc(t.wa_kapten)}" target="_blank" rel="noopener">+${esc(t.wa_kapten)}</a><button class="btn btn-garis-gelap btn-kecil btn-ganti-wa" data-gantiwa="${esc(t.id)}" title="Kapten salah mengisi nomor: ganti nomor WA kapten">Ganti</button></td>
        <td>${esc(t.desa)}<small>Kec. ${esc(t.kecamatan)}, ${esc(t.kabupaten)}<br>${esc(t.provinsi)}</small></td>
        <td><button class="btn btn-garis-gelap btn-kecil" data-pemain="${esc(t.id)}">Lihat ${t.pemain.length} pemain</button></td>
        <td><span class="lencana ${esc(t.status)}"${t.status_oleh === 'ai' ? ' title="Diubah otomatis oleh agen AI"' : ''}>${t.status === 'terverifikasi' ? 'Terverifikasi' : 'Menunggu'}${t.status_oleh === 'ai' ? ' · AI' : ''}</span></td>
        ${selAi(t)}
        <td><div class="aksi-sel">
          <button class="btn btn-wa btn-kecil" data-wa="${esc(t.id)}" title="${t.status === 'terverifikasi' ? 'Kabari kapten bahwa timnya sudah terverifikasi' : 'Kirim daftar perbaikan dari catatan AI + tautan perbaikan berkas untuk kapten'}">WA Kapten</button>
          <button class="btn btn-kecil ${t.status === 'terverifikasi' ? 'btn-garis-gelap' : ''}" data-ver="${esc(t.id)}">${t.status === 'terverifikasi' ? 'Batalkan' : 'Verifikasi'}</button>
          <button class="btn btn-bahaya btn-kecil" data-hapus="${esc(t.id)}">Hapus</button></div>${jejakKapten(t)}</td></tr>`).join('')
        : `<tr><td colspan="${DB.aiAda ? 8 : 7}">Tidak ada tim.</td></tr>`;
      $('#t-kol-ai').hidden = !DB.aiAda;
      const akhir = Math.min(dari + PER_HAL, total);
      $('#t-info').textContent = total ? `Menampilkan ${angka(dari + 1)}-${angka(akhir)} dari ${angka(total)} tim` : '';
      $('#t-prev').disabled = dari === 0;
      $('#t-next').disabled = akhir >= total;
    } catch (e) { U.pesan('Gagal memuat tim: ' + e.message, 'gagal'); }
  }

  $('#t-baris').onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const cari = (id) => timHal.find((t) => t.id === id);
    if (b.dataset.pemain) {
      const t = timDialog = cari(b.dataset.pemain);
      $('#d-pemain-judul').textContent = `${t.nama_tim} · ${t.desa}`;
      // Koreksi komunitas (mis. kapten lupa memakai tautan komunitasnya). Hanya bila migrasi 13 sudah ada.
      $('#d-komunitas-label').hidden = !komunitasDaftar;
      if (komunitasDaftar) {
        // Tanpa pilihan "tanpa komunitas": tim yang tidak punya komunitas masuk komunitas bawaan (MZone Tour).
        $('#d-komunitas').innerHTML = (t.komunitas_id ? '' : '<option value="" selected>-</option>')
          + komunitasDaftar.map((k) => `<option value="${k.id}" ${k.id === t.komunitas_id ? 'selected' : ''}>${esc(k.nama)}${k.bawaan ? ' (bawaan)' : ''}${k.aktif ? '' : ' (nonaktif)'}</option>`).join('');
      }
      $('#d-pemain-ai').innerHTML = aiTim(t);
      $('#d-pemain-ulang').hidden = !(DB.aiAda && t.ai);
      $('#d-pemain-isi').innerHTML = t.pemain.map((p) => `<div class="baris-pemain">
        <div><b>${esc(p.nama)}</b><small>${esc(SARAN.labelPemain(p.urutan))}${p.ml_nick ? ` · nick diubah tim: ${esc(p.ml_nick)}` : ''}${p.ml_id ? ` · ID akun ML diganti panitia: ${esc(p.ml_id)}` : ''}</small></div>
        <div class="aksi-sel"><button class="btn btn-garis-gelap btn-kecil" data-buka="${esc(p.dokumen_path)}">${esc(p.dokumen_jenis)}</button>
          <button class="btn btn-garis-gelap btn-kecil" data-buka="${esc(p.profil_ml_path)}">Profil ML</button>
          ${p.follow_esports_path ? `<button class="btn btn-garis-gelap btn-kecil" data-buka="${esc(p.follow_esports_path)}">Follow esportsdesa</button>` : ''}
          ${p.follow_ppdt_path ? `<button class="btn btn-garis-gelap btn-kecil" data-buka="${esc(p.follow_ppdt_path)}">Follow ditjen_ppdt</button>` : ''}
          ${p.izin_path ? `<button class="btn btn-garis-gelap btn-kecil" data-buka="${esc(p.izin_path)}">Surat Izin</button>` : ''}</div>${aiPemain(t, p)}</div>`).join('')
        || '<p>Data pemain tidak ada.</p>';
      $('#d-pemain').showModal();
    } else if (b.dataset.gantiwa) {
      bukaGantiWa(cari(b.dataset.gantiwa));
    } else if (b.dataset.wa) {
      waKapten(cari(b.dataset.wa));
    } else if (b.dataset.ver) {
      const t = cari(b.dataset.ver);
      try { await DB.setStatusTim(t.id, t.status === 'terverifikasi' ? 'menunggu' : 'terverifikasi'); muatTim(); muatRingkas(); }
      catch (err) { U.pesan('Gagal mengubah status: ' + err.message, 'gagal'); }
    } else if (b.dataset.hapus) {
      timHapus = cari(b.dataset.hapus);
      $('#d-hapus-teks').textContent = `Tim "${timHapus.nama_tim}" (${timHapus.desa}, ${timHapus.kabupaten}) beserta data pemain dan semua berkasnya akan dihapus permanen, dan desa ini bisa didaftarkan lagi. Di pertandingan yang sudah dibuat, tim ini akan tertulis "(tim dihapus)".`;
      $('#d-hapus').showModal();
    }
  };
  $('#d-pemain-isi').onclick = async (e) => {
    const b = e.target.closest('[data-buka]'); if (!b) return;
    // Tab dibuka lebih dulu: browser memblokir window.open setelah await.
    const w = window.open('', '_blank');
    try { const url = await DB.urlDokumen(b.dataset.buka); w.opener = null; w.location = url; }
    catch (err) { w.close(); U.pesan('Berkas gagal dibuka: ' + err.message, 'gagal'); }
  };
  $('#d-hapus-ya').onclick = async () => {
    const t = timHapus; $('#d-hapus').close();
    try {
      await DB.hapusTim(t);
      U.pesan(`Tim ${t.nama_tim} dihapus.`, 'ok');
      if (timHal.length === 1 && dari > 0) dari = Math.max(0, dari - PER_HAL);
      muatTim(); muatRingkas();
    } catch (e) { U.pesan('Gagal menghapus: ' + e.message, 'gagal'); }
  };

  $('#t-cari').oninput = () => { clearTimeout(tundaCari); tundaCari = setTimeout(() => { dari = 0; muatTim(); }, 300); };
  $('#t-prov').onchange = $('#t-status').onchange = $('#t-ai').onchange = () => { dari = 0; muatTim(); };
  $('#t-prev').onclick = () => { dari = Math.max(0, dari - PER_HAL); muatTim(); };
  $('#t-next').onclick = () => { dari += PER_HAL; muatTim(); };

  $('#t-ekspor').onclick = async () => {
    try {
      const semua = [];
      for (let d = 0; ; d += 1000) {
        const { baris } = await DB.timAdmin({ ...saringTim(), dari: d, jumlah: 1000 });
        semua.push(...baris); if (baris.length < 1000) break;
      }
      // Awalan ' mencegah isian pendaftar terbaca sebagai rumus saat dibuka di Excel.
      const sel = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
      const kolom = ['kode', 'nama_tim', 'wa_kapten', 'desa', 'kecamatan', 'kabupaten', 'provinsi', 'desa_kode', 'status', 'created_at'];
      const judulPemain = [1, 2, 3, 4, 5, 6].flatMap((i) => [`pemain_${i}`, `identitas_${i}`, `surat_izin_${i}`]);
      const isiPemain = (t) => [0, 1, 2, 3, 4, 5].flatMap((i) => [t.pemain[i] ? t.pemain[i].nama : '', t.pemain[i] ? t.pemain[i].dokumen_jenis : '', t.pemain[i] && t.pemain[i].izin_path ? 'ada' : '']);
      const judulAi = DB.aiAda ? ['cek_ai', 'catatan_ai'] : [];
      const isiAi = (t) => (DB.aiAda ? [t.ai ? { lolos: 'lolos', cek: 'perlu dicek', galat: 'diulang' }[t.ai.akhir] : 'antre', t.ai ? t.ai.ringkas : ''] : []);
      const isiKomunitas = (t) => [t.komunitas_id ? namaKomunitas(t.komunitas_id) : ''];
      const csv = '﻿' + [[...kolom, 'komunitas', ...judulAi, ...judulPemain].join(';'), ...semua.map((t) => [...kolom.map((k) => t[k]), ...isiKomunitas(t), ...isiAi(t), ...isiPemain(t)].map(sel).join(';'))].join('\r\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      a.download = `tim-tednas-2027-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (e) { U.pesan('Gagal mengunduh: ' + e.message, 'gagal'); }
  };

  /* ---------- Unduh berkas (ZIP) untuk backup ke Google Drive ---------- */
  const TIM_PER_ZIP = 40;
  const amanNama = (t) => String(t || '').replace(/[\\/:*?"<>|\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  const ekstensi = (path) => (String(path).match(/\.(\w+)$/) || [, 'bin'])[1];

  function daftarBerkas(t) {
    return t.pemain.flatMap((p) => {
      const awal = `Pemain ${p.urutan} - ${amanNama(p.nama)}`;
      return [[p.dokumen_path, p.dokumen_jenis], [p.profil_ml_path, 'Profil ML'], [p.follow_esports_path, 'Follow esportsdesa'],
        [p.follow_ppdt_path, 'Follow ditjen_ppdt'], [p.izin_path, 'Surat izin']]
        .filter(([path]) => path).map(([path, jenis]) => [path, `${awal} - ${amanNama(jenis)}.${ekstensi(path)}`]);
    });
  }

  function infoTim(t) {
    return [`Kode: ${t.kode}`, `Nama tim: ${t.nama_tim}`, `Desa: ${t.desa}, Kec. ${t.kecamatan}`, `Kabupaten: ${t.kabupaten}`, `Provinsi: ${t.provinsi}`,
      `WhatsApp kapten: +${t.wa_kapten}`, `Status: ${t.status}`, `Mendaftar: ${U.tanggal(t.created_at)}`, '', 'Pemain:',
      ...t.pemain.map((p) => `${p.urutan}. ${p.nama}${p.urutan === 1 ? ' (kapten)' : p.urutan === 6 ? ' (cadangan 1)' : p.urutan === 7 ? ' (cadangan 2)' : ''}, identitas ${p.dokumen_jenis}`)].join('\r\n');
  }

  /* Berkas diambil 4 sekaligus; yang gagal dicatat di GAGAL.txt supaya bisa diunduh ulang. */
  async function buatZip(daftarTim, kabar) {
    const zip = new JSZip(), gagal = [], tugas = [];
    for (const t of daftarTim) {
      const folder = zip.folder(amanNama(`${t.kode} ${t.nama_tim} - ${t.desa}`));
      folder.file('info.txt', infoTim(t));
      daftarBerkas(t).forEach(([path, nama]) => tugas.push({ folder, path, nama, tim: t.kode }));
    }
    let selesai = 0;
    const kerja = async () => {
      while (tugas.length) {
        const x = tugas.shift();
        try {
          const r = await fetch(await DB.urlDokumen(x.path));
          if (!r.ok) throw new Error('HTTP ' + r.status);
          x.folder.file(x.nama, await r.blob());
        } catch (e) { gagal.push(`${x.tim} / ${x.nama}: ${e.message}`); }
        kabar(++selesai);
      }
    };
    const total = tugas.length;
    await Promise.all(Array.from({ length: 4 }, kerja));
    if (gagal.length) zip.file('GAGAL.txt', gagal.join('\r\n'));
    return { blob: await zip.generateAsync({ type: 'blob' }), total, gagal: gagal.length };
  }

  function simpanBerkas(blob, nama) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = nama; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  $('#t-zip').onclick = async () => {
    const tombol = $('#t-zip'), teks = tombol.textContent;
    if (!window.JSZip) { U.pesan('Pustaka ZIP belum termuat. Muat ulang halaman.', 'gagal'); return; }
    tombol.disabled = true;
    try {
      const semua = [];
      for (let d = 0; ; d += 1000) {
        const { baris } = await DB.timAdmin({ prov: $('#t-prov').value, status: 'terverifikasi', dari: d, jumlah: 1000 });
        semua.push(...baris); if (baris.length < 1000) break;
      }
      if (!semua.length) { U.pesan('Belum ada tim terverifikasi untuk diunduh.', 'gagal'); return; }
      semua.reverse(); // urut dari yang paling awal mendaftar
      const bagian = Math.ceil(semua.length / TIM_PER_ZIP), tgl = new Date().toISOString().slice(0, 10);
      const wilayah = $('#t-prov').value ? amanNama($('#t-prov').selectedOptions[0].textContent).replace(/ /g, '-') : 'semua-provinsi';
      let gagal = 0;
      for (let b = 0; b < bagian; b++) {
        const tim = semua.slice(b * TIM_PER_ZIP, (b + 1) * TIM_PER_ZIP);
        const label = bagian > 1 ? `Bagian ${b + 1}/${bagian}: ` : '';
        const hasil = await buatZip(tim, (n) => { tombol.textContent = `${label}${n} berkas...`; });
        gagal += hasil.gagal;
        simpanBerkas(hasil.blob, `berkas-tednas-${wilayah}-${tgl}${bagian > 1 ? `-bagian-${b + 1}` : ''}.zip`);
      }
      U.pesan(gagal ? `Selesai, tapi ${gagal} berkas gagal diambil. Daftarnya ada di GAGAL.txt dalam ZIP.` : `Berkas ${semua.length} tim terverifikasi selesai diunduh.`, gagal ? 'gagal' : 'ok');
    } catch (e) { U.pesan('Gagal membuat ZIP: ' + e.message, 'gagal'); }
    finally { tombol.disabled = false; tombol.textContent = teks; }
  };

  $('#d-pemain-zip').onclick = async () => {
    const t = timDialog, tombol = $('#d-pemain-zip'), teks = tombol.textContent;
    if (!t || !window.JSZip) return;
    tombol.disabled = true;
    try {
      const hasil = await buatZip([t], (n) => { tombol.textContent = `${n} berkas...`; });
      simpanBerkas(hasil.blob, `${amanNama(`${t.kode} ${t.nama_tim}`).replace(/ /g, '-')}.zip`);
      if (hasil.gagal) U.pesan(`${hasil.gagal} berkas gagal diambil. Daftarnya ada di GAGAL.txt dalam ZIP.`, 'gagal');
    } catch (e) { U.pesan('Gagal membuat ZIP: ' + e.message, 'gagal'); }
    finally { tombol.disabled = false; tombol.textContent = teks; }
  };

  /* ---------- Pertandingan ---------- */
  const lingkup = () => ({ fase: $('#m-fase').value, prov: $('#m-fase').value === 'provinsi' ? $('#m-prov').value : '' });
  $('#m-fase').onchange = () => { $('#m-prov').hidden = $('#m-fase').value !== 'provinsi'; muatMatch(); };
  $('#m-prov').onchange = muatMatch;

  async function muatMatch() {
    const { fase, prov } = lingkup();
    if (fase === 'provinsi' && !prov) { $('#m-daftar').innerHTML = '<div class="kosong">Pilih provinsi untuk melihat atau membuat pertandingan.</div>'; return; }
    try {
      matchHal = await DB.matchSemua(fase, prov);
      const maksRonde = Math.max(0, ...matchHal.map((m) => m.ronde));
      $('#m-daftar').innerHTML = matchHal.length ? window.kelompokMatch(matchHal, {
        judul: (m) => (m.ronde === maksRonde && m.label !== LABEL_J3 ? `<button class="btn btn-bahaya btn-kecil" data-hapus-ronde="${m.ronde}">Hapus ronde ini</button>` : ''),
        kartu: (m) => (m.status === 'bye' ? '' : `<div class="match-aksi"><button class="btn btn-garis-gelap btn-kecil" data-ubah="${esc(m.id)}">Jadwal & Skor</button></div>`)
      }) : '<div class="kosong">Belum ada pertandingan di sini.</div>';
    } catch (e) { U.pesan('Gagal memuat pertandingan: ' + e.message, 'gagal'); }
  }

  const acak = (a) => { const x = [...a]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };

  /* Isi slot bagan ronde 1 (ukuran pangkat dua). Pertandingan "lolos tanpa lawan" disebar merata,
     jadi tidak menumpuk di satu sisi bagan. */
  function acakBagan(ids) {
    const n = ids.length;
    if (n === 1) return [ids[0], null];
    let ukuran = 2; while (ukuran < n) ukuran *= 2;
    const jmlMatch = ukuran / 2, bye = ukuran - n;
    const posBye = new Set(Array.from({ length: bye }, (_, k) => Math.floor((k * jmlMatch) / bye)));
    const slot = []; let j = 0;
    for (let i = 0; i < jmlMatch; i++) {
      slot.push(ids[j++]);
      slot.push(posBye.has(i) ? null : ids[j++]);
    }
    return slot;
  }

  /* Juara provinsi = pemenang ronde terakhir yang hanya berisi satu pertandingan. */
  function juaraProvinsi(semua) {
    const per = new Map();
    semua.forEach((m) => { if (!per.has(m.prov_kode)) per.set(m.prov_kode, []); per.get(m.prov_kode).push(m); });
    const juara = [], belum = [];
    per.forEach((ms) => {
      const r = Math.max(...ms.map((m) => m.ronde));
      const akhir = ms.filter((m) => m.ronde === r);
      if (akhir.length === 1 && akhir[0].pemenang) juara.push({ id: akhir[0].pemenang });
      else belum.push(ms[0].provinsi);
    });
    return { juara, belum };
  }

  async function buatRonde() {
    const { fase, prov } = lingkup();
    if (fase === 'provinsi' && !prov) { U.pesan('Pilih provinsi dulu.', 'gagal'); return; }
    const provNama = fase === 'provinsi' ? $('#m-prov').selectedOptions[0].textContent : null;
    const ada = (await DB.matchSemua(fase, prov)).filter((m) => m.label !== LABEL_J3);
    const ronde = Math.max(0, ...ada.map((m) => m.ronde));
    const terakhir = ada.filter((m) => m.ronde === ronde).sort((a, b) => (a.urut || 0) - (b.urut || 0));

    if (terakhir.some((m) => m.status === 'terjadwal')) { U.pesan('Masih ada pertandingan yang belum selesai di ronde terakhir.', 'gagal'); return; }
    if (ronde && terakhir.length === 1) { U.pesan('Ronde final sudah dibuat, juara sudah ditentukan dari sana.', 'gagal'); return; }

    /* Bagan tetap: ronde 1 diacak dan dilengkapi "lolos tanpa lawan" sampai jumlah slot 2, 4, 8, 16, ...;
       ronde berikutnya mempertemukan pemenang pertandingan urut 0 & 1, 2 & 3, dan seterusnya. */
    let slot;
    if (ronde) {
      slot = terakhir.map((m) => m.pemenang || null);
    } else {
      let peserta;
      if (fase === 'provinsi') {
        peserta = await DB.timTerverifikasiProv(prov);
      } else {
        const { juara, belum } = juaraProvinsi(await DB.matchSemua('provinsi', ''));
        if (belum.length && !confirm(`${belum.length} provinsi belum punya juara (${belum.slice(0, 5).join(', ')}${belum.length > 5 ? ', dst.' : ''}). Tetap buat fase nasional tanpa provinsi tersebut?`)) return;
        peserta = juara;
      }
      if (!peserta.length) { U.pesan(fase === 'provinsi' ? 'Belum ada tim terverifikasi di provinsi ini.' : 'Belum ada juara provinsi.', 'gagal'); return; }
      if (fase === 'nasional' && peserta.length < 2) { U.pesan('Fase nasional butuh minimal dua juara provinsi.', 'gagal'); return; }
      slot = acakBagan(acak(peserta).map((t) => t.id));
    }

    const n = slot.length;
    const label = U.namaBabak(fase, slot.filter(Boolean).length === 1 ? 1 : n, ronde + 1);
    const bo = fase === 'provinsi' ? 1 : n === 2 ? 5 : 3;
    const dasar = { fase, prov_kode: prov || null, provinsi: provNama, ronde: ronde + 1, label, bo };
    const baru = [];
    for (let i = 0; i < n; i += 2) {
      const a = slot[i], b = i + 1 < n ? slot[i + 1] : null, urut = i / 2;
      if (a && b) baru.push({ ...dasar, urut, tim_a: a, tim_b: b, status: 'terjadwal' });
      else if (a || b) baru.push({ ...dasar, urut, tim_a: a || b, tim_b: null, pemenang: a || b, status: 'bye' });
    }

    // Dua semifinalis yang kalah merebut juara 3, karena proposal menetapkan tiga tim terbaik.
    if (fase === 'nasional' && n === 2 && terakhir.filter((m) => m.status === 'selesai').length === 2) {
      const kalah = terakhir.map((m) => (m.pemenang === m.tim_a ? m.tim_b : m.tim_a)).filter(Boolean);
      if (kalah.length === 2) baru.push({ ...dasar, urut: 1, label: LABEL_J3, bo: 3, tim_a: kalah[0], tim_b: kalah[1], status: 'terjadwal' });
    }

    try {
      await DB.tambahMatch(baru);
      U.pesan(`${label}: ${baru.length} pertandingan dibuat.`, 'ok');
      muatMatch();
    } catch (e) { U.pesan('Gagal membuat ronde: ' + e.message, 'gagal'); }
  }
  $('#m-buat').onclick = async () => { const b = $('#m-buat'); b.disabled = true; try { await buatRonde(); } finally { b.disabled = false; } };

  $('#m-daftar').onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.hapusRonde) {
      if (!confirm('Hapus seluruh pertandingan pada ronde ini?')) return;
      const { fase, prov } = lingkup();
      try { await DB.hapusRonde(fase, prov, Number(b.dataset.hapusRonde)); muatMatch(); }
      catch (err) { U.pesan('Gagal menghapus ronde: ' + err.message, 'gagal'); }
    } else if (b.dataset.ubah) bukaMatch(matchHal.find((m) => m.id === b.dataset.ubah));
  };

  /* Nilai datetime-local dibaca sebagai WIB, apa pun zona waktu komputer admin. */
  const keLokalWIB = (iso) => (iso ? new Date(new Date(iso).getTime() + 7 * 3600000).toISOString().slice(0, 16) : '');
  const dariLokalWIB = (s) => (s ? new Date(s + ':00+07:00').toISOString() : null);

  function bukaMatch(m) {
    matchEdit = m;
    const maksRonde = Math.max(...matchHal.map((x) => x.ronde));
    const terkunci = m.ronde < maksRonde;
    $('#dm-peringatan').hidden = !terkunci;
    ['#dm-sa', '#dm-sb', '#dm-menang'].forEach((s) => { $(s).disabled = terkunci; });
    $('#dm-jadwal').value = keLokalWIB(m.jadwal);
    $('#dm-a').textContent = 'Skor ' + (m.a_nama || '(tim dihapus)');
    $('#dm-b').textContent = 'Skor ' + (m.b_nama || '(tim dihapus)');
    $('#dm-sa').value = m.skor_a ?? ''; $('#dm-sb').value = m.skor_b ?? '';
    const opsi = [['', 'Ikuti skor']];
    if (m.tim_a) opsi.push([m.tim_a, m.a_nama]);
    if (m.tim_b) opsi.push([m.tim_b, m.b_nama]);
    $('#dm-menang').innerHTML = opsi.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('');
    const tanpaSkor = m.pemenang && m.skor_a === null && m.skor_b === null;
    $('#dm-menang').value = tanpaSkor ? m.pemenang : '';
    $('#dm-live').value = m.tautan_live || '';
    $('#dm-salah').hidden = true;
    $('#d-match').showModal();
  }

  $('#dm-simpan').onclick = async () => {
    const m = matchEdit, salah = (t) => { $('#dm-salah').textContent = t; $('#dm-salah').hidden = false; };
    const sa = $('#dm-sa').value, sb = $('#dm-sb').value, manual = $('#dm-menang').value;
    const live = $('#dm-live').value.trim();
    if (live && !/^https?:\/\//i.test(live)) { salah('Tautan siaran harus diawali https://'); return; }
    const d = { jadwal: dariLokalWIB($('#dm-jadwal').value), tautan_live: live || null };

    if (!$('#dm-sa').disabled) {
      if ((sa === '') !== (sb === '')) { salah('Isi kedua skor, atau kosongkan keduanya.'); return; }
      let pemenang = manual || null;
      if (sa !== '') {
        const a = Number(sa), b = Number(sb), syarat = (m.bo + 1) / 2;
        if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0) { salah('Skor harus bilangan bulat.'); return; }
        if (a === b) { salah('Skor seri tidak bisa menentukan pemenang.'); return; }
        if (Math.max(a, b) !== syarat || a + b > m.bo) { salah(`Format BO${m.bo}: pemenang harus tepat ${syarat} kemenangan.`); return; }
        const dariSkor = a > b ? m.tim_a : m.tim_b;
        if (!dariSkor) { salah('Tim pemenang menurut skor sudah dihapus. Kosongkan skor, lalu pilih pemenang.'); return; }
        if (manual && manual !== dariSkor) { salah('Pilihan pemenang tidak sesuai dengan skor.'); return; }
        pemenang = dariSkor;
        d.skor_a = a; d.skor_b = b;
      } else { d.skor_a = null; d.skor_b = null; }
      d.pemenang = pemenang;
      d.status = pemenang ? 'selesai' : 'terjadwal';
    }
    try { await DB.ubahMatch(m.id, d); $('#d-match').close(); U.pesan('Tersimpan.', 'ok'); muatMatch(); }
    catch (e) { salah('Gagal menyimpan: ' + e.message); }
  };

  /* ---------- Galeri ---------- */
  async function muatGaleri() {
    try {
      galeriHal = await DB.galeri();
      $('#g-daftar').innerHTML = galeriHal.length ? galeriHal.map((g) => {
        const k = U.kartuGaleri(g);
        return k.replace('</figure>', `<div style="padding:0 12px 12px"><button class="btn btn-bahaya btn-kecil" data-g="${esc(g.id)}">Hapus</button></div></figure>`);
      }).join('') : '<div class="kosong" style="grid-column:1/-1">Galeri masih kosong.</div>';
    } catch (e) { U.pesan('Gagal memuat galeri: ' + e.message, 'gagal'); }
  }
  $('#g-berkas').onchange = async (e) => {
    const files = [...e.target.files], st = $('#g-status'); let ok = 0;
    for (const [i, f] of files.entries()) {
      if (f.size > 50 * 1024 * 1024) { U.pesan(`${f.name} melebihi 50 MB, dilewati.`, 'gagal'); continue; }
      st.textContent = `Mengunggah ${i + 1} dari ${files.length}: ${f.name}`;
      try { await DB.unggahGaleri(f, $('#g-judul').value.trim()); ok++; }
      catch (err) { U.pesan(`${f.name} gagal: ${err.message}`, 'gagal'); }
    }
    st.textContent = ok ? `${ok} berkas ditambahkan.` : '';
    e.target.value = ''; $('#g-judul').value = '';
    muatGaleri();
  };
  $('#g-tambah').onclick = async () => {
    const url = $('#g-tautan').value.trim();
    if (!/^https?:\/\//i.test(url)) { U.pesan('Tautan harus diawali https://', 'gagal'); return; }
    try { await DB.tambahTautan(url, $('#g-judul').value.trim()); $('#g-tautan').value = ''; $('#g-judul').value = ''; muatGaleri(); }
    catch (e) { U.pesan('Gagal menambah tautan: ' + e.message, 'gagal'); }
  };
  $('#g-daftar').onclick = async (e) => {
    const b = e.target.closest('[data-g]'); if (!b || !confirm('Hapus item galeri ini?')) return;
    try { await DB.hapusGaleri(galeriHal.find((g) => g.id === b.dataset.g)); muatGaleri(); }
    catch (err) { U.pesan('Gagal menghapus: ' + err.message, 'gagal'); }
  };

  /* ---------- Pengaturan ---------- */
  async function muatAtur() {
    const s = await DB.pengaturan();
    $('#a-status').textContent = s.pendaftaran_buka ? 'Pendaftaran sedang DIBUKA.' : 'Pendaftaran sedang DITUTUP.';
    const t = $('#a-tukar');
    t.textContent = s.pendaftaran_buka ? 'Tutup Pendaftaran' : 'Buka Pendaftaran';
    t.onclick = async () => {
      try { await DB.setPendaftaran(!s.pendaftaran_buka); muatAtur(); }
      catch (e) { U.pesan('Gagal mengubah: ' + e.message, 'gagal'); }
    };

    // Isian datetime-local dibaca sebagai WIB, apa pun zona waktu komputer admin.
    const j = s.buka_mulai ? new Date(s.buka_mulai) : null;
    $('#a-jadwal').value = j ? j.toLocaleString('sv-SE', { timeZone: 'Asia/Jakarta' }).slice(0, 16).replace(' ', 'T') : '';
    $('#a-jadwal-status').textContent = !j ? 'Tidak ada jadwal.'
      : (j > new Date() ? 'Formulir dibuka otomatis ' : 'Jadwal sudah lewat: ') + U.jadwalWib(j) + '.';
    const simpanJadwal = async (iso) => {
      try { await DB.setJadwalBuka(iso); U.pesan('Jadwal tersimpan.'); muatAtur(); }
      catch (e) { U.pesan('Gagal menyimpan jadwal: ' + e.message, 'gagal'); }
    };
    $('#a-jadwal-simpan').onclick = () => {
      const v = $('#a-jadwal').value;
      if (!v) { U.pesan('Isi tanggal dan jam dulu.', 'gagal'); return; }
      simpanJadwal(new Date(v + ':00+07:00').toISOString());
    };
    $('#a-jadwal-hapus').onclick = () => { if (confirm('Hapus jadwal buka? Formulir langsung mengikuti status buka/tutup.')) simpanJadwal(null); };
  }

  mulai();
})();
