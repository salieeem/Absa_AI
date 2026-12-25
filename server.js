import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { DIR_APP, DIR_DATA, ambilKonfig, simpanKonfig, idBaru, ruang } from './lib/simpan.js';
import {
  sudahDipasang, cekMasuk, cocokKode, kodePasang, buatCookie, cookieKeluar, penggunaSesi, cariPengguna, aturSandi, hapusSandiAdmin,
} from './lib/masuk.js';
import {
  penggunaPublik, buatPengguna, pasangAdmin, ubahPengguna, hapusPengguna, lupakanKoneksi, pemakaian, cekBatas, catatPakai, bolehKoneksi, koneksiUntuk,
} from './lib/pengguna.js';
import { keTeks, periksaFolder, isiFolder, BATAS_BERKAS } from './lib/berkas.js';
import { TINGKAT, jejakBoleh, riwayatAman, buatSesi } from './lib/izin.js';
import { jawab, ambilModel } from './lib/ai.js';
import { lolosAccess, accessAktif } from './lib/cloudflare.js';

const PORT = Number(process.env.PORT || 3777);
const HOST = process.env.HOST || '127.0.0.1';
const NM = path.join(DIR_APP, 'node_modules');
const FONT = path.join(NM, '@fontsource-variable/atkinson-hyperlegible-next/files');

const STATIS = {
  '/': ['public/index.html', 'text/html; charset=utf-8'],
  '/app.js': ['public/app.js', 'text/javascript; charset=utf-8'],
  '/gaya.css': ['public/gaya.css', 'text/css; charset=utf-8'],
  '/logo.webp': ['public/logo.webp', 'image/webp'],
  '/maskot.webp': ['public/maskot.webp', 'image/webp'],
  '/favicon.ico': ['public/favicon.ico', 'image/x-icon'],
  '/favicon-32.png': ['public/favicon-32.png', 'image/png'],
  '/apple-touch-icon.png': ['public/apple-touch-icon.png', 'image/png'],
  '/ikon-192.png': ['public/ikon-192.png', 'image/png'],
  '/ikon-512.png': ['public/ikon-512.png', 'image/png'],
  '/manifest.webmanifest': ['public/manifest.webmanifest', 'application/manifest+json; charset=utf-8'],
  '/pustaka/marked.js': [path.join(NM, 'marked/lib/marked.esm.js'), 'text/javascript; charset=utf-8'],
  '/pustaka/purify.js': [path.join(NM, 'dompurify/dist/purify.es.mjs'), 'text/javascript; charset=utf-8'],
  '/pustaka/huruf.woff2': [path.join(FONT, 'atkinson-hyperlegible-next-latin-wght-normal.woff2'), 'font/woff2'],
  '/pustaka/huruf-miring.woff2': [path.join(FONT, 'atkinson-hyperlegible-next-latin-wght-italic.woff2'), 'font/woff2'],
};
const KEAMANAN = {
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY',
};

class Salah extends Error { constructor(pesan, kode = 400) { super(pesan); this.kode = kode; } }
const kirimJson = (res, isi, kode = 200, kepala = {}) => {
  res.writeHead(kode, { ...KEAMANAN, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...kepala });
  res.end(JSON.stringify(isi));
};
async function badan(req, batas) {
  const p = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > batas) throw new Salah('Data yang dikirim terlalu besar.', 413); p.push(c); }
  return Buffer.concat(p);
}
async function json(req) {
  if (!/^application\/json/.test(req.headers['content-type'] || '')) throw new Salah('Format tidak sah.', 415);
  try { return JSON.parse((await badan(req, 25 * 1024 * 1024)).toString('utf8')); } catch (e) { throw e instanceof Salah ? e : new Salah('JSON tidak sah.'); }
}
const teks = (v, maks, nama) => {
  if (typeof v !== 'string' || !v.trim()) throw new Salah(`${nama} belum diisi.`);
  if (v.length > maks) throw new Salah(`${nama} terlalu panjang.`);
  return v.trim();
};

// ---- bentuk yang aman untuk dikirim ke browser (API key tidak pernah ikut) ----
const koneksiPublik = (k, admin) => (admin
  ? { id: k.id, nama: k.nama, jenis: k.jenis, baseUrl: k.baseUrl, model: k.model, kunci: k.kunci ? `••••${k.kunci.slice(-4)}` : '' }
  : { id: k.id, nama: k.nama, jenis: k.jenis, model: k.model });
const sumberPublik = (s) => ({
  id: s.id, nama: s.nama, jenis: s.jenis, ket: s.ket || '', izin: s.izin, path: s.path, panjang: s.panjang,
});
const chatPublik = (c, sumber) => ({
  id: c.id, judul: c.judul, koneksi: c.koneksi, model: c.model, tutup: c.tutup || [], izinChat: c.izinChat || [],
  pesan: c.pesan.map((p) => ({
    peran: p.peran, teks: p.teks, galat: p.galat, model: p.model, koneksi: p.koneksi, akses: p.akses, catatan: p.catatan,
    lampiran: p.lampiran?.map((l) => ({ nama: l.nama, panjang: l.teks.length })),
    ditahan: p.peran === 'ai' && !!c.koneksi && !jejakBoleh(p, c, c.koneksi, sumber),
  })),
});

const admin = (req) => req.saya.peran === 'admin';
const cariKoneksi = (id) => ambilKonfig().koneksi.find((k) => k.id === id) || (() => { throw new Salah('Koneksi AI tidak ditemukan.', 404); })();
/** Koneksi yang boleh dipakai pengguna ini. Koneksi lain diperlakukan seolah tidak ada. */
function koneksiSaya(req, id) {
  const k = ambilKonfig().koneksi.find((x) => x.id === id);
  if (!k) throw new Salah('Koneksi AI tidak ditemukan.', 404);
  if (!bolehKoneksi(req.saya, k)) throw new Salah('AI ini tidak diizinkan untuk akun Anda. Hubungi admin.', 403);
  return k;
}
const cariSumber = (req, id) => req.ruang.akun.sumber.find((s) => s.id === id) || (() => { throw new Salah('Data tidak ditemukan.', 404); })();
const cariChat = (req, id) => req.ruang.bacaChat(id) || (() => { throw new Salah('Chat tidak ditemukan.', 404); })();
const cariOrang = (id) => cariPengguna(id) || (() => { throw new Salah('Pengguna tidak ditemukan.', 404); })();

/** Hanya aturan untuk AI yang boleh dipakai orang ini yang disimpan. */
function izinSah(req, izin) {
  const hasil = {};
  for (const k of koneksiUntuk(req.saya)) if (TINGKAT.includes(izin?.[k.id])) hasil[k.id] = izin[k.id];
  return hasil;
}
function isiKoneksi(k, b) {
  k.nama = teks(b.nama, 60, 'Nama');
  const model = Array.isArray(b.model) ? b.model.map((m) => String(m).trim()).filter(Boolean) : [];
  if (k.jenis === 'openai') {
    const url = teks(b.baseUrl, 300, 'Alamat API');
    let u; try { u = new URL(url); } catch { throw new Salah('Alamat API tidak sah.'); }
    if (!['http:', 'https:'].includes(u.protocol)) throw new Salah('Alamat API harus diawali https://');
    // API key lama tidak boleh ikut terkirim ke alamat baru tanpa diketik ulang.
    if (k.baseUrl && k.baseUrl !== url && k.kunci && !b.kunci) throw new Salah('Alamat API berubah. Masukkan ulang API key-nya.');
    k.baseUrl = url;
  }
  if (b.kunci) k.kunci = teks(b.kunci, 500, 'API key').replace(/\s/g, '');
  if (k.jenis === 'claude-api' && !k.kunci) throw new Salah('API key belum diisi.');
  k.model = [...new Set(model)].slice(0, 60);
}

// ---- menjawab chat ----
const izinTertunda = new Map(); // id izin -> { uid, selesai }
const sedangJalan = new Map(); // `${uid}:${idChat}` -> { kendali, chat }

async function prosesChat(req, res, id) {
  const b = await json(req);
  const { saya, ruang: r } = req;
  const chat = cariChat(req, id);
  const kunci = `${saya.id}:${id}`;
  if (sedangJalan.has(kunci)) throw new Salah('Chat ini masih menjawab pesan sebelumnya.', 409);
  const koneksi = koneksiSaya(req, b.koneksi);
  const model = teks(b.model, 200, 'Model');
  if (!koneksi.model.includes(model)) throw new Salah('Model ini tidak tersedia. Pilih model lain.');
  chat.koneksi = koneksi.id; chat.model = model;

  if (b.ulang) {
    while (chat.pesan.at(-1)?.peran === 'ai') chat.pesan.pop();
    if (!chat.pesan.length) throw new Salah('Tidak ada pesan untuk diulang.');
  } else {
    const isi = teks(b.teks, 200000, 'Pesan');
    const lampiran = (Array.isArray(b.lampiran) ? b.lampiran : []).slice(0, 10)
      .map((l) => ({ nama: teks(l.nama, 200, 'Nama lampiran'), teks: String(l.teks || '').slice(0, 200000) }));
    chat.pesan.push({ peran: 'pengguna', teks: isi, ...(lampiran.length ? { lampiran } : {}), waktu: Date.now() });
    if (chat.pesan.length === 1) chat.judul = isi.replace(/\s+/g, ' ').slice(0, 60);
  }
  try { cekBatas(saya); } catch (e) { throw new Salah(e.message, 429); }
  catatPakai(saya);
  r.simpanChat(chat);

  const kendali = new AbortController();
  sedangJalan.set(kunci, { kendali, chat });
  res.writeHead(200, { ...KEAMANAN, 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
  const kabar = (jenis, isi) => { if (!res.writableEnded && !res.destroyed) res.write(`event: ${jenis}\ndata: ${JSON.stringify(isi)}\n\n`); };
  const detak = setInterval(() => { if (!res.destroyed) res.write(': tetap tersambung\n\n'); }, 15000);
  res.on('close', () => kendali.abort());

  const catatan = [];
  const tanya = (info) => new Promise((ok) => {
    const idIzin = idBaru();
    const selesai = (jawabnya) => {
      clearTimeout(waktu); izinTertunda.delete(idIzin); kendali.signal.removeEventListener('abort', batal);
      kabar('izin-selesai', { id: idIzin, jawab: jawabnya }); ok(jawabnya);
    };
    const batal = () => selesai('tolak');
    const waktu = setTimeout(batal, 10 * 60 * 1000);
    if (kendali.signal.aborted) return batal();
    kendali.signal.addEventListener('abort', batal);
    izinTertunda.set(idIzin, { uid: saya.id, selesai });
    kabar('izin', { id: idIzin, ai: koneksi.nama, ...info });
  });

  const { riwayat, jejak } = riwayatAman(chat, koneksi.id, r.akun.sumber);
  const sesi = buatSesi({ chat, koneksi, model, tanya, kabar, jejakAwal: jejak, ruang: r, pengguna: saya });
  let hasil = ''; let galat = null;
  try {
    for await (const t of jawab({
      koneksi, model, riwayat, sesi, kendali,
      kabar: (j, isi) => { if (j === 'catatan') catatan.push(isi); kabar(j, isi); },
    })) { hasil += t; kabar('teks', t); }
    if (!hasil && !kendali.signal.aborted) galat = 'AI tidak memberi jawaban. Coba kirim ulang.';
  } catch (e) {
    if (!kendali.signal.aborted) { galat = e.message; }
  } finally {
    clearInterval(detak);
    sedangJalan.delete(kunci);
    const kini = r.bacaChat(id); // bisa saja dihapus, atau izinnya diubah, selama menjawab
    if (kini) {
      kini.izinChat = [...new Set([...(kini.izinChat || []), ...(chat.izinChat || [])])].filter((x) => !(kini.tutup || []).includes(x.split(':')[1]));
      kini.pesan.push({
        peran: 'ai', teks: hasil, koneksi: koneksi.id, model, waktu: Date.now(), jejak: sesi.jejak(), akses: sesi.akses,
        ...(galat ? { galat } : {}), ...(catatan.length ? { catatan } : {}),
        ...(kendali.signal.aborted ? { berhenti: true } : {}),
      });
      r.simpanChat(kini);
    }
    kabar('selesai', { galat });
    res.end();
  }
}
const hentikanChatMilik = (uid) => { for (const [k, v] of sedangJalan) if (k.startsWith(`${uid}:`)) v.kendali.abort(); };

// ---- rute API (semua butuh login; yang ditandai `A` hanya untuk admin) ----
const rute = [];
const tambah = (khususAdmin) => (metode, pola, fn) => rute.push([metode, new RegExp(`^${pola.replace(/:(\w+)/g, '([a-z0-9]+)')}$`), fn, khususAdmin]);
const R = tambah(false);
const A = tambah(true);

R('GET', '/api/awal', (req) => {
  const k = ambilKonfig(); const { saya, ruang: r } = req; const adm = admin(req);
  return {
    nama: k.nama, saya: { id: saya.id, nama: saya.nama, login: saya.login, peran: saya.peran },
    pakai: pemakaian(saya), instruksi: r.akun.instruksi || '', ...(adm ? { instruksiUmum: k.instruksiUmum || '' } : {}),
    koneksi: koneksiUntuk(saya).map((x) => koneksiPublik(x, adm)), sumber: r.akun.sumber.map(sumberPublik), chat: r.daftarChat(),
  };
});
A('POST', '/api/pengaturan', async (req) => {
  const b = await json(req); const k = ambilKonfig();
  k.nama = teks(b.nama, 40, 'Nama aplikasi'); k.instruksiUmum = String(b.instruksiUmum || '').slice(0, 10000).trim();
  simpanKonfig(); return { ok: true };
});
R('POST', '/api/saya', async (req) => {
  const b = await json(req);
  if (b.nama !== undefined) { req.saya.nama = teks(b.nama, 60, 'Nama'); simpanKonfig(); }
  if (b.instruksi !== undefined) { req.ruang.akun.instruksi = String(b.instruksi || '').slice(0, 10000).trim(); req.ruang.simpanAkun(); }
  return { ok: true };
});
R('POST', '/api/sandi', async (req, res) => {
  const b = await json(req);
  if (!(await cekMasuk(req.saya.login, b.lama))) throw new Salah('Kata sandi lama salah.', 403);
  await aturSandi(req.saya, b.baru); simpanKonfig();
  kirimJson(res, { ok: true }, 200, { 'set-cookie': buatCookie(req.saya, aman(req)) });
});

R('POST', '/api/chat', async (req) => {
  await json(req);
  const c = { id: idBaru(), judul: 'Chat baru', pesan: [], tutup: [], izinChat: [], dibuat: Date.now() };
  req.ruang.simpanChat(c); return chatPublik(c, req.ruang.akun.sumber);
});
R('GET', '/api/chat/:id', (req, _s, id) => chatPublik(cariChat(req, id), req.ruang.akun.sumber));
R('POST', '/api/chat/:id', async (req, _s, id) => {
  const b = await json(req); const c = cariChat(req, id); const sumber = req.ruang.akun.sumber;
  if (b.judul !== undefined) c.judul = teks(b.judul, 100, 'Judul');
  if (b.koneksi !== undefined) c.koneksi = koneksiSaya(req, b.koneksi).id;
  if (b.model !== undefined) c.model = String(b.model).slice(0, 200);
  if (Array.isArray(b.tutup)) {
    c.tutup = b.tutup.filter((x) => sumber.some((s) => s.id === x));
    c.izinChat = (c.izinChat || []).filter((x) => !c.tutup.includes(x.split(':')[1]));
    // Berlaku saat itu juga, termasuk bila AI sedang menjawab.
    const jalan = sedangJalan.get(`${req.saya.id}:${id}`);
    if (jalan) { jalan.chat.tutup = c.tutup; jalan.chat.izinChat = (jalan.chat.izinChat || []).filter((x) => !c.tutup.includes(x.split(':')[1])); }
  }
  req.ruang.simpanChat(c); return chatPublik(c, sumber);
});
R('DELETE', '/api/chat/:id', (req, _s, id) => {
  cariChat(req, id); sedangJalan.get(`${req.saya.id}:${id}`)?.kendali.abort(); req.ruang.hapusChat(id); return { ok: true };
});
R('POST', '/api/chat/:id/kirim', prosesChat);
R('POST', '/api/izin/:id', async (req, _s, id) => {
  const b = await json(req); const t = izinTertunda.get(id);
  if (!t || t.uid !== req.saya.id) throw new Salah('Permintaan izin ini sudah tidak berlaku.', 410);
  t.selesai(['sekali', 'chat'].includes(b.jawab) ? b.jawab : 'tolak'); return { ok: true };
});

R('POST', '/api/ekstrak', async (req) => {
  const nama = namaBerkas(req);
  const t = await keTeks(await badan(req, BATAS_BERKAS), nama);
  return { nama, teks: t.slice(0, 200000), dipotong: t.length > 200000 };
});
R('POST', '/api/sumber/berkas', async (req) => {
  const nama = namaBerkas(req);
  const t = await keTeks(await badan(req, BATAS_BERKAS), nama);
  let izin = {}; try { izin = JSON.parse(req.headers['x-izin'] || '{}'); } catch { /* tanpa izin = tertutup */ }
  return tambahSumber(req, { nama, jenis: 'berkas', izin, isi: t });
});
R('POST', '/api/sumber', async (req) => {
  const b = await json(req);
  if (b.jenis === 'catatan') return tambahSumber(req, { nama: teks(b.nama, 100, 'Nama'), jenis: 'catatan', ket: b.ket, izin: b.izin, isi: teks(b.isi, 2000000, 'Isi catatan') });
  if (b.jenis === 'folder') {
    // Folder ada di server, jadi hanya admin yang boleh menghubungkannya.
    if (!admin(req)) throw new Salah('Hanya admin yang bisa menghubungkan folder di server.', 403);
    const p = periksaFolder(b.path);
    return tambahSumber(req, { nama: teks(b.nama || path.basename(p), 100, 'Nama'), jenis: 'folder', ket: b.ket, izin: b.izin, path: p });
  }
  throw new Salah('Jenis data tidak dikenal.');
});
R('GET', '/api/sumber/:id/isi', (req, _s, id) => {
  const s = cariSumber(req, id);
  return s.jenis === 'folder' ? { berkas: isiFolder(s.path) } : { isi: req.ruang.bacaTeks(id) };
});
R('POST', '/api/sumber/:id', async (req, _s, id) => {
  const b = await json(req); const s = cariSumber(req, id);
  if (b.izin) s.izin = { ...s.izin, ...izinSah(req, b.izin) };
  if (b.nama !== undefined && s.jenis !== 'ingatan') s.nama = teks(b.nama, 100, 'Nama');
  if (b.ket !== undefined && s.jenis !== 'ingatan') s.ket = String(b.ket).slice(0, 300);
  if (b.isi !== undefined && s.jenis !== 'folder') { req.ruang.simpanTeks(id, String(b.isi)); s.panjang = String(b.isi).length; }
  req.ruang.simpanAkun(); return sumberPublik(s);
});
R('DELETE', '/api/sumber/:id', (req, _s, id) => {
  const s = cariSumber(req, id);
  if (s.jenis === 'ingatan') throw new Salah('Ingatan tidak bisa dihapus, tetapi isinya bisa dikosongkan.');
  req.ruang.akun.sumber = req.ruang.akun.sumber.filter((x) => x.id !== id);
  req.ruang.hapusTeks(id); req.ruang.simpanAkun(); return { ok: true };
});

A('POST', '/api/koneksi', async (req) => {
  const b = await json(req);
  if (!['claude-api', 'openai', 'claude-langganan'].includes(b.jenis)) throw new Salah('Jenis koneksi tidak dikenal.');
  if (b.jenis === 'claude-langganan' && ambilKonfig().koneksi.some((k) => k.jenis === b.jenis)) throw new Salah('Claude langganan sudah ada.');
  const k = { id: idBaru(), jenis: b.jenis }; isiKoneksi(k, b);
  ambilKonfig().koneksi.push(k); simpanKonfig(); return koneksiPublik(k, true);
});
A('POST', '/api/koneksi/:id', async (req, _s, id) => {
  const b = await json(req); const asli = cariKoneksi(id); const k = { ...asli };
  isiKoneksi(k, b); Object.assign(asli, k); simpanKonfig(); return koneksiPublik(asli, true);
});
A('DELETE', '/api/koneksi/:id', (_q, _s, id) => {
  cariKoneksi(id); const k = ambilKonfig(); k.koneksi = k.koneksi.filter((x) => x.id !== id);
  lupakanKoneksi(id); return { ok: true };
});
A('POST', '/api/model', async (req) => {
  const b = await json(req);
  // Untuk koneksi tersimpan, API key lama hanya dipakai bila alamatnya sama.
  const lama = b.id ? cariKoneksi(b.id) : null;
  const url = teks(b.baseUrl, 300, 'Alamat API');
  if (!/^https?:\/\//.test(url)) throw new Salah('Alamat API harus diawali https://');
  return { model: await ambilModel({ nama: b.nama || 'Penyedia AI', baseUrl: url, kunci: b.kunci || (lama?.baseUrl === url ? lama.kunci : '') }) };
});

A('GET', '/api/pengguna', () => ({ pengguna: ambilKonfig().pengguna.map(penggunaPublik) }));
A('POST', '/api/pengguna', async (req) => {
  const b = await json(req);
  try { return penggunaPublik(await buatPengguna(b)); } catch (e) { throw new Salah(e.message); }
});
A('POST', '/api/pengguna/:id', async (req, _s, id) => {
  const b = await json(req); const p = cariOrang(id);
  try { await ubahPengguna(req.saya, p, b); } catch (e) { throw new Salah(e.message); }
  if (p.aktif === false) hentikanChatMilik(p.id);
  return penggunaPublik(p);
});
A('DELETE', '/api/pengguna/:id', (req, _s, id) => {
  const p = cariOrang(id);
  try { hapusPengguna(req.saya, p); } catch (e) { throw new Salah(e.message); }
  hentikanChatMilik(p.id); return { ok: true };
});

R('GET', '/api/akses', (req) => ({ akses: req.ruang.daftarAkses() }));
R('DELETE', '/api/akses', (req) => { req.ruang.kosongkanAkses(); return { ok: true }; });

function namaBerkas(req) {
  let n = ''; try { n = decodeURIComponent(req.headers['x-nama'] || ''); } catch { /* nama rusak */ }
  return path.basename(teks(n.replace(/\\/g, '/'), 200, 'Nama file'));
}
function tambahSumber(req, { nama, jenis, ket, izin, isi, path: p }) {
  const s = { id: idBaru(), nama, jenis, ket: String(ket || '').slice(0, 300), izin: izinSah(req, izin), dibuat: Date.now() };
  if (p) s.path = p;
  if (isi !== undefined) { req.ruang.simpanTeks(s.id, isi); s.panjang = isi.length; }
  req.ruang.akun.sumber.push(s); req.ruang.simpanAkun(); return sumberPublik(s);
}
const aman = (req) => req.headers['x-forwarded-proto'] === 'https';

// ---- server ----
const server = http.createServer(async (req, res) => {
  try {
    const jalur = new URL(req.url, 'http://x').pathname;
    if (!(await lolosAccess(req))) throw new Salah('Akses ditolak: masuk lewat Cloudflare Access dulu.', 403);
    if (req.method === 'GET' && STATIS[jalur]) {
      const [f, tipe] = STATIS[jalur];
      const isi = await fs.promises.readFile(path.resolve(DIR_APP, f));
      res.writeHead(200, { ...KEAMANAN, 'content-type': tipe, 'cache-control': jalur.startsWith('/pustaka/') ? 'max-age=86400' : 'no-cache' });
      return res.end(isi);
    }
    if (!jalur.startsWith('/api/')) throw new Salah('Halaman tidak ditemukan.', 404);

    // Tolak permintaan yang dipicu dari situs lain.
    if (req.method !== 'GET') {
      const asal = req.headers.origin;
      if (asal && new URL(asal).host !== req.headers.host) throw new Salah('Asal permintaan tidak dikenal.', 403);
    }
    if (jalur === '/api/status') {
      const dipasang = sudahDipasang(); const adminLama = !dipasang && ambilKonfig().pengguna.find((p) => p.peran === 'admin');
      return kirimJson(res, { dipasang, masuk: !!penggunaSesi(req), nama: ambilKonfig().nama, ...(adminLama ? { loginAdmin: adminLama.login } : {}) });
    }
    if (jalur === '/api/pasang' && req.method === 'POST') {
      const b = await json(req);
      if (sudahDipasang()) throw new Salah('Aplikasi sudah dipasang.', 403);
      if (!cocokKode(b.kode)) throw new Salah('Kode pemasangan salah. Lihat kodenya di jendela tempat aplikasi dijalankan.', 403);
      let p; try { p = await pasangAdmin({ nama: b.nama, login: b.login, sandi: b.sandi }); } catch (e) { throw new Salah(e.message); }
      return kirimJson(res, { ok: true }, 200, { 'set-cookie': buatCookie(p, aman(req)) });
    }
    if (jalur === '/api/masuk' && req.method === 'POST') {
      const b = await json(req);
      let p; try { p = await cekMasuk(b.login, b.sandi); } catch (e) { throw new Salah(e.message, 403); }
      if (!p) throw new Salah('Nama pengguna atau kata sandi salah.', 403);
      return kirimJson(res, { ok: true }, 200, { 'set-cookie': buatCookie(p, aman(req)) });
    }
    if (jalur === '/api/keluar' && req.method === 'POST') return kirimJson(res, { ok: true }, 200, { 'set-cookie': cookieKeluar });
    const saya = penggunaSesi(req);
    if (!saya) throw new Salah('Silakan masuk dulu.', 401);
    req.saya = saya; req.ruang = ruang(saya.id);

    for (const [metode, pola, fn, khususAdmin] of rute) {
      const m = req.method === metode && pola.exec(jalur);
      if (m) {
        if (khususAdmin && saya.peran !== 'admin') throw new Salah('Hanya admin yang boleh melakukan ini.', 403);
        const h = await fn(req, res, ...m.slice(1));
        if (!res.headersSent) kirimJson(res, h);
        return;
      }
    }
    throw new Salah('Alamat tidak ditemukan.', 404);
  } catch (e) {
    if (!(e instanceof Salah) && e.code) console.error(e);
    if (!res.headersSent) kirimJson(res, { galat: e.message || 'Terjadi kesalahan.' }, e.kode || 400);
    else res.end();
  }
});

if (process.argv.includes('--atur-ulang-sandi')) {
  const daftar = hapusSandiAdmin();
  console.log(daftar.length ? `Kata sandi admin (${daftar.join(', ')}) dihapus. Buat yang baru lewat alamat dan kode pemasangan saat aplikasi berjalan.` : 'Belum ada admin. Pasang lewat alamat di bawah ini.');
  if (process.argv.includes('--lalu-keluar')) process.exit(0);
}
server.requestTimeout = 0;
server.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} sedang dipakai. Mungkin aplikasi ini sudah berjalan di jendela lain.` : e.message);
  process.exit(1);
});
server.listen(PORT, HOST, () => {
  const url = `http://localhost:${PORT}/${sudahDipasang() ? '' : `#kode=${kodePasang}`}`;
  console.log(`\n${ambilKonfig().nama} berjalan di ${url}`);
  if (!sudahDipasang()) console.log(`Kode pemasangan: ${kodePasang}`);
  console.log(`Data tersimpan di: ${DIR_DATA}`);
  console.log(accessAktif ? 'Cloudflare Access: aktif, permintaan lewat Cloudflare wajib membawa token Access.' : 'Cloudflare Access: tidak dipakai.');
  console.log('Tutup jendela ini untuk mematikan aplikasi.\n');
  if (process.argv.includes('--buka') && process.platform === 'win32') spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
});
