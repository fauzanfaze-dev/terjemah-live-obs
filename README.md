# Terjemah Live — Subtitle OBS v1.2.0

Aplikasi subtitle langsung untuk Indonesia, Inggris, dan Persia. Operator dapat merender satu terjemahan atau dua terjemahan sekaligus untuk OBS.

## Mulai cepat

1. Buka aplikasi lewat HTTPS di Chrome desktop terbaru, atau lewat server lokal sesuai petunjuk di bawah.
2. Klik **Uji subtitle** untuk memeriksa tampilan. Contoh subtitle dapat dipakai sebelum Azure disiapkan.
3. Klik **Mulai mikrofon** dan izinkan mikrofon bila diminta. Pilihan awal setiap buka adalah **Indonesia → Inggris**, memakai pengenal suara dan penerjemah Chrome.
4. Jika Chrome perlu mengunduh paket bahasa, tunggu sampai indikator siap. Pengenalan suara bawaan Chrome dapat membutuhkan internet.

**Pasangan bahasa** menyediakan semua arah antara Indonesia, Inggris, dan Persia. **Auto Detect** dan **Dual subtitle** ada di **Mode lanjutan** dan dapat digunakan sendiri-sendiri atau bersamaan. Dalam Auto Detect, pasangan manual tetap menentukan target utama saat menampilkan satu terjemahan. Jika target itu sama dengan bahasa yang terdeteksi, aplikasi memakai bahasa satunya pada pasangan tersebut. Klik salah satu arah manual untuk mengunci kembali bahasa pembicara.

| Bahasa sumber | Terjemahan atas | Terjemahan tengah | Transkrip di bawah |
|---|---|---|---|
| Indonesia | Persia | Inggris | Indonesia |
| Inggris | Persia | Indonesia | Inggris |
| Persia | Inggris | Indonesia | Persia |

Teks Persia menggunakan arah kanan ke kiri. Matikan **Tampilkan teks asli** untuk menyembunyikan transkrip. **Maksimum baris** berlaku pada masing-masing terjemahan.

### Input audio dan akurasi

- Buka **Input audio**, klik **Uji mikrofon**, lalu pilih sumber bila ada beberapa perangkat. Lihat level sambil berbicara dan hindari level yang terus menyentuh batas atas. Untuk acara, pilih jalur suara pembicara dari mixer atau audio interface jika tersedia.
- Pada Chrome desktop modern, pengenal standar dapat memakai jalur audio terpilih. Chrome versi lama memakai perangkat default browser. Meter aktif selama pengujian atau saat aplikasi menangkap stream untuk sumber terpilih maupun Azure Speech. Jalur default Chrome dapat dimulai langsung tanpa membuka stream meter.
- Untuk memakai **Istilah acara**, pilih sumber manual Indonesia atau Inggris dan aktifkan **Pengenal suara Azure**. Masukkan nama atau istilah, satu per baris. Perubahan istilah dibaca saat sesi mulai.
- Hasil tampil setelah satu potongan transkrip final. Setiap terjemahan dihitung dari potongan yang sama agar teks pada overlay tetap selaras.

## Menyiapkan mode Persia dan fitur lanjutan

| Fitur | Kebutuhan Azure |
|---|---|
| Indonesia ↔ Inggris standar | Bebas konfigurasi Azure |
| Indonesia atau Inggris → Persia | Translator |
| Persia → Indonesia atau Inggris | Speech dan Translator |
| Dual subtitle dengan sumber Indonesia atau Inggris | Translator |
| Dual subtitle dengan sumber Persia, atau Auto Detect | Speech dan Translator |
| Pengenal suara Azure untuk Indonesia atau Inggris | Speech, dan Translator jika pasangan atau mode memerlukannya |

Gunakan Node.js 22 atau lebih baru. Server menggunakan modul bawaan Node. Untuk langkah berikut, buka PowerShell di folder berisi `index.html`.

```powershell
Copy-Item server/.env.example server/.env
notepad server/.env
node --env-file-if-exists=server/.env server/server.mjs
```

1. Isi kunci Translator pada `AZURE_TRANSLATOR_KEY`. Isi `AZURE_TRANSLATOR_REGION` jika diperlukan oleh resource yang digunakan.
2. Untuk pengenal suara Azure, isi `AZURE_SPEECH_KEY` dan `AZURE_SPEECH_REGION` dari resource Speech. Gunakan kode region seperti `southeastasia`, mengikuti region resource milikmu.
3. Buka **http://localhost:8787** di Chrome. Jika mengisi `OPERATOR_CODE`, masukkan kode yang sama di **Mode lanjutan**. Kode operator disimpan selama halaman terbuka.
4. Pilih pasangan atau opsi yang ingin dipakai, lalu klik **Mulai mikrofon**. Azure Speech memuat SDK browser saat diperlukan dan memproses audio melalui Azure. Azure Translator menerima potongan transkrip dan mengembalikan teks terjemahan.

Saat layanan tambahan gagal, aplikasi otomatis kembali ke **Indonesia → Inggris** dan mempertahankan tampilan OBS. Jika paket Chrome standar baru pertama kali diperlukan dan Chrome meminta interaksi ulang, klik **Mulai mikrofon** di panel operator. Saat pembicara masih memakai Persia, status operator menunjukkan bahwa mode standar kini mendengar Indonesia.

### GitHub Pages dan server

Untuk memperbarui GitHub Pages, salin isi build ke root repository lalu commit dan push ke branch Pages. Mode standar, PWA, dan pratinjau tetap bisa dipakai di Pages. Fitur Persia dan opsi yang memakai Azure dijalankan dari alamat server Node, karena aplikasi menghubungi API di origin yang sama.

Server lokal berjalan di loopback secara default. Jika ingin membuka server melalui reverse proxy, arahkan seluruh situs dan rute `/api/` ke server Node pada satu origin HTTPS. Isi `OPERATOR_CODE` dengan kode acak minimal 16 karakter, dan jangan masukkan `server/.env` ke repository. Hanya file publik yang ada di daftar aset server yang disajikan melalui HTTP. API membutuhkan kode operator jika kode dikonfigurasi. Kunci Azure disimpan sebagai konfigurasi server.

## OBS dan PWA

1. Pada Terjemah Live, siapkan bahasa dan klik **Buka Mode OBS**.
2. Di OBS, gunakan **Window Capture** untuk jendela Chrome atau jendela PWA Terjemah Live.
3. Pilih **Chroma Key** untuk latar hijau atau biru, atau **Luma Key** untuk latar hitam. Lalu atur ukuran dan posisi source.
4. Tekan **Esc** untuk kembali ke panel operator. **Spasi** membalik pasangan manual, **S** memulai atau menghentikan mikrofon, dan **O** membuka atau menutup Mode OBS.

Pilih **Pasang aplikasi** di Chrome untuk membuka Terjemah Live sebagai PWA. Di iPhone, pemasangan pratinjau tersedia lewat menu **Bagikan → Tambahkan ke Layar Utama**. Aset tampilan disimpan untuk pemakaian offline. Untuk siaran live, gunakan Chrome desktop dan pastikan koneksi layanan yang dipakai tersedia.
