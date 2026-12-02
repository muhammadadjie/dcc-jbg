import React, { useState, useEffect, useCallback } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  Plus,
  Minus,
  Save,
  Trash2,
  RefreshCw,
  FileSpreadsheet,
  Sparkles,
  Share2,
} from 'lucide-react';
import {
  CleansingDdnRecord,
  DccAssetRecord,
  DccBasketRecord,
  OfficialRole,
  ProjectType,
} from '../types';
import { apiFetch } from '../utils/dccApi';
import { exportProjectsToExcel, formatWibTimestamp } from '../utils/appsheetSync';

interface ProjectSubViewsProps {
  currentProject: ProjectType;
  userName: string;
  userRole?: OfficialRole;
  hubCode: string;
  hubName: string;
}

export const ProjectSubViews: React.FC<ProjectSubViewsProps> = ({
  currentProject,
  userName,
  userRole = 'ic',
  hubCode,
}) => {
  const [assets, setAssets] = useState<DccAssetRecord[]>([]);
  const [baskets, setBaskets] = useState<DccBasketRecord[]>([]);
  const [ddnList, setDdnList] = useState<CleansingDdnRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [syncingMsltc, setSyncingMsltc] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Add Asset form
  const [showAddAsset, setShowAddAsset] = useState(false);
  const [newAssetName, setNewAssetName] = useState('');
  const [newAssetCategory, setNewAssetCategory] = useState('Operasional Hub');
  const [newAssetCondition, setNewAssetCondition] = useState('Baik (Normal)');
  const [newAssetQtySys, setNewAssetQtySys] = useState(1);
  const [newAssetQtyAct, setNewAssetQtyAct] = useState(1);
  const [newAssetNotes, setNewAssetNotes] = useState('');

  // Add Basket form
  const [showAddBasket, setShowAddBasket] = useState(false);
  const [newBasketType, setNewBasketType] = useState('Keranjang Halal (Biru)');
  const [newBasketStandard, setNewBasketStandard] = useState('Halal Certified Food Only');
  const [newBasketSys, setNewBasketSys] = useState(0);
  const [newBasketGood, setNewBasketGood] = useState(0);
  const [newBasketBad, setNewBasketBad] = useState(0);
  const [newBasketNotes, setNewBasketNotes] = useState('');

  // Add DDN form
  const [showAddDdn, setShowAddDdn] = useState(false);
  const [newDdnDo, setNewDdnDo] = useState('');
  const [newDdnVendor, setNewDdnVendor] = useState('');
  const [newDdnSku, setNewDdnSku] = useState('');
  const [newDdnProduct, setNewDdnProduct] = useState('');
  const [newDdnQtyDo, setNewDdnQtyDo] = useState(0);
  const [newDdnQtyRec, setNewDdnQtyRec] = useState(0);
  const [newDdnNotes, setNewDdnNotes] = useState('');

  const canDeleteItems =
    userRole === 'super_admin' || userRole === 'leader_hub' || userRole === 'ta_leader';
  const canSyncMsltc =
    userRole === 'super_admin' ||
    userRole === 'leader_hub' ||
    userRole === 'ta_leader' ||
    userRole === 'ta_mobile';

  const loadAllProjects = useCallback(async () => {
    setLoading(true);
    try {
      const hub = hubCode || 'JBG';
      const [aRes, bRes, dRes] = await Promise.all([
        apiFetch<{ assets: DccAssetRecord[] }>(`/api/dcc/projects/assets?hubCode=${encodeURIComponent(hub)}`),
        apiFetch<{ baskets: DccBasketRecord[] }>(`/api/dcc/projects/baskets?hubCode=${encodeURIComponent(hub)}`),
        apiFetch<{ items: CleansingDdnRecord[] }>(`/api/dcc/projects/ddn?hubCode=${encodeURIComponent(hub)}`),
      ]);
      setAssets(aRes.assets || []);
      setBaskets(bRes.baskets || []);
      setDdnList(dRes.items || []);
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Gagal narik data operasional dari database.' });
    } finally {
      setLoading(false);
    }
  }, [hubCode]);

  useEffect(() => {
    loadAllProjects();
  }, [loadAllProjects]);

  const handleSyncMsltc = async (pushToAppsheet: boolean) => {
    setSyncingMsltc(true);
    setNotice(null);
    try {
      const res = await apiFetch<{
        flaggedSkuCount?: number;
        createdDdnCount?: number;
        appsheetPushed?: boolean;
        message?: string;
      }>('/api/dcc/msltc/sync', {
        method: 'POST',
        body: JSON.stringify({
          hubCode: hubCode || 'JBG',
          pushToAppsheet,
        }),
      });
      setNotice({
        type: 'success',
        text:
          res.message ||
          `Sync MSLTC v5 beres! ${res.flaggedSkuCount ?? 0} temuan Near ED/Bad dicek, ${res.createdDdnCount ?? 0} DDN baru otomatis ke-generate${res.appsheetPushed ? ' & ke-push ke AppSheet!' : '.'}`,
      });
      await loadAllProjects();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Gagal sync MSLTC v5.' });
    } finally {
      setSyncingMsltc(false);
    }
  };

  const handleSaveAsset = async (asset: DccAssetRecord) => {
    setSavingId(asset.assetId);
    setNotice(null);
    try {
      await apiFetch('/api/dcc/projects/assets', {
        method: 'POST',
        body: JSON.stringify({
          assetId: asset.assetId,
          hubCode: hubCode || 'JBG',
          name: asset.name,
          category: asset.category,
          condition: asset.condition,
          qtySystem: asset.qtySystem,
          qtyActual: asset.qtyActual,
          notes: asset.notes,
          verifiedBy: userName,
        }),
      });
      setNotice({ type: 'success', text: `Asset "${asset.name}" beres kesimpen di database oleh ${userName}.` });
      await loadAllProjects();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Gagal nyimpen verifikasi asset.' });
    } finally {
      setSavingId(null);
    }
  };

  const handleCreateAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAssetName.trim()) return;
    setSavingId('NEW_ASSET');
    setNotice(null);
    try {
      await apiFetch('/api/dcc/projects/assets', {
        method: 'POST',
        body: JSON.stringify({
          hubCode: hubCode || 'JBG',
          name: newAssetName.trim(),
          category: newAssetCategory.trim() || 'Operasional Hub',
          condition: newAssetCondition,
          qtySystem: newAssetQtySys,
          qtyActual: newAssetQtyAct,
          notes: newAssetNotes.trim(),
          verifiedBy: userName,
        }),
      });
      setNewAssetName('');
      setNewAssetNotes('');
      setNewAssetQtySys(1);
      setNewAssetQtyAct(1);
      setShowAddAsset(false);
      setNotice({ type: 'success', text: 'Asset baru berhasil ditambahin ke PostgreSQL!' });
      await loadAllProjects();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setSavingId(null);
    }
  };

  const handleDeleteAsset = async (assetId: string) => {
    setSavingId(assetId);
    try {
      await apiFetch(`/api/dcc/projects/assets/${encodeURIComponent(assetId)}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      setNotice({ type: 'success', text: `Asset ${assetId} udah dihapus permanen.` });
      await loadAllProjects();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveBasket = async (basket: DccBasketRecord) => {
    setSavingId(basket.basketId);
    setNotice(null);
    try {
      await apiFetch('/api/dcc/projects/baskets', {
        method: 'POST',
        body: JSON.stringify({
          basketId: basket.basketId,
          hubCode: hubCode || 'JBG',
          basketType: basket.basketType,
          standard: basket.standard,
          systemQty: basket.systemQty,
          goodQty: basket.goodQty,
          badQty: basket.badQty,
          notes: basket.notes,
          verifiedBy: userName,
        }),
      });
      setNotice({ type: 'success', text: `Verifikasi ${basket.basketType} udah aman tersimpan!` });
      await loadAllProjects();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setSavingId(null);
    }
  };

  const handleCreateBasket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBasketType.trim()) return;
    setSavingId('NEW_BASKET');
    setNotice(null);
    try {
      await apiFetch('/api/dcc/projects/baskets', {
        method: 'POST',
        body: JSON.stringify({
          hubCode: hubCode || 'JBG',
          basketType: newBasketType.trim(),
          standard: newBasketStandard.trim(),
          systemQty: newBasketSys,
          goodQty: newBasketGood,
          badQty: newBasketBad,
          notes: newBasketNotes.trim(),
          verifiedBy: userName,
        }),
      });
      setShowAddBasket(false);
      setNewBasketNotes('');
      setNotice({ type: 'success', text: 'Data keranjang berhasil ditambahin ke Hub!' });
      await loadAllProjects();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setSavingId(null);
    }
  };

  const handleDeleteBasket = async (basketId: string) => {
    setSavingId(basketId);
    try {
      await apiFetch(`/api/dcc/projects/baskets/${encodeURIComponent(basketId)}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      setNotice({ type: 'success', text: `Basket ${basketId} udah dihapus.` });
      await loadAllProjects();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setSavingId(null);
    }
  };

  const handleCreateDdn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDdnDo.trim() || !newDdnSku.trim()) return;
    setSavingId('NEW_DDN');
    setNotice(null);
    try {
      await apiFetch('/api/dcc/projects/ddn', {
        method: 'POST',
        body: JSON.stringify({
          hubCode: hubCode || 'JBG',
          doNumber: newDdnDo.trim(),
          vendor: newDdnVendor.trim() || 'DC Central',
          sku: newDdnSku.trim().toUpperCase(),
          productName: newDdnProduct.trim() || newDdnSku.trim(),
          qtyDo: newDdnQtyDo,
          qtyReceived: newDdnQtyRec,
          gapQty: newDdnQtyRec - newDdnQtyDo,
          status: newDdnQtyRec - newDdnQtyDo === 0 ? 'Resolved Clean' : 'Farming Pending',
          resolutionNotes: newDdnNotes.trim(),
        }),
      });
      setShowAddDdn(false);
      setNewDdnDo('');
      setNewDdnVendor('');
      setNewDdnSku('');
      setNewDdnProduct('');
      setNewDdnNotes('');
      setNotice({ type: 'success', text: 'Dokumen DDN baru udah masuk antrean!' });
      await loadAllProjects();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setSavingId(null);
    }
  };

  const handleResolveDdn = async (ddn: CleansingDdnRecord) => {
    setSavingId(ddn.ddnId);
    setNotice(null);
    try {
      await apiFetch('/api/dcc/projects/ddn', {
        method: 'POST',
        body: JSON.stringify({
          ddnId: ddn.ddnId,
          hubCode: hubCode || 'JBG',
          doNumber: ddn.doNumber,
          vendor: ddn.vendor,
          sku: ddn.sku,
          productName: ddn.productName,
          qtyDo: ddn.qtyDo,
          qtyReceived: ddn.qtyDo,
          gapQty: 0,
          status: 'Resolved Clean',
          ddnDate: ddn.ddnDate,
          resolutionNotes: ddn.resolutionNotes || `Resolved clean oleh ${userName}`,
        }),
      });
      setNotice({ type: 'success', text: `DDN ${ddn.ddnId} beres di-clean & status jadi Resolved!` });
      await loadAllProjects();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setSavingId(null);
    }
  };

  const handleDeleteDdn = async (ddnId: string) => {
    setSavingId(ddnId);
    try {
      await apiFetch(`/api/dcc/projects/ddn/${encodeURIComponent(ddnId)}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      setNotice({ type: 'success', text: `DDN ${ddnId} udah dihapus permanen.` });
      await loadAllProjects();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setSavingId(null);
    }
  };

  const renderTopActionButtons = (addLabel: string, onOpenAdd: () => void) => (
    <div className="flex flex-wrap items-center gap-2">
      {canSyncMsltc && (
        <button
          type="button"
          onClick={() => handleSyncMsltc(true)}
          disabled={syncingMsltc}
          className="px-3.5 py-2 bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Share2 className={`w-3.5 h-3.5 ${syncingMsltc ? 'animate-spin' : ''}`} />
          <span>{syncingMsltc ? 'Lagi Sync...' : 'Sync MSLTC v5 + AppSheet'}</span>
        </button>
      )}
      <button
        type="button"
        onClick={() => exportProjectsToExcel({ hubCode, assets, baskets, ddnItems: ddnList })}
        disabled={assets.length === 0 && baskets.length === 0 && ddnList.length === 0}
        className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
      >
        <FileSpreadsheet className="w-3.5 h-3.5" />
        <span>Download Excel (.xlsx)</span>
      </button>
      <button
        type="button"
        onClick={onOpenAdd}
        className="px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
      >
        <Plus className="w-3.5 h-3.5" />
        <span>{addLabel}</span>
      </button>
      <button
        type="button"
        onClick={loadAllProjects}
        className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
      >
        <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
      </button>
    </div>
  );

  // 1. DCC Asset Hub
  if (currentProject === 'dcc_asset') {
    return (
      <div className="space-y-4">
        {notice && (
          <div
            className={`p-3 text-xs font-bold rounded-2xl border flex items-center gap-2 ${
              notice.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            {notice.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
            <span>{notice.text}</span>
          </div>
        )}

        <div className="bg-gradient-to-r from-slate-900 to-blue-950 text-white rounded-3xl p-5 border border-slate-800 shadow-md flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <span className="bg-blue-500/20 text-blue-300 text-xs px-2.5 py-0.5 rounded-full font-bold border border-blue-500/30">
              Opname Fisik Asset &bull; Hub {hubCode}
            </span>
            <h2 className="text-xl font-bold mt-1.5">DCC Asset Management Hub (Live DB)</h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Cek fisik peralatan hub lu (chiller, PDA, trolley, printer) — semua real kesimpen di PostgreSQL, zero data palsu.
            </p>
          </div>
          {renderTopActionButtons('Tambah Asset', () => setShowAddAsset((v) => !v))}
        </div>

        {showAddAsset && (
          <form onSubmit={handleCreateAsset} className="bg-white rounded-3xl p-4 border border-slate-200 shadow-sm grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="sm:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">Nama Asset *</label>
              <input
                type="text"
                required
                value={newAssetName}
                onChange={(e) => setNewAssetName(e.target.value)}
                placeholder="Mis. Pallet Jack 2.5T / PDA Scanner Honeywell"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Kategori</label>
              <input
                type="text"
                value={newAssetCategory}
                onChange={(e) => setNewAssetCategory(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Kondisi</label>
              <select
                value={newAssetCondition}
                onChange={(e) => setNewAssetCondition(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
              >
                <option value="Baik (Normal)">Baik (Normal)</option>
                <option value="Butuh Servis">Butuh Servis</option>
                <option value="Rusak / Afkir">Rusak / Afkir</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Qty Sistem</label>
              <input
                type="number"
                min={0}
                value={newAssetQtySys}
                onChange={(e) => setNewAssetQtySys(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Qty Aktual Fisik</label>
              <input
                type="number"
                min={0}
                value={newAssetQtyAct}
                onChange={(e) => setNewAssetQtyAct(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">Catatan (Opsional)</label>
              <input
                type="text"
                value={newAssetNotes}
                onChange={(e) => setNewAssetNotes(e.target.value)}
                placeholder="Lokasi / nomor seri / kendala..."
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
              />
            </div>
            <div className="flex items-end gap-2">
              <button
                type="submit"
                disabled={savingId === 'NEW_ASSET'}
                className="flex-1 py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl cursor-pointer"
              >
                {savingId === 'NEW_ASSET' ? 'Nyimpen...' : 'Simpan Asset'}
              </button>
              <button
                type="button"
                onClick={() => setShowAddAsset(false)}
                className="px-3 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl cursor-pointer"
              >
                Batal
              </button>
            </div>
          </form>
        )}

        {assets.length === 0 ? (
          <div className="bg-white rounded-3xl p-8 border border-slate-200 text-center text-xs text-slate-500 space-y-2">
            <Sparkles className="w-8 h-8 text-blue-400 mx-auto" />
            <p className="font-bold text-slate-800 text-sm">Belum ada data asset real di Hub {hubCode}</p>
            <p>Klik tombol <strong>Tambah Asset</strong> di atas buat mulai input asset real di hub lu.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {assets.map((asset, idx) => (
              <div key={asset.assetId} className="bg-white rounded-3xl p-4 border border-slate-200 shadow-xs space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-[10px] font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded">
                      {asset.assetId}
                    </span>
                    <h3 className="font-bold text-slate-900 text-sm mt-1">{asset.name}</h3>
                    <p className="text-xs text-slate-500">{asset.category}</p>
                  </div>

                  <select
                    value={asset.condition}
                    onChange={(e) => {
                      const copy = [...assets];
                      copy[idx] = { ...copy[idx], condition: e.target.value };
                      setAssets(copy);
                    }}
                    className={`text-[11px] font-bold px-2.5 py-1 rounded-xl border ${
                      asset.condition.includes('Baik')
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-amber-50 text-amber-700 border-amber-200'
                    }`}
                  >
                    <option value="Baik (Normal)">Baik (Normal)</option>
                    <option value="Butuh Servis">Butuh Servis</option>
                    <option value="Rusak / Afkir">Rusak / Afkir</option>
                  </select>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                  <div className="text-xs">
                    <span className="text-slate-400 block text-[10px]">Qty Sistem / Variance:</span>
                    <span className="font-mono tabular-nums font-bold text-slate-700">
                      {asset.qtySystem} Unit ({asset.qtyActual - asset.qtySystem >= 0 ? `+${asset.qtyActual - asset.qtySystem}` : asset.qtyActual - asset.qtySystem})
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-500">Fisik:</span>
                    <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
                      <button
                        type="button"
                        onClick={() => {
                          const copy = [...assets];
                          copy[idx] = { ...copy[idx], qtyActual: Math.max(0, copy[idx].qtyActual - 1) };
                          setAssets(copy);
                        }}
                        className="w-7 h-7 bg-white rounded-lg text-slate-700 flex items-center justify-center font-bold shadow-xs cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-8 text-center font-mono tabular-nums font-bold text-sm text-slate-900">
                        {asset.qtyActual}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const copy = [...assets];
                          copy[idx] = { ...copy[idx], qtyActual: copy[idx].qtyActual + 1 };
                          setAssets(copy);
                        }}
                        className="w-7 h-7 bg-white rounded-lg text-slate-700 flex items-center justify-center font-bold shadow-xs cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                <div className="text-[11px] text-slate-500 flex items-center justify-between">
                  <span>Verifikator: {asset.verifiedBy || '-'}</span>
                  <span className="font-mono">{formatWibTimestamp(asset.verifiedAt || asset.updatedAt)}</span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={savingId === asset.assetId}
                    onClick={() => handleSaveAsset(asset)}
                    className="flex-1 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingId === asset.assetId ? 'Nyimpen...' : 'Simpan Verifikasi'}</span>
                  </button>
                  {canDeleteItems &&
                    (confirmDeleteId === asset.assetId ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDeleteAsset(asset.assetId)}
                          className="px-2.5 py-2 bg-rose-600 text-white text-xs font-bold rounded-xl cursor-pointer"
                        >
                          Yakin?
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-2 bg-slate-100 text-slate-700 text-xs font-bold rounded-xl cursor-pointer"
                        >
                          Gak
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(asset.assetId)}
                        className="p-2 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-xl cursor-pointer"
                        title="Hapus Asset"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // 2. DCC Basket Hub (Halal Segregation)
  if (currentProject === 'dcc_basket') {
    return (
      <div className="space-y-4">
        {notice && (
          <div
            className={`p-3 text-xs font-bold rounded-2xl border flex items-center gap-2 ${
              notice.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            {notice.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
            <span>{notice.text}</span>
          </div>
        )}

        <div className="bg-gradient-to-r from-purple-900 to-indigo-950 text-white rounded-3xl p-5 border border-purple-800 shadow-md flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <span className="bg-purple-500/20 text-purple-300 text-xs px-2.5 py-0.5 rounded-full font-bold border border-purple-500/30">
              Halal Compliance &bull; Hub {hubCode}
            </span>
            <h2 className="text-xl font-bold mt-1.5">DCC Basket Management Hub (Live DB)</h2>
            <p className="text-xs text-purple-200/80 mt-0.5">
              Jaga ketat pemisahan keranjang Halal vs Non-Halal sesuai standar Astro. Jangan sampe kecampur!
            </p>
          </div>
          {renderTopActionButtons('Tambah Keranjang', () => setShowAddBasket((v) => !v))}
        </div>

        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 text-xs text-rose-800 flex items-center gap-2">
          <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
          <span>
            <strong>Aturan Ketat Halal:</strong> Keranjang Biru (Halal) DILARANG KERAS dipake buat produk non-halal/pork/pet food. Keranjang pecah langsung pisahin ya!
          </span>
        </div>

        {showAddBasket && (
          <form onSubmit={handleCreateBasket} className="bg-white rounded-3xl p-4 border border-slate-200 shadow-sm grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Tipe Keranjang *</label>
              <input
                type="text"
                required
                value={newBasketType}
                onChange={(e) => setNewBasketType(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">Standar Halal / Peruntukan</label>
              <input
                type="text"
                value={newBasketStandard}
                onChange={(e) => setNewBasketStandard(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Qty Sistem</label>
              <input
                type="number"
                min={0}
                value={newBasketSys}
                onChange={(e) => setNewBasketSys(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Fisik Good</label>
              <input
                type="number"
                min={0}
                value={newBasketGood}
                onChange={(e) => setNewBasketGood(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Fisik Rusak</label>
              <input
                type="number"
                min={0}
                value={newBasketBad}
                onChange={(e) => setNewBasketBad(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">Catatan</label>
              <input
                type="text"
                value={newBasketNotes}
                onChange={(e) => setNewBasketNotes(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
              />
            </div>
            <div className="flex items-end gap-2">
              <button type="submit" disabled={savingId === 'NEW_BASKET'} className="flex-1 py-2 bg-purple-700 hover:bg-purple-600 text-white font-bold rounded-xl cursor-pointer">
                Simpan Basket
              </button>
              <button type="button" onClick={() => setShowAddBasket(false)} className="px-3 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl cursor-pointer">
                Batal
              </button>
            </div>
          </form>
        )}

        {baskets.length === 0 ? (
          <div className="bg-white rounded-3xl p-8 border border-slate-200 text-center text-xs text-slate-500 space-y-2">
            <Sparkles className="w-8 h-8 text-purple-400 mx-auto" />
            <p className="font-bold text-slate-800 text-sm">Belum ada data keranjang di Hub {hubCode}</p>
            <p>Klik <strong>Tambah Keranjang</strong> di atas buat catat jumlah keranjang Halal / Non-Halal / Fresh.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {baskets.map((basket, idx) => (
              <div key={basket.basketId} className="bg-white rounded-3xl p-4 border border-slate-200 shadow-xs space-y-3">
                <div>
                  <span className="font-mono text-[10px] font-bold text-purple-700 bg-purple-50 px-2 py-0.5 rounded">
                    {basket.basketId}
                  </span>
                  <h3 className="font-bold text-slate-900 text-sm mt-1">{basket.basketType}</h3>
                  <p className="text-[11px] text-slate-500">{basket.standard}</p>
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-100 text-xs">
                  <div className="flex justify-between items-center">
                    <span className="text-emerald-700 font-semibold">Fisik Good (Siap Pakai):</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const copy = [...baskets];
                          copy[idx] = { ...copy[idx], goodQty: Math.max(0, copy[idx].goodQty - 1) };
                          setBaskets(copy);
                        }}
                        className="w-6 h-6 bg-slate-100 rounded text-slate-700 font-bold flex items-center justify-center cursor-pointer"
                      >
                        -
                      </button>
                      <span className="font-mono tabular-nums font-bold w-8 text-center">{basket.goodQty}</span>
                      <button
                        type="button"
                        onClick={() => {
                          const copy = [...baskets];
                          copy[idx] = { ...copy[idx], goodQty: copy[idx].goodQty + 1 };
                          setBaskets(copy);
                        }}
                        className="w-6 h-6 bg-slate-100 rounded text-slate-700 font-bold flex items-center justify-center cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  <div className="flex justify-between items-center">
                    <span className="text-rose-700 font-semibold">Fisik Rusak / Pecah:</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const copy = [...baskets];
                          copy[idx] = { ...copy[idx], badQty: Math.max(0, copy[idx].badQty - 1) };
                          setBaskets(copy);
                        }}
                        className="w-6 h-6 bg-slate-100 rounded text-slate-700 font-bold flex items-center justify-center cursor-pointer"
                      >
                        -
                      </button>
                      <span className="font-mono tabular-nums font-bold w-8 text-center">{basket.badQty}</span>
                      <button
                        type="button"
                        onClick={() => {
                          const copy = [...baskets];
                          copy[idx] = { ...copy[idx], badQty: copy[idx].badQty + 1 };
                          setBaskets(copy);
                        }}
                        className="w-6 h-6 bg-slate-100 rounded text-slate-700 font-bold flex items-center justify-center cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  <div className="flex justify-between items-center pt-1 border-t border-slate-100">
                    <span className="text-slate-500">Sistem Available:</span>
                    <span className="font-mono tabular-nums font-bold text-slate-700">{basket.systemQty} Pcs</span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={savingId === basket.basketId}
                    onClick={() => handleSaveBasket(basket)}
                    className="flex-1 py-2 bg-purple-700 hover:bg-purple-600 text-white font-bold text-xs rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingId === basket.basketId ? 'Nyimpen...' : 'Simpan Verifikasi'}</span>
                  </button>
                  {canDeleteItems &&
                    (confirmDeleteId === basket.basketId ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDeleteBasket(basket.basketId)}
                          className="px-2.5 py-2 bg-rose-600 text-white text-xs font-bold rounded-xl cursor-pointer"
                        >
                          Yakin?
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-2 bg-slate-100 text-slate-700 text-xs font-bold rounded-xl cursor-pointer"
                        >
                          Gak
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(basket.basketId)}
                        className="p-2 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-xl cursor-pointer"
                        title="Hapus Keranjang"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // 3. Cleansing DDN
  if (currentProject === 'cleansing_ddn') {
    return (
      <div className="space-y-4">
        {notice && (
          <div
            className={`p-3 text-xs font-bold rounded-2xl border flex items-center gap-2 ${
              notice.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            {notice.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
            <span>{notice.text}</span>
          </div>
        )}

        <div className="bg-gradient-to-r from-amber-950 to-slate-900 text-white rounded-3xl p-5 border border-amber-900 shadow-md flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <span className="bg-amber-500/20 text-amber-300 text-xs px-2.5 py-0.5 rounded-full font-bold border border-amber-500/30">
              Delivery Discrepancies Notes &bull; Hub {hubCode}
            </span>
            <h2 className="text-xl font-bold mt-1.5">Cleansing DDN &amp; Farming Discrepancy (Live DB)</h2>
            <p className="text-xs text-amber-200/80 mt-0.5">
              Beresin selisih DO vendor / DC sebelum laporan ditutup ke DCC MSLTC v5. Klik Sync MSLTC v5 buat auto-generate DDN dari temuan gap!
            </p>
          </div>
          {renderTopActionButtons('Tambah DDN Manual', () => setShowAddDdn((v) => !v))}
        </div>

        {showAddDdn && (
          <form onSubmit={handleCreateDdn} className="bg-white rounded-3xl p-4 border border-slate-200 shadow-sm grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Nomor DO / PO *</label>
              <input
                type="text"
                required
                value={newDdnDo}
                onChange={(e) => setNewDdnDo(e.target.value)}
                placeholder="DO/DC-SBY/11092"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Vendor / DC Pengirim</label>
              <input
                type="text"
                value={newDdnVendor}
                onChange={(e) => setNewDdnVendor(e.target.value)}
                placeholder="DC Astro Surabaya"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">SKU *</label>
              <input
                type="text"
                required
                value={newDdnSku}
                onChange={(e) => setNewDdnSku(e.target.value)}
                placeholder="JBG-971671"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Nama Produk</label>
              <input
                type="text"
                value={newDdnProduct}
                onChange={(e) => setNewDdnProduct(e.target.value)}
                placeholder="Nama item..."
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Qty DO</label>
              <input
                type="number"
                value={newDdnQtyDo}
                onChange={(e) => setNewDdnQtyDo(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Qty Diterima</label>
              <input
                type="number"
                value={newDdnQtyRec}
                onChange={(e) => setNewDdnQtyRec(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">Catatan Selisih</label>
              <input
                type="text"
                value={newDdnNotes}
                onChange={(e) => setNewDdnNotes(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
              />
            </div>
            <div className="flex items-end gap-2">
              <button type="submit" disabled={savingId === 'NEW_DDN'} className="flex-1 py-2 bg-amber-600 hover:bg-amber-500 text-white font-bold rounded-xl cursor-pointer">
                Simpan DDN
              </button>
              <button type="button" onClick={() => setShowAddDdn(false)} className="px-3 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl cursor-pointer">
                Batal
              </button>
            </div>
          </form>
        )}

        <div className="bg-white rounded-3xl p-4 border border-slate-200 shadow-xs space-y-3">
          <div className="flex justify-between items-center">
            <h3 className="font-bold text-slate-900 text-sm">Daftar Dokumen DDN Real ({ddnList.length})</h3>
            <span className="text-xs text-slate-500 font-mono">
              Pending: {ddnList.filter((d) => d.status !== 'Resolved Clean').length}
            </span>
          </div>

          {ddnList.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 space-y-2">
              <p className="font-bold text-slate-800">Belum ada dokumen DDN di Hub {hubCode}.</p>
              <p>Tambah DDN manual atau klik <strong>Sync MSLTC v5 + AppSheet</strong> buat tarik otomatis temuan selisih.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {ddnList.map((ddn) => (
                <div
                  key={ddn.ddnId}
                  className="p-3 rounded-2xl border border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-blue-700 bg-blue-100 px-2 py-0.5 rounded">
                        {ddn.ddnId}
                      </span>
                      <span className="text-xs font-semibold text-slate-700">{ddn.doNumber}</span>
                      <span className="text-[10px] text-slate-400 font-mono">({ddn.ddnDate})</span>
                    </div>
                    <p className="font-bold text-slate-900 text-xs mt-1">
                      {ddn.sku} — {ddn.productName}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Sumber: {ddn.vendor} · DO: {ddn.qtyDo} / Terima: {ddn.qtyReceived}
                    </p>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <div className="text-right">
                      <span className="text-[10px] text-slate-400 block font-semibold">Selisih:</span>
                      <span
                        className={`text-sm font-mono tabular-nums font-black ${
                          ddn.gapQty === 0 ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {ddn.gapQty > 0 ? `+${ddn.gapQty}` : ddn.gapQty} Pcs
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleResolveDdn(ddn)}
                      disabled={ddn.status === 'Resolved Clean' || savingId === ddn.ddnId}
                      className={`px-3 py-1.5 rounded-xl font-bold text-xs transition-colors cursor-pointer ${
                        ddn.status === 'Resolved Clean'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-600 hover:bg-amber-500 text-white'
                      }`}
                    >
                      {ddn.status === 'Resolved Clean' ? 'Sudah Clean' : 'Beresin (Farming)'}
                    </button>

                    {canDeleteItems &&
                      (confirmDeleteId === ddn.ddnId ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleDeleteDdn(ddn.ddnId)}
                            className="px-2 py-1.5 bg-rose-600 text-white text-xs font-bold rounded-xl cursor-pointer"
                          >
                            Yakin?
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1.5 bg-slate-200 text-slate-700 text-xs font-bold rounded-xl cursor-pointer"
                          >
                            Gak
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(ddn.ddnId)}
                          className="p-2 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-xl cursor-pointer"
                          title="Hapus DDN"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  return null;
};
