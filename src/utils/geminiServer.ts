import { GoogleGenAI, Type } from '@google/genai';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY belum dikonfigurasi di server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function generateBaReportDraft(params: {
  hubCode: string;
  periodLabel: string;
  shiftName: string;
  authorName: string;
  authorRole: string;
  promptNotes?: string;
  metricsSnapshot: Record<string, any>;
}): Promise<string> {
  const ai = getGeminiClient();

  const prompt = `Kamu adalah Asisten Operasional Warehouse & Technical Audit untuk sistem TA HUB DCC JBG (Astro Hub).
Buatlah dokumen "BERITA ACARA (BA) SEMENTARA OPERASIONAL DCC & TECHNICAL AUDIT" dalam bahasa Indonesia yang rapi, akurat, profesional, padat, dan siap dikirim ke Management / Leader Hub / Tim TA.

DATA REAL-TIME HUB (${params.hubCode}):
- Periode / Tanggal: ${params.periodLabel}
- Shift: ${params.shiftName}
- Penyusun: ${params.authorName} (${params.authorRole})
- Snapshot Metrik Cloud SQL:
${JSON.stringify(params.metricsSnapshot, null, 2)}

CATATAN / KENDALA TAMBAHAN DARI USER:
${params.promptNotes?.trim() ? params.promptNotes.trim() : 'Tidak ada catatan khusus tambahan.'}

ATURAN FORMAT OUTPUT (Markdown bersih tanpa code fence luar):
1. Header Resmi BA Sementara (Nomor Draft, Hub, Shift, Tanggal WIB, PIC Penyusun).
2. Ringkasan Eksekutif (3-4 kalimat berdasarkan angka riil snapshot di atas — jangan mengarang angka yang tidak ada di snapshot!).
3. Rekapitulasi Capaian & Akurasi Stok (Master SKU, Assignment Pulled vs Completed, Match vs Unmatch, LDP/LBH Variance, TA Cleared vs Pending/Not Cleared, Recount, Scan WMS & DDN bila ada).
4. Daftar Kendala / Temuan Anomali Lapangan (berdasarkan catatan user + temuan variance/unmatch/recount/fraud alert di snapshot).
5. Tindak Lanjut & Rekomendasi Sementara (action item jelas untuk IC, QA, Leader HUB, dan TA Hub JBG).
6. Blok Tanda Tangan / Verifikasi Sementara.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
  });

  const text = response.text?.trim();
  if (!text) {
    throw new Error('Model AI tidak mengembalikan konten BA Sementara.');
  }
  return text;
}

export async function summarizeUpdateBroadcast(params: {
  category: string;
  title: string;
  message: string;
  promptCommand?: string;
  attachmentName?: string;
  hubCode: string;
}): Promise<string> {
  const ai = getGeminiClient();

  const prompt = `Ringkas pengumuman / laporan operasional berikut untuk seluruh tim TA HUB DCC ${params.hubCode} dalam 2-3 kalimat bahasa Indonesia yang jelas, informatif, dan actionable (tanpa markdown header):
Kategori: ${params.category}
Judul: ${params.title}
Isi Pesan: ${params.message}
Instruksi/Prompt Tambahan: ${params.promptCommand || '-'}
Lampiran File: ${params.attachmentName || '-'}`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
  });

  const text = response.text?.trim();
  if (!text) {
    throw new Error('Model AI tidak mengembalikan ringkasan update.');
  }
  return text;
}

export async function parseSlocLabelPrompt(params: {
  prompt: string;
  hubCode: string;
}): Promise<Array<{ sloc: string; title: string; skuHint: string; notes: string }>> {
  const ai = getGeminiClient();

  const systemInstruction = `Kamu adalah generator kode SLOC gudang (Astro Hub ${params.hubCode}).
Format standar SLOC: L{Lantai}-{Area}-{Fixture}-{Kolom/Tier/Slot}, contoh:
- L1-AMD-A1-T1_1, L1-AMD-A1-T1_2
- L2-AMD-F3-K2-T4
- L1-CHL-DC1-T1..T4
- L1-FRZ-CF2-T1_1..T1_6
- L1-AMF-RT1-T2
Area valid: AMD (Ambient Dry), CHL (Chiller), FRZ (Frozen), AMF (Ambient Fresh), PALLET.
Jika user meminta rentang (misal "buatkan label L1-AMD-A1 tier 1 sampai 5" atau "10 label freezer CF1 slot 1-8"), hasilkan daftar lengkap item SLOC yang valid (maksimal 60 item).`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `${systemInstruction}\n\nPermintaan user:\n${params.prompt}`,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          labels: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                sloc: { type: Type.STRING },
                title: { type: Type.STRING },
                skuHint: { type: Type.STRING },
                notes: { type: Type.STRING },
              },
              required: ['sloc', 'title', 'skuHint', 'notes'],
            },
          },
        },
        required: ['labels'],
      },
    },
  });

  const raw = response.text?.trim();
  if (!raw) {
    throw new Error('AI tidak mengembalikan daftar label SLOC.');
  }
  const parsed = JSON.parse(raw) as {
    labels?: Array<{ sloc: string; title?: string; skuHint?: string; notes?: string }>;
  };
  return (parsed.labels || [])
    .filter((item) => item?.sloc?.trim())
    .slice(0, 60)
    .map((item) => ({
      sloc: item.sloc.trim().toUpperCase(),
      title: item.title?.trim() || `Rak ${item.sloc.trim().toUpperCase()}`,
      skuHint: item.skuHint?.trim() || '',
      notes: item.notes?.trim() || '',
    }));
}
