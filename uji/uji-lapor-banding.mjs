/**
 * Uji halaman Lapor (19 Des 2026, sesudah server MZone penuh dan arahan user): banding ke wasit manusia, bukti chat/layar
 * game untuk banding dan laporan lawan tidak datang, batas jawab yang bisa sampai besok pagi ditulis lengkap dengan harinya,
 * dan tombol "Benar, Kami Kalah" sudah tidak ada. Memakai halaman ASLI; API MZone ditiru server lokal.
 *   node uji/uji-lapor-banding.mjs     (PLAYWRIGHT=<jalur paket playwright> bila tidak ditemukan otomatis)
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
if (!chromium) { console.log("Playwright tidak ditemukan — uji banding dilewati (set PLAYWRIGHT=…)"); process.exit(0); }

// PNG 2×2 yang sah, cukup untuk createImageBitmap di peramban.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==", "base64");
const BATAS = "2026-12-19T02:00:00.000Z"; // Sabtu 19 Des 09.00 WIB
const dasar = (id, key, state, ekstra = {}) => ({
  id, key, round: "Babak 1", opponent: `Lawan ${key}`, opponentCode: "TED-00099", opponentHint: null, scheduledAt: "2026-12-18T11:00:00.000Z",
  state, bestOf: 1, score: null, walkover: false, roomOpensAt: null, room: null, roomMaker: true, roomHost: null, canSetRoom: false,
  roomFallbackAt: null, claim: null, submission: null, canClaimWin: false, canClaimNoShow: false, noShowAt: "2026-12-18T11:15:00.000Z",
  canAppeal: false, appealUntil: null, ...ekstra,
});
const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222", C3 = "33333333-3333-4333-8333-333333333333";
let laga;
const awal = () => {
  laga = [
    dasar(A, "M1-21", "CLAIM_AGAINST", { claim: { mine: false, kind: "NO_SHOW", deadlineAt: BATAS }, canAppeal: true, appealUntil: BATAS }),
    dasar(B, "M1-22", "OPEN", { canClaimNoShow: true }),
    dasar(C3, "M1-23", "LOST", { score: { mine: 0, theirs: 1 }, walkover: true, canAppeal: true, appealUntil: "2026-12-19T14:00:00.000Z" }),
  ];
};
awal();
const timDto = () => ({ code: "TED-00001", name: "Tim Desa 1", started: true, matches: laga, outcome: "PLAYING", serverTime: new Date().toISOString() });
const catat = { bukti: [], klaim: [], banding: [] };

const JENIS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".ico": "image/x-icon" };
const srv = createServer(async (req, res) => {
  const u = new URL(req.url, "http://x");
  const mentah = await new Promise((ok) => { const p = []; req.on("data", (c) => p.push(c)); req.on("end", () => ok(Buffer.concat(p))); });
  const kirim = (kode, o) => { res.writeHead(kode, { "content-type": "application/json", "access-control-allow-origin": "*" }); res.end(JSON.stringify(o)); };
  if (req.method === "OPTIONS") { res.writeHead(204, { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" }); return res.end(); }
  if (u.pathname === "/js/config.js") {
    res.writeHead(200, { "content-type": "text/javascript" });
    return res.end(`window.APP_CONFIG = { SUPABASE_URL: "http://${req.headers.host}/sb", SUPABASE_ANON_KEY: "uji", MZONE_API: "http://${req.headers.host}/mz", WA_GRUP: "https://chat.whatsapp.com/UjiGrup" };`);
  }
  if (u.pathname.startsWith("/mz/")) {
    const p = u.pathname.slice(3);
    if (p === "/tednas/lapor/masuk") return kirim(200, { token: "tok", team: timDto() });
    if (req.headers["x-tim-token"] !== "tok") return kirim(401, { message: "Isi kode tim lagi." });
    if (p === "/tednas/lapor" && req.method === "GET") return kirim(200, timDto());
    if (p === "/tednas/lapor/bukti") {
      catat.bukti.push({ laga: u.searchParams.get("laga"), jenis: req.headers["content-type"], ukuran: mentah.length });
      return kirim(200, { key: `dispute_evidence/owner/bukti-${catat.bukti.length}.jpg` });
    }
    const b = mentah.length ? JSON.parse(mentah.toString()) : {};
    if (p === "/tednas/lapor/klaim") {
      catat.klaim.push(b);
      laga = laga.map((m) => (m.id === b.matchId ? { ...m, state: "CLAIMED", canClaimNoShow: false, claim: { mine: true, kind: b.kind, deadlineAt: BATAS } } : m));
      return kirim(200, timDto());
    }
    if (p === "/tednas/lapor/banding") {
      catat.banding.push(b);
      laga = laga.map((m) => (m.id === b.matchId ? { ...m, state: "IN_REVIEW", claim: null, canAppeal: false } : m));
      return kirim(200, timDto());
    }
    return kirim(404, { message: `tiruan tidak tahu ${p}` });
  }
  if (u.pathname.startsWith("/sb/")) return kirim(404, { message: "tidak dipakai" });
  let f = normalize(decodeURIComponent(u.pathname)).replace(/^([/\\])+/, "");
  f = join(PUBLIK, f || "index.html");
  if (!existsSync(f) && existsSync(f + ".html")) f += ".html";
  if (!f.startsWith(PUBLIK) || !existsSync(f) || statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": JENIS[extname(f)] || "application/octet-stream" });
  res.end(readFileSync(f));
});
await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
const ASAL = `http://127.0.0.1:${srv.address().port}`;
const peramban = await chromium.launch().catch(() => chromium.launch({ channel: "chrome" }));
let lulus = 0, halaman;
const galat = [];
const tutup = async () => { await peramban.close().catch(() => {}); srv.close(); };
const uji = async (nama, f) => {
  try { await f(); lulus++; } catch (e) {
    const g = join(tmpdir(), "tednas-uji-lapor-banding.png"); await halaman?.screenshot({ path: g, fullPage: true }).catch(() => {});
    console.error(`GAGAL: ${nama} (tangkapan layar: ${g})\n`, e); await tutup(); process.exit(1);
  }
};
const kartu = (id) => halaman.locator(`article.lp-laga[data-laga="${id}"]`);
const berkas = (n) => Array.from({ length: n }, (_, i) => ({ name: `bukti-${i + 1}.png`, mimeType: "image/png", buffer: PNG }));

await uji("masuk: klaim lawan tampil dengan batas lengkap (hari + jam WIB), tanpa tombol Benar, Kami Kalah", async () => {
  const ctx = await peramban.newContext({ viewport: { width: 400, height: 900 } });
  halaman = await ctx.newPage();
  halaman.on("pageerror", (e) => galat.push(e.message));
  halaman.on("dialog", (d) => d.accept());
  await halaman.goto(`${ASAL}/lapor.html`);
  await halaman.fill("#kode", "TED-00001"); await halaman.fill("#wa", "081234567891");
  await halaman.click("#masuk-tombol");
  await halaman.waitForSelector("#tim:not([hidden])");
  const a = await kartu(A).textContent();
  assert.match(a, /Lawan melaporkan timmu tidak datang/);
  assert.match(a, /Sabtu, 19 Des.*09\.00 WIB/);
  assert.match(a, /janjian main jam lain/);
  assert.equal(await halaman.locator("[data-akui]").count(), 0);
  assert.doesNotMatch(await halaman.textContent("main"), /Benar, Kami Kalah/);
  assert.equal(await kartu(A).locator("details.lp-banding[open]").count(), 1, "banding langsung terbuka saat diklaim lawan");
  assert.equal(await kartu(C3).locator("details.lp-banding:not([open])").count(), 1, "laga kalah: banding tersedia, tertutup");
  assert.match(await kartu(C3).textContent(), /Sabtu, 19 Des.*21\.00 WIB/);
  assert.equal(await kartu(B).locator("details.lp-banding").count(), 0, "laga yang belum selesai tidak punya banding");
  assert.match(await halaman.textContent(".lp-petunjuk"), /wasit panitia/);
});

await uji("banding: alasan terlalu pendek ditolak di peramban, tanpa unggah apa pun", async () => {
  await kartu(A).locator("[data-alasan]").fill("telat dikit");
  await kartu(A).locator("[data-banding]").click();
  assert.match(await kartu(A).locator("[data-salah]").textContent(), /minimal 20 huruf/);
  assert.equal(catat.bukti.length + catat.banding.length, 0);
});

await uji("banding: lebih dari 5 bukti ditolak; 2 bukti diunggah satu per satu lalu banding dikirim dengan kuncinya", async () => {
  await kartu(A).locator("[data-bukti]").setInputFiles(berkas(6));
  assert.match(await kartu(A).locator("[data-salah]").textContent(), /Maksimal 5 gambar/);
  await kartu(A).locator("[data-bukti]").setInputFiles(berkas(2));
  assert.equal(await kartu(A).locator("[data-pratinjau-bukti] img").count(), 2);
  const alasan = "Kami sudah sepakat main jam 19.30 dengan kapten lawan, bukti chat terlampir.";
  await kartu(A).locator("[data-alasan]").fill(alasan);
  await kartu(A).locator("[data-banding]").click();
  await halaman.waitForFunction((id) => /diperiksa wasit panitia/.test(document.querySelector(`article.lp-laga[data-laga="${id}"]`)?.textContent || ""), A);
  assert.equal(catat.bukti.length, 2);
  assert.ok(catat.bukti.every((x) => x.laga === A && /^image\//.test(x.jenis) && x.ukuran > 0));
  assert.deepEqual(catat.banding, [{ matchId: A, reason: alasan, evidenceKeys: ["dispute_evidence/owner/bukti-1.jpg", "dispute_evidence/owner/bukti-2.jpg"] }]);
  assert.equal(await kartu(A).locator("details.lp-banding").count(), 0, "sesudah banding tidak bisa banding lagi");
});

await uji("lawan tidak datang: bukti chat ikut dikirim; tanpa bukti juga boleh; teks menyebut boleh janjian jam lain", async () => {
  assert.match(await kartu(B).textContent(), /janjian main di jam lain/);
  await kartu(B).locator("[data-bukti]").setInputFiles(berkas(1));
  await kartu(B).locator("[data-klaim='NO_SHOW']").click();
  await halaman.waitForFunction((id) => /menunggu jawaban lawan sampai/.test(document.querySelector(`article.lp-laga[data-laga="${id}"]`)?.textContent || ""), B);
  assert.equal(catat.bukti.length, 3);
  assert.deepEqual(catat.klaim, [{ matchId: B, kind: "NO_SHOW", evidenceKeys: ["dispute_evidence/owner/bukti-3.jpg"] }]);
  assert.match(await kartu(B).textContent(), /Sabtu, 19 Des.*09\.00 WIB.*wasit panitia/s);
});

await uji("tanpa galat JavaScript", async () => {
  assert.deepEqual(galat, []);
});

await tutup();
console.log(`${lulus} uji halaman Lapor (banding, bukti, tanpa akui kalah) lulus`);
