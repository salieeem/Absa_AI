import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { buatTiruan } from './tiruan.js';
import { periksaToken } from '../lib/cloudflare.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'absa-'));
const PORT = 3900 + Math.floor(Math.random() * 90); const U = `http://127.0.0.1:${PORT}`;
let ai; let proses; let kue = ''; let kode;

async function api(m, u, isi, kepala = {}) {
  const buf = Buffer.isBuffer(isi);
  const r = await fetch(U + u, { method: m, headers: { cookie: kue, ...(isi && !buf ? { 'content-type': 'application/json' } : {}), ...kepala }, body: isi ? (buf ? isi : JSON.stringify(isi)) : undefined });
  const c = r.headers.get('set-cookie'); if (c) kue = c.split(';')[0];
  return { s: r.status, j: await r.json() };
}
async function kirim(id, isi, saatIzin) {
  const r = await fetch(`${U}/api/chat/${id}/kirim`, { method: 'POST', headers: { cookie: kue, 'content-type': 'application/json' }, body: JSON.stringify(isi) });
  const hasil = { teks: '', izin: [], akses: [], galat: null }; let sisa = ''; const d = new TextDecoder();
  if (!r.ok) return { ...hasil, galat: (await r.json()).galat };
  for await (const c of r.body) {
    sisa += d.decode(c, { stream: true }); let i;
    while ((i = sisa.indexOf('\n\n')) >= 0) {
      const m = /^event: (.+)\ndata: (.*)$/s.exec(sisa.slice(0, i)); sisa = sisa.slice(i + 2);
      if (!m) continue; const x = JSON.parse(m[2]);
      if (m[1] === 'teks') hasil.teks += x; if (m[1] === 'akses') hasil.akses.push(x); if (m[1] === 'selesai') hasil.galat = x.galat;
      if (m[1] === 'izin') { hasil.izin.push(x); const j = await saatIzin(x); await api('POST', `/api/izin/${x.id}`, { jawab: j }); }
    }
  }
  return hasil;
}
// Menjalankan fn sebagai pengguna lain (cookie terpisah), lalu kembali ke admin.
async function sebagai(jar, fn) { const asli = kue; kue = jar.kue || ''; try { return await fn(); } finally { jar.kue = kue; kue = asli; } }
const chatBaru = async () => (await api('POST', '/api/chat', {})).j.id;
const catatan = async (nama, isi, izin) => (await api('POST', '/api/sumber', { jenis: 'catatan', nama, isi, izin })).j.id;
const A = {}; // id koneksi

before(async () => {
  ai = await buatTiruan();
  proses = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: String(PORT), DIR_DATA: dir, ABSA_UJI_URL: ai.url, HOME: dir }, stdio: ['ignore', 'pipe', 'inherit'] });
  kode = await new Promise((ok) => { let o = ''; proses.stdout.on('data', (d) => { o += d; const m = /Kode pemasangan: (\w+)/.exec(o); if (m) ok(m[1]); }); });
});
after(() => { proses.kill(); ai.tutup(); fs.rmSync(dir, { recursive: true, force: true }); });

test('login: kode pemasangan, sandi, dan tamu ditolak', async () => {
  assert.equal((await api('GET', '/api/awal')).s, 401);
  const admin = { kode, nama: 'Pemilik', login: 'pemilik', sandi: 'rahasia-panjang' };
  assert.equal((await api('POST', '/api/pasang', { ...admin, kode: 'salah' })).s, 403);
  assert.equal((await api('POST', '/api/pasang', { ...admin, sandi: 'pendek' })).s, 400);
  assert.equal((await api('POST', '/api/pasang', { ...admin, login: 'A B' })).s, 400);
  assert.equal((await api('POST', '/api/pasang', admin)).s, 200);
  const awal = (await api('GET', '/api/awal')).j;
  assert.equal(awal.saya.peran, 'admin'); assert.equal(awal.saya.login, 'pemilik');
  assert.equal((await api('POST', '/api/pasang', { ...admin, login: 'penyusup', sandi: 'rahasia-lain-lagi' })).s, 403);
  await api('POST', '/api/keluar', {}); kue = '';
  assert.equal((await api('POST', '/api/masuk', { login: 'pemilik', sandi: 'salah-sandinya' })).s, 403);
  assert.equal((await api('POST', '/api/masuk', { login: 'orang-lain', sandi: 'rahasia-panjang' })).s, 403);
  assert.equal((await api('POST', '/api/masuk', { login: ' Pemilik ', sandi: 'rahasia-panjang' })).s, 200);
  assert.equal((await api('POST', '/api/chat', {}, { origin: 'https://jahat.example' })).s, 403);
  const asli = kue; kue = asli.replace(/.$/, (c) => (c === '0' ? '1' : '0'));
  assert.equal((await api('GET', '/api/awal')).s, 401); kue = asli;
});

test('koneksi: API key tidak pernah keluar ke browser', async () => {
  A.x = (await api('POST', '/api/koneksi', { jenis: 'openai', nama: 'AI X', baseUrl: `${ai.url}/v1`, kunci: 'KUNCI-RAHASIA-X', model: ['model-a'] })).j.id;
  A.y = (await api('POST', '/api/koneksi', { jenis: 'openai', nama: 'AI Y', baseUrl: `${ai.url}/v1`, kunci: 'KUNCI-RAHASIA-Y', model: ['model-b'] })).j.id;
  A.c = (await api('POST', '/api/koneksi', { jenis: 'claude-api', nama: 'Claude API', kunci: 'sk-ant-api03-uji', model: ['sonnet'] })).j.id;
  assert.ok(!JSON.stringify((await api('GET', '/api/awal')).j).includes('KUNCI-RAHASIA'));
  assert.deepEqual((await api('POST', '/api/model', { id: A.x, baseUrl: `${ai.url}/v1` })).j.model, ['model-a', 'model-b']);
  assert.match((await api('POST', `/api/koneksi/${A.x}`, { nama: 'AI X', baseUrl: 'https://lain.example/v1', model: ['m'] })).j.galat, /Masukkan ulang/);
});

test('izin: data tertutup tidak terlihat sama sekali, data boleh bisa dibaca', async () => {
  const gaji = await catatan('Data Gaji', 'GAJI-9999', { [A.x]: 'boleh', [A.y]: 'tidak' });
  let id = await chatBaru();
  ai.diterima.length = 0; ai.naskah.push({ alat: 'baca_data', arg: { data: gaji } }, { teks: 'Gajinya GAJI-9999' });
  let h = await kirim(id, { koneksi: A.x, model: 'model-a', teks: 'berapa gaji?' });
  assert.equal(h.teks, 'Gajinya GAJI-9999'); assert.equal(h.akses[0].sumber, 'Data Gaji'); assert.equal(h.izin.length, 0);
  assert.match(ai.diterima[1].mentah, /thought_signature/); // tanda tangan Gemini ikut kembali
  assert.equal(ai.diterima[0].kepala.authorization, 'Bearer KUNCI-RAHASIA-X');

  // pindah ke AI Y dalam chat yang sama: jawaban lama tidak boleh ikut
  ai.diterima.length = 0; ai.naskah.push({ alat: 'baca_data', arg: { data: gaji } }, { alat: 'cari_data', arg: { kata_kunci: 'gaji' } }, { teks: 'tidak tahu' });
  h = await kirim(id, { koneksi: A.y, model: 'model-b', teks: 'ulangi tadi' });
  assert.equal(h.akses.length, 0); assert.equal(h.izin.length, 0);
  for (const p of ai.diterima) { assert.ok(!p.mentah.includes('GAJI-9999')); assert.ok(!p.mentah.includes('Data Gaji')); }
  const c = (await api('GET', `/api/chat/${id}`)).j; assert.equal(c.pesan[1].ditahan, true); assert.equal(c.pesan[3].ditahan, false);

  // jejak menular: jawaban lanjutan AI X yang tidak membuka data tetap ditahan dari Y
  ai.naskah.push({ teks: 'seperti kata saya, GAJI-9999' }); await kirim(id, { koneksi: A.x, model: 'model-a', teks: 'ringkas' });
  ai.diterima.length = 0; await kirim(id, { koneksi: A.y, model: 'model-b', teks: 'apa tadi?' });
  assert.ok(!ai.diterima[0].mentah.includes('GAJI-9999'));

  // dicabut dari X juga: riwayat ikut ditahan
  await api('POST', `/api/sumber/${gaji}`, { izin: { [A.x]: 'tidak' } });
  ai.diterima.length = 0; await kirim(id, { koneksi: A.x, model: 'model-a', teks: 'lagi' });
  assert.ok(!ai.diterima[0].mentah.includes('GAJI-9999'));
  id = await chatBaru();
});

test('tanya dulu: tolak, sekali, dan izin satu chat', async () => {
  const d = await catatan('Buku Harian', 'ISI-HARIAN', { [A.x]: 'tanya' }); const id = await chatBaru();
  const baca = () => ai.naskah.push({ alat: 'baca_data', arg: { data: d } }, { teks: 'selesai' });
  ai.diterima.length = 0; baca(); let h = await kirim(id, { koneksi: A.x, model: 'model-a', teks: 'buka' }, () => 'tolak');
  assert.equal(h.izin[0].sumber, 'Buku Harian'); assert.ok(!ai.diterima.some((p) => p.mentah.includes('ISI-HARIAN'))); assert.equal(h.akses[0].aksi, 'ditolak');
  ai.diterima.length = 0; ai.naskah.push({ alat: 'cari_data', arg: { kata_kunci: 'isi-harian' } }); await kirim(id, { koneksi: A.x, model: 'model-a', teks: 'cari' }, () => 'tolak');
  assert.ok(!ai.diterima.some((p) => p.mentah.includes('ISI-HARIAN'))); assert.match(ai.diterima[1].mentah, /perlu izin pengguna/);
  baca(); h = await kirim(id, { koneksi: A.x, model: 'model-a', teks: 'buka' }, () => 'sekali'); assert.ok(ai.diterima.at(-1).mentah.includes('ISI-HARIAN'));
  baca(); h = await kirim(id, { koneksi: A.x, model: 'model-a', teks: 'buka' }, () => 'chat'); assert.equal(h.izin.length, 1);
  baca(); h = await kirim(id, { koneksi: A.x, model: 'model-a', teks: 'buka' }, () => 'tolak'); assert.equal(h.izin.length, 0);
  await api('POST', `/api/chat/${id}`, { tutup: [d] });
  ai.diterima.length = 0; baca(); h = await kirim(id, { koneksi: A.x, model: 'model-a', teks: 'buka' }, () => 'sekali'); assert.equal(h.izin.length, 0);
  assert.ok(!ai.diterima.some((p) => p.mentah.includes('ISI-HARIAN') || p.mentah.includes('Buku Harian')));
});

test('ditutup saat kartu izin masih terbuka', async () => {
  const d = await catatan('Rapat', 'ISI-RAPAT', { [A.x]: 'tanya' }); const id = await chatBaru();
  ai.diterima.length = 0; ai.naskah.push({ alat: 'baca_data', arg: { data: d } });
  await kirim(id, { koneksi: A.x, model: 'model-a', teks: 'buka' }, async () => { await api('POST', `/api/sumber/${d}`, { izin: { [A.x]: 'tidak' } }); return 'chat'; });
  assert.ok(!ai.diterima.some((p) => p.mentah.includes('ISI-RAPAT')));
});

test('folder: hanya baca, tidak bisa keluar folder, file rahasia dilewati', async () => {
  const f = path.join(dir, '..', `folder-${path.basename(dir)}`); fs.mkdirSync(path.join(f, 'sub'), { recursive: true });
  fs.writeFileSync(path.join(f, 'sub', 'a.txt'), 'ISI-A'); fs.writeFileSync(path.join(f, '.env'), 'X'); fs.writeFileSync(path.join(f, 'credentials.json'), '{}');
  fs.writeFileSync(path.join(dir, '..', 'luar-absa.txt'), 'LUAR'); fs.symlinkSync(path.join(dir, '..', 'luar-absa.txt'), path.join(f, 'tautan.txt'));
  const s = (await api('POST', '/api/sumber', { jenis: 'folder', path: f, izin: { [A.x]: 'boleh' } })).j.id;
  assert.deepEqual((await api('GET', `/api/sumber/${s}/isi`)).j.berkas, ['sub/a.txt']);
  const id = await chatBaru(); ai.diterima.length = 0;
  for (const b of ['../luar-absa.txt', '.env', 'tautan.txt', 'credentials.json', 'sub/a.txt']) ai.naskah.push({ alat: 'baca_data', arg: { data: s, berkas: b } });
  const h = await kirim(id, { koneksi: A.x, model: 'model-a', teks: 'baca' });
  assert.equal(h.akses.length, 1); assert.ok(ai.diterima.at(-1).mentah.includes('ISI-A')); assert.ok(!ai.diterima.at(-1).mentah.includes('LUAR'));
  for (const p of [dir, process.cwd(), path.join(process.cwd(), 'lib')]) assert.equal((await api('POST', '/api/sumber', { jenis: 'folder', path: p })).s, 400);
  fs.rmSync(f, { recursive: true }); fs.rmSync(path.join(dir, '..', 'luar-absa.txt'));
});

test('ingatan: disimpan hanya bila disetujui, lalu dipakai', async () => {
  await api('POST', '/api/sumber/ingatan', { izin: { [A.x]: 'boleh' } }); let id = await chatBaru();
  ai.naskah.push({ alat: 'simpan_ingatan', arg: { isi: 'Suka teh' } }, { teks: 'ok' }); await kirim(id, { koneksi: A.x, model: 'model-a', teks: 'ingat' }, () => 'tolak');
  assert.equal((await api('GET', '/api/sumber/ingatan/isi')).j.isi, '');
  ai.naskah.push({ alat: 'simpan_ingatan', arg: { isi: 'Suka kopi' } }, { teks: 'ok' }); await kirim(id, { koneksi: A.x, model: 'model-a', teks: 'ingat' }, () => 'sekali');
  id = await chatBaru(); ai.diterima.length = 0; await kirim(id, { koneksi: A.x, model: 'model-a', teks: 'hai' }); assert.match(ai.diterima[0].mentah, /Suka kopi/);
  ai.diterima.length = 0; await kirim(id, { koneksi: A.y, model: 'model-b', teks: 'hai' }); assert.ok(!ai.diterima[0].mentah.includes('Suka kopi'));
});

test('galat penyedia, model tanpa alat, dan lampiran', async () => {
  const id = await chatBaru();
  ai.naskah.push({ status: 401, pesan: 'bad key KUNCI-RAHASIA-X' }); let h = await kirim(id, { koneksi: A.x, model: 'model-a', teks: 'hai' });
  assert.match(h.galat, /API key ditolak/); assert.ok(!h.galat.includes('KUNCI-RAHASIA-X'));
  ai.naskah.push({ status: 400, pesan: 'tools not supported' }, { teks: 'tanpa alat' }); h = await kirim(id, { koneksi: A.x, model: 'model-a', ulang: true }); assert.equal(h.teks, 'tanpa alat');
  const e = (await api('POST', '/api/ekstrak', Buffer.from('nama,nilai\nAli,90'), { 'x-nama': 'nilai.csv' })).j;
  ai.diterima.length = 0; await kirim(id, { koneksi: A.x, model: 'model-a', teks: 'lihat', lampiran: [e] }); assert.match(ai.diterima[0].mentah, /Ali,90/);
  assert.equal((await api('POST', '/api/ekstrak', Buffer.from('x'), { 'x-nama': 'a.exe' })).s, 400);
});

test('Claude lewat Agent SDK: hanya alat data, izin, dan riwayat', { timeout: 180000 }, async () => {
  const d = await catatan('Daftar Guru', 'GURU-77', { [A.c]: 'tanya' }); const id = await chatBaru();
  ai.diterima.length = 0; ai.naskah.push({ alat: 'baca_data', arg: { data: d } }, { teks: 'Ada GURU-77' });
  const lama = Number(process.env.JEDA_IZIN || 1500);
  let h = await kirim(id, { koneksi: A.c, model: 'sonnet', teks: 'siapa gurunya?' }, () => new Promise((o) => { setTimeout(() => o('sekali'), lama); }));
  assert.equal(h.galat, null); assert.equal(h.teks, 'Ada GURU-77'); assert.equal(h.izin.length, 1);
  assert.equal(ai.diterima.length, 2); // tidak ada permintaan tersembunyi yang memakan kuota
  const alat = ai.diterima[0].isi.tools.map((t) => t.name).sort();
  assert.ok(alat.every((n) => n.startsWith('mcp__data__')), `alat lain ikut terbawa: ${alat}`);
  assert.equal(ai.diterima[0].kepala['x-api-key'], 'sk-ant-api03-uji');
  assert.ok(ai.diterima.at(-1).mentah.includes('GURU-77'));
  ai.diterima.length = 0; h = await kirim(id, { koneksi: A.c, model: 'sonnet', teks: 'lanjut' }); assert.match(ai.diterima[0].mentah, /percakapan_sebelumnya/);
});

test('hapus chat dan data', async () => {
  const id = await chatBaru(); assert.equal((await api('DELETE', `/api/chat/${id}`)).s, 200); assert.equal((await api('GET', `/api/chat/${id}`)).s, 404);
  assert.equal((await api('GET', '/api/chat/..%2Fkonfigurasi')).s, 404); assert.equal((await api('GET', '/data/konfigurasi.json')).s, 404);
  assert.ok((await api('GET', '/api/akses')).j.akses.length > 3);
});

test('multi-akun: data terpisah, akses AI, batas pemakaian, dan hak admin', async () => {
  const rahasia = await catatan('Rahasia Admin', 'ADMIN-123', { [A.x]: 'boleh' });
  const chatAdmin = await chatBaru();
  assert.equal((await api('POST', '/api/pengguna', { nama: 'Budi', login: 'budi', sandi: 'pendek' })).s, 400);
  const r = await api('POST', '/api/pengguna', { nama: 'Budi', login: 'budi', sandi: 'sandi-budi-123', peran: 'anggota', koneksi: [A.x, 'claude'], batas: { harian: 2, bulanan: 0 } });
  assert.equal(r.s, 200); const budi = r.j;
  assert.deepEqual(budi.koneksi, [A.x], 'langganan Claude tidak boleh diberikan ke anggota');
  assert.equal((await api('POST', '/api/pengguna', { nama: 'Budi 2', login: 'budi', sandi: 'sandi-budi-123' })).s, 400);

  const jb = {};
  await sebagai(jb, async () => {
    assert.equal((await api('POST', '/api/masuk', { login: 'budi', sandi: 'salah-sekali-ya' })).s, 403);
    assert.equal((await api('POST', '/api/masuk', { login: 'budi', sandi: 'sandi-budi-123' })).s, 200);
    const awal = (await api('GET', '/api/awal')).j;
    assert.equal(awal.saya.peran, 'anggota'); assert.deepEqual(awal.koneksi.map((k) => k.id), [A.x]);
    assert.equal(awal.chat.length, 0); assert.deepEqual(awal.sumber.map((x) => x.id), ['ingatan']);
    assert.equal(awal.sumber[0].izin[A.x], 'tanya');
    assert.ok(!JSON.stringify(awal).includes('ADMIN-123')); assert.ok(!('baseUrl' in awal.koneksi[0])); assert.ok(!('instruksiUmum' in awal));
    for (const [m, u, b] of [['GET', '/api/pengguna'], ['POST', '/api/pengguna', { nama: 'x', login: 'xyz', sandi: 'sandi-panjang-x' }],
      ['POST', `/api/pengguna/${budi.id}`, { peran: 'admin' }], ['POST', '/api/koneksi', { jenis: 'openai', nama: 'z', baseUrl: 'http://x' }],
      ['POST', `/api/koneksi/${A.x}`, { nama: 'z' }], ['DELETE', `/api/koneksi/${A.x}`], ['POST', '/api/pengaturan', { nama: 'x' }],
      ['POST', '/api/model', { id: A.x, baseUrl: `${ai.url}/v1` }], ['POST', '/api/sumber', { jenis: 'folder', path: process.cwd() }]]) {
      assert.equal((await api(m, u, b)).s, 403, `${m} ${u}`);
    }
    assert.equal((await api('GET', `/api/sumber/${rahasia}/isi`)).s, 404);
    assert.equal((await api('GET', `/api/chat/${chatAdmin}`)).s, 404);
    assert.equal((await api('DELETE', `/api/chat/${chatAdmin}`)).s, 404);

    const id = await chatBaru();
    let h = await kirim(id, { koneksi: A.y, model: 'model-b', teks: 'hai' }); assert.match(h.galat, /tidak diizinkan/);
    h = await kirim(id, { koneksi: A.x, model: 'model-mahal', teks: 'hai' }); assert.match(h.galat, /Model ini tidak tersedia/);
    const cb = (await api('POST', '/api/sumber', { jenis: 'catatan', nama: 'Catatan Budi', isi: 'BUDI-456', izin: { [A.x]: 'boleh', [A.y]: 'boleh' } })).j;
    assert.deepEqual(Object.keys(cb.izin), [A.x], 'izin untuk AI yang tidak diizinkan dibuang');
    ai.diterima.length = 0; ai.naskah.push({ alat: 'cari_data', arg: { kata_kunci: 'admin-123 budi-456' } }, { teks: 'ok' });
    h = await kirim(id, { koneksi: A.x, model: 'model-a', teks: 'cari' }); assert.equal(h.galat, null);
    assert.ok(!ai.diterima.some((p) => p.mentah.includes('ADMIN-123') || p.mentah.includes('Rahasia Admin')));
    assert.match(ai.diterima[0].mentah, /Catatan Budi/); assert.match(ai.diterima[0].mentah, /untuk Budi/);
    assert.ok(ai.diterima[1].mentah.includes('BUDI-456'));
    h = await kirim(id, { koneksi: A.x, model: 'model-a', teks: 'dua' }); assert.equal(h.galat, null);
    h = await kirim(id, { koneksi: A.x, model: 'model-a', teks: 'tiga' }); assert.match(h.galat, /Batas 2 pesan per hari/);
    const c = (await api('GET', `/api/chat/${id}`)).j; assert.ok(!c.pesan.some((p) => p.teks === 'tiga'), 'pesan yang ditolak tidak tersimpan');
    assert.equal((await api('GET', '/api/awal')).j.pakai.hari, 2);
    assert.equal((await api('GET', '/api/akses')).j.akses[0].sumber, 'Catatan Budi');
  });

  // admin: melihat pemakaian, tidak melihat chat atau riwayat akses Budi
  const daftar = (await api('GET', '/api/pengguna')).j.pengguna;
  assert.equal(daftar.find((p) => p.login === 'budi').pakai.hari, 2);
  const awalAdmin = (await api('GET', '/api/awal')).j;
  assert.ok(!awalAdmin.chat.some((x) => x.judul === 'cari'));
  assert.ok(!(await api('GET', '/api/akses')).j.akses.some((a) => a.sumber === 'Catatan Budi'));
  assert.equal((await api('POST', `/api/pengguna/${awalAdmin.saya.id}`, { peran: 'anggota' })).s, 400);
  assert.equal((await api('POST', `/api/pengguna/${awalAdmin.saya.id}`, { aktif: false })).s, 400);
  assert.equal((await api('DELETE', `/api/pengguna/${awalAdmin.saya.id}`)).s, 400);

  // menaikkan kuota langsung berlaku
  await api('POST', `/api/pengguna/${budi.id}`, { batas: { harian: 5, bulanan: 0 } });
  await sebagai(jb, async () => { const id = (await api('GET', '/api/awal')).j.chat[0].id; assert.equal((await kirim(id, { koneksi: A.x, model: 'model-a', teks: 'empat' })).galat, null); });

  // nonaktif: sesi lama langsung tidak berlaku, dan tidak bisa masuk
  await api('POST', `/api/pengguna/${budi.id}`, { aktif: false });
  await sebagai(jb, async () => {
    assert.equal((await api('GET', '/api/awal')).s, 401);
    assert.match((await api('POST', '/api/masuk', { login: 'budi', sandi: 'sandi-budi-123' })).j.galat, /dinonaktifkan/);
  });
  // diaktifkan lagi dengan sandi baru dari admin: sandi lama tidak berlaku
  await api('POST', `/api/pengguna/${budi.id}`, { aktif: true, sandi: 'sandi-baru-budi' });
  await sebagai(jb, async () => {
    assert.equal((await api('POST', '/api/masuk', { login: 'budi', sandi: 'sandi-budi-123' })).s, 403);
    assert.equal((await api('POST', '/api/masuk', { login: 'budi', sandi: 'sandi-baru-budi' })).s, 200);
    assert.equal((await api('POST', '/api/sandi', { lama: 'sandi-baru-budi', baru: 'pilihan-budi-sendiri' })).s, 200);
    assert.equal((await api('GET', '/api/awal')).s, 200, 'tetap masuk setelah ganti sandi sendiri');
  });
  // akses AI dicabut: tidak bisa dipakai, dan aturan izinnya dibersihkan
  await api('POST', `/api/pengguna/${budi.id}`, { koneksi: [] });
  await sebagai(jb, async () => {
    const awal = (await api('GET', '/api/awal')).j;
    assert.equal(awal.koneksi.length, 0); assert.ok(awal.sumber.every((x) => !(A.x in x.izin)));
  });
  // dihapus: datanya ikut terhapus dari disk
  assert.ok(fs.existsSync(path.join(dir, 'pengguna', budi.id)));
  assert.equal((await api('DELETE', `/api/pengguna/${budi.id}`)).s, 200);
  assert.ok(!fs.existsSync(path.join(dir, 'pengguna', budi.id)));
  await sebagai(jb, async () => { assert.equal((await api('GET', '/api/awal')).s, 401); });
});

test('Cloudflare Access: hanya token yang sah dari tim dan aplikasi yang benar', async () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const lain = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const tim = 'contoh.cloudflareaccess.com'; const aud = 'aud-absa';
  const opsi = { tim, aud, kunciUntuk: async (kid) => (kid === 'k1' ? publicKey : undefined) };
  const buat = (isi, kunci = privateKey, kepala = { alg: 'RS256', kid: 'k1' }) => {
    const b = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const awal = `${b(kepala)}.${b(isi)}`;
    return `${awal}.${crypto.sign('RSA-SHA256', Buffer.from(awal), kunci).toString('base64url')}`;
  };
  const kini = Math.floor(Date.now() / 1000); const sah = { aud: [aud], iss: `https://${tim}`, exp: kini + 600, email: 'a@contoh.id' };
  assert.equal(await periksaToken(buat(sah), opsi), true);
  assert.equal(await periksaToken(buat({ ...sah, aud: ['aplikasi-lain'] }), opsi), false);
  assert.equal(await periksaToken(buat({ ...sah, iss: 'https://jahat.cloudflareaccess.com' }), opsi), false);
  assert.equal(await periksaToken(buat({ ...sah, exp: kini - 5 }), opsi), false);
  assert.equal(await periksaToken(buat(sah, lain.privateKey), opsi), false);
  assert.equal(await periksaToken(buat(sah, privateKey, { alg: 'none', kid: 'k1' }), opsi), false);
  assert.equal(await periksaToken(buat(sah, privateKey, { alg: 'RS256', kid: 'k2' }), opsi), false);
  assert.equal(await periksaToken('bukan.token', opsi), false);
  assert.equal(await periksaToken(undefined, opsi), false);
});
