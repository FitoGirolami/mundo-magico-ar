/**
 * QR code generator for museum exhibition collections & wall labels (SVG & PNG).
 * Powered by vendored MIT qrcode-generator@1.4.4 (window.qrcode).
 */

export function buildViewerUrl(baseUrl, { collectionId = null, playbackMode = null, artworkId = null, includeArtwork = false } = {}) {
  const fallback = new URL('../viewer/', window.location.href).href;
  const raw = (baseUrl || '').trim() || fallback;
  try {
    const url = new URL(raw);
    if (collectionId) {
      url.searchParams.set('collection', collectionId);
    }
    if (playbackMode === 'ar' || playbackMode === 'videoguide') {
      url.searchParams.set('playback', playbackMode);
    }
    if (includeArtwork && artworkId) {
      url.searchParams.set('obra', artworkId);
    }
    return url.toString();
  } catch {
    return fallback;
  }
}

export function generateQrSvg(text, cellSize = 6, margin = 2) {
  if (typeof window.qrcode !== 'function') {
    throw new Error('qrcode-generator no está cargado.');
  }
  const qr = window.qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize, margin, scalable: true });
}

export function downloadQrSvg(text, filename = 'mundo-magico-ar-qr.svg') {
  const svg = generateQrSvg(text, 8, 4);
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

export function downloadQrPng(text, label = 'Mundo Mágico AR', filename = 'mundo-magico-ar-qr.png') {
  if (typeof window.qrcode !== 'function') return;
  const qr = window.qrcode(0, 'M');
  qr.addData(text);
  qr.make();

  const count = qr.getModuleCount();
  const size = 640;
  const padding = 56;
  const footerHeight = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size + footerHeight;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const cell = (size - padding * 2) / count;
  ctx.fillStyle = '#101612';
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (qr.isDark(r, c)) {
        ctx.fillRect(
          Math.round(padding + c * cell),
          Math.round(padding + r * cell),
          Math.ceil(cell),
          Math.ceil(cell)
        );
      }
    }
  }

  ctx.fillStyle = '#101612';
  ctx.font = '600 22px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(label.slice(0, 42), size / 2, size + 24);

  ctx.fillStyle = '#5f5b52';
  ctx.font = '500 16px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
  ctx.fillText('Mundo Mágico AR · Escanea para activar la experiencia', size / 2, size + 58);

  const url = canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
