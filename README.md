# Kayumanis – Jadwal shift & order supplier

Website statis (satu file `index.html`) untuk manajer Kayumanis Modern Indonesia:
jadwal shift mingguan, order barang ke supplier, dan cek barang saat datang.

- Hosting: Vercel (gratis), deploy otomatis dari branch `main`.
- Data: Supabase (tabel `docs`). Hak akses dijaga aturan database (RLS), bukan hanya halaman.
- Login pakai username. Akun baru menunggu acc dari pemilik di Pengaturan > Akun.
  - Full akses: semua restoran. Manajer: mengubah restorannya sendiri. Staf: order dan cek barang restorannya sendiri.
  - Semua akun aktif bisa melihat jadwal semua restoran. Rate gaji dan kelola akun hanya untuk pemilik.
  - Website bisa ditutup untuk yang belum login lewat tombol di Pengaturan > Akun.
