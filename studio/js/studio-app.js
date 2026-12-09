/**
 * Mundo Mágico AR Studio — Multi-Collection Curatorial Editor
 * Supports multiple independent collections, AR vs Videoguide playback mode configuration,
 * live spatial overlay preview, in-browser .mind compilation, and collection QR export.
 */

import { compileMindTargets, downloadBinaryFile } from './mind-compiler.js';
import { buildViewerUrl, generateQrSvg, downloadQrPng, downloadQrSvg } from './qr-generator.js';
import { OverlayPreview } from './preview.js';

const STUDIO_PREVIEW_KEY = 'mmar_studio_preview_catalog';

function draftKeyFor(collectionId) {
  return `mmar_studio_draft_${collectionId || 'default'}`;
}

function resolveRootAsset(path) {
  if (!path) return '';
  if (/^(https?:|blob:|data:)/i.test(path)) return path;
  return new URL(`../${path.replace(/^\/+/, '')}`, window.location.href).href;
}

function slugify(str) {
  return (str || 'nueva-estacion')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'nueva-estacion';
}

function formatAspectLabel(w, h) {
  const ratio = w / h;
  if (Math.abs(ratio - 4 / 3) < 0.04) return '4:3';
  if (Math.abs(ratio - 3 / 4) < 0.04) return '3:4';
  if (Math.abs(ratio - 2 / 3) < 0.04) return '2:3';
  if (Math.abs(ratio - 16 / 9) < 0.04) return '16:9';
  if (Math.abs(ratio - 9 / 16) < 0.04) return '9:16';
  if (Math.abs(ratio - 1) < 0.04) return '1:1';
  return `${w}:${h}`;
}

const dom = {
  collectionSelect: document.getElementById('studio-collection-select'),
  btnNewCollection: document.getElementById('btn-new-collection'),
  collectionPlaybackMode: document.getElementById('collection-playback-mode'),

  artworkCount: document.getElementById('artwork-count'),
  artworkList: document.getElementById('artwork-list'),
  form: document.getElementById('artwork-form'),

  btnAddArtwork: document.getElementById('btn-add-artwork'),
  btnDeleteArtwork: document.getElementById('btn-delete-artwork'),
  btnMoveUp: document.getElementById('btn-move-up'),
  btnMoveDown: document.getElementById('btn-move-down'),
  btnResetDefault: document.getElementById('btn-reset-default'),
  btnExportJson: document.getElementById('btn-export-json'),
  btnTestViewer: document.getElementById('btn-test-viewer'),
  btnCompile1: document.getElementById('btn-compile-mind'),
  btnCompile2: document.getElementById('btn-compile-mind-2'),
  inputImportJson: document.getElementById('input-import-json'),

  inputImageFile: document.getElementById('input-image-file'),
  inputVideoFile: document.getElementById('input-video-file'),
  lockScale: document.getElementById('lock-scale'),

  toggleGrid: document.getElementById('toggle-grid'),
  btnPreviewPlay: document.getElementById('btn-preview-play'),
  btnResetTransform: document.getElementById('btn-reset-transform'),

  compilerBadge: document.getElementById('compiler-badge'),
  compileProgressBar: document.getElementById('compile-progress-bar'),
  compileStatusText: document.getElementById('compile-status-text'),
  compileSizeLabel: document.getElementById('compile-size-label'),

  qrPreview: document.getElementById('qr-preview'),
  qrBaseUrl: document.getElementById('qr-base-url'),
  qrDeepLink: document.getElementById('qr-deep-link'),
  btnDownloadQrPng: document.getElementById('btn-download-qr-png'),
  btnDownloadQrSvg: document.getElementById('btn-download-qr-svg'),

  toast: document.getElementById('studio-toast'),
};

const preview = new OverlayPreview({
  boardEl: document.getElementById('preview-board'),
  targetImgEl: document.getElementById('preview-target-img'),
  videoLayerEl: document.getElementById('preview-video-layer'),
  videoEl: document.getElementById('preview-video'),
  gridEl: document.getElementById('preview-grid'),
  metaEl: document.getElementById('preview-meta'),
});

const state = {
  registry: null,
  collectionId: null,
  catalog: null,
  selectedId: null,
  localImages: new Map(),
  localVideos: new Map(),
  compiledMindBlobUrl: null,
  isCompiling: false,
};

let toastTimer = null;
function showToast(msg) {
  dom.toast.textContent = msg;
  dom.toast.classList.remove('is-hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => dom.toast.classList.add('is-hidden'), 3400);
}

function getSelectedArtwork() {
  return state.catalog?.artworks.find((a) => a.id === state.selectedId) || null;
}

function getImagePreviewUrl(artwork) {
  return state.localImages.get(artwork.id) || resolveRootAsset(artwork.targetImage);
}

function getVideoPreviewUrl(artwork) {
  return state.localVideos.get(artwork.id) || resolveRootAsset(artwork.video);
}

function normalizeTargetIndices() {
  state.catalog.artworks.forEach((art, idx) => {
    art.targetIndex = idx;
  });
}

function persistDraft() {
  try {
    localStorage.setItem(draftKeyFor(state.collectionId), JSON.stringify(state.catalog));
  } catch {
    // ignore storage quota
  }
}

function renderCollectionSelect() {
  if (!state.registry?.collections) return;
  dom.collectionSelect.innerHTML = '';
  state.registry.collections.forEach((col) => {
    const opt = document.createElement('option');
    opt.value = col.id;
    opt.textContent = col.name?.es || col.id;
    if (col.id === state.collectionId) opt.selected = true;
    dom.collectionSelect.appendChild(opt);
  });
}

function renderArtworkList() {
  normalizeTargetIndices();
  dom.artworkCount.textContent = String(state.catalog.artworks.length);
  dom.artworkList.innerHTML = '';

  state.catalog.artworks.forEach((art) => {
    const li = document.createElement('li');
    li.className = 'artwork-item' + (art.id === state.selectedId ? ' is-selected' : '');
    li.addEventListener('click', () => selectArtwork(art.id));

    const img = document.createElement('img');
    img.className = 'artwork-thumb';
    img.src = getImagePreviewUrl(art);
    img.alt = art.title?.es || art.id;

    const meta = document.createElement('div');
    meta.className = 'artwork-item-meta';

    const title = document.createElement('span');
    title.className = 'artwork-item-title';
    title.textContent = art.title?.es || art.id;

    const resolvedBadgeMode =
      art.playback?.mode && art.playback.mode !== 'inherit'
        ? art.playback.mode
        : (state.catalog.collection?.defaultPlaybackMode || 'videoguide');
    const modeBadge = resolvedBadgeMode === 'ar' ? 'AR 3D' : 'FIJO';

    const sub = document.createElement('span');
    sub.className = 'artwork-item-sub';
    sub.textContent = `#${art.targetIndex} · ${art.aspectRatioLabel || '—'} · ${modeBadge} · ${art.status}`;

    meta.append(title, sub);
    li.append(img, meta);
    dom.artworkList.appendChild(li);
  });
}

function syncFormFromArtwork(art) {
  if (!art) return;
  const f = dom.form.elements;

  f.id.value = art.id || '';
  f.targetIndex.value = art.targetIndex ?? 0;
  f.status.value = art.status || 'published';
  f.aspectRatioLabel.value = art.aspectRatioLabel || '';
  f.targetImage.value = art.targetImage || '';
  f.video.value = art.video || '';

  f.playbackMode.value = art.playback?.mode || 'inherit';
  if (f.qrCode) f.qrCode.value = art.qrCode || '';
  f.autoplay.checked = art.playback?.autoplay !== false;
  f.loop.checked = art.playback?.loop === true;
  f.startMuted.checked = art.playback?.startMuted !== false;
  f.onTargetLost.value = art.playback?.onTargetLost || 'pause';

  const t = art.transform || {
    position: { x: 0, y: 0, z: 0.005 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    opacity: 1,
  };
  f.scaleX.value = t.scale?.x ?? 1;
  f.scaleY.value = t.scale?.y ?? 1;
  f.posX.value = t.position?.x ?? 0;
  f.posY.value = t.position?.y ?? 0;
  f.posZ.value = t.position?.z ?? 0.005;
  f.rotX.value = t.rotation?.x ?? 0;
  f.rotY.value = t.rotation?.y ?? 0;
  f.rotZ.value = t.rotation?.z ?? 0;
  f.opacity.value = t.opacity ?? 1;

  updateRangeReadouts(t);

  f.titleEs.value = art.title?.es || '';
  f.titleEn.value = art.title?.en || '';
  f.author.value = art.author || '';
  f.year.value = art.year || '';
  f.roomEs.value = art.room?.es || '';
  f.roomEn.value = art.room?.en || '';
  f.descEs.value = art.description?.es || '';
  f.descEn.value = art.description?.en || '';
  f.creditsEs.value = art.credits?.es || '';
  f.creditsEn.value = art.credits?.en || '';
  f.subEs.value = art.subtitles?.es || '';
  f.subEn.value = art.subtitles?.en || '';
}

function updateRangeReadouts(t) {
  const setVal = (key, text) => {
    const el = document.querySelector(`[data-val="${key}"]`);
    if (el) el.textContent = text;
  };
  setVal('scaleX', Number(t.scale?.x ?? 1).toFixed(2));
  setVal('scaleY', Number(t.scale?.y ?? 1).toFixed(2));
  setVal('posX', Number(t.position?.x ?? 0).toFixed(2));
  setVal('posY', Number(t.position?.y ?? 0).toFixed(2));
  setVal('posZ', Number(t.position?.z ?? 0).toFixed(3));
  setVal('rotX', `${Math.round(Number(t.rotation?.x ?? 0))}°`);
  setVal('rotY', `${Math.round(Number(t.rotation?.y ?? 0))}°`);
  setVal('rotZ', `${Math.round(Number(t.rotation?.z ?? 0))}°`);
  setVal('opacity', Number(t.opacity ?? 1).toFixed(2));
}

function updateQr() {
  const art = getSelectedArtwork();
  const mode = state.catalog?.collection?.defaultPlaybackMode || 'ar';
  const url = buildViewerUrl(dom.qrBaseUrl.value, {
    collectionId: state.collectionId,
    playbackMode: mode,
    artworkId: art?.id,
    includeArtwork: dom.qrDeepLink.checked,
  });
  try {
    dom.qrPreview.innerHTML = generateQrSvg(url, 4, 1);
    dom.qrPreview.title = url;
  } catch (err) {
    dom.qrPreview.textContent = 'QR N/A';
    console.error(err);
  }
}

function selectArtwork(id) {
  state.selectedId = id;
  const art = getSelectedArtwork();
  if (!art) return;

  renderArtworkList();
  syncFormFromArtwork(art);
  preview.render(art, {
    resolvedImageUrl: getImagePreviewUrl(art),
    resolvedVideoUrl: getVideoPreviewUrl(art),
  });
  updateQr();
}

function applyFormChanges(event) {
  const art = getSelectedArtwork();
  if (!art) return;
  const f = dom.form.elements;

  if (dom.lockScale.checked && event?.target) {
    if (event.target.name === 'scaleX') f.scaleY.value = f.scaleX.value;
    else if (event.target.name === 'scaleY') f.scaleX.value = f.scaleY.value;
  }

  const newId = slugify(f.id.value);
  if (newId !== art.id) {
    if (state.localImages.has(art.id)) {
      state.localImages.set(newId, state.localImages.get(art.id));
      state.localImages.delete(art.id);
    }
    if (state.localVideos.has(art.id)) {
      state.localVideos.set(newId, state.localVideos.get(art.id));
      state.localVideos.delete(art.id);
    }
    art.id = newId;
    state.selectedId = newId;
  }

  art.status = f.status.value;
  art.aspectRatioLabel = f.aspectRatioLabel.value.trim() || art.aspectRatioLabel;
  art.targetImage = f.targetImage.value.trim();
  art.video = f.video.value.trim();
  if (f.qrCode) {
    const qv = f.qrCode.value.trim();
    if (qv) art.qrCode = qv;
    else delete art.qrCode;
  }

  art.playback = {
    mode: f.playbackMode.value || 'inherit',
    autoplay: f.autoplay.checked,
    loop: f.loop.checked,
    startMuted: f.startMuted.checked,
    onTargetLost: f.onTargetLost.value,
  };

  art.transform = {
    position: { x: Number(f.posX.value), y: Number(f.posY.value), z: Number(f.posZ.value) },
    rotation: { x: Number(f.rotX.value), y: Number(f.rotY.value), z: Number(f.rotZ.value) },
    scale: { x: Number(f.scaleX.value), y: Number(f.scaleY.value), z: 1 },
    opacity: Number(f.opacity.value),
  };

  art.title = { es: f.titleEs.value, en: f.titleEn.value };
  art.author = f.author.value;
  art.year = f.year.value;
  art.room = { es: f.roomEs.value, en: f.roomEn.value };
  art.description = { es: f.descEs.value, en: f.descEn.value };
  art.credits = { es: f.creditsEs.value, en: f.creditsEn.value };
  art.subtitles = { es: f.subEs.value.trim(), en: f.subEn.value.trim() };

  updateRangeReadouts(art.transform);
  preview.applyTransform(art.transform, art.aspectRatio);
  renderArtworkList();
  updateQr();
  persistDraft();
}

function createNewArtwork() {
  const nextNum = String(state.catalog.artworks.length + 1).padStart(2, '0');
  const id = `estacion-${nextNum}-nueva`;
  const baseAssetPrefix = `assets/collections/${state.collectionId}`;
  const art = {
    id,
    targetIndex: state.catalog.artworks.length,
    title: { es: `Nueva Estación ${nextNum}`, en: `New Station ${nextNum}` },
    author: 'Museo de Arte La Aldea Mágica',
    credits: { es: 'Créditos de obra', en: 'Artwork credits' },
    year: String(new Date().getFullYear()),
    room: { es: `Estación ${nextNum}`, en: `Station ${nextNum}` },
    medium: { es: 'Obra con capa audiovisual AR', en: 'Artwork with AR video layer' },
    targetImage: `${baseAssetPrefix}/images/${id}.jpg`,
    video: `${baseAssetPrefix}/videos/${id}.mp4`,
    aspectRatio: 0.75,
    aspectRatioLabel: '3:4',
    videoAspectRatio: 0.5625,
    transform: {
      position: { x: 0, y: 0, z: 0.005 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      opacity: 1,
    },
    description: {
      es: 'Descripción curatorial en español.',
      en: 'Curatorial description in English.',
    },
    subtitles: { es: '', en: '' },
    playback: { mode: 'inherit', autoplay: true, loop: false, startMuted: true, onTargetLost: 'pause' },
    status: 'draft',
  };

  state.catalog.artworks.push(art);
  persistDraft();
  selectArtwork(art.id);
  showToast('Nueva estación creada. Carga su imagen JPG/PNG y video MP4.');
}

function createNewCollection() {
  const name = window.prompt('Nombre de la nueva colección (ej. Exposición Libro Vol. 1):');
  if (!name || !name.trim()) return;

  const colId = slugify(name.trim());
  if (state.registry.collections.some((c) => c.id === colId)) {
    showToast(`Ya existe una colección con el identificador "${colId}".`);
    return;
  }

  const entry = {
    id: colId,
    name: { es: name.trim(), en: name.trim() },
    subtitle: { es: 'Nueva colección independiente', en: 'New independent collection' },
    catalogPath: `data/collections/${colId}/catalog.json`,
    coverImage: `assets/collections/${colId}/images/00-estacion-01.jpg`,
    defaultPlaybackMode: 'ar',
    artworkCount: 1,
    status: 'draft',
    featured: false,
  };

  const newCatalog = {
    schemaVersion: '2.0.0',
    collection: {
      id: colId,
      name: { es: name.trim(), en: name.trim() },
      institution: { es: 'Museo de Arte La Aldea Mágica · La Casa del Duende', en: 'La Aldea Mágica Art Museum' },
      location: 'Baños de Agua Santa, Ecuador',
      defaultLanguage: 'es',
      supportedLanguages: ['es', 'en'],
      defaultPlaybackMode: 'ar',
    },
    tracking: {
      mindFile: `assets/collections/${colId}/targets/targets.mind`,
      maxTrack: 1,
      filterMinCF: 0.0005,
      filterBeta: 500,
      warmupTolerance: 4,
      missTolerance: 8,
    },
    artworks: [
      {
        id: 'estacion-00-primera',
        targetIndex: 0,
        title: { es: 'Estación 01', en: 'Station 01' },
        author: 'Museo de Arte La Aldea Mágica',
        credits: { es: 'Créditos de la colección', en: 'Collection credits' },
        year: String(new Date().getFullYear()),
        room: { es: 'Estación 01', en: 'Station 01' },
        medium: { es: 'Obra con capa audiovisual', en: 'Artwork with audiovisual layer' },
        targetImage: `assets/collections/${colId}/images/00-estacion-01.jpg`,
        video: `assets/collections/${colId}/videos/00-estacion-01.mp4`,
        aspectRatio: 0.75,
        aspectRatioLabel: '3:4',
        videoAspectRatio: 0.5625,
        transform: {
          position: { x: 0, y: 0, z: 0.005 },
          rotation: { x: 0, y: 0, z: 0 },
          scale: { x: 1, y: 1, z: 1 },
          opacity: 1,
        },
        description: { es: 'Descripción curatorial.', en: 'Curatorial description.' },
        subtitles: { es: '', en: '' },
        playback: { mode: 'inherit', autoplay: true, loop: false, startMuted: true, onTargetLost: 'pause' },
        status: 'draft',
      },
    ],
  };

  state.registry.collections.push(entry);
  state.collectionId = colId;
  state.catalog = newCatalog;
  state.localImages.clear();
  state.localVideos.clear();
  state.compiledMindBlobUrl = null;
  persistDraft();
  renderCollectionSelect();
  dom.collectionPlaybackMode.value = 'ar';
  selectArtwork(newCatalog.artworks[0].id);
  showToast(`Colección "${name.trim()}" creada en borrador local. Exporta su catalog.json y targets.mind al terminar.`);
}

function moveSelected(delta) {
  const idx = state.catalog.artworks.findIndex((a) => a.id === state.selectedId);
  const next = idx + delta;
  if (idx < 0 || next < 0 || next >= state.catalog.artworks.length) return;

  const [item] = state.catalog.artworks.splice(idx, 1);
  state.catalog.artworks.splice(next, 0, item);
  normalizeTargetIndices();
  persistDraft();
  selectArtwork(item.id);
  showToast(`Índice actualizado a #${item.targetIndex}. Recuerda recompilar targets.mind.`);
}

function deleteSelected() {
  if (state.catalog.artworks.length <= 1) {
    showToast('La colección debe conservar al menos una estación.');
    return;
  }
  const idx = state.catalog.artworks.findIndex((a) => a.id === state.selectedId);
  if (idx < 0) return;

  const [removed] = state.catalog.artworks.splice(idx, 1);
  state.localImages.delete(removed.id);
  state.localVideos.delete(removed.id);
  normalizeTargetIndices();
  persistDraft();
  selectArtwork(state.catalog.artworks[Math.max(0, idx - 1)].id);
  showToast(`Estación "${removed.id}" eliminada.`);
}

async function handleCompileMind() {
  if (state.isCompiling || !state.catalog?.artworks.length) return;
  state.isCompiling = true;
  normalizeTargetIndices();

  dom.btnCompile1.disabled = true;
  dom.btnCompile2.disabled = true;
  dom.compilerBadge.textContent = 'Compilando…';
  dom.compilerBadge.classList.add('is-working');
  dom.compileProgressBar.style.width = '4%';
  dom.compileStatusText.textContent = `Analizando ${state.catalog.artworks.length} imágenes objetivo en orden exacto (0..${state.catalog.artworks.length - 1})…`;

  try {
    const urls = state.catalog.artworks.map((a) => getImagePreviewUrl(a));
    const result = await compileMindTargets(urls, (pct) => {
      dom.compileProgressBar.style.width = `${pct}%`;
      dom.compileStatusText.textContent = `Extrayendo puntos característicos MindAR… ${pct}%`;
    });

    const kb = (result.byteLength / 1024).toFixed(1);
    if (state.compiledMindBlobUrl) URL.revokeObjectURL(state.compiledMindBlobUrl);
    state.compiledMindBlobUrl = URL.createObjectURL(
      new Blob([result.buffer], { type: 'application/octet-stream' })
    );

    const targetPath = state.catalog.tracking?.mindFile || `assets/collections/${state.collectionId}/targets/targets.mind`;
    dom.compilerBadge.textContent = 'Compilado';
    dom.compilerBadge.classList.remove('is-working');
    dom.compileSizeLabel.textContent = `${result.targetCount} objetivos · ${kb} KB`;
    dom.compileStatusText.innerHTML =
      `Archivo <code>targets.mind</code> listo (${kb} KB). Colócalo en <code>${targetPath}</code>.`;

    downloadBinaryFile(result.buffer, 'targets.mind');
    showToast(`targets.mind compilado con éxito (${result.targetCount} objetivos, ${kb} KB).`);
  } catch (err) {
    console.error('[AR Studio] Compilation failed:', err);
    dom.compilerBadge.textContent = 'Error';
    dom.compilerBadge.classList.remove('is-working');
    dom.compileStatusText.textContent = `Error al compilar: ${err.message}`;
    showToast('Error al compilar .mind. Revisa que todas las imágenes sean válidas.');
  } finally {
    state.isCompiling = false;
    dom.btnCompile1.disabled = false;
    dom.btnCompile2.disabled = false;
  }
}

function exportCatalogJson() {
  normalizeTargetIndices();
  const payload = JSON.stringify(state.catalog, null, 2);
  const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `catalog-${state.collectionId}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  showToast(`Exportado catalog-${state.collectionId}.json (guardar en data/collections/${state.collectionId}/catalog.json).`);
}

function launchViewerPreview() {
  normalizeTargetIndices();
  const previewCatalog = JSON.parse(JSON.stringify(state.catalog));
  if (state.compiledMindBlobUrl) {
    previewCatalog.tracking = previewCatalog.tracking || {};
    previewCatalog.tracking.mindFile = state.compiledMindBlobUrl;
  }
  previewCatalog.artworks.forEach((art) => {
    if (state.localImages.has(art.id)) art.targetImage = state.localImages.get(art.id);
    if (state.localVideos.has(art.id)) art.video = state.localVideos.get(art.id);
  });
  localStorage.setItem(STUDIO_PREVIEW_KEY, JSON.stringify(previewCatalog));
  const mode = previewCatalog.collection?.defaultPlaybackMode || 'ar';
  window.open(`../viewer/?preview=studio&playback=${encodeURIComponent(mode)}`, '_blank', 'noopener');
}

function wireEvents() {
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('is-active', b === btn));
      document.querySelectorAll('.tab-pane').forEach((p) => p.classList.toggle('is-active', p.dataset.pane === target));
    });
  });

  dom.collectionSelect.addEventListener('change', (e) => loadCollection(e.target.value, false));
  dom.btnNewCollection.addEventListener('click', createNewCollection);

  dom.collectionPlaybackMode.addEventListener('change', (e) => {
    if (!state.catalog.collection) state.catalog.collection = { id: state.collectionId };
    state.catalog.collection.defaultPlaybackMode = e.target.value;
    persistDraft();
    renderArtworkList();
    updateQr();
    showToast(`Modo predeterminado de la colección: ${e.target.value === 'ar' ? 'Realidad aumentada espacial (3D)' : 'Independiente del marcador (disparador fijo)'}.`);
  });

  dom.form.addEventListener('input', applyFormChanges);
  dom.form.addEventListener('change', applyFormChanges);

  dom.inputImageFile.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    const art = getSelectedArtwork();
    if (!file || !art) return;

    const objUrl = URL.createObjectURL(file);
    const probe = new Image();
    probe.onload = () => {
      art.aspectRatio = Number((probe.naturalWidth / probe.naturalHeight).toFixed(4));
      art.aspectRatioLabel = formatAspectLabel(probe.naturalWidth, probe.naturalHeight);
      art.targetImage = `assets/collections/${state.collectionId}/images/${file.name}`;
      state.localImages.set(art.id, objUrl);
      persistDraft();
      selectArtwork(art.id);
      showToast(`Imagen cargada (${probe.naturalWidth}×${probe.naturalHeight}, ${art.aspectRatioLabel}).`);
    };
    probe.src = objUrl;
    e.target.value = '';
  });

  dom.inputVideoFile.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    const art = getSelectedArtwork();
    if (!file || !art) return;

    const objUrl = URL.createObjectURL(file);
    art.video = `assets/collections/${state.collectionId}/videos/${file.name}`;
    state.localVideos.set(art.id, objUrl);
    persistDraft();
    selectArtwork(art.id);
    showToast(`Video "${file.name}" cargado en previsualización.`);
    e.target.value = '';
  });

  dom.toggleGrid.addEventListener('change', () => preview.setGridVisible(dom.toggleGrid.checked));
  dom.btnPreviewPlay.addEventListener('click', () => preview.togglePlayback());
  dom.btnResetTransform.addEventListener('click', () => {
    const art = getSelectedArtwork();
    if (!art) return;
    art.transform = {
      position: { x: 0, y: 0, z: 0.005 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      opacity: 1,
    };
    persistDraft();
    selectArtwork(art.id);
  });

  dom.btnAddArtwork.addEventListener('click', createNewArtwork);
  dom.btnMoveUp.addEventListener('click', () => moveSelected(-1));
  dom.btnMoveDown.addEventListener('click', () => moveSelected(1));
  dom.btnDeleteArtwork.addEventListener('click', deleteSelected);
  dom.btnExportJson.addEventListener('click', exportCatalogJson);
  dom.btnTestViewer.addEventListener('click', launchViewerPreview);
  dom.btnCompile1.addEventListener('click', handleCompileMind);
  dom.btnCompile2.addEventListener('click', handleCompileMind);

  dom.inputImportJson.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed.artworks) || !parsed.artworks.length) {
        throw new Error('JSON sin estaciones válidas.');
      }
      state.catalog = parsed;
      dom.collectionPlaybackMode.value = parsed.collection?.defaultPlaybackMode || 'ar';
      persistDraft();
      selectArtwork(state.catalog.artworks[0].id);
      showToast(`Catálogo importado (${state.catalog.artworks.length} estaciones).`);
    } catch (err) {
      showToast(`No se pudo importar JSON: ${err.message}`);
    }
    e.target.value = '';
  });

  dom.btnResetDefault.addEventListener('click', async () => {
    localStorage.removeItem(draftKeyFor(state.collectionId));
    localStorage.removeItem(STUDIO_PREVIEW_KEY);
    state.localImages.clear();
    state.localVideos.clear();
    state.compiledMindBlobUrl = null;
    await loadCollection(state.collectionId, true);
    showToast('Colección restaurada desde el repositorio.');
  });

  dom.qrBaseUrl.addEventListener('input', updateQr);
  dom.qrDeepLink.addEventListener('change', updateQr);
  dom.btnDownloadQrPng.addEventListener('click', () => {
    const art = getSelectedArtwork();
    const mode = state.catalog?.collection?.defaultPlaybackMode || 'ar';
    const url = buildViewerUrl(dom.qrBaseUrl.value, {
      collectionId: state.collectionId,
      playbackMode: mode,
      artworkId: art?.id,
      includeArtwork: dom.qrDeepLink.checked,
    });
    const label = dom.qrDeepLink.checked && art
      ? art.title?.es || art.id
      : state.catalog?.collection?.name?.es || 'Mundo Mágico AR';
    downloadQrPng(url, label, `qr-${state.collectionId}-${mode}.png`);
  });
  dom.btnDownloadQrSvg.addEventListener('click', () => {
    const art = getSelectedArtwork();
    const mode = state.catalog?.collection?.defaultPlaybackMode || 'ar';
    const url = buildViewerUrl(dom.qrBaseUrl.value, {
      collectionId: state.collectionId,
      playbackMode: mode,
      artworkId: art?.id,
      includeArtwork: dom.qrDeepLink.checked,
    });
    downloadQrSvg(url, `qr-${state.collectionId}-${mode}.svg`);
  });
}

async function loadCollection(collectionId, forceFetch = false) {
  const entry =
    state.registry.collections.find((c) => c.id === collectionId) ||
    state.registry.collections.find((c) => c.id === state.registry.defaultCollection) ||
    state.registry.collections[0];

  state.collectionId = entry.id;
  state.localImages.clear();
  state.localVideos.clear();
  state.compiledMindBlobUrl = null;
  renderCollectionSelect();

  if (!forceFetch) {
    const draft = localStorage.getItem(draftKeyFor(state.collectionId));
    if (draft) {
      try {
        const parsed = JSON.parse(draft);
        if (Array.isArray(parsed.artworks) && parsed.artworks.length) {
          state.catalog = parsed;
          dom.collectionPlaybackMode.value = parsed.collection?.defaultPlaybackMode || 'ar';
          selectArtwork(state.catalog.artworks[0].id);
          return;
        }
      } catch {
        // fall back to repository fetch
      }
    }
  }

  const res = await fetch(resolveRootAsset(entry.catalogPath), { cache: 'no-cache' });
  state.catalog = await res.json();
  dom.collectionPlaybackMode.value = state.catalog.collection?.defaultPlaybackMode || 'ar';
  selectArtwork(state.catalog.artworks[0].id);
}

async function init() {
  dom.qrBaseUrl.value = new URL('../viewer/', window.location.href).href;
  wireEvents();

  const regRes = await fetch(resolveRootAsset('data/collections.json'), { cache: 'no-cache' });
  state.registry = await regRes.json();
  const requested = new URLSearchParams(window.location.search).get('collection');
  await loadCollection(requested || state.registry.defaultCollection, false);
}

init();
