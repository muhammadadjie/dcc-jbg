import { ALL_JBG_RAW_ITEMS } from './jbgSheetsData';
import { decodeSlocCode } from './slocDecoder';

export interface SmartParsedRow {
  id: string;
  sku: string;
  productName: string;
  matchedMasterName?: string;
  sloc: string;
  decodedSloc?: string;
  systemQty: number;
  physicalQty?: number;
  variance?: number;
  ldpQty: number;
  lbhQty: number;
  category: string;
  slocStatus: 'Match' | 'Unmatch' | 'Invalid Format';
  skuStatus: 'Found in Master' | 'Unrecognized SKU' | 'Name Mismatch';
  suggestion?: string;
}

export interface ParseResultSummary {
  rows: SmartParsedRow[];
  totalRows: number;
  matchedSlocCount: number;
  unmatchedSlocCount: number;
  recognizedSkuCount: number;
  totalSystemStock: number;
  totalLdp: number;
  totalLbh: number;
}

/**
 * Smart Auto-Sorter & Clipboard Parser
 * Membaca teks salinan dari Excel / Google Sheets (Tab-separated, Comma, atau Pipe)
 * dan mencocokkan otomatis SKU, Product Name, SLOC Rak, dan Stock Available.
 */
export function parseClipboardSpreadsheetText(rawText: string): ParseResultSummary {
  if (!rawText.trim()) {
    return {
      rows: [],
      totalRows: 0,
      matchedSlocCount: 0,
      unmatchedSlocCount: 0,
      recognizedSkuCount: 0,
      totalSystemStock: 0,
      totalLdp: 0,
      totalLbh: 0,
    };
  }

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const parsedRows: SmartParsedRow[] = [];

  // Index Master JBG items by SKU and cleaned product names
  const masterBySku = new Map<string, typeof ALL_JBG_RAW_ITEMS[0]>();
  const masterByRawSku = new Map<string, typeof ALL_JBG_RAW_ITEMS[0]>();

  ALL_JBG_RAW_ITEMS.forEach((item) => {
    masterBySku.set(item.sku.toUpperCase(), item);
    masterByRawSku.set(item.rawSku.toUpperCase(), item);
  });

  // Helper detect delimiter (Tab, comma, pipe, semicolon)
  let delimiter = '\t';
  const firstLine = lines[0];
  if (firstLine.includes('\t')) {
    delimiter = '\t';
  } else if (firstLine.includes('|')) {
    delimiter = '|';
  } else if (firstLine.includes(';') && !firstLine.includes(',')) {
    delimiter = ';';
  } else if (firstLine.includes(',')) {
    delimiter = ',';
  }

  // Detect header indices
  let headerIndexMap: { [key: string]: number } = {};
  let startIndex = 0;

  const headerParts = firstLine.split(delimiter).map((p) => p.trim().toLowerCase());
  const hasHeaders = headerParts.some((p) =>
    ['sku', 'kode', 'barang', 'produk', 'product', 'sloc', 'rak', 'lokasi', 'qty', 'stock', 'stok', 'available'].some(
      (keyword) => p.includes(keyword)
    )
  );

  if (hasHeaders) {
    startIndex = 1;
    headerParts.forEach((col, idx) => {
      if (col.includes('sku') || col.includes('kode') || col.includes('item')) headerIndexMap['sku'] = idx;
      else if (col.includes('nama') || col.includes('product') || col.includes('barang') || col.includes('deskripsi'))
        headerIndexMap['productName'] = idx;
      else if (col.includes('sloc') || col.includes('rak') || col.includes('bin') || col.includes('lokasi'))
        headerIndexMap['sloc'] = idx;
      else if (col.includes('avail') || col.includes('stock') || col.includes('stok') || col.includes('sys') || col.includes('qty'))
        headerIndexMap['systemQty'] = idx;
      else if (col.includes('fisik') || col.includes('actual') || col.includes('real'))
        headerIndexMap['physicalQty'] = idx;
      else if (col.includes('ldp') || col.includes('kurang') || col.includes('minus'))
        headerIndexMap['ldp'] = idx;
      else if (col.includes('lbh') || col.includes('lebih') || col.includes('surplus'))
        headerIndexMap['lbh'] = idx;
      else if (col.includes('kategori') || col.includes('category'))
        headerIndexMap['category'] = idx;
    });
  }

  for (let i = startIndex; i < lines.length; i++) {
    const rawLine = lines[i];
    const parts = rawLine.split(delimiter).map((p) => p.trim());
    if (parts.length === 0 || parts.every((p) => p.length === 0)) continue;

    let sku = '';
    let productName = '';
    let sloc = '';
    let systemQty = 0;
    let physicalQty: number | undefined = undefined;
    let ldpQty = 0;
    let lbhQty = 0;
    let category = 'Reguler';

    if (Object.keys(headerIndexMap).length >= 2) {
      if (headerIndexMap['sku'] !== undefined) sku = parts[headerIndexMap['sku']] || '';
      if (headerIndexMap['productName'] !== undefined) productName = parts[headerIndexMap['productName']] || '';
      if (headerIndexMap['sloc'] !== undefined) sloc = parts[headerIndexMap['sloc']] || '';
      if (headerIndexMap['systemQty'] !== undefined) {
        systemQty = parseInt(String(parts[headerIndexMap['systemQty']] || '0').replace(/[^0-9-]/g, ''), 10) || 0;
      }
      if (headerIndexMap['physicalQty'] !== undefined) {
        const val = parseInt(String(parts[headerIndexMap['physicalQty']] || '').replace(/[^0-9-]/g, ''), 10);
        if (!isNaN(val)) physicalQty = val;
      }
      if (headerIndexMap['ldp'] !== undefined) {
        ldpQty = Math.abs(parseInt(String(parts[headerIndexMap['ldp']] || '0').replace(/[^0-9-]/g, ''), 10) || 0);
      }
      if (headerIndexMap['lbh'] !== undefined) {
        lbhQty = Math.abs(parseInt(String(parts[headerIndexMap['lbh']] || '0').replace(/[^0-9-]/g, ''), 10) || 0);
      }
      if (headerIndexMap['category'] !== undefined) category = parts[headerIndexMap['category']] || 'Reguler';
    } else {
      // Positional heuristic fallback
      // Typically: Column 1 = SKU, Column 2 = Product Name, Column 3 = SLoc, Column 4 = System Qty
      sku = parts[0] || '';
      if (parts.length >= 2) {
        // If part 1 looks like a SLoc code, swap
        if (/^L\d/i.test(parts[1])) {
          sloc = parts[1];
          productName = parts[2] || '';
          systemQty = parseInt(String(parts[3] || '0').replace(/[^0-9-]/g, ''), 10) || 0;
        } else {
          productName = parts[1];
          sloc = parts[2] || '';
          systemQty = parseInt(String(parts[3] || '0').replace(/[^0-9-]/g, ''), 10) || 0;
        }
      }
    }

    // Clean & normalize SKU
    const cleanedSku = sku.toUpperCase().replace(/\s+/g, '');
    const masterMatch =
      masterBySku.get(cleanedSku) ||
      masterByRawSku.get(cleanedSku) ||
      masterBySku.get(`JBG-${cleanedSku}`) ||
      masterByRawSku.get(cleanedSku.replace(/^JBG-/, ''));

    // Check SKU Match
    let skuStatus: SmartParsedRow['skuStatus'] = 'Unrecognized SKU';
    let matchedMasterName: string | undefined = undefined;
    let suggestion: string | undefined = undefined;

    if (masterMatch) {
      matchedMasterName = masterMatch.productName;
      if (!productName || productName.toLowerCase() === 'barang standar hub jbg') {
        productName = masterMatch.productName;
      }

      if (productName && masterMatch.productName.toLowerCase() !== productName.toLowerCase()) {
        skuStatus = 'Name Mismatch';
        suggestion = `Master: "${masterMatch.productName}"`;
      } else {
        skuStatus = 'Found in Master';
      }

      if (!sloc) {
        sloc = masterMatch.sloc;
      }
      if (!category || category === 'Reguler') {
        category = masterMatch.category;
      }
      if (systemQty === 0 && masterMatch.systemQty > 0) {
        systemQty = masterMatch.systemQty;
      }
    } else {
      // Find fuzzy by product name
      const fuzzyMatch = ALL_JBG_RAW_ITEMS.find(
        (m) =>
          productName &&
          (m.productName.toLowerCase().includes(productName.toLowerCase()) ||
            productName.toLowerCase().includes(m.productName.toLowerCase()))
      );
      if (fuzzyMatch) {
        suggestion = `Diduga SKU: ${fuzzyMatch.sku} (${fuzzyMatch.sloc})`;
        if (!sloc) sloc = fuzzyMatch.sloc;
      }
    }

    // Validate SLoc Format
    const cleanSloc = sloc.toUpperCase().trim() || 'L1-AMD-F1-T1-1';
    const decoded = decodeSlocCode(cleanSloc);

    let slocStatus: SmartParsedRow['slocStatus'] = 'Match';
    if (!cleanSloc.startsWith('L1') && !cleanSloc.startsWith('L2') && !cleanSloc.includes('-')) {
      slocStatus = 'Invalid Format';
    } else if (masterMatch && masterMatch.sloc && masterMatch.sloc.toUpperCase() !== cleanSloc) {
      slocStatus = 'Unmatch';
      suggestion = `${suggestion ? suggestion + ' | ' : ''}SLoc Master: ${masterMatch.sloc}`;
    }

    // Calculate variance / LDP / LBH if physical was provided
    let variance: number | undefined = undefined;
    if (physicalQty !== undefined) {
      variance = physicalQty - systemQty;
      if (variance < 0) {
        ldpQty = Math.abs(variance);
      } else if (variance > 0) {
        lbhQty = variance;
      }
    }

    parsedRows.push({
      id: `CLIP-${i}-${cleanedSku || Math.random().toString(36).slice(2, 7)}`,
      sku: cleanedSku || `SKU-${i}`,
      productName: productName || 'Item Baru Tanpa Nama',
      matchedMasterName,
      sloc: cleanSloc,
      decodedSloc: decoded?.description || undefined,
      systemQty,
      physicalQty,
      variance,
      ldpQty,
      lbhQty,
      category,
      slocStatus,
      skuStatus,
      suggestion,
    });
  }

  // Sort: Unmatch & Discrepancies first, then alphabetically by SLoc
  parsedRows.sort((a, b) => {
    if (a.slocStatus === 'Unmatch' && b.slocStatus !== 'Unmatch') return -1;
    if (b.slocStatus === 'Unmatch' && a.slocStatus !== 'Unmatch') return 1;
    if (a.ldpQty > 0 && b.ldpQty === 0) return -1;
    if (b.ldpQty > 0 && a.ldpQty === 0) return 1;
    return a.sloc.localeCompare(b.sloc);
  });

  const matchedSlocCount = parsedRows.filter((r) => r.slocStatus === 'Match').length;
  const unmatchedSlocCount = parsedRows.filter((r) => r.slocStatus === 'Unmatch' || r.slocStatus === 'Invalid Format').length;
  const recognizedSkuCount = parsedRows.filter((r) => r.skuStatus === 'Found in Master').length;
  const totalSystemStock = parsedRows.reduce((acc, r) => acc + (r.systemQty || 0), 0);
  const totalLdp = parsedRows.reduce((acc, r) => acc + (r.ldpQty || 0), 0);
  const totalLbh = parsedRows.reduce((acc, r) => acc + (r.lbhQty || 0), 0);

  return {
    rows: parsedRows,
    totalRows: parsedRows.length,
    matchedSlocCount,
    unmatchedSlocCount,
    recognizedSkuCount,
    totalSystemStock,
    totalLdp,
    totalLbh,
  };
}
