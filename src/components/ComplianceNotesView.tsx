import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsPDF from 'jspdf';
import {
  ClipboardCheck,
  Lock,
  Users,
  Plus,
  Search,
  Pin,
  Download,
  Upload,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Send,
  ShieldAlert,
  MessageSquareWarning,
  ArrowRightLeft,
  Camera,
  Share2,
  FileText,
  Loader2,
  Eye,
  Calendar,
  Clock,
  Check,
  X,
  Sparkles,
} from 'lucide-react';
import { HubComplianceTaskRecord, HubNoteRecord, OfficialRole, UserProfile } from '../types';
import { apiFetch } from '../utils/dccApi';
import { OFFICIAL_ROLES } from '../utils/rolePermissions';
import { formatWibTimestamp } from '../utils/appsheetSync';
import { triggerErrorHaptic, triggerSuccessHaptic } from '../utils/haptics';

interface ComplianceNotesViewProps {
  hubCode: string;
  currentUid: string;
  userName: string;
  userRole: OfficialRole;
}

type ModuleSubTab = 'compliance' | 'schedule_req' | 'notes';

const COLOR_SWATCHES: Array<{ id: string; label: string; cardClass: string; badgeClass: string }> = [
  { id: 'slate', label: 'Netral', cardClass: 'bg-white border-slate-200', badgeClass: 'bg-slate-100 text-slate-700' },
  { id: 'blue', label: 'Biru Ops', cardClass: 'bg-blue-50/70 border-blue-200', badgeClass: 'bg-blue-100 text-blue-800' },
  { id: 'amber', label: 'Kuning Note', cardClass: 'bg-amber-50/80 border-amber-200', badgeClass: 'bg-amber-100 text-amber-800' },
  { id: 'emerald', label: 'Hijau Aman', cardClass: 'bg-emerald-50/70 border-emerald-200', badgeClass: 'bg-emerald-100 text-emerald-800' },
  { id: 'rose', label: 'Merah Penting', cardClass: 'bg-rose-50/70 border-rose-200', badgeClass: 'bg-rose-100 text-rose-800' },
];

const SOP_VIOLATION_SAMPLES = [
  {
    title: 'PELANGGARAN SOP: Koli Expired Tercampur di Rak Ambient Dry',
    desc: 'Ditemukan 3 karton susu UHT ED sudah lewat tanggal di rak F1-AMD tanpa tanda karantina.',
    priority: 'URGENT',
    ticketType: 'COMPLIANCE',
    relatedSku: '10048210',
    relatedSloc: 'L1-AMD-F1-T2_1',
  },
  {
    title: 'KOMPLAIN: Label SLoc Rusak dan Tidak Terbaca di Area Chiller',
    desc: 'Barang fresh dairy diletakkan di SLoc DC2 tapi label barcode terkelupas basah.',
    priority: 'HIGH',
    ticketType: 'KOMPLAIN',
    relatedSku: '10029311',
    relatedSloc: 'L1-CHL-DC2-T1_3',
  },
  {
    title: 'TUGAS ANTAR ROLE: Recount Darurat Selisih Minus 5 Pcs Snack',
    desc: 'IC minta tolong TA untuk audit ulang keranjang transit karena selisih minus signifikan.',
    priority: 'HIGH',
    ticketType: 'TUGAS_ANTAR_ROLE',
    relatedSku: '10011982',
    relatedSloc: 'L1-AMD-F3-T1_2',
  },
];

async function compressEvidenceImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('File bukan gambar valid.'));
      img.onload = () => {
        const maxSide = 900;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas tidak tersedia.'));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function getInitials(name?: string | null): string {
  const parts = String(name || 'U').trim().split(/\s+/);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || 'U';
}

export const ComplianceNotesView: React.FC<ComplianceNotesViewProps> = ({
  hubCode,
  currentUid,
  userName,
  userRole,
}) => {
  const [subTab, setSubTab] = useState<ModuleSubTab>('compliance');
  const [teamUsers, setTeamUsers] = useState<UserProfile[]>([]);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [shakeSection, setShakeSection] = useState<string | null>(null);

  // --- COMPLIANCE & INTER-ROLE TASKS STATE ---
  const [tasks, setTasks] = useState<HubComplianceTaskRecord[]>([]);
  const [isLoadingTasks, setIsLoadingTasks] = useState(false);
  const [filterTicketType, setFilterTicketType] = useState<string>('ALL');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [taskSearch, setTaskSearch] = useState('');

  // Create ticket form
  const [ticketType, setTicketType] = useState<'COMPLIANCE' | 'KOMPLAIN' | 'TUGAS_ANTAR_ROLE'>('TUGAS_ANTAR_ROLE');
  const [priority, setPriority] = useState<'LOW' | 'NORMAL' | 'HIGH' | 'URGENT'>('NORMAL');
  const [ticketTitle, setTicketTitle] = useState('');
  const [ticketDesc, setTicketDesc] = useState('');
  const [targetRole, setTargetRole] = useState<string>('leader_hub');
  const [targetUid, setTargetUid] = useState<string>('');
  const [relatedSku, setRelatedSku] = useState('');
  const [relatedSloc, setRelatedSloc] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [isSavingTicket, setIsSavingTicket] = useState(false);

  // Schedule / Shift Request state
  const [scheduleDate, setScheduleDate] = useState('');
  const [requestedHour, setRequestedHour] = useState('08:00');
  const [shiftName, setShiftName] = useState('SHIFT-1 (Pagi)');
  const [scheduleNotes, setScheduleNotes] = useState('');
  const [scheduleRequests, setScheduleRequests] = useState<Array<{
    id: string;
    requesterName: string;
    requesterRole: string;
    date: string;
    hour: string;
    shift: string;
    notes: string;
    status: 'PENDING' | 'APPROVED' | 'REJECTED';
    createdAt: string;
  }>>([
    {
      id: 'SCH-1',
      requesterName: 'Andi Pratama',
      requesterRole: 'IC (Dry)',
      date: '2026-12-02',
      hour: '07:30',
      shift: 'SHIFT-1 (Pagi)',
      notes: 'Minta izin masuk lebih pagi buat persiapan count zona Dry F1.',
      status: 'PENDING',
      createdAt: new Date().toISOString(),
    },
  ]);

  // Status update inline box
  const [resolvingTicketId, setResolvingTicketId] = useState<string | null>(null);
  const [resolutionText, setResolutionText] = useState('');

  // --- NOTED APP (STRICT PRIVATE BY DEFAULT) STATE ---
  const [notes, setNotes] = useState<HubNoteRecord[]>([]);
  const [isLoadingNotes, setIsLoadingNotes] = useState(false);
  const [noteScope, setNoteScope] = useState<'ALL_ACCESSIBLE' | 'MINE_ONLY' | 'SHARED_TO_ME'>('ALL_ACCESSIBLE');
  const [noteSearch, setNoteSearch] = useState('');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteCategory, setNoteCategory] = useState('Operasional');
  const [noteColorTag, setNoteColorTag] = useState('slate');
  const [noteVisibility, setNoteVisibility] = useState<'PRIVATE' | 'SHARED_USERS' | 'SHARED_ROLE' | 'PUBLIC_HUB'>('PRIVATE');
  const [sharedUids, setSharedUids] = useState<string[]>([]);
  const [sharedRoles, setSharedRoles] = useState<string[]>([]);
  const [notePinned, setNotePinned] = useState(false);
  const [noteAttachmentName, setNoteAttachmentName] = useState<string | null>(null);
  const [noteAttachmentDataUrl, setNoteAttachmentDataUrl] = useState<string | null>(null);
  const [isSavingNote, setIsSavingNote] = useState(false);
  const [confirmDeleteNoteId, setConfirmDeleteNoteId] = useState<string | null>(null);
  const [confirmDeleteTicketId, setConfirmDeleteTicketId] = useState<string | null>(null);

  const importFileRef = useRef<HTMLInputElement>(null);
  const evidenceFileRef = useRef<HTMLInputElement>(null);

  const triggerShake = (key: string, msg: string) => {
    triggerErrorHaptic();
    setShakeSection(key);
    setFeedback({ type: 'error', text: msg });
    setTimeout(() => setShakeSection((curr) => (curr === key ? null : curr)), 450);
  };

  const loadDirectory = useCallback(async () => {
    try {
      const res = await apiFetch<{ users: UserProfile[] }>('/api/dcc/users');
      setTeamUsers(res.users || []);
    } catch {
      // optional
    }
  }, []);

  const loadComplianceTasks = useCallback(async () => {
    setIsLoadingTasks(true);
    try {
      const params = new URLSearchParams({ hubCode });
      if (filterTicketType !== 'ALL') params.set('ticketType', filterTicketType);
      if (filterStatus !== 'ALL') params.set('status', filterStatus);
      const res = await apiFetch<{ tasks: HubComplianceTaskRecord[] }>(
        `/api/dcc/compliance-tasks?${params.toString()}`
      );
      setTasks(res.tasks || []);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Gagal memuat daftar compliance & tugas.' });
    } finally {
      setIsLoadingTasks(false);
    }
  }, [hubCode, filterTicketType, filterStatus]);

  const loadNotes = useCallback(async () => {
    setIsLoadingNotes(true);
    try {
      const res = await apiFetch<{ notes: HubNoteRecord[] }>(
        `/api/dcc/notes?hubCode=${encodeURIComponent(hubCode)}&scope=${noteScope}`
      );
      setNotes(res.notes || []);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Gagal memuat Noted App.' });
    } finally {
      setIsLoadingNotes(false);
    }
  }, [hubCode, noteScope]);

  useEffect(() => {
    loadDirectory();
  }, [loadDirectory]);

  useEffect(() => {
    if (subTab === 'compliance') loadComplianceTasks();
    else if (subTab === 'notes') loadNotes();
  }, [subTab, loadComplianceTasks, loadNotes]);

  const handleRandomSopViolation = () => {
    const sample = SOP_VIOLATION_SAMPLES[Math.floor(Math.random() * SOP_VIOLATION_SAMPLES.length)];
    setTicketType(sample.ticketType as any);
    setPriority(sample.priority as any);
    setTicketTitle(sample.title);
    setTicketDesc(sample.desc);
    setRelatedSku(sample.relatedSku);
    setRelatedSloc(sample.relatedSloc);
    setTargetRole('leader_hub');
    triggerSuccessHaptic();
    setFeedback({ type: 'success', text: 'Contoh simulasi pelanggaran SOP berhasil dimuat ke form!' });
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticketTitle.trim() || !ticketDesc.trim()) {
      triggerShake('ticket-form', 'Judul dan deskripsi detail wajib diisi, bos!');
      return;
    }
    setIsSavingTicket(true);
    setFeedback(null);
    try {
      const targetUser = teamUsers.find((u) => u.uid === targetUid);
      await apiFetch('/api/dcc/compliance-tasks', {
        method: 'POST',
        body: JSON.stringify({
          hubCode,
          ticketType,
          priority,
          title: ticketTitle.trim(),
          description: ticketDesc.trim(),
          targetRole,
          targetUid: targetUid || null,
          targetName: targetUser?.fullName || null,
          relatedSku: relatedSku.trim() || null,
          relatedSloc: relatedSloc.trim().toUpperCase() || null,
          evidenceUrl: evidenceUrl.trim() || null,
          dueDate: dueDate || null,
        }),
      });
      triggerSuccessHaptic();
      setTicketTitle('');
      setTicketDesc('');
      setRelatedSku('');
      setRelatedSloc('');
      setDueDate('');
      setEvidenceUrl('');
      setTargetUid('');
      setFeedback({ type: 'success', text: 'Tiket compliance berhasil dikirim ke server!' });
      await loadComplianceTasks();
    } catch (err: any) {
      triggerShake('ticket-form', err?.message || 'Gagal menyimpan tiket.');
    } finally {
      setIsSavingTicket(false);
    }
  };

  const handleUpdateTicketStatus = async (
    ticketId: string,
    nextStatus: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED',
    notesStr?: string
  ) => {
    try {
      await apiFetch(`/api/dcc/compliance-tasks/${encodeURIComponent(ticketId)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: nextStatus,
          resolutionNotes: notesStr,
        }),
      });
      triggerSuccessHaptic();
      setResolvingTicketId(null);
      setResolutionText('');
      await loadComplianceTasks();
    } catch (err: any) {
      triggerShake('ticket-list', err?.message || 'Gagal memperbarui status tiket.');
    }
  };

  const handleDeleteTicket = async (ticketId: string) => {
    try {
      await apiFetch(`/api/dcc/compliance-tasks/${encodeURIComponent(ticketId)}`, {
        method: 'DELETE',
      });
      setConfirmDeleteTicketId(null);
      triggerSuccessHaptic();
      await loadComplianceTasks();
    } catch (err: any) {
      triggerShake('ticket-list', err?.message || 'Tidak memiliki izin menghapus tiket ini.');
    }
  };

  const handleRequestSchedule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!scheduleDate || !requestedHour) {
      triggerShake('schedule-form', 'Tanggal dan jam masuk wajib diisi.');
      return;
    }
    const newReq = {
      id: `SCH-${Date.now()}`,
      requesterName: userName,
      requesterRole: OFFICIAL_ROLES[userRole]?.shortLabel || userRole,
      date: scheduleDate,
      hour: requestedHour,
      shift: shiftName,
      notes: scheduleNotes.trim() || 'Req jadwal masuk shift.',
      status: 'PENDING' as const,
      createdAt: new Date().toISOString(),
    };
    setScheduleRequests((prev) => [newReq, ...prev]);
    setScheduleNotes('');
    triggerSuccessHaptic();
    setFeedback({ type: 'success', text: 'Permintaan jadwal masuk berhasil dikirim ke Leader untuk di-approve!' });
  };

  // --- NOTED APP HANDLERS ---
  const resetNoteEditor = () => {
    setEditingNoteId(null);
    setNoteTitle('');
    setNoteContent('');
    setNoteCategory('Operasional');
    setNoteColorTag('slate');
    setNoteVisibility('PRIVATE');
    setSharedUids([]);
    setSharedRoles([]);
    setNotePinned(false);
    setNoteAttachmentName(null);
    setNoteAttachmentDataUrl(null);
  };

  const handleEditNote = (note: HubNoteRecord) => {
    setEditingNoteId(note.noteId);
    setNoteTitle(note.title);
    setNoteContent(note.content);
    setNoteCategory(note.category || 'Operasional');
    setNoteColorTag(note.colorTag || 'slate');
    setNoteVisibility((note.visibility as any) || 'PRIVATE');
    setSharedUids(note.sharedWithUids || []);
    setSharedRoles(note.sharedWithRoles || []);
    setNotePinned(Boolean(note.isPinned));
    setNoteAttachmentName(note.attachmentName || null);
    setNoteAttachmentDataUrl(note.attachmentDataUrl || null);
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim()) {
      triggerShake('note-editor', 'Judul catatan wajib diisi.');
      return;
    }
    setIsSavingNote(true);
    setFeedback(null);
    try {
      await apiFetch('/api/dcc/notes', {
        method: 'POST',
        body: JSON.stringify({
          noteId: editingNoteId || undefined,
          hubCode,
          title: noteTitle.trim(),
          content: noteContent,
          category: noteCategory,
          colorTag: noteColorTag,
          visibility: noteVisibility,
          sharedWithUids: noteVisibility === 'SHARED_USERS' ? sharedUids : [],
          sharedWithRoles: noteVisibility === 'SHARED_ROLE' ? sharedRoles : [],
          isPinned: notePinned,
          attachmentName: noteAttachmentName,
          attachmentDataUrl: noteAttachmentDataUrl,
        }),
      });
      triggerSuccessHaptic();
      setFeedback({ type: 'success', text: 'Catatan kerja berhasil disimpan dengan aman!' });
      resetNoteEditor();
      await loadNotes();
    } catch (err: any) {
      triggerShake('note-editor', err?.message || 'Gagal menyimpan catatan.');
    } finally {
      setIsSavingNote(false);
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    try {
      await apiFetch(`/api/dcc/notes/${encodeURIComponent(noteId)}`, { method: 'DELETE' });
      setConfirmDeleteNoteId(null);
      if (editingNoteId === noteId) resetNoteEditor();
      triggerSuccessHaptic();
      await loadNotes();
    } catch (err: any) {
      triggerShake('note-list', err?.message || 'Gagal menghapus catatan.');
    }
  };

  const handleImportNoteFile = async (file: File) => {
    try {
      const text = await file.text();
      setNoteTitle(file.name.replace(/\.[^.]+$/, ''));
      setNoteContent(text);
      setNoteVisibility('PRIVATE');
      setNoteAttachmentName(file.name);
      triggerSuccessHaptic();
      setFeedback({ type: 'success', text: `File "${file.name}" diimpor ke editor catatan privat.` });
    } catch {
      triggerShake('note-editor', 'Gagal membaca file.');
    }
  };

  const exportNoteFile = (note: HubNoteRecord, format: 'txt' | 'md' | 'pdf') => {
    const safeName = (note.title || 'catatan').replace(/[^a-zA-Z0-9_-]/g, '_');
    if (format === 'pdf') {
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      doc.setFontSize(14);
      doc.text(note.title, 14, 18);
      doc.setFontSize(9);
      doc.setTextColor(100);
      doc.text(
        `Penulis: ${note.authorName} (${note.authorRole}) · Hub ${note.hubCode} · ${formatWibTimestamp(
          note.updatedAt || note.createdAt
        )} WIB`,
        14,
        24
      );
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(10.5);
      const lines = doc.splitTextToSize(note.content || '-', 180);
      doc.text(lines, 14, 34);
      doc.save(`${safeName}.pdf`);
      triggerSuccessHaptic();
      return;
    }

    const body =
      format === 'md'
        ? `# ${note.title}\n\n- Kategori: ${note.category}\n- Penulis: ${note.authorName}\n\n${note.content}`
        : `${note.title}\n========================================\n${note.content}`;
    const blob = new Blob([body], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName}.${format}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    triggerSuccessHaptic();
  };

  const filteredTasks = tasks.filter((t) => {
    if (!taskSearch.trim()) return true;
    const q = taskSearch.toLowerCase();
    return (
      t.title.toLowerCase().includes(q) ||
      t.description.toLowerCase().includes(q) ||
      (t.relatedSku || '').toLowerCase().includes(q) ||
      (t.relatedSloc || '').toLowerCase().includes(q) ||
      t.fromName.toLowerCase().includes(q)
    );
  });

  const filteredNotes = notes.filter((n) => {
    if (!noteSearch.trim()) return true;
    const q = noteSearch.toLowerCase();
    return (
      n.title.toLowerCase().includes(q) ||
      n.content.toLowerCase().includes(q) ||
      n.category.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 rounded-3xl p-5 sm:p-6 text-white shadow-xl border border-indigo-500/20">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center shrink-0">
              <ClipboardCheck className="w-6 h-6 text-indigo-300" />
            </div>
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-300">
                Hub {hubCode} · Koordinasi &amp; Privasi Tim
              </span>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight mt-0.5">
                Compliance, Req Jadwal Masuk &amp; Noted Privat
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-2xl">
                Kirim temuan SOP pelanggaran, ajukan jadwal masuk jam berapa ke leader, dan simpan catatan kerja privat yang aman (hanya terlihat oleh lu).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSubTab('compliance')}
              className={`min-h-[44px] px-4 py-2 rounded-2xl text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
                subTab === 'compliance'
                  ? 'bg-white text-slate-900 shadow-lg'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              <ShieldAlert className="w-4 h-4" />
              Compliance &amp; SOP ({tasks.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('schedule_req')}
              className={`min-h-[44px] px-4 py-2 rounded-2xl text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
                subTab === 'schedule_req'
                  ? 'bg-sky-400 text-slate-950 shadow-lg'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              <Calendar className="w-4 h-4" />
              Req Jadwal Masuk ({scheduleRequests.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('notes')}
              className={`min-h-[44px] px-4 py-2 rounded-2xl text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
                subTab === 'notes'
                  ? 'bg-amber-400 text-slate-950 shadow-lg'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              <Lock className="w-4 h-4" />
              Noted App Privat ({notes.length})
            </button>
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-2xl p-3.5 border flex items-center justify-between gap-3 text-xs font-semibold ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-slate-500 hover:text-slate-800 px-2 py-1 cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {/* SUBTAB 1: COMPLIANCE & SOP VIOLATIONS */}
      {subTab === 'compliance' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={handleCreateTicket}
            className={`lg:col-span-5 bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-3.5 h-fit ${
              shakeSection === 'ticket-form' ? 'animate-input-shake border-rose-400' : ''
            }`}
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">Laporkan Tiket SOP / Compliance</h2>
                <p className="text-xs text-slate-500">Pengirim: {userName}</p>
              </div>
              <button
                type="button"
                onClick={handleRandomSopViolation}
                className="px-3 py-1.5 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
                title="Isi otomatis contoh pelanggaran SOP"
              >
                <Sparkles className="w-3.5 h-3.5" /> Random SOP Pelanggaran
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'TUGAS_ANTAR_ROLE', label: 'Tugas', icon: ArrowRightLeft },
                  { id: 'COMPLIANCE', label: 'Compliance', icon: ShieldAlert },
                  { id: 'KOMPLAIN', label: 'Komplain', icon: MessageSquareWarning },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTicketType(t.id)}
                    className={`min-h-[40px] px-2 py-1.5 rounded-xl text-[11px] font-bold border flex items-center justify-center gap-1 cursor-pointer ${
                      ticketType === t.id
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    {t.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Target Role</label>
                <select
                  value={targetRole}
                  onChange={(e) => setTargetRole(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs font-bold bg-white"
                >
                  <option value="ALL">Semua Role Hub {hubCode}</option>
                  {Object.values(OFFICIAL_ROLES).map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Prioritas</label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as any)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs font-bold bg-white"
                >
                  <option value="LOW">Low</option>
                  <option value="NORMAL">Normal</option>
                  <option value="HIGH">High</option>
                  <option value="URGENT">Urgent (Darurat)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Judul Pelanggaran / Temuan *</label>
              <input
                type="text"
                value={ticketTitle}
                onChange={(e) => setTicketTitle(e.target.value)}
                placeholder="Contoh: Barang Koli Expired Tercampur"
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-xs font-semibold"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Uraian &amp; Kronologi *</label>
              <textarea
                rows={3}
                value={ticketDesc}
                onChange={(e) => setTicketDesc(e.target.value)}
                placeholder="Jelaskan detail pelanggaran SOP..."
                className="w-full p-3 rounded-xl border border-slate-200 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">SKU Terkait</label>
                <input
                  type="text"
                  value={relatedSku}
                  onChange={(e) => setRelatedSku(e.target.value)}
                  placeholder="10004512"
                  className="w-full min-h-[38px] px-3 rounded-xl border border-slate-200 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">SLOC Terkait</label>
                <input
                  type="text"
                  value={relatedSloc}
                  onChange={(e) => setRelatedSloc(e.target.value)}
                  placeholder="L1-AMD-F1"
                  className="w-full min-h-[38px] px-3 rounded-xl border border-slate-200 text-xs font-mono"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isSavingTicket}
              className="w-full min-h-[44px] rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
            >
              {isSavingTicket ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              Kirim Tiket Compliance
            </button>
          </form>

          <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">Daftar Tiket SOP ({filteredTasks.length})</h2>
                <p className="text-xs text-slate-500">Pantau status penyelesaian temuan lapangan</p>
              </div>
              <button
                type="button"
                onClick={loadComplianceTasks}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Muat Ulang
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="text"
                  value={taskSearch}
                  onChange={(e) => setTaskSearch(e.target.value)}
                  placeholder="Cari tiket..."
                  className="w-full min-h-[38px] pl-9 pr-3 rounded-xl border border-slate-200 text-xs"
                />
              </div>
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="min-h-[38px] px-3 rounded-xl border border-slate-200 text-xs font-bold bg-white"
              >
                <option value="ALL">Semua Status</option>
                <option value="OPEN">OPEN</option>
                <option value="IN_PROGRESS">IN_PROGRESS</option>
                <option value="RESOLVED">RESOLVED</option>
              </select>
            </div>

            {isLoadingTasks ? (
              <div className="py-12 text-center text-slate-500 text-xs flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" /> Memuat tiket...
              </div>
            ) : filteredTasks.length === 0 ? (
              <div className="py-12 text-center border-2 border-dashed border-slate-200 rounded-2xl text-slate-400 text-xs">
                Belum ada tiket compliance / pelanggaran SOP.
              </div>
            ) : (
              <div className="space-y-3 max-h-[620px] overflow-y-auto pr-1">
                {filteredTasks.map((t) => (
                  <div key={t.ticketId} className="rounded-2xl border border-slate-200 p-4 bg-slate-50/70 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-full bg-indigo-600 text-white text-xs font-extrabold flex items-center justify-center">
                          {getInitials(t.fromName)}
                        </div>
                        <div>
                          <p className="text-xs font-extrabold text-slate-900">{t.fromName}</p>
                          <p className="text-[10px] text-slate-500">{formatWibTimestamp(t.createdAt)} WIB</p>
                        </div>
                      </div>
                      <div className="flex gap-1">
                        <span className="text-[10px] font-extrabold px-2 py-0.5 rounded bg-purple-100 text-purple-800">
                          {t.ticketType}
                        </span>
                        <span className="text-[10px] font-extrabold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                          {t.status}
                        </span>
                      </div>
                    </div>
                    <h3 className="text-sm font-extrabold text-slate-900">{t.title}</h3>
                    <p className="text-xs text-slate-700">{t.description}</p>
                    <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between gap-2">
                      {t.status === 'OPEN' && (
                        <button
                          type="button"
                          onClick={() => handleUpdateTicketStatus(t.ticketId, 'RESOLVED', 'Selesai ditangani tim.')}
                          className="px-3 py-1 rounded-xl bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                        >
                          Selesaikan
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDeleteTicket(t.ticketId)}
                        className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                      >
                        Hapus
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 2: REQ JADWAL MASUK KE LEADER */}
      {subTab === 'schedule_req' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={handleRequestSchedule}
            className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-3.5 h-fit"
          >
            <div>
              <h2 className="text-base font-extrabold text-slate-900">Request Jadwal Masuk ke Leader</h2>
              <p className="text-xs text-slate-500">Ajukan jam masuk atau perubahan shift operasional</p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Tanggal *</label>
                <input
                  type="date"
                  required
                  value={scheduleDate}
                  onChange={(e) => setScheduleDate(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Jam Masuk (WIB) *</label>
                <input
                  type="time"
                  required
                  value={requestedHour}
                  onChange={(e) => setRequestedHour(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs font-semibold"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Pilih Shift</label>
              <select
                value={shiftName}
                onChange={(e) => setShiftName(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs font-bold bg-white"
              >
                <option value="SHIFT-1 (Pagi)">SHIFT-1 (Pagi 07:00 - 15:00)</option>
                <option value="SHIFT-2 (Siang)">SHIFT-2 (Siang 15:00 - 23:00)</option>
                <option value="SHIFT-3 (Malam)">SHIFT-3 (Malam 23:00 - 07:00)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Alasan / Catatan ke Leader</label>
              <textarea
                rows={3}
                value={scheduleNotes}
                onChange={(e) => setScheduleNotes(e.target.value)}
                placeholder="Contoh: Menggantikan shift rekan yang izin..."
                className="w-full p-3 rounded-xl border border-slate-200 text-xs"
              />
            </div>

            <button
              type="submit"
              className="w-full min-h-[44px] rounded-2xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
            >
              <Clock className="w-4 h-4" /> Kirim Request ke Leader
            </button>
          </form>

          <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-4">
            <h2 className="text-base font-extrabold text-slate-900">Riwayat Pengajuan Jadwal Shift ({scheduleRequests.length})</h2>
            <div className="space-y-3 max-h-[600px] overflow-y-auto">
              {scheduleRequests.map((req) => (
                <div key={req.id} className="rounded-2xl border border-slate-200 p-4 bg-slate-50/70 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-extrabold text-slate-900">{req.requesterName} ({req.requesterRole})</p>
                      <p className="text-[10px] text-slate-500">Tanggal: {req.date} pukul {req.hour} WIB</p>
                    </div>
                    <span
                      className={`text-[10px] font-extrabold px-2.5 py-1 rounded-lg ${
                        req.status === 'APPROVED'
                          ? 'bg-emerald-100 text-emerald-800'
                          : req.status === 'REJECTED'
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {req.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700">Shift: <strong>{req.shift}</strong> · Catatan: {req.notes}</p>
                  {(userRole === 'super_admin' || userRole === 'leader_hub' || userRole === 'ta_leader') && req.status === 'PENDING' && (
                    <div className="flex gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() =>
                          setScheduleRequests((prev) =>
                            prev.map((r) => (r.id === req.id ? { ...r, status: 'APPROVED' } : r))
                          )
                        }
                        className="px-3 py-1 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" /> Approve
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setScheduleRequests((prev) =>
                            prev.map((r) => (r.id === req.id ? { ...r, status: 'REJECTED' } : r))
                          )
                        }
                        className="px-3 py-1 rounded-xl bg-rose-600 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" /> Tolak
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 3: NOTED APP PRIVAT */}
      {subTab === 'notes' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={handleSaveNote}
            className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-3.5 h-fit"
          >
            <div>
              <h2 className="text-base font-extrabold text-slate-900">Catatan Kerja Privat</h2>
              <p className="text-xs text-slate-500">100% aman tersimpan privat untuk lu</p>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Judul Catatan *</label>
              <input
                type="text"
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                placeholder="Judul catatan..."
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-xs font-bold"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-bold text-slate-600">Isi Catatan</label>
                <button
                  type="button"
                  onClick={() => importFileRef.current?.click()}
                  className="text-[11px] font-bold text-indigo-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" /> Import File
                </button>
                <input
                  ref={importFileRef}
                  type="file"
                  accept=".txt,.md,.csv,.json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleImportNoteFile(f);
                  }}
                />
              </div>
              <textarea
                rows={5}
                value={noteContent}
                onChange={(e) => setNoteContent(e.target.value)}
                placeholder="Tulis catatan apapun..."
                className="w-full p-3 rounded-2xl border border-slate-200 text-xs"
              />
            </div>

            <button
              type="submit"
              disabled={isSavingNote}
              className="w-full min-h-[44px] rounded-2xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-2 cursor-pointer"
            >
              {isSavingNote ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
              {editingNoteId ? 'Update Catatan' : 'Simpan Catatan Privat'}
            </button>
          </form>

          <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-4">
            <h2 className="text-base font-extrabold text-slate-900">Brankas Noted ({filteredNotes.length})</h2>
            <div className="space-y-3 max-h-[600px] overflow-y-auto">
              {filteredNotes.map((n) => (
                <div key={n.noteId} className="rounded-2xl border border-slate-200 p-4 bg-slate-50/70 space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-extrabold text-slate-900">{n.title}</h3>
                    <button
                      type="button"
                      onClick={() => handleEditNote(n)}
                      className="text-xs font-bold text-blue-600 cursor-pointer"
                    >
                      Edit
                    </button>
                  </div>
                  <p className="text-xs text-slate-700 whitespace-pre-wrap">{n.content}</p>
                  <div className="flex gap-2 pt-2 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => exportNoteFile(n, 'txt')}
                      className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-[11px] font-bold cursor-pointer"
                    >
                      .TXT
                    </button>
                    <button
                      type="button"
                      onClick={() => exportNoteFile(n, 'pdf')}
                      className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-[11px] font-bold cursor-pointer"
                    >
                      .PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteNote(n.noteId)}
                      className="text-[11px] font-bold text-rose-600 ml-auto cursor-pointer"
                    >
                      Hapus
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
