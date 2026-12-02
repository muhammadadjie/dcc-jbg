import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Boxes,
  Search,
  UploadCloud,
  Download,
  ChevronLeft,
  ChevronRight,
  CheckSquare,
  Square,
  Send,
  Eye,
  X,
  RefreshCw,
  FileSpreadsheet,
  AlertCircle,
  CheckCircle2,
  Image as ImageIcon,
  Pencil,
  Columns3,
  Save,
  Trash2,
  Shuffle,
  CheckCheck,
} from 'lucide-react';
import { MasterSkuRecord, OfficialRole, ProductType } from '../types';
import { apiFetch } from '../utils/dccApi';
import { parseHizkiaExcelData } from '../utils/hizkiaExcelParser';
import { INITIAL_JBG_SHEETS } from '../utils/jbgSheetsData';
import { normalizeProductType } from '../utils/rolePermissions';
import { inspectExcelWorkbook, InspectedSheet } from '../utils/excelWorkbookParser';
import { ExcelSheetImportModal } from './ExcelSheetImportModal';
import { ProductImage } from './ProductImage';
import { parseRawDataJson, parseRawHeadersJson } from '../utils/appsheetSync';
import { auth } from '../firebase';

interface MasterSkuViewProps {
  hubCode: string;
  userRole: OfficialRole;
  onPullSelectedToLeader?: (skus: MasterSkuRecord[]) => void;
}

export const MasterSkuView: React.FC<MasterSkuViewProps> = ({
  hubCode,
  userRole,
  onPullSelectedToLeader,
}) => {
  const [items, setItems] = useState<MasterSkuRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [totalPages, setTotalPages] = useState(1);
  const [breakdown, setBreakdown] = useState<Array<{ productType: string; count: number }>>([]);

  const [search, setSearch] = useState('');
  const [productType, setProductType] = useState('ALL');
  const [slocFilter, setSlocFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [inventoryStatusFilter, setInventoryStatusFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState<'systemStock' | 'availableSystem' | 'sku' | 'productName' | 'sloc'>('systemStock');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const [selectedKeys, setSelectedKeys] = useState<Map<string, MasterSkuRecord>>(new Map());
  const [detailSku, setDetailSku] = useState<MasterSkuRecord | null>(null);
  const [showRawColumns, setShowRawColumns] = useState(false);
  const [resolvingImages, setResolvingImages] = useState(false);
  const [authToken, setAuthToken] = useState<string | null>(null);

  // Inline Update Mainlist modal state
  const [editingSku, setEditingSku] = useState<MasterSkuRecord | null>(null);
  const [editProductName, setEditProductName] = useState('');
  const [editProductType, setEditProductType] = useState<ProductType>('DRY');
  const [editSloc, setEditSloc] = useState('');
  const [editSystemStock, setEditSystemStock] = useState(0);
  const [editAvailableSystem, setEditAvailableSystem] = useState(0);
  const [editFrequency, setEditFrequency] = useState('Weekly');
  const [editBarcode, setEditBarcode] = useState('');
  const [editInventoryStatus, setEditInventoryStatus] = useState('Active');
  const [editImageUrl, setEditImageUrl] = useState('');
  const [editRawData, setEditRawData] = useState<Record<string, string>>({});
  const [savingEdit, setSavingEdit] = useState(false);

  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [deletingKeys, setDeletingKeys] = useState(false);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false);
  const [importProgress, setImportProgress] = useState<string | null>(null);
  const [randomCount, setRandomCount] = useState<number>(100);
  const [pickingRandom, setPickingRandom] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [pendingWorkbook, setPendingWorkbook] = useState<{
    fileName: string;
    sheets: InspectedSheet[];
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const canImportOrPull = userRole === 'super_admin' || userRole === 'leader_hub';
  const canBatchImages = userRole === 'super_admin' || userRole === 'leader_hub' || userRole === 'ta_leader';

  useEffect(() => {
    auth.currentUser?.getIdToken().then(setAuthToken).catch(() => setAuthToken(null));
  }, []);

  const dynamicExcelHeaders = useMemo(() => {
    if (!showRawColumns) return [];
    const seen = new Set<string>();
    for (const item of items) {
      const hdrs = parseRawHeadersJson(item.rawHeadersJson);
      for (const h of hdrs) {
        if (h && !seen.has(h)) seen.add(h);
      }
      if (hdrs.length === 0) {
        const raw = parseRawDataJson(item.rawDataJson);
        for (const k of Object.keys(raw)) {
          if (k && !seen.has(k)) seen.add(k);
        }
      }
      if (seen.size >= 16) break;
    }
    return Array.from(seen);
  }, [items, showRawColumns]);

  const loadMasterSkus = async (targetPage = page) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        hubCode: hubCode || 'JBG',
        page: String(targetPage),
        pageSize: String(pageSize),
        sortBy,
        sortOrder,
      });
      if (search.trim()) qs.set('search', search.trim());
      if (productType !== 'ALL') qs.set('productType', productType);
      if (slocFilter.trim()) qs.set('sloc', slocFilter.trim());
      if (categoryFilter.trim()) qs.set('category', categoryFilter.trim());
      if (inventoryStatusFilter !== 'ALL') qs.set('inventoryStatus', inventoryStatusFilter);

      const data = await apiFetch<{
        items: MasterSkuRecord[];
        total: number;
        page: number;
        totalPages: number;
        breakdown: Array<{ productType: string; count: number }>;
      }>(`/api/dcc/master-skus?${qs.toString()}`);

      setItems(data.items || []);
      setTotal(data.total || 0);
      setPage(data.page || targetPage);
      setTotalPages(data.totalPages || 1);
      setBreakdown(data.breakdown || []);
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Gagal memuat Master SKU.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMasterSkus(1);
  }, [hubCode, productType, inventoryStatusFilter, pageSize, sortBy, sortOrder]);

  const makeClientStockKey = (hub: string, skuCode: string, slocCode: string) =>
    `${String(hub || hubCode || 'JBG').trim().toUpperCase()}::${String(skuCode || '').trim().toUpperCase()}::${String(slocCode || 'UNASSIGNED').trim().toUpperCase()}`;

  const sendChunkedMasterUpload = async (
    rawItems: any[],
    sourceLabel: string,
    syncMode: 'REPLACE' | 'MERGE' = 'MERGE'
  ) => {
    setImporting(true);
    setNotice(null);
    const CHUNK = 500;
    let totalSent = 0;
    let totalCreated = 0;
    let totalUpdated = 0;
    const activeHub = hubCode || 'JBG';

    try {
      for (let i = 0; i < rawItems.length; i += CHUNK) {
        const chunk = rawItems.slice(i, i + CHUNK);
        setImportProgress(`Lagi upload ${Math.min(i + CHUNK, rawItems.length)} / ${rawItems.length} SKU...`);
        const res = await apiFetch<{ upsertedCount?: number; createdCount?: number; updatedCount?: number }>(
          '/api/dcc/master-skus/bulk',
          {
            method: 'POST',
            body: JSON.stringify({ items: chunk, hubCode: activeHub }),
          }
        );
        totalSent += res.upsertedCount ?? chunk.length;
        totalCreated += res.createdCount ?? 0;
        totalUpdated += res.updatedCount ?? 0;
      }

      let deactivatedMsg = '';
      if (syncMode === 'REPLACE' && rawItems.length > 0) {
        setImportProgress('Bersihin SKU lama yang udah gak ada di sheet terbaru...');
        const keepStockKeys = rawItems.map((it) =>
          makeClientStockKey(it.hubCode || activeHub, it.sku, it.sloc || 'UNASSIGNED')
        );
        const repRes = await apiFetch<{ deactivatedCount?: number }>('/api/dcc/master-skus/finalize-replace', {
          method: 'POST',
          body: JSON.stringify({ hubCode: activeHub, keepStockKeys }),
        });
        if (repRes.deactivatedCount) {
          deactivatedMsg = ` · ${repRes.deactivatedCount.toLocaleString('id-ID')} SKU lama dinonaktifkan biar gak numpuk`;
        }
      }

      setNotice({
        type: 'success',
        text: `Beres! ${totalSent.toLocaleString('id-ID')} SKU dari ${sourceLabel} masuk (${totalCreated.toLocaleString('id-ID')} baru · ${totalUpdated.toLocaleString('id-ID')} terupdate${deactivatedMsg}).`,
      });
      await loadMasterSkus(1);
    } catch (err: any) {
      setNotice({ type: 'error', text: `Gagal upload master SKU: ${err.message}` });
    } finally {
      setImporting(false);
      setImportProgress(null);
    }
  };

  const handleDeleteSingleSku = async (stockKey: string) => {
    setDeletingKeys(true);
    setNotice(null);
    try {
      await apiFetch(`/api/dcc/master-skus/${encodeURIComponent(stockKey)}`, { method: 'DELETE' });
      setConfirmDeleteKey(null);
      setSelectedKeys((prev) => {
        const next = new Map(prev);
        next.delete(stockKey);
        return next;
      });
      setNotice({ type: 'success', text: `SKU ${stockKey} udah dihapus dari Master Stocklist.` });
      await loadMasterSkus(page);
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Gagal hapus SKU.' });
    } finally {
      setDeletingKeys(false);
    }
  };

  const handleBatchDeleteSkus = async () => {
    const keys = Array.from(selectedKeys.keys());
    if (keys.length === 0) return;
    setDeletingKeys(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ deletedCount: number }>('/api/dcc/master-skus/delete-batch', {
        method: 'POST',
        body: JSON.stringify({ hubCode: hubCode || 'JBG', stockKeys: keys }),
      });
      setSelectedKeys(new Map());
      setConfirmBatchDelete(false);
      setNotice({ type: 'success', text: `${res.deletedCount} SKU terpilih berhasil dihapus dari database.` });
      await loadMasterSkus(1);
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Gagal hapus SKU terpilih.' });
    } finally {
      setDeletingKeys(false);
    }
  };

  const handleBatchResolveImages = async (forceRefresh = false) => {
    setResolvingImages(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ scanned: number; resolvedCount: number }>('/api/dcc/product-image/batch', {
        method: 'POST',
        body: JSON.stringify({ hubCode: hubCode || 'JBG', limit: 20, forceRefresh }),
      });
      setNotice({
        type: 'info',
        text: `Pencarian foto astronaut.id selesai: memindai ${res.scanned ?? 0} SKU, ditemukan ${res.resolvedCount ?? 0} foto produk asli sesuai nama produk.`,
      });
      await loadMasterSkus(page);
    } catch (err: any) {
      setNotice({ type: 'error', text: `Gagal mencari gambar produk online: ${err.message}` });
    } finally {
      setResolvingImages(false);
    }
  };

  const handlePickRandomSkus = async () => {
    const qty = Math.min(5000, Math.max(1, Number(randomCount) || 50));
    setPickingRandom(true);
    setNotice(null);
    try {
      const qs = new URLSearchParams({
        hubCode: hubCode || 'JBG',
        count: String(qty),
      });
      if (productType !== 'ALL') qs.set('productType', productType);
      if (slocFilter.trim()) qs.set('sloc', slocFilter.trim());
      if (search.trim()) qs.set('search', search.trim());

      const res = await apiFetch<{ items: MasterSkuRecord[]; count: number }>(
        `/api/dcc/master-skus/random?${qs.toString()}`
      );
      const picked = res.items || [];
      setSelectedKeys((prev) => {
        const next = new Map(prev);
        picked.forEach((it) => next.set(it.stockKey, it));
        return next;
      });
      setNotice({
        type: 'success',
        text: `${picked.length.toLocaleString('id-ID')} SKU random berhasil ditambahkan ke pilihan (bebas >250 SKU). Klik "Gas Tarik ke Leader Pull" untuk assign!`,
      });
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Gagal memilih SKU random.' });
    } finally {
      setPickingRandom(false);
    }
  };

  const handleSelectAllFiltered = async () => {
    setPickingRandom(true);
    setNotice(null);
    try {
      const qs = new URLSearchParams({
        hubCode: hubCode || 'JBG',
        page: '1',
        pageSize: '2000',
        sortBy,
        sortOrder,
      });
      if (search.trim()) qs.set('search', search.trim());
      if (productType !== 'ALL') qs.set('productType', productType);
      if (slocFilter.trim()) qs.set('sloc', slocFilter.trim());
      if (categoryFilter.trim()) qs.set('category', categoryFilter.trim());
      if (inventoryStatusFilter !== 'ALL') qs.set('inventoryStatus', inventoryStatusFilter);

      const res = await apiFetch<{ items: MasterSkuRecord[] }>(`/api/dcc/master-skus?${qs.toString()}`);
      const fetched = res.items || [];
      setSelectedKeys((prev) => {
        const next = new Map(prev);
        fetched.forEach((it) => next.set(it.stockKey, it));
        return next;
      });
      setNotice({
        type: 'success',
        text: `${fetched.length.toLocaleString('id-ID')} SKU hasil filter terpilih sekaligus.`,
      });
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Gagal memilih semua SKU filter.' });
    } finally {
      setPickingRandom(false);
    }
  };

  const openEditModal = (sku: MasterSkuRecord) => {
    setEditingSku(sku);
    setEditProductName(sku.productName || '');
    setEditProductType((sku.productType as ProductType) || 'DRY');
    setEditSloc(sku.sloc || 'UNASSIGNED');
    setEditSystemStock(Number(sku.systemStock) || 0);
    setEditAvailableSystem(Number(sku.availableSystem) || 0);
    setEditFrequency(sku.frequency || 'Weekly');
    setEditBarcode(sku.barcode || '');
    setEditInventoryStatus(sku.inventoryStatus || 'Active');
    setEditImageUrl(sku.imageUrl || '');
    setEditRawData(parseRawDataJson(sku.rawDataJson));
  };

  const handleSaveEditSku = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSku) return;
    setSavingEdit(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ sku: MasterSkuRecord }>(
        `/api/dcc/master-skus/${encodeURIComponent(editingSku.stockKey)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            productName: editProductName.trim(),
            productType: editProductType,
            sloc: editSloc.trim().toUpperCase(),
            systemStock: editSystemStock,
            availableSystem: editAvailableSystem,
            frequency: editFrequency,
            barcode: editBarcode.trim() || null,
            inventoryStatus: editInventoryStatus.trim() || 'Active',
            imageUrl: editImageUrl.trim() || null,
            rawData: editRawData,
          }),
        }
      );
      setItems((prev) => prev.map((it) => (it.stockKey === editingSku.stockKey ? res.sku : it)));
      setEditingSku(null);
      setNotice({
        type: 'success',
        text: `Mainlist SKU ${res.sku.sku} (SLOC ${res.sku.sloc}) berhasil diperbarui secara permanen.`,
      });
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Gagal memperbarui Mainlist SKU.' });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setNotice(null);
    try {
      const sheets = await inspectExcelWorkbook(file);
      if (sheets.length === 0) {
        setNotice({ type: 'error', text: `File "${file.name}" tidak memiliki sheet yang dapat dibaca.` });
        return;
      }
      setPendingWorkbook({ fileName: file.name, sheets });
    } catch (err: any) {
      setNotice({ type: 'error', text: `Error membaca file Excel/CSV: ${err.message}` });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleLoadBuiltInHizkia = async () => {
    const parsed = parseHizkiaExcelData();
    const mapped = parsed.map((p) => ({
      sku: p.sku,
      productName: p.productName,
      productType: normalizeProductType(p.productType),
      categoryL1: p.productType,
      hubCode: hubCode || 'JBG',
      sloc: p.sloc || 'UNASSIGNED',
      systemStock: p.stockAvail,
      availableSystem: p.stockAvail,
      frequency: p.frequency || 'Weekly',
      inventoryStatus: 'Active',
    }));
    await sendChunkedMasterUpload(mapped, 'Master TA Hizkia / Ihsan');
  };

  const handleLoadBuiltInJbgSheets = async () => {
    const allItems = INITIAL_JBG_SHEETS.flatMap((tab) =>
      tab.items.map((it) => ({
        sku: it.sku,
        productName: it.productName,
        productType: normalizeProductType(it.category),
        categoryL1: it.category,
        hubCode: hubCode || 'JBG',
        sloc: it.sloc || 'UNASSIGNED',
        systemStock: it.systemQty,
        availableSystem: it.systemQty,
        frequency: 'Weekly',
        inventoryStatus: 'Active',
      }))
    );
    await sendChunkedMasterUpload(allItems, 'Dataset JBG Existing Workspace');
  };

  const toggleSelect = (item: MasterSkuRecord) => {
    setSelectedKeys((prev) => {
      const next = new Map(prev);
      if (next.has(item.stockKey)) next.delete(item.stockKey);
      else next.set(item.stockKey, item);
      return next;
    });
  };

  const toggleSelectPage = () => {
    const allOnPageSelected = items.length > 0 && items.every((i) => selectedKeys.has(i.stockKey));
    setSelectedKeys((prev) => {
      const next = new Map(prev);
      if (allOnPageSelected) {
        items.forEach((i) => next.delete(i.stockKey));
      } else {
        items.forEach((i) => next.set(i.stockKey, i));
      }
      return next;
    });
  };

  const handleExportCsv = () => {
    if (items.length === 0) return;
    const baseHeaders = ['StockKey', 'SKU', 'Product_Name', 'Product_Type', 'HUB', 'SLOC', 'System_Stock', 'Available_System', 'Inventory_Status', 'Frequency', 'Barcode', 'Image_URL'];
    const headers = [...baseHeaders, ...dynamicExcelHeaders.map((h) => `Excel_${h}`)];
    const rows = items.map((r) => {
      const raw = parseRawDataJson(r.rawDataJson);
      return [
        r.stockKey,
        r.sku,
        r.productName,
        r.productType,
        r.hubCode,
        r.sloc,
        r.systemStock,
        r.availableSystem,
        r.inventoryStatus || 'Active',
        r.frequency || 'Weekly',
        r.barcode || '',
        r.imageUrl || '',
        ...dynamicExcelHeaders.map((h) => raw[h] ?? ''),
      ];
    });
    const csv = [headers.join(','), ...rows.map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Master_SKU_${hubCode}_Page${page}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 rounded-3xl p-5 sm:p-6 text-white border border-slate-800 shadow-lg flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="bg-blue-500/20 text-blue-300 border border-blue-500/30 text-[11px] font-bold px-2.5 py-0.5 rounded-full">
              MASTER SKU HUB {hubCode}
            </span>
            <span className="text-xs text-slate-300">Mainlist Live Update &bull; SLOC &amp; Seluruh Kolom Excel</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black tracking-tight flex items-center gap-2">
            <Boxes className="w-6 h-6 text-blue-400" />
            <span>Master Stocklist SKU ({total.toLocaleString('id-ID')} SKU Aktif)</span>
          </h2>
          <div className="flex flex-wrap gap-2 mt-2 text-xs">
            {breakdown.map((b) => (
              <span key={b.productType} className="px-2.5 py-0.5 rounded-lg bg-slate-800/90 border border-slate-700 text-slate-200 font-semibold">
                {b.productType}: {b.count.toLocaleString('id-ID')}
              </span>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canImportOrPull && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv,.tsv"
                onChange={handleFileUpload}
                className="hidden"
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={importing}
                className="px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow cursor-pointer disabled:opacity-50"
              >
                <UploadCloud className="w-4 h-4" />
                <span>Import / Update Mainlist XLSX</span>
              </button>
              <button
                onClick={handleLoadBuiltInHizkia}
                disabled={importing}
                className="px-3 py-2 bg-emerald-600/90 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Sync Master TA Hizkia</span>
              </button>
              <button
                onClick={handleLoadBuiltInJbgSheets}
                disabled={importing}
                className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Load Dataset JBG</span>
              </button>
            </>
          )}
          {canBatchImages && (
            <>
              <button
                onClick={() => handleBatchResolveImages(false)}
                disabled={resolvingImages || items.length === 0}
                className="px-3 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <ImageIcon className={`w-3.5 h-3.5 ${resolvingImages ? 'animate-spin' : ''}`} />
                <span>{resolvingImages ? 'Cari Foto astronaut.id...' : 'Auto-Cari Foto astronaut.id'}</span>
              </button>
              <button
                onClick={() => handleBatchResolveImages(true)}
                disabled={resolvingImages || items.length === 0}
                className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                title="Paksa cocokkan ulang foto produk dari astronaut.id"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${resolvingImages ? 'animate-spin' : ''}`} />
                <span>Sync Ulang Foto</span>
              </button>
            </>
          )}
          <button
            onClick={() => setShowRawColumns((v) => !v)}
            className={`px-3 py-2 border text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer ${
              showRawColumns
                ? 'bg-sky-600 border-sky-500 text-white'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
            }`}
          >
            <Columns3 className="w-3.5 h-3.5" />
            <span>{showRawColumns ? 'Sembunyikan Kolom Excel' : 'Tampilkan Kolom Excel Asli'}</span>
          </button>
          <button
            onClick={handleExportCsv}
            className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {importProgress && (
        <div className="p-3.5 rounded-2xl bg-blue-50 border border-blue-200 text-blue-800 text-xs font-semibold flex items-center gap-2">
          <RefreshCw className="w-4 h-4 animate-spin text-blue-600" />
          <span>{importProgress}</span>
        </div>
      )}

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
          {notice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Search & Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
          <div className="lg:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadMasterSkus(1)}
              placeholder="Cari SKU, Nama Produk, SLOC, atau Barcode..."
              className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <select
            value={productType}
            onChange={(e) => setProductType(e.target.value)}
            className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-slate-800 font-semibold"
          >
            <option value="ALL">Semua Product Type</option>
            <option value="DRY">DRY (IC)</option>
            <option value="FRESH">FRESH (QA)</option>
            <option value="FROZEN">FROZEN (QA)</option>
            <option value="CHILLER">CHILLER (QA)</option>
          </select>

          <input
            type="text"
            value={slocFilter}
            onChange={(e) => setSlocFilter(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadMasterSkus(1)}
            placeholder="Filter SLOC (misal L2-AMD)"
            className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-slate-800"
          />

          <input
            type="text"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadMasterSkus(1)}
            placeholder="Filter Category L1/L2"
            className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-slate-800"
          />

          <div className="flex gap-2">
            <button
              onClick={() => loadMasterSkus(1)}
              className="flex-1 py-2 px-3 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl cursor-pointer"
            >
              Terapkan
            </button>
            <select
              value={pageSize}
              onChange={(e) => setPageSize(Number(e.target.value))}
              className="px-2 py-2 bg-slate-50 border border-slate-300 rounded-xl text-slate-800 font-semibold"
              title="Jumlah baris per halaman"
            >
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
              <option value={250}>250</option>
              <option value={500}>500</option>
              <option value={1000}>1.000</option>
            </select>
          </div>
        </div>

        {/* Flexible Multi-SKU Random & Filter Selection (No 250 Limit) */}
        {canImportOrPull && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-slate-700">Pilih Cepat (Bebas &gt;250 SKU):</span>
              <input
                type="number"
                min={1}
                max={5000}
                value={randomCount}
                onChange={(e) => setRandomCount(Math.min(5000, Math.max(1, Number(e.target.value) || 50)))}
                className="w-24 px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold text-slate-900 tabular-nums"
                aria-label="Jumlah SKU random"
              />
              <button
                type="button"
                disabled={pickingRandom}
                onClick={handlePickRandomSkus}
                className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Shuffle className="w-3.5 h-3.5" />
                <span>{pickingRandom ? 'Mengambil...' : `Pilih Random ${randomCount} SKU`}</span>
              </button>
              <button
                type="button"
                disabled={pickingRandom || total === 0}
                onClick={handleSelectAllFiltered}
                className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <CheckCheck className="w-3.5 h-3.5 text-blue-600" />
                <span>Pilih Semua Hasil Filter (maks 2.000)</span>
              </button>
            </div>
            <span className="text-[11px] text-slate-500">
              Terpilih saat ini: <strong className="text-blue-700 tabular-nums">{selectedKeys.size.toLocaleString('id-ID')}</strong> SKU
            </span>
          </div>
        )}

        {/* Sticky Selection Bar for Leader Pull & Batch Delete */}
        {canImportOrPull && selectedKeys.size > 0 && (
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-bold text-blue-900">
              {selectedKeys.size} SKU terpilih siap dieksekusi
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedKeys(new Map());
                  setConfirmBatchDelete(false);
                }}
                className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Reset Pilihan
              </button>
              {!confirmBatchDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmBatchDelete(true)}
                  className="px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus Terpilih ({selectedKeys.size})</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={deletingKeys}
                  onClick={handleBatchDeleteSkus}
                  className="px-3.5 py-2 bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{deletingKeys ? 'Menghapus...' : `Konfirmasi Hapus ${selectedKeys.size} SKU`}</span>
                </button>
              )}
              {onPullSelectedToLeader && (
                <button
                  type="button"
                  onClick={() => onPullSelectedToLeader(Array.from(selectedKeys.values()))}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Gas Tarik ke Leader Pull ({selectedKeys.size})</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900 text-slate-200 font-bold uppercase text-[11px]">
              <tr>
                {canImportOrPull && (
                  <th className="p-3 w-10">
                    <button onClick={toggleSelectPage} className="cursor-pointer">
                      {items.length > 0 && items.every((i) => selectedKeys.has(i.stockKey)) ? (
                        <CheckSquare className="w-4 h-4 text-blue-400" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400" />
                      )}
                    </button>
                  </th>
                )}
                <th className="p-3 w-14">Foto</th>
                <th className="p-3 cursor-pointer" onClick={() => { setSortBy('sku'); setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc'); }}>
                  SKU &amp; StockKey
                </th>
                <th className="p-3 cursor-pointer" onClick={() => { setSortBy('productName'); setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc'); }}>
                  Product Name
                </th>
                <th className="p-3">Type</th>
                <th className="p-3 cursor-pointer" onClick={() => { setSortBy('sloc'); setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc'); }}>
                  SLOC
                </th>
                <th className="p-3 text-right cursor-pointer" onClick={() => { setSortBy('systemStock'); setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc'); }}>
                  System Stock
                </th>
                <th className="p-3 text-right cursor-pointer" onClick={() => { setSortBy('availableSystem'); setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc'); }}>
                  Available Sys
                </th>
                <th className="p-3">Status</th>
                {dynamicExcelHeaders.map((hdr) => (
                  <th key={hdr} className="p-3 whitespace-nowrap bg-slate-800/80 text-sky-300">
                    {hdr}
                  </th>
                ))}
                <th className="p-3 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={10 + dynamicExcelHeaders.length} className="p-8 text-center text-slate-500">
                    Memuat data Master SKU...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={10 + dynamicExcelHeaders.length} className="p-8 text-center text-slate-500">
                    Belum ada Master SKU untuk filter ini. Gunakan tombol <strong>Import / Update Mainlist XLSX</strong> atau <strong>Sync Master TA Hizkia</strong> di atas.
                  </td>
                </tr>
              ) : (
                items.map((item) => {
                  const isSelected = selectedKeys.has(item.stockKey);
                  const rawData = showRawColumns ? parseRawDataJson(item.rawDataJson) : {};
                  return (
                    <tr key={item.stockKey} className={`hover:bg-sky-50/70 ${isSelected ? 'bg-blue-50' : ''}`}>
                      {canImportOrPull && (
                        <td className="p-3">
                          <button onClick={() => toggleSelect(item)} className="cursor-pointer">
                            {isSelected ? (
                              <CheckSquare className="w-4 h-4 text-blue-600" />
                            ) : (
                              <Square className="w-4 h-4 text-slate-400" />
                            )}
                          </button>
                        </td>
                      )}
                      <td className="p-2.5">
                        <ProductImage
                          sku={item.sku}
                          productName={item.productName}
                          productType={item.productType}
                          sloc={item.sloc}
                          imageUrl={item.imageUrl}
                          barcode={item.barcode}
                          size="sm"
                          autoResolve
                          authToken={authToken}
                          onResolved={(skuCode, url) => {
                            setItems((prev) =>
                              prev.map((row) => (row.sku === skuCode && !row.imageUrl ? { ...row, imageUrl: url } : row))
                            );
                          }}
                        />
                      </td>
                      <td className="p-3 font-mono">
                        <div className="font-bold text-slate-900">{item.sku}</div>
                        <div className="text-[10px] text-slate-400 truncate max-w-[160px]">{item.stockKey}</div>
                      </td>
                      <td className="p-3 max-w-[260px]">
                        <div className="font-semibold text-slate-900 line-clamp-2">{item.productName}</div>
                        <div className="text-[10px] text-slate-500">{item.categoryL1 || '-'} &bull; {item.frequency || 'Weekly'}</div>
                      </td>
                      <td className="p-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            item.productType === 'DRY'
                              ? 'bg-emerald-100 text-emerald-800'
                              : item.productType === 'FROZEN'
                              ? 'bg-cyan-100 text-cyan-800'
                              : item.productType === 'CHILLER'
                              ? 'bg-indigo-100 text-indigo-800'
                              : 'bg-teal-100 text-teal-800'
                          }`}
                        >
                          {item.productType}
                        </span>
                      </td>
                      <td className="p-3 font-mono font-semibold text-blue-700 whitespace-nowrap">{item.sloc}</td>
                      <td className="p-3 text-right font-mono tabular-nums font-bold">{item.systemStock}</td>
                      <td className="p-3 text-right font-mono tabular-nums font-bold text-blue-700">{item.availableSystem}</td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold">
                          {item.inventoryStatus || 'Active'}
                        </span>
                      </td>
                      {dynamicExcelHeaders.map((hdr) => (
                        <td key={hdr} className="p-3 whitespace-nowrap max-w-[180px] truncate text-slate-600 bg-slate-50/50">
                          {rawData[hdr] || '-'}
                        </td>
                      ))}
                      <td className="p-3 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setDetailSku(item)}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-blue-100 text-slate-700 hover:text-blue-700 cursor-pointer"
                            title="Lihat Detail & Kolom Excel Asli"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {canImportOrPull && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditModal(item)}
                                className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 cursor-pointer"
                                title="Update Mainlist SKU"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              {confirmDeleteKey === item.stockKey ? (
                                <button
                                  type="button"
                                  disabled={deletingKeys}
                                  onClick={() => handleDeleteSingleSku(item.stockKey)}
                                  className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold cursor-pointer"
                                >
                                  Yakin?
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteKey(item.stockKey)}
                                  className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                                  title="Hapus SKU dari Master"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
          <span>
            Halaman <strong>{page}</strong> dari <strong>{totalPages}</strong> &bull; Total <strong>{total.toLocaleString('id-ID')}</strong> SKU
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => loadMasterSkus(Math.max(1, page - 1))}
              disabled={page <= 1 || loading}
              className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-40 flex items-center gap-1 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Prev</span>
            </button>
            <button
              onClick={() => loadMasterSkus(Math.min(totalPages, page + 1))}
              disabled={page >= totalPages || loading}
              className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-40 flex items-center gap-1 cursor-pointer"
            >
              <span>Next</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* SKU Detail Modal (Includes Dynamic Excel Columns) */}
      {detailSku && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 text-slate-900 space-y-4 my-auto">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <ProductImage
                  sku={detailSku.sku}
                  productName={detailSku.productName}
                  productType={detailSku.productType}
                  imageUrl={detailSku.imageUrl}
                  barcode={detailSku.barcode}
                  size="lg"
                />
                <div className="min-w-0">
                  <span className="text-[11px] font-mono font-bold text-blue-600">{detailSku.stockKey}</span>
                  <h3 className="text-lg font-extrabold mt-0.5 leading-snug">{detailSku.productName}</h3>
                </div>
              </div>
              <button onClick={() => setDetailSku(null)} className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 cursor-pointer shrink-0">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 p-4 rounded-2xl border border-slate-200">
              <div><span className="text-slate-500 block">SKU Number</span><strong className="font-mono">{detailSku.sku}</strong></div>
              <div><span className="text-slate-500 block">Product Type</span><strong>{detailSku.productType}</strong></div>
              <div><span className="text-slate-500 block">SLOC System</span><strong className="font-mono text-blue-700">{detailSku.sloc}</strong></div>
              <div><span className="text-slate-500 block">HUB</span><strong>{detailSku.hubCode}</strong></div>
              <div><span className="text-slate-500 block">System Stock</span><strong className="font-mono tabular-nums">{detailSku.systemStock}</strong></div>
              <div><span className="text-slate-500 block">Available System</span><strong className="font-mono tabular-nums text-blue-700">{detailSku.availableSystem}</strong></div>
              <div><span className="text-slate-500 block">Category</span><strong>{detailSku.categoryL1 || '-'} / {detailSku.categoryL2 || '-'}</strong></div>
              <div><span className="text-slate-500 block">Barcode</span><strong className="font-mono">{detailSku.barcode || '-'}</strong></div>
            </div>

            {Object.keys(parseRawDataJson(detailSku.rawDataJson)).length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-700">Seluruh Kolom Excel Asli ({detailSku.sourceSheet || 'Upload'})</div>
                <div className="grid grid-cols-2 gap-2 max-h-52 overflow-y-auto bg-slate-50 p-3 rounded-2xl border border-slate-200 text-xs">
                  {Object.entries(parseRawDataJson(detailSku.rawDataJson)).map(([k, v]) => (
                    <div key={k} className="truncate">
                      <span className="text-[10px] text-slate-500 block truncate">{k}</span>
                      <strong className="text-slate-800">{v || '-'}</strong>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Inline Update Mainlist Modal */}
      {editingSku && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveEditSku}
            className="bg-white rounded-3xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 text-slate-900 space-y-4 my-auto"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-[11px] font-mono font-bold text-amber-700">UPDATE MAINLIST · {editingSku.stockKey}</span>
                <h3 className="text-lg font-extrabold mt-0.5">Edit Data SKU &amp; SLOC</h3>
              </div>
              <button type="button" onClick={() => setEditingSku(null)} className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">Nama Produk *</label>
                <input
                  type="text"
                  required
                  value={editProductName}
                  onChange={(e) => setEditProductName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">SLOC Rak *</label>
                <input
                  type="text"
                  required
                  value={editSloc}
                  onChange={(e) => setEditSloc(e.target.value.toUpperCase())}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Product Type</label>
                <select
                  value={editProductType}
                  onChange={(e) => setEditProductType(e.target.value as ProductType)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-bold"
                >
                  <option value="DRY">DRY</option>
                  <option value="FRESH">FRESH</option>
                  <option value="FROZEN">FROZEN</option>
                  <option value="CHILLER">CHILLER</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">System Stock</label>
                <input
                  type="number"
                  value={editSystemStock}
                  onChange={(e) => setEditSystemStock(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Available System</label>
                <input
                  type="number"
                  value={editAvailableSystem}
                  onChange={(e) => setEditAvailableSystem(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Frequency</label>
                <select
                  value={editFrequency}
                  onChange={(e) => setEditFrequency(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                >
                  <option value="Daily">Daily</option>
                  <option value="Weekly">Weekly</option>
                  <option value="Monthly">Monthly</option>
                  <option value="Quarterly">Quarterly</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Inventory Status</label>
                <input
                  type="text"
                  value={editInventoryStatus}
                  onChange={(e) => setEditInventoryStatus(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Barcode</label>
                <input
                  type="text"
                  value={editBarcode}
                  onChange={(e) => setEditBarcode(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">URL Foto Produk (HTTPS)</label>
                <input
                  type="url"
                  value={editImageUrl}
                  onChange={(e) => setEditImageUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                />
              </div>
            </div>

            {Object.keys(editRawData).length > 0 && (
              <div className="space-y-2 border-t border-slate-200 pt-3">
                <div className="text-xs font-bold text-slate-700">Field Excel Tambahan</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto">
                  {Object.entries(editRawData).map(([k, v]) => (
                    <div key={k} className="text-xs">
                      <label className="block text-[10px] font-semibold text-slate-500 truncate">{k}</label>
                      <input
                        type="text"
                        value={v}
                        onChange={(e) => setEditRawData((prev) => ({ ...prev, [k]: e.target.value }))}
                        className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingSku(null)}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs rounded-xl cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{savingEdit ? 'Menyimpan...' : 'Simpan Perubahan Mainlist'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Multi-Sheet Excel Sorter & Importer Modal */}
      {pendingWorkbook && (
        <ExcelSheetImportModal
          isOpen={true}
          fileName={pendingWorkbook.fileName}
          hubCode={hubCode || 'JBG'}
          initialSheets={pendingWorkbook.sheets}
          onClose={() => setPendingWorkbook(null)}
          onConfirmImport={async (mappedRows, summaryLabel, syncMode) => {
            await sendChunkedMasterUpload(mappedRows, summaryLabel, syncMode);
          }}
        />
      )}
    </div>
  );
};

