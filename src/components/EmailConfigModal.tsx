import React, { useState } from 'react';
import {
  Mail,
  X,
  CheckCircle2,
  Send,
  AlertTriangle,
  Settings,
  ShieldCheck,
  Clock,
  ExternalLink
} from 'lucide-react';
import { EmailSettings, EmailLog } from '../types';

interface EmailConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: EmailSettings;
  onSaveSettings: (settings: EmailSettings) => Promise<void>;
  logs: EmailLog[];
  onSendTestEmail: (recipient: string) => Promise<void>;
}

export const EmailConfigModal: React.FC<EmailConfigModalProps> = ({
  isOpen,
  onClose,
  settings,
  onSaveSettings,
  logs,
  onSendTestEmail,
}) => {
  const [formData, setFormData] = useState<EmailSettings>(settings);
  const [isSaving, setIsSaving] = useState(false);
  const [isSendingTest, setIsSendingTest] = useState(false);
  const [testSentSuccess, setTestSentSuccess] = useState(false);

  if (!isOpen) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      await onSaveSettings(formData);
      alert('Pengaturan integrasi email otomatis berhasil disimpan.');
    } catch (e: any) {
      alert(`Gagal menyimpan pengaturan: ${e.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleTriggerTest = async () => {
    setIsSendingTest(true);
    setTestSentSuccess(false);
    try {
      await onSendTestEmail(formData.recipients);
      setTestSentSuccess(true);
      setTimeout(() => setTestSentSuccess(false), 4000);
    } catch (e: any) {
      alert(`Gagal mengirim test email: ${e.message}`);
    } finally {
      setIsSendingTest(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-xl w-full shadow-2xl border border-slate-200 overflow-hidden my-6 animate-scaleUp">
        {/* Header */}
        <div className="p-5 bg-gradient-to-r from-blue-900 to-indigo-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-blue-500/20 border border-blue-400/30">
              <Mail className="w-5 h-5 text-blue-300" />
            </div>
            <div>
              <h3 className="font-bold text-base">Integrasi Notifikasi Email Otomatis</h3>
              <p className="text-xs text-blue-200">
                Peringatan instan saat ada barang selisih, screening selesai, atau DCC disahkan
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-blue-300 hover:text-white p-1 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <form onSubmit={handleSave} className="p-5 space-y-5">
          {/* Email Recipients */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Email Penerima Notifikasi (Bisa multi-email, pisahkan dengan koma):
            </label>
            <input
              type="text"
              required
              value={formData.recipients}
              onChange={(e) => setFormData({ ...formData, recipients: e.target.value })}
              placeholder="ta.audit@warehouse.com, leader.ic@warehouse.com, qa.hub@company.com"
              className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium"
            />
            <span className="text-[11px] text-slate-400 mt-1 block">
              Email akan dikirimkan otomatis ke Technical Audit, Leader, dan QA Hub.
            </span>
          </div>

          {/* Trigger Toggles */}
          <div className="space-y-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
              Kondisi Pemicu Pengiriman Otomatis (Triggers)
            </h4>

            {/* Toggle 1: Discrepancy Alert */}
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={formData.notifyOnDiscrepancy}
                onChange={(e) => setFormData({ ...formData, notifyOnDiscrepancy: e.target.checked })}
                className="mt-0.5 rounded text-blue-600 focus:ring-blue-500 w-4 h-4"
              />
              <div className="text-xs">
                <span className="font-bold text-slate-800">Alert Selisih Fisik (Minus / Surplus / Bad Evidence / LBH)</span>
                <p className="text-slate-500 text-[11px]">
                  Kirim email peringatan instan ketika Stockkeeper menemukan kuantitas tidak cocok dengan sistem.
                </p>
              </div>
            </label>

            {/* Toggle 2: Batch Complete */}
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={formData.notifyOnBatchComplete}
                onChange={(e) => setFormData({ ...formData, notifyOnBatchComplete: e.target.checked })}
                className="mt-0.5 rounded text-blue-600 focus:ring-blue-500 w-4 h-4"
              />
              <div className="text-xs">
                <span className="font-bold text-slate-800">Notifikasi Batch Screening 100% Selesai</span>
                <p className="text-slate-500 text-[11px]">
                  Kirim email kepada Leader dan TA bahwa seluruh SKU dalam dokumen telah selesai di-screening.
                </p>
              </div>
            </label>

            {/* Toggle 3: TA Approval */}
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={formData.notifyOnTaApproval}
                onChange={(e) => setFormData({ ...formData, notifyOnTaApproval: e.target.checked })}
                className="mt-0.5 rounded text-blue-600 focus:ring-blue-500 w-4 h-4"
              />
              <div className="text-xs">
                <span className="font-bold text-slate-800">Konfirmasi Kelayakan DCC MSLTC Approved</span>
                <p className="text-slate-500 text-[11px]">
                  Kirim laporan final kepada manajemen bahwa Technical Audit telah menyetujui transfer aman.
                </p>
              </div>
            </label>
          </div>

          {/* Test Email Button */}
          <div className="flex items-center justify-between p-3.5 bg-blue-50 border border-blue-200 rounded-xl">
            <div>
              <span className="text-xs font-bold text-blue-900 block">Uji Coba Pengiriman Email</span>
              <span className="text-[11px] text-blue-700">Kirim simulasi email laporan DCC TA ke alamat di atas</span>
            </div>
            <button
              type="button"
              onClick={handleTriggerTest}
              disabled={isSendingTest}
              className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-lg transition-colors flex items-center gap-1.5 shadow-sm"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{isSendingTest ? 'Mengirim...' : 'Kirim Test Email'}</span>
            </button>
          </div>

          {testSentSuccess && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold rounded-xl flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>Email berhasil dikirim dan dicatat pada riwayat server!</span>
            </div>
          )}

          {/* Email Logs History */}
          <div>
            <h4 className="text-xs font-bold text-slate-700 mb-2 flex items-center justify-between">
              <span>Riwayat Pengiriman Email (Logs)</span>
              <span className="text-[10px] text-slate-400 font-normal">{logs.length} Log Terkirim</span>
            </h4>
            <div className="max-h-36 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100 text-xs">
              {logs.length === 0 ? (
                <div className="p-4 text-center text-slate-400 text-[11px]">
                  Belum ada log email yang dikirim.
                </div>
              ) : (
                logs.map((log) => (
                  <div key={log.id} className="p-2.5 bg-white hover:bg-slate-50">
                    <div className="flex justify-between items-center text-[10px]">
                      <span className="font-bold text-slate-800">{log.type}</span>
                      <span className="text-slate-400">{log.timestamp}</span>
                    </div>
                    <p className="text-slate-600 font-medium text-[11px] mt-0.5">{log.subject}</p>
                    <span className="text-[10px] text-slate-400">Kepada: {log.recipient}</span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Modal Actions */}
          <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
            >
              Tutup
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-500 rounded-xl shadow-md transition-colors"
            >
              {isSaving ? 'Menyimpan...' : 'Simpan Pengaturan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
