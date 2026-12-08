/**
 * Catalog loader, validator, and GitHub Pages-safe relative asset resolver.
 * Works identically at root ("/viewer/") or subdirectory ("/mundo-magico-ar/viewer/").
 */

const STUDIO_PREVIEW_KEY = 'mmar_studio_preview_catalog';

/**
 * Resolves a project-root-relative path (e.g. "assets/videos/obra-01.mp4")
 * from inside /viewer/ without breaking GitHub Pages subpaths.
 */
export function resolveRootAsset(path) {
  if (!path) return '';
  if (/^(https?:|blob:|data:)/i.test(path)) return path;
  const clean = path.replace(/^\/+/, '');
  return new URL(`../${clean}`, window.location.href).href;
}

/**
 * Validates the catalog JSON and ensures target indices are unique and non-negative.
 */
export function validateCatalog(catalog) {
  if (!catalog || typeof catalog !== 'object') {
    throw new Error('Catalog JSON is empty or malformed.');
  }
  if (!catalog.tracking?.mindFile) {
    throw new Error('Catalog missing tracking.mindFile path.');
  }
  if (!Array.isArray(catalog.artworks) || catalog.artworks.length === 0) {
    throw new Error('Catalog must contain at least one artwork.');
  }

  const seenIds = new Set();
  const seenIndices = new Set();

  for (const art of catalog.artworks) {
    if (!art.id || typeof art.id !== 'string') {
      throw new Error('Artwork is missing a string id.');
    }
    if (seenIds.has(art.id)) {
      throw new Error(`Duplicate artwork id: ${art.id}`);
    }
    seenIds.add(art.id);

    if (!Number.isInteger(art.targetIndex) || art.targetIndex < 0) {
      throw new Error(`Invalid targetIndex for artwork ${art.id}`);
    }
    if (seenIndices.has(art.targetIndex)) {
      throw new Error(`Duplicate targetIndex ${art.targetIndex} for artwork ${art.id}`);
    }
    seenIndices.add(art.targetIndex);
  }

  return catalog;
}

/**
 * Loads catalog from data/catalog.json, or from AR Studio preview session if ?preview=studio.
 */
export async function loadCatalog() {
  const params = new URLSearchParams(window.location.search);
  const isStudioPreview = params.get('preview') === 'studio';

  if (isStudioPreview) {
    const raw = localStorage.getItem(STUDIO_PREVIEW_KEY);
    if (raw) {
      const parsed = validateCatalog(JSON.parse(raw));
      return { catalog: parsed, isStudioPreview: true };
    }
  }

  const catalogUrl = resolveRootAsset('data/catalog.json');
  const response = await fetch(catalogUrl, { cache: 'no-cache' });
  if (!response.ok) {
    throw new Error(`Failed to fetch catalog (${response.status})`);
  }
  const data = await response.json();
  return { catalog: validateCatalog(data), isStudioPreview: false };
}

/**
 * Returns only published artworks (or all artworks when testing in Studio preview).
 */
export function getActiveArtworks(catalog, isStudioPreview = false) {
  return catalog.artworks
    .filter((a) => isStudioPreview || a.status === 'published')
    .sort((a, b) => a.targetIndex - b.targetIndex);
}
