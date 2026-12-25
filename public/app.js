import { marked } from '/pustaka/marked.js';
import DOMPurify from '/pustaka/purify.js';

// ---------- alat bantu ----------
const $ = (s, d = document) => d.querySelector(s);
function h(tag, sifat, ...anak) {
  const [nama, ...kelas] = tag.split('.');
  const e = document.createElement(nama || 'div');
  if (kelas.length) e.className = kelas.join(' ');
  for (const [k, v] of Object.entries(sifat || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && !k.startsWith('aria') && k !== 'list' && k !== 'form') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...anak.flat(Infinity).filter((x) => x != null && x !== false && x !== 0));
  return e;
}
const GAMBAR = {
  menu: 'M4 6h16M4 12h16M4 18h16', plus: 'M12 5v14M5 12h14', hapus: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  mata: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  tutup: 'M3 3l18 18M10 5.2A10 10 0 0 1 12 5c6 0 10 7 10 7a18 18 0 0 1-3 3.6M6 6.7C3.500 8.500 2 12 2 12s4 7 10 7a10 10 0 0 0 4-.8',
  data: 'M4 5h6l2 2h8v12H4zM4 11h16', colok: 'M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4',
  jam: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2', atur: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4',
  kirim: 'M5 12h13M13 6l6 6-6 6', henti: 'M8 8h8v8H8z', orang: 'M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM22 19v-1a4 4 0 0 0-3-3.900M16 4.100a3 3 0 0 1 0 5.800',
  klip: 'M20 11l-8.500 8.500a5 5 0 0 1-7-7L13 4a3.500 3.500 0 0 1 5 5l-8.500 8.500a2 2 0 0 1-3-3L14 7',
};
function ikon(n) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', GAMBAR[n]);
  s.append(p); return s;
}
let waktuKabar;
function beri(pesan) { $('#kabar').textContent = pesan; clearTimeout(waktuKabar); waktuKabar = setTimeout(() => { $('#kabar').textContent = ''; }, 5000); }

async function api(metode, url, isi, kepala) {
  const mentah = isi instanceof Blob;
  const r = await fetch(url, {
    method: metode,
    headers: { ...(isi !== undefined ? { 'content-type': mentah ? 'application/octet-stream' : 'application/json' } : {}), ...kepala },
    body: isi === undefined ? undefined : mentah ? isi : JSON.stringify(isi),
  }).catch(() => { throw new Error('Server aplikasi tidak bisa dihubungi. Pastikan jendelanya masih terbuka.'); });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) { tampilMasuk(); throw new Error('Silakan masuk lagi.'); }
  if (!r.ok) throw new Error(j.galat || 'Terjadi kesalahan.');
  return j;
}
const coba = (fn) => async (...a) => { a[0]?.preventDefault?.(); try { return await fn(...a); } catch (e) { beri(e.message); } };

DOMPurify.addHook('afterSanitizeAttributes', (n) => {
  if (n.tagName === 'A') { n.setAttribute('target', '_blank'); n.setAttribute('rel', 'noopener noreferrer'); }
});
// Gambar dan elemen luar dibuang supaya isi jawaban tidak bisa membocorkan data lewat tautan gambar.
const md = (t) => DOMPurify.sanitize(marked.parse(t, { gfm: true, breaks: true }), {
  FORBID_TAGS: ['img', 'style', 'form', 'input', 'button', 'svg', 'math', 'video', 'audio', 'picture', 'source'], FORBID_ATTR: ['style', 'class', 'id'],
});

// ---------- keadaan ----------
let S; // { nama, instruksi, koneksi, sumber, chat }
let chat = null; let lampiran = []; let jalan = null; let gambar = null;
const TINGKAT = { boleh: 'Boleh', tanya: 'Tanya dulu', tidak: 'Tidak' };
const muat = async () => { S = await api('GET', '/api/awal'); document.title = S.nama; };
const isAdmin = () => S?.saya?.peran === 'admin';
const inisial = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((x) => x[0]).join('').toUpperCase();
const angkaKuota = (n) => (n ? String(n) : 'tanpa batas');
const kon = (id) => S.koneksi.find((k) => k.id === id);
const tingkat = (s, k) => (TINGKAT[s.izin?.[k]] ? s.izin[k] : 'tidak');
const simpanan = { ambil(k) { try { return localStorage.getItem(k); } catch { return null; } }, taruh(k, v) { try { localStorage.setItem(k, v); } catch { /* mode privat */ } } };

function pilihan() {
  const [k, ...m] = (chat?.koneksi ? `${chat.koneksi}|${chat.model}` : simpanan.ambil('model') || '').split('|');
  const model = m.join('|');
  if (kon(k)?.model.includes(model)) return { koneksi: k, model };
  const a = kon(k)?.model.length ? kon(k) : S.koneksi.find((x) => x.model.length);
  return a ? { koneksi: a.id, model: a.model[0] } : null;
}

// ---------- masuk ----------
async function mulai() {
  const st = await api('GET', '/api/status');
  document.title = st.nama;
  if (!st.dipasang) return tampilPasang(st);
  if (!st.masuk) return tampilMasuk(st);
  await muat(); arah();
}
function tampilPasang(st) {
  const kode = /kode=([a-f0-9]+)/.exec(location.hash)?.[1] || '';
  const ulang = !!st.loginAdmin;
  $('#akar').replaceChildren(h('main.masuk', null, h('form', {
    onsubmit: coba(async (e) => {
      const f = new FormData(e.target);
      if (f.get('sandi') !== f.get('ulang')) throw new Error('Kedua kata sandi tidak sama.');
      await api('POST', '/api/pasang', { kode: f.get('kode'), nama: f.get('nama'), login: f.get('login'), sandi: f.get('sandi') });
      history.replaceState(null, '', '/'); mulai();
    }),
  },
  h('img.logo', { src: '/logo.webp', alt: '', width: 112, height: 112 }),
  h('div.judul-masuk', null, h('h1', null, ulang ? 'Atur ulang sandi admin' : `Siapkan ${st.nama}`),
    h('p', null, ulang ? 'Buat kata sandi baru untuk akun admin.' : 'Buat akun admin. Setelah itu Anda bisa menambahkan akun untuk orang lain.')),
  !ulang && h('label.isian', null, 'Nama Anda', h('input', { type: 'text', name: 'nama', required: true, maxLength: 60, autocomplete: 'name' })),
  h('label.isian', null, 'Nama pengguna', h('small', null, 'Dipakai untuk masuk. Huruf kecil, angka, titik, atau garis bawah.'), h('input', { type: 'text', name: 'login', required: true, minLength: 3, maxLength: 32, value: st.loginAdmin || '', autocomplete: 'username', autocapitalize: 'none', spellcheck: false })),
  h('label.isian', { hidden: !!kode }, 'Kode pemasangan', h('small', null, 'Tertulis di jendela tempat aplikasi dijalankan'), h('input', { type: 'text', name: 'kode', value: kode, required: true, autocomplete: 'off' })),
  h('label.isian', null, 'Kata sandi', h('small', null, 'Minimal 10 karakter'), h('input', { type: 'password', name: 'sandi', minLength: 10, required: true, autocomplete: 'new-password' })),
  h('label.isian', null, 'Ulangi kata sandi', h('input', { type: 'password', name: 'ulang', minLength: 10, required: true, autocomplete: 'new-password' })),
  h('button.tombol.utama', null, st.loginAdmin ? 'Simpan kata sandi' : 'Buat akun admin'))));
}
function tampilMasuk(st) {
  jalan?.abort(); $('#dialog').close();
  $('#akar').replaceChildren(h('main.masuk', null, h('form', {
    onsubmit: coba(async (e) => { const f = new FormData(e.target); await api('POST', '/api/masuk', { login: f.get('login'), sandi: f.get('sandi') }); mulai(); }),
  },
  h('img.logo', { src: '/logo.webp', alt: '', width: 112, height: 112 }),
  h('div.judul-masuk', null, h('h1', null, `Selamat datang di ${st?.nama || S?.nama || 'Absa AI'}`), h('p', null, 'Masuk dengan akun yang diberikan admin.')),
  h('label.isian', null, 'Nama pengguna', h('input', { type: 'text', name: 'login', required: true, autofocus: true, autocomplete: 'username', autocapitalize: 'none', spellcheck: false })),
  h('label.isian', null, 'Kata sandi', h('input', { type: 'password', name: 'sandi', required: true, autocomplete: 'current-password' })),
  h('button.tombol.utama', null, 'Masuk'))));
}

// ---------- kerangka & navigasi ----------
const MENU = [['data', 'data', 'Data & izin'], ['koneksi', 'colok', 'Koneksi AI', true], ['pengguna', 'orang', 'Pengguna', true], ['akses', 'jam', 'Riwayat akses'], ['pengaturan', 'atur', 'Pengaturan']];
const HALAMAN_ADMIN = new Set(MENU.filter((m) => m[3]).map((m) => m[0]));
function kartuSaya() {
  const u = S.pakai; const b = u.batasHarian || u.batasBulanan;
  const ket = isAdmin() ? 'Admin' : b ? (u.batasHarian ? `Hari ini ${u.hari} dari ${u.batasHarian} pesan` : `Bulan ini ${u.bulan} dari ${u.batasBulanan} pesan`) : 'Anggota';
  const penuh = b && ((u.batasHarian && u.hari >= u.batasHarian) || (u.batasBulanan && u.bulan >= u.batasBulanan));
  return h('a.saya', { href: '#/pengaturan', title: 'Akun saya' }, h('span.inisial', null, inisial(S.saya.nama)),
    h('span.info', null, h('strong', null, S.saya.nama), h(`small${penuh ? '.habis' : ''}`, null, ket)));
}
function kerangka(aktif, ...isi) {
  document.body.classList.remove('rak-buka');
  $('#akar').replaceChildren(h('div.kerangka', null,
    h('nav.rak', { 'aria-label': 'Navigasi' },
      h('header', null, h('img', { src: '/maskot.webp', alt: '', width: 36, height: 36 }), h('span', null, S.nama)),
      h('button.tombol.utama.chat-baru', { onclick: () => { location.hash = '#/'; if (chat) { chat = null; lampiran = []; halamanChat(); } } }, ikon('plus'), 'Chat baru'),
      h('div.riwayat', null, S.chat.length ? S.chat.map((c) => h(`div.baris${aktif === c.id ? '.aktif' : ''}`, null,
        h('a', { href: `#/c/${c.id}`, title: c.judul }, c.judul),
        h('button.ikon', { 'aria-label': `Hapus chat ${c.judul}`, onclick: () => hapusChat(c) }, ikon('hapus')))) : h('p.kosong', null, 'Belum ada chat')),
      h('div.menu', null, MENU.filter((m) => !m[3] || isAdmin()).map(([id, i, n]) => h('a', { href: `#/${id}`, className: aktif === id ? 'aktif' : '' }, ikon(i), n))),
      kartuSaya()),
    h('button.tirai', { 'aria-label': 'Tutup menu', onclick: () => document.body.classList.remove('rak-buka') }),
    h('main.utama-isi', null, isi)));
}
const tombolRak = () => h('button.ikon.buka-rak', { 'aria-label': 'Buka menu', onclick: () => document.body.classList.add('rak-buka') }, ikon('menu'));
const halaman = (id, judul, ket, ...isi) => kerangka(id, h('div.halaman', null, h('div', null, h('div.judul', null, h('div.deret', null, tombolRak(), h('h1', null, judul)), ket && h('p.ket', null, ket)), isi)));

const arah = coba(async () => {
  if (!S) return;
  const [, a, b] = location.hash.split('/');
  if (a === 'c' && b) {
    if (chat?.id !== b) { jalan?.abort(); lampiran = []; try { chat = await api('GET', `/api/chat/${b}`); } catch (e) { location.hash = '#/'; throw e; } }
    return halamanChat();
  }
  if (a && a !== 'c') jalan?.abort();
  if (HALAMAN_ADMIN.has(a) && !isAdmin()) { location.hash = '#/'; return; }
  if (a === 'pengguna') return halamanPengguna();
  if (a === 'data') return halamanData();
  if (a === 'koneksi') return halamanKoneksi();
  if (a === 'akses') return halamanAkses();
  if (a === 'pengaturan') return halamanPengaturan();
  jalan?.abort(); chat = null; halamanChat();
});
addEventListener('hashchange', arah);

function dialog(judul, isi, tombol, saatKirim) {
  const d = $('#dialog');
  const f = h('form.isi', { onsubmit: coba(async (e) => { const b = $('button.utama', e.target); if (b) b.disabled = true; try { await saatKirim?.(new FormData(e.target), e.target); d.close(); } finally { if (b) b.disabled = false; } }) },
    h('h2', null, judul), isi, h('div.deret.kanan', null, h('button.tombol', { type: 'button', onclick: () => d.close() }, tombol ? 'Batal' : 'Tutup'), tombol && h(`button.tombol.${tombol.startsWith('Hapus') ? 'hapus' : 'utama'}`, null, tombol)));
  d.replaceChildren(f); if (!d.open) d.showModal();
  return f;
}
const yakin = (judul, ket, tombol, fn) => dialog(judul, h('p', null, ket), tombol, fn);
const hapusChat = (c) => yakin('Hapus chat ini?', `"${c.judul}" akan dihapus permanen dari server Anda.`, 'Hapus chat', async () => {
  await api('DELETE', `/api/chat/${c.id}`); await muat();
  if (chat?.id === c.id) { chat = null; location.hash = '#/'; } arah();
});

// ---------- chat ----------
function ringkasPandang() {
  const p = pilihan(); if (!p) return { kelas: '', teks: 'Belum ada AI' };
  const t = S.sumber.filter((s) => !chat?.tutup.includes(s.id)).map((s) => tingkat(s, p.koneksi));
  const b = t.filter((x) => x === 'boleh').length; const q = t.filter((x) => x === 'tanya').length;
  if (!b && !q) return { kelas: '', teks: 'Tidak melihat data apa pun' };
  if (!b) return { kelas: '.tanya', teks: `${q} data, tanya dulu` };
  return { kelas: '.ada', teks: `Melihat ${b} data${q ? `, ${q} tanya dulu` : ''}` };
}
function kepalaChat() {
  const p = pilihan(); const r = ringkasPandang();
  return h('div.kepala', null, tombolRak(),
    h('select', {
      'aria-label': 'Pilih AI', disabled: !p || !!jalan,
      onchange: coba(async (e) => {
        const [k, ...m] = e.target.value.split('|'); simpanan.taruh('model', e.target.value);
        if (chat) { chat = await api('POST', `/api/chat/${chat.id}`, { koneksi: k, model: m.join('|') }); }
        halamanChat();
      }),
    }, p ? S.koneksi.filter((k) => k.model.length).map((k) => h('optgroup', { label: k.nama }, k.model.map((m) => h('option', { value: `${k.id}|${m}`, selected: k.id === p.koneksi && m === p.model }, `${m} (${k.nama})`)))) : h('option', null, 'Belum ada AI')),
    h(`button.pandang${r.kelas}`, { onclick: dialogPandang, title: 'Atur data yang terlihat di chat ini' }, ikon(r.kelas ? 'mata' : 'tutup'), r.teks));
}
function dialogPandang() {
  const p = pilihan(); if (!p) { location.hash = '#/koneksi'; return; }
  const bisa = S.sumber.filter((s) => tingkat(s, p.koneksi) !== 'tidak'); const jml = S.sumber.length - bisa.length;
  dialog(`Yang terlihat oleh ${kon(p.koneksi).nama}`, [
    h('p', null, bisa.length ? 'Hilangkan centang untuk menutup data hanya di chat ini.' : 'AI ini belum diberi akses ke data apa pun.'),
    bisa.length && h('div', null, bisa.map((s) => h('div.baris-izin', null,
      h('label.centang', null, h('input', { type: 'checkbox', name: 'buka', value: s.id, checked: !chat?.tutup.includes(s.id) }), s.nama),
      h(`span.cap.${tingkat(s, p.koneksi)}`, null, chat?.izinChat.includes(`${p.koneksi}:${s.id}`) ? 'Diizinkan' : TINGKAT[tingkat(s, p.koneksi)])))),
    jml > 0 && h('p.ket', null, `${jml} data lain tertutup untuk AI ini, dan AI tidak tahu data itu ada.`),
    h('a', { href: '#/data', onclick: () => $('#dialog').close() }, 'Atur izin untuk semua chat'),
  ], bisa.length ? 'Simpan' : null, async (f) => {
    const buka = f.getAll('buka'); await pastikanChat();
    chat = await api('POST', `/api/chat/${chat.id}`, { tutup: bisa.filter((s) => !buka.includes(s.id)).map((s) => s.id) });
    if (jalan) $('.kepala')?.replaceWith(kepalaChat()); else halamanChat();
  });
}
async function pastikanChat() {
  if (chat) return;
  chat = await api('POST', '/api/chat', {}); await muat();
  history.replaceState(null, '', `#/c/${chat.id}`);
}

function barisAkses(akses) {
  const lihat = new Map();
  for (const a of akses || []) { const n = a.sumber + (a.berkas ? ` / ${a.berkas}` : ''); lihat.set(`${a.aksi === 'ditolak'}|${n}`, [a.aksi === 'ditolak', n]); }
  const ok = [...lihat.values()].filter((x) => !x[0]).map((x) => x[1]); const no = [...lihat.values()].filter((x) => x[0]).map((x) => x[1]);
  return [ok.length && h('p.jejak', null, ikon('mata'), h('span', null, `Data yang dibuka: ${ok.join(', ')}`)),
    no.length && h('p.jejak.tolak', null, ikon('tutup'), h('span', null, `Anda tolak: ${no.join(', ')}`))];
}
const salin = (t) => navigator.clipboard.writeText(t).then(() => beri('Jawaban disalin'), () => beri('Browser menolak menyalin. Blok teksnya lalu tekan Ctrl+C.'));
function gelembung(p, akhir) {
  if (p.peran !== 'ai') {
    return h('div.dari-saya', null, p.lampiran && h('div.lampiran', null, p.lampiran.map((l) => h('span', null, l.nama))), p.teks);
  }
  const isi = h('div.md'); isi.innerHTML = md(p.teks || '');
  return h('div.dari-ai', null, barisAkses(p.akses), p.catatan?.map((c) => h('p.jejak', null, c)), p.teks && isi, p.galat && h('p.galat', null, p.galat),
    p.ditahan && h('p.ditahan', null, `Jawaban ini tidak ikut dikirim ke ${kon(chat.koneksi)?.nama || 'AI ini'}, karena memuat data yang tertutup untuknya.`),
    h('div.aksi', null, p.teks && h('button.tautan', { onclick: () => salin(p.teks) }, 'Salin'), akhir && h('button.tautan', { onclick: () => kirim({ ulang: true }) }, 'Jawab ulang')));
}

function halamanChat() {
  const p = pilihan();
  const ada = chat?.pesan.length;
  gambar = null;
  const aliran = h('div.aliran', null, ada ? chat.pesan.map((x, i) => gelembung(x, i === chat.pesan.length - 1)) : []);
  if (ada && chat.pesan.at(-1).peran !== 'ai' && !jalan) aliran.append(h('div.aksi', null, h('button.tautan', { onclick: () => kirim({ ulang: true }) }, 'Minta jawaban')));
  const sambut = h('div.sambut', null, h('img.maskot', { src: '/maskot.webp', alt: '', width: 96, height: 96 }), h('h1', null, p ? 'Ada yang bisa dibantu?' : 'Hubungkan AI pertama Anda'),
    h('p', null, p ? (ringkasPandang().kelas ? 'AI hanya bisa membuka data yang Anda izinkan. Setiap data yang dibuka akan tercatat.' : 'AI ini belum bisa melihat data Anda. Tambahkan data dan atur izinnya di Data & izin.') : isAdmin() ? 'Tambahkan Claude atau API key dari penyedia lain untuk mulai.' : 'Admin belum memberi akun Anda akses ke AI mana pun. Hubungi admin aplikasi ini.'),
    !p && isAdmin() && h('div', null, h('a', { href: '#/koneksi' }, 'Buka Koneksi AI')));
  kerangka(chat?.id, kepalaChat(), h('div.gulir', null, ada ? aliran : sambut), kotakTulis(!!p));
  const g = $('.gulir'); g.scrollTop = g.scrollHeight;
  if (matchMedia('(hover: hover)').matches) $('.tulis textarea').focus();
}
function kotakTulis(aktif) {
  const pilih = h('input', { type: 'file', multiple: true, hidden: true, accept: '.pdf,.docx,.xlsx,.csv,.tsv,.txt,.md,.json,.html,.xml', onchange: (e) => { lampirkan([...e.target.files]); e.target.value = ''; } });
  const area = h('textarea', {
    rows: 1, placeholder: 'Tulis pesan', 'aria-label': 'Pesan', disabled: !aktif,
    oninput: (e) => { e.target.style.height = 'auto'; e.target.style.height = `${e.target.scrollHeight}px`; },
    onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(hover: hover)').matches) { e.preventDefault(); e.target.form.requestSubmit(); } },
  });
  const form = h('form', {
    onsubmit: (e) => { e.preventDefault(); if (jalan) { jalan.abort(); return; } const t = area.value.trim(); if (t) kirim({ teks: t }); },
    ondragover: (e) => { e.preventDefault(); form.classList.add('seret'); }, ondragleave: () => form.classList.remove('seret'),
    ondrop: (e) => { e.preventDefault(); form.classList.remove('seret'); lampirkan([...e.dataTransfer.files]); },
  }, h('div.lampiran', { id: 'lampiran' }), area, h('div.bawah', null, pilih,
    h('button.ikon', { type: 'button', 'aria-label': 'Lampirkan file', title: 'Lampirkan file untuk chat ini', onclick: () => pilih.click() }, ikon('klip')),
    h('button.tombol.utama.kirim', { id: 'kirim', disabled: !aktif, title: jalan ? 'Berhenti' : 'Kirim' }, ikon(jalan ? 'henti' : 'kirim'), h('span', null, jalan ? 'Berhenti' : 'Kirim'))));
  const w = h('div.tulis', null, form); queueMicrotask(gambarLampiran); return w;
}
function gambarLampiran() {
  $('#lampiran')?.replaceChildren(...lampiran.map((l) => h('span', null, l.nama, h('button', { type: 'button', 'aria-label': `Lepas ${l.nama}`, onclick: () => { lampiran = lampiran.filter((x) => x !== l); gambarLampiran(); } }, '×'))));
}
const lampirkan = coba(async (files) => {
  for (const f of files) {
    beri(`Membaca ${f.name}`);
    const r = await api('POST', '/api/ekstrak', new Blob([f]), { 'x-nama': encodeURIComponent(f.name) });
    lampiran.push(r); gambarLampiran(); beri(r.dipotong ? `${f.name} sangat panjang, jadi hanya bagian awalnya yang dilampirkan.` : `${f.name} siap dikirim`);
  }
});

async function kirim(isi) {
  if (jalan) return;
  const p = pilihan(); if (!p) return;
  const kendali = new AbortController(); jalan = kendali;
  let idChat;
  try {
    await pastikanChat(); idChat = chat.id;
    if (isi.ulang) { while (chat.pesan.at(-1)?.peran === 'ai') chat.pesan.pop(); } else {
      isi.lampiran = lampiran.map(({ nama, teks }) => ({ nama, teks })); lampiran = [];
      chat.pesan.push({ peran: 'pengguna', teks: isi.teks, lampiran: isi.lampiran.length ? isi.lampiran : undefined });
    }
    const diRak = S.chat.find((c) => c.id === idChat);
    if (diRak && chat.pesan.length === 1) diRak.judul = chat.pesan[0].teks.slice(0, 60);
    halamanChat();
    const alir = $('.aliran'); const gulir = $('.gulir');
    const jejak = h('div'); const teksEl = h('div.md'); const tunggu = h('p.menunggu', null, 'Memikirkan jawaban');
    const kotak = h('div.dari-ai', null, jejak, teksEl, tunggu); alir.append(kotak); gulir.scrollTop = gulir.scrollHeight;
    let teks = ''; const akses = []; let antre = false;
    const ikut = (fn) => { const d = gulir.scrollHeight - gulir.scrollTop - gulir.clientHeight < 80; fn(); if (d) gulir.scrollTop = gulir.scrollHeight; };
    gambar = () => { if (antre) return; antre = true; requestAnimationFrame(() => { antre = false; ikut(() => { teksEl.innerHTML = md(teks); }); }); };
    const r = await fetch(`/api/chat/${idChat}/kirim`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...isi, ...p }), signal: kendali.signal });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).galat || 'Pesan gagal dikirim.');
    const terima = {
      teks: (d) => { teks += d; tunggu.hidden = true; gambar?.(); },
      akses: (d) => { akses.push(d); ikut(() => jejak.replaceChildren(...barisAkses(akses).filter(Boolean))); tunggu.hidden = false; tunggu.textContent = 'Membaca data'; },
      catatan: (d) => ikut(() => kotak.insertBefore(h('p.jejak', null, d), teksEl)),
      izin: (d) => { tunggu.hidden = true; ikut(() => kotak.append(kartuIzin(d))); },
      'izin-selesai': (d) => { $(`#izin-${d.id}`)?.remove(); tunggu.hidden = false; tunggu.textContent = 'Melanjutkan'; },
      selesai: () => {},
    };
    const baca = r.body.pipeThrough(new TextDecoderStream()).getReader(); let sisa = '';
    for (;;) {
      const { done, value } = await baca.read(); if (done) break;
      sisa += value; let i;
      while ((i = sisa.indexOf('\n\n')) >= 0) {
        const blok = sisa.slice(0, i); sisa = sisa.slice(i + 2);
        const m = /^event: (.+)\ndata: (.*)$/s.exec(blok); if (m) terima[m[1]]?.(JSON.parse(m[2]));
      }
    }
  } catch (e) { if (e.name !== 'AbortError') beri(e.message); } finally {
    const terhenti = kendali.signal.aborted;
    if (jalan === kendali) jalan = null;
    if (terhenti) await new Promise((o) => { setTimeout(o, 400); }); // beri waktu server menyimpan jawaban yang terpotong
    if (idChat) {
      try { await muat(); if (chat?.id === idChat && !jalan) { const baru = await api('GET', `/api/chat/${idChat}`); if (chat?.id === idChat) chat = baru; } } catch { /* sudah diberi tahu */ }
      if (chat?.id === idChat && location.hash === `#/c/${idChat}` && !jalan) halamanChat();
    }
  }
}
function kartuIzin(d) {
  const jawab = (j) => coba(async (e) => { e.target.closest('.kartu-izin').querySelectorAll('button').forEach((b) => { b.disabled = true; }); await api('POST', `/api/izin/${d.id}`, { jawab: j }); });
  if (d.jenis === 'ingat') {
    return h('section.kartu-izin', { id: `izin-${d.id}` }, h('h3', null, `${d.ai} ingin mengingat ini`), h('blockquote', null, d.isi),
      d.asal?.length > 0 && h('p', null, `Berasal dari chat yang membuka: ${d.asal.join(', ')}. AI lain yang boleh membaca Ingatan akan ikut mengetahuinya.`),
      h('div.deret', null, h('button.tombol.utama', { onclick: jawab('sekali') }, 'Simpan'), h('button.tombol', { onclick: jawab('tolak') }, 'Jangan simpan')));
  }
  return h('section.kartu-izin', { id: `izin-${d.id}` }, h('h3', null, `${d.ai} ingin membuka "${d.sumber}"`), d.berkas && h('p', null, `File: ${d.berkas}`),
    h('p', null, 'Kalau diizinkan, isinya dikirim ke penyedia AI ini.'),
    h('div.deret', null, h('button.tombol.utama', { onclick: jawab('sekali') }, 'Izinkan sekali'), h('button.tombol', { onclick: jawab('chat') }, 'Izinkan di chat ini'), h('button.tombol', { onclick: jawab('tolak') }, 'Tolak')));
}

// ---------- data & izin ----------
const pilihTingkat = (nilai, sifat) => h(`select.${nilai}`, { ...sifat, onchange: (e) => { e.target.className = e.target.value; sifat.onchange?.(e); } },
  Object.entries(TINGKAT).map(([v, n]) => h('option', { value: v, selected: v === nilai }, n)));
const JENIS = { ingatan: 'Ingatan', catatan: 'Catatan', berkas: 'File', folder: 'Folder' };
function halamanData() {
  halaman('data', 'Data & izin', 'Tentukan AI mana yang boleh mengetahui data yang mana. Izin berlaku saat itu juga.',
    h('div.arti', null, [['boleh', 'AI bisa langsung membukanya saat diperlukan.'], ['tanya', 'AI tahu namanya, tetapi harus minta izin Anda untuk melihat isinya.'], ['tidak', 'AI tidak tahu data ini ada.']]
      .map(([t, k]) => h('div', null, h(`span.cap.${t}`, null, TINGKAT[t]), h('span', null, k)))),
    h('div.deret', null, h('button.tombol.utama', { onclick: tambahBerkas }, 'Tambah file'), h('button.tombol', { onclick: tambahCatatan }, 'Tulis catatan'), isAdmin() && h('button.tombol', { onclick: tambahFolder }, 'Hubungkan folder')),
    h('div.matriks', null, h('table', null,
      h('thead', null, h('tr', null, h('th', null, 'Data'), S.koneksi.map((k) => h('th', { scope: 'col' }, k.nama)))),
      h('tbody', null, S.sumber.map((s) => h('tr', null,
        h('th', { scope: 'row' }, h('button.tautan', { onclick: () => bukaSumber(s) }, s.nama), h('small', null, s.jenis === 'ingatan' ? s.ket : JENIS[s.jenis], s.jenis === 'ingatan' ? '' : s.jenis === 'folder' ? `: ${s.path}` : s.ket ? `: ${s.ket}` : '')),
        S.koneksi.map((k) => h('td', { 'data-ai': k.nama }, pilihTingkat(tingkat(s, k.id), {
          'aria-label': `Izin ${k.nama} untuk ${s.nama}`,
          onchange: coba(async (e) => { const v = e.target.value; try { Object.assign(s, await api('POST', `/api/sumber/${s.id}`, { izin: { [k.id]: v } })); beri(`${s.nama} untuk ${k.nama}: ${TINGKAT[v]}`); } catch (x) { halamanData(); throw x; } }),
        }))))))))
  );
}
const izinAwal = () => h('div', null, h('strong', null, 'Izin tiap AI'), S.koneksi.map((k) => h('div.baris-izin', null, h('span', null, k.nama), pilihTingkat('tanya', { name: `izin-${k.id}`, 'aria-label': `Izin ${k.nama}` }))));
const bacaIzin = (f) => Object.fromEntries(S.koneksi.map((k) => [k.id, f.get(`izin-${k.id}`)]));
const isian = (label, sifat, ket) => h('label.isian', null, label, ket && h('small', null, ket), sifat.rows ? h('textarea', sifat) : h('input', { type: 'text', ...sifat }));
const segar = async () => { await muat(); arah(); };
function tambahBerkas() {
  dialog('Tambah file', [h('label.isian', null, 'File', h('small', null, 'PDF, Word (.docx), Excel (.xlsx), CSV, atau teks, maksimal 20 MB. Yang disimpan hanya teksnya.'), h('input', { type: 'file', name: 'berkas', multiple: true, required: true })), izinAwal()], 'Tambah file', async (f) => {
    const izin = JSON.stringify(bacaIzin(f));
    for (const b of f.getAll('berkas')) await api('POST', '/api/sumber/berkas', new Blob([b]), { 'x-nama': encodeURIComponent(b.name), 'x-izin': izin });
    await segar();
  });
}
function tambahCatatan() {
  dialog('Tulis catatan', [isian('Nama', { name: 'nama', required: true, maxLength: 100 }), isian('Isi', { name: 'isi', rows: 8, required: true }), izinAwal()], 'Simpan catatan', async (f) => {
    await api('POST', '/api/sumber', { jenis: 'catatan', nama: f.get('nama'), isi: f.get('isi'), izin: bacaIzin(f) }); await segar();
  });
}
function tambahFolder() {
  dialog('Hubungkan folder', [isian('Alamat folder', { name: 'path', required: true, placeholder: 'C:\\Users\\user\\Documents\\Laporan' }, 'Di komputer atau server tempat aplikasi ini berjalan. AI hanya bisa membaca, tidak bisa mengubah.'),
    isian('Nama', { name: 'nama', maxLength: 100 }, 'Boleh kosong, memakai nama folder'), isian('Keterangan', { name: 'ket', maxLength: 300 }, 'Membantu AI tahu isi folder ini, boleh kosong'), izinAwal(),
    h('p.ket', null, 'File kunci dan kata sandi seperti .env, .pem, dan credentials selalu dilewati.')], 'Hubungkan folder', async (f) => {
    await api('POST', '/api/sumber', { jenis: 'folder', path: f.get('path').trim().replace(/^"|"$/g, ''), nama: f.get('nama'), ket: f.get('ket'), izin: bacaIzin(f) }); await segar();
  });
}
const bukaSumber = coba(async (s) => {
  const d = await api('GET', `/api/sumber/${s.id}/isi`); const tetap = s.jenis === 'ingatan';
  const hapus = !tetap && h('div', null, h('button.tautan', { type: 'button', onclick: () => yakin('Hapus data ini?', s.jenis === 'folder' ? `"${s.nama}" dilepas dari aplikasi. File aslinya tidak dihapus.` : `"${s.nama}" dihapus permanen dari aplikasi ini.`, 'Hapus data', async () => { await api('DELETE', `/api/sumber/${s.id}`); await segar(); }) }, 'Hapus data ini'));
  dialog(tetap ? 'Ingatan' : 'Ubah data', [
    tetap ? h('p', null, 'AI hanya bisa menambah isi ini dengan persetujuan Anda. Anda bebas mengubah atau mengosongkannya.') : [isian('Nama', { name: 'nama', value: s.nama, required: true, maxLength: 100 }), isian('Keterangan', { name: 'ket', value: s.ket, maxLength: 300 }, 'Membantu AI tahu kapan data ini berguna')],
    d.berkas ? h('div', null, h('strong', null, `${d.berkas.length} file yang bisa dibaca`), h('ul.daftar-berkas', null, d.berkas.map((b) => h('li', null, b)))) : isian('Isi', { name: 'isi', rows: 12, value: d.isi }),
    hapus,
  ], 'Simpan', async (f) => {
    await api('POST', `/api/sumber/${s.id}`, { ...(tetap ? {} : { nama: f.get('nama'), ket: f.get('ket') }), ...(d.berkas ? {} : { isi: f.get('isi') }) }); await segar();
  });
});

// ---------- koneksi ----------
const PENYEDIA = {
  gemini: ['Google Gemini', 'https://generativelanguage.googleapis.com/v1beta/openai'], openai: ['OpenAI', 'https://api.openai.com/v1'],
  openrouter: ['OpenRouter', 'https://openrouter.ai/api/v1'], groq: ['Groq', 'https://api.groq.com/openai/v1'], deepseek: ['DeepSeek', 'https://api.deepseek.com/v1'],
  ollama: ['Ollama (lokal)', 'http://localhost:11434/v1'], lain: ['Penyedia lain', ''],
};
function halamanKoneksi() {
  halaman('koneksi', 'Koneksi AI', 'API key disimpan di server Anda dan tidak pernah dikirim ke browser atau ke AI lain. Atur siapa boleh memakai tiap AI di halaman Pengguna.',
    h('div.daftar', null, S.koneksi.map((k) => h('div', null, h('div', null, h('strong', null, k.nama),
      h('small', null, k.jenis === 'claude-langganan' ? 'Memakai akun Claude yang masuk di komputer ini. Hanya bisa dipakai admin.' : `API key ${k.kunci || 'tidak dipakai'}`),
      h('small', null, k.model.length ? `Model: ${k.model.join(', ')}` : 'Belum ada model dipilih')), h('button.tombol', { onclick: () => dialogKoneksi(k) }, 'Ubah')))),
    h('div.deret', null, h('button.tombol.utama', { onclick: () => dialogKoneksi({ jenis: 'openai', model: [], penyedia: 'gemini' }) }, 'Tambah API key'),
      h('button.tombol', { onclick: () => dialogKoneksi({ jenis: 'claude-api', nama: 'Claude (API)', model: ['sonnet', 'opus', 'haiku'] }) }, 'Tambah API key Claude'),
      !S.koneksi.some((k) => k.jenis === 'claude-langganan') && h('button.tombol', { onclick: () => dialogKoneksi({ jenis: 'claude-langganan', nama: 'Claude (langganan)', model: ['sonnet', 'opus', 'haiku'] }) }, 'Tambah Claude langganan')),
    h('p.ket', null, 'Data yang sudah ada tertutup untuk AI yang baru ditambahkan, sampai Anda membukanya di Data & izin.'));
}
function dialogKoneksi(k) {
  const baru = !k.id; const lain = k.jenis === 'openai';
  const nama = h('input', { type: 'text', name: 'nama', required: true, maxLength: 60, value: k.nama || PENYEDIA[k.penyedia]?.[0] || '' });
  const url = h('input', { type: 'url', name: 'baseUrl', required: true, value: k.baseUrl || PENYEDIA[k.penyedia]?.[1] || '' });
  const daftar = h('div.pilih-model', { hidden: true }); const saring = h('input', { type: 'text', placeholder: 'Saring model', 'aria-label': 'Saring model', hidden: true, oninput: () => { daftar.querySelectorAll('label').forEach((l) => { l.hidden = !l.textContent.toLowerCase().includes(saring.value.toLowerCase()); }); } });
  const model = h('textarea', { name: 'model', rows: 3, value: k.model.join('\n'), required: true });
  const ambil = h('button.tombol', {
    type: 'button',
    onclick: coba(async (e) => {
      const f = new FormData(e.target.form); e.target.disabled = true; e.target.textContent = 'Mengambil daftar';
      try {
        const r = await api('POST', '/api/model', { id: k.id, nama: f.get('nama'), baseUrl: f.get('baseUrl'), kunci: f.get('kunci') });
        const isi = () => new Set(model.value.split('\n').map((x) => x.trim()).filter(Boolean));
        daftar.replaceChildren(...r.model.map((m) => h('label', null, h('input', { type: 'checkbox', checked: isi().has(m), onchange: (x) => { const s = isi(); if (x.target.checked) s.add(m); else s.delete(m); model.value = [...s].join('\n'); } }), m)));
        daftar.hidden = saring.hidden = false; beri(`${r.model.length} model ditemukan`);
      } finally { e.target.disabled = false; e.target.textContent = 'Ambil daftar model'; }
    }),
  }, 'Ambil daftar model');
  dialog(baru ? 'Tambah koneksi AI' : `Ubah ${k.nama}`, [
    baru && lain && h('label.isian', null, 'Penyedia', h('select', { onchange: (e) => { const [n, u] = PENYEDIA[e.target.value]; nama.value = n; url.value = u; } }, Object.entries(PENYEDIA).map(([id, [n]]) => h('option', { value: id }, n)))),
    k.jenis === 'claude-langganan' && h('p', null, 'Masuknya lewat MASUK-CLAUDE.bat di komputer yang menjalankan aplikasi ini (atau token di file .env untuk Docker), bukan di halaman ini. Sesuai aturan Anthropic, koneksi ini hanya bisa dipakai akun admin dan tidak bisa diberikan ke pengguna lain.'),
    h('label.isian', null, 'Nama', nama), lain && h('label.isian', null, 'Alamat API', url),
    k.jenis !== 'claude-langganan' && h('label.isian', null, 'API key', h('small', null, k.kunci ? `Tersimpan: ${k.kunci}. Isi hanya kalau ingin mengganti.` : lain ? 'Kosongkan untuk Ollama lokal' : 'Dari platform.claude.com'), h('input', { type: 'password', name: 'kunci', autocomplete: 'off', required: baru && !lain })),
    lain && h('div', null, ambil), saring, daftar,
    h('label.isian', null, 'Model yang dipakai', h('small', null, lain ? 'Satu nama per baris' : 'Satu per baris. sonnet, opus, dan haiku otomatis memakai versi terbaru.'), model),
    !baru && h('div', null, h('button.tautan', { type: 'button', onclick: () => yakin('Hapus koneksi ini?', `${k.nama} beserta API key dan aturan izinnya akan dihapus. Riwayat chat tetap ada.`, 'Hapus koneksi', async () => { await api('DELETE', `/api/koneksi/${k.id}`); await segar(); }) }, 'Hapus koneksi ini')),
  ], 'Simpan', async (f) => {
    await api('POST', `/api/koneksi${baru ? '' : `/${k.id}`}`, { jenis: k.jenis, nama: f.get('nama'), baseUrl: f.get('baseUrl') || undefined, kunci: f.get('kunci') || undefined, model: f.get('model').split('\n') });
    await segar();
  });
}

// ---------- riwayat akses & pengaturan ----------
const halamanAkses = coba(async () => {
  const { akses } = await api('GET', '/api/akses');
  halaman('akses', 'Riwayat akses', 'Setiap kali AI membuka data Anda, catatannya ada di sini.',
    akses.length ? [h('div.daftar', null, akses.map((a) => h('div', null, h('div', null, h('strong', null, a.sumber + (a.berkas ? ` / ${a.berkas}` : '')), ` ${a.aksi} oleh ${a.koneksi} (${a.model})`, h('small', null, `${new Date(a.waktu).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}, di chat "${a.judul}"`)))) ),
      h('div', null, h('button.tombol.hapus', { onclick: () => yakin('Hapus riwayat akses?', 'Semua catatan akses akan dihapus permanen.', 'Hapus riwayat', async () => { await api('DELETE', '/api/akses'); arah(); }) }, 'Hapus riwayat'))]
      : h('p', null, 'Belum ada data yang dibuka AI.'));
});
function halamanPengaturan() {
  const adm = isAdmin();
  halaman('pengaturan', 'Pengaturan', null,
    h('form.formulir', { onsubmit: coba(async (e) => { const f = new FormData(e.target); await api('POST', '/api/saya', { nama: f.get('nama'), instruksi: f.get('instruksi') }); await segar(); beri('Profil disimpan'); }) },
      h('h2', null, 'Profil saya'),
      h('p.ket', null, `Masuk sebagai @${S.saya.login} (${adm ? 'admin' : 'anggota'}).`),
      isian('Nama', { name: 'nama', value: S.saya.nama, required: true, maxLength: 60 }),
      isian('Instruksi untuk AI', { name: 'instruksi', value: S.instruksi, rows: 5 }, 'Misalnya gaya bahasa atau peran. Hanya berlaku untuk chat Anda sendiri.'),
      h('div', null, h('button.tombol.utama', null, 'Simpan profil'))),
    !adm && (S.pakai.batasHarian || S.pakai.batasBulanan) && h('div.formulir.pisah', null, h('h2', null, 'Kuota pemakaian'),
      h('p', null, `Hari ini: ${S.pakai.hari} pesan (batas ${angkaKuota(S.pakai.batasHarian)}). Bulan ini: ${S.pakai.bulan} pesan (batas ${angkaKuota(S.pakai.batasBulanan)}).`),
      h('p.ket', null, 'Kuota diatur admin. Setiap pesan yang dikirim ke AI dihitung satu, termasuk Jawab ulang.')),
    adm && h('form.formulir.pisah', { onsubmit: coba(async (e) => { const f = new FormData(e.target); await api('POST', '/api/pengaturan', { nama: f.get('nama'), instruksiUmum: f.get('instruksiUmum') }); await segar(); beri('Pengaturan aplikasi disimpan'); }) },
      h('h2', null, 'Aplikasi (khusus admin)'),
      isian('Nama aplikasi', { name: 'nama', value: S.nama, required: true, maxLength: 40 }),
      isian('Instruksi untuk semua pengguna', { name: 'instruksiUmum', value: S.instruksiUmum, rows: 5 }, 'Dikirim ke AI di chat semua orang, jadi jangan tulis hal rahasia di sini.'),
      h('div', null, h('button.tombol.utama', null, 'Simpan pengaturan aplikasi'))),
    h('form.formulir.pisah', { onsubmit: coba(async (e) => { const f = new FormData(e.target); await api('POST', '/api/sandi', { lama: f.get('lama'), baru: f.get('baru') }); e.target.reset(); beri('Kata sandi diganti. Perangkat lain otomatis keluar.'); }) },
      h('h2', null, 'Ganti kata sandi'), isian('Kata sandi lama', { name: 'lama', type: 'password', required: true, autocomplete: 'current-password' }), isian('Kata sandi baru', { name: 'baru', type: 'password', required: true, minLength: 10, autocomplete: 'new-password' }, 'Minimal 10 karakter'),
      h('div', null, h('button.tombol', null, 'Ganti kata sandi'))),
    h('div.pisah', null, h('button.tombol', { onclick: coba(async () => { await api('POST', '/api/keluar', {}); S = null; mulai(); }) }, 'Keluar')));
}

// ---------- pengguna (khusus admin) ----------
const ringkasPakai = (u, b) => (b.harian || b.bulanan
  ? `Hari ini ${u.hari}/${angkaKuota(b.harian)} · bulan ini ${u.bulan}/${angkaKuota(b.bulanan)} pesan`
  : `Hari ini ${u.hari} · bulan ini ${u.bulan} pesan · tanpa batas`);
const halamanPengguna = coba(async () => {
  const { pengguna } = await api('GET', '/api/pengguna');
  const namaAi = (ids) => S.koneksi.filter((k) => ids.includes(k.id)).map((k) => k.nama).join(', ') || 'belum ada';
  halaman('pengguna', 'Pengguna', 'Buat akun untuk orang yang boleh memakai aplikasi ini. Chat dan data tiap orang terpisah dan tidak bisa dilihat pengguna lain.',
    h('div.daftar', null, pengguna.map((p) => h('div', null,
      h('div.orang', null, h(`span.inisial${p.aktif ? '' : '.mati'}`, null, inisial(p.nama)),
        h('div', null,
          h('strong', null, p.nama, p.id === S.saya.id ? ' (Anda)' : ''),
          h('span.label', null, h(`span.cap.${p.peran === 'admin' ? 'boleh' : 'tidak'}`, null, p.peran === 'admin' ? 'Admin' : 'Anggota'), !p.aktif && h('span.cap.tanya', null, 'Nonaktif')),
          h('small', null, `@${p.login} · AI: ${p.peran === 'admin' ? 'semua' : namaAi(p.koneksi)}`),
          h('small', null, p.peran === 'admin' ? `Hari ini ${p.pakai.hari} · bulan ini ${p.pakai.bulan} pesan` : ringkasPakai(p.pakai, p.batas)))),
      h('button.tombol', { onclick: () => dialogPengguna(p) }, 'Ubah')))),
    h('div.deret', null, h('button.tombol.utama', { onclick: () => dialogPengguna(null) }, ikon('plus'), 'Tambah pengguna')),
    h('p.ket', null, 'Claude (langganan) hanya bisa dipakai admin, sesuai aturan Anthropic. Untuk pengguna lain, tambahkan API key di Koneksi AI lalu centang di akun mereka. Batas pesan membantu menjaga tagihan API tetap terkendali.'));
});
function dialogPengguna(p) {
  const baru = !p; const diri = p?.id === S.saya.id;
  p ||= { nama: '', login: '', peran: 'anggota', aktif: true, koneksi: [], batas: { harian: 50, bulanan: 1000 } };
  const daftarAi = h('div', null, h('strong', null, 'AI yang boleh dipakai'),
    S.koneksi.length ? S.koneksi.map((k) => {
      const langganan = k.jenis === 'claude-langganan';
      return h('label.centang.pilih-ai', null, h('input', { type: 'checkbox', name: 'koneksi', value: k.id, checked: !langganan && p.koneksi.includes(k.id), disabled: langganan }),
        h('span', null, k.nama, langganan && h('small.ket-kecil', null, ' (khusus admin)')));
    }) : h('p.ket', null, 'Belum ada koneksi AI. Tambahkan dulu di Koneksi AI.'));
  const kuota = h('div.dua-kolom', null,
    isian('Batas pesan per hari', { name: 'harian', type: 'number', min: 0, max: 1000000, value: p.batas.harian || 0 }, '0 = tanpa batas'),
    isian('Batas pesan per bulan', { name: 'bulanan', type: 'number', min: 0, max: 1000000, value: p.batas.bulanan || 0 }, '0 = tanpa batas'));
  const atur = h('div', { hidden: p.peran === 'admin' }, daftarAi, kuota);
  const peran = h('select', { name: 'peran', disabled: diri, onchange: (e) => { atur.hidden = e.target.value === 'admin'; } },
    h('option', { value: 'anggota', selected: p.peran !== 'admin' }, 'Anggota: hanya chat dengan AI yang diizinkan'),
    h('option', { value: 'admin', selected: p.peran === 'admin' }, 'Admin: mengatur AI, pengguna, dan semua pengaturan'));
  dialog(baru ? 'Tambah pengguna' : `Ubah ${p.nama}`, [
    isian('Nama', { name: 'nama', value: p.nama, required: true, maxLength: 60 }),
    isian('Nama pengguna', { name: 'login', value: p.login, required: true, minLength: 3, maxLength: 32, autocomplete: 'off', autocapitalize: 'none', spellcheck: false }, 'Dipakai untuk masuk. Huruf kecil, angka, titik, garis bawah, atau tanda minus.'),
    isian(baru ? 'Kata sandi awal' : 'Kata sandi baru', { name: 'sandi', type: 'password', required: baru, minLength: 10, autocomplete: 'new-password' }, baru ? 'Minimal 10 karakter. Berikan ke orangnya lewat jalur pribadi; mereka bisa menggantinya di Pengaturan.' : 'Kosongkan kalau tidak ingin mengganti. Kalau diisi, orang itu otomatis keluar dari semua perangkat.'),
    h('label.isian', null, 'Peran', peran),
    atur,
    !baru && !diri && h('label.centang', null, h('input', { type: 'checkbox', name: 'aktif', checked: p.aktif }), 'Akun aktif (hilangkan centang untuk memblokir sementara)'),
    !baru && !diri && h('div', null, h('button.tautan', { type: 'button', onclick: () => yakin(`Hapus akun ${p.nama}?`, 'Akun beserta semua chat, data, dan ingatannya dihapus permanen dari server.', 'Hapus akun', async () => { await api('DELETE', `/api/pengguna/${p.id}`); arah(); }) }, 'Hapus akun ini')),
  ], baru ? 'Buat akun' : 'Simpan', async (f) => {
    const isi = {
      nama: f.get('nama'), login: f.get('login'), ...(f.get('sandi') ? { sandi: f.get('sandi') } : {}),
      ...(diri ? {} : { peran: f.get('peran') }), koneksi: f.getAll('koneksi'),
      batas: { harian: Number(f.get('harian')) || 0, bulanan: Number(f.get('bulanan')) || 0 },
      ...(!baru && !diri ? { aktif: f.get('aktif') === 'on' } : {}),
    };
    await api('POST', `/api/pengguna${baru ? '' : `/${p.id}`}`, isi);
    if (diri) await muat();
    beri(baru ? `Akun ${isi.nama} dibuat` : 'Perubahan disimpan'); arah();
  });
}

mulai().catch((e) => beri(e.message));
