# Ceria · Cerita Rasa

Web operasional Pie Susu Ceria. React + TypeScript + Vite, Supabase PostgreSQL/Auth, deployment Vercel. Tampilan responsif berbahasa Indonesia tanpa akses demo di halaman login.

## Mulai

Baca [SETUP.md](SETUP.md) untuk migrasi Supabase, pembuatan akun owner/salesman, environment, dan deployment Vercel.

```sh
npm ci
npm run dev
npm test
npm run build
```

## Sudah diimplementasikan

- Login email/password, role owner/salesman; tanpa signup publik di aplikasi.
- Retail milik pembuat atau penugasan owner, banyak salesman per toko, pencabutan akses dan RLS pada database.
- Produk, batch, HPP terbatas owner; stok gudang, transit, salesman, toko, karantina.
- Pengiriman gudang dan konfirmasi penerimaan salesman.
- Saldo awal stok/piutang toko yang belum bertransaksi.
- Hitung fisik per lot, retur, penjualan dari selisih, tambahan titipan, pembayaran sebagian; finalisasi atomik dan idempotent.
- Pembayaran tunai dan transfer menunggu konfirmasi owner; alokasi tagihan tertua, penolakan kelebihan bayar.
- Setoran sebagian dengan tanggungan kas tetap benar.
- Rute manual berurutan saat dibuat, penugasan, status stop, navigasi Maps dari detail toko.
- Dashboard, CSV penjualan/piutang, cetak browser, audit log.
- Manifest web app dan ikon; aplikasi online, belum cache offline/service worker.
- Pengujian nyata SQL/RLS memakai PGlite dan workflow GitHub Actions.

## Batas versi development ini

Ini implementasi awal siklus operasional, bukan seluruh backlog PLAN.md. Fitur berikut belum tersedia: harga khusus per toko, koreksi/reversal transaksi uang final, nota kredit, saldo awal kas salesman, reminder otomatis, backup scheduler, dan offline draft persisten. Jangan mengedit saldo final langsung untuk mengakali fitur koreksi yang belum ada.

Riwayat saat ini dimuat bertahap dalam batch API 500 baris lalu ditampilkan di klien; cocok untuk development/dataset kecil. Pagination server pada layar, filter tanggal laporan dan agregasi dashboard diperlukan sebelum volume besar. Tanggal operasional memakai WIB. Stok yang kedaluwarsa tidak boleh dititipkan atau dipulihkan menjadi stok jual.

Tidak ada kunci sesi kunjungan panjang; konflik dijaga oleh lock transaksi dan versi saldo, sehingga draft kunjungan kedua yang basi ditolak. Penjualan per hari berarti tanggal dilaporkan, bukan tanggal transaksi kasir retail. Retur baru dari toko dicatat sebagai barang yang dibawa salesman, terpisah antara retur baik dan rusak. Setelah owner menerima barang pulang, retur masuk pemeriksaan; sisa bawaan yang diterima layak jual dapat kembali ke gudang. HPP tidak pernah dikirim ke akun salesman.

## Struktur

- `src/App.tsx`: navigasi, halaman dan akses Supabase.
- `src/forms.tsx`: form kunjungan, ringkasan dan penyusun rute.
- `src/lib.ts`: client, format, validasi hitung dan ekspor.
- `supabase/migrations`: skema, RLS, RPC atomik.
- `tests/database.test.ts`: aturan akses dan rekonsiliasi stok/kas.
- `vercel.json`: konfigurasi deployment SPA.

## Keamanan

Frontend hanya memuat URL dan publishable key. Semua tabel memakai RLS dan direct write diblokir; mutasi melalui RPC berotorisasi. Hak owner tidak berasal dari metadata yang bisa diedit pengguna. Koreksi saldo gudang/toko tersedia untuk owner. Bawaan salesman diselesaikan lewat serah-terima dan rekonsiliasi agar laporan harian tidak berubah diam-diam. Jangan mengirim kredensial privat ke Git.


## Pembaruan operasional

- Default rute Senin–Minggu per salesman, drag handle mendukung sentuh/mouse dan keyboard, tombol naik/turun sebagai alternatif. Owner dapat melihat rute seluruh salesman lewat filter.
- Target per toko/produk; rekomendasi pengiriman dihitung dari rute hari terpilih, kekurangan setiap toko, stok bawaan, dan transit. Target hilang ditandai; pengiriman kurang tetap diterima.
- Laporan awal/akhir kerja per lot dengan selisih fisik, arus masuk/keluar selama sesi, dan CSV ringkas.
- Tambahan stok gudang dengan alasan serta pengiriman/penerimaan tetap memakai jurnal atomik.
- Akun salesman dibuat owner melalui endpoint server Vercel. Membutuhkan secret Supabase server pada environment; public key tidak cukup. Lihat SETUP.md untuk migrasi 002 dan aktivasi endpoint.

Rute mingguan baru tidak menghapus rute bertanggal lama. Template default tidak menyimpan status selesai lintas minggu; transaksi kunjungan tetap memiliki tanggal aktual. Perubahan template memakai versi untuk menolak penyimpanan dari layar basi.


## Toko baru dan titipan pertama

Membuat toko menghasilkan identitas toko dan penugasan pembuat, tanpa stok atau penjualan. Setelah tersimpan, detail toko menawarkan Titip stok pertama. Pengiriman tersebut memindahkan stok bawaan ke lokasi toko dengan batch dan harga tetap terlacak, mencatat kunjungan bernilai nol, dan tidak membuat tagihan. Penjualan baru muncul dari selisih hitung pada kunjungan berikutnya. Saldo awal migrasi hanya untuk membawa catatan historis ke aplikasi, bukan untuk menyerahkan barang baru.


## Pembaruan foto toko dan peran

Foto toko privat, GPS saat diminta, pin koordinat interaktif Leaflet/OpenStreetMap, serta editor toko tersedia setelah migrasi 003. Migrasi 004 menyediakan manajemen master dan koreksi stok owner. Halaman salesman dipisah menjadi alur kerja harian. Refresh token tidak lagi mengosongkan profil, dan akun tanpa profil tidak diasumsikan salesman. Lihat SETUP.md untuk batas fitur dan urutan migrasi. Semua kode di src dibaca/ditulis UTF-8.

## Alur barang setelah migrasi 009

Owner **Kirim barang** → salesman **Terima & mulai kerja** → **Kunjungi toko** → **Buat laporan pulang** → owner **Periksa & terima**. Menitipkan barang bukan penjualan. Retur baik, retur rusak, dan sisa bawaan tetap terpisah selama dibawa salesman. Laporan pulang yang dikirim menghentikan kunjungan baru; sesi selesai setelah owner menerima dan menyelesaikan selisih. Penerimaan uang tetap terpisah dari penerimaan barang.

Pengiriman, sesi kerja, kunjungan, dan pergerakan barang dihubungkan dengan ID; laporan baru tidak menyimpulkan hubungan dari rentang waktu saja. Data `work_days` dan karantina lama tetap dipertahankan sebagai riwayat. Lihat langkah aktivasi dan uji penerimaan di SETUP.md.

## Tampilan operasional

Halaman Toko retail owner memakai tabel dengan pencarian, filter status/salesman, urutan nama/piutang/stok/kunjungan, dan 25 toko per halaman. Detail, edit, dan hapus berada pada setiap baris; aturan penghapusan data bersejarah tetap berlaku. Foto dan peta tersedia di detail toko.

Stok ideal toko adalah patokan perencanaan isi ulang per produk, terpisah dari titipan nyata. Nilai belum diatur berbeda dengan 0; mengubah stok ideal tidak memindahkan barang. Titip stok pertama tetap mencatat perpindahan fisik.

Sales membuka **Barang & Uang** untuk memeriksa barang, kas, dan piutang. Saat pulang, sales mengisi hitungan fisik dan nilai setoran lalu memeriksa laporan sebelum mengirimnya. Draf hitungan bertahan saat data disegarkan. Perubahan saldo memerlukan pemeriksaan ulang. Untuk instalasi yang sudah menggunakan migrasi 012, jalankan [pembaruan 013–015](supabase/updates/Ceria_013-015.sql) di SQL Editor.

## Retur usaha Ceria

Retur adalah titipan sebelumnya yang tidak laku dan diambil kembali dari toko. UI hanya mempunyai satu kategori Retur. Sisa bawaan baru adalah barang dari gudang yang belum dititipkan, terpisah dari retur. Penyimpanan historis dua lokasi retur tetap dibaca dan dijumlahkan; transaksi baru memakai jalur retur untuk pemeriksaan owner. Data historis kerusakan tidak dihapus atau diubah menjadi barang layak jual.
