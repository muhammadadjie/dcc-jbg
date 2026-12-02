/**
 * Daftar Lengkap 63 Hub Operasional Astro (Dark Stores / Hubs)
 */

export interface AstroHub {
  code: string;
  name: string;
  city: string;
  region: 'Jakarta' | 'Tangerang' | 'Bekasi' | 'Depok & Bogor' | 'Jawa Barat' | 'Jawa Timur';
}

export const ASTRO_HUBS: AstroHub[] = [
  // Jawa Timur & Focus Hub
  { code: 'JBG', name: 'Hub Jombang (JBG)', city: 'Jombang / Tangsel', region: 'Tangerang' },
  { code: 'SBY-BRT', name: 'Hub Surabaya Barat (Mayjen)', city: 'Surabaya', region: 'Jawa Timur' },
  { code: 'SBY-TMR', name: 'Hub Surabaya Timur (MERR)', city: 'Surabaya', region: 'Jawa Timur' },
  { code: 'SBY-SLT', name: 'Hub Surabaya Selatan (Kupang)', city: 'Surabaya', region: 'Jawa Timur' },
  { code: 'MLG-KLO', name: 'Hub Malang Klojen', city: 'Malang', region: 'Jawa Timur' },
  { code: 'MLG-BWG', name: 'Hub Malang Blimbing', city: 'Malang', region: 'Jawa Timur' },

  // Jakarta Selatan
  { code: 'JKT-SEN', name: 'Hub Senopati', city: 'Jakarta Selatan', region: 'Jakarta' },
  { code: 'JKT-KEM', name: 'Hub Kemang', city: 'Jakarta Selatan', region: 'Jakarta' },
  { code: 'JKT-KUN', name: 'Hub Kuningan', city: 'Jakarta Selatan', region: 'Jakarta' },
  { code: 'JKT-TEB', name: 'Hub Tebet', city: 'Jakarta Selatan', region: 'Jakarta' },
  { code: 'JKT-CIL', name: 'Hub Cilandak', city: 'Jakarta Selatan', region: 'Jakarta' },
  { code: 'JKT-PON', name: 'Hub Pondok Indah', city: 'Jakarta Selatan', region: 'Jakarta' },
  { code: 'JKT-FAT', name: 'Hub Fatmawati', city: 'Jakarta Selatan', region: 'Jakarta' },
  { code: 'JKT-KBY', name: 'Hub Kebayoran Baru', city: 'Jakarta Selatan', region: 'Jakarta' },
  { code: 'JKT-PBL', name: 'Hub Kebayoran Lama / Permata Hijau', city: 'Jakarta Selatan', region: 'Jakarta' },
  { code: 'JKT-PAS', name: 'Hub Pasar Minggu', city: 'Jakarta Selatan', region: 'Jakarta' },
  { code: 'JKT-KAL', name: 'Hub Kalibata', city: 'Jakarta Selatan', region: 'Jakarta' },
  { code: 'JKT-JAG', name: 'Hub Jagakarsa', city: 'Jakarta Selatan', region: 'Jakarta' },

  // Jakarta Barat
  { code: 'JKT-PUR', name: 'Hub Puri Indah', city: 'Jakarta Barat', region: 'Jakarta' },
  { code: 'JKT-KBJ', name: 'Hub Kebon Jeruk', city: 'Jakarta Barat', region: 'Jakarta' },
  { code: 'JKT-TPB', name: 'Hub Tanjung Duren', city: 'Jakarta Barat', region: 'Jakarta' },
  { code: 'JKT-GRE', name: 'Hub Green Ville', city: 'Jakarta Barat', region: 'Jakarta' },
  { code: 'JKT-CGK', name: 'Hub Cengkareng', city: 'Jakarta Barat', region: 'Jakarta' },
  { code: 'JKT-PAL', name: 'Hub Palmerah / Kemanggisan', city: 'Jakarta Barat', region: 'Jakarta' },

  // Jakarta Utara
  { code: 'JKT-PIK', name: 'Hub Pantai Indah Kapuk (PIK)', city: 'Jakarta Utara', region: 'Jakarta' },
  { code: 'JKT-KLP', name: 'Hub Kelapa Gading Boulevard', city: 'Jakarta Utara', region: 'Jakarta' },
  { code: 'JKT-SUN', name: 'Hub Sunter', city: 'Jakarta Utara', region: 'Jakarta' },
  { code: 'JKT-PLU', name: 'Hub Pluit / Muara Karang', city: 'Jakarta Utara', region: 'Jakarta' },
  { code: 'JKT-PAD', name: 'Hub Pademangan', city: 'Jakarta Utara', region: 'Jakarta' },

  // Jakarta Pusat
  { code: 'JKT-MEN', name: 'Hub Menteng', city: 'Jakarta Pusat', region: 'Jakarta' },
  { code: 'JKT-BEN', name: 'Hub Bendungan Hilir (Benhil)', city: 'Jakarta Pusat', region: 'Jakarta' },
  { code: 'JKT-CEM', name: 'Hub Cempaka Putih', city: 'Jakarta Pusat', region: 'Jakarta' },
  { code: 'JKT-KMY', name: 'Hub Kemayoran', city: 'Jakarta Pusat', region: 'Jakarta' },
  { code: 'JKT-RAW', name: 'Hub Rawasari', city: 'Jakarta Pusat', region: 'Jakarta' },

  // Jakarta Timur
  { code: 'JKT-RWM', name: 'Hub Rawamangun', city: 'Jakarta Timur', region: 'Jakarta' },
  { code: 'JKT-DUR', name: 'Hub Duren Sawit', city: 'Jakarta Timur', region: 'Jakarta' },
  { code: 'JKT-POG', name: 'Hub Pondok Gede (Jaktim)', city: 'Jakarta Timur', region: 'Jakarta' },
  { code: 'JKT-CBR', name: 'Hub Cibubur', city: 'Jakarta Timur', region: 'Jakarta' },
  { code: 'JKT-CAK', name: 'Hub Cakung', city: 'Jakarta Timur', region: 'Jakarta' },

  // Tangerang & Tangsel
  { code: 'TGR-BSD1', name: 'Hub BSD City Phase 1', city: 'Tangerang Selatan', region: 'Tangerang' },
  { code: 'TGR-BSD2', name: 'Hub BSD City Foresta', city: 'Tangerang Selatan', region: 'Tangerang' },
  { code: 'TGR-BIN', name: 'Hub Bintaro Sektor 7', city: 'Tangerang Selatan', region: 'Tangerang' },
  { code: 'TGR-BIN9', name: 'Hub Bintaro Sektor 9', city: 'Tangerang Selatan', region: 'Tangerang' },
  { code: 'TGR-GDS', name: 'Hub Gading Serpong', city: 'Tangerang', region: 'Tangerang' },
  { code: 'TGR-ALS', name: 'Hub Alam Sutera', city: 'Tangerang', region: 'Tangerang' },
  { code: 'TGR-KRC', name: 'Hub Karawaci', city: 'Tangerang', region: 'Tangerang' },
  { code: 'TGR-CIP', name: 'Hub Ciputat / Pamulang', city: 'Tangerang Selatan', region: 'Tangerang' },
  { code: 'TGR-CIK', name: 'Hub Cikokol Tangerang', city: 'Tangerang', region: 'Tangerang' },

  // Bekasi
  { code: 'BKS-BRT', name: 'Hub Bekasi Barat (Summarecon)', city: 'Bekasi', region: 'Bekasi' },
  { code: 'BKS-GLX', name: 'Hub Grand Galaxy City', city: 'Bekasi', region: 'Bekasi' },
  { code: 'BKS-HAR', name: 'Hub Harapan Indah', city: 'Bekasi', region: 'Bekasi' },
  { code: 'BKS-TMR', name: 'Hub Bekasi Timur', city: 'Bekasi', region: 'Bekasi' },
  { code: 'BKS-JTS', name: 'Hub Jatiasih', city: 'Bekasi', region: 'Bekasi' },
  { code: 'BKS-CKR', name: 'Hub Cikarang Lippo', city: 'Bekasi', region: 'Bekasi' },

  // Depok & Bogor
  { code: 'DPK-MRG', name: 'Hub Margonda Depok', city: 'Depok', region: 'Depok & Bogor' },
  { code: 'DPK-CIN', name: 'Hub Cinere', city: 'Depok', region: 'Depok & Bogor' },
  { code: 'DPK-SWG', name: 'Hub Sawangan', city: 'Depok', region: 'Depok & Bogor' },
  { code: 'BGR-PAJ', name: 'Hub Pajajaran Bogor', city: 'Bogor', region: 'Depok & Bogor' },
  { code: 'BGR-SNT', name: 'Hub Sentul City', city: 'Bogor', region: 'Depok & Bogor' },

  // Jawa Barat (Bandung)
  { code: 'BDG-DGO', name: 'Hub Dago', city: 'Bandung', region: 'Jawa Barat' },
  { code: 'BDG-RIA', name: 'Hub Riau / Citarum', city: 'Bandung', region: 'Jawa Barat' },
  { code: 'BDG-SUT', name: 'Hub Surya Sumantri', city: 'Bandung', region: 'Jawa Barat' },
  { code: 'BDG-BKH', name: 'Hub Buah Batu', city: 'Bandung', region: 'Jawa Barat' },
];

export const SUPER_ADMIN_EMAILS = [
  'muhammadajimulyanto@gmail.com',
  'mmhmmdadjie@gmail.com',
  'setiadihizkia@gmail.com',
];

export function isSuperAdmin(email?: string | null): boolean {
  if (!email) return false;
  return SUPER_ADMIN_EMAILS.includes(email.toLowerCase().trim());
}
