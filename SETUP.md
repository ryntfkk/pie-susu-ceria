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

Database diuji menggunakan PostgreSQL WASM lokal (PGlite), dengan mock `auth.uid()` dan role authenticated. Ini tidak menggantikan uji di Supabase hosted. Tidak ada seed data contoh otomatis di database; tampilan demo terpisah dan tidak menyimpan transaksi.

## 6. Backup dan batas development

Sebelum data usaha riil, atur backup database terjadwal di penyimpanan privat dan uji restore. Free tier tidak mencakup backup otomatis; CSV laporan bukan backup. Prosedur scheduler dan penyimpanan backup belum dipasang oleh kode ini.

Database password yang pernah dibagikan di chat sebaiknya diganti lewat Dashboard Supabase; password tersebut tidak tersimpan dalam proyek ini. Hosting development ditetapkan Vercel Hobby. Saat berubah menjadi penggunaan komersial, sesuaikan paket dengan ketentuan Vercel.


## Pembaruan rute mingguan, laporan stok, dan pembuatan salesman

1. Jika belum ada tabel aplikasi, jalankan migrasi `202611290001_initial.sql` terlebih dahulu. Jika tabel sudah ada, jangan mengulang migrasi awal.
2. Jalankan seluruh `supabase/migrations/202611290002_weekly_routes.sql` sekali di SQL Editor. Migrasi ini menambah tabel baru tanpa menghapus transaksi lama. Rute lama bertanggal tetap tersimpan; susun rute mingguan dari menu Rute kunjungan.
3. Untuk tombol Tambah salesman, Vercel → project → Settings → Environment Variables: tambahkan `SUPABASE_SERVICE_ROLE_KEY` dengan secret key server atau legacy `service_role` dari project Supabase yang sama. Nama variabel tetap `SUPABASE_SERVICE_ROLE_KEY`, termasuk jika nilainya berupa `sb_secret_...`. Jangan gunakan awalan VITE untuk secret ini. Tambahkan `SUPABASE_URL=https://pyszybkljoztyjrhrxlb.supabase.co` (opsional jika VITE_SUPABASE_URL sudah tersedia di server).
4. Aktifkan secret hanya pada environment Production yang memakai database ini; Preview harus memakai project/secret pengujian sendiri. Redeploy sesudah mengubah environment.
5. Owner → Pengaturan → Tambah salesman → nama, email, password awal. Endpoint memeriksa owner aktif dan selalu membuat role salesman. Form tidak menyimpan password ke database aplikasi atau audit. Berikan kredensial kepada salesman secara pribadi.
6. Owner menugaskan toko; salesman mengatur rute Senin–Sabtu. Owner dapat memilih salesman dan hari untuk memeriksa atau memperbarui rutenya.
7. Pada detail toko, isi Target stok tiap produk. Nilai 0 berarti produk tidak dititipkan; target yang belum diisi ditandai sebagai data belum lengkap.
8. Stok & produksi → pilih salesman + hari → periksa kebutuhan → kirim stok sesuai jumlah nyata. Pengiriman kurang tetap boleh. Gudang langsung berkurang, barang masuk transit, kemudian stok salesman bertambah setelah konfirmasi penerimaan.
9. Salesman konfirmasi barang diterima, catat stok awal bekerja, lalu catat sisa fisik saat selesai. Owner melihat laporan pada filter salesman yang sama. Selisih fisik memerlukan catatan dan tidak mengubah stok otomatis. Produk bisa ditambah melalui Tambah produk; stok gudang melalui Catat produksi (batch baru) atau Tambah stok gudang (batch yang sudah ada).

Tanggal kerja memakai WIB (Asia/Jakarta) secara konsisten di server dan UI. Jika operasional memakai zona lain, sesuaikan konfigurasi tanggal sebelum digunakan lintas zona. Laporan ringkas menjumlahkan pcs seluruh produk; snapshot hitung tersimpan per lot. Barang kedaluwarsa tidak dihitung sebagai stok layak untuk rekomendasi pengiriman. Stok toko adalah hitung terakhir, sehingga angka kebutuhan merupakan perkiraan, bukan ramalan penjualan real-time.

Endpoint `/api/salespeople` berjalan di Vercel Functions. `npm run dev` Vite saja tidak menjalankan endpoint server ini. Uji pembuatan akun di deployment Vercel development atau Vercel CLI dengan environment pengujian.
