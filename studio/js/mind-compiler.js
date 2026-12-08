/**
 * Real in-browser MindAR (.mind) target compiler using vendored mind-ar@1.2.5.
 * Compiles artwork target images in exact catalog targetIndex order (0..N-1).
 */

import { Compiler } from 'mindar-image';

function loadHtmlImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`No se pudo cargar la imagen objetivo: ${src}`));
    img.src = src;
  });
}

/**
 * Compiles an ordered list of image URLs / object URLs into a MindAR binary Uint8Array.
 *
 * @param {string[]} imageUrls Ordered by targetIndex (0, 1, 2, ...)
 * @param {(progressPercent: number) => void} onProgress
 * @returns {Promise<{ buffer: Uint8Array, targetCount: number, byteLength: number }>}
 */
export async function compileMindTargets(imageUrls, onProgress = () => {}) {
  if (!Array.isArray(imageUrls) || imageUrls.length === 0) {
    throw new Error('Se requiere al menos una imagen objetivo para compilar el archivo .mind.');
  }

  onProgress(2);
  const images = [];
  for (let i = 0; i < imageUrls.length; i++) {
    images.push(await loadHtmlImage(imageUrls[i]));
  }

  const compiler = new Compiler();
  await compiler.compileImageTargets(images, (progress) => {
    const pct = Math.max(5, Math.min(99, Math.round(progress)));
    onProgress(pct);
  });

  const exportedBuffer = await compiler.exportData();
  const bytes = exportedBuffer instanceof Uint8Array
    ? exportedBuffer
    : new Uint8Array(exportedBuffer);

  onProgress(100);
  return {
    buffer: bytes,
    targetCount: images.length,
    byteLength: bytes.byteLength,
  };
}

export function downloadBinaryFile(uint8Array, filename = 'targets.mind') {
  const blob = new Blob([uint8Array], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
