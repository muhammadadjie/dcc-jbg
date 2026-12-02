import React, { useEffect, useMemo, useState } from 'react';
import { Package, RefreshCw, X, ZoomIn } from 'lucide-react';
import { apiFetch } from '../utils/dccApi';

interface ProductImageProps {
  sku: string;
  productName?: string | null;
  productType?: string | null;
  sloc?: string | null;
  imageUrl?: string | null;
  barcode?: string | null;
  size?: 'sm' | 'md' | 'lg';
  autoResolve?: boolean;
  allowRefresh?: boolean;
  authToken?: string | null;
  onResolved?: (sku: string, url: string) => void;
}

const resolveQueue = new Set<string>();

function getTypePalette(productType?: string | null): {
  bg: string;
  accent: string;
  text: string;
  label: string;
} {
  const t = String(productType || 'DRY').toUpperCase();
  if (t === 'FROZEN') {
    return { bg: '#0c2340', accent: '#38bdf8', text: '#bae6fd', label: 'FRZ' };
  }
  if (t === 'CHILLER') {
    return { bg: '#0b2c36', accent: '#22d3ee', text: '#a5f3fc', label: 'CHL' };
  }
  if (t === 'FRESH') {
    return { bg: '#0c2d1f', accent: '#34d399', text: '#a7f3d0', label: 'FRS' };
  }
  return { bg: '#261a0c', accent: '#f59e0b', text: '#fde68a', label: 'DRY' };
}

function buildFallbackSvgDataUrl(
  sku: string,
  productName?: string | null,
  productType?: string | null
): string {
  const palette = getTypePalette(productType);
  const words = String(productName || sku || 'SKU')
    .replace(/[^A-Za-z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const initials =
    words.length >= 2
      ? `${words[0][0]}${words[1][0]}`.toUpperCase()
      : String(words[0] || sku || 'SK').slice(0, 2).toUpperCase();
  const shortSku = String(sku || '').slice(-6);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${palette.bg}"/>
        <stop offset="100%" stop-color="#0f172a"/>
      </linearGradient>
    </defs>
    <rect width="96" height="96" rx="14" fill="url(#g)" stroke="${palette.accent}" stroke-opacity="0.45" stroke-width="2"/>
    <rect x="8" y="8" width="28" height="14" rx="4" fill="${palette.accent}" fill-opacity="0.22"/>
    <text x="22" y="18" text-anchor="middle" font-family="sans-serif" font-size="8.5" font-weight="700" fill="${palette.text}">${palette.label}</text>
    <text x="48" y="54" text-anchor="middle" font-family="sans-serif" font-size="24" font-weight="800" fill="#ffffff">${initials}</text>
    <text x="48" y="80" text-anchor="middle" font-family="monospace" font-size="9" font-weight="600" fill="${palette.text}" opacity="0.9">${shortSku}</text>
  </svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const ProductImage: React.FC<ProductImageProps> = ({
  sku,
  productName,
  productType,
  imageUrl,
  barcode,
  size = 'md',
  autoResolve = false,
  allowRefresh = false,
  onResolved,
}) => {
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(imageUrl || null);
  const [imgFailed, setImgFailed] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    setResolvedUrl(imageUrl || null);
    setImgFailed(false);
  }, [imageUrl, sku]);

  useEffect(() => {
    if (!autoResolve || resolvedUrl || !sku || resolveQueue.has(sku)) {
      return;
    }
    resolveQueue.add(sku);
    let cancelled = false;

    apiFetch<{ imageUrl?: string | null }>('/api/dcc/product-image/resolve', {
      method: 'POST',
      body: JSON.stringify({
        sku,
        productName: productName || sku,
        barcode: barcode || undefined,
      }),
    })
      .then((data) => {
        if (cancelled) return;
        if (data?.imageUrl && typeof data.imageUrl === 'string' && data.imageUrl.startsWith('https://')) {
          setResolvedUrl(data.imageUrl);
          setImgFailed(false);
          onResolved?.(sku, data.imageUrl);
        }
      })
      .catch(() => {
        // Fallback SVG remains clean
      });

    return () => {
      cancelled = true;
    };
  }, [autoResolve, resolvedUrl, sku, productName, barcode, onResolved]);

  const handleForceRefresh = async () => {
    if (!sku || refreshing) return;
    setRefreshing(true);
    try {
      const data = await apiFetch<{ imageUrl?: string | null }>('/api/dcc/product-image/resolve', {
        method: 'POST',
        body: JSON.stringify({
          sku,
          productName: productName || sku,
          barcode: barcode || undefined,
          forceRefresh: true,
        }),
      });
      if (data?.imageUrl && data.imageUrl.startsWith('https://')) {
        setResolvedUrl(data.imageUrl);
        setImgFailed(false);
        onResolved?.(sku, data.imageUrl);
      } else {
        setResolvedUrl(null);
      }
    } catch {
      // ignore
    } finally {
      setRefreshing(false);
    }
  };

  const fallbackUrl = useMemo(
    () => buildFallbackSvgDataUrl(sku, productName, productType),
    [sku, productName, productType]
  );

  const sizeClass =
    size === 'sm'
      ? 'w-9 h-9 rounded-lg'
      : size === 'lg'
      ? 'w-16 h-16 rounded-xl'
      : 'w-11 h-11 rounded-lg';

  const hasVerifiedPhoto = Boolean(!imgFailed && resolvedUrl);
  const displaySrc = hasVerifiedPhoto ? resolvedUrl! : fallbackUrl;

  return (
    <>
      <button
        type="button"
        onClick={() => setZoomOpen(true)}
        title={`Lihat foto produk: ${productName || sku}`}
        className={`${sizeClass} relative shrink-0 overflow-hidden border border-slate-300 dark:border-slate-700 ${
          hasVerifiedPhoto ? 'bg-white' : 'bg-slate-900'
        } flex items-center justify-center group cursor-pointer`}
      >
        {displaySrc ? (
          <img
            src={displaySrc}
            alt={productName || sku}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className={`w-full h-full ${hasVerifiedPhoto ? 'object-contain p-0.5' : 'object-cover'}`}
          />
        ) : (
          <Package className="w-5 h-5 text-slate-400" />
        )}
        <span className="opacity-0 group-hover:opacity-100 transition-opacity absolute inset-0 bg-slate-950/45 flex items-center justify-center">
          <ZoomIn className="w-3.5 h-3.5 text-white" />
        </span>
      </button>

      {zoomOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setZoomOpen(false)}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-sm w-full p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  SKU {sku} {barcode ? `· Barcode ${barcode}` : ''}
                </div>
                <div className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                  {productName || sku}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setZoomOpen(false)}
                className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="w-full h-56 rounded-xl border border-slate-200 dark:border-slate-700 bg-white flex items-center justify-center overflow-hidden p-3">
              <img
                src={displaySrc}
                alt={productName || sku}
                referrerPolicy="no-referrer"
                className="max-w-full max-h-full object-contain"
              />
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="text-slate-500 dark:text-slate-400">
                {hasVerifiedPhoto ? 'Foto produk online terverifikasi' : 'Badge SKU (foto online belum cocok)'}
              </span>
              {(allowRefresh || hasVerifiedPhoto) && (
                <button
                  type="button"
                  onClick={handleForceRefresh}
                  disabled={refreshing}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${refreshing ? 'animate-spin' : ''}`} />
                  <span>{refreshing ? 'Mencari...' : 'Cari Ulang Foto'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
