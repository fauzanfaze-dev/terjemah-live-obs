# Terjemah Live OBS v1.4.0

Web app statis untuk GitHub Pages. Mode standar selalu dibuka pada **Indonesia → Inggris**. Operator bisa membalik arah, memilih pasangan Persia secara manual, atau mengaktifkan **Dual subtitle**.

## Update GitHub Pages

1. Ekstrak ZIP dan salin isi folder `terjemah-live-obs` ke root repository GitHub Pages. Ikut salin `.nojekyll` dan folder `vendor`. Commit dan push ke branch yang dipakai oleh Pages.
2. Kalau melakukan update dari v1.2.0 atau v1.3.0 di repo yang sama, bersihkan file build lama seperti folder `server/`, `enhanced.mjs`, `local-engine.mjs`, `Setup-Lokal.cmd`, dan `Jalankan-Terjemah.cmd` jika ada. Folder instalasi `.venv/` dan `models/` dari v1.3.0 hanya diperlukan untuk edisi lama. Jangan commit kunci atau folder model ke GitHub.
3. Buka URL GitHub Pages di Chrome desktop terbaru. Gunakan **Uji subtitle** untuk memeriksa tampilan, lalu klik **Mulai mikrofon**.
4. Untuk OBS, buka **Mode OBS** dan pilih jendela Chrome melalui **Window Capture**. Pilih **Chroma Key** untuk latar hijau atau biru, atau **Luma Key** untuk latar hitam. Tekan **Esc** untuk kembali ke panel operator.

Build ini memakai file statis. Deployment cukup menggunakan root repo GitHub Pages. Penggunaan aplikasi tidak memerlukan login, API key, server lokal, atau pemilihan paket layanan.

## Bahasa dan mode

| Pilihan | Cara kerja |
|---|---|
| Indonesia ↔ Inggris, satu terjemahan | Pengenal suara dan penerjemah bawaan Chrome. Mode ini tidak memuat model tambahan. |
| Indonesia atau Inggris → Persia | Pengenal suara Chrome dan penerjemah M2M100 yang berjalan di browser. |
| Persia → Indonesia atau Inggris | Whisper dan M2M100 berjalan di browser. |
| Dual subtitle | M2M100 menerjemahkan satu transkrip ke dua bahasa. Sumber dipilih manual. |

| Bahasa pembicara | Terjemahan atas | Terjemahan tengah | Transkrip bawah |
|---|---|---|---|
| Indonesia | Persia | Inggris | Indonesia |
| Inggris | Persia | Indonesia | Inggris |
| Persia | Inggris | Indonesia | Persia |

Teks Persia tampil dari kanan ke kiri. Matikan **Tampilkan teks asli** jika OBS hanya perlu menayangkan terjemahan. Saat dual subtitle aktif, bahasa sumber mengikuti pasangan yang dipilih dan dua bahasa tujuan mengikuti urutan pada tabel.

## Unduhan model dan fallback

- Model publik mulai diunduh saat fitur Persia atau dual subtitle dipakai. M2M100 memerlukan sekitar **632 MB**. Sumber suara Persia juga mengunduh Whisper base, sekitar **78 MB**. Chrome bisa memakai kembali cache model di profil yang sama jika penyimpanan browser masih tersedia.
- Audio Persia diproses oleh Whisper di browser. Terjemahan M2M100 diproses di browser. Pengenalan suara bawaan Chrome untuk sumber Indonesia atau Inggris tetap dapat menggunakan koneksi internet.
- Jika model tambahan gagal dimuat atau berhenti saat siaran, aplikasi kembali ke **Indonesia → Inggris** dan overlay OBS tetap terbuka. Bila paket standar Chrome perlu disiapkan untuk pertama kali, operator mungkin perlu menekan **Mulai mikrofon** sekali setelah paket tersedia.
- Model browser menggunakan CPU lewat WebAssembly. Uji jeda dan beban pada komputer siaran bersama OBS. Mode standar tetap tersedia untuk komputer yang belum kuat memproses model tambahan.

Model publik yang digunakan adalah [Xenova/m2m100_418M](https://huggingface.co/Xenova/m2m100_418M) dan [Xenova/whisper-base](https://huggingface.co/Xenova/whisper-base). Runtime statis dibundel di `vendor/`.
