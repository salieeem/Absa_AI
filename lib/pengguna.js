// Akun pengguna: siapa boleh memakai AI mana, dan berapa banyak.
import { ambilKonfig, simpanKonfig, idBaru, ruang, hapusRuang, sumberAwal } from './simpan.js';
import { aturSandi, cariLogin, rapikanLogin } from './masuk.js';

export const PERAN = ['admin', 'anggota'];

// ---- akses AI ----
// Langganan Claude hanya untuk pemiliknya sendiri (aturan Anthropic), jadi tidak pernah diberikan ke anggota.
export const bolehKoneksi = (p, k) => p.peran === 'admin' || (k.jenis !== 'claude-langganan' && (p.koneksi || []).includes(k.id));
export const koneksiUntuk = (p) => ambilKonfig().koneksi.filter((k) => bolehKoneksi(p, k));

// ---- batas pemakaian (dihitung per pesan yang dikirim ke AI) ----
const zona = () => process.env.TZ || 'Asia/Jakarta';
const hariIni = () => new Date().toLocaleDateString('sv-SE', { timeZone: zona() }); // 2026-12-25

export function pemakaian(p) {
  const h = hariIni(); const b = h.slice(0, 7); const u = p.pakai || {};
  return {
    hari: u.hari === h ? u.nHari : 0, bulan: u.bulan === b ? u.nBulan : 0,
    batasHarian: p.peran === 'admin' ? 0 : p.batas?.harian || 0,
    batasBulanan: p.peran === 'admin' ? 0 : p.batas?.bulanan || 0,
  };
}
export function cekBatas(p) {
  const u = pemakaian(p);
  if (u.batasHarian && u.hari >= u.batasHarian) throw new Error(`Batas ${u.batasHarian} pesan per hari sudah tercapai. Coba lagi besok atau hubungi admin.`);
  if (u.batasBulanan && u.bulan >= u.batasBulanan) throw new Error(`Batas ${u.batasBulanan} pesan per bulan sudah tercapai. Hubungi admin untuk menambah kuota.`);
}
export function catatPakai(p) {
  const h = hariIni(); const b = h.slice(0, 7); const u = (p.pakai ||= {});
  if (u.hari !== h) { u.hari = h; u.nHari = 0; }
  if (u.bulan !== b) { u.bulan = b; u.nBulan = 0; }
  u.nHari += 1; u.nBulan += 1;
  simpanKonfig();
}

// ---- isian ----
const angka = (v) => { const n = Math.trunc(Number(v)); return Number.isFinite(n) && n > 0 ? Math.min(n, 1000000) : 0; };
function isiNama(p, nama) {
  const n = String(nama ?? '').trim();
  if (!n) throw new Error('Nama belum diisi.');
  if (n.length > 60) throw new Error('Nama terlalu panjang.');
  p.nama = n;
}
function isiLogin(p, login) {
  const l = rapikanLogin(login);
  if (!/^[a-z0-9._-]{3,32}$/.test(l)) throw new Error('Nama pengguna 3 sampai 32 karakter: huruf kecil, angka, titik, garis bawah, atau tanda minus.');
  const lain = cariLogin(l);
  if (lain && lain.id !== p.id) throw new Error('Nama pengguna itu sudah dipakai.');
  p.login = l;
}
function isiAkses(p, b) {
  if (b.peran !== undefined) {
    if (!PERAN.includes(b.peran)) throw new Error('Peran tidak dikenal.');
    p.peran = b.peran;
  }
  if (Array.isArray(b.koneksi)) {
    const ada = ambilKonfig().koneksi;
    p.koneksi = [...new Set(b.koneksi)].filter((id) => ada.some((k) => k.id === id && k.jenis !== 'claude-langganan'));
  }
  if (b.batas && typeof b.batas === 'object') p.batas = { harian: angka(b.batas.harian), bulanan: angka(b.batas.bulanan) };
}

export const penggunaPublik = (p) => ({
  id: p.id, nama: p.nama, login: p.login, peran: p.peran, aktif: p.aktif !== false, dibuat: p.dibuat,
  koneksi: koneksiUntuk(p).map((k) => k.id), batas: p.batas || { harian: 0, bulanan: 0 }, pakai: pemakaian(p),
});

export async function buatPengguna(b, peran = 'anggota') {
  const p = { id: idBaru(), nama: '', login: '', sandi: null, peran, koneksi: [], batas: { harian: 0, bulanan: 0 }, aktif: true, versi: 0, dibuat: Date.now() };
  isiNama(p, b.nama); isiLogin(p, b.login);
  isiAkses(p, { peran: b.peran ?? peran, koneksi: b.koneksi, batas: b.batas });
  await aturSandi(p, b.sandi);
  ambilKonfig().pengguna.push(p); simpanKonfig();
  // Ingatan baru: AI yang boleh dipakai orang ini harus minta izin dulu sebelum membacanya.
  const r = ruang(p.id);
  r.akun.sumber = sumberAwal(Object.fromEntries(koneksiUntuk(p).map((k) => [k.id, 'tanya'])));
  r.simpanAkun();
  return p;
}

/** Pemasangan pertama, atau mengatur ulang sandi admin setelah `--atur-ulang-sandi`. */
export async function pasangAdmin(b) {
  const p = ambilKonfig().pengguna.find((x) => x.peran === 'admin');
  if (!p) return buatPengguna({ ...b, peran: 'admin' }, 'admin');
  const baru = { ...p };
  if (b.login) isiLogin(baru, b.login);
  await aturSandi(baru, b.sandi);
  Object.assign(p, baru); simpanKonfig();
  return p;
}

function bersihkanIzin(uid, idKoneksi) {
  if (!idKoneksi.length) return;
  const r = ruang(uid);
  r.akun.sumber.forEach((s) => idKoneksi.forEach((k) => delete s.izin?.[k]));
  r.simpanAkun();
}

export async function ubahPengguna(saya, p, b) {
  if (saya.id === p.id && ((b.peran !== undefined && b.peran !== p.peran) || b.aktif === false)) {
    throw new Error('Anda tidak bisa menurunkan peran atau menonaktifkan akun Anda sendiri.');
  }
  const lama = koneksiUntuk(p).map((k) => k.id);
  const baru = { ...p, batas: { ...p.batas }, koneksi: [...(p.koneksi || [])] };
  if (b.nama !== undefined) isiNama(baru, b.nama);
  if (b.login !== undefined) isiLogin(baru, b.login);
  isiAkses(baru, b);
  if (b.aktif !== undefined && !!b.aktif !== (p.aktif !== false)) {
    baru.aktif = !!b.aktif;
    baru.versi = (baru.versi || 0) + 1; // keluarkan semua sesinya
  }
  if (b.sandi) await aturSandi(baru, b.sandi);
  Object.assign(p, baru);
  simpanKonfig();
  // AI yang dicabut tidak boleh menyimpan aturan izin lama, supaya tidak otomatis terbuka bila diberikan lagi.
  const kini = koneksiUntuk(p).map((k) => k.id);
  bersihkanIzin(p.id, lama.filter((id) => !kini.includes(id)));
  return p;
}

export function hapusPengguna(saya, p) {
  if (saya.id === p.id) throw new Error('Anda tidak bisa menghapus akun Anda sendiri.');
  const k = ambilKonfig();
  k.pengguna = k.pengguna.filter((x) => x.id !== p.id);
  simpanKonfig();
  hapusRuang(p.id);
}

/** Koneksi AI dihapus admin: buang dari daftar akses dan aturan izin semua orang. */
export function lupakanKoneksi(idKoneksi) {
  for (const p of ambilKonfig().pengguna) {
    p.koneksi = (p.koneksi || []).filter((x) => x !== idKoneksi);
    bersihkanIzin(p.id, [idKoneksi]);
  }
  simpanKonfig();
}
