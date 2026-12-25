// Mengubah file menjadi teks dan membaca folder secara aman (hanya baca).
import fs from 'node:fs';
import path from 'node:path';
import { DIR_APP, DIR_DATA } from './simpan.js';

export const BATAS_BERKAS = 20 * 1024 * 1024;
const TEKS = new Set(['.txt', '.md', '.csv', '.tsv', '.json', '.xml', '.html', '.htm', '.yaml', '.yml', '.log', '.sql', '.js', '.ts', '.py', '.php', '.gs', '.css']);
const KHUSUS = new Set(['.pdf', '.docx', '.xlsx']);
const RAHASIA = /^(\.|~\$)|\.(pem|key|pfx|p12|kdbx|ppk)$|^(id_rsa|id_ed25519|credentials|client_secret|service[-_]?account|secrets?)\b/i;

export const didukung = (nama) => {
  const e = path.extname(nama).toLowerCase();
  return TEKS.has(e) || KHUSUS.has(e);
};

const sel = (v) => {
  if (v == null) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).replace(/[\t\r\n]+/g, ' ');
};

export async function keTeks(buf, nama) {
  const e = path.extname(nama).toLowerCase();
  if (!didukung(nama)) throw new Error(`Jenis file ${e || 'tanpa ekstensi'} belum didukung. Pakai PDF, Word (.docx), Excel (.xlsx), CSV, atau file teks.`);
  if (buf.length > BATAS_BERKAS) throw new Error('Ukuran file melebihi 20 MB.');
  let teks;
  try {
    if (e === '.pdf') {
      const { extractText } = await import('unpdf');
      const h = await extractText(new Uint8Array(buf), { mergePages: false });
      teks = h.text.map((t, i) => (t.trim() ? `[Halaman ${i + 1}]\n${t}` : '')).filter(Boolean).join('\n\n');
    } else if (e === '.docx') {
      const mammoth = (await import('mammoth')).default;
      teks = (await mammoth.extractRawText({ buffer: buf })).value.replace(/\n{3,}/g, '\n\n');
    } else if (e === '.xlsx') {
      const { default: bacaXlsx } = await import('read-excel-file/node');
      const lembar = await bacaXlsx(buf);
      teks = lembar.map((l) => `[Sheet: ${l.sheet}]\n${l.data.map((b) => b.map(sel).join('\t')).join('\n')}`).join('\n\n');
    } else {
      teks = new TextDecoder('utf-8').decode(buf);
    }
  } catch (err) {
    throw new Error(`File "${nama}" tidak bisa dibaca. Mungkin rusak atau dikunci kata sandi. (${err.message})`);
  }
  teks = teks.replace(/\u0000/g, '').replace(/\r\n/g, '\n').trim();
  if (!teks) throw new Error(`Tidak ada teks di "${nama}". Kalau ini hasil scan atau foto, ubah dulu ke teks (OCR).`);
  return teks;
}

const diDalam = (induk, anak) => {
  const r = path.relative(induk, anak);
  return r === '' || (!r.startsWith('..') && !path.isAbsolute(r));
};

export function periksaFolder(p) {
  if (typeof p !== 'string' || !path.isAbsolute(p)) throw new Error('Tulis alamat folder lengkap, misalnya C:\\Users\\user\\Documents\\Laporan');
  let asli;
  try { asli = fs.realpathSync(p); } catch { throw new Error('Folder tidak ditemukan di komputer yang menjalankan aplikasi ini.'); }
  if (!fs.statSync(asli).isDirectory()) throw new Error('Alamat itu bukan folder.');
  if (diDalam(fs.realpathSync(DIR_APP), asli) || diDalam(fs.realpathSync(DIR_DATA), asli)) {
    throw new Error('Folder aplikasi ini tidak boleh dibagikan ke AI karena berisi API key Anda.');
  }
  return asli;
}

const lewati = (dir, nama) => RAHASIA.test(nama) || nama === 'node_modules'
  || diDalam(fs.realpathSync(DIR_DATA), path.join(dir, nama)) || diDalam(fs.realpathSync(DIR_APP), path.join(dir, nama));

export function isiFolder(akar, batas = 1000) {
  const hasil = [];
  const jalan = (dir, dalam) => {
    let isi;
    try { isi = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const d of isi) {
      if (hasil.length >= batas) return;
      if (d.isSymbolicLink() || lewati(dir, d.name)) continue;
      const penuh = path.join(dir, d.name);
      if (d.isDirectory()) { if (dalam < 8) jalan(penuh, dalam + 1); } else if (d.isFile() && didukung(d.name)) {
        hasil.push(path.relative(akar, penuh).split(path.sep).join('/'));
      }
    }
  };
  jalan(akar, 0);
  return hasil;
}

const cache = new Map();
export async function bacaDariFolder(akar, relatif) {
  // Hanya file yang memang muncul di daftar folder yang bisa dibuka; "../" dan tautan keluar otomatis gugur.
  if (!isiFolder(akar, 20000).includes(relatif)) throw new Error(`File "${relatif}" tidak ada di folder ini.`);
  const penuh = fs.realpathSync(path.join(akar, relatif));
  if (!diDalam(fs.realpathSync(akar), penuh)) throw new Error('File berada di luar folder yang diizinkan.');
  const st = fs.statSync(penuh);
  if (st.size > BATAS_BERKAS) throw new Error('Ukuran file melebihi 20 MB.');
  const kunci = `${penuh}|${st.mtimeMs}|${st.size}`;
  if (cache.has(kunci)) return cache.get(kunci);
  const teks = await keTeks(fs.readFileSync(penuh), relatif);
  if (cache.size > 200) cache.clear();
  cache.set(kunci, teks);
  return teks;
}
