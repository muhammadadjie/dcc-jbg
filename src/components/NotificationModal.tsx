import React from 'react';
import {
  Bell,
  X,
  CheckCircle2,
  AlertTriangle,
  UploadCloud,
  Mail,
  ShieldCheck,
  Clock,
  Trash2
} from 'lucide-react';
import { ActivityNotification } from '../types';

interface NotificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  notifications: ActivityNotification[];
  onMarkAllAsRead: () => void;
  onClearNotifications: () => void;
}

export const NotificationModal: React.FC<NotificationModalProps> = ({
  isOpen,
  onClose,
  notifications,
  onMarkAllAsRead,
  onClearNotifications,
}) => {
  if (!isOpen) return null;

  const getIcon = (type: string) => {
    switch (type) {
      case 'upload':
        return <UploadCloud className="w-4 h-4 text-blue-600" />;
      case 'screening':
        return <CheckCircle2 className="w-4 h-4 text-emerald-600" />;
      case 'discrepancy':
        return <AlertTriangle className="w-4 h-4 text-rose-600" />;
      case 'ta_approval':
        return <ShieldCheck className="w-4 h-4 text-indigo-600" />;
      case 'email_alert':
        return <Mail className="w-4 h-4 text-purple-600" />;
      default:
        return <Bell className="w-4 h-4 text-slate-600" />;
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[80vh] animate-scaleUp">
        {/* Header */}
        <div className="p-4 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bell className="w-5 h-5 text-blue-400" />
            <h3 className="font-bold text-base">Notifikasi &amp; Aktivitas Real-Time</h3>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Action bar */}
        <div className="p-3 bg-slate-50 border-b border-slate-200 flex justify-between items-center text-xs">
          <span className="text-slate-500 font-medium">
            Total {notifications.length} Aktivitas
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={onMarkAllAsRead}
              className="text-blue-600 hover:text-blue-800 font-semibold"
            >
              Tandai Dibaca
            </button>
            <span className="text-slate-300">|</span>
            <button
              onClick={onClearNotifications}
              className="text-rose-600 hover:text-rose-800 font-semibold"
            >
              Hapus Semua
            </button>
          </div>
        </div>

        {/* List */}
        <div className="p-4 overflow-y-auto divide-y divide-slate-100 flex-1">
          {notifications.length === 0 ? (
            <div className="py-10 text-center text-slate-400 text-xs">
              Belum ada riwayat aktivitas notifikasi.
            </div>
          ) : (
            notifications.map((item) => (
              <div
                key={item.id}
                className={`py-3 first:pt-0 last:pb-0 flex items-start gap-3 ${
                  !item.read ? 'bg-blue-50/40 -mx-4 px-4 rounded-xl' : ''
                }`}
              >
                <div className="p-2 rounded-xl bg-slate-100 mt-0.5">
                  {getIcon(item.type)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-1">
                    <h4 className="font-bold text-xs text-slate-800">{item.title}</h4>
                    <span className="text-[10px] text-slate-400 flex items-center gap-0.5 flex-shrink-0">
                      <Clock className="w-3 h-3" />
                      {item.createdAt ? 'Baru saja' : 'Real-time'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{item.message}</p>
                  {item.sku && (
                    <span className="inline-block mt-1 font-mono text-[10px] bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded font-semibold">
                      SKU: {item.sku}
                    </span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="p-3 bg-slate-50 border-t border-slate-200 text-center">
          <button
            onClick={onClose}
            className="w-full py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-xs rounded-xl transition-colors"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
