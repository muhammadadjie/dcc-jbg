import { OfficialRole, ProductType, RoleType } from '../types';
import { isSuperAdmin } from './astroHubs';

export interface RoleMetadata {
  id: OfficialRole;
  label: string;
  shortLabel: string;
  description: string;
  badgeColor: string;
  allowedTabs: AppNavTab[];
}

export type AppNavTab =
  | 'dashboard'
  | 'data_management'
  | 'master_sku'
  | 'leader_pull'
  | 'counting'
  | 'counting_history'
  | 'ta_audit'
  | 'warehouse_ops'
  | 'qr_sloc_studio'
  | 'compliance_notes'
  | 'reports'
  | 'jbg_chat'
  | 'super_admin'
  | 'legacy_msltc'
  | 'tutorial';

export const OFFICIAL_ROLES: Record<OfficialRole, RoleMetadata> = {
  super_admin: {
    id: 'super_admin',
    label: 'Super Admin',
    shortLabel: 'Super Admin',
    description: 'Kendali penuh sistem: Import Excel, Master SKU, Reset Jadwal, Sync AppSheet, Approval Tim & Audit.',
    badgeColor: 'bg-purple-600/20 text-purple-300 border-purple-500/40',
    allowedTabs: [
      'dashboard',
      'data_management',
      'master_sku',
      'leader_pull',
      'counting',
      'counting_history',
      'ta_audit',
      'warehouse_ops',
      'qr_sloc_studio',
      'compliance_notes',
      'reports',
      'jbg_chat',
      'super_admin',
      'legacy_msltc',
      'tutorial',
    ],
  },
  ta_leader: {
    id: 'ta_leader',
    label: 'TA Leader',
    shortLabel: 'TA Leader',
    description: 'Koordinator Technical Audit: validasi hasil, pantau tim TA Hub JBG, recount & laporan akurasi.',
    badgeColor: 'bg-indigo-600/20 text-indigo-300 border-indigo-500/40',
    allowedTabs: [
      'dashboard',
      'ta_audit',
      'counting_history',
      'master_sku',
      'warehouse_ops',
      'qr_sloc_studio',
      'compliance_notes',
      'reports',
      'jbg_chat',
      'legacy_msltc',
      'tutorial',
    ],
  },
  ta_mobile: {
    id: 'ta_mobile',
    label: 'Technical Audit Hub JBG',
    shortLabel: 'TA Hub JBG',
    description: 'Tim Technical Audit Hub JBG: audit lapangan, cek foto bukti GPS, status CLEARED / NOT CLEARED & scan WMS.',
    badgeColor: 'bg-sky-600/20 text-sky-300 border-sky-500/40',
    allowedTabs: [
      'dashboard',
      'ta_audit',
      'counting_history',
      'master_sku',
      'warehouse_ops',
      'qr_sloc_studio',
      'compliance_notes',
      'jbg_chat',
      'legacy_msltc',
      'tutorial',
    ],
  },
  leader_hub: {
    id: 'leader_hub',
    label: 'Leader HUB',
    shortLabel: 'Leader HUB',
    description: 'Komando operasional HUB JBG: tarik Excel Mainlist, Leader Pull ke IC/QA, pantau progress & MSLTC.',
    badgeColor: 'bg-blue-600/20 text-blue-300 border-blue-500/40',
    allowedTabs: [
      'dashboard',
      'data_management',
      'master_sku',
      'leader_pull',
      'counting_history',
      'warehouse_ops',
      'qr_sloc_studio',
      'compliance_notes',
      'reports',
      'jbg_chat',
      'legacy_msltc',
      'tutorial',
    ],
  },
  ic: {
    id: 'ic',
    label: 'IC (Dry)',
    shortLabel: 'IC (DRY)',
    description: 'Inventory Control — fokus Counting DRY, hasil validasi TA, scan WMS & chat tim.',
    badgeColor: 'bg-emerald-600/20 text-emerald-300 border-emerald-500/40',
    allowedTabs: ['counting', 'counting_history', 'warehouse_ops', 'qr_sloc_studio', 'compliance_notes', 'jbg_chat', 'tutorial'],
  },
  qa: {
    id: 'qa',
    label: 'QA (Fresh / Frozen / Chiller)',
    shortLabel: 'QA (Perishable)',
    description: 'Quality Assurance — fokus Counting FRESH/FROZEN/CHILLER, cek ED WMS, hasil validasi & chat.',
    badgeColor: 'bg-teal-600/20 text-teal-300 border-teal-500/40',
    allowedTabs: ['counting', 'counting_history', 'warehouse_ops', 'qr_sloc_studio', 'compliance_notes', 'jbg_chat', 'tutorial'],
  },
};

/**
 * Normalize any legacy or mixed-case role string into one of the 6 OfficialRoles.
 */
export function normalizeRole(rawRole?: string | null, email?: string | null): OfficialRole {
  if (isSuperAdmin(email)) {
    const r = (rawRole || '').toLowerCase().trim();
    if (!r || r === 'spv' || r === 'super_admin' || r === 'leader') {
      return 'super_admin';
    }
  }

  const normalized = (rawRole || '').toLowerCase().trim();
  switch (normalized) {
    case 'super_admin':
    case 'superadmin':
    case 'admin':
    case 'spv':
      return 'super_admin';
    case 'ta_leader':
    case 'ta leader':
      return 'ta_leader';
    case 'ta_mobile':
    case 'ta mobile':
    case 'ta_hub_jbg':
    case 'technical audit hub jbg':
    case 'ta hub jbg':
    case 'ta':
      return 'ta_mobile';
    case 'leader_hub':
    case 'leader hub':
    case 'leader':
      return 'leader_hub';
    case 'qa':
    case 'qa_ic':
      return 'qa';
    case 'ic':
    case 'stockkeeper':
    default:
      return 'ic';
  }
}

export function normalizeProductType(raw?: string | null, slocHint?: string | null, sheetHint?: string | null): ProductType {
  const combined = `${raw || ''} ${slocHint || ''} ${sheetHint || ''}`.toUpperCase().trim();
  if (combined.includes('FROZ') || combined.includes('-FRZ-')) return 'FROZEN';
  if (combined.includes('CHILL') || combined.includes('-CHL-')) return 'CHILLER';
  if (
    combined.includes('FRESH') ||
    combined.includes('-AMF-') ||
    combined.includes('VEG') ||
    combined.includes('FRUIT') ||
    combined.includes('MEAT')
  ) {
    return 'FRESH';
  }
  return 'DRY';
}

export function getExpectedMpRoleForProductType(productType: ProductType): 'ic' | 'qa' {
  return productType === 'DRY' ? 'ic' : 'qa';
}

export function canUserAccessTab(role: OfficialRole, tab: AppNavTab): boolean {
  return OFFICIAL_ROLES[role]?.allowedTabs.includes(tab) ?? false;
}

export function getDefaultTabForRole(role: OfficialRole): AppNavTab {
  switch (role) {
    case 'ic':
    case 'qa':
      return 'counting';
    case 'ta_mobile':
    case 'ta_leader':
      return 'ta_audit';
    case 'leader_hub':
      return 'leader_pull';
    case 'super_admin':
    default:
      return 'dashboard';
  }
}

export function getJakartaDateString(date: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date); // YYYY-MM-DD
}

/**
 * Computes exact calendar-day difference between an YYYY-MM-DD expiry date and today in Asia/Jakarta.
 * Avoids browser/server UTC midnight timezone drift.
 */
export function getRemainingJakartaDays(expiredDateStr?: string | null): number | null {
  if (!expiredDateStr) return null;
  const match = String(expiredDateStr).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const expUtc = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const todayStr = getJakartaDateString();
  const [ty, tm, td] = todayStr.split('-').map(Number);
  const todayUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((expUtc - todayUtc) / (1000 * 60 * 60 * 24));
}

export function getJakartaTimestampString(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);
}

export type WmsStockContext = 'GENERAL' | 'INBOUND_WMS' | 'SALES_DISPLAY';

/**
 * Smart WMS / SuperSheet Shelf-Life Evaluation (Inbound vs Sales vs General Storage):
 * - DRY Inbound WMS usually requires >= 90 days (or custom threshold); Perishable >= 30 days.
 * - Sales / Display can still sell if remaining days >= 14 days (unless expired / bad).
 */
export function evaluateWmsShelfLife(params: {
  expiredDate?: string | null;
  productType?: ProductType | string;
  wmsContext?: WmsStockContext | string;
  fisikBad?: number;
  inboundMinDaysDry?: number;
  inboundMinDaysPerishable?: number;
  salesMinDays?: number;
}) {
  const remainingDays = getRemainingJakartaDays(params.expiredDate);
  const pType = normalizeProductType(params.productType);
  const ctx: WmsStockContext =
    params.wmsContext === 'INBOUND_WMS' || params.wmsContext === 'SALES_DISPLAY'
      ? params.wmsContext
      : 'GENERAL';

  const inboundThreshold =
    pType === 'DRY'
      ? params.inboundMinDaysDry ?? 90
      : params.inboundMinDaysPerishable ?? 30;
  const salesThreshold = params.salesMinDays ?? 14;
  const requiredMinDays =
    ctx === 'INBOUND_WMS' ? inboundThreshold : ctx === 'SALES_DISPLAY' ? salesThreshold : 30;

  if ((params.fisikBad || 0) > 0) {
    return {
      remainingDays,
      requiredMinDays,
      wmsContext: ctx,
      msltcStatus: 'SKU Bad' as const,
      decisionCode: 'SKU_BAD_FISIK',
      decisionLabel: 'SKU Bad — Ada Fisik Rusak / Reject',
      isSafe: false,
      guidance: 'Barang fisik rusak terdeteksi. Pisahin ke area karantina & tulis alasan jelas.',
    };
  }

  if (remainingDays === null) {
    return {
      remainingDays: null,
      requiredMinDays,
      wmsContext: ctx,
      msltcStatus: 'SKU Aman' as const,
      decisionCode: ctx === 'INBOUND_WMS' ? 'AMAN_INBOUND' : 'AMAN_SALES',
      decisionLabel:
        ctx === 'INBOUND_WMS'
          ? 'SKU Aman (Inbound WMS)'
          : ctx === 'SALES_DISPLAY'
          ? 'SKU Aman (Sales / Display)'
          : 'SKU Aman',
      isSafe: true,
      guidance: 'Belum ada input tanggal ED. Isi ED kalau barang punya masa kedaluwarsa biar dicek otomatis.',
    };
  }

  if (remainingDays <= 0) {
    return {
      remainingDays,
      requiredMinDays,
      wmsContext: ctx,
      msltcStatus: 'SKU Bad' as const,
      decisionCode: 'REJECT_EXPIRED',
      decisionLabel: `EXPIRED (${remainingDays} hari) — Tolak / Tarik dari Rak!`,
      isSafe: false,
      guidance: 'Sudah lewat ED! Jangan masuk rak atau dijual — langsung tarik dan masukin ke SKU Bad.',
    };
  }

  if (ctx === 'INBOUND_WMS') {
    if (remainingDays >= inboundThreshold) {
      return {
        remainingDays,
        requiredMinDays,
        wmsContext: ctx,
        msltcStatus: 'SKU Aman' as const,
        decisionCode: 'AMAN_INBOUND',
        decisionLabel: `SKU Aman Inbound WMS (Sisa ${remainingDays}h >= Min ${inboundThreshold}h)`,
        isSafe: true,
        guidance: `Lolos standar WMS Inbound (${pType} min ${inboundThreshold} hari). Gas lanjut putaway ke SLOC!`,
      };
    }
    if (remainingDays >= salesThreshold) {
      return {
        remainingDays,
        requiredMinDays,
        wmsContext: ctx,
        msltcStatus: 'SKU Bad' as const,
        decisionCode: 'HOLD_SHORT_ED',
        decisionLabel: `Hold Inbound! (Sisa ${remainingDays}h < Min ${inboundThreshold}h — Hanya Layak Sales)`,
        isSafe: false,
        guidance: `Umur simpan kurang dari batas WMS Inbound (${inboundThreshold} hari), tapi masih bisa koordinasi sama Leader buat jalur Sales cepat.`,
      };
    }
    return {
      remainingDays,
      requiredMinDays,
      wmsContext: ctx,
      msltcStatus: 'SKU Bad' as const,
      decisionCode: 'REJECT_SHORT_ED',
      decisionLabel: `Tolak Inbound / Near ED Kritis (${remainingDays} hari)`,
      isSafe: false,
      guidance: `Sisa ED cuma ${remainingDays} hari — di bawah standar Inbound maupun Sales. Hold & lapor TA/Leader!`,
    };
  }

  if (ctx === 'SALES_DISPLAY') {
    if (remainingDays >= salesThreshold) {
      return {
        remainingDays,
        requiredMinDays,
        wmsContext: ctx,
        msltcStatus: 'SKU Aman' as const,
        decisionCode: 'AMAN_SALES',
        decisionLabel: `SKU Aman Sales (Sisa ${remainingDays}h >= Min ${salesThreshold}h)`,
        isSafe: true,
        guidance: `Aman banget buat dijual / display (${pType}). Jalanin FEFO biar stok paling deket keluar duluan.`,
      };
    }
    return {
      remainingDays,
      requiredMinDays,
      wmsContext: ctx,
      msltcStatus: 'SKU Bad' as const,
      decisionCode: 'NEAR_ED_SALES_ALERT',
      decisionLabel: `Near ED Kritis Sales (${remainingDays}h < ${salesThreshold}h)`,
      isSafe: false,
      guidance: `Udah mepet banget (${remainingDays} hari). Segera clearance/promo atau tarik ke SKU Bad.`,
    };
  }

  // GENERAL counting check
  if (remainingDays <= 30) {
    return {
      remainingDays,
      requiredMinDays: 30,
      wmsContext: ctx,
      msltcStatus: 'SKU Bad' as const,
      decisionCode: remainingDays >= salesThreshold ? 'NEAR_ED_SALES_ONLY' : 'NEAR_ED_BAD',
      decisionLabel:
        remainingDays >= salesThreshold
          ? `Waspada Near ED (${remainingDays}h) — Prioritas Sales`
          : `SKU Bad / Near ED Kritis (${remainingDays}h)`,
      isSafe: false,
      guidance:
        remainingDays >= salesThreshold
          ? 'Tidak disarankan buat stok gudang jangka panjang, tapi masih aman buat didorong ke Sales.'
          : 'Sisa ED di bawah 14 hari. Wajib catat sebagai Near ED / Bad Stock.',
    };
  }

  return {
    remainingDays,
    requiredMinDays: 30,
    wmsContext: ctx,
    msltcStatus: 'SKU Aman' as const,
    decisionCode: remainingDays >= inboundThreshold ? 'AMAN_INBOUND_AND_SALES' : 'AMAN_SALES',
    decisionLabel:
      remainingDays >= inboundThreshold
        ? `SKU Aman Total — WMS Inbound & Sales (${remainingDays}h)`
        : `SKU Aman Sales (${remainingDays}h — Pantau Inbound Min ${inboundThreshold}h)`,
    isSafe: true,
    guidance: 'Kondisi ED aman dan siap operasional.',
  };
}

export function computeCountingFormula(params: {
  fisikGood: number;
  fisikBad: number;
  salesQty: number;
  availableSystem: number;
  slocMatchStatus: 'Match' | 'Unmatch';
}) {
  const fisikGood = Math.max(0, Number(params.fisikGood) || 0);
  const fisikBad = Math.max(0, Number(params.fisikBad) || 0);
  const salesQty = Math.max(0, Number(params.salesQty) || 0);
  const availableSystem = Math.max(0, Number(params.availableSystem) || 0);
  const totalFisik = fisikGood + fisikBad + salesQty;
  const variance = totalFisik - availableSystem;
  const isMatched = variance === 0 && params.slocMatchStatus === 'Match';

  let headline = 'MATCH — Stok & SLOC Sesuai';
  let subMessage = 'Mantap! Jumlah fisik & posisi rak SLOC udah klop sama Available System.';
  let gapType: 'MATCH' | 'PLUS' | 'MINUS' | 'SLOC_UNMATCH' = 'MATCH';

  if (variance < 0) {
    gapType = 'MINUS';
    headline = `GAP MINUS (${variance}) — Kurang ${Math.abs(variance)} dari Available System`;
    subMessage = 'Selisih Kurang (LDP): Wajib jepret Foto Bukti + tulis alasan kenapa barangnya kurang.';
  } else if (variance > 0) {
    gapType = 'PLUS';
    headline = `GAP PLUS (+${variance}) — Lebih ${variance} dari Available System`;
    subMessage = 'Selisih Lebih (LBH): Wajib jepret Foto Bukti + tulis alasan kenapa fisiknya lebih.';
  } else if (params.slocMatchStatus === 'Unmatch') {
    gapType = 'SLOC_UNMATCH';
    headline = 'UNMATCH — SLOC Rak Fisik Beda';
    subMessage = 'Qty udah sama tapi rak fisiknya beda. Wajib foto rak + kasih alasan ya!';
  }

  return {
    fisikGood,
    fisikBad,
    salesQty,
    totalFisik,
    availableSystem,
    variance,
    gapType,
    result: isMatched ? ('MATCH' as const) : ('UNMATCH' as const),
    headline,
    subMessage,
  };
}

