// Penyimpanan sederhana: semua data berupa file di folder `data/`.
//   data/konfigurasi.json        pengaturan bersama: nama aplikasi, koneksi AI, daftar pengguna
//   data/pengguna/<id>/          ruang pribadi tiap pengguna: chat, data, ingatan, riwayat akses
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const DIR_APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DIR_DATA = path.resolve(process.env.DIR_DATA || path.join(DIR_APP, 'data'));
const DIR_PENGGUNA = path.join(DIR_DATA, 'pengguna');
const F_KONFIG = path.join(DIR_DATA, 'konfigurasi.json');
export const DIR_KERJA = path.join(DIR_DATA, 'ruang-kosong');

for (const d of [DIR_DATA, DIR_PENGGUNA, DIR_KERJA]) fs.mkdirSync(d, { recursive: true, mode: 0o700 });

export const idBaru = () => crypto.randomBytes(8).toString('hex');
const idSah = (id) => typeof id === 'string' && /^[a-z0-9]{1,32}$/.test(id);

// Tulis ke file sementara lalu ganti nama, supaya file tidak rusak bila server mati di tengah jalan.
function tulis(file, isi) {
  const tmp = `${file}.${idBaru()}.tmp`;
  fs.writeFileSync(tmp, isi, { mode: 0o600 });
  fs.renameSync(tmp, file);
}

export const sumberAwal = (izin = {}) => [{
  id: 'ingatan', nama: 'Ingatan', jenis: 'ingatan',
  ket: 'Hal-hal tentang Anda yang disimpan AI atas persetujuan Anda',
  izin, dibuat: Date.now(),
}];

const AWAL = () => ({
  nama: 'Absa AI',
  rahasia: crypto.randomBytes(32).toString('hex'),
  instruksiUmum: '',
  koneksi: [
    { id: 'claude', nama: 'Claude (langganan)', jenis: 'claude-langganan', model: ['sonnet', 'opus', 'haiku'] },
  ],
  pengguna: [],
});

let konfig;
if (fs.existsSync(F_KONFIG)) {
  konfig = JSON.parse(fs.readFileSync(F_KONFIG, 'utf8'));
  if (!Array.isArray(konfig.pengguna)) pindahkanDataLama();
} else {
  konfig = AWAL();
  tulis(F_KONFIG, JSON.stringify(konfig, null, 2));
}
export const ambilKonfig = () => konfig;
export const simpanKonfig = () => tulis(F_KONFIG, JSON.stringify(konfig, null, 2));

// Versi lama hanya punya satu pemilik. Semua datanya dipindah menjadi milik akun admin bernama "admin".
function pindahkanDataLama() {
  const lama = konfig;
  const ada = (n) => fs.existsSync(path.join(DIR_DATA, n));
  const adaChat = ada('chat') && fs.readdirSync(path.join(DIR_DATA, 'chat')).length > 0;
  const pengguna = [];
  if (lama.sandi || adaChat) {
    const id = idBaru(); const dir = path.join(DIR_PENGGUNA, id);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    for (const n of ['chat', 'teks', 'riwayat-akses.jsonl']) if (ada(n)) fs.renameSync(path.join(DIR_DATA, n), path.join(dir, n));
    tulis(path.join(dir, 'akun.json'), JSON.stringify({ sumber: lama.sumber || sumberAwal(), instruksi: '' }, null, 2));
    pengguna.push({ id, nama: 'Admin', login: 'admin', sandi: lama.sandi || null, peran: 'admin', koneksi: [], batas: { harian: 0, bulanan: 0 }, aktif: true, versi: 1, dibuat: Date.now() });
    console.log('Data versi lama dipindahkan ke akun admin. Masuk dengan nama pengguna "admin" dan kata sandi lama Anda.');
  }
  for (const n of ['chat', 'teks']) { try { fs.rmdirSync(path.join(DIR_DATA, n)); } catch { /* tidak ada atau tidak kosong */ } }
  konfig = {
    nama: lama.nama || 'Absa AI', rahasia: lama.rahasia || crypto.randomBytes(32).toString('hex'),
    instruksiUmum: lama.instruksi || '', koneksi: lama.koneksi || [], pengguna,
  };
  tulis(F_KONFIG, JSON.stringify(konfig, null, 2));
}

// ---- ruang pribadi tiap pengguna ----
const cache = new Map();
const dirRuang = (uid) => {
  if (!idSah(uid)) throw new Error('ID pengguna tidak sah');
  return path.join(DIR_PENGGUNA, uid);
};

export function ruang(uid) {
  if (cache.has(uid)) return cache.get(uid);
  const dir = dirRuang(uid);
  const D_CHAT = path.join(dir, 'chat'); const D_TEKS = path.join(dir, 'teks');
  const F_AKUN = path.join(dir, 'akun.json'); const F_AKSES = path.join(dir, 'riwayat-akses.jsonl');
  for (const d of [dir, D_CHAT, D_TEKS]) fs.mkdirSync(d, { recursive: true, mode: 0o700 });

  const akun = fs.existsSync(F_AKUN) ? JSON.parse(fs.readFileSync(F_AKUN, 'utf8')) : { sumber: sumberAwal(), instruksi: '' };
  const simpanAkun = () => tulis(F_AKUN, JSON.stringify(akun, null, 2));
  if (!fs.existsSync(F_AKUN)) simpanAkun();

  const fChat = (id) => {
    if (!idSah(id)) throw new Error('ID chat tidak sah');
    return path.join(D_CHAT, `${id}.json`);
  };
  const fTeks = (id) => {
    if (!idSah(id)) throw new Error('ID data tidak sah');
    return path.join(D_TEKS, `${id}.txt`);
  };
  const r = {
    id: uid, akun, simpanAkun,
    bacaChat(id) {
      if (!idSah(id) || !fs.existsSync(fChat(id))) return null;
      return JSON.parse(fs.readFileSync(fChat(id), 'utf8'));
    },
    simpanChat(chat) { chat.diubah = Date.now(); tulis(fChat(chat.id), JSON.stringify(chat)); },
    hapusChat(id) { fs.rmSync(fChat(id), { force: true }); },
    daftarChat() {
      return fs.readdirSync(D_CHAT).filter((f) => f.endsWith('.json')).flatMap((f) => {
        try {
          const c = JSON.parse(fs.readFileSync(path.join(D_CHAT, f), 'utf8'));
          return [{ id: c.id, judul: c.judul, diubah: c.diubah }];
        } catch { return []; }
      }).sort((a, b) => b.diubah - a.diubah);
    },
    bacaTeks: (id) => (fs.existsSync(fTeks(id)) ? fs.readFileSync(fTeks(id), 'utf8') : ''),
    simpanTeks: (id, isi) => tulis(fTeks(id), isi),
    hapusTeks: (id) => fs.rmSync(fTeks(id), { force: true }),
    catatAkses(entri) {
      fs.appendFileSync(F_AKSES, `${JSON.stringify({ waktu: Date.now(), ...entri })}\n`, { mode: 0o600 });
    },
    daftarAkses(batas = 300) {
      if (!fs.existsSync(F_AKSES)) return [];
      return fs.readFileSync(F_AKSES, 'utf8').trim().split('\n').filter(Boolean).slice(-batas).reverse()
        .flatMap((b) => { try { return [JSON.parse(b)]; } catch { return []; } });
    },
    kosongkanAkses: () => fs.rmSync(F_AKSES, { force: true }),
  };
  cache.set(uid, r);
  return r;
}

export function hapusRuang(uid) {
  const dir = dirRuang(uid);
  cache.delete(uid);
  fs.rmSync(dir, { recursive: true, force: true });
}
