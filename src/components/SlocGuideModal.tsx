import React, { useState } from 'react';
import {
  BookOpen,
  X,
  Search,
  CheckCircle2,
  AlertTriangle,
  Layers,
  Thermometer,
  ShieldCheck,
  ChevronRight,
  Info
} from 'lucide-react';
import { decodeSlocCode } from '../utils/slocDecoder';

interface SlocGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialCode?: string;
}

export const SlocGuideModal: React.FC<SlocGuideModalProps> = ({
  isOpen,
  onClose,
  initialCode = 'L1-AMD-F4-T3-7',
}) => {
  const [testCode, setTestCode] = useState(initialCode);
  const decoded = decodeSlocCode(testCode || 'L1-AMD-F4-T3-7');

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-3xl w-full shadow-2xl border border-slate-200 overflow-hidden my-4 max-h-[90vh] flex flex-col animate-scaleUp">
        {/* Header */}
        <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 text-white p-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-500/20 border border-blue-400/30 flex items-center justify-center">
              <BookOpen className="w-5 h-5 text-blue-300" />
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold tracking-widest text-blue-300">
                Dokumen Standar Technical Audit Versi 2.0
              </span>
              <h3 className="font-extrabold text-lg sm:text-xl">
                SLOC Decode &amp; Enforcement Guide
              </h3>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-300 hover:text-white p-1 rounded-lg"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 overflow-y-auto space-y-6 text-xs text-slate-700 leading-relaxed flex-1">
          {/* Interactive Live Decoder Box */}
          <div className="bg-gradient-to-br from-blue-50 to-indigo-50/60 p-4 sm:p-5 rounded-2xl border border-blue-200 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="font-bold text-xs uppercase tracking-wider text-blue-900 flex items-center gap-1.5">
                <Search className="w-4 h-4 text-blue-600" />
                <span>Decoder Interaktif Kode SLOC Fisik</span>
              </span>
              <span className="text-[11px] font-semibold text-blue-600 bg-white px-2 py-0.5 rounded border border-blue-200">
                Strict Assessment
              </span>
            </div>

            <div className="flex items-center gap-2 mt-2">
              <input
                type="text"
                value={testCode}
                onChange={(e) => setTestCode(e.target.value.toUpperCase())}
                placeholder="Misal: L1-FRZ-CF1-K1-T2-2 atau L1-AMD-F4-T3-7"
                className="flex-1 py-2 px-3 text-sm font-mono font-bold uppercase bg-white border border-blue-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-900"
              />
            </div>

            {/* Quick example badges */}
            <div className="flex flex-wrap items-center gap-1.5 mt-2">
              <span className="text-[10px] text-slate-500">Contoh Cepat:</span>
              {['L1-AMF-RF1-T5-7', 'L1-FRZ-CF1-K1-T2-2', 'L1-AMD-F4-T3-7', 'L1-AMF-RP1-T1-1', 'L1-CHL-DC1-T2-4'].map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setTestCode(code)}
                  className="font-mono text-[10px] font-semibold px-2 py-0.5 rounded bg-white text-blue-700 border border-blue-200 hover:bg-blue-100 transition-colors"
                >
                  {code}
                </button>
              ))}
            </div>

            {/* Decoded Breakdown Cards */}
            <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2 pt-3 border-t border-blue-200/60">
              <div className="bg-white p-2.5 rounded-xl border border-blue-100">
                <span className="text-[10px] text-slate-400 uppercase font-semibold">1. Lantai / Level</span>
                <p className="font-bold text-slate-800 text-xs mt-0.5">{decoded.levelName}</p>
              </div>

              <div className="bg-white p-2.5 rounded-xl border border-blue-100">
                <span className="text-[10px] text-slate-400 uppercase font-semibold">2. Environment</span>
                <p className="font-bold text-indigo-700 text-xs mt-0.5">{decoded.environmentName}</p>
                <span className="text-[10px] text-slate-500 font-medium">({decoded.temperature})</span>
              </div>

              <div className="bg-white p-2.5 rounded-xl border border-blue-100">
                <span className="text-[10px] text-slate-400 uppercase font-semibold">3. Tipe Fixture</span>
                <p className="font-bold text-slate-800 text-xs mt-0.5">{decoded.fixtureName}</p>
              </div>

              <div className="bg-white p-2.5 rounded-xl border border-blue-100">
                <span className="text-[10px] text-slate-400 uppercase font-semibold">4. Posisi / Slot</span>
                <p className="font-bold text-emerald-700 text-xs mt-0.5">
                  {decoded.column ? `${decoded.column}, ` : ''}
                  {decoded.tierPosition || 'Slot Rak'}
                </p>
              </div>
            </div>

            {/* Decoded Physical Instruction */}
            <div className="mt-3 p-3 bg-white rounded-xl border border-blue-200 text-xs">
              <span className="text-slate-500 block text-[10px] uppercase font-bold">Panduan Lokasi Fisik Toko:</span>
              <p className="font-semibold text-slate-800 mt-0.5">{decoded.description}</p>
              <p className="text-[11px] text-blue-700 mt-1 italic">
                Contoh SKU valid: {decoded.validSkuExamples}
              </p>
            </div>
          </div>

          {/* Golden Rules of SLOC Enforcement */}
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 space-y-2">
            <h4 className="font-extrabold text-sm text-rose-800 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-rose-600" />
              <span>Prinsip Utama Enforcement SLOC (STRICT ZERO TOLERANCE)</span>
            </h4>
            <p className="text-[11px] text-rose-700">
              Per revisi terbaru Standard Versi 2.0: <strong>Seluruh SLOC dinilai STRICT</strong>. Setiap produk WAJIB berada tepat di SLOC-nya tanpa toleransi pergeseran. Ada sekat ataupun belum ada sekat, penilaian tetap strict.
            </p>
            <ul className="list-disc pl-5 space-y-1 text-[11px] text-rose-800 font-medium">
              <li>
                <strong>Creeping Masuk / Keluar = UNMATCH!</strong> Jika barang geser ke SLOC tetangga, otomatis dinilai Unmatch untuk SLOC asal dan SLOC tujuan.
              </li>
              <li>
                <strong>Barang tidak boleh disebar:</strong> Jika rak penuh, kelebihan barang wajib dipindahkan ke <em>buffer stock</em> atau pallet, bukan digeser ke slot sebelah.
              </li>
              <li>
                <strong>Chest Freezer WAJIB Sekat Impraboard:</strong> Tingkat 1 (Criss-Cross menyilang) &amp; Tingkat 2 (Divider 4–8 SLOC per keranjang).
              </li>
              <li>
                <strong>Label Wajib Terbaca:</strong> Jika label buram, basah, sobek, atau hilang, wajib difoto dan dilaporkan sebagai <em>Unmatch SLOC</em>.
              </li>
            </ul>
          </div>

          {/* Table Environment Standards */}
          <div>
            <h4 className="font-bold text-slate-800 text-sm mb-2">Tabel Segmen ke-2: Kode Environment &amp; Suhu</h4>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-[11px]">
                <thead className="bg-slate-100 text-slate-700 font-bold">
                  <tr>
                    <th className="py-2 px-3">Kode</th>
                    <th className="py-2 px-3">Nama</th>
                    <th className="py-2 px-3">Suhu</th>
                    <th className="py-2 px-3">Contoh SKU</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="py-2 px-3 font-bold font-mono text-blue-700">AMD</td>
                    <td className="py-2 px-3 font-semibold">Ambient Dry</td>
                    <td className="py-2 px-3">Suhu Ruang</td>
                    <td className="py-2 px-3 text-slate-600">Grocery kering, snack, HBA, household, non-food</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-bold font-mono text-blue-700">CHL</td>
                    <td className="py-2 px-3 font-semibold">Chilled / Chiller</td>
                    <td className="py-2 px-3">2 – 8 °C</td>
                    <td className="py-2 px-3 text-slate-600">Dairy, RTD chilled, fresh meat tray, telur</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-bold font-mono text-blue-700">FRZ</td>
                    <td className="py-2 px-3 font-semibold">Frozen / Freezer</td>
                    <td className="py-2 px-3">&le; -18 °C</td>
                    <td className="py-2 px-3 text-slate-600">Ice cream, frozen meat, seafood, nugget, dimsum</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-bold font-mono text-blue-700">AMF</td>
                    <td className="py-2 px-3 font-semibold">Ambient Fresh</td>
                    <td className="py-2 px-3">18 – 25 °C</td>
                    <td className="py-2 px-3 text-slate-600">Buah-buahan, Telur, Sayuran segar, Roti</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Visual Fixture & Rack Diagram Cards */}
          <div>
            <h4 className="font-bold text-slate-800 text-sm mb-2 flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-indigo-600" />
              <span>Visual Standar Penataan Rak &amp; Sekat SLOC</span>
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px]">
              {/* Rak Dry / Coldroom */}
              <div className="p-3 rounded-xl border border-amber-200 bg-amber-50/50 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-amber-900">Rak Dry / Coldroom (F / CR)</span>
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white border border-amber-200 text-amber-800">
                    L1-AMD-F4-T3-7
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1 bg-white p-2 rounded-lg border border-amber-200 font-mono text-[9px] text-center">
                  <div className="p-1 bg-amber-100 rounded border border-amber-300 font-bold text-amber-900">T1_1</div>
                  <div className="p-1 bg-amber-100 rounded border border-amber-300 font-bold text-amber-900">T1_2</div>
                  <div className="p-1 bg-amber-100 rounded border border-amber-300 font-bold text-amber-900">T1_3</div>
                  <div className="p-1 bg-amber-100 rounded border border-amber-300 font-bold text-amber-900">T1_4</div>
                  <div className="p-1 bg-slate-50 rounded border border-slate-200 text-slate-600">T2_1</div>
                  <div className="p-1 bg-blue-600 rounded border border-blue-700 font-bold text-white">T2_2 ✓</div>
                  <div className="p-1 bg-rose-100 rounded border border-rose-300 text-rose-700">Geser ✕</div>
                  <div className="p-1 bg-slate-50 rounded border border-slate-200 text-slate-600">T2_4</div>
                </div>
                <p className="text-slate-600">
                  1 slot = 1 SKU/SLOC sesuai sistem. Geser ke slot sebelah dihitung Unmatch (Creeping).
                </p>
              </div>

              {/* Chest Freezer */}
              <div className="p-3 rounded-xl border border-sky-200 bg-sky-50/50 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sky-900">Chest Freezer (CF) · Sekat Wajib</span>
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white border border-sky-200 text-sky-800">
                    L1-FRZ-CF1-K1-T2
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 bg-white p-2 rounded-lg border border-sky-200 font-mono text-[9px] text-center">
                  <div className="p-1.5 bg-sky-100 rounded border border-sky-300 font-bold text-sky-900">
                    T1 Criss-Cross<br />(Sekat Impraboard)
                  </div>
                  <div className="p-1.5 bg-cyan-100 rounded border border-cyan-300 font-bold text-cyan-900">
                    T2 Keranjang<br />(4–8 SLOC/Basket)
                  </div>
                </div>
                <p className="text-slate-600">
                  Suhu &le; -18 °C. Produk frozen tidak boleh menumpuk melewati garis load limit freezer.
                </p>
              </div>

              {/* Display Chiller */}
              <div className="p-3 rounded-xl border border-teal-200 bg-teal-50/50 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-teal-900">Display Chiller (DC) · 2–8 °C</span>
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white border border-teal-200 text-teal-800">
                    L1-CHL-DC1-T2-4
                  </span>
                </div>
                <p className="text-slate-600">
                  Dairy, yogurt, &amp; daging tray wajib FEFO (ED terdekat di depan) dan label harga/SLOC kering terbaca.
                </p>
              </div>

              {/* Ambient Fresh & Pallet */}
              <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/50 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-emerald-900">Ambient Fresh &amp; Pallet (RF/RT/PL)</span>
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white border border-emerald-200 text-emerald-800">
                    L1-AMF-RF1-T5-7
                  </span>
                </div>
                <p className="text-slate-600">
                  Telur/buah/roti dipisahkan dari barang berbau tajam. Surplus pallet masuk area buffer berlabel SLOC.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs rounded-xl transition-colors"
          >
            Tutup Panduan
          </button>
        </div>
      </div>
    </div>
  );
};
