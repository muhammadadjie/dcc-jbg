/**
 * SLOC Decode & Enforcement Engine based on Technical Audit Hub Versi 2.0
 */

export interface DecodedSloc {
  raw: string;
  level: string;
  levelName: string;
  environmentCode: string;
  environmentName: string;
  temperature: string;
  validSkuExamples: string;
  fixtureCode: string;
  fixtureName: string;
  column?: string;
  tierPosition?: string;
  tier?: string;
  position?: string;
  description: string;
  strictRule: string;
}

const ENVIRONMENTS: Record<string, { name: string; temp: string; examples: string }> = {
  AMD: { name: 'Ambient Dry', temp: 'Suhu ruang', examples: 'Grocery kering, snack, HBA, household, non-food' },
  CHL: { name: 'Chilled / Chiller', temp: '2 – 8 °C', examples: 'Dairy, RTD chilled, fresh meat tray, telur' },
  FRZ: { name: 'Frozen / Freezer', temp: '≤ -18 °C', examples: 'Ice cream, frozen meat, frozen seafood, nugget, dimsum' },
  AMF: { name: 'Ambient Fresh', temp: '18 – 25 °C', examples: 'Buah-buahan, Telur, Roti' },
  PALLET: { name: 'Pallet Bulk Area', temp: 'Sesuai area (Dry/Cold)', examples: 'Bulk stock, karton besar' },
};

const FIXTURES: Record<string, { name: string; sekat: string; rule: string }> = {
  CF: { name: 'Chest Freezer', sekat: 'WAJIB', rule: 'Tingkat 1 sekat impraboard criss-cross, Tingkat 2 divider 4-8 SLOC per keranjang' },
  RP: { name: 'Rak Pisang (Gantung)', sekat: 'Tidak', rule: '1 unit = 1 SLOC. SKU wajib sesuai rak varian' },
  HD: { name: 'Rak Heavy Duty', sekat: 'Opsional', rule: 'Rak besi bertingkat untuk produk berat/bulk. Strict per SLOC' },
  PL: { name: 'Pallet', sekat: 'Tidak', rule: '1 pallet = 1 SLOC. Produk harus di pallet yang sama' },
  RB: { name: 'Rak Besi High Value', sekat: 'Opsional', rule: 'Rak terbuka bertingkat untuk produk high value. Strict per SLOC' },
  RG: { name: 'Rak Galon', sekat: 'Tidak', rule: '1 unit = 1 SLOC khusus galon air minum' },
  UF: { name: 'Upright Freezer', sekat: 'Opsional', rule: 'Freezer vertikal kaca. Strict per level/slot' },
  PH: { name: 'Pigeon Hole', sekat: 'Tidak (Struktural)', rule: 'Kotak kecil sarang merpati. 1 kompartemen = 1 SLOC' },
  RT: { name: 'Rak Telur', sekat: 'Opsional', rule: 'Rak khusus peti/tray telur bertingkat area AMF' },
  RR: { name: 'Rak Roti', sekat: 'Opsional', rule: 'Rak khusus bakery terbuka bertingkat' },
  DC: { name: 'Display Chiller', sekat: 'Opsional', rule: 'Ambalan chiller bertingkat tahan kondensasi. Strict per SLOC' },
  CR: { name: 'Rak Coldroom (Rak Abu)', sekat: 'Opsional', rule: 'Rak abu 6 tingkat di coldroom. Strict per SLOC' },
  F: { name: 'Rak Dry (Rak Abu A/B/C/F)', sekat: 'Opsional', rule: 'Rak terbuka ambalan horizontal. Strict per SLOC' },
  RF: { name: 'Rak Fresh / Display', sekat: 'Opsional', rule: 'Rak ambalan area fresh. Strict per SLOC' },
};

export function decodeSlocCode(sloc: string): DecodedSloc {
  const clean = sloc.trim().toUpperCase();
  const parts = clean.split('-');

  // Level
  const levelPart = parts[0] || 'L1';
  const levelNum = levelPart.replace(/[^0-9]/g, '') || '1';
  const levelName = `Lantai ${levelNum}`;

  // Environment
  const envPart = parts[1] || 'AMD';
  const envInfo = ENVIRONMENTS[envPart] || { name: 'Ambient Dry (Default)', temp: 'Suhu Ruang', examples: 'Barang Standar' };

  // Fixture
  const fixturePart = parts[2] || 'A1';
  let fixturePrefix = fixturePart.replace(/[0-9]/g, '');
  if (!fixturePrefix) fixturePrefix = 'F';

  let fixtureDetails = FIXTURES[fixturePrefix];
  if (!fixtureDetails) {
    if (fixturePrefix.startsWith('C') && fixturePrefix.length >= 2) fixtureDetails = FIXTURES.CF;
    else if (fixturePrefix.startsWith('R')) fixtureDetails = FIXTURES.F;
    else fixtureDetails = { name: `Rak Fixture (${fixturePart})`, sekat: 'Opsional', rule: 'Strict per SLOC' };
  }

  // Column or Tier
  let column: string | undefined;
  let tierPos: string | undefined;
  let tier: string | undefined;
  let position: string | undefined;

  for (let i = 3; i < parts.length; i++) {
    const p = parts[i];
    if (p.startsWith('K')) {
      column = `Kolom ${p.replace('K', '')}`;
    } else if (p.startsWith('T')) {
      tierPos = p;
      const sub = p.replace('T', '').split('_');
      if (sub.length >= 1) tier = `Tier/Ambalan ke-${sub[0]}`;
      if (sub.length >= 2) position = `Posisi ke-${sub[1]}`;
    } else if (!isNaN(Number(p))) {
      position = `Posisi/Slot ${p}`;
    }
  }

  let desc = `${levelName}, ${envInfo.name}, ${fixtureDetails.name} #${fixturePart.replace(/[^0-9]/g, '') || '1'}`;
  if (column) desc += `, ${column}`;
  if (tierPos) {
    const tParts = tierPos.replace('T', '').split(/[-_]/);
    desc += `, Ambalan ke-${tParts[0] || '1'}`;
    if (tParts[1]) desc += `, Slot ke-${tParts[1]}`;
  }

  return {
    raw: clean,
    level: levelPart,
    levelName,
    environmentCode: envPart,
    environmentName: envInfo.name,
    temperature: envInfo.temp,
    validSkuExamples: envInfo.examples,
    fixtureCode: fixturePart,
    fixtureName: fixtureDetails.name,
    column,
    tierPosition: tierPos,
    tier,
    position,
    description: desc,
    strictRule: 'Semua SLOC dinilai STRICT. Creep (geser) masuk atau keluar dihitung Unmatch!',
  };
}

export const BAD_STOCK_REASONS = [
  'Kemasan Rusak / Robek / Berlubang / Loss Vacum (Kondisi fisik kemasan primer atau sekunder mengalami kerusakan)',
  'Tidak Segar / Layu / Keriput (Biasanya untuk produk fresh seperti sayuran dan buah segar)',
  'Busuk / Berjamur / Bau Menyengat (Indikasi penurunan mutu biologis produk)',
  'Produk Kadaluarsa (Expired / Bad MSLTC) (Melewati batas masa kedaluarsa atau toleransi hari MSLTC)',
  'Bad WMS (Ketidaksesuaian data atau status manajemen gudang/WMS)',
  'Badstock Karantina (Produk yang harus diisolasi ke area karantina gudang/hub)',
] as const;

export const UNMATCH_SLOC_REASONS = [
  'Tidak sesuai SLOC (Barang fisik ditemukan di lokasi penyimpanan/rak yang berbeda dengan data di sistem TA App)',
  'Tidak ada label SLOC / Buram / Robek / Basah (Label identifikasi lokasi atau rak penyimpanan tidak terbaca/rusak)',
  'Barang tidak ada di rak (Lost / LDP) (Barang tercatat di sistem pada SLOC tersebut, namun saat diperiksa fisik tidak ditemukan atau hilang dalam pencarian)',
] as const;
