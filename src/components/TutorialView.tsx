import React, { useState } from 'react';
import {
  HelpCircle,
  FileSpreadsheet,
  Boxes,
  Send,
  Smartphone,
  ShieldCheck,
  ScanBarcode,
  Share2,
  Trash2,
  MessageSquare,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react';
import { OfficialRole } from '../types';
import { AppNavTab, canUserAccessTab, OFFICIAL_ROLES } from '../utils/rolePermissions';

interface TutorialViewProps {
  userRole: OfficialRole;
  hubCode: string;
  onNavigateTab: (tab: AppNavTab) => void;
}

interface GuideStep {
  id: string;
  title: string;
  roles: OfficialRole[];
  targetTab: AppNavTab;
  icon: React.FC<{ className?: string }>;
  summary: string;
  steps: string[];
  tips: string;
}

const GUIDE_STEPS: GuideStep[] = [
  {
    id: 'excel_import',
    title: '1. Upload Excel XLSX & Sortir Sheet (Anti-Numpuk Mainlist)',
    roles: ['super_admin', 'leader_hub'],
    targetTab: 'data_management',
    icon: FileSpreadsheet,
    summary: 'Tarik Stock System XLSX langsung dari web, pilih sheet yang mau dimasukin, dan pastiin Available persis sama kayak sheet.',
    steps: [
      'Buka menu Data Excel -> klik Import File Excel (.xlsx).',
      'Sistem bakal otomatis baca semua worksheet di file Excel lu, tinggal pilih mana yang dijadiin Master SKU, Riwayat Counting, atau Reference.',
      'Pilih mode REPLACE (Ganti Total Mainlist Hub) kalau lu upload update mainlist harian/mingguan supaya SKU yang udah gak ada otomatis kebuang dan data gak numpuk.',
      'Angka format Indo (mis. 1.200,00) dan angka Available = 0 dibaca persis apa adanya tanpa diubah.',
    ],
    tips: 'Kalau ada log upload Excel lama yang salah, tinggal klik ikon Tong Sampah buat ngehapus riwayat importnya.',
  },
  {
    id: 'master_sku',
    title: '2. Master SKU, Gambar Online Otomatis & Hapus Data',
    roles: ['super_admin', 'leader_hub', 'ta_leader', 'ta_mobile'],
    targetTab: 'master_sku',
    icon: Boxes,
    summary: 'Semua SKU dari XLSX lengkap dengan SLOC, Available System, dan foto produk online otomatis.',
    steps: [
      'Buka menu Master SKU buat cek daftar SKU real Hub lu (bisa difilter per DRY / FRESH / FROZEN / CHILLER atau SLOC).',
      'Foto produk otomatis dicariin dari SKU / nama produk, atau klik tombol Lengkapi Gambar Online.',
      'Mau buang SKU tertentu? Centang beberapa baris lalu klik Hapus Terpilih, atau hapus satu per satu pakai tombol Trash.',
    ],
    tips: 'Leader bisa langsung centang SKU dari halaman Master SKU lalu klik Tarik ke Leader Pull biar gak ngetik ulang.',
  },
  {
    id: 'leader_pull',
    title: '3. Leader Pull — Bagi Tugas ke IC (DRY) & QA (Perishable)',
    roles: ['super_admin', 'leader_hub'],
    targetTab: 'leader_pull',
    icon: Send,
    summary: 'Tarik SKU prioritas dan tugaskan ke PIC IC atau QA biar langsung muncul di HP mereka.',
    steps: [
      'Pilih SKU dari daftar Master SKU, tentuin PIC (IC buat DRY, QA buat Fresh/Frozen/Chiller), periode, & catatan leader.',
      'Klik Gas Tarik Assignment -> tugas langsung nongol di menu Counting PIC bersangkutan dan ngirim notifikasi suara + popup.',
      'Assignment yang salah tarik bisa dihapus permanen atau dibatalin langsung dari tabel bawah.',
    ],
    tips: 'Aktifin Auto-Sync di Sync AppSheet kalau lu mau setiap Leader Pull otomatis kekirim ke Google Sheets / AppSheet juga.',
  },
  {
    id: 'counting',
    title: '4. Counting Lapangan (IC & QA) + Wajib Foto GPS & Alasan Gap',
    roles: ['super_admin', 'ic', 'qa'],
    targetTab: 'counting',
    icon: Smartphone,
    summary: 'Hitung Fisik Good, Fisik Bad, & Sales. Sistem otomatis nentuin Match, Gap Plus (+), atau Gap Minus (-).',
    steps: [
      'Pilih tugas di tab Belum Dihitung atau tembak langsung pakai tombol Scan Barcode.',
      'Masukin angka Fisik Good, Fisik Bad, dan Sales Qty. Rumus otomatis: Total Fisik − Available System = Gap (+/-).',
      'Pilih konteks jalur stok (Opname Umum 30h / Inbound WMS / Sales Display 14h) + isi Expired Date buat cek otomatis aman/enggaknya barang.',
      'Kalau ada Gap (+/-), SLOC Unmatch, atau SKU Bad -> WAJIB ambil foto bukti (otomatis ke-watermark jam WIB + koordinat GPS) dan isi alasan yang jelas!',
    ],
    tips: 'Jangan asal bypass cepat (<8 detik) atau ngisi 1 ED buat semua barang ya, karena sistem punya deteksi anti-fraud buat laporan ke Leader & TA.',
  },
  {
    id: 'wms_scan',
    title: '5. Mode Scan WMS Terpisah (Inbound, Putaway & Replenish)',
    roles: ['super_admin', 'leader_hub', 'ta_leader', 'ta_mobile', 'ic', 'qa'],
    targetTab: 'warehouse_ops',
    icon: ScanBarcode,
    summary: 'Menu terpisah buat scan keluar-masuk barang gudang tanpa ganggu data atau antrean DCC Counting lu.',
    steps: [
      'Buka menu Scan WMS -> pilih mode INBOUND (terima barang), PUTAWAY (staging ke rak), atau REPLENISH (reserve ke display).',
      'Scan barcode / ketik SKU -> otomatis ngisi nama barang & cek aturan ED WMS (DRY min 90h, Perishable min 30h untuk Inbound; 14h buat Sales).',
      'Foto bukti dengan timestamp WIB + GPS (opsional) lalu Catat. Semua log bisa diekspor ke Excel (.xlsx).',
    ],
    tips: 'Data Scan WMS punya tabel sendiri di database dan ikut masuk ke Workbook 8-Sheet AppSheet (sheet WAREHOUSE_SCANS).',
  },
  {
    id: 'ta_audit',
    title: '6. Technical Audit Hub JBG — Validasi, Bukti & Antrean Recount',
    roles: ['super_admin', 'ta_leader', 'ta_mobile'],
    targetTab: 'ta_audit',
    icon: ShieldCheck,
    summary: 'Role Technical Audit Hub JBG ngecek semua hasil counting, foto GPS, & flag anomali sebelum status jadi CLEARED.',
    steps: [
      'Buka TA Audit Hub -> cek antrean transaksi yang udah disubmit IC/QA.',
      'Klik Foto buat cek watermark jam WIB & lokasi GPS, lalu klik Audit buat pilih CLEARED / NOT CLEARED dan APPROVED / RECOUNT_REQUIRED.',
      'Kalau dipilih RECOUNT_REQUIRED, otomatis kebentuk tiket di tab Permintaan Recount biar ditarik ulang sama Leader.',
    ],
    tips: 'Super Admin punya tombol Hapus di tab Riwayat Audit buat bersihin data audit uji coba atau salah input.',
  },
  {
    id: 'msltc_projects',
    title: '7. MSLTC v5, DCC Asset, DCC Basket & Cleansing DDN (Full Real DB)',
    roles: ['super_admin', 'leader_hub', 'ta_leader', 'ta_mobile'],
    targetTab: 'legacy_msltc',
    icon: Share2,
    summary: 'Semua aset hub, keranjang Halal/Non-Halal, dan dokumen DDN kesimpen real di PostgreSQL tanpa data demo.',
    steps: [
      'Buka menu MSLTC v5 & Asset lalu pilih sub-tab DCC Asset Hub, DCC Basket Hub, atau Cleansing DDN.',
      'Tambah atau update fisik barang/keranjang real di hub lu, atau klik Sync MSLTC v5 + AppSheet buat narik temuan gap jadi DDN otomatis.',
      'Klik Download Excel (.xlsx) kapan aja buat dapetin laporan rapi buat tim pusat.',
    ],
    tips: 'Keranjang Biru (Halal) gak boleh pernah kecampur sama produk non-halal/pet food ya!',
  },
  {
    id: 'reset_appsheet',
    title: '8. Jadwal Reset WIB, Hapus Data & Workbook 8-Sheet AppSheet',
    roles: ['super_admin', 'leader_hub', 'ta_leader'],
    targetTab: 'super_admin',
    icon: Trash2,
    summary: 'Atur kapan & jam berapa database otomatis ke-reset, download Workbook 8-Sheet AppSheet, dan salin Code.gs.',
    steps: [
      'Masuk ke Super Admin -> tab Reset Data & Jadwal (WIB) buat atur auto-reset Harian/Mingguan/Bulanan atau reset manual pakai cutoff tanggal/jam.',
      'Klik tombol Sync AppSheet di sidebar/tools -> klik Workbook 8-Sheet AppSheet buat download file .xlsx siap pakai di AppSheet Counting & WMS.',
      'Masih di Super Admin tab Apps Script & AppSheet Blueprint, lu bisa langsung download Code.gs terbaru.',
    ],
    tips: 'Reset Master SKU atau Semua Operasional cuma kebuka buat Super Admin biar data aman dari salah pencet.',
  },
  {
    id: 'chat_music',
    title: '9. JBG Chat, Live Presence (Siapa Online) & Musik Bareng',
    roles: ['super_admin', 'ta_leader', 'ta_mobile', 'leader_hub', 'ic', 'qa'],
    targetTab: 'jbg_chat',
    icon: MessageSquare,
    summary: 'Ngobrol tim per channel/DM, liat siapa aja yang lagi login & buka menu apa, plus setel musik bareng se-Hub!',
    steps: [
      'Klik JBG Chat & Musik buat ngobrol di Channel Hub, Channel Role, atau DM 1-on-1 lengkap sama lampiran gambar.',
      'Di bagian atas JBG Chat ada panel Musik Hub Bareng: pilih radio Lo-Fi/Beat bawaan atau tempel link stream HTTPS lalu klik Play -> semua akun yang login denger lagu yang sama secara sinkron!',
      'Di pojok kanan bawah ada tombol Tim Online buat ngintip siapa aja yang aktif dan lagi buka menu mana, plus notif mengambang + bunyi kalau ada pesan/tugas baru.',
    ],
    tips: 'Kalau browser nahan suara musik pas baru buka web, tinggal klik tombol Aktifin Suara di mini-player pojok kanan bawah.',
  },
];

export const TutorialView: React.FC<TutorialViewProps> = ({
  userRole,
  hubCode,
  onNavigateTab,
}) => {
  const [roleFilter, setRoleFilter] = useState<'ALL' | OfficialRole>(userRole);

  const visibleGuides = GUIDE_STEPS.filter(
    (g) => roleFilter === 'ALL' || g.roles.includes(roleFilter)
  );

  return (
    <div className="space-y-5 text-slate-900">
      <div className="bg-slate-900 rounded-3xl p-5 sm:p-6 text-white border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="text-xs text-sky-300 font-semibold">
            HUB {hubCode} · Panduan Operasional Lengkap ({OFFICIAL_ROLES[userRole].label})
          </div>
          <h2 className="text-xl sm:text-2xl font-bold mt-1 flex items-center gap-2">
            <HelpCircle className="w-6 h-6 text-amber-400" />
            <span>Tutorial Lengkap TA HUB DCC JBG — Sat-Set Siap Kerja!</span>
          </h2>
          <p className="text-xs text-slate-300 mt-1">
            Bingung alurnya gimana? Pilih role lu di bawah buat liat langkah paling simpel dari upload Excel sampai Audit &amp; Sync AppSheet.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setRoleFilter('ALL')}
            className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer ${
              roleFilter === 'ALL' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            Semua Modul ({GUIDE_STEPS.length})
          </button>
          {(Object.keys(OFFICIAL_ROLES) as OfficialRole[]).map((rk) => (
            <button
              key={rk}
              type="button"
              onClick={() => setRoleFilter(rk)}
              className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer ${
                roleFilter === rk ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {OFFICIAL_ROLES[rk].shortLabel}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {visibleGuides.map((g) => {
          const Icon = g.icon;
          const canJump = canUserAccessTab(userRole, g.targetTab);
          return (
            <div
              key={g.id}
              className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs flex flex-col justify-between space-y-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className="font-bold text-sm sm:text-base text-slate-900">{g.title}</h3>
                  </div>
                </div>

                <p className="text-xs text-slate-600 leading-relaxed">{g.summary}</p>

                <ul className="space-y-2 text-xs text-slate-800">
                  {g.steps.map((st, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span className="leading-snug">{st}</span>
                    </li>
                  ))}
                </ul>

                <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-[11px] text-amber-950">
                  <strong>Tips Lapangan:</strong> {g.tips}
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1">
                  {g.roles.map((r) => (
                    <span key={r} className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                      {OFFICIAL_ROLES[r].shortLabel}
                    </span>
                  ))}
                </div>
                {canJump && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab(g.targetTab)}
                    className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <span>Buka Menu</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
