import * as XLSX from 'xlsx';
import { DccTask } from '../types';
import { inspectExcelWorkbook, extractSkusFromSelectedSheets } from './excelWorkbookParser';

export interface ParsedItem {
  sku: string;
  productName: string;
  sloc: string;
  systemQty: number;
  category?: string;
  imageUrl?: string;
}

// Parse Excel / CSV files cleanly using smart header detection & accurate numeric parsing
export async function parseExcelOrCsv(file: File): Promise<ParsedItem[]> {
  const inspected = await inspectExcelWorkbook(file);
  const validSheetNames = inspected
    .filter((s) => s.mapping.sku && s.estimatedDataRows > 0)
    .map((s) => s.name);

  const chosen = validSheetNames.length > 0 ? [validSheetNames[0]] : inspected[0] ? [inspected[0].name] : [];
  const { items } = extractSkusFromSelectedSheets(inspected, chosen, 'JBG');

  return items.map((it) => ({
    sku: it.sku,
    productName: it.productName,
    sloc: it.sloc,
    systemQty: it.availableSystem ?? it.systemStock,
    category: it.productType,
  }));
}

// Simple text pattern parsing for PDF files
export async function parsePdfFile(file: File): Promise<ParsedItem[]> {
  const results: ParsedItem[] = [];
  try {
    const text = await file.text();
    const lines = text.split(/\r?\n/);
    
    for (const line of lines) {
      const parts = line.trim().split(/[\s,;\t]+/);
      if (parts.length >= 3) {
        const potentialQty = parseInt(parts[parts.length - 1].replace(/,/g, ''), 10);
        if (!isNaN(potentialQty)) {
          const sloc = parts[parts.length - 2];
          const sku = parts.slice(0, parts.length - 2).join(' ');
          if (sku.length >= 2 && sloc.length >= 2) {
            results.push({
              sku: sku.trim().toUpperCase(),
              productName: `Item Hub ${sku}`,
              sloc: sloc.trim().toUpperCase(),
              systemQty: potentialQty,
              category: 'PDF Ingestion',
            });
          }
        }
      }
    }
  } catch (e) {
    console.warn('PDF direct text read fallback', e);
  }
  return results;
}

export function extractFieldCandidate(row: Record<string, any>, candidateKeys: string[]): any {
  for (const key of Object.keys(row)) {
    const normalized = key.toLowerCase().replace(/[_\s-]/g, '');
    for (const candidate of candidateKeys) {
      const candNorm = candidate.toLowerCase().replace(/[_\s-]/g, '');
      if (normalized === candNorm || normalized.includes(candNorm)) {
        return row[key];
      }
    }
  }
  return null;
}

