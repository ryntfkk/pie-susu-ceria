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
2. Framework Preset: **Vite**. Root Directory: **./**.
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
