/* Komponen bersama: navigasi, kaki halaman, dan pembantu kecil. */
(function () {
  const U = {};
  U.esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  U.$ = (s, r) => (r || document).querySelector(s);
  U.$$ = (s, r) => [...(r || document).querySelectorAll(s)];
  U.angka = (n) => Number(n || 0).toLocaleString('id-ID');
  U.tanggal = (s) => (s ? new Date(s).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '-');
  U.waktu = (s) => (s ? new Date(s).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' WIB' : 'Jadwal menyusul');
  U.jadwalWib = (s) => {
    const z = { timeZone: 'Asia/Jakarta' }, d = new Date(s);
    return d.toLocaleDateString('id-ID', { ...z, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) +
      ' pukul ' + d.toLocaleTimeString('id-ID', { ...z, hour: '2-digit', minute: '2-digit' }).replace(':', '.') + ' WIB';
  };
  // Naikkan DATA_VERSI tiap public/data berubah, supaya browser tidak memakai salinan lama.
  const DATA_VERSI = '3';
  U.jsonData = async (p) => { const r = await fetch(`${p}?v=${DATA_VERSI}`); if (!r.ok) throw new Error('Gagal memuat ' + p); return r.json(); };
  U.provinsi = () => U.jsonData('data/provinsi.json');

  /* Nama babak mengikuti jumlah tim tersisa pada ronde tersebut. */
  U.namaBabak = (fase, jumlahTim, ronde) => {
    if (jumlahTim === 1) return 'Lolos Tanpa Lawan';
    if (jumlahTim === 2) return fase === 'nasional' ? 'Final' : 'Final Provinsi';
    if (jumlahTim <= 4) return 'Semifinal';
    if (jumlahTim <= 8) return 'Perempat Final';
    return 'Ronde ' + ronde;
  };

  /* Tautan galeri ditampilkan hanya bila memakai http(s), supaya admin tak bisa keliru menyimpan skema lain. */
  U.urlAman = (u) => (/^https?:\/\//i.test(u) || /^data:(image|video)\//i.test(u) ? u : '#');
  U.kartuGaleri = (g) => {
    const judul = U.esc(g.judul), url = U.esc(U.urlAman(g.url));
    const isi = g.jenis === 'foto' ? `<img src="${url}" alt="${judul}" loading="lazy">`
      : g.jenis === 'video' ? `<video src="${url}" controls preload="metadata"></video>`
      : `<a class="kartu-tautan" href="${url}" target="_blank" rel="noopener">▶ Tonton video</a>`;
    return `<figure>${isi}${judul ? `<figcaption>${judul}</figcaption>` : ''}</figure>`;
  };

  /* Peraturan resmi dari panitia. Dipakai di halaman Peraturan dan langkah pertama formulir. */
  U.PERATURAN = [
    ['A. Kriteria Umum', [
      'WNI dan berdomisili di kabupaten/kota yang sama dengan desa yang diwakili, dibuktikan dengan kartu identitas atau surat yang memuat alamat/domisili.',
      'Berusia 15–30 tahun per 15 Januari 2027. Peserta di bawah 17 tahun wajib mendapat izin orang tua/wali.',
      'Bersedia mematuhi seluruh peraturan turnamen.',
      'Setiap pemain wajib mengikuti (follow) akun Instagram @esportsdesa.official dan @ditjen_ppdt.']],
    ['B. Kriteria Tim', [
      'Terdiri atas 5 pemain inti dan maksimal 2 pemain cadangan.',
      'Seluruh anggota tim berdomisili di desa, setiap desa boleh mengirimkan lebih dari satu tim.',
      'Pemain dalam satu tim diperbolehkan berasal dari gabungan beberapa desa.',
      'Setiap pemain hanya boleh terdaftar pada 1 tim.',
      'Satu tim menunjuk 1 orang kapten sebagai narahubung.']],
    ['C. Akun dan Perangkat', [
      'Menggunakan akun gim pribadi.',
      'Dilarang menggunakan akun pinjaman, joki, atau cheat.',
      'Menyiapkan perangkat dan koneksi internet secara mandiri untuk babak daring.']],
    ['D. Dokumen Pendaftaran', [
      'Kartu identitas setiap pemain: KTP, KK, KIA, SIM, kartu pelajar, surat keterangan domisili, atau identitas/surat lain yang menunjukkan nama, tanggal lahir, dan alamat/domisili. NIK boleh disensor.',
      'Surat izin orang tua/wali bagi peserta di bawah 17 tahun.',
      'Tangkapan layar profil akun gim.',
      'Tangkapan layar bukti follow Instagram @esportsdesa.official dan @ditjen_ppdt setiap pemain.',
      'Nomor WhatsApp kapten dan setiap pemain.',
      'Tangkapan layar post twibbon TEDNas 2027 di story atau feed Instagram dengan tag @esportsdesa.official, cukup 1 per tim.']],
    ['E. Larangan dan Sanksi', [
      'Pemain profesional yang masih terikat kontrak atau mantan pemain profesional (MPL, MDL, dan Liga Esports Nasional) tidak diperkenankan mengikuti turnamen.',
      'Pelanggaran berupa pemalsuan data, ketidaksesuaian domisili, joki, cheat, dan pengaturan skor dapat dikenai diskualifikasi.',
      'Panitia berhak melakukan verifikasi dan membatalkan kepesertaan apabila ditemukan pelanggaran.']]
  ];
  U.unduhIzin = '<a href="unduhan/surat-izin-orang-tua.pdf" download>PDF untuk dicetak</a> · <a href="unduhan/surat-izin-orang-tua.docx" download>Word untuk diisi</a> · <a href="unduhan/contoh-surat-izin-orang-tua.pdf" target="_blank" rel="noopener">lihat contoh</a>';
  U.peraturanHtml = () => U.PERATURAN.map(([j, isi]) => `<h3>${U.esc(j)}</h3><ul>${isi.map((x) => `<li>${U.esc(x)}</li>`).join('')}</ul>`
    + (j.startsWith('D.') ? `<p class="unduh-izin">Format surat izin orang tua/wali: ${U.unduhIzin}</p><p class="unduh-izin">Twibbon TEDNas 2027: <a href="twibbon.html">pasang foto di twibbon</a> · <a href="unduhan/twibbon-tednas-2027.png" download>unduh bingkainya (untuk video)</a></p>` : '')).join('');

  /* Foto diperkecil di HP pengguna (sisi terpanjang 1280 px, JPEG 0,72) sebelum diunggah: hemat kuota dan
     penyimpanan Drive. Dipakai halaman daftar dan halaman perbaikan berkas. PDF & yang gagal dibaca: apa adanya. */
  U.kecilkanFoto = async (f) => {
    if (!f.type.startsWith('image/')) return f;
    try {
      const gambar = await createImageBitmap(f);
      const skala = Math.min(1, 1280 / Math.max(gambar.width, gambar.height));
      const c = document.createElement('canvas');
      c.width = Math.round(gambar.width * skala); c.height = Math.round(gambar.height * skala);
      c.getContext('2d').drawImage(gambar, 0, 0, c.width, c.height);
      gambar.close();
      const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.72));
      if (!blob || blob.size >= f.size) return f;
      return new File([blob], f.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
    } catch (e) { return f; }
  };

  /* Tautan komunitas ToT (lombanya di MZone; di sini hanya pencatatan): esportsdesa.id/k/<nomor> dialihkan ke
     daftar?k=<nomor> (vercel.json); ?k= juga diterima di halaman mana pun. Disimpan 30 hari di browser, supaya tetap
     tercatat walau pendaftar membuka halaman lain dulu atau kembali besok. Tautan yang dibuka terakhir yang berlaku.
     Tanpa tautan, database memasukkan tim ke komunitas bawaan (MZone Tour). */
  const KUNCI_KOMUNITAS = 'tednas_ref_komunitas';
  U.komunitas = {
    ambil() {
      const k = new URLSearchParams(location.search).get('k');
      if (/^\d{1,6}$/.test(k || '')) return Number(k);
      try { const r = JSON.parse(localStorage.getItem(KUNCI_KOMUNITAS)); return r && Date.now() - r.pada < 30 * 864e5 ? r.id : null; } catch (e) { return null; }
    },
    simpan(id) { try { localStorage.setItem(KUNCI_KOMUNITAS, JSON.stringify({ id, pada: Date.now() })); } catch (e) { /* mode privat */ } },
    hapus() { try { localStorage.removeItem(KUNCI_KOMUNITAS); } catch (e) { /* mode privat */ } }
  };
  { const k = new URLSearchParams(location.search).get('k'); if (/^\d{1,6}$/.test(k || '')) U.komunitas.simpan(Number(k)); }

  /* Kode tim pengajak (migrasi 19, program "peserta ajak peserta"; papan peringkatnya di MZone). Kodenya kode tim biasa
     (TED-00054); esportsdesa.id/r/TED-00054 dialihkan ke daftar?r=TED-00054 (vercel.json). Disimpan 30 hari di browser
     seperti tautan komunitas, dan bisa diketik sendiri di formulir. U.kodeTim menyeragamkan "ted 54" → "TED-00054". */
  U.kodeTim = (s) => {
    const m = /^\s*(?:TED)?[\s-]*0*(\d{1,5})\s*$/i.exec(String(s || ''));
    return m && Number(m[1]) > 0 ? 'TED-' + m[1].padStart(5, '0') : null;
  };
  const KUNCI_PENGAJAK = 'tednas_ref_tim';
  U.pengajak = {
    ambil() {
      const r = U.kodeTim(new URLSearchParams(location.search).get('r'));
      if (r) return r;
      try { const x = JSON.parse(localStorage.getItem(KUNCI_PENGAJAK)); return x && Date.now() - x.pada < 30 * 864e5 ? U.kodeTim(x.kode) : null; } catch (e) { return null; }
    },
    simpan(kode) { try { localStorage.setItem(KUNCI_PENGAJAK, JSON.stringify({ kode, pada: Date.now() })); } catch (e) { /* mode privat */ } },
    hapus() { try { localStorage.removeItem(KUNCI_PENGAJAK); } catch (e) { /* mode privat */ } }
  };
  { const r = U.kodeTim(new URLSearchParams(location.search).get('r')); if (r) U.pengajak.simpan(r); }

  U.pesan = (t, jenis) => {
    let w = U.$('#toasts');
    if (!w) { w = document.createElement('div'); w.id = 'toasts'; w.setAttribute('aria-live', 'polite'); document.body.append(w); }
    const d = document.createElement('div');
    d.className = 'toast ' + (jenis || ''); d.textContent = t; w.append(d);
    setTimeout(() => d.remove(), 5000);
  };

  const MENU = [['index.html', 'Beranda'], ['peraturan.html', 'Peraturan'], ['rekap.html', 'Rekap Tim'], ['status-tim.html', 'Status Tim'], ['lapor.html', 'Lapor Hasil'], ['pertandingan.html', 'Pertandingan'], ['index.html#galeri', 'Galeri']];

  function pasangKerangka() {
    const kini = location.pathname.split('/').pop().replace('.html', '') || 'index';
    const head = document.createElement('header');
    head.className = 'nav';
    head.innerHTML = `<div class="nav-isi">
      <a class="merek" href="index.html"><img src="img/logo-esports.png" alt="" width="42" height="42"><span>TEDNas<b>2027</b></span></a>
      <button class="nav-tombol" aria-label="Buka menu" aria-expanded="false"><span></span><span></span><span></span></button>
      <nav>${MENU.map(([h, n]) => `<a href="${h}" ${h.replace('.html', '') === kini ? 'aria-current="page"' : ''}>${n}</a>`).join('')}
      <a class="btn btn-emas btn-kecil" href="daftar.html">Daftar Tim</a></nav></div>`;
    document.body.prepend(head);
    const t = U.$('.nav-tombol', head);
    t.onclick = () => { const b = head.classList.toggle('buka'); t.setAttribute('aria-expanded', b); };

    if (window.DB && DB.lokal) {
      const p = document.createElement('div');
      p.className = 'pita-lokal';
      p.textContent = 'MODE LOKAL: data hanya tersimpan di browser ini. Database online belum tersambung.';
      head.after(p);
    }

    const f = document.createElement('footer');
    f.className = 'kaki';
    f.innerHTML = `<div class="kaki-isi">
      <div class="kaki-merek"><span class="kaki-logo"><img src="img/logo-kemendes.png" alt="Logo Kementerian Desa dan PDT" width="64" height="64"><img src="img/logo-ppdt.png" alt="Logo Ditjen PPDT" width="64" height="64"></span>
        <p><b>Direktorat Jenderal Percepatan Pembangunan Daerah Tertinggal</b><br>Kementerian Desa dan Pembangunan Daerah Tertinggal</p></div>
      <div class="kaki-kanan"><p>Turnamen Esports Desa Nasional 2027<br>Rangkaian Peringatan Hari Desa Nasional 2027</p>
        <p class="sosmed">Instagram: <a href="https://www.instagram.com/esportsdesa.official/" rel="noopener" target="_blank">@esportsdesa.official</a> · <a href="https://www.instagram.com/ditjen_ppdt/" rel="noopener" target="_blank">@ditjen_ppdt</a> · <a href="https://www.instagram.com/kemendespdt/" rel="noopener" target="_blank">@kemendespdt</a></p>
        <p><a class="tautan-admin" href="admin.html">Masuk Admin</a></p></div></div>`;
    document.body.append(f);
  }

  /* Migrasi 23: setelah pendaftaran ditutup (tutup_pada lewat / sakelar admin), tombol "Daftarkan Tim Desamu" di halaman
     mana pun berubah jadi info penutupan, dan baris "Pendaftaran GRATIS" diganti. Halaman tanpa tombol itu tidak memanggil DB. */
  async function tandaiTutup() {
    const tombol = document.querySelectorAll('a.btn[href="daftar.html"]');
    if (!tombol.length || !window.DB) return;
    const set = await window.DB.pengaturan().catch(() => null);
    if (!set) return;
    const tutup = set.tutup_pada ? new Date(set.tutup_pada).getTime() : 0;
    if (set.pendaftaran_buka && !(tutup && Date.now() >= tutup)) return;
    tombol.forEach((a) => {
      const s = document.createElement('span');
      s.className = a.className + ' btn-tutup'; s.setAttribute('aria-disabled', 'true');
      s.textContent = 'Pendaftaran Sudah Ditutup';
      a.replaceWith(s);
    });
    document.querySelectorAll('.gratis').forEach((g) => {
      g.textContent = tutup && Date.now() >= tutup ? `Pendaftaran sudah ditutup ${U.jadwalWib(tutup - 60000)}.` : 'Pendaftaran sedang ditutup.';
    });
  }

  document.addEventListener('DOMContentLoaded', pasangKerangka);
  document.addEventListener('DOMContentLoaded', tandaiTutup);
  window.U = U;
})();
