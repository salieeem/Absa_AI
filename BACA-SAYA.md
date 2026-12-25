# Absa AI

Web chat AI untuk Anda dan orang-orang yang Anda beri akun. Admin memilih AI yang tersedia, siapa boleh memakai AI mana, dan berapa banyak. Tiap orang memilih data apa yang boleh diketahui masing-masing AI.

## Menjalankan di komputer (Windows)

1. Pasang Node.js versi LTS dari https://nodejs.org kalau belum ada.
2. Buka `MULAI.bat`. Pertama kali akan memasang komponen dulu, lalu browser terbuka sendiri.
3. Buat akun admin (nama, nama pengguna, kata sandi).
4. Buka `MASUK-CLAUDE.bat` dan masuk dengan akun Claude Anda. Cukup sekali; ulangi kalau aplikasi bilang sesinya habis.
5. Untuk AI lain: menu **Koneksi AI**, **Tambah API key**, pilih penyedia, tempel key, **Ambil daftar model**, centang yang dipakai, simpan.

Selama jendela hitam `MULAI.bat` terbuka, aplikasi hidup di http://localhost:3777.

## Akun dan pengguna

| Peran | Bisa apa |
|---|---|
| Admin | Semua: mengatur Koneksi AI, membuat dan mengatur akun, pengaturan aplikasi, menghubungkan folder di server |
| Anggota | Chat dengan AI yang diizinkan admin, mengelola data dan ingatannya sendiri, mengganti sandinya sendiri |

- Tidak ada pendaftaran bebas. Hanya admin yang membuat akun, lewat menu **Pengguna**, **Tambah pengguna**. Berikan nama pengguna dan kata sandi awal ke orangnya lewat jalur pribadi; mereka bisa menggantinya di **Pengaturan**.
- Chat, data, ingatan, dan riwayat akses tiap orang tersimpan terpisah di `data/pengguna/<id>/`. Pengguna lain tidak bisa melihatnya lewat aplikasi, termasuk admin. Yang memegang server tetap bisa membaca folder `data/`.
- Untuk tiap anggota, admin mencentang **AI yang boleh dipakai** dan mengisi **batas pesan per hari dan per bulan** (0 = tanpa batas). Setiap pesan yang dikirim ke AI dihitung satu, termasuk **Jawab ulang**. Pesan yang melewati batas ditolak dan tidak dikirim ke AI.
- Admin bisa menonaktifkan akun (orangnya langsung keluar dari semua perangkat), mengganti sandinya, atau menghapus akun beserta semua datanya.
- Lupa sandi anggota: admin mengisi sandi baru di dialog **Ubah**. Lupa sandi admin: lihat bagian Lain-lain.

### Biaya API

Batas pesan membantu, tetapi biaya per pesan berbeda-beda: lampiran besar, chat panjang, dan model mahal memakan lebih banyak token. Supaya aman:

- Beri anggota hanya model yang murah (misalnya Haiku, Gemini Flash, atau GPT mini). Model yang tidak dicentang di Koneksi AI tidak bisa dipakai siapa pun.
- Pasang juga batas belanja di dasbor penyedia (Anthropic Console, Google AI Studio, OpenAI, dan lain-lain). Itu satu-satunya rem yang benar-benar menghentikan tagihan.

## Langganan Claude

Koneksi "Claude (langganan)" memakai Claude Agent SDK resmi dan kuota langganan Anda sendiri. Anthropic tidak mengizinkan langganan dipakai untuk melayani orang lain, jadi koneksi ini **dikunci khusus admin**: tidak bisa dicentang untuk anggota dan server menolaknya. Untuk anggota, pakai API key Claude atau penyedia lain.

- https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan
- https://code.claude.com/docs/en/legal-and-compliance

## Cara kerja izin data

| Izin | Yang diketahui AI |
|---|---|
| Boleh | Nama dan isinya, dibuka saat diperlukan |
| Tanya dulu | Hanya namanya; isinya setelah Anda menekan Izinkan |
| Tidak | Tidak tahu data itu ada |

- Izin diatur per data **dan** per AI, oleh pemilik datanya masing-masing.
- Tombol di atas chat menunjukkan apa yang terlihat oleh AI yang sedang dipakai, dan bisa menutup data khusus di chat itu.
- Kalau Anda berpindah AI di tengah chat, jawaban lama yang memuat data tertutup untuk AI baru tidak ikut dikirim.
- Folder hanya bisa dibaca, dan hanya admin yang bisa menghubungkannya. File seperti `.env`, `.pem`, dan `credentials` selalu dilewati.
- Semua pembukaan data tercatat di **Riwayat akses** milik orang itu.
- Yang diketik atau dilampirkan di chat ikut terkirim ke AI yang dipakai. Data yang sudah terbaca AI sudah sampai di penyedianya; menutup izin hanya mencegah pengiriman berikutnya.

## Memasang di server (Docker)

Setiap kali kode di-push ke branch `main`, GitHub Actions menguji aplikasi lalu membangun image Docker (untuk server Intel/AMD dan ARM seperti AWS Graviton) ke `ghcr.io/salieeem/absa_ai`. Server tidak perlu kode sumber, cukup dua file: `compose.yaml` dan `.env`.

**Pertama kali di server (misalnya AWS EC2 Ubuntu)**

1. Pasang Docker:
   ```
   curl -fsSL https://get.docker.com | sudo sh
   sudo usermod -aG docker $USER    # lalu keluar dan masuk SSH lagi
   ```
2. Buat folder dan ambil `compose.yaml`:
   ```
   mkdir -p ~/absa-ai && cd ~/absa-ai
   curl -fsSLO https://raw.githubusercontent.com/salieeem/Absa_AI/main/compose.yaml
   nano .env      # isi sesuai .env.example (boleh kosong dulu)
   ```
   Kalau repo GitHub-nya privat, salin `compose.yaml` dari komputer Anda dengan `scp`.
3. Kalau image-nya privat (bawaan GitHub untuk paket baru), login sekali ke ghcr.io memakai Personal Access Token dengan izin `read:packages`:
   ```
   echo <TOKEN> | docker login ghcr.io -u salieeem --password-stdin
   ```
   Atau jadikan paketnya publik: GitHub > profil > **Packages** > `absa_ai` > **Package settings** > **Change visibility**. Image tidak berisi data atau API key, hanya kode aplikasi.
4. Jalankan:
   ```
   docker compose pull
   docker compose up -d
   docker logs absa-ai      # ambil kode pemasangan
   ```
5. Aplikasi hanya mendengarkan di `127.0.0.1:3777` server, jadi tidak terbuka ke internet dan tidak perlu membuka port di Security Group. Untuk membuat akun admin pertama kali, buka lewat terowongan SSH dari komputer Anda:
   ```
   ssh -L 3777:localhost:3777 ubuntu@<alamat-server>
   ```
   lalu buka `http://localhost:3777/#kode=<kode>` di browser komputer Anda. Setelah itu buka ke internet lewat Cloudflare (bagian berikut).
6. (Opsional, khusus admin) Langganan Claude: `docker exec -it absa-ai node masuk-claude.js --token`, simpan tokennya di `.env` sebagai `CLAUDE_CODE_OAUTH_TOKEN`, lalu `docker compose up -d`.

**Memperbarui ke versi terbaru** (setelah push ke GitHub dan tanda centang hijau di tab **Actions**):
```
cd ~/absa-ai && docker compose pull && docker compose up -d
```
Data tetap aman di volume `absaai_data`. Untuk memakai versi tertentu, isi `ABSA_IMAGE=ghcr.io/salieeem/absa_ai:sha-xxxxxxx` di `.env`; buat rilis bertag (misalnya `git tag v1.1.0 && git push --tags`) supaya ada tag versi yang mudah diingat.

**Cadangan data di server**
```
docker run --rm -v absaai_data:/data -v $PWD:/out alpine tar czf /out/cadangan-absa-$(date +%F).tgz -C /data .
```
Simpan file itu di tempat aman; isinya chat dan API key tanpa enkripsi.

**Di komputer sendiri** tetap bisa membangun dari kode lokal: `docker compose up -d --build`.

## Membuka ke internet: Cloudflare Tunnel + Cloudflare Access

Dengan cara ini tidak ada port yang dibuka di server atau router. Orang harus lolos **dua lapis**: login Cloudflare Access (misalnya kode yang dikirim ke email mereka), lalu login akun Absa AI.

Yang diperlukan: akun Cloudflare gratis dan domain yang sudah dikelola di Cloudflare.

**1. Buat tunnel**
1. Di dasbor Cloudflare, buka **Networking > Tunnels > Create a tunnel**. Beri nama, misalnya `absa-ai`.
2. Pilih **Docker**. Dari perintah yang muncul, salin **hanya** teks setelah `--token` (diawali `eyJ...`).
3. Tempel di file `.env` sebagai `TUNNEL_TOKEN=eyJ...`

**2. Arahkan alamat ke aplikasi**
1. Di tunnel itu, buka **Routes > Add route > Published application**.
2. Hostname: misalnya `chat` + domain Anda (hasilnya `chat.domainanda.com`).
3. Service URL: `http://absa-ai:3777` (nama container, bukan localhost).

**3. Pasang Cloudflare Access (lakukan sebelum membagikan alamatnya)**
1. Buka **Zero Trust > Access controls > Applications > Add an application > Self-hosted**.
2. Domain: sama persis dengan hostname di langkah 2.
3. Buat policy **Allow** dengan **Include > Emails**, isi email semua orang yang Anda beri akun. Metode login paling mudah: **One-time PIN** (kode lewat email).
4. Simpan. Lalu buka aplikasinya lagi dan salin **Application Audience (AUD) Tag** dari **Additional settings**.
5. Di `.env` isi:
   ```
   CF_ACCESS_TEAM_DOMAIN=namatim.cloudflareaccess.com
   CF_ACCESS_AUD=<AUD tag tadi>
   ```
   Nama tim terlihat di **Zero Trust > Settings**.

**4. Nyalakan**
```
docker compose --profile tunnel up -d
docker logs absa-ai          # harus tertulis "Cloudflare Access: aktif"
docker logs absa-ai-tunnel   # harus tertulis "Registered tunnel connection"
```

Kenapa `CF_ACCESS_*` perlu diisi walau Access sudah dipasang di dasbor: aplikasi ikut memeriksa token Access di setiap permintaan yang datang lewat Cloudflare. Kalau suatu saat aturan Access terhapus atau salah alamat, aplikasi tetap menolak orang yang belum lolos Access. Akses langsung dari server lewat `http://localhost:3777` tidak lewat Cloudflare, jadi tetap bisa dipakai.

Menambah orang baru nanti berarti dua langkah: tambahkan emailnya di policy Access, lalu buat akunnya di menu **Pengguna**. Mencabut akses juga dua langkah: hapus emailnya dari policy, lalu nonaktifkan atau hapus akunnya.

## Lain-lain

- Semua chat, data, dan API key ada di folder `data/` (di Docker: volume `absaai_data`), tersimpan tanpa enkripsi. Jangan bagikan atau unggah folder itu. Untuk cadangan, salin foldernya.
- Data dari versi lama (satu pemilik) otomatis dipindah ke akun admin bernama `admin` dengan kata sandi lama.
- Lupa kata sandi admin: tutup aplikasi, jalankan `node server.js --atur-ulang-sandi`, lalu buka alamat yang muncul. Di Docker:
  ```
  docker compose stop absa-ai
  docker compose run --rm --no-deps absa-ai node server.js --atur-ulang-sandi --lalu-keluar
  docker compose up -d
  docker logs absa-ai    # ambil kode pemasangan baru, lalu buka http://localhost:3777
  ```
- Menguji aplikasi: `npm test`
