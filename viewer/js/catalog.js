/**
 * Multi-collection catalog loader, validator, and GitHub Pages-safe relative asset resolver.
 * Supports:
 * - data/collections.json registry (?collection=<id>)
 * - AR Studio live preview (?preview=studio)
 * - Backwards-compatible fallback to data/catalog.json
 */

const STUDIO_PREVIEW_KEY = 'mmar_studio_preview_catalog';

export function resolveRootAsset(path) {
  if (!path) return '';
  if (/^(https?:|blob:|data:)/i.test(path)) return path;
  const clean = path.replace(/^\/+/, '');
  return new URL(`../${clean}`, window.location.href).href;
}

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

export async function loadCollectionsRegistry() {
  const url = resolveRootAsset('data/collections.json');
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) {
    throw new Error(`Failed to fetch collections.json (${res.status})`);
  }
  return res.json();
}

/**
 * Loads the active collection catalog (from ?preview=studio, ?collection=<id>, or defaultCollection).
 */
export async function loadCatalog(explicitCollectionId = null) {
  const params = new URLSearchParams(window.location.search);
  const isStudioPreview = !explicitCollectionId && params.get('preview') === 'studio';

  let registry = null;
  try {
    registry = await loadCollectionsRegistry();
  } catch {
    registry = null;
  }

  if (isStudioPreview) {
    const raw = localStorage.getItem(STUDIO_PREVIEW_KEY);
    if (raw) {
      const parsed = validateCatalog(JSON.parse(raw));
      return {
        catalog: parsed,
        collectionId: parsed.collection?.id || 'studio-preview',
        registry,
        isStudioPreview: true,
      };
    }
  }

  const requestedId = explicitCollectionId || params.get('collection');
  let catalogRelPath = 'data/catalog.json';
  let resolvedId = 'default';

  if (registry && Array.isArray(registry.collections) && registry.collections.length) {
    const match =
      registry.collections.find((c) => c.id === requestedId) ||
      registry.collections.find((c) => c.id === registry.defaultCollection) ||
      registry.collections[0];
    if (match) {
      catalogRelPath = match.catalogPath;
      resolvedId = match.id;
    }
  }

  const catalogUrl = resolveRootAsset(catalogRelPath);
  const response = await fetch(catalogUrl, { cache: 'no-cache' });
  if (!response.ok) {
    throw new Error(`Failed to fetch catalog ${catalogRelPath} (${response.status})`);
  }
  const data = await response.json();
  return {
    catalog: validateCatalog(data),
    collectionId: resolvedId,
    registry,
    isStudioPreview: false,
  };
}

export function getActiveArtworks(catalog, isStudioPreview = false) {
  return catalog.artworks
    .filter((a) => isStudioPreview || a.status === 'published')
    .sort((a, b) => a.targetIndex - b.targetIndex);
}

/**
 * Resolves effective playback mode ('ar' | 'videoguide') for a given artwork.
 */
export function resolvePlaybackMode(artwork, catalog, userOverrideMode = null) {
  if (userOverrideMode === 'ar' || userOverrideMode === 'videoguide') {
    return userOverrideMode;
  }
  const artMode = artwork?.playback?.mode;
  if (artMode === 'ar' || artMode === 'videoguide') {
    return artMode;
  }
  const colMode = catalog?.collection?.defaultPlaybackMode;
  return colMode === 'videoguide' ? 'videoguide' : 'ar';
}
