/**
 * Uji "Ganti nomor kapten" (17 Des 2026) di Chromium, memakai halaman ASLI:
 *  - admin.html: tombol Ganti di kolom WA → jendela berisi nomor pemain lain untuk dicocokkan → simpan memanggil
 *    tednas_ubah_tautan lalu tednas_ubah_tim(p_pemain = [], p_tim = {wa}); nomor salah ditolak di peramban;
 *    WA_SUDAH_ADA dari database tampil sebagai kalimat awam.
 *  - lapor.html: gagal masuk karena nomor bukan nomor kapten → petunjuk ganti sendiri di /ubah.
 *  - ubah.html (migrasi 26): peserta masuk pakai kode + nomor kapten/pemain, hanya nomor kapten & nickname yang bisa
 *    diubah, yang dikirim hanya yang berubah; tautan panitia (#KODE.token) langsung masuk lalu token dihapus dari alamat.
 * Supabase dan API MZone ditiru server lokal. Butuh internet (supabase-js dari jsDelivr).
 *   node uji/uji-ganti-wa.mjs     (PLAYWRIGHT=<jalur paket playwright> bila tidak ditemukan otomatis)
 */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname, normalize } from "node:path";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";

const AKAR = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const PUBLIK = join(AKAR, "public");
const calon = [process.env.PLAYWRIGHT, "C:/Apps/mzone-v1/node_modules/playwright", "playwright"].filter(Boolean);
let chromium;
for (const c of calon) { try { ({ chromium } = createRequire(import.meta.url)(c)); break; } catch { /* berikutnya */ } }
if (!chromium) { console.log("Playwright tidak ditemukan — uji ganti nomor dilewati (set PLAYWRIGHT=…)"); process.exit(0); }

const ADMIN = "00000000-0000-0000-0000-00000000a001";
const pemain = (n, wa) => Array.from({ length: 5 }, (_, i) => ({ id: `p${n}${i}`, urutan: i + 1, nama: `Pemain ${n}${i + 1}`, dokumen_jenis: "KTP",
  dokumen_path: `gdrive/d${n}${i}xxxxxxxx.jpg`, profil_ml_path: `gdrive/m${n}${i}xxxxxxxx.png`, follow_esports_path: null, follow_ppdt_path: null, izin_path: null,
  wa: wa && i > 0 ? `62813000${n}${i}00` : null }));
const tim = (n, wa) => ({ id: `00000000-0000-0000-0000-00000000000${n}`, kode: `TED-0000${n}`, nama_tim: `Tim Desa ${n}`, nama_kapten: `Pemain ${n}1`, wa_kapten: `62812345678${n}`,
  prov_kode: "35", provinsi: "JAWA TIMUR", kab_kode: "35.07", kabupaten: "Kabupaten Malang", kecamatan: "Pakis", desa_kode: `35.07.18.200${n}`, desa: `Desa ${n}`,
  status: "terverifikasi", status_oleh: "admin", created_at: `2026-11-1${n}T03:00:00Z`, pemain: pemain(n, wa), ai: null });
const DATA = () => [tim(2, true), tim(1, false)];
const catat = { tautan: [], ubah: [], u2: [] };
const TOK2 = "ef".repeat(20);
const u2 = { kode: "TED-00002", nama_tim: "Tim Desa 2", status: "terverifikasi", desa: "Desa 2", kabupaten: "Kabupaten Malang", wa_kapten: "628123456782",
  pemain: [{ urutan: 1, nama: "Pemain 21", ml_nick: null, nick_ai: "Aemeath" }, { urutan: 2, nama: "Pemain 22", ml_nick: "LamaKu", nick_ai: "Lama" }, { urutan: 3, nama: "Pemain 23", ml_nick: null, nick_ai: null }] };
const TOKEN = "cd".repeat(20);

const JENIS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".ico": "image/x-icon" };
const srv = createServer(async (req, res) => {
  const u = new URL(req.url, "http://x");
  const isi = await new Promise((ok) => { const p = []; req.on("data", (c) => p.push(c)); req.on("end", () => ok(Buffer.concat(p).toString())); });
  const kirim = (kode, o, kepala = {}) => { res.writeHead(kode, { "content-type": "application/json", "access-control-allow-origin": "*", ...kepala }); res.end(o === undefined ? "" : JSON.stringify(o)); };
  if (req.method === "OPTIONS") { res.writeHead(204, { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "content-range" }); return res.end(); }
  if (u.pathname === "/js/config.js") {
    res.writeHead(200, { "content-type": "text/javascript" });
    return res.end(`window.APP_CONFIG = { SUPABASE_URL: "http://${req.headers.host}/sb", SUPABASE_ANON_KEY: "uji", MZONE_API: "http://${req.headers.host}/mz", WA_GRUP: "https://chat.whatsapp.com/UjiGrup" };`);
  }
  if (u.pathname === "/mz/tednas/lapor/masuk") {
    return kirim(422, { code: "VALIDATION", message: "Nomor WhatsApp ini bukan nomor kapten yang didaftarkan untuk tim itu. Pakai nomor kapten yang diisi di formulir esportsdesa.id." });
  }
  if (u.pathname.startsWith("/sb/")) {
    const p = u.pathname.slice(3);
    if (p === "/auth/v1/token") {
      const kepalaJwt = Buffer.from(JSON.stringify({ alg: "HS256" })).toString("base64url"), muat = Buffer.from(JSON.stringify({ sub: ADMIN, exp: Math.floor(Date.now() / 1000) + 3600, role: "authenticated" })).toString("base64url");
      return kirim(200, { access_token: `${kepalaJwt}.${muat}.tanda`, token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: "r", user: { id: ADMIN, email: "admin@tednas.id", aud: "authenticated", role: "authenticated" } });
    }
    if (p === "/rest/v1/tednas_admin") return kirim(200, [{ user_id: ADMIN }]);
    if (p === "/rest/v1/rpc/tednas_statistik") return kirim(200, { total: 2, terverifikasi: 2, kabupaten: 1, provinsi: 1, per_provinsi: [] });
    if (p === "/rest/v1/rpc/tednas_ai_statistik") return kirim(200, { otomatis: 0, cek: 0, galat: 0, antre: 0 });
    if (p === "/rest/v1/rpc/tednas_komunitas_admin") return kirim(200, []);
    if (p === "/rest/v1/rpc/tednas_ubah_tautan") { catat.tautan.push(JSON.parse(isi)); return kirim(200, { token: TOKEN }); }
    if (p === "/rest/v1/rpc/tednas_ubah_tim") {
      const b = JSON.parse(isi); catat.ubah.push(b);
      if (b.p_tim && b.p_tim.wa === "6281999999999") return kirim(400, { code: "P0001", message: "WA_SUDAH_ADA", details: null, hint: null });
      return kirim(200, { ok: true, diubah: 1, diganti: 0 });
    }
    if (p === "/rest/v1/rpc/tednas_ubah2_masuk") {
      const b = JSON.parse(isi); catat.u2.push({ masuk: b });
      if (b.p_wa.replace(/\D/g, "").replace(/^0/, "62") === "6281300022100" || b.p_wa.replace(/\D/g, "").replace(/^0/, "62") === u2.wa_kapten) return kirim(200, { kode: "TED-00002", token: TOK2 });
      return kirim(200, { galat: "NOMOR_TIDAK_COCOK" });
    }
    if (p === "/rest/v1/rpc/tednas_ubah2_lihat") {
      const b = JSON.parse(isi); if (b.p_token !== TOK2) return kirim(400, { code: "P0001", message: "TAUTAN_TIDAK_SAH" });
      return kirim(200, u2);
    }
    if (p === "/rest/v1/rpc/tednas_ubah2_simpan") {
      const b = JSON.parse(isi); catat.u2.push({ simpan: b });
      if (b.p_wa) u2.wa_kapten = b.p_wa;
      for (const n of b.p_nick || []) u2.pemain.find((x) => x.urutan === n.urutan).ml_nick = n.nick || null;
      return kirim(200, { ok: true, diubah: 1 });
    }
    if (p === "/rest/v1/tednas_tim") { const d = DATA(); return kirim(200, d, { "content-range": `0-${d.length - 1}/${d.length}` }); }
    return kirim(404, { message: `tiruan tidak tahu ${p}` });
  }
  let f = normalize(decodeURIComponent(u.pathname)).replace(/^([/\\])+/, "");
  f = join(PUBLIK, f || "index.html");
  if (!f.startsWith(PUBLIK) || !existsSync(f) || statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": JENIS[extname(f)] || "application/octet-stream" });
  res.end(readFileSync(f));
});
await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
const ASAL = `http://127.0.0.1:${srv.address().port}`;

const peramban = await chromium.launch().catch(() => chromium.launch({ channel: "chrome" }));
let lulus = 0, halaman, galatKonsol = [];
const tutup = async () => { await peramban.close().catch(() => {}); srv.close(); };
const uji = async (nama, f) => {
  try { await f(); lulus++; } catch (e) {
    const g = join(tmpdir(), "tednas-uji-ganti-wa.png"); await halaman?.screenshot({ path: g, fullPage: true }).catch(() => {});
    console.error(`GAGAL: ${nama} (tangkapan layar: ${g})\n`, e); await tutup(); process.exit(1);
  }
};
const pantau = (h) => {
  h.on("pageerror", (e) => galatKonsol.push(e.message));
  h.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|_vercel/.test(m.text())) galatKonsol.push(m.text()); });
};

await uji("admin: tombol Ganti membuka jendela dengan nomor sekarang + nomor pemain lain untuk dicocokkan", async () => {
  const ctx = await peramban.newContext({ viewport: { width: 1280, height: 900 } });
  halaman = await ctx.newPage(); pantau(halaman);
  await halaman.goto(`${ASAL}/admin.html`);
  await halaman.fill("#u", "admin"); await halaman.fill("#p", "rahasia");
  await halaman.click("#masuk button");
  await halaman.waitForSelector("#panel:not([hidden])");
  await halaman.waitForFunction(() => document.querySelectorAll("#t-baris [data-gantiwa]").length === 2);
  await halaman.click("[data-gantiwa='00000000-0000-0000-0000-000000000002']");
  await halaman.waitForSelector("#d-wa[open]");
  const atas = await halaman.textContent("#d-wa-tim");
  assert.match(atas, /TED-00002 · Tim Desa 2/);
  assert.match(atas, /Kapten: Pemain 21 · nomor sekarang 08123456782/);
  const cek = await halaman.textContent("#d-wa-cek");
  assert.match(cek, /Cocokkan pengirimnya dengan nomor pemain lain di tim ini: 08130002100 \(Pemain 22\)/);
  assert.match(cek, /paling lama 10 menit/);
});

await uji("admin: nomor salah ditolak di peramban, tanpa memanggil database", async () => {
  await halaman.fill("#d-wa-baru", "12345");
  await halaman.click("#d-wa-simpan");
  assert.match(await halaman.textContent("#d-wa-salah"), /Nomor belum benar/);
  await halaman.fill("#d-wa-baru", "08123456782");
  await halaman.click("#d-wa-simpan");
  assert.match(await halaman.textContent("#d-wa-salah"), /sama dengan nomor kapten yang sekarang/);
  assert.equal(catat.ubah.length, 0);
});

await uji("admin: nomor milik kapten tim lain → kalimat awam, jendela tetap terbuka", async () => {
  await halaman.fill("#d-wa-baru", "0819-9999-9999");
  await halaman.click("#d-wa-simpan");
  await halaman.waitForFunction(() => !document.querySelector("#d-wa-salah").hidden && /tim lain/.test(document.querySelector("#d-wa-salah").textContent));
  assert.equal(await halaman.isVisible("#d-wa"), true);
});

await uji("admin: simpan = token admin lalu tednas_ubah_tim hanya dengan nomor baru", async () => {
  await halaman.fill("#d-wa-baru", "0857 1111 2222");
  await halaman.click("#d-wa-simpan");
  await halaman.waitForFunction(() => !document.querySelector("#d-wa").open);
  const akhir = catat.ubah.at(-1);
  assert.deepEqual(akhir, { p_kode: "TED-00002", p_token: TOKEN, p_pemain: [], p_tim: { wa: "6285711112222" } });
  assert.ok(catat.tautan.every((x) => x.p_tim === "00000000-0000-0000-0000-000000000002"));
  await halaman.waitForFunction(() => /Nomor kapten TED-00002 diganti ke 085711112222/.test(document.body.textContent));
});

await uji("admin: tim formulir lama tanpa nomor pemain lain → cocokkan nama", async () => {
  await halaman.click("[data-gantiwa='00000000-0000-0000-0000-000000000001']");
  await halaman.waitForSelector("#d-wa[open]");
  assert.match(await halaman.textContent("#d-wa-cek"), /tidak mencatat nomor pemain lain/);
  assert.equal(await halaman.inputValue("#d-wa-baru"), "", "isian dikosongkan tiap dibuka");
  await halaman.screenshot({ path: join(tmpdir(), "tednas-ganti-wa-dialog.png") });
  await halaman.context().close();
});

await uji("lapor: nomor bukan nomor kapten → petunjuk minta ganti ke panitia", async () => {
  const ctx = await peramban.newContext({ viewport: { width: 400, height: 860 } });
  halaman = await ctx.newPage(); pantau(halaman);
  await halaman.goto(`${ASAL}/lapor.html`);
  await halaman.waitForSelector("#masuk:not([hidden])");
  await halaman.fill("#kode", "TED-00002"); await halaman.fill("#wa", "081200000000");
  await halaman.click("#masuk-tombol");
  await halaman.waitForFunction(() => !document.querySelector("#masuk-salah").hidden);
  const t = await halaman.textContent("#masuk-salah");
  assert.match(t, /bukan nomor kapten/);
  assert.match(t, /Nomor kapten salah waktu daftar\? Ganti sendiri di esportsdesa\.id\/ubah/);
  assert.equal(await halaman.getAttribute("#masuk-salah a", "href"), "ubah");
  await halaman.screenshot({ path: join(tmpdir(), "tednas-ganti-wa-lapor.png") });
  await halaman.context().close();
});

await uji("ubah: nomor bukan milik tim ditolak; nomor pemain lain membuka data tim", async () => {
  const ctx = await peramban.newContext({ viewport: { width: 400, height: 860 } });
  halaman = await ctx.newPage(); pantau(halaman);
  await halaman.goto(`${ASAL}/ubah.html`);
  await halaman.waitForSelector("#masuk:not([hidden])");
  await halaman.fill("#kode", "ted-00002"); await halaman.fill("#wa", "081299990000");
  await halaman.click("#masuk-tombol");
  await halaman.waitForFunction(() => !document.querySelector("#masuk-salah").hidden);
  assert.match(await halaman.textContent("#masuk-salah"), /tidak terdaftar di tim itu/);
  await halaman.fill("#wa", "0813 0002 2100");
  await halaman.click("#masuk-tombol");
  await halaman.waitForSelector("#ubah:not([hidden])");
  assert.equal(await halaman.inputValue("#wa-kapten"), "08123456782");
  assert.equal(await halaman.inputValue('#nick input[data-u="1"]'), "Aemeath", "nick bacaan AI terisi");
  assert.equal(await halaman.inputValue('#nick input[data-u="2"]'), "LamaKu", "nick isian tim lebih dulu");
  assert.match(await halaman.textContent("#nick"), /Belum terbaca dari screenshot profil/);
  assert.equal(await halaman.$$eval("#ubah input", (x) => x.length), 4, "hanya nomor kapten + 3 nickname yang bisa diisi");
  assert.equal(await halaman.evaluate(() => sessionStorage.getItem("tednas_ubah")), JSON.stringify({ kode: "TED-00002", token: "ef".repeat(20) }));
});

await uji("ubah: hanya yang berubah dikirim; nomor & nick tersimpan; pesan berhasil", async () => {
  await halaman.click("#ubah-tombol");
  assert.match(await halaman.textContent("#ubah-salah"), /Belum ada yang diubah/);
  await halaman.fill("#wa-kapten", "0812-3456-7800");
  await halaman.fill('#nick input[data-u="1"]', "  ᴀᴇᴍᴇᴀᴛʜ★ ");
  await halaman.fill('#nick input[data-u="3"]', "Rizky_99");
  await halaman.click("#ubah-tombol");
  await halaman.waitForFunction(() => /Tersimpan\./.test(document.querySelector("#kabar").textContent));
  const s = catat.u2.filter((x) => x.simpan).at(-1).simpan;
  assert.deepEqual(s, { p_kode: "TED-00002", p_token: "ef".repeat(20), p_wa: "6281234567800", p_nick: [{ urutan: 1, nick: "ᴀᴇᴍᴇᴀᴛʜ★" }, { urutan: 3, nick: "Rizky_99" }] });
  assert.match(await halaman.textContent("#kabar"), /pakai nomor 081234567800.*2 nickname diperbarui.*paling lama 10 menit/);
  assert.equal(await halaman.inputValue('#nick input[data-u="3"]'), "Rizky_99");
  await halaman.screenshot({ path: join(tmpdir(), "tednas-ubah.png"), fullPage: true });
});

await uji("ubah: nomor ngawur & nick kepanjangan ditolak di peramban", async () => {
  const n = catat.u2.length;
  await halaman.fill("#wa-kapten", "12345");
  await halaman.click("#ubah-tombol");
  assert.match(await halaman.textContent("#ubah-salah"), /Nomor WhatsApp belum benar/);
  await halaman.fill("#wa-kapten", "081234567800");
  await halaman.evaluate(() => { document.querySelector('#nick input[data-u="2"]').removeAttribute("maxlength"); });
  await halaman.fill('#nick input[data-u="2"]', "x".repeat(31));
  await halaman.click("#ubah-tombol");
  assert.match(await halaman.textContent("#ubah-salah"), /paling panjang 30/);
  assert.equal(catat.u2.length, n, "tidak ada panggilan database");
  await halaman.click("#keluar");
  await halaman.waitForSelector("#masuk:not([hidden])");
  assert.equal(await halaman.evaluate(() => sessionStorage.getItem("tednas_ubah")), null, "keluar = sesi dihapus");
  await halaman.context().close();
});

await uji("ubah: tautan panitia #KODE.token langsung masuk dan token dihapus dari alamat", async () => {
  const ctx = await peramban.newContext({ viewport: { width: 400, height: 860 } });
  halaman = await ctx.newPage(); pantau(halaman);
  await halaman.goto(`${ASAL}/ubah.html#TED-00002.${"ef".repeat(20)}`);
  await halaman.waitForSelector("#ubah:not([hidden])");
  assert.equal(new URL(halaman.url()).hash, "");
  await halaman.goto("about:blank"); // pindah hash saja tidak memuat ulang halaman
  await halaman.goto(`${ASAL}/ubah.html#TED-00002.${"00".repeat(20)}`);
  await halaman.waitForSelector("#masuk:not([hidden])");
  assert.match(await halaman.textContent("#masuk-salah"), /Sesi berakhir/);
  await halaman.context().close();
});

await uji("tanpa galat skrip di halaman", async () => { assert.deepEqual(galatKonsol, []); });
await tutup();
console.log(`${lulus} uji ganti nomor kapten & nickname lulus`);
