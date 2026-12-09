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
 * Resolves effective playback mode ('videoguide' | 'ar') for a given artwork.
 * 'videoguide' (alias: 'independent') = trigger-only decoupled screen playback (default).
 * 'ar' = spatial 3D tracking anchored to the marker (configurable in AR Studio).
 */
export function resolvePlaybackMode(artwork, catalog, userOverrideMode = null) {
  const norm = (v) => {
    if (v === 'ar') return 'ar';
    if (v === 'videoguide' || v === 'independent' || v === 'trigger') return 'videoguide';
    return null;
  };
  const override = norm(userOverrideMode);
  if (override) return override;

  const artMode = norm(artwork?.playback?.mode);
  if (artMode) return artMode;

  const colMode = norm(catalog?.collection?.defaultPlaybackMode);
  return colMode || 'videoguide';
}

/**
 * Matches a decoded QR string or deep-link query parameter to an active station.
 * Supports:
 * - URLs with ?obra=<id>, ?station=<id>, ?estacion=<id>, ?artwork=<id>, or ?target=<index>
 * - Exact artwork.id, artwork.qrCode, or entries in artwork.qrTriggers[]
 * - Shorthand codes: "ar:<index>", "mmar:<index>", "estacion:<index>"
 */
export function matchArtworkFromTrigger(rawValue, artworks) {
  if (!rawValue || !Array.isArray(artworks) || !artworks.length) return null;
  const trimmed = String(rawValue).trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();

  // 1. Direct match against explicit qrCode / qrTriggers / id
  for (const art of artworks) {
    if (art.id && art.id.toLowerCase() === lower) return art;
    if (art.qrCode && String(art.qrCode).trim().toLowerCase() === lower) return art;
    if (Array.isArray(art.qrTriggers)) {
      for (const trig of art.qrTriggers) {
        if (String(trig).trim().toLowerCase() === lower) return art;
      }
    }
  }

  // 2. Parse URL parameters (?obra=, ?station=, ?estacion=, ?artwork=, ?target=, ?index=)
  try {
    const parsed = new URL(trimmed, window.location.href);
    const idParam =
      parsed.searchParams.get('obra') ||
      parsed.searchParams.get('station') ||
      parsed.searchParams.get('estacion') ||
      parsed.searchParams.get('artwork');
    if (idParam) {
      const targetLower = idParam.trim().toLowerCase();
      const byId = artworks.find((a) => a.id.toLowerCase() === targetLower);
      if (byId) return byId;
      if (/^\d+$/.test(targetLower)) {
        const idx = Number(targetLower);
        const byIdx = artworks.find((a) => a.targetIndex === idx);
        if (byIdx) return byIdx;
      }
    }
    const targetParam = parsed.searchParams.get('target') ?? parsed.searchParams.get('index');
    if (targetParam !== null && /^\d+$/.test(targetParam.trim())) {
      const idx = Number(targetParam.trim());
      const byIdx = artworks.find((a) => a.targetIndex === idx);
      if (byIdx) return byIdx;
    }
  } catch {
    // not a URL; continue shorthand check
  }

  // 3. Shorthand prefix (e.g. "ar:0", "mmar:3", "estacion:2")
  const shortMatch = lower.match(/^(?:ar|mmar|obra|station|estacion|target)[:\-_/](\d+)$/);
  if (shortMatch) {
    const idx = Number(shortMatch[1]);
    return artworks.find((a) => a.targetIndex === idx) || null;
  }

  return null;
}

export function isAudioOnlyArtwork(artwork) {
  if (!artwork) return false;
  if (artwork.mediaType === 'audio') return true;
  const media = String(artwork.audio || artwork.video || '').toLowerCase();
  return /\.(mp3|m4a|aac|ogg|wav|opus)(?:[?#].*)?$/.test(media);
}
