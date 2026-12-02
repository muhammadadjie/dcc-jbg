import React, { useState, useMemo } from 'react';
import {
  FileSpreadsheet,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Search,
  Filter,
  CheckSquare,
  Square,
  Send,
  Layers,
  Sparkles,
  Download,
  Plus,
  RefreshCw,
  Boxes,
  MapPin,
  Clock,
  User,
  Info,
  CheckCircle2,
  Trash2,
  X
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { JbgSheetItem, JbgSheetTab, INITIAL_JBG_SHEETS } from '../utils/jbgSheetsData';
import { ParsedItem } from '../utils/fileParser';

interface SpreadsheetWorkingHubProps {
  onDistributeToWorking: (
    items: ParsedItem[],
    batchTitle: string,
    fileName: string,
    fileType: 'excel' | 'pdf' | 'csv' | 'clipboard'
  ) => Promise<void>;
  userName: string;
  currentHubCode: string;
}

export const SpreadsheetWorkingHub: React.FC<SpreadsheetWorkingHubProps> = ({
  onDistributeToWorking,
  userName,
  currentHubCode,
}) => {
  const [sheets, setSheets] = useState<JbgSheetTab[]>(INITIAL_JBG_SHEETS);
  const [activeSheetId, setActiveSheetId] = useState<string>(INITIAL_JBG_SHEETS[0].id);

  // Search & Filter
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  // Sorting
  const [sortField, setSortField] = useState<'sku' | 'productName' | 'sloc' | 'systemQty'>('systemQty');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  // Row Selection
  const [selectedItemIds, setSelectedItemIds] = useState<Set<string>>(new Set());

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(25);

  // Dispatch state
  const [customBatchTitle, setCustomBatchTitle] = useState('');
  const [isDispatching, setIsDispatching] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // New Sheet Modal
  const [isAddSheetModalOpen, setIsAddSheetModalOpen] = useState(false);
  const [newSheetTitle, setNewSheetTitle] = useState('');
  const [newSheetCsvText, setNewSheetCsvText] = useState('');

  // Active Sheet Object
  const activeSheet = useMemo(() => {
    return sheets.find((s) => s.id === activeSheetId) || sheets[0];
  }, [sheets, activeSheetId]);

  // Categories in current sheet
  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    activeSheet.items.forEach((it) => set.add(it.category));
    return Array.from(set);
  }, [activeSheet]);

  // Filtered & Sorted items
  const filteredAndSortedItems = useMemo(() => {
    let result = [...activeSheet.items];

    // Filter search
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter(
        (it) =>
          it.sku.toLowerCase().includes(q) ||
          it.rawSku.toLowerCase().includes(q) ||
          it.productName.toLowerCase().includes(q) ||
          it.sloc.toLowerCase().includes(q) ||
          it.locationName.toLowerCase().includes(q)
      );
    }

    // Filter category
    if (selectedCategory !== 'all') {
      result = result.filter((it) => it.category === selectedCategory);
    }

    // Sort
    result.sort((a, b) => {
      let valA: any = a[sortField];
      let valB: any = b[sortField];

      if (sortField === 'systemQty') {
        return sortOrder === 'asc' ? valA - valB : valB - valA;
      }

      valA = String(valA).toLowerCase();
      valB = String(valB).toLowerCase();
      if (valA < valB) return sortOrder === 'asc' ? -1 : 1;
      if (valA > valB) return sortOrder === 'asc' ? 1 : -1;
      return 0;
    });

    return result;
  }, [activeSheet, searchQuery, selectedCategory, sortField, sortOrder]);

  // Paginated items
  const totalPages = Math.ceil(filteredAndSortedItems.length / pageSize) || 1;
  const paginatedItems = useMemo(() => {
    if (pageSize >= 1000) return filteredAndSortedItems;
    const start = (currentPage - 1) * pageSize;
    return filteredAndSortedItems.slice(start, start + pageSize);
  }, [filteredAndSortedItems, currentPage, pageSize]);

  // Selection helpers
  const handleToggleSelectAllOnPage = () => {
    const newSet = new Set(selectedItemIds);
    const pageItemIds = paginatedItems.map((it) => it.id);
    const allSelected = pageItemIds.every((id) => newSet.has(id));

    if (allSelected) {
      pageItemIds.forEach((id) => newSet.delete(id));
    } else {
      pageItemIds.forEach((id) => newSet.add(id));
    }
    setSelectedItemIds(newSet);
  };

  const handleSelectAllInCurrentSheet = () => {
    const newSet = new Set(filteredAndSortedItems.map((it) => it.id));
    setSelectedItemIds(newSet);
  };

  const handleClearSelection = () => {
    setSelectedItemIds(new Set());
  };

  const handleToggleItem = (id: string) => {
    const newSet = new Set(selectedItemIds);
    if (newSet.has(id)) {
      newSet.delete(id);
    } else {
      newSet.add(id);
    }
    setSelectedItemIds(newSet);
  };

  // Sorting helper
  const handleSort = (field: 'sku' | 'productName' | 'sloc' | 'systemQty') => {
    if (sortField === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortOrder('desc');
    }
  };

  // Dispatch / Pull to Working for Stockkeeper
  const handlePullToWorking = async (mode: 'selected' | 'all') => {
    const itemsToPull =
      mode === 'selected' && selectedItemIds.size > 0
        ? activeSheet.items.filter((it) => selectedItemIds.has(it.id))
        : filteredAndSortedItems;

    if (itemsToPull.length === 0) {
      alert('Tidak ada SKU yang dipilih untuk ditarik ke working.');
      return;
    }

    setIsDispatching(true);
    const batchName =
      customBatchTitle.trim() ||
      `${activeSheet.title} - Shift ${new Date().toLocaleDateString('id-ID')}`;

    try {
      const parsedPayload: ParsedItem[] = itemsToPull.map((it) => ({
        sku: it.sku,
        productName: it.productName,
        sloc: it.sloc,
        systemQty: it.systemQty,
        category: it.category,
      }));

      await onDistributeToWorking(
        parsedPayload,
        batchName,
        `${activeSheet.title}.xlsx`,
        'excel'
      );

      setToastMessage(
        `Sukses! ${itemsToPull.length} SKU dari "${activeSheet.title}" telah ditarik ke working Stockkeeper.`
      );
      setTimeout(() => setToastMessage(null), 4000);
      setSelectedItemIds(new Set());
      setCustomBatchTitle('');
    } catch (err: any) {
      alert(`Gagal menarik sheet: ${err.message}`);
    } finally {
      setIsDispatching(false);
    }
  };

  // Export current sheet to Excel (.xlsx)
  const handleExportSheet = () => {
    const exportData = filteredAndSortedItems.map((it, idx) => ({
      No: idx + 1,
      'Location Name': it.locationName,
      'SKU Number': it.rawSku,
      'System Qty': it.systemQty,
      'Product Name': it.productName,
      SLOC: it.sloc,
      Category: it.category,
      Hub: it.hub,
    }));

    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'JBG_Sheet');
    XLSX.writeFile(wb, `${activeSheet.id}_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  // Create custom sheet from CSV / Text Paste
  const handleCreateNewSheet = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSheetTitle.trim()) return;

    const lines = newSheetCsvText.split(/\r?\n/).filter((l) => l.trim().length > 0);
    const newItems: JbgSheetItem[] = [];

    lines.forEach((line, idx) => {
      const parts = line.split(/[,;\t]+/);
      if (parts.length >= 2) {
        const skuPart = parts[0].trim();
        const qtyPart = parseInt(parts[1].trim(), 10) || 1;
        const namePart = parts[2]?.trim() || `Barang Khusus ${skuPart}`;
        const slocPart = parts[3]?.trim() || `L1-AMD-F${(idx % 6) + 1}-T2-${(idx % 5) + 1}`;

        newItems.push({
          id: `custom-${Date.now()}-${idx}`,
          sku: skuPart.startsWith('JBG-') ? skuPart : `JBG-${skuPart}`,
          rawSku: skuPart.replace('JBG-', ''),
          productName: namePart,
          locationName: 'JBG - Jombang Raya',
          systemQty: qtyPart,
          category: 'Custom Sheet',
          sloc: slocPart,
          hub: 'JBG',
        });
      }
    });

    if (newItems.length === 0) {
      alert('Format CSV/teks tidak valid. Masukkan baris dengan format: SKU, Qty, Nama Barang, SLoc');
      return;
    }

    const newTab: JbgSheetTab = {
      id: `sheet_custom_${Date.now()}`,
      title: newSheetTitle.trim(),
      description: `Sheet custom diunggah oleh ${userName}`,
      updatedBy: userName,
      lastUpdated: 'Baru saja',
      badge: `${newItems.length} SKU`,
      badgeColor: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
      items: newItems,
    };

    setSheets((prev) => [...prev, newTab]);
    setActiveSheetId(newTab.id);
    setIsAddSheetModalOpen(false);
    setNewSheetTitle('');
    setNewSheetCsvText('');
    setToastMessage(`Sheet baru "${newTab.title}" berhasil ditambahkan.`);
    setTimeout(() => setToastMessage(null), 3500);
  };

  return (
    <div className="space-y-4">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="p-3.5 bg-emerald-600 text-white rounded-2xl shadow-xl flex items-center justify-between text-xs sm:text-sm font-bold animate-fadeIn">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
            <span>{toastMessage}</span>
          </div>
          <button onClick={() => setToastMessage(null)} className="text-white hover:opacity-80">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header Info Banner: Leader TA IHSAN MAULANA Sheet Hub */}
      <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 text-white rounded-3xl p-5 border border-slate-800 shadow-md flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1.5 flex-wrap">
            <span className="text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-blue-500/20 text-blue-400 border border-blue-500/30 flex items-center gap-1">
              <FileSpreadsheet className="w-3 h-3 text-blue-400" />
              Spreadsheet Working Hub
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
              Update Live Leader TA IHSAN MAULANA
            </span>
            <span className="text-[10px] text-slate-400 font-mono">[{currentHubCode}] Hub Jombang Raya</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
            Pilih Sheet &amp; Tarik Data Working Stockkeeper
          </h2>
          <p className="text-xs text-slate-300 mt-1 max-w-2xl leading-relaxed">
            Semua sheet mainlist dari Leader TA Ihsan Maulana (564 SKU asli Area 4 JBG) siap dibuka, disortir, dan ditarik langsung ke sistem counting mobile Stockkeeper.
          </p>
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto flex-wrap">
          <a
            href="https://docs.google.com/spreadsheets/d/1apn2g90P8alG-jXH4m0gfDI_mvGeYp26wS8YMZfi_g0/edit?usp=drivesdk"
            target="_blank"
            rel="noopener noreferrer"
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl shadow-md transition-all flex items-center gap-1.5"
            title="Buka Google Spreadsheet asli Leader TA IHSAN MAULANA"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Buka Google Sheet</span>
          </a>

          <button
            onClick={handleExportSheet}
            className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-xl border border-slate-700 transition-colors flex items-center gap-1.5"
            title="Download Sheet ini ke Excel"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Export Excel</span>
          </button>

          <button
            onClick={() => setIsAddSheetModalOpen(true)}
            className="px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl shadow-md transition-all flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah Sheet Baru</span>
          </button>
        </div>
      </div>

      {/* Multi-Sheet Tabs Navigation */}
      <div className="bg-slate-900/70 backdrop-blur rounded-2xl border border-slate-800 p-2 overflow-x-auto no-scrollbar flex items-center gap-2">
        {sheets.map((sheet) => {
          const isActive = sheet.id === activeSheetId;

          return (
            <button
              key={sheet.id}
              onClick={() => {
                setActiveSheetId(sheet.id);
                setCurrentPage(1);
                setSelectedItemIds(new Set());
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 cursor-pointer border ${
                isActive
                  ? 'bg-blue-600 text-white border-blue-500 shadow-md'
                  : 'bg-slate-800/60 hover:bg-slate-800 text-slate-400 hover:text-white border-slate-750'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>{sheet.title}</span>
              <span className={`text-[9px] px-1.5 py-0.2 rounded font-bold uppercase border ${sheet.badgeColor}`}>
                {sheet.badge}
              </span>
            </button>
          );
        })}
      </div>

      {/* Sheet Details & Working Pull Action Banner */}
      <div className="bg-white rounded-3xl p-4 sm:p-5 border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3 pb-3 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-slate-900 text-base">{activeSheet.title}</h3>
              <span className="text-xs text-slate-500 font-semibold">
                ({activeSheet.items.length} Total SKU &bull; {activeSheet.items.reduce((acc, it) => acc + it.systemQty, 0)} Total Unit Qty)
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {activeSheet.description} &bull; Diupdate oleh: <strong className="text-slate-700">{activeSheet.updatedBy}</strong> ({activeSheet.lastUpdated})
            </p>
          </div>

          {/* Quick Pull Controls */}
          <div className="flex items-center gap-2 w-full lg:w-auto">
            <input
              type="text"
              value={customBatchTitle}
              onChange={(e) => setCustomBatchTitle(e.target.value)}
              placeholder="Judul Batch Tugas (Opsional)..."
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 flex-1 lg:w-60"
            />

            <button
              onClick={() => handlePullToWorking(selectedItemIds.size > 0 ? 'selected' : 'all')}
              disabled={isDispatching}
              className="px-4 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center gap-1.5 flex-shrink-0 cursor-pointer"
            >
              {isDispatching ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Menarik ke Working...</span>
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    Tarik {selectedItemIds.size > 0 ? `${selectedItemIds.size} SKU Terpilih` : `Semua (${filteredAndSortedItems.length})`} ke Working
                  </span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Toolbar: Search, Category Filter, and Multi-select Status */}
        <div className="flex flex-col md:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2 w-full md:w-auto flex-1">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Cari SKU, Barcode, Nama Barang, SLoc..."
                className="w-full pl-9 pr-4 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium"
              />
            </div>

            <select
              value={selectedCategory}
              onChange={(e) => {
                setSelectedCategory(e.target.value);
                setCurrentPage(1);
              }}
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium text-slate-700"
            >
              <option value="all">Semua Kategori ({activeSheet.items.length})</option>
              {availableCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          {/* Row selection indicators */}
          <div className="flex items-center gap-2 text-xs text-slate-600 w-full md:w-auto justify-between md:justify-end">
            <span className="font-semibold">
              Terpilih: <strong className="text-blue-600">{selectedItemIds.size}</strong> dari {filteredAndSortedItems.length} SKU
            </span>

            <div className="flex items-center gap-1.5">
              <button
                onClick={handleSelectAllInCurrentSheet}
                className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold rounded-lg transition-colors"
              >
                Pilih Semua
              </button>
              {selectedItemIds.size > 0 && (
                <button
                  onClick={handleClearSelection}
                  className="px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-600 text-[11px] font-bold rounded-lg transition-colors"
                >
                  Batal Pilih
                </button>
              )}
            </div>
          </div>
        </div>

        {/* The Spreadsheet Table */}
        <div className="overflow-x-auto rounded-2xl border border-slate-200">
          <table className="w-full text-left text-xs text-slate-700">
            <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3 w-10 text-center">
                  <button
                    onClick={handleToggleSelectAllOnPage}
                    className="text-slate-500 hover:text-slate-800"
                    title="Pilih semua di halaman ini"
                  >
                    {paginatedItems.every((it) => selectedItemIds.has(it.id)) && paginatedItems.length > 0 ? (
                      <CheckSquare className="w-4 h-4 text-blue-600" />
                    ) : (
                      <Square className="w-4 h-4" />
                    )}
                  </button>
                </th>
                <th className="py-2.5 px-3 w-12 text-slate-400 font-mono">No</th>
                <th
                  onClick={() => handleSort('sku')}
                  className="py-2.5 px-3 cursor-pointer hover:bg-slate-200 transition-colors select-none"
                >
                  <div className="flex items-center gap-1">
                    <span>SKU &amp; Barcode</span>
                    {sortField === 'sku' ? (
                      sortOrder === 'asc' ? <ArrowUp className="w-3 h-3 text-blue-600" /> : <ArrowDown className="w-3 h-3 text-blue-600" />
                    ) : (
                      <ArrowUpDown className="w-3 h-3 opacity-30" />
                    )}
                  </div>
                </th>
                <th
                  onClick={() => handleSort('productName')}
                  className="py-2.5 px-3 cursor-pointer hover:bg-slate-200 transition-colors select-none"
                >
                  <div className="flex items-center gap-1">
                    <span>Nama Barang</span>
                    {sortField === 'productName' ? (
                      sortOrder === 'asc' ? <ArrowUp className="w-3 h-3 text-blue-600" /> : <ArrowDown className="w-3 h-3 text-blue-600" />
                    ) : (
                      <ArrowUpDown className="w-3 h-3 opacity-30" />
                    )}
                  </div>
                </th>
                <th
                  onClick={() => handleSort('sloc')}
                  className="py-2.5 px-3 cursor-pointer hover:bg-slate-200 transition-colors select-none font-mono"
                >
                  <div className="flex items-center gap-1">
                    <span>SLoc Strict</span>
                    {sortField === 'sloc' ? (
                      sortOrder === 'asc' ? <ArrowUp className="w-3 h-3 text-blue-600" /> : <ArrowDown className="w-3 h-3 text-blue-600" />
                    ) : (
                      <ArrowUpDown className="w-3 h-3 opacity-30" />
                    )}
                  </div>
                </th>
                <th
                  onClick={() => handleSort('systemQty')}
                  className="py-2.5 px-3 text-right cursor-pointer hover:bg-slate-200 transition-colors select-none"
                >
                  <div className="flex items-center justify-end gap-1">
                    <span>Qty Sistem</span>
                    {sortField === 'systemQty' ? (
                      sortOrder === 'asc' ? <ArrowUp className="w-3 h-3 text-blue-600" /> : <ArrowDown className="w-3 h-3 text-blue-600" />
                    ) : (
                      <ArrowUpDown className="w-3 h-3 opacity-30" />
                    )}
                  </div>
                </th>
                <th className="py-2.5 px-3">Kategori</th>
                <th className="py-2.5 px-3 text-center">Hub</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {paginatedItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    Tidak ada SKU yang cocok dengan filter pencarian.
                  </td>
                </tr>
              ) : (
                paginatedItems.map((item, idx) => {
                  const isChecked = selectedItemIds.has(item.id);
                  const rowNum = (currentPage - 1) * pageSize + idx + 1;

                  return (
                    <tr
                      key={item.id}
                      onClick={() => handleToggleItem(item.id)}
                      className={`hover:bg-blue-50/40 transition-colors cursor-pointer ${
                        isChecked ? 'bg-blue-50/60' : ''
                      }`}
                    >
                      <td className="py-2.5 px-3 text-center" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => handleToggleItem(item.id)}
                          className="text-slate-500 hover:text-blue-600"
                        >
                          {isChecked ? (
                            <CheckSquare className="w-4 h-4 text-blue-600" />
                          ) : (
                            <Square className="w-4 h-4" />
                          )}
                        </button>
                      </td>
                      <td className="py-2.5 px-3 text-slate-400 font-mono text-[11px]">{rowNum}</td>
                      <td className="py-2.5 px-3">
                        <span className="font-bold text-slate-900 block">{item.sku}</span>
                        <span className="text-[10px] text-slate-400 font-mono block">Barcode: {item.rawSku}</span>
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="font-semibold text-slate-800 line-clamp-1">{item.productName}</span>
                        <span className="text-[10px] text-slate-400">{item.locationName}</span>
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold text-blue-700">
                        <span className="bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                          {item.sloc}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <span className="text-sm font-extrabold text-slate-900 bg-slate-100 px-2.5 py-0.5 rounded-lg">
                          {item.systemQty}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="text-[11px] font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                          {item.category}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span className="text-[10px] font-bold text-slate-500 uppercase">JBG</span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination & Display Controls */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-600 pt-2">
          <div className="flex items-center gap-2">
            <span>Baris per halaman:</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="px-2 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold"
            >
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
              <option value={1000}>Tampilkan Semua (564)</option>
            </select>
            <span className="text-slate-400">
              Total {filteredAndSortedItems.length} SKU
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              className="px-3 py-1 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-lg font-bold"
            >
              Sebelumnya
            </button>
            <span className="font-semibold px-2">
              Halaman {currentPage} dari {totalPages}
            </span>
            <button
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
              className="px-3 py-1 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-lg font-bold"
            >
              Berikutnya
            </button>
          </div>
        </div>
      </div>

      {/* Modal: Tambah Sheet / Paste CSV */}
      {isAddSheetModalOpen && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-lg w-full shadow-2xl border border-slate-200 space-y-4">
            <div className="flex justify-between items-center pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-blue-600" />
                <h3 className="font-bold text-slate-900 text-base">Tambah Sheet Baru (CSV / Paste)</h3>
              </div>
              <button
                onClick={() => setIsAddSheetModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateNewSheet} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Nama Sheet / Judul List *
                </label>
                <input
                  type="text"
                  value={newSheetTitle}
                  onChange={(e) => setNewSheetTitle(e.target.value)}
                  placeholder="Contoh: Sheet Tambahan Ihsan Maulana - Batch 2"
                  required
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Paste Data Baris (Format: SKU, Qty, Nama Barang, SLoc) *
                </label>
                <textarea
                  value={newSheetCsvText}
                  onChange={(e) => setNewSheetCsvText(e.target.value)}
                  rows={8}
                  placeholder={`Contoh:\n237255, 3, Minuman Segar 500ml, L1-AMD-F1-T1-1\n963313, 3, Biskuit Kaleng, L1-AMD-F2-T2-1\n8993002985999, 1, Sabun Cuci 700ml, L1-AMN-NF1-T3-2`}
                  required
                  className="w-full p-3 font-mono text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  Mendukung pemisah koma, titik koma, atau tab dari Excel / Google Sheets.
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddSheetModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-bold rounded-xl"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl shadow-md"
                >
                  Simpan &amp; Buka Sheet
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
