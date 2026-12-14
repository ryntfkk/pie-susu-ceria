# Setup Supabase dan Vercel

Project Supabase: Pie Susu Ceria (`pyszybkljoztyjrhrxlb`). Repository: https://github.com/ryntfkk/pie-susu-ceria

## 1. Pasang database

Buka Supabase project → SQL Editor → New query. Salin seluruh `supabase/migrations/202611290001_initial.sql` lalu Run satu kali pada database baru. File ini membuat tabel, RLS, dan fungsi transaksi. Tidak berisi password. Jangan mengulang migrasi awal pada database yang sudah berisi tabel aplikasi.

Di Authentication → Providers → Email, matikan pendaftaran publik (Allow new users to sign up). Akun aplikasi dikelola owner. Tidak ada pembuatan role dari metadata signup.

## 2. Buat akun owner

Authentication → Users → Add user → Create new user. Isi email dan password login aplikasi Anda sendiri, lalu salin User UID. Password login ini terpisah dari password database.

Jalankan di SQL Editor, ganti placeholder UID dan nama:

```sql
insert into public.profiles (id,name,role)
values ('GANTI_DENGAN_USER_UID', 'Nama Owner', 'owner');
```

Untuk salesman, buat user Authentication dengan cara sama lalu:

```sql
insert into public.profiles (id,name,role)
values ('GANTI_DENGAN_USER_UID_SALESMAN', 'Nama Salesman', 'salesman');
```

Owner masuk aplikasi → Toko retail → buka toko → Atur salesman. Satu toko boleh memiliki beberapa salesman. Toko yang dibuat salesman otomatis ditugaskan kepadanya. Pencabutan akses hanya owner. Untuk menonaktifkan akun sebelum UI pengelolaan akun tersedia:

```sql
update public.profiles set active = false where id = 'GANTI_DENGAN_USER_UID';
```

## 3. Deploy Vercel Hobby

1. Vercel → Add New → Project → Import repository `ryntfkk/pie-susu-ceria`.
2. Application Preset: **Vite**. Root Directory: **./**.
3. Build Command: **npm run build**. Output Directory: **dist**. Install Command: **npm ci**. Node.js: **22.x** (atau 24.x).
4. Environment Variables:

| Nama | Nilai |
| --- | --- |
| `VITE_SUPABASE_URL` | `https://pyszybkljoztyjrhrxlb.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Publishable key dari Supabase → Settings → API Keys |

5. Klik Deploy. `vercel.json` sudah mengatur build dan fallback SPA.
6. Setelah mendapat URL, Supabase → Authentication → URL Configuration → Site URL: URL deployment Vercel Anda. Tambahkan URL redirect yang benar jika nantinya menggunakan recovery/invite.
7. Login memakai akun owner yang dibuat pada langkah 2. Jangan gunakan password database untuk login aplikasi.
8. Jika environment diubah setelah deploy, lakukan Redeploy. Preview untuk testing harus memakai project Supabase pengujian terpisah sebelum memakai data riil.

Publishable key memang untuk frontend dan bukan password database. Jangan pernah menaruh password database, service_role key, atau secret key pada environment `VITE_*`, repository, atau browser. Berkas `.env.local` diabaikan Git.

## 4. Jalankan lokal

```sh
npm ci
# Salin .env.example menjadi .env.local dan isi publishable key.
npm run dev
```

```sh
npm test
npm run build
```

## 5. Uji alur sebelum data riil

Buat produk → batch → kirim stok ke salesman → salesman konfirmasi diterima → tambah toko → kunjungan pertama untuk titip → kunjungan berikutnya hitung fisik, retur, titipan, bayar → ajukan setoran → owner terima. Uji dengan dua salesman dan satu toko bersama. Akun lain harus tidak melihat toko tersebut.

Database diuji menggunakan PostgreSQL WASM lokal (PGlite), dengan mock `auth.uid()` dan role authenticated. Ini tidak menggantikan uji di Supabase hosted. Tidak ada seed data contoh otomatis di database dan akses demo dari halaman login sudah dihapus.

## 6. Backup dan batas development

Sebelum data usaha riil, atur backup database terjadwal di penyimpanan privat dan uji restore. Free tier tidak mencakup backup otomatis; CSV laporan bukan backup. Prosedur scheduler dan penyimpanan backup belum dipasang oleh kode ini.

Database password yang pernah dibagikan di chat sebaiknya diganti lewat Dashboard Supabase; password tersebut tidak tersimpan dalam proyek ini. Hosting development ditetapkan Vercel Hobby. Saat berubah menjadi penggunaan komersial, sesuaikan paket dengan ketentuan Vercel.


## Pembaruan rute mingguan, laporan stok, dan pembuatan salesman

1. Jika belum ada tabel aplikasi, jalankan migrasi `202611290001_initial.sql` terlebih dahulu. Jika tabel sudah ada, jangan mengulang migrasi awal.
2. Jalankan seluruh `supabase/migrations/202611290002_weekly_routes.sql` sekali di SQL Editor. Migrasi ini menambah tabel baru tanpa menghapus transaksi lama. Rute lama bertanggal tetap tersimpan; susun rute mingguan dari menu Rute kunjungan.
3. Untuk tombol Tambah salesman, Vercel → project → Settings → Environment Variables: tambahkan `SUPABASE_SERVICE_ROLE_KEY` dengan secret key server atau legacy `service_role` dari project Supabase yang sama. Nama variabel tetap `SUPABASE_SERVICE_ROLE_KEY`, termasuk jika nilainya berupa `sb_secret_...`. Jangan gunakan awalan VITE untuk secret ini. Tambahkan `SUPABASE_URL=https://pyszybkljoztyjrhrxlb.supabase.co` (opsional jika VITE_SUPABASE_URL sudah tersedia di server).
4. Aktifkan secret hanya pada environment Production yang memakai database ini; Preview harus memakai project/secret pengujian sendiri. Redeploy sesudah mengubah environment.
5. Owner → Pengaturan → Tambah salesman → nama, email, password awal. Endpoint memeriksa owner aktif dan selalu membuat role salesman. Form tidak menyimpan password ke database aplikasi atau audit. Berikan kredensial kepada salesman secara pribadi.
6. Owner menugaskan toko; salesman mengatur rute Senin–Minggu. Owner dapat memilih salesman dan hari untuk memeriksa atau memperbarui rutenya.
7. Pada detail toko, isi Target stok tiap produk. Nilai 0 berarti produk tidak dititipkan; target yang belum diisi ditandai sebagai data belum lengkap.
8. Stok & produksi → pilih salesman + hari → periksa kebutuhan → kirim stok sesuai jumlah nyata. Pengiriman kurang tetap boleh. Gudang langsung berkurang, barang masuk transit, kemudian stok salesman bertambah setelah konfirmasi penerimaan.
9. Salesman konfirmasi barang diterima, catat stok awal bekerja, lalu catat sisa fisik saat selesai. Owner melihat laporan pada filter salesman yang sama. Selisih fisik memerlukan catatan dan tidak mengubah stok otomatis. Produk bisa ditambah melalui Tambah produk; stok gudang melalui Catat produksi (batch baru) atau Tambah stok gudang (batch yang sudah ada).

Tanggal kerja memakai WIB (Asia/Jakarta) secara konsisten di server dan UI. Jika operasional memakai zona lain, sesuaikan konfigurasi tanggal sebelum digunakan lintas zona. Laporan ringkas menjumlahkan pcs seluruh produk; snapshot hitung tersimpan per lot. Barang kedaluwarsa tidak dihitung sebagai stok layak untuk rekomendasi pengiriman. Stok toko adalah hitung terakhir, sehingga angka kebutuhan merupakan perkiraan, bukan ramalan penjualan real-time.

Endpoint `/api/salespeople` berjalan di Vercel Functions. `npm run dev` Vite saja tidak menjalankan endpoint server ini. Uji pembuatan akun di deployment Vercel development atau Vercel CLI dengan environment pengujian.


## Pembaruan foto, peta, sesi, dan pengelolaan owner

Jalankan berurutan pada SQL Editor, sekali per file:

1. `supabase/migrations/202611290003_store_location_photos.sql`
2. `supabase/migrations/202611290004_owner_management.sql`

Jangan mengulang migrasi 001/002 yang sudah terpasang. Migrasi 003 menambah latitude, longitude, versi detail, path foto dan bucket privat `store-photos` beserta kebijakan akses. Foto hanya dapat dibaca owner atau salesman yang masih ditugaskan; tautan sementara berlaku 120 detik. Foto maksimal 1 MB JPEG setelah diproses dari JPG/PNG/WebP maksimal 10 MB. Pemrosesan canvas mengecilkan sisi terpanjang menjadi 1280 px serta tidak menyalin EXIF. Foto yang diganti tetap tersimpan sebagai versi lama untuk pemulihan; buat kebijakan retensi sebelum volume besar. Upload dan metadata adalah dua langkah; jika foto gagal, form memberitahu data toko sudah tersimpan dan tombol Simpan dapat dicoba kembali tanpa membuat duplikat.

Lokasi toko wajib dipilih pada pembuatan/edit. GPS hanya diminta setelah pengguna menekan Gunakan lokasi saya dan memberi izin browser. Geolocation membutuhkan HTTPS (deployment Vercel) atau localhost. Saat ditolak/gagal, pilih titik pada peta atau isi latitude/longitude. Lokasi perangkat adalah usulan titik, periksa posisi/akurasi sebelum menyimpan. Data toko lama tetap ada dan dapat dilengkapi foto/koordinat. Kolom area dan maps_url lama tidak dihapus secara destruktif, tetapi sudah tidak digunakan UI.

Peta menggunakan Leaflet 1.9.4 dan tile OpenStreetMap dengan attribution terlihat, referer standar browser, caching HTTP normal, tanpa prefetch/offline tile. Tidak perlu API key peta. Server tile publik bersifat best-effort dan mengikuti https://operations.osmfoundation.org/policies/tiles/; bukan kuota tak terbatas/SLA. `VITE_MAP_TILE_URL` opsional dapat mengganti endpoint compatible; sesuaikan attribution jika mengganti penyedia. Koordinat viewport dikirim ke layanan tile ketika peta ditampilkan; foto dan identitas toko tidak dikirim ke layanan peta.

Owner → Pengaturan → Kelola data usaha: edit nama/harga/status produk, nama/status akun, status toko, hapus master toko/produk yang belum dipakai, dan koreksi stok beralasan. Detail toko → Edit foto/lokasi untuk mengubah nama, alamat, PIC, catatan, koordinat dan foto. Penghapusan master dengan histori ditolak; gunakan nonaktif. Harga baru tidak menimpa harga lot titipan lama. Koreksi uang/nota kredit/reversal transaksi final belum tersedia; jangan menghapus jurnal langsung. Akun Authentication tidak dihapus dari menu ini, hanya dinonaktifkan aksesnya.

Halaman salesman kini Hari ini / Toko saya / Barang & Uang / Rute mingguan. Tidak ada demo dari halaman login. Refresh token dengan identitas sama mempertahankan profil; pindah akun/logout membuang data dan layar terpilih. Akses tanpa profil aktif berhenti di layar verifikasi, tidak memakai role salesman sebagai default. Refresh saat kembali ke tab memuat ulang izin; database tetap memeriksa akses pada setiap operasi.

## Pembaruan form toko di HP

Setelah migrasi 003 dan 004, jalankan `supabase/migrations/202611290005_optional_store_details.sql` di Supabase SQL Editor. Migrasi ini memperbarui fungsi simpan: hanya nama toko dan koordinat yang wajib. Alamat, WhatsApp PIC, catatan dan foto boleh kosong, termasuk saat membuat toko baru. Data lama, penugasan, pemeriksaan akses dan pemeriksaan versi tetap dipertahankan. Tanpa migrasi 005, database lama masih menolak alamat kosong walaupun form sudah diperbarui.

Form mobile menggunakan satu area scroll, dengan halaman belakang terkunci dan tombol simpan beserta pesan validasi tetap terlihat saat menggulir form. Peta tidak menangkap gerakan scroll secara default; tekan **Atur titik di peta**, pilih/geser pin, lalu **Selesai atur titik**. Detail opsional dapat dibuka jika diperlukan. Foto yang tidak valid bisa dihapus dari pilihan agar toko tetap dapat disimpan tanpa foto.

## Stok sederhana dan HPP manual

Jalankan `supabase/migrations/202611290007_simple_inventory.sql` setelah migrasi 001–005. Migrasi 006 resep tidak diperlukan; bila sudah dijalankan, data resep disimpan sebagai arsip dan akses fungsi editnya dinonaktifkan. Menu resep dan produksi dihapus.

Owner menambah produk dengan nama, harga jual, dan HPP manual per pcs. Untuk produk lama, isi HPP melalui Pengaturan → Kelola data usaha → Produk → Edit. Stok masuk memakai HPP produk saat transaksi dicatat, sehingga perubahan HPP produk tidak mengubah catatan lama. HPP hanya dapat dibaca owner. Tidak ada impor HPP otomatis dari resep lama.

Menu Stok masuk & keluar → Stok masuk: pilih produk, jumlah, tanggal masuk dan kedaluwarsa. Nomor penerimaan dibuat otomatis; sistem tetap menyimpan lot untuk tanggal kedaluwarsa dan perpindahan stok. Pengiriman ke salesman, titipan toko, retur, kunjungan, dan laporan tetap berjalan seperti sebelumnya.

## Form toko: foto wajib

Foto berada di paling atas form dan wajib dipilih untuk toko baru. Foto lama tetap memenuhi syarat saat edit. Nama dan koordinat juga wajib; alamat, WhatsApp dan catatan tetap opsional tetapi seluruh kolom langsung terlihat tanpa bagian tersembunyi. Perubahan ini tidak memerlukan migrasi SQL baru.

## Pengelolaan langsung pada halaman data

Jalankan migrasi `202611290008_contextual_management.sql` sesudah 007. Owner mengelola toko langsung dari Toko retail → pilih toko → Kelola toko (Edit, Aktifkan/Nonaktifkan, Hapus). Produk memiliki halaman sendiri untuk tambah, edit harga/HPP/status, dan hapus produk belum terpakai. Halaman Salesman menyediakan tambah akun, edit nama/status; akun bersejarah dinonaktifkan agar transaksi tetap dapat ditelusuri. Koreksi stok berada di halaman Stok masuk & keluar.

Foto tidak lagi menghalangi penghapusan toko yang belum memiliki riwayat/rute/stok. Objek foto lama tetap tersimpan privat sesuai kebijakan retensi; setelah toko dihapus foto hanya dapat diakses owner, bukan salesman. Hapus produk yang belum digunakan juga membersihkan HPP dan arsip resepnya. Migrasi tidak menghapus data secara otomatis.

## Alur serah-terima stok dan laporan pulang (009)

Jalankan `supabase/migrations/202611290009_stock_workflow.sql` sekali setelah migrasi 008, lalu muat ulang aplikasi. Sebelum migrasi 009 tersedia, aplikasi menampilkan petunjuk aktivasi dan belum membuka serah-terima baru.

1. Owner → **Stok & serah terima**: pilih salesman dan rute hari, periksa perkiraan kebutuhan, lalu kirim jumlah nyata. Gudang berkurang dan barang berstatus menunggu diterima. Jika salah kirim/jumlah belum disepakati, owner membatalkan pengiriman yang belum diterima dan membuat ulang dengan jumlah benar.
2. Di **Barang & Uang**, salesman memeriksa barang terhadap daftar pengiriman. **Terima & mulai kerja** hanya setelah jumlah sesuai. Penerimaan pertama menjadi stok awal otomatis; tambahan penerimaan selama bekerja tercatat terpisah. Mulai tanpa pengiriman tersedia untuk kunjungan penagihan atau saldo bawaan lama.
3. Pada kunjungan: hitung stok toko sebelum menambah titipan; catat retur baik/rusak, tambahan titipan, dan pembayaran. Retur tetap menjadi barang yang dibawa salesman. Stok dari pengiriman baru tidak dihitung penjualan ketika dititipkan.
4. **Buat laporan pulang**: hitung sisa bawaan, retur baik toko, dan retur rusak. Jumlah fisik mencakup barang rusak; kolom rusak hanya bagian dari jumlah fisik, bukan tambahan. Catat alasan bila berbeda dari buku. Setelah laporan dikirim, kunjungan baru menunggu owner menyelesaikan penerimaan.
5. Owner memeriksa jumlah yang benar-benar diterima dan jumlah sisa bawaan yang masih layak dikembalikan ke gudang. Retur baik masuk pemeriksaan. Barang yang sudah dinyatakan rusak masuk lokasi afkir terpisah dan tidak dapat dipulihkan menjadi stok jual. Selisih terhadap buku atau pernyataan salesman wajib diberi alasan dan dicatat sebagai koreksi terpisah, tidak sebagai penjualan. Jumlah rusak/tidak layak tidak otomatis kembali ke stok jual.
6. Penjualan, titipan, barang pulang, dan kas ditampilkan terpisah. Setoran tunai tetap diajukan dan dikonfirmasi melalui **Piutang & setoran**; menutup laporan barang tidak otomatis melunasi setoran uang.

Saldo transit lama dibungkus sebagai pengiriman menunggu penerimaan, tanpa menambah/mengurangi jumlahnya. Saldo bawaan lama masuk snapshot awal ketika salesman memulai sesi baru. Laporan `work_days` lama tetap tersimpan. Karantina lama tidak dibagikan ulang ke salesman karena catatan historis tidak cukup untuk menentukan pemegangnya.

Uji penerimaan sebelum memakai alur baru: serahkan 100 pcs, salesman terima, titipkan 80, tarik retur baik 8 dan rusak 2 dari stok toko lama. Penutupan harus menunjukkan 20 sisa bawaan + 8 retur baik + 2 rusak = 30 barang pulang, tanpa menganggap 80 titipan sebagai penjualan. Konfirmasi owner hanya mengembalikan 20 sisa layak jual ke gudang; 8 retur baik masuk pemeriksaan dan 2 rusak masuk afkir terpisah. Ulangi klik/simpan dengan request yang sama untuk memastikan tidak ada stok ganda. Uji pula selisih fisik dan pembatalan pengiriman sebelum diterima.

Temuan barang pada lot yang saldonya nol dapat dimasukkan lewat **Ada barang lain yang ditemukan?** dalam laporan pulang. Alasan wajib; owner menerima dan membukukan selisih secara terpisah. Barang lain yang tidak pernah menjadi lot bawaan tidak boleh ditambahkan sebagai temuan tanpa identifikasi owner. Akun salesman yang masih membawa barang, memiliki laporan/pengiriman tertunda atau kas belum diselesaikan tidak bisa dinonaktifkan.

## Tampilan toko dan laporan pulang terbaru

Tidak ada migrasi SQL tambahan setelah 009. Muat ulang web untuk memakai halaman baru. Owner membuka Toko retail sebagai tabel, lalu memakai Detail/Edit/Hapus pada baris toko. Stok ideal toko di detail adalah rencana kiriman per produk, bukan transaksi titipan; ideal 30 dan sisa layak 10 menghasilkan perkiraan tambahan 20.

Sales membuka **Barang & Uang** untuk menerima kiriman. Saat selesai bekerja, tekan **Lapor pulang**, hitung sisa barang dan retur, lalu cocokkan uang yang diserahkan. Tekan **Periksa hitungan** kemudian **Kirim laporan barang & uang**. Angka fisik perlu diisi sendiri. Tab **Riwayat** memuat laporan dan setoran.

## Penghapusan sistem kedaluwarsa (010)

Jalankan `supabase/migrations/202611300010_remove_expiry.sql` sekali setelah 009, kemudian refresh web. Tanggal kedaluwarsa tidak diisi untuk stok baru dan tidak lagi membatasi pengiriman, titipan, atau penerimaan stok. Tanggal lama tetap tersimpan sebagai arsip tanpa digunakan dalam aplikasi. Riwayat transaksi, stok, piutang, dan retur tidak dihapus. Migrasi wajib agar form stok masuk baru diterima backend. Retur adalah titipan sebelumnya yang tidak laku; barang baru yang belum dititipkan tetap terpisah.

## Tombol Kembali

Halaman operasional memakai tombol Kembali di kiri atas. Detail toko kembali ke daftar; halaman utama kembali ke beranda. Beranda tidak memiliki halaman induk sehingga tombol dinonaktifkan. Dialog memakai tombol yang sama pada header. Ringkasan transaksi/laporan kembali ke tahap pengisian dengan draft tetap ada; form edit inline ditutup tanpa menyimpan. Tombol tidak aktif selama penyimpanan. Rute yang belum disimpan meminta konfirmasi sebelum ditinggalkan.

## Alamat otomatis dari koordinat

## Audit MVP dan transaksi owner — 1 Desember 2026

Menu owner **Transaksi kunjungan** menampilkan semua kunjungan, termasuk titipan tanpa penjualan. Peta menampilkan semua toko berkoordinat, tidak terbatas pada filter transaksi. Filter tanggal, pencatat, nama toko dan status tagihan, detail per kunjungan, serta CSV tersedia. Saldo invoice adalah saldo saat ini; pembayaran saat kunjungan tidak disamakan dengan penjualan karena dapat mencakup utang lainnya. Arsip yang tidak cukup lengkap diberi status tidak tersedia. Tidak ada migrasi baru untuk pembaruan ini; prasyarat database tetap 001–010.

Alur MVP: owner membuat produk dengan harga dan HPP manual → mencatat stok gudang → memilih sales dan jumlah lalu Kirim → sales mencocokkan barang dan menekan Terima & mulai kerja → titip pertama tanpa tagihan → kunjungan berikutnya menghitung sisa, menarik seluruh sisa sebagai retur, menagih hanya yang terjual, dan mengisi ulang → sales menghitung barang pulang → owner menerima dan memeriksa → setoran kas dikonfirmasi terpisah. Tanpa kiriman, Mulai kerja cukup satu tindakan. Pemeriksaan fisik pulang tidak dihapus.

Regresi enam sesi bergantian sales A/B dengan toko bersama: 500 stok awal = 380 gudang + 20 toko + 12 retur + 88 terjual. Penjualan dan kas diselesaikan Rp132.000; piutang dan kas belum disetor nol. Termasuk utang yang dibayar pada kunjungan berikutnya, request diulang, versi toko basi, pencabutan akses, dan akun nonaktif. Uji menggunakan PGlite berurutan, bukan transaksi bersamaan pada Supabase produksi.

Perbaikan audit: penyelesaian kunjungan berdasarkan tanggal/aktor, bukan run aktif; draft rute tidak ditimpa diam-diam; kuantitas isi ulang harus sesuai bawaan; retry form mempertahankan percobaan semula saat jaringan gagal; data gagal dimuat memblokir transaksi baru hingga refresh; pengiriman owner tidak mengubah payload saat retry. Halaman transaksi dimuat terpisah agar tidak membebani awal aplikasi salesman.

Pertahankan untuk MVP: produk/HPP, toko/foto/koordinat, penugasan beberapa sales, rute mingguan, stok masuk/kirim/terima, kunjungan, piutang, kas, laporan pulang, koreksi owner dengan alasan, transaksi dan ekspor. Singkirkan dari alur utama: layar penerimaan ganda, checkbox konfirmasi berulang, pemilihan hari kiriman yang tidak memengaruhi stok, panel transfer kosong. Produksi, resep, kedaluwarsa, dan target stok tetap tidak ditampilkan. Arsip lama tidak dihapus. Pengaturan yang hanya menampilkan nama akun dan laporan ekspor yang tumpang tindih dapat digabung pada iterasi berikutnya.

Verifikasi produksi yang masih perlu dilakukan: login dua role, unggah foto dari HP, izin GPS, tile peta, drag rute sentuh, dan konkurensi dua koneksi nyata. Audit kode/tests tidak membuktikan konfigurasi RLS/migrasi di proyek live identik dengan repositori. Harga/HPP baru berlaku pada stok masuk baru; snapshot batch lama dipertahankan untuk riwayat.

Form toko mencari alamat ketika GPS, pin peta, atau koordinat diubah. Pencarian ditunda 1 detik setelah perubahan terakhir, dibatalkan jika titik berubah, dibatasi 8 detik, dan hasil disimpan sementara di memori browser (maksimal 100 titik selama 30 menit). Alamat yang diketik atau sudah tersimpan tidak ditimpa; hasil peta bisa dipakai melalui tombol **Gunakan alamat dari titik**. Kegagalan pencarian tidak menghalangi penyimpanan toko.

Layanan bawaan adalah [Photon](https://github.com/komoot/photon), berdasarkan OpenStreetMap, tanpa API key. Server publik mengizinkan penggunaan wajar tetapi tidak menjamin ketersediaan; bukan untuk geocoding massal. Hanya koordinat yang dikirim ke layanan alamat. Tidak ada perubahan SQL atau environment wajib. Endpoint Photon alternatif bisa diatur melalui `VITE_REVERSE_GEOCODE_URL` di Vercel kemudian redeploy; endpoint harus mendukung HTTPS/CORS dan format Photon `/reverse`.

Alamat adalah hasil pencarian data peta di sekitar titik (radius maksimal 200 meter), bukan verifikasi alamat pos. Nomor rumah, RT/RW, atau jalan yang belum tercatat perlu diperbaiki manual. Jika data lokal kosong, aplikasi meminta pengisian manual dan tidak mengarang alamat.


## Target total toko aktif (011)

Jalankan `supabase/migrations/202612010011_retail_goals.sql` di Supabase SQL Editor setelah migrasi sebelumnya. Lalu owner membuka Pengaturan → Target toko retail, memilih bulan, jumlah target, dan deadline dalam bulan tersebut. Halaman Transaksi kunjungan menampilkan target bulan berjalan di atas peta. Belum ada target berarti belum diatur, bukan target nol. Semua toko aktif dihitung sekali, termasuk toko lama dan toko tanpa koordinat; peta hanya menampilkan yang berkoordinat. Jumlah adalah saldo aktif saat ini, bukan snapshot historis saat deadline. Target bulan lama tetap tersimpan dan dapat dipilih di Pengaturan. Salesman tidak dapat membaca atau mengubah target.


## Riwayat stok dan laporan pulang barang + uang (012)

Jalankan `supabase/migrations/202612020012_stock_history_cash_close.sql` di Supabase SQL Editor setelah migrasi terdahulu, lalu refresh web. Tidak ada environment baru. Sebelum migrasi tersedia, laporan gabungan dan pemusnahan menampilkan petunjuk aktivasi; jangan memakai laporan pulang baru sebelum SQL dipasang.

Owner → Riwayat stok: semua event tersedia dengan produk/lot, waktu, pelaku, asal/tujuan dan jumlah. Sejak 012 setiap perpindahan menyimpan saldo sebelum/sesudah, harga stok, dan alasan dari tindakan. Koreksi owner melalui Edit stok tetap mewajibkan alasan; pemusnahan dari gudang/retur lewat Catat pemusnahan juga mewajibkan alasan dan pengecekan saldo. Event lama dipertahankan; saldo sebelum/sesudah dan alasan yang tidak direkam dahulu tidak direkayasa. Tidak ada tombol edit/hapus event.

Sales → Buat laporan pulang: isi fisik barang dan jumlah uang diserahkan, default seluruh kas belum disetor dari semua sesi. Kekurangan setoran wajib diberi alasan. Kirim laporan barang & uang membuat satu pengajuan kas terkait laporan, menggunakan ulang pengajuan lama yang masih pending tanpa menjumlahkannya lagi. Pengajuan tidak mengurangi kas. Owner → Terima barang & uang: hitung barang, uang yang benar-benar diterima, dan alasan selisih. Keduanya diproses dalam satu transaksi database. Kas hanya berkurang sebesar uang diterima; sisanya menjadi tanggungan sales dan muncul pada sesi berikutnya. Tagihan toko tidak berubah karena serah-terima kas.

Laporan pulang lama yang belum memiliki snapshot uang tetap memakai penerimaan barang lama dan pengajuan kas terpisah. Pengajuan yang sudah terkait laporan baru tidak boleh dikonfirmasi kembali di menu uang. Saldo uang nol tidak membuat setoran fiktif. Retry memakai request ID yang sama dan tidak menggandakan stok/setoran. Pengujian mencakup kas 27.000 → sales melaporkan 25.000 → owner menerima 24.000 → sisa tanggungan 3.000, serta koreksi stok, pemusnahan, akses lintas sales, dan rollback kegagalan.


## Kuitansi transaksi thermal 58 mm

Setelah kunjungan atau titipan pertama berhasil disimpan, aplikasi membuka pratinjau kuitansi. Sales dapat membuka kembali transaksi miliknya melalui Toko → Riwayat kunjungan → Kuitansi. Owner dapat mencetak dari riwayat toko atau detail Transaksi kunjungan. Mencetak ulang tidak membuat transaksi, tagihan, atau pembayaran baru. Fitur ini tidak memerlukan migrasi SQL tambahan.

Kuitansi memakai total penjualan dan pembayaran transaksi yang tersimpan. Isi ulang stok tidak ditagihkan. Sisa tagihan yang dicetak adalah sisa tagihan transaksi tersebut saat kunjungan, bukan saldo piutang terkini setelah pembayaran berikutnya. Pembayaran untuk tagihan lain ditampilkan terpisah; kuitansi tidak mengarang saldo historis seluruh toko. Rincian arsip yang tidak lengkap ditandai tidak tersedia. Nama toko, alamat, nama produk, dan nama sales mengikuti data master yang tersedia saat cetak.

Pilih **Cetak sistem / AirPrint** untuk membuka dialog cetak perangkat. Untuk Bluefy, gunakan jalur Bluetooth langsung di bagian berikut. Pilih printer, kertas 58 mm, skala 100%/ukuran asli, serta nonaktifkan header/footer jika tersedia. Konten hitam-putih memiliki area cetak 48 mm (384 piksel pada 203 dpi), dengan halaman selebar 58 mm dan panjang mengikuti kuitansi. Pengaturan akhir ukuran kertas tetap bergantung pada driver/layanan cetak perangkat.

Printer Bluetooth yang sudah dipasangkan ke HP belum tentu muncul sebagai printer sistem. Aktifkan layanan cetak yang disediakan produsen printer jika tersedia. Jika tidak muncul, gunakan **Bagikan gambar** untuk mengirim PNG kuitansi ke aplikasi printer yang mendukung gambar, atau **Simpan gambar** lalu buka dari aplikasi printer. Pilih lebar 58 mm dan sesuaikan gambar ke area cetak di aplikasi tersebut. Ketersediaan aplikasi tujuan bergantung pada merek/model printer dan sistem operasi. Browser tidak diberi akses Bluetooth mentah maupun kredensial tambahan.

Pembatalan dialog cetak/berbagi tidak mengubah transaksi. Aplikasi tidak mengklaim kertas berhasil keluar karena browser tidak memberi konfirmasi fisik printer. Uji satu kuitansi pada printer sebenarnya sebelum dipakai operasional.


## Cetak Bluetooth langsung di Bluefy (WOYA WP583)

Di iPhone, buka https://pie-susu-ceria.vercel.app menggunakan Bluefy. Izinkan Bluetooth untuk Bluefy. Nyalakan WP583 dan putuskan koneksi Thermer/aplikasi lain agar printer tersedia. Buka kuitansi transaksi → Hubungkan printer → pilih perangkat printer → Tes printer. Jika tes menghasilkan teks CERIA dan garis kotak utuh, tekan Cetak Bluetooth · 58 mm. Tetap buka Bluefy selama progres berjalan. Tidak perlu migrasi database.

Jalur Bluetooth mengubah gambar kuitansi 384 piksel menjadi raster ESC/POS skala asli; tidak menggunakan PDF, AirPrint, aplikasi pihak ketiga, ataupun upload data kuitansi ke server tambahan. Tombol Cetak sistem / AirPrint tetap tersedia sebagai pilihan lain. Data terkirim berarti penulisan BLE selesai, bukan bukti bahwa kertas benar-benar keluar.

Dukungan khusus perangkat WP583 belum diverifikasi pada printer fisik. Dokumentasi resmi service/characteristic BLE WP583 belum ditemukan; aplikasi mendeteksi pasangan layanan BLE printer yang dikenal. Koneksi berhasil di Thermer tidak menjamin varian perangkat mendukung layanan yang dapat diakses Bluefy. Browser dan printer harus menyediakan BLE serta perintah ESC/POS raster GS v 0. Printer Bluetooth Classic-only tidak dapat dicetak melalui Web Bluetooth.

Jika kanal tulis tidak dikenali, aplikasi tidak menulis ke characteristic acak. Buka Jika printer tidak terhubung untuk melihat diagnosis. Service UUID dan write characteristic UUID hanya diisi dari dokumentasi/teknisi lalu pilih ulang printer untuk memberikan izin layanan tersebut. Pemilihan perangkat hanya terjadi setelah pengguna menekan Hubungkan printer. Aplikasi tidak mencetak pada saat menghubungkan.

Transfer dibagi menjadi paket kecil dengan jeda, satu pekerjaan pada satu waktu. Jika printer terputus atau pengiriman dihentikan, tidak ada pengulangan otomatis: sebagian struk mungkin sudah keluar. Periksa kertas; nyalakan ulang printer sebelum mencoba ulang bila ada data raster yang belum selesai diterima. Tes/cetak ulang tidak mengubah stok, penjualan, pembayaran, atau status transaksi.

Referensi: https://bluefy.app/guide.html ; https://developer.chrome.com/docs/capabilities/bluetooth ; https://download4.epson.biz/sec_pubs/pos/reference_en/escpos/gs_lv_0.html


Optimasi kecepatan: cetak Bluetooth sekarang memakai **Teks cepat** secara default. Teks dan nominal dikirim sebagai perintah teks ESC/POS 32 kolom, bukan bitmap seluruh struk. Tampilan huruf mengikuti font bawaan printer; pratinjau tetap gambar. Pilih **Gambar seperti pratinjau** jika diperlukan. Karakter yang tidak didukung jalur ASCII otomatis memakai gambar agar nama tidak hilang. Paket BLE tetap 20 byte dengan jeda konservatif; tidak menebak MTU atau mengulang cetakan yang gagal.

## Peta rute salesman

Buka **Hari ini** pada akun salesman. Ketuk **Atur rute** untuk menyusun toko pada hari kerja yang dipilih. Tombol ini membuka hari berjalan menurut WIB, termasuk Minggu. Nomor pada peta mengikuti urutan yang disimpan. Progres memakai kunjungan salesman tersebut pada tanggal WIB hari ini, termasuk titipan pertama. Dukungan hari Minggu dan toko yang dilewati memerlukan pembaruan 013–015 di bawah.

- Pilih pin untuk memeriksa toko dan memulai transaksi setelah mulai kerja. Jika beberapa pin bertumpuk, pilih nama toko dari daftar yang muncul.
- Ketuk **Daftar** untuk mencari toko atau memilih toko yang belum memiliki koordinat. Toko tanpa koordinat memutus garis di kedua sisinya.
- **Navigasi** membuka tujuan yang dipilih di aplikasi peta. Tombol lokasi hanya meminta posisi saat ditekan. Ceria tidak menyimpan atau mengirim posisi GPS salesman ke penyedia perhitungan rute.
- Bila jaringan atau penyedia jalur bermasalah, garis putus-putus menunjukkan urutan toko. Gunakan **Navigasi** untuk panduan berkendara. Bila peta dasar gagal dimuat, daftar tetap dapat dipakai.

### Aktifkan jalur mengikuti jalan di Vercel

1. Ambil API key openrouteservice dari [akun HeiGIT](https://account.heigit.org/). Lihat [dokumentasi Directions](https://playground.heigit.org/) untuk profil dan kuota akun.
2. Di proyek Ceria buka [Environment Variables](https://vercel.com/docs/environment-variables/managing-environment-variables), tambahkan `ORS_API_KEY` untuk Production, simpan, lalu lakukan redeploy. Simpan key hanya di server. Jangan tambahkan awalan `VITE_`.
3. Uji dengan akun salesman yang memiliki dua toko berbeda dengan koordinat pada rute hari ini. Garis penuh menunjukkan jalur kendaraan antar toko sesuai urutan manual. Periksa juga tombol **Navigasi**. Untuk pengujian API lokal gunakan `vercel dev`, karena Vite sendiri tidak menjalankan fungsi di folder `api`.

Jika sudah punya layanan OSRM sendiri, isi `ROUTE_OSRM_URL` dengan alamat dasar HTTPS tanpa `/route/v1` dan kosongkan `ORS_API_KEY`. Jika keduanya kosong, peta memakai garis putus-putus. Jangan gunakan server demo publik untuk data toko.

Fungsi `/api/daily-directions` memeriksa sesi Supabase, peran, kepemilikan rute, penugasan toko, hari, versi, dan urutan dengan akses akun yang sedang aktif. Fungsi mengambil koordinat dari database. Hanya koordinat toko yang diperlukan untuk menghitung jalur yang dikirim ke penyedia rute. Satu permintaan menerima hingga 200 toko dan dibagi menjadi maksimal 8 kelompok dengan maksimal 50 titik per kelompok. Hasil disimpan sementara di memori tab dan digunakan kembali selama rute yang sama masih aktif.

## Pembaruan 013–015 untuk rute dan laporan pulang

Proyek yang sudah memakai migrasi 012 dapat menjalankan **[Ceria_013-015.sql](supabase/updates/Ceria_013-015.sql)** di SQL Editor satu kali. Pilih seluruh isinya dan tekan Run. Jika berhasil, hasil kueri terakhir menampilkan `Ceria 013-015 berhasil` dan batas hari 1–7. Muat ulang aplikasi. Instalasi dari awal cukup memakai migrasi di `supabase/migrations` secara berurutan.

- Rute mingguan memakai Senin sampai Minggu. Template lama tetap ada dan hari Minggu dimulai kosong. Setelah toko ditambahkan, pilih **Simpan urutan Minggu**. Nomor yang diketuk pada daftar mengarahkan peta ke toko tersebut. Saat urutan diedit, garis putus-putus menunjukkan pratinjau. Jalur jalan untuk rute tersimpan dipakai ulang hingga 30 menit di tab yang sama.
- Saat bekerja, pilih toko di **Hari ini** pada peta atau daftar. Pilih **Lewati toko**, periksa alasan lalu konfirmasi. Pin kuning berlaku hanya untuk sales dan tanggal WIB tersebut. Dari **Dilewati** pilih toko untuk mengembalikan ke rute atau langsung mencatat transaksi jika toko sudah buka. **Transaksi kunjungan** owner menampilkan daftar terpisah untuk toko yang masih dilewati hari ini.
- **Barang & Uang** menggabungkan stok bawaan, retur, piutang, dan kas. Ketuk **Lapor pulang** untuk melaporkan barang dan uang bersama. Sebelum owner menerima, saldo belum berkurang. Jika jumlah disetor kurang dari tagihan kas, termasuk nol, isi alasan. Sisa tetap menjadi tanggungan. Setoran terpisah hanya untuk kas tersisa saat tidak ada pekerjaan aktif atau laporan tertunda.
