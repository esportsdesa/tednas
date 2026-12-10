/* Catatan agen AI (ditulis untuk admin) → saran yang bisa langsung dikerjakan kapten.
   Dipakai di dua tempat:
   - admin.js: pesan WhatsApp "WA Kapten" (satu klik admin, pesan siap kirim);
   - perbaiki.js: halaman perbaikan berkas yang dibuka kapten dari tautan di pesan itu.
   Tiap saran membawa `kolom` (nama, dok, ml, ig1, ig2, izin) supaya halaman perbaikan menyorot isian yang perlu diganti.
   Catatan yang hanya bisa ditangani panitia (berkas di penyimpanan lama, gambar yang tak bisa dibaca model) tidak
   diteruskan ke kapten. */
(function () {
  const AKUN = { follow_esports: 'esportsdesa.official', follow_ppdt: 'ditjen_ppdt' };
  const KOLOM = { identitas: 'dok', dokumen: 'dok', profil_ml: 'ml', follow_esports: 'ig1', follow_ppdt: 'ig2', izin: 'izin' };
  const HANYA_PANITIA = /penyimpanan lama|Gambar terlalu besar|tidak bisa dibuka model|Alamat berkas tidak sah|di luar folder TEDNas/;
  const CARA_FOLLOW = (a) => `Buka profil @${a} di Instagram, follow, lalu screenshot sampai nama akun @${a} dan tombol "Mengikuti" terlihat.`;
  const JENIS_GANDA = { nik: 'NIK', ml: 'ID Mobile Legends' };

  /** Satu catatan AI {b, t} → {kolom, teks} untuk kapten, atau null bila hanya untuk panitia. */
  function satu(b, t) {
    t = String(t || '');
    if (HANYA_PANITIA.test(t)) return null;
    const k = KOLOM[b] || null;
    let m;
    if ((m = /^Berkas yang sama persis diunggah untuk (.+)\.$/.exec(t))) {
      return { kolom: k, teks: `Berkas yang sama diunggah untuk ${m[1]}. Unggah berkas yang sesuai untuk masing-masing.` };
    }
    if (b === 'identitas') {
      if ((m = /^Nama di dokumen "(.+)" tidak sama dengan nama terdaftar "(.+)"\.$/.exec(t))) {
        return { kolom: 'nama', teks: `Nama terdaftar "${m[2]}" berbeda dengan nama di kartu identitas ("${m[1]}"). Tulis nama lengkap sesuai kartu identitas.` };
      }
      if ((m = /^Nama "(.+)" tidak ditemukan di KK\.$/.exec(t))) {
        return { kolom: 'nama', teks: `Nama "${m[1]}" tidak ditemukan di KK. Tulis nama sesuai KK, atau unggah identitas yang memuat nama pemain ini.` };
      }
      if (/^Nama di dokumen tidak terbaca/.test(t)) return { kolom: 'dok', teks: 'Nama di kartu identitas tidak terbaca. Foto ulang dengan jelas.' };
      if ((m = /^Domisili di (.+), sedangkan tim mewakili (.+)\. Pemain satu tim/.exec(t))) {
        return { kolom: 'dok', teks: `Domisili pemain ini di ${m[1]}, padahal tim mewakili ${m[2]}. Semua pemain harus satu kabupaten/kota dengan desa yang diwakili: ganti dengan pemain lain, atau unggah identitas yang menunjukkan domisili di ${m[2]}.` };
      }
      if (/tanpa alamat yang terbaca/.test(t)) {
        return { kolom: 'dok', teks: 'Kartu identitasnya tidak memuat alamat, jadi kabupaten/kota domisilinya tidak bisa dipastikan. Unggah KTP, KK, atau surat keterangan domisili.' };
      }
      if (/^(Provinsi|Kabupaten\/kota) domisili tidak bisa dipastikan/.test(t)) {
        return { kolom: 'dok', teks: 'Alamat di kartu identitas kurang jelas. Unggah foto yang alamatnya terbaca, atau KK/surat keterangan domisili.' };
      }
      if (/^Tanggal lahir tidak terbaca/.test(t)) {
        return { kolom: 'dok', teks: 'Tanggal lahir di kartu identitas tidak terbaca. Foto ulang dengan jelas, atau unggah identitas yang memuat tanggal lahir (KTP, KK, atau KIA).' };
      }
      if ((m = /^Umur (\d+) tahun per/.exec(t))) {
        return { kolom: 'dok', teks: `Umur pemain ini ${m[1]} tahun per 15 Januari 2027, padahal syaratnya 15–30 tahun. Ganti dengan pemain lain, atau unggah identitas yang benar bila tanggal lahirnya salah terbaca.` };
      }
      if (/buram atau terpotong/.test(t)) return { kolom: 'dok', teks: 'Foto kartu identitas buram atau terpotong. Foto ulang di tempat terang, utuh, dan tidak miring.' };
      if (/bukan dokumen identitas/.test(t)) {
        return { kolom: 'dok', teks: 'Berkas yang diunggah bukan kartu identitas. Unggah KTP, KK, KIA, kartu pelajar, atau surat keterangan domisili.' };
      }
      if (/tidak ada\.$|tidak ditemukan di Drive/.test(t)) return { kolom: 'dok', teks: 'Kartu identitas tidak ditemukan. Unggah ulang.' };
    }
    if (b === 'izin') {
      if (/wajib, tetapi tidak diunggah/.test(t)) return { kolom: 'izin', teks: 'Pemain di bawah 17 tahun wajib menyertakan surat izin orang tua/wali yang sudah ditandatangani.' };
      if (/tanpa tanda tangan/.test(t)) return { kolom: 'izin', teks: 'Surat izin belum ditandatangani orang tua/wali.' };
      if ((m = /^Surat izin atas nama "(.+)", bukan/.exec(t))) return { kolom: 'izin', teks: `Surat izin atas nama "${m[1]}", bukan pemain ini. Unggah surat izin atas nama pemain ini.` };
      if (/bukan surat izin/.test(t)) return { kolom: 'izin', teks: 'Berkas yang diunggah bukan surat izin orang tua/wali. Format suratnya bisa diunduh di halaman perbaikan.' };
      return { kolom: 'izin', teks: 'Surat izin tidak terbaca. Foto ulang dengan jelas.' };
    }
    if (b === 'profil_ml') {
      if (/ID akun/.test(t)) return { kolom: 'ml', teks: 'Screenshot profil Mobile Legends belum menampilkan ID akun. Buka profil di game, lalu screenshot sampai ID dan server terlihat.' };
      if (/^Bukan tangkapan layar profil/.test(t)) return { kolom: 'ml', teks: 'Berkas profil ML bukan screenshot profil Mobile Legends. Screenshot halaman profil akun di game, sampai ID dan server terlihat.' };
      return { kolom: 'ml', teks: 'Screenshot profil Mobile Legends tidak ada. Unggah ulang.' };
    }
    if (AKUN[b]) {
      const a = AKUN[b];
      if (/tidak diunggah/.test(t)) return { kolom: k, teks: `Bukti follow @${a} belum diunggah. ${CARA_FOLLOW(a)}` };
      if (/BELUM diikuti/.test(t)) return { kolom: k, teks: `@${a} belum di-follow (tombolnya masih "Ikuti"). Follow dulu, lalu screenshot ulang.` };
      if (/bukan tangkapan layar Instagram/.test(t)) return { kolom: k, teks: `Bukti follow @${a} bukan screenshot Instagram. ${CARA_FOLLOW(a)}` };
      if (/tidak terlihat/.test(t)) return { kolom: k, teks: `Screenshot follow belum menampilkan akun @${a}. ${CARA_FOLLOW(a)}` };
      return { kolom: k, teks: `Status follow @${a} belum jelas. ${CARA_FOLLOW(a)}` };
    }
    if (b === 'twibbon') {
      const cara = 'Pasang foto di twibbon (esportsdesa.id/twibbon), post di story atau feed Instagram dengan tag @esportsdesa.official, lalu screenshot postingannya dan unggah lewat tautan ubah data.';
      if (/belum diunggah/.test(t)) return { kolom: 'twibbon', teks: `Screenshot post twibbon tim belum diunggah (cukup 1 per tim). ${cara}` };
      if (/bukan tangkapan layar Instagram/.test(t)) return { kolom: 'twibbon', teks: `Bukti twibbon bukan screenshot Instagram. ${cara}` };
      if (/^Twibbon .*tidak terlihat/.test(t)) return { kolom: 'twibbon', teks: `Twibbon TEDNas 2027 tidak terlihat di postingan. ${cara}` };
      if (/^Tag .*tidak terlihat/.test(t)) return { kolom: 'twibbon', teks: 'Tag @esportsdesa.official belum terlihat di postingan twibbon. Tag akunnya di postingan itu, lalu screenshot sampai tag-nya terlihat dan unggah lewat tautan ubah data.' };
      return { kolom: 'twibbon', teks: `Screenshot post twibbon tidak terbaca. ${cara}` };
    }
    if (b === 'nama_tim') return { kolom: null, teks: 'Nama tim dinilai mungkin mengandung unsur SARA, pornografi, atau politik praktis. Balas pesan ini dengan usulan nama tim yang baru.' };
    return { kolom: k, teks: t };
  }

  /** Pemain ganda {u, jenis, u_lain} (u_lain hanya bila pasangannya di tim yang sama) → saran. */
  function ganda(g) {
    if (g.jenis === 'berkas') {
      return { kolom: 'ml', teks: g.u_lain ? `Screenshot pemain ini sama persis dengan milik Pemain ${g.u_lain}. Unggah screenshot akun pemain ini sendiri.`
        : 'Screenshot pemain ini sama persis dengan yang dipakai tim lain. Unggah screenshot akun pemain ini sendiri.' };
    }
    const j = JENIS_GANDA[g.jenis] || g.jenis;
    return { kolom: 'dok', teks: g.u_lain ? `${j} pemain ini sama dengan Pemain ${g.u_lain} di tim ini. Setiap pemain harus orang yang berbeda.`
      : `${j} pemain ini sudah terdaftar di tim lain yang mendaftar lebih dulu. 1 orang hanya boleh di 1 tim: ganti dengan pemain lain.` };
  }

  /** ai = {tim: [{b,t,s?}], pemain: [{u, butir: [{b,t,s?}]}], ganda: [{u, jenis, u_lain}]} (bentuk tednas_perbaiki_lihat)
   *  pemain = [{urutan, nama}] → {tim: [saran], pemain: [{urutan, nama, saran: [..]}] hanya yang punya saran}. */
  function daftar(ai, pemain) {
    const per = new Map((pemain || []).map((p) => [p.urutan, []]));
    const tambah = (u, x) => { const l = per.get(u); if (x && l && !l.some((y) => y.teks === x.teks)) l.push(x); };
    const cek = (b) => !b.s || b.s === 'cek';
    for (const p of (ai && ai.pemain) || []) for (const b of p.butir || []) if (cek(b)) tambah(p.u, satu(b.b, b.t));
    for (const g of (ai && ai.ganda) || []) tambah(g.u, ganda(g));
    const tim = ((ai && ai.tim) || []).filter(cek).map((b) => satu(b.b, b.t)).filter(Boolean);
    return { tim, pemain: (pemain || []).map((p) => ({ urutan: p.urutan, nama: p.nama, saran: per.get(p.urutan) || [] })).filter((p) => p.saran.length) };
  }

  const labelPemain = (u) => `Pemain ${u}${u === 1 ? ' (kapten)' : u === 6 ? ' (cadangan 1)' : u === 7 ? ' (cadangan 2)' : ''}`;
  const kapan = (s) => (s ? Date.parse(s) || 0 : 0);

  /* Kasus pesan WA (user 17 Nov: "teks otomatisnya menyesuaikan kasusnya"). Dipilih dari status tim, hasil agen AI, jejak
     kapten (dikabari / memperbaiki), dan keanggotaan grup peserta bila diketahui. */
  const KASUS = {
    undang_grup: 'Undang ke grup',
    sudah_grup: 'Beres, sudah di grup',
    perbaiki: 'Minta perbaikan',
    perbaiki_lagi: 'Minta perbaikan lagi',
    ingatkan: 'Ingatkan perbaikan',
    diproses: 'Kabari: sedang dicek',
    panitia: 'Kabari: dicek panitia'
  };

  /** tim = baris tednas_tim; saran = hasil daftar(); info = {akhir, pada, tunggu} dari tednas_ai (null = belum dicek,
   *  undefined = tidak diketahui); diGrup = true | false | null (tidak diketahui). */
  function kasus({ tim, saran, info, diGrup }) {
    if (tim.status === 'terverifikasi') return diGrup === true ? 'sudah_grup' : 'undang_grup';
    const adaSaran = !!(saran && (saran.tim.length || saran.pemain.length));
    const dikabari = kapan(tim.kapten_dikabari), diperbaiki = kapan(tim.perbaiki_pada);
    const dicek = info ? kapan(info.pada) : 0;
    // Sedang dicek: belum ada hasil AI, hasilnya galat, kapten memperbaiki setelah pemeriksaan terakhir, atau tanpa catatan
    // untuk kapten tapi masih ada berkas yang menunggu dibaca model besar. Catatan yang sudah ada tetap dikirim walau sebagian
    // berkas masih menunggu (perilaku sejak WA Kapten pertama).
    const proses = info === undefined ? !adaSaran : (!info || info.akhir === 'galat' || diperbaiki > dicek || (!adaSaran && !!info.tunggu));
    if (proses) return 'diproses';
    if (!adaSaran) return 'panitia';
    if (!dikabari) return 'perbaiki';
    if (diperbaiki > dikabari) return 'perbaiki_lagi';
    return dicek > dikabari ? 'perbaiki' : 'ingatkan';
  }

  // 10 Des 2026 (Kemendes): perbaikan data lewat tautan ubah data dibuka sampai 15 Des 2026 23.59 WIB (migrasi 23/24).
  const BATAS_REVISI = Date.parse('2026-12-16T00:00:00+07:00');
  const barisBatas = () => (Date.now() < BATAS_REVISI ? ['Batas perbaikan data: *15 Desember 2026 pukul 23.59 WIB*.'] : []);

  /** Pesan WhatsApp untuk kapten. tim = baris tednas_tim (+pemain), ai = bentuk daftar() di atas.
   *  info / diGrup: lihat kasus(). Tanpa keduanya perilakunya sama dengan versi lama. */
  function pesanWa({ tim, ai, tautan, grup, info, diGrup = null }) {
    const d = daftar(ai, tim.pemain);
    const k = kasus({ tim, saran: d, info, diGrup });
    const baris = [`Halo Kak ${tim.nama_kapten}, kapten tim *${tim.nama_tim}* (${tim.kode}), Desa ${tim.desa}.`, ''];
    // Tim terverifikasi (user 17 Nov): isinya ajakan masuk grup peserta. Cukup minimal 1 perwakilan tim di grup, tidak harus
    // semua pemain (user 18 Nov) ⇒ sudah_grup = beres; ruang verifikasi tidak menawarkan WA untuk kasus itu.
    if (k === 'undang_grup' || k === 'sudah_grup') {
      baris.push('Tim kakak sudah *TERVERIFIKASI* di Turnamen Esports Desa Nasional 2027.');
      if (grup) {
        if (k === 'sudah_grup') baris.push('', 'Kakak sudah ada di grup WhatsApp peserta. Jadwal kualifikasi online dan pengumuman turnamen dikirim di sana:', grup);
        else baris.push('', (diGrup === false ? 'Nomor kakak belum ada di grup WhatsApp peserta. ' : '') + 'Masuk grup WhatsApp peserta (cukup minimal 1 perwakilan tim, tidak harus semua pemain). Jadwal kualifikasi online dan pengumuman turnamen dikirim di sana:', grup);
      }
      // Semua data tetap bisa diubah setelah terverifikasi (user 18 Nov; migrasi 15).
      if (tautan) baris.push('', 'Kalau ada data tim yang perlu diubah (nama tim, pemain, berkas, atau desa), pakai tautan ini (khusus tim kakak, jangan disebar):', tautan, ...barisBatas());
      baris.push('', 'Panitia TEDNas 2027');
      return baris.join('\n');
    }
    if (k === 'perbaiki' || k === 'perbaiki_lagi' || k === 'ingatkan') {
      if (k === 'perbaiki_lagi') baris.push('Terima kasih sudah memperbaiki berkas. Setelah dicek ulang, masih ada yang perlu diperbaiki:');
      else if (k === 'ingatkan') baris.push('Mengingatkan lagi ya Kak, tim kakak belum bisa diverifikasi karena masih ada berkas yang perlu diperbaiki:');
      else {
        baris.push('Terima kasih sudah mendaftar Turnamen Esports Desa Nasional 2027.');
        baris.push(tim.kapten_dikabari ? 'Ada pembaruan hasil pemeriksaan berkas tim kakak. Yang perlu diperbaiki:' : 'Dari pemeriksaan berkas, ada yang perlu diperbaiki:');
      }
      for (const x of d.tim) baris.push('', `• ${x.teks}`);
      for (const p of d.pemain) {
        baris.push('', `*${labelPemain(p.urutan)}: ${p.nama}*`);
        for (const s of p.saran) baris.push(`• ${s.teks}`);
      }
      baris.push('', 'Perbaiki langsung lewat tautan ini (khusus tim kakak, jangan disebar):', tautan, ...barisBatas(), '',
        'Setelah disimpan, berkas dicek ulang otomatis. Kalau semuanya sesuai, tim langsung terverifikasi.');
    } else {
      baris.push(kapan(tim.perbaiki_pada) > kapan(info && info.pada) ? 'Terima kasih sudah memperbaiki berkas. Berkas yang baru sedang dicek ulang.'
        : 'Terima kasih sudah mendaftar Turnamen Esports Desa Nasional 2027.');
      baris.push(k === 'panitia' ? 'Berkas tim kakak sedang diperiksa panitia.' : 'Berkas tim kakak sedang diperiksa. Kalau semuanya sesuai, tim langsung terverifikasi.',
        'Kalau ada berkas yang ingin diganti, pakai tautan ini (khusus tim kakak, jangan disebar):', tautan, ...barisBatas());
    }
    if (grup && diGrup !== true) {
      baris.push('', diGrup === false ? `Nomor kakak belum ada di grup WhatsApp peserta. Gabung untuk info jadwal: ${grup}` : `Gabung grup WhatsApp peserta untuk info jadwal: ${grup}`);
    }
    baris.push('', 'Panitia TEDNas 2027');
    return baris.join('\n');
  }

  /** Pesan WA "kirim tautan ganti pemain" (migrasi 22; user 3 Des: "kadang ada juga yang mau ganti player padahal timnya
   *  sudah terverifikasi"). Dikirim admin dari dashboard untuk kapten yang minta mengganti pemain; kode tim + tautan
   *  perbaiki# di dalamnya membuat listener mencatatnya sebagai WA terkirim, sama seperti pesan lain. */
  function pesanGanti({ tim, tautan }) {
    return [`Halo Kak ${tim.nama_kapten}, kapten tim *${tim.nama_tim}* (${tim.kode}), Desa ${tim.desa}.`, '',
      'Untuk mengganti pemain, buka tautan ini (khusus tim kakak, jangan disebar):', tautan, ...barisBatas(), '',
      'Caranya: di kartu pemain yang keluar, tekan *Ganti dengan pemain lain*. Isi nama dan nomor WhatsApp pemain pengganti, unggah kartu identitas, screenshot profil Mobile Legends, dan 2 screenshot follow Instagram, lalu tekan *Simpan Perubahan*.',
      '', tim.status === 'terverifikasi'
        ? 'Selama pemain pengganti dicek, status tim kembali Menunggu. Kalau berkasnya sesuai, tim langsung terverifikasi lagi.'
        : 'Setelah disimpan, berkas pemain pengganti dicek otomatis.',
      '', 'Panitia TEDNas 2027'].join('\n');
  }

  window.SARAN = { satu, ganda, daftar, pesanWa, pesanGanti, kasus, KASUS, labelPemain };
})();
