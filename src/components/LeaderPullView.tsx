import React, { useState, useEffect } from 'react';
import {
  Send,
  Users,
  Calendar,
  Layers,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  XCircle,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  Shuffle,
  CalendarClock,
  Check,
  X,
} from 'lucide-react';
import {
  AssignmentFrequency,
  AssignmentPriority,
  DccAssignmentRecord,
  DccScheduleRequestRecord,
  MasterSkuRecord,
  RecountRequestRecord,
  UserProfile,
} from '../types';
import { apiFetch } from '../utils/dccApi';
import { getJakartaDateString, normalizeRole } from '../utils/rolePermissions';
import { ProductImage } from './ProductImage';
import { triggerErrorHaptic, triggerSuccessHaptic } from '../utils/haptics';

interface LeaderPullViewProps {
  hubCode: string;
  preselectedSkus: MasterSkuRecord[];
  onClearPreselected: () => void;
  onGoToMasterSku: () => void;
}

export const LeaderPullView: React.FC<LeaderPullViewProps> = ({
  hubCode,
  preselectedSkus,
  onClearPreselected,
  onGoToMasterSku,
}) => {
  const [selectedSkus, setSelectedSkus] = useState<MasterSkuRecord[]>(preselectedSkus);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [assignments, setAssignments] = useState<DccAssignmentRecord[]>([]);
  const [recountQueue, setRecountQueue] = useState<RecountRequestRecord[]>([]);
  const [scheduleRequests, setScheduleRequests] = useState<DccScheduleRequestRecord[]>([]);
  const [randomCountInput, setRandomCountInput] = useState<number>(100);
  const [pickingRandom, setPickingRandom] = useState(false);
  const [reviewingReqId, setReviewingReqId] = useState<string | null>(null);

  // Pull form states
  const [mpRole, setMpRole] = useState<'ic' | 'qa' | 'ic_qa'>('ic_qa');
  const [selectedPicUid, setSelectedPicUid] = useState('');
  const [selectedPicIcUid, setSelectedPicIcUid] = useState('');
  const [selectedPicQaUid, setSelectedPicQaUid] = useState('');
  const [dccDate, setDccDate] = useState(getJakartaDateString());
  const [targetDate, setTargetDate] = useState(getJakartaDateString());
  const [frequency, setFrequency] = useState<AssignmentFrequency>('Daily');
  const [period, setPeriod] = useState(getJakartaDateString());
  const [priority, setPriority] = useState<AssignmentPriority>('Normal');
  const [requiresTaGate, setRequiresTaGate] = useState(true);
  const [leaderNotes, setLeaderNotes] = useState('');

  const [filterStatus, setFilterStatus] = useState('ALL');
  const [filterMpRole, setFilterMpRole] = useState<'ALL' | 'ic' | 'qa'>('ALL');
  const [sortAsgBy, setSortAsgBy] = useState<'DEFAULT' | 'SKU' | 'MP' | 'SLOC' | 'AVAIL' | 'STATUS'>('DEFAULT');
  const [previewMpFilter, setPreviewMpFilter] = useState<'ALL' | 'ic' | 'qa'>('ALL');
  const [previewSortBy, setPreviewSortBy] = useState<'DEFAULT' | 'SKU' | 'TYPE' | 'SLOC' | 'AVAIL'>('DEFAULT');
  const [searchAsg, setSearchAsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(false);
  const [confirmDeleteAsgId, setConfirmDeleteAsgId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [shakeForm, setShakeForm] = useState(false);

  const triggerPullError = (text: string) => {
    setNotice({ type: 'error', text });
    setShakeForm(true);
    triggerErrorHaptic();
    setTimeout(() => setShakeForm(false), 420);
  };

  useEffect(() => {
    if (preselectedSkus.length > 0) {
      setSelectedSkus(preselectedSkus);
      const hasNonDry = preselectedSkus.some((s) => s.productType !== 'DRY');
      const hasDry = preselectedSkus.some((s) => s.productType === 'DRY');
      if (hasDry && hasNonDry) setMpRole('ic_qa');
      else if (hasNonDry && !hasDry) setMpRole('qa');
      else if (hasDry && !hasNonDry) setMpRole('ic');
    }
  }, [preselectedSkus]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [uRes, aRes, taRes, reqRes] = await Promise.all([
        apiFetch<{ users: UserProfile[] }>('/api/dcc/users'),
        apiFetch<{ assignments: DccAssignmentRecord[] }>(`/api/dcc/assignments?hubCode=${hubCode}`),
        apiFetch<{ recounts: RecountRequestRecord[] }>(`/api/dcc/ta-audits?hubCode=${hubCode}`).catch(() => ({ recounts: [] })),
        apiFetch<{ requests: DccScheduleRequestRecord[] }>(`/api/dcc/schedule-requests?hubCode=${hubCode}`).catch(() => ({ requests: [] })),
      ]);
      setUsers(uRes.users || []);
      setAssignments(aRes.assignments || []);
      setRecountQueue((taRes.recounts || []).filter((r) => r.status === 'OPEN'));
      setScheduleRequests(reqRes.requests || []);
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [hubCode]);

  const eligibleIcPics = users.filter((u) => {
    const r = normalizeRole(u.role, u.email);
    return u.isActive !== false && u.isApproved && (r === 'ic' || r === 'super_admin');
  });

  const eligibleQaPics = users.filter((u) => {
    const r = normalizeRole(u.role, u.email);
    return u.isActive !== false && u.isApproved && (r === 'qa' || r === 'super_admin');
  });

  const eligiblePics =
    mpRole === 'ic'
      ? eligibleIcPics
      : mpRole === 'qa'
      ? eligibleQaPics
      : users.filter((u) => {
          const r = normalizeRole(u.role, u.email);
          return u.isActive !== false && u.isApproved && (r === 'ic' || r === 'qa' || r === 'super_admin');
        });

  const handleFrequencyChange = (freq: AssignmentFrequency) => {
    setFrequency(freq);
    const today = getJakartaDateString();
    if (freq === 'Daily' || freq === 'Adhoc') setPeriod(today);
    else if (freq === 'Monthly') setPeriod(today.slice(0, 7));
    else if (freq === 'Quarterly') {
      const m = parseInt(today.slice(5, 7), 10);
      setPeriod(`${today.slice(0, 4)}-Q${Math.ceil(m / 3)}`);
    } else {
      setPeriod(`${today.slice(0, 4)}-W${Math.ceil(new Date().getDate() / 7)}`);
    }
  };

  const drySkuCount = selectedSkus.filter((s) => s.productType === 'DRY').length;
  const perishableSkuCount = selectedSkus.length - drySkuCount;

  const handleSubmitPull = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedSkus.length === 0) {
      triggerPullError('Belum ada SKU terpilih. Tarik SKU dari Master Stocklist atau klik Ambil Random SKU.');
      return;
    }

    if (mpRole !== 'ic_qa') {
      const mismatched = selectedSkus.filter((s) =>
        mpRole === 'ic' ? s.productType !== 'DRY' : s.productType === 'DRY'
      );
      if (mismatched.length > 0) {
        triggerPullError(
          `Role ${mpRole.toUpperCase()} tidak sesuai dengan ${mismatched.length} SKU (${mismatched[0].productType}). Pilih mode "IC & QA (Otomatis)" atau sesuaikan jenis barang.`
        );
        return;
      }
    }

    const chosenSinglePic = eligiblePics.find((u) => u.uid === selectedPicUid) || eligiblePics[0];
    const chosenIcPic = eligibleIcPics.find((u) => u.uid === selectedPicIcUid) || eligibleIcPics[0];
    const chosenQaPic = eligibleQaPics.find((u) => u.uid === selectedPicQaUid) || eligibleQaPics[0];

    if (mpRole === 'ic_qa') {
      if (drySkuCount > 0 && !chosenIcPic) {
        triggerPullError('Terdapat SKU DRY tetapi belum ada akun IC aktif yang disetujui Super Admin.');
        return;
      }
      if (perishableSkuCount > 0 && !chosenQaPic) {
        triggerPullError('Terdapat SKU Perishable tetapi belum ada akun QA aktif yang disetujui Super Admin.');
        return;
      }
    } else if (!chosenSinglePic) {
      triggerPullError(`Belum ada akun ${mpRole.toUpperCase()} aktif yang disetujui Super Admin.`);
      return;
    }

    setSubmitting(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ created: any[]; skippedDuplicates: string[] }>('/api/dcc/assignments/pull', {
        method: 'POST',
        body: JSON.stringify({
          skus: selectedSkus,
          mpRole,
          picUid: mpRole === 'ic_qa' ? (chosenIcPic || chosenQaPic)?.uid : chosenSinglePic!.uid,
          picName:
            mpRole === 'ic_qa'
              ? (chosenIcPic || chosenQaPic)?.fullName || (chosenIcPic || chosenQaPic)?.displayName
              : chosenSinglePic!.fullName || chosenSinglePic!.displayName,
          picEmail: mpRole === 'ic_qa' ? (chosenIcPic || chosenQaPic)?.email : chosenSinglePic!.email,
          picIcUid: chosenIcPic?.uid,
          picIcName: chosenIcPic?.fullName || chosenIcPic?.displayName,
          picIcEmail: chosenIcPic?.email,
          picQaUid: chosenQaPic?.uid,
          picQaName: chosenQaPic?.fullName || chosenQaPic?.displayName,
          picQaEmail: chosenQaPic?.email,
          hubCode: hubCode || 'JBG',
          dccDate,
          targetDate,
          frequency,
          period,
          priority,
          leaderNotes,
          requiresTaGate,
        }),
      });

      triggerSuccessHaptic();
      setNotice({
        type: 'success',
        text: `Berhasil membuat ${res.created.length} Assignment (${
          mpRole === 'ic_qa'
            ? `Auto Split IC: ${drySkuCount} DRY, QA: ${perishableSkuCount} Perishable`
            : `${chosenSinglePic?.fullName} · ${mpRole.toUpperCase()}`
        }). ${res.skippedDuplicates.length > 0 ? `${res.skippedDuplicates.length} duplikat aktif dilewati.` : ''}`,
      });
      setSelectedSkus([]);
      onClearPreselected();
      await loadData();
    } catch (err: any) {
      triggerPullError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelAssignment = async (assignmentId: string) => {
    try {
      await apiFetch(`/api/dcc/assignments/${assignmentId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'CANCELLED' }),
      });
      await loadData();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message });
    }
  };

  const handleDeleteAssignment = async (assignmentId: string) => {
    try {
      await apiFetch(`/api/dcc/assignments/${encodeURIComponent(assignmentId)}`, {
        method: 'DELETE',
      });
      setConfirmDeleteAsgId(null);
      setNotice({ type: 'success', text: `Assignment ${assignmentId} berhasil dihapus permanen.` });
      await loadData();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Gagal menghapus assignment.' });
    }
  };

  const handleAssignRecount = async (rec: RecountRequestRecord) => {
    const parentAsg = assignments.find((a) => a.assignmentId === rec.parentAssignmentId);
    if (!parentAsg) {
      setNotice({ type: 'error', text: 'Assignment awal untuk recount tidak ditemukan.' });
      return;
    }
    const chosenPic = eligiblePics.find((u) => u.uid === selectedPicUid) || eligiblePics[0];
    if (!chosenPic) {
      setNotice({ type: 'error', text: 'Pilih PIC IC/QA aktif terlebih dahulu pada panel penarikan.' });
      return;
    }

    try {
      await apiFetch('/api/dcc/assignments/pull', {
        method: 'POST',
        body: JSON.stringify({
          skus: [
            {
              stockKey: parentAsg.stockKey,
              sku: parentAsg.sku,
              productName: parentAsg.productName,
              productType: parentAsg.productType,
              sloc: parentAsg.sloc,
              systemStock: parentAsg.systemStock,
              availableSystem: parentAsg.availableSystem,
            },
          ],
          mpRole: parentAsg.mpRole,
          picUid: chosenPic.uid,
          picName: chosenPic.fullName,
          picEmail: chosenPic.email,
          hubCode: parentAsg.hubCode,
          dccDate: getJakartaDateString(),
          targetDate: getJakartaDateString(),
          frequency: parentAsg.frequency,
          period: `${parentAsg.period}-RC`,
          priority: 'Urgent',
          leaderNotes: `RECOUNT (${rec.recountId}): ${rec.reason}`,
          requiresTaGate: true,
          isRecount: true,
          parentAssignmentId: parentAsg.assignmentId,
          recountId: rec.recountId,
        }),
      });
      setNotice({ type: 'success', text: `Recount untuk ${rec.sku} berhasil ditugaskan ke ${chosenPic.fullName}.` });
      await loadData();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message });
    }
  };

  const handlePullRandomDirect = async () => {
    const qty = Math.min(5000, Math.max(1, Number(randomCountInput) || 50));
    setPickingRandom(true);
    setNotice(null);
    try {
      const pType = mpRole === 'ic' ? 'DRY' : 'ALL';
      const qs = new URLSearchParams({
        hubCode: hubCode || 'JBG',
        count: String(qty),
        productType: pType,
      });
      const res = await apiFetch<{ items: MasterSkuRecord[] }>(`/api/dcc/master-skus/random?${qs.toString()}`);
      let items = res.items || [];
      if (mpRole === 'qa') {
        items = items.filter((s) => s.productType !== 'DRY');
      }
      setSelectedSkus(items);
      triggerSuccessHaptic();
      setNotice({
        type: 'success',
        text: `Berhasil ambil ${items.length.toLocaleString('id-ID')} SKU random (${
          mpRole === 'ic'
            ? 'DRY'
            : mpRole === 'qa'
            ? 'FRESH/FROZEN/CHILLER'
            : 'IC (DRY) & QA (Perishable)'
        }). Klik Submit Leader Pull untuk assign!`,
      });
    } catch (err: any) {
      triggerPullError(err.message || 'Gagal ambil SKU random.');
    } finally {
      setPickingRandom(false);
    }
  };

  const handleReviewScheduleRequest = async (requestId: string, decision: 'APPROVED' | 'REJECTED') => {
    setReviewingReqId(requestId);
    setNotice(null);
    try {
      const res = await apiFetch<{ createdCount?: number; skippedCount?: number }>(
        `/api/dcc/schedule-requests/${encodeURIComponent(requestId)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ decision }),
        }
      );
      triggerSuccessHaptic();
      setNotice({
        type: 'success',
        text:
          decision === 'APPROVED'
            ? `Req Schedule ${requestId} disetujui! ${res.createdCount ?? 0} assignment langsung dibuat untuk petugas.`
            : `Req Schedule ${requestId} ditolak.`,
      });
      await loadData();
    } catch (err: any) {
      triggerPullError(err.message || 'Gagal memproses Req Schedule.');
    } finally {
      setReviewingReqId(null);
    }
  };

  const visiblePreviewSkus = selectedSkus
    .filter((s) => {
      if (previewMpFilter === 'ic') return s.productType === 'DRY';
      if (previewMpFilter === 'qa') return s.productType !== 'DRY';
      return true;
    })
    .slice()
    .sort((a, b) => {
      if (previewSortBy === 'SKU') return a.sku.localeCompare(b.sku);
      if (previewSortBy === 'TYPE') return a.productType.localeCompare(b.productType);
      if (previewSortBy === 'SLOC') return a.sloc.localeCompare(b.sloc);
      if (previewSortBy === 'AVAIL') return b.availableSystem - a.availableSystem;
      return 0;
    });

  const filteredAssignments = assignments
    .filter((a) => {
      if (filterStatus !== 'ALL' && a.status !== filterStatus) return false;
      if (filterMpRole !== 'ALL' && a.mpRole.toLowerCase() !== filterMpRole) return false;
      if (searchAsg.trim()) {
        const q = searchAsg.toLowerCase();
        return (
          a.sku.toLowerCase().includes(q) ||
          a.productName.toLowerCase().includes(q) ||
          a.assignmentId.toLowerCase().includes(q) ||
          a.picName.toLowerCase().includes(q) ||
          a.sloc.toLowerCase().includes(q)
        );
      }
      return true;
    })
    .slice()
    .sort((a, b) => {
      if (sortAsgBy === 'SKU') return a.sku.localeCompare(b.sku);
      if (sortAsgBy === 'MP') return a.mpRole.localeCompare(b.mpRole);
      if (sortAsgBy === 'SLOC') return a.sloc.localeCompare(b.sloc);
      if (sortAsgBy === 'AVAIL') return b.availableSystem - a.availableSystem;
      if (sortAsgBy === 'STATUS') return a.status.localeCompare(b.status);
      return 0;
    });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-gradient-to-r from-blue-950 via-slate-900 to-blue-950 rounded-3xl p-6 text-white border border-slate-800 shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <span className="bg-blue-500/20 text-blue-300 border border-blue-500/30 text-[11px] font-bold px-2.5 py-0.5 rounded-full">
            LEADER HUB WORKFLOW &bull; {hubCode}
          </span>
          <h2 className="text-xl sm:text-2xl font-black mt-1">Leader Pull — SKU Assignment</h2>
          <p className="text-xs text-slate-300 mt-1">
            Tarik SKU harian sesuai kebutuhan operasional tanpa memaksa seluruh 13.000+ SKU master. AssignmentID terpadu untuk Website &amp; AppSheet.
          </p>
        </div>

        <button
          onClick={onGoToMasterSku}
          className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl shadow flex items-center gap-2 cursor-pointer shrink-0"
        >
          <Layers className="w-4 h-4" />
          <span>Pilih SKU dari Master Stocklist</span>
        </button>
      </div>

      {notice && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-medium flex items-center gap-2 ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : notice.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-sky-50 border-sky-200 text-sky-800'
          }`}
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{notice.text}</span>
        </div>
      )}

      {/* Open Recount Requests from TA */}
      {recountQueue.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-3">
          <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
            <RotateCcw className="w-4 h-4 text-amber-600" />
            <span>Permintaan Recount dari TA ({recountQueue.length})</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {recountQueue.map((rec) => (
              <div key={rec.recountId} className="bg-white p-3.5 rounded-xl border border-amber-200 flex items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-bold text-slate-900">{rec.sku} &bull; {rec.recountId}</div>
                  <div className="text-slate-600 mt-0.5">Alasan TA: {rec.reason}</div>
                  <div className="text-[11px] text-slate-400">Diminta oleh: {rec.requestedByName}</div>
                </div>
                <button
                  onClick={() => handleAssignRecount(rec)}
                  className="px-3 py-2 bg-amber-600 hover:bg-amber-500 text-white font-bold rounded-xl shrink-0 cursor-pointer"
                >
                  Assign Recount
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Req Schedule Inbox from IC / QA / SK */}
      {scheduleRequests.length > 0 && (
        <div className="bg-white rounded-3xl border border-indigo-200 p-5 shadow-xs space-y-3 text-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-extrabold text-sm text-indigo-950">
              <CalendarClock className="w-4 h-4 text-indigo-600" />
              <span>Inbox Req Schedule dari Tim IC / QA ({scheduleRequests.filter((r) => r.status === 'PENDING').length} Pending)</span>
            </div>
            <span className="text-[11px] text-slate-500">Approve langsung membuat Assignment sesuai jumlah &amp; filter</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {scheduleRequests.slice(0, 8).map((req) => (
              <div key={req.requestId} className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/70 flex flex-col justify-between gap-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-900">
                      {req.requesterName}{' '}
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 uppercase ml-1">
                        {req.mpRole}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 mt-0.5 font-mono">
                      {req.requestedDate} · {req.shiftName} · {req.requestedCount.toLocaleString('id-ID')} SKU ({req.selectionMode} · {req.productTypeFilter})
                    </div>
                    {req.notes && <div className="text-[11px] text-slate-700 mt-1">Catatan: {req.notes}</div>}
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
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

                {req.status === 'PENDING' && (
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={reviewingReqId === req.requestId}
                      onClick={() => handleReviewScheduleRequest(req.requestId, 'APPROVED')}
                      className="flex-1 py-2 px-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Approve &amp; Buat Assignment</span>
                    </button>
                    <button
                      type="button"
                      disabled={reviewingReqId === req.requestId}
                      onClick={() => handleReviewScheduleRequest(req.requestId, 'REJECTED')}
                      className="py-2 px-3 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold rounded-xl flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Tolak</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Leader Pull Form */}
      <form
        onSubmit={handleSubmitPull}
        className={`bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-sm space-y-5 text-slate-900 ${
          shakeForm ? 'animate-input-shake' : ''
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="font-extrabold text-base">
              Form Penarikan SKU ({selectedSkus.length} SKU Terpilih · {drySkuCount} DRY / {perishableSkuCount} Perishable)
            </h3>
            <p className="text-xs text-slate-500">
              Mode IC &amp; QA otomatis memisahkan DRY ke IC dan FRESH/FROZEN/CHILLER ke QA (bisa disortir &amp; tarik bebas &gt;250 SKU)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="number"
              min={1}
              max={5000}
              value={randomCountInput}
              onChange={(e) => setRandomCountInput(Math.min(5000, Math.max(1, Number(e.target.value) || 50)))}
              className="w-20 px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold tabular-nums"
              aria-label="Jumlah SKU random"
            />
            <button
              type="button"
              disabled={pickingRandom}
              onClick={handlePullRandomDirect}
              className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Shuffle className="w-3.5 h-3.5" />
              <span>{pickingRandom ? 'Mengambil...' : `Ambil Random ${randomCountInput} SKU`}</span>
            </button>
            {selectedSkus.length > 0 && (
              <button
                type="button"
                onClick={() => { setSelectedSkus([]); onClearPreselected(); }}
                className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
              >
                Kosongkan
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div>
            <label className="block font-bold text-slate-700 mb-1">MP Pelaksana *</label>
            <select
              value={mpRole}
              onChange={(e) => { setMpRole(e.target.value as 'ic' | 'qa' | 'ic_qa'); setSelectedPicUid(''); }}
              className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
            >
              <option value="ic_qa">IC &amp; QA (Otomatis DRY -&gt; IC, Perishable -&gt; QA)</option>
              <option value="ic">IC Saja (Khusus DRY)</option>
              <option value="qa">QA Saja (FRESH / FROZEN / CHILLER)</option>
            </select>
          </div>

          {mpRole === 'ic_qa' ? (
            <>
              <div>
                <label className="block font-bold text-emerald-800 mb-1">
                  PIC IC untuk DRY ({drySkuCount} SKU) *
                </label>
                <select
                  value={selectedPicIcUid || eligibleIcPics[0]?.uid || ''}
                  onChange={(e) => setSelectedPicIcUid(e.target.value)}
                  className="w-full px-3 py-2.5 bg-emerald-50/70 border border-emerald-300 rounded-xl font-semibold"
                >
                  {eligibleIcPics.length === 0 ? (
                    <option value="">-- Belum ada staff IC disetujui --</option>
                  ) : (
                    eligibleIcPics.map((u) => (
                      <option key={u.uid} value={u.uid}>
                        {u.fullName} ({u.username ? `@${u.username}` : u.email})
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label className="block font-bold text-sky-800 mb-1">
                  PIC QA untuk Perishable ({perishableSkuCount} SKU) *
                </label>
                <select
                  value={selectedPicQaUid || eligibleQaPics[0]?.uid || ''}
                  onChange={(e) => setSelectedPicQaUid(e.target.value)}
                  className="w-full px-3 py-2.5 bg-sky-50/70 border border-sky-300 rounded-xl font-semibold"
                >
                  {eligibleQaPics.length === 0 ? (
                    <option value="">-- Belum ada staff QA disetujui --</option>
                  ) : (
                    eligibleQaPics.map((u) => (
                      <option key={u.uid} value={u.uid}>
                        {u.fullName} ({u.username ? `@${u.username}` : u.email})
                      </option>
                    ))
                  )}
                </select>
              </div>
            </>
          ) : (
            <div>
              <label className="block font-bold text-slate-700 mb-1">PIC Staff ({eligiblePics.length} Aktif) *</label>
              <select
                value={selectedPicUid || eligiblePics[0]?.uid || ''}
                onChange={(e) => setSelectedPicUid(e.target.value)}
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
              >
                {eligiblePics.length === 0 ? (
                  <option value="">-- Belum ada staff {mpRole.toUpperCase()} disetujui --</option>
                ) : (
                  eligiblePics.map((u) => (
                    <option key={u.uid} value={u.uid}>
                      {u.fullName} ({u.username ? `@${u.username}` : u.email})
                    </option>
                  ))
                )}
              </select>
            </div>
          )}

          <div>
            <label className="block font-bold text-slate-700 mb-1">Frequency *</label>
            <select
              value={frequency}
              onChange={(e) => handleFrequencyChange(e.target.value as AssignmentFrequency)}
              className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
            >
              <option value="Daily">Daily</option>
              <option value="Weekly">Weekly</option>
              <option value="Monthly">Monthly</option>
              <option value="Quarterly">Quarterly</option>
              <option value="Adhoc">Adhoc</option>
            </select>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Priority *</label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as AssignmentPriority)}
              className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
            >
              <option value="Low">Low</option>
              <option value="Normal">Normal</option>
              <option value="High">High</option>
              <option value="Urgent">Urgent</option>
            </select>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">DCC Date (WIB)</label>
            <input
              type="date"
              value={dccDate}
              onChange={(e) => setDccDate(e.target.value)}
              className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Target Date</label>
            <input
              type="date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Periode Key (Anti-Duplikasi)</label>
            <input
              type="text"
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono"
            />
          </div>

          <div className="flex items-end">
            <label className="flex items-center gap-2 p-2.5 bg-indigo-50 border border-indigo-200 rounded-xl w-full cursor-pointer">
              <input
                type="checkbox"
                checked={requiresTaGate}
                onChange={(e) => setRequiresTaGate(e.target.checked)}
                className="w-4 h-4 accent-indigo-600"
              />
              <span className="font-bold text-indigo-900">Wajib TA Audit Gate</span>
            </label>
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Catatan Leader HUB</label>
          <input
            type="text"
            value={leaderNotes}
            onChange={(e) => setLeaderNotes(e.target.value)}
            placeholder="Catatan instruksi khusus untuk IC/QA..."
            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs"
          />
        </div>

        {/* Preview Table of Selected SKUs with MP Sort/Filter */}
        {selectedSkus.length > 0 && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5">
                {(['ALL', 'ic', 'qa'] as const).map((mp) => (
                  <button
                    key={mp}
                    type="button"
                    onClick={() => setPreviewMpFilter(mp)}
                    className={`px-2.5 py-1 rounded-lg font-bold border cursor-pointer ${
                      previewMpFilter === mp
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {mp === 'ALL'
                      ? `Semua (${selectedSkus.length})`
                      : mp === 'ic'
                      ? `IC · DRY (${drySkuCount})`
                      : `QA · Perishable (${perishableSkuCount})`}
                  </button>
                ))}
              </div>
              <select
                value={previewSortBy}
                onChange={(e) => setPreviewSortBy(e.target.value as any)}
                className="px-2.5 py-1 bg-slate-50 border border-slate-300 rounded-lg font-semibold"
              >
                <option value="DEFAULT">Urutan Asli</option>
                <option value="TYPE">Sort: MP / Product Type</option>
                <option value="SKU">Sort: Kode SKU</option>
                <option value="SLOC">Sort: SLOC</option>
                <option value="AVAIL">Sort: Available Tertinggi</option>
              </select>
            </div>
            <div className="border border-slate-200 rounded-2xl overflow-hidden max-h-64 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 text-slate-700 font-bold sticky top-0 z-10">
                  <tr>
                    <th className="p-2.5">SKU &amp; Foto</th>
                    <th className="p-2.5">Produk</th>
                    <th className="p-2.5">MP Target</th>
                    <th className="p-2.5">SLOC</th>
                    <th className="p-2.5 text-right">Available Sys</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visiblePreviewSkus.map((s) => {
                    const targetMp = s.productType === 'DRY' ? 'IC' : 'QA';
                    return (
                      <tr key={s.stockKey}>
                        <td className="p-2.5 font-mono font-bold">
                          <div className="flex items-center gap-2">
                            <ProductImage
                              sku={s.sku}
                              productName={s.productName}
                              productType={s.productType}
                              imageUrl={s.imageUrl}
                              barcode={s.barcode}
                              size="sm"
                            />
                            <span>{s.sku}</span>
                          </div>
                        </td>
                        <td className="p-2.5">{s.productName}</td>
                        <td className="p-2.5">
                          <span
                            className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                              targetMp === 'IC'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-sky-100 text-sky-800'
                            }`}
                          >
                            {targetMp} · {s.productType}
                          </span>
                        </td>
                        <td className="p-2.5 font-mono text-blue-700">{s.sloc}</td>
                        <td className="p-2.5 text-right font-mono tabular-nums font-bold">{s.availableSystem}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting || selectedSkus.length === 0}
          className="w-full sm:w-auto px-6 py-3 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs sm:text-sm rounded-xl shadow-md flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
        >
          <Send className="w-4 h-4" />
          <span>{submitting ? 'Membuat Assignment...' : `Submit Leader Pull (${selectedSkus.length} SKU)`}</span>
        </button>
      </form>

      {/* Active Assignments List */}
      <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-4 text-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-extrabold text-base">Daftar Assignment Aktif ({filteredAssignments.length})</h3>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={searchAsg}
                onChange={(e) => setSearchAsg(e.target.value)}
                placeholder="Cari AssignmentID / SKU / SLOC / PIC..."
                className="pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-300 rounded-xl"
              />
            </div>
            <select
              value={filterMpRole}
              onChange={(e) => setFilterMpRole(e.target.value as 'ALL' | 'ic' | 'qa')}
              className="px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
            >
              <option value="ALL">Semua MP (IC &amp; QA)</option>
              <option value="ic">Khusus IC (DRY)</option>
              <option value="qa">Khusus QA (Perishable)</option>
            </select>
            <select
              value={sortAsgBy}
              onChange={(e) => setSortAsgBy(e.target.value as any)}
              className="px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
            >
              <option value="DEFAULT">Urutan Terbaru</option>
              <option value="MP">Sort: MP (IC / QA)</option>
              <option value="SKU">Sort: SKU</option>
              <option value="SLOC">Sort: SLOC</option>
              <option value="AVAIL">Sort: Avail Tertinggi</option>
              <option value="STATUS">Sort: Status</option>
            </select>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
            >
              <option value="ALL">Semua Status</option>
              <option value="ASSIGNED">ASSIGNED</option>
              <option value="IN_PROGRESS">IN_PROGRESS</option>
              <option value="COMPLETED">COMPLETED</option>
              <option value="RECOUNT_REQUESTED">RECOUNT_REQUESTED</option>
              <option value="CANCELLED">CANCELLED</option>
            </select>
            <button type="button" onClick={loadData} className="p-2 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer">
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900 text-slate-200 font-bold text-[11px] uppercase">
              <tr>
                <th className="p-3">AssignmentID</th>
                <th className="p-3">SKU &amp; Produk</th>
                <th className="p-3">MP &amp; PIC</th>
                <th className="p-3">SLOC</th>
                <th className="p-3">Freq / Priority</th>
                <th className="p-3">Status</th>
                <th className="p-3">TA Gate</th>
                <th className="p-3 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredAssignments.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-6 text-center text-slate-500">
                    Belum ada assignment. Tarik SKU dari Master Stocklist untuk memulai pekerjaan DCC.
                  </td>
                </tr>
              ) : (
                filteredAssignments.map((a) => (
                  <tr key={a.assignmentId} className="hover:bg-slate-50">
                    <td className="p-3 font-mono font-bold text-blue-700 whitespace-nowrap">
                      {a.assignmentId}
                      {a.isRecount && (
                        <span className="block text-[10px] text-amber-600 font-sans font-bold">RECOUNT</span>
                      )}
                    </td>
                    <td className="p-3">
                      <div className="flex items-center gap-2.5">
                        <ProductImage
                          sku={a.sku}
                          productName={a.productName}
                          productType={a.productType}
                          imageUrl={a.imageUrl}
                          barcode={a.barcode}
                          autoResolve
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="font-bold">{a.sku}</div>
                          <div className="text-slate-500 line-clamp-1 max-w-[220px]">{a.productName}</div>
                        </div>
                      </div>
                    </td>
                    <td className="p-3">
                      <div className="flex items-center gap-1.5">
                        {a.picAvatar ? (
                          <img
                            src={a.picAvatar}
                            alt={a.picName}
                            referrerPolicy="no-referrer"
                            className="w-5 h-5 rounded-full object-cover border border-slate-300 shrink-0"
                          />
                        ) : (
                          <span className="w-5 h-5 rounded-full bg-slate-800 text-white text-[9px] font-bold flex items-center justify-center shrink-0">
                            {(a.picName || 'MP').slice(0, 2).toUpperCase()}
                          </span>
                        )}
                        <span
                          className={`px-1.5 py-0.5 rounded font-bold uppercase text-[10px] ${
                            a.mpRole === 'ic'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-sky-100 text-sky-800'
                          }`}
                        >
                          {a.mpRole}
                        </span>
                        <span className="font-semibold truncate max-w-[120px]">{a.picName}</span>
                      </div>
                    </td>
                    <td className="p-3 font-mono text-slate-700">{a.sloc}</td>
                    <td className="p-3">
                      <div>{a.frequency}</div>
                      <div className="text-[10px] font-bold text-slate-500">{a.priority} &bull; {a.dccDate}</div>
                    </td>
                    <td className="p-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          a.status === 'COMPLETED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : a.status === 'RECOUNT_REQUESTED'
                            ? 'bg-amber-100 text-amber-800'
                            : a.status === 'CANCELLED'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-blue-100 text-blue-800'
                        }`}
                      >
                        {a.status}
                      </span>
                    </td>
                    <td className="p-3">
                      {a.requiresTaGate ? (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            a.taGateStatus === 'CLEARED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : a.taGateStatus === 'NOT_CLEARED'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {a.taGateStatus}
                        </span>
                      ) : (
                        <span className="text-[10px] text-slate-400">Non-Gate</span>
                      )}
                    </td>
                    <td className="p-3 text-center whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {a.status !== 'CANCELLED' && a.status !== 'COMPLETED' && (
                          <button
                            type="button"
                            onClick={() => handleCancelAssignment(a.assignmentId)}
                            className="p-1 text-amber-600 hover:text-amber-800 cursor-pointer"
                            title="Batalkan assignment"
                          >
                            <XCircle className="w-4 h-4" />
                          </button>
                        )}
                        {confirmDeleteAsgId === a.assignmentId ? (
                          <button
                            type="button"
                            onClick={() => handleDeleteAssignment(a.assignmentId)}
                            className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                          >
                            Hapus?
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteAsgId(a.assignmentId)}
                            className="p-1 text-rose-600 hover:text-rose-800 cursor-pointer"
                            title="Hapus assignment permanen"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
