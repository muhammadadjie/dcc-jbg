export interface AstroHub {
  code: string;
  name: string;
  region: 'Jabodetabek' | 'Jawa Barat' | 'Jawa Timur' | 'Jawa Tengah & DIY' | 'Bali';
}

export const ASTRO_63_HUBS: AstroHub[] = [
  // Jawa Timur & Jombang
  { code: 'JBG', name: 'Hub Jombang', region: 'Jawa Timur' },
  { code: 'GBG', name: 'Hub Surabaya Gubeng', region: 'Jawa Timur' },
  { code: 'HRM', name: 'Hub Surabaya HR Muhammad', region: 'Jawa Timur' },
  { code: 'MNY', name: 'Hub Surabaya Manyar', region: 'Jawa Timur' },
  { code: 'RKT', name: 'Hub Surabaya Rungkut', region: 'Jawa Timur' },
  { code: 'WYG', name: 'Hub Surabaya Wiyung', region: 'Jawa Timur' },
  { code: 'CTL', name: 'Hub Surabaya Citraland', region: 'Jawa Timur' },
  { code: 'WAR', name: 'Hub Sidoarjo Waru', region: 'Jawa Timur' },
  { code: 'IJN', name: 'Hub Malang Ijen', region: 'Jawa Timur' },
  { code: 'SUH', name: 'Hub Malang Soekarno Hatta', region: 'Jawa Timur' },

  // Jakarta Selatan & Pusat
  { code: 'CLK', name: 'Hub Cilandak', region: 'Jabodetabek' },
  { code: 'SNP', name: 'Hub Senopati', region: 'Jabodetabek' },
  { code: 'KMG', name: 'Hub Kemang', region: 'Jabodetabek' },
  { code: 'KBJ', name: 'Hub Kebon Jeruk', region: 'Jabodetabek' },
  { code: 'MTG', name: 'Hub Menteng', region: 'Jabodetabek' },
  { code: 'TBT', name: 'Hub Tebet', region: 'Jabodetabek' },
  { code: 'KNG', name: 'Hub Kuningan', region: 'Jabodetabek' },
  { code: 'PJT', name: 'Hub Pejaten', region: 'Jabodetabek' },
  { code: 'PDI', name: 'Hub Pondok Indah', region: 'Jabodetabek' },
  { code: 'GND', name: 'Hub Gandaria', region: 'Jabodetabek' },

  // Jakarta Barat & Utara
  { code: 'KLG', name: 'Hub Kelapa Gading', region: 'Jabodetabek' },
  { code: 'PRI', name: 'Hub Puri Indah', region: 'Jabodetabek' },
  { code: 'PIK', name: 'Hub Pantai Indah Kapuk', region: 'Jabodetabek' },
  { code: 'PLT', name: 'Hub Pluit', region: 'Jabodetabek' },
  { code: 'SNT', name: 'Hub Sunter', region: 'Jabodetabek' },
  { code: 'CPK', name: 'Hub Cempaka Putih', region: 'Jabodetabek' },
  { code: 'RWM', name: 'Hub Rawamangun', region: 'Jabodetabek' },
  { code: 'DRS', name: 'Hub Duren Sawit', region: 'Jabodetabek' },
  { code: 'KLM', name: 'Hub Kalimalang', region: 'Jabodetabek' },

  // Tangerang & Banten
  { code: 'BTR', name: 'Hub Bintaro Sektor 9', region: 'Jabodetabek' },
  { code: 'BSD', name: 'Hub BSD Serpong', region: 'Jabodetabek' },
  { code: 'ALS', name: 'Hub Alam Sutera', region: 'Jabodetabek' },
  { code: 'GDS', name: 'Hub Gading Serpong', region: 'Jabodetabek' },
  { code: 'TNG', name: 'Hub Tangerang Kota', region: 'Jabodetabek' },
  { code: 'KWC', name: 'Hub Karawaci', region: 'Jabodetabek' },
  { code: 'CPT', name: 'Hub Ciputat', region: 'Jabodetabek' },
  { code: 'PML', name: 'Hub Pamulang', region: 'Jabodetabek' },

  // Depok & Bogor
  { code: 'CNR', name: 'Hub Cinere', region: 'Jabodetabek' },
  { code: 'DPK', name: 'Hub Depok Margonda', region: 'Jabodetabek' },
  { code: 'CBR', name: 'Hub Cibubur', region: 'Jabodetabek' },
  { code: 'BGR', name: 'Hub Bogor Pajajaran', region: 'Jabodetabek' },
  { code: 'STL', name: 'Hub Bogor Sentul', region: 'Jabodetabek' },
  { code: 'CBN', name: 'Hub Cibinong', region: 'Jabodetabek' },

  // Bekasi & Karawang
  { code: 'BKB', name: 'Hub Bekasi Barat', region: 'Jabodetabek' },
  { code: 'BKT', name: 'Hub Bekasi Timur', region: 'Jabodetabek' },
  { code: 'HPI', name: 'Hub Harapan Indah', region: 'Jabodetabek' },
  { code: 'GLX', name: 'Hub Galaxy Bekasi', region: 'Jabodetabek' },
  { code: 'CKR', name: 'Hub Cikarang', region: 'Jabodetabek' },

  // Jawa Barat (Bandung & Cimahi)
  { code: 'DGO', name: 'Hub Bandung Dago', region: 'Jawa Barat' },
  { code: 'RAU', name: 'Hub Bandung Riau', region: 'Jawa Barat' },
  { code: 'BBT', name: 'Hub Bandung Buah Batu', region: 'Jawa Barat' },
  { code: 'STB', name: 'Hub Bandung Setiabudi', region: 'Jawa Barat' },
  { code: 'ATP', name: 'Hub Bandung Antapani', region: 'Jawa Barat' },
  { code: 'KPO', name: 'Hub Bandung Kopo', region: 'Jawa Barat' },
  { code: 'CMH', name: 'Hub Cimahi', region: 'Jawa Barat' },

  // Jawa Tengah & DIY
  { code: 'SPL', name: 'Hub Semarang Simpang Lima', region: 'Jawa Tengah & DIY' },
  { code: 'TBL', name: 'Hub Semarang Tembalang', region: 'Jawa Tengah & DIY' },
  { code: 'SRY', name: 'Hub Solo Slamet Riyadi', region: 'Jawa Tengah & DIY' },
  { code: 'GJY', name: 'Hub Yogyakarta Gejayan', region: 'Jawa Tengah & DIY' },
  { code: 'JKL', name: 'Hub Yogyakarta Kaliurang', region: 'Jawa Tengah & DIY' },

  // Bali
  { code: 'TKU', name: 'Hub Denpasar Teuku Umar', region: 'Bali' },
  { code: 'SNR', name: 'Hub Denpasar Sanur', region: 'Bali' },
  { code: 'KUT', name: 'Hub Kuta Sunset Road', region: 'Bali' },
];

export const ASTRO_LOGO_URL = '/assets/aistudio/images__2__bace8819.jpeg';

export const ADMIN_EMAILS = [
  'muhammadajimulyanto@gmail.com',
  'mmhmmdadjie@gmail.com',
];
