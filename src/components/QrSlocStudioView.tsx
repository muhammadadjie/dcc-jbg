import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import jsPDF from 'jspdf';
import {
  QrCode,
  Tag,
  Sparkles,
  Download,
  Copy,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  Printer,
  Trash2,
  Plus,
  Layers,
  AlertCircle,
  Loader2,
  ThermometerSnowflake,
  MapPin,
  Sliders,
  Zap,
} from 'lucide-react';
import { SlocLabelSpec } from '../types';
import { apiFetch } from '../utils/dccApi';
import { decodeSlocCode } from '../utils/slocDecoder';
import { formatWibTimestamp } from '../utils/appsheetSync';
import { triggerErrorHaptic, triggerSuccessHaptic } from '../utils/haptics';

interface QrSlocStudioViewProps {
  hubCode: string;
  userName: string;
}

type StudioSubTab = 'picker_qr' | 'sloc_label' | 'berdu_sim';
type PickerPresetType = 'PICKER_ID' | 'PICKLIST' | 'SKU_SLOC' | 'CUSTOM';

interface GeneratedQrItem {
  id: string;
  label: string;
  sublabel: string;
  payload: string;
  dataUrl: string;
  svg: string;
}

interface RenderedSlocLabel {
  id: string;
  sloc: string;
  title: string;
  skuHint: string;
  notes: string;
  qrDataUrl: string;
}

export const QrSlocStudioView: React.FC<QrSlocStudioViewProps> = ({ hubCode, userName }) => {
  const [subTab, setSubTab] = useState<StudioSubTab>('picker_qr');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [shakeTarget, setShakeTarget] = useState<string | null>(null);

  // --- SUBTAB 1: PICKER QR GENERATOR ---
  const [presetType, setPresetType] = useState<PickerPresetType>('PICKER_ID');
  const [pickerId, setPickerId] = useState('PKR-01');
  const [pickerName, setPickerName] = useState(userName || 'Picker JBG');
  const [pickerShift, setPickerShift] = useState('SHIFT-1');
  const [skuCode, setSkuCode] = useState('');
  const [slocCode, setSlocCode] = useState('L1-AMD-F1-T1_1');
  const [customPayload, setCustomPayload] = useState('');
  const [batchLines, setBatchLines] = useState('');
  const [qrSize, setQrSize] = useState<number>(280);
  const [qrEcc, setQrEcc] = useState<'L' | 'M' | 'Q' | 'H'>('M');
  const [generatedQrs, setGeneratedQrs] = useState<GeneratedQrItem[]>([]);
  const [isGeneratingQr, setIsGeneratingQr] = useState(false);

  // --- SUBTAB 2: CETAK LABEL SLOC (AI PROMPT & MANUAL) ---
  const [slocPrompt, setSlocPrompt] = useState(
    'Buatkan 6 label L1-AMD-F1-T1_1 sampai T1_6 untuk snack dan grocery dry'
  );
  const [isParsingPrompt, setIsParsingPrompt] = useState(false);

  const [manualPrefix, setManualPrefix] = useState('L1-AMD-F1-T1_');
  const [manualStart, setManualStart] = useState(1);
  const [manualEnd, setManualEnd] = useState(6);
  const [manualTitle, setManualTitle] = useState('Rak Ambient Dry');
  const [manualSkuHint, setManualSkuHint] = useState('');
  const [singleSlocInput, setSingleSlocInput] = useState('');
  const [singleSlocTitle, setSingleSlocTitle] = useState('');
  const [slocLabels, setSlocLabels] = useState<RenderedSlocLabel[]>([]);
  const [isGeneratingLabels, setIsGeneratingLabels] = useState(false);

  // --- SUBTAB 3: BERDU.ID ALTERNATIVE NATIVE GENERATOR & EXTERNAL LINK ---
  const [copiedTemplate, setCopiedTemplate] = useState<string | null>(null);
  const [simText, setSimText] = useState(`PICKER|${hubCode}|PKR-01|${userName || 'Picker'}|SHIFT-1`);
  const [simQrUrl, setSimQrUrl] = useState('');

  useEffect(() => {
    QRCode.toDataURL(simText || 'https://berdu.id', { width: 320, margin: 2, errorCorrectionLevel: 'M' })
      .then(setSimQrUrl)
      .catch(() => {});
  }, [simText]);

  const triggerShake = (id: string, message: string) => {
    triggerErrorHaptic();
    setShakeTarget(id);
    setFeedback({ type: 'error', text: message });
    setTimeout(() => setShakeTarget((curr) => (curr === id ? null : curr)), 450);
  };

  const buildPickerPayload = (): { label: string; sublabel: string; payload: string } | null => {
    if (presetType === 'PICKER_ID') {
      if (!pickerId.trim() || !pickerName.trim()) {
        triggerShake('picker-form', 'ID Picker dan Nama Picker wajib diisi.');
        return null;
      }
      return {
        label: pickerName.trim(),
        sublabel: `${pickerId.trim().toUpperCase()} · ${hubCode} · ${pickerShift}`,
        payload: `PICKER|${hubCode}|${pickerId.trim().toUpperCase()}|${pickerName.trim()}|${pickerShift}`,
      };
    }
    if (presetType === 'PICKLIST') {
      if (!pickerId.trim()) {
        triggerShake('picker-form', 'Kode Picking List / Wave wajib diisi.');
        return null;
      }
      return {
        label: `PICKLIST ${pickerId.trim().toUpperCase()}`,
        sublabel: `${hubCode} · PIC: ${pickerName.trim() || '-'} · ${pickerShift}`,
        payload: `PICKLIST|${hubCode}|${pickerId.trim().toUpperCase()}|${pickerName.trim() || '-'}|${pickerShift}`,
      };
    }
    if (presetType === 'SKU_SLOC') {
      if (!skuCode.trim() && !slocCode.trim()) {
        triggerShake('picker-form', 'Isi minimal Kode SKU atau SLOC Rak.');
        return null;
      }
      return {
        label: skuCode.trim().toUpperCase() || slocCode.trim().toUpperCase(),
        sublabel: `${hubCode} · SLOC: ${slocCode.trim().toUpperCase() || '-'}`,
        payload: `SKU_SLOC|${hubCode}|${skuCode.trim().toUpperCase() || '-'}|${slocCode.trim().toUpperCase() || '-'}`,
      };
    }
    if (!customPayload.trim()) {
      triggerShake('picker-form', 'Isi teks atau URL custom terlebih dahulu.');
      return null;
    }
    return {
      label: customPayload.trim().slice(0, 32),
      sublabel: `Custom QR · ${hubCode}`,
      payload: customPayload.trim(),
    };
  };

  const renderSingleQrItem = async (
    label: string,
    sublabel: string,
    payload: string
  ): Promise<GeneratedQrItem> => {
    const dataUrl = await QRCode.toDataURL(payload, {
      width: qrSize,
      margin: 2,
      errorCorrectionLevel: qrEcc,
      color: { dark: '#0f172a', light: '#ffffff' },
    });
    const svg = await QRCode.toString(payload, {
      type: 'svg',
      width: qrSize,
      margin: 2,
      errorCorrectionLevel: qrEcc,
    });
    return {
      id: `QR-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      label,
      sublabel,
      payload,
      dataUrl,
      svg,
    };
  };

  const handleGeneratePickerQr = async () => {
    setFeedback(null);
    const lines = batchLines
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    setIsGeneratingQr(true);
    try {
      if (lines.length > 0) {
        const created: GeneratedQrItem[] = [];
        for (const line of lines.slice(0, 60)) {
          const parts = line.split(/[|,;]/).map((s) => s.trim());
          let label = line.slice(0, 28);
          let sublabel = `Batch QR · ${hubCode}`;
          let payload = line;
          if (presetType === 'PICKER_ID' && parts.length >= 2 && !line.startsWith('PICKER|')) {
            label = parts[1];
            sublabel = `${parts[0].toUpperCase()} · ${hubCode} · ${parts[2] || pickerShift}`;
            payload = `PICKER|${hubCode}|${parts[0].toUpperCase()}|${parts[1]}|${parts[2] || pickerShift}`;
          } else if (presetType === 'SKU_SLOC' && parts.length >= 2 && !line.startsWith('SKU_SLOC|')) {
            label = parts[0].toUpperCase();
            sublabel = `${hubCode} · SLOC: ${parts[1].toUpperCase()}`;
            payload = `SKU_SLOC|${hubCode}|${parts[0].toUpperCase()}|${parts[1].toUpperCase()}`;
          }
          created.push(await renderSingleQrItem(label, sublabel, payload));
        }
        setGeneratedQrs((prev) => [...created, ...prev]);
        triggerSuccessHaptic();
        setFeedback({ type: 'success', text: `${created.length} QR batch berhasil dibuat, bos!` });
      } else {
        const built = buildPickerPayload();
        if (!built) return;
        const item = await renderSingleQrItem(built.label, built.sublabel, built.payload);
        setGeneratedQrs((prev) => [item, ...prev]);
        triggerSuccessHaptic();
        setFeedback({ type: 'success', text: `QR "${built.label}" siap dipakai & dicetak!` });
      }
    } catch (err: any) {
      triggerShake('picker-form', err?.message || 'Gagal generate QR Code.');
    } finally {
      setIsGeneratingQr(false);
    }
  };

  useEffect(() => {
    let active = true;
    renderSingleQrItem(
      userName || 'Picker JBG',
      `PKR-01 · ${hubCode} · SHIFT-1`,
      `PICKER|${hubCode}|PKR-01|${userName || 'Picker JBG'}|SHIFT-1`
    )
      .then((item) => {
        if (active) setGeneratedQrs((prev) => (prev.length === 0 ? [item] : prev));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [hubCode, userName]);

  const downloadDataUrl = (dataUrl: string, filename: string) => {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const downloadSvg = (svg: string, filename: string) => {
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    downloadDataUrl(url, filename);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExportPickerQrPdf = () => {
    if (generatedQrs.length === 0) {
      triggerShake('picker-form', 'Belum ada QR untuk dicetak.');
      return;
    }
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    doc.setFontSize(13);
    doc.text(`QR PICKER & OPERASIONAL — HUB ${hubCode}`, 14, 14);
    doc.setFontSize(8);
    doc.setTextColor(100);
    doc.text(`Dicetak: ${formatWibTimestamp(new Date())} WIB · Oleh: ${userName}`, 14, 19);

    const cols = 3;
    const cardW = 58;
    const cardH = 66;
    const gap = 5;
    let col = 0;
    let row = 0;

    generatedQrs.forEach((item, idx) => {
      if (idx > 0 && idx % 9 === 0) {
        doc.addPage();
        col = 0;
        row = 0;
      }
      const x = 14 + col * (cardW + gap);
      const y = 24 + row * (cardH + gap);

      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(x, y, cardW, cardH, 2.5, 2.5);
      doc.addImage(item.dataUrl, 'PNG', x + 9, y + 4, 40, 40);
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(9);
      doc.text(item.label.slice(0, 26), x + cardW / 2, y + 49, { align: 'center' });
      doc.setTextColor(71, 85, 105);
      doc.setFontSize(7);
      doc.text(item.sublabel.slice(0, 34), x + cardW / 2, y + 54, { align: 'center' });
      doc.setFontSize(6);
      doc.text(item.payload.slice(0, 38), x + cardW / 2, y + 60, { align: 'center' });

      col++;
      if (col >= cols) {
        col = 0;
        row++;
      }
    });

    doc.save(`QR-Picker-${hubCode}-${Date.now()}.pdf`);
    triggerSuccessHaptic();
  };

  const appendDecodedSlocLabels = async (specs: SlocLabelSpec[]) => {
    setIsGeneratingLabels(true);
    try {
      const created: RenderedSlocLabel[] = [];
      for (const spec of specs) {
        const cleanSloc = spec.sloc.trim().toUpperCase();
        if (!cleanSloc) continue;
        const qrDataUrl = await QRCode.toDataURL(cleanSloc, {
          width: 240,
          margin: 1,
          errorCorrectionLevel: 'M',
        });
        created.push({
          id: `LBL-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          sloc: cleanSloc,
          title: spec.title?.trim() || decodeSlocCode(cleanSloc).fixtureName,
          skuHint: spec.skuHint?.trim() || '',
          notes: spec.notes?.trim() || '',
          qrDataUrl,
        });
      }
      setSlocLabels((prev) => [...created, ...prev]);
      triggerSuccessHaptic();
      setFeedback({ type: 'success', text: `${created.length} label SLOC siap dicetak!` });
    } catch (err: any) {
      triggerShake('sloc-builder', err?.message || 'Gagal merender QR label SLOC.');
    } finally {
      setIsGeneratingLabels(false);
    }
  };

  const handleParseSlocPrompt = async () => {
    if (!slocPrompt.trim()) {
      triggerShake('sloc-prompt', 'Tulis prompt perintah cetak label SLOC dulu.');
      return;
    }
    setFeedback(null);
    setIsParsingPrompt(true);
    try {
      const res = await apiFetch<{ success: boolean; labels: SlocLabelSpec[] }>(
        '/api/dcc/sloc-labels/parse-prompt',
        {
          method: 'POST',
          body: JSON.stringify({ prompt: slocPrompt.trim(), hubCode }),
        }
      );
      if (!res.labels || res.labels.length === 0) {
        triggerShake('sloc-prompt', 'Prompt tidak menghasilkan kode SLOC. Coba format L1-AMD-F1-T1_1.');
        return;
      }
      await appendDecodedSlocLabels(res.labels);
    } catch (err: any) {
      triggerShake('sloc-prompt', err?.message || 'Gagal memproses prompt AI label SLOC.');
    } finally {
      setIsParsingPrompt(false);
    }
  };

  const handleBuildManualRange = async () => {
    const start = Math.max(1, Number(manualStart) || 1);
    const end = Math.max(start, Number(manualEnd) || start);
    if (!manualPrefix.trim()) {
      triggerShake('sloc-manual', 'Prefix SLOC wajib diisi.');
      return;
    }
    if (end - start > 80) {
      triggerShake('sloc-manual', 'Maksimal 80 label sekali generate.');
      return;
    }
    const specs: SlocLabelSpec[] = [];
    for (let i = start; i <= end; i++) {
      specs.push({
        sloc: `${manualPrefix.trim().toUpperCase()}${i}`,
        title: manualTitle.trim() || undefined,
        skuHint: manualSkuHint.trim() || undefined,
      });
    }
    await appendDecodedSlocLabels(specs);
  };

  const handleAddSingleSloc = async () => {
    if (!singleSlocInput.trim()) {
      triggerShake('sloc-manual', 'Masukkan kode SLOC satuan terlebih dahulu.');
      return;
    }
    await appendDecodedSlocLabels([
      {
        sloc: singleSlocInput.trim().toUpperCase(),
        title: singleSlocTitle.trim() || undefined,
      },
    ]);
    setSingleSlocInput('');
    setSingleSlocTitle('');
  };

  const handleExportSlocPdf = () => {
    if (slocLabels.length === 0) {
      triggerShake('sloc-builder', 'Belum ada label SLOC untuk dicetak PDF.');
      return;
    }
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    doc.setFontSize(13);
    doc.text(`CETAK LABEL SLOC RAK — HUB ${hubCode}`, 14, 14);
    doc.setFontSize(8);
    doc.setTextColor(100);
    doc.text(`Total: ${slocLabels.length} Label · ${formatWibTimestamp(new Date())} WIB`, 14, 19);

    const cols = 2;
    const cardW = 88;
    const cardH = 42;
    const gapX = 6;
    const gapY = 5;
    let col = 0;
    let row = 0;

    slocLabels.forEach((lbl, idx) => {
      if (idx > 0 && idx % 10 === 0) {
        doc.addPage();
        col = 0;
        row = 0;
      }
      const decoded = decodeSlocCode(lbl.sloc);
      const x = 14 + col * (cardW + gapX);
      const y = 24 + row * (cardH + gapY);

      doc.setDrawColor(30, 41, 59);
      doc.setLineWidth(0.4);
      doc.roundedRect(x, y, cardW, cardH, 2, 2);

      doc.addImage(lbl.qrDataUrl, 'PNG', x + 3, y + 4, 34, 34);

      doc.setTextColor(15, 23, 42);
      doc.setFontSize(11);
      doc.text(lbl.sloc.slice(0, 22), x + 40, y + 10);

      doc.setFontSize(8);
      doc.setTextColor(37, 99, 235);
      doc.text(`${decoded.environmentCode} · ${decoded.temperature}`, x + 40, y + 16);

      doc.setTextColor(51, 65, 85);
      doc.setFontSize(7.5);
      doc.text((lbl.title || decoded.fixtureName).slice(0, 28), x + 40, y + 22);
      doc.setFontSize(6.5);
      doc.text(decoded.description.slice(0, 34), x + 40, y + 27);

      if (lbl.skuHint) {
        doc.setTextColor(5, 150, 105);
        doc.text(`SKU: ${lbl.skuHint.slice(0, 26)}`, x + 40, y + 33);
      }
      doc.setTextColor(148, 163, 184);
      doc.setFontSize(6);
      doc.text(`HUB ${hubCode} · STRICT SLOC`, x + 40, y + 38);

      col++;
      if (col >= cols) {
        col = 0;
        row++;
      }
    });

    doc.save(`Label-SLOC-${hubCode}-${Date.now()}.pdf`);
    triggerSuccessHaptic();
  };

  const handleCopyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTemplate(key);
      triggerSuccessHaptic();
      setTimeout(() => setCopiedTemplate(null), 1800);
    } catch {
      triggerShake('berdu-copy', 'Gagal menyalin teks ke clipboard.');
    }
  };

  const berduTemplates = [
    {
      id: 'picker',
      title: 'Format QR ID Picker',
      code: `PICKER|${hubCode}|PKR-01|${userName || 'Picker'}|SHIFT-1`,
    },
    {
      id: 'sloc',
      title: 'Format QR Label SLOC Rak',
      code: 'L1-AMD-F1-T1_1',
    },
    {
      id: 'sku_sloc',
      title: 'Format QR SKU + SLOC',
      code: `SKU_SLOC|${hubCode}|10004512|L1-AMD-F1-T1_1`,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Studio Banner */}
      <div className="bg-gradient-to-br from-slate-900 via-blue-950 to-indigo-950 rounded-3xl p-5 sm:p-6 text-white shadow-xl border border-blue-500/20">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-blue-500/20 border border-blue-400/30 flex items-center justify-center shrink-0">
              <QrCode className="w-6 h-6 text-sky-300" />
            </div>
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
                Hub {hubCode} · Studio QR &amp; Label
              </span>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight mt-0.5">
                QR Picker &amp; Cetak Label SLOC (Alternatif berdu.id)
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-2xl">
                Karena berdu.id memblokir sematan iframe langsung dari browser, kami sediakan Generator QR Berbasis Web Lokal yang 100% lancar, cepat, dan bisa langsung dicetak, plus tombol buka berdu.id di tab baru!
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSubTab('picker_qr')}
              className={`min-h-[44px] px-4 py-2 rounded-2xl text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
                subTab === 'picker_qr'
                  ? 'bg-white text-slate-900 shadow-lg'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              <QrCode className="w-4 h-4" />
              QR Picker
            </button>
            <button
              type="button"
              onClick={() => setSubTab('sloc_label')}
              className={`min-h-[44px] px-4 py-2 rounded-2xl text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
                subTab === 'sloc_label'
                  ? 'bg-white text-slate-900 shadow-lg'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              <Tag className="w-4 h-4" />
              Cetak Label SLOC
            </button>
            <button
              type="button"
              onClick={() => setSubTab('berdu_sim')}
              className={`min-h-[44px] px-4 py-2 rounded-2xl text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
                subTab === 'berdu_sim'
                  ? 'bg-emerald-400 text-slate-950 shadow-lg'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              <Zap className="w-4 h-4" />
              Generator Cepat &amp; berdu.id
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

      {/* SUBTAB 1: PICKER QR GENERATOR */}
      {subTab === 'picker_qr' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div
            className={`lg:col-span-5 bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-4 ${
              shakeTarget === 'picker-form' ? 'animate-input-shake border-rose-400' : ''
            }`}
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">Generator QR Picker &amp; Rak</h2>
                <p className="text-xs text-slate-500">Preset format standar Hub {hubCode}</p>
              </div>
              <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200">
                PNG / SVG / PDF
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'PICKER_ID', label: 'ID Picker' },
                  { id: 'PICKLIST', label: 'Picking List' },
                  { id: 'SKU_SLOC', label: 'SKU + SLOC' },
                  { id: 'CUSTOM', label: 'Custom Teks' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPresetType(p.id)}
                  className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                    presetType === p.id
                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {presetType !== 'CUSTOM' && presetType !== 'SKU_SLOC' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">ID Picker</label>
                  <input
                    type="text"
                    value={pickerId}
                    onChange={(e) => setPickerId(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Shift</label>
                  <select
                    value={pickerShift}
                    onChange={(e) => setPickerShift(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm font-semibold bg-white"
                  >
                    <option value="SHIFT-1">SHIFT-1 (Pagi)</option>
                    <option value="SHIFT-2">SHIFT-2 (Siang)</option>
                    <option value="SHIFT-3">SHIFT-3 (Malam)</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Nama Picker</label>
                  <input
                    type="text"
                    value={pickerName}
                    onChange={(e) => setPickerName(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm font-semibold"
                  />
                </div>
              </div>
            )}

            {presetType === 'SKU_SLOC' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Kode SKU</label>
                  <input
                    type="text"
                    value={skuCode}
                    onChange={(e) => setSkuCode(e.target.value)}
                    placeholder="10004512"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">SLOC Rak</label>
                  <input
                    type="text"
                    value={slocCode}
                    onChange={(e) => setSlocCode(e.target.value)}
                    placeholder="L1-AMD-F1-T1_1"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm font-semibold"
                  />
                </div>
              </div>
            )}

            {presetType === 'CUSTOM' && (
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Teks / URL</label>
                <input
                  type="text"
                  value={customPayload}
                  onChange={(e) => setCustomPayload(e.target.value)}
                  placeholder="Ketik teks bebas..."
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm font-semibold"
                />
              </div>
            )}

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Batch Banyak Baris (1 baris = 1 QR)</label>
              <textarea
                rows={3}
                value={batchLines}
                onChange={(e) => setBatchLines(e.target.value)}
                placeholder={'PKR-01|Andi|SHIFT-1\nPKR-02|Rina|SHIFT-1'}
                className="w-full p-3 rounded-xl border border-slate-200 text-xs font-mono"
              />
            </div>

            <button
              type="button"
              onClick={handleGeneratePickerQr}
              disabled={isGeneratingQr}
              className="w-full min-h-[46px] rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-blue-600/20 cursor-pointer"
            >
              {isGeneratingQr ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              Generate QR Picker
            </button>
          </div>

          <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">Hasil QR ({generatedQrs.length})</h2>
                <p className="text-xs text-slate-500">Siap diunduh PNG/SVG atau PDF badge kartu</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleExportPickerQrPdf}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  Cetak PDF Badge
                </button>
                {generatedQrs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setGeneratedQrs([])}
                    className="min-h-[40px] px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    Hapus
                  </button>
                )}
              </div>
            </div>

            {generatedQrs.length === 0 ? (
              <div className="py-14 text-center border-2 border-dashed border-slate-200 rounded-2xl text-slate-400 text-xs">
                Belum ada QR.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 max-h-[620px] overflow-y-auto pr-1">
                {generatedQrs.map((item) => (
                  <div
                    key={item.id}
                    className="border border-slate-200 rounded-2xl p-3.5 bg-slate-50/70 flex flex-col items-center text-center gap-2.5"
                  >
                    <img
                      src={item.dataUrl}
                      alt={item.label}
                      className="w-36 h-36 rounded-xl bg-white p-2 border border-slate-200 shadow-xs"
                    />
                    <div className="w-full min-w-0">
                      <p className="text-sm font-extrabold text-slate-900 truncate">{item.label}</p>
                      <p className="text-[11px] font-semibold text-blue-700 truncate">{item.sublabel}</p>
                      <p className="text-[10px] font-mono text-slate-500 break-all mt-1 bg-white px-2 py-1 rounded-lg border border-slate-200">
                        {item.payload}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 w-full">
                      <button
                        type="button"
                        onClick={() => downloadDataUrl(item.dataUrl, `QR-${item.label.replace(/[^a-zA-Z0-9_-]/g, '_')}.png`)}
                        className="flex-1 min-h-[38px] px-2.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" /> PNG
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadSvg(item.svg, `QR-${item.label.replace(/[^a-zA-Z0-9_-]/g, '_')}.svg`)}
                        className="flex-1 min-h-[38px] px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" /> SVG
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopyText(item.id, item.payload)}
                        className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                      >
                        {copiedTemplate === item.id ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 2: CETAK LABEL SLOC */}
      {subTab === 'sloc_label' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div
              className={`lg:col-span-6 bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-3 ${
                shakeTarget === 'sloc-prompt' ? 'animate-input-shake border-rose-400' : ''
              }`}
            >
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">Cetak Label SLOC via Prompt AI</h2>
                  <p className="text-xs text-slate-500">Ketik instruksi natural, sistem otomatis merender</p>
                </div>
              </div>

              <textarea
                rows={3}
                value={slocPrompt}
                onChange={(e) => setSlocPrompt(e.target.value)}
                className="w-full p-3 rounded-2xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />

              <button
                type="button"
                onClick={handleParseSlocPrompt}
                disabled={isParsingPrompt || isGeneratingLabels}
                className="w-full min-h-[46px] rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/20 cursor-pointer"
              >
                {isParsingPrompt ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                Generate Label SLOC
              </button>
            </div>

            <div
              className={`lg:col-span-6 bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-3 ${
                shakeTarget === 'sloc-manual' ? 'animate-input-shake border-rose-400' : ''
              }`}
            >
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <Layers className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">Builder Manual Range</h2>
                  <p className="text-xs text-slate-500">Susun nomor urut SLOC berurutan</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Prefix SLOC</label>
                  <input
                    type="text"
                    value={manualPrefix}
                    onChange={(e) => setManualPrefix(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-xs font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Dari</label>
                  <input
                    type="number"
                    min={1}
                    value={manualStart}
                    onChange={(e) => setManualStart(Number(e.target.value))}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Sampai</label>
                  <input
                    type="number"
                    min={1}
                    value={manualEnd}
                    onChange={(e) => setManualEnd(Number(e.target.value))}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-xs font-bold"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={handleBuildManualRange}
                disabled={isGeneratingLabels}
                className="w-full min-h-[44px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Buat Range Label SLOC ({Math.max(0, manualEnd - manualStart + 1)})
              </button>
            </div>
          </div>

          <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">Antrean Label SLOC ({slocLabels.length})</h2>
                <p className="text-xs text-slate-500">Siap cetak format PDF A4</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleExportSlocPdf}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4" /> Download PDF Label (A4)
                </button>
                {slocLabels.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSlocLabels([])}
                    className="min-h-[42px] px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer"
                  >
                    Hapus
                  </button>
                )}
              </div>
            </div>

            {slocLabels.length === 0 ? (
              <div className="py-12 text-center border-2 border-dashed border-slate-200 rounded-2xl text-slate-400 text-xs">
                Belum ada label SLOC.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                {slocLabels.map((lbl) => {
                  const decoded = decodeSlocCode(lbl.sloc);
                  return (
                    <div
                      key={lbl.id}
                      className="border-2 border-slate-800 rounded-2xl p-3.5 bg-white flex items-center gap-3 relative"
                    >
                      <img
                        src={lbl.qrDataUrl}
                        alt={lbl.sloc}
                        className="w-24 h-24 shrink-0 border border-slate-200 rounded-xl p-1"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-extrabold uppercase tracking-wide px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                            {hubCode} · STRICT
                          </span>
                          <button
                            type="button"
                            onClick={() => setSlocLabels((prev) => prev.filter((x) => x.id !== lbl.id))}
                            className="text-slate-400 hover:text-rose-600 p-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <p className="text-sm font-black font-mono text-slate-900 truncate">{lbl.sloc}</p>
                        <p className="text-xs font-bold text-slate-700 truncate">{lbl.title || decoded.fixtureName}</p>
                        <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-600 font-semibold">
                          <span className="inline-flex items-center gap-1">
                            <ThermometerSnowflake className="w-3 h-3 text-sky-600" />
                            {decoded.environmentCode} ({decoded.temperature})
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 3: BERDU.ID SIMULATOR & EXTERNAL LINK */}
      {subTab === 'berdu_sim' && (
        <div className="space-y-4">
          <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">Generator Cepat Kompatibel berdu.id</h2>
                <p className="text-xs text-slate-500">
                  Karena berdu.id melarang penyematan dalam iframe, gunakan generator lokal di bawah ini atau klik tombol untuk membuka situs resminya di tab baru.
                </p>
              </div>
              <a
                href="https://berdu.id/qr-generator"
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 shrink-0"
              >
                <ExternalLink className="w-4 h-4" /> Buka berdu.id/qr-generator (Tab Baru)
              </a>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
              <div className="space-y-3">
                <label className="block text-xs font-bold text-slate-700">Teks / Payload QR:</label>
                <textarea
                  rows={4}
                  value={simText}
                  onChange={(e) => setSimText(e.target.value)}
                  className="w-full p-3 rounded-2xl border border-slate-200 text-xs font-mono"
                />
                <div className="flex flex-wrap gap-2">
                  {berduTemplates.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSimText(t.code)}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-800 cursor-pointer"
                    >
                      {t.title}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col items-center justify-center p-4 bg-slate-50 rounded-2xl border border-slate-200 gap-3 text-center">
                {simQrUrl && (
                  <img
                    src={simQrUrl}
                    alt="Simulator QR"
                    className="w-44 h-44 rounded-xl bg-white p-2 border border-slate-200 shadow-sm"
                  />
                )}
                <button
                  type="button"
                  onClick={() => downloadDataUrl(simQrUrl, `QR-BerduSim-${Date.now()}.png`)}
                  className="min-h-[40px] px-4 rounded-xl bg-blue-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4" /> Download PNG QR Ini
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
