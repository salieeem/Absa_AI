// Login per pengguna: kata sandi di-hash dengan scrypt, sesi berupa cookie bertanda tangan.
// Cookie memuat id pengguna dan "versi" akunnya; versi naik saat sandi diganti atau akun
// dinonaktifkan, sehingga semua sesi lama orang itu langsung tidak berlaku.
import crypto from 'node:crypto';
import { ambilKonfig, simpanKonfig } from './simpan.js';

const UMUR = 30 * 24 * 3600 * 1000;
export const kodePasang = crypto.randomBytes(5).toString('hex');

const sama = (a, b) => {
  const x = Buffer.from(String(a)); const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
const hash = (sandi, garam) => new Promise((ok, gagal) => {
  crypto.scrypt(sandi, garam, 32, (e, h) => (e ? gagal(e) : ok(h.toString('hex'))));
});

export const sudahDipasang = () => ambilKonfig().pengguna.some((p) => p.peran === 'admin' && p.sandi);
export const cariPengguna = (id) => ambilKonfig().pengguna.find((p) => p.id === id);
export const rapikanLogin = (login) => String(login ?? '').trim().toLowerCase();
export const cariLogin = (login) => ambilKonfig().pengguna.find((p) => p.login === rapikanLogin(login));

export function periksaSandi(sandi) {
  if (typeof sandi !== 'string' || sandi.length < 10) throw new Error('Kata sandi minimal 10 karakter.');
  if (sandi.length > 200) throw new Error('Kata sandi terlalu panjang.');
}

/** Mengganti sandi dan mengeluarkan semua sesi lama orang itu. Tidak menyimpan; pemanggil yang menyimpan. */
export async function aturSandi(p, sandi) {
  periksaSandi(sandi);
  const garam = crypto.randomBytes(16).toString('hex');
  p.sandi = { garam, hash: await hash(sandi, garam) };
  p.versi = (p.versi || 0) + 1;
}

export const cocokKode = (kode) => sama(kode || '', kodePasang);

// Batas percobaan per nama pengguna (supaya satu orang tidak bisa mengunci semua akun) dan batas total.
const percobaan = new Map();
let semua = [];
export async function cekMasuk(login, sandi) {
  const batas = Date.now() - 10 * 60 * 1000;
  const kunci = rapikanLogin(login).slice(0, 64);
  semua = semua.filter((t) => t > batas);
  const daftar = (percobaan.get(kunci) || []).filter((t) => t > batas);
  if (daftar.length >= 10 || semua.length >= 300) throw new Error('Terlalu banyak percobaan. Coba lagi 10 menit lagi.');
  daftar.push(Date.now()); semua.push(Date.now()); percobaan.set(kunci, daftar);
  if (percobaan.size > 2000) for (const [k, v] of percobaan) if (!v.some((t) => t > batas)) percobaan.delete(k);

  const p = cariLogin(kunci);
  // Hash tetap dihitung walau nama pengguna tidak ada, supaya lama jawaban tidak membocorkannya.
  const s = p?.sandi || { garam: '0'.repeat(32), hash: '0'.repeat(64) };
  const benar = sama(await hash(String(sandi ?? ''), s.garam), s.hash) && !!p?.sandi;
  if (!benar) return null;
  percobaan.delete(kunci);
  if (p.aktif === false) throw new Error('Akun Anda sedang dinonaktifkan admin.');
  return p;
}

const tanda = (isi) => crypto.createHmac('sha256', ambilKonfig().rahasia).update(isi).digest('hex');
export function buatCookie(p, aman) {
  const isi = `${p.id}.${Date.now() + UMUR}.${p.versi || 0}`;
  return `sesi=${isi}.${tanda(isi)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${UMUR / 1000}${aman ? '; Secure' : ''}`;
}
export const cookieKeluar = 'sesi=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0';

/** Pengguna pemilik sesi ini, atau null. */
export function penggunaSesi(req) {
  const m = /(?:^|;\s*)sesi=([a-z0-9]{1,32})\.(\d+)\.(\d+)\.([a-f0-9]{64})/.exec(req.headers.cookie || '');
  if (!m) return null;
  const isi = `${m[1]}.${m[2]}.${m[3]}`;
  if (Number(m[2]) <= Date.now() || !sama(m[4], tanda(isi))) return null;
  const p = cariPengguna(m[1]);
  if (!p?.sandi || p.aktif === false || String(p.versi || 0) !== m[3]) return null;
  return p;
}

/** Dipakai `node server.js --atur-ulang-sandi`: sandi semua admin dihapus, lalu diatur lagi lewat kode pemasangan. */
export function hapusSandiAdmin() {
  const admin = ambilKonfig().pengguna.filter((p) => p.peran === 'admin');
  admin.forEach((p) => { p.sandi = null; p.versi = (p.versi || 0) + 1; });
  simpanKonfig();
  return admin.map((p) => p.login);
}
