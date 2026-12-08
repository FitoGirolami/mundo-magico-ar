/**
 * Mundo Mágico AR Studio — Main Application Controller
 * Local browser-based curatorial editor: zero tokens, zero backend required.
 */

import { compileMindTargets, downloadBinaryFile } from './mind-compiler.js';
import { buildViewerUrl, generateQrSvg, downloadQrPng, downloadQrSvg } from './qr-generator.js';
import { OverlayPreview } from './preview.js';

const STUDIO_DRAFT_KEY = 'mmar_studio_draft_catalog';
const STUDIO_PREVIEW_KEY = 'mmar_studio_preview_catalog';

function resolveRootAsset(path) {
  if (!path) return '';
  if (/^(https?:|blob:|data:)/i.test(path)) return path;
  return new URL(`../${path.replace(/^\/+/, '')}`, window.location.href).href;
}

function slugify(str) {
  return (str || 'nueva-obra')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'nueva-obra';
}

function formatAspectLabel(w, h) {
  const ratio = w / h;
  if (Math.abs(ratio - 4 / 3) < 0.04) return '4:3';
  if (Math.abs(ratio - 3 / 4) < 0.04) return '3:4';
  if (Math.abs(ratio - 16 / 9) < 0.04) return '16:9';
  if (Math.abs(ratio - 9 / 16) < 0.04) return '9:16';
  if (Math.abs(ratio - 1) < 0.04) return '1:1';
  return `${w}:${h}`;
}

const dom = {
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
  catalog: null,
  selectedId: null,
  // Local session object URLs for newly uploaded files (never stored in exported catalog.json)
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
  toastTimer = setTimeout(() => dom.toast.classList.add('is-hidden'), 3200);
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
    localStorage.setItem(STUDIO_DRAFT_KEY, JSON.stringify(state.catalog));
  } catch {
    // ignore storage quota errors
  }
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

    const sub = document.createElement('span');
    sub.className = 'artwork-item-sub';
    sub.textContent = `#${art.targetIndex} · ${art.aspectRatioLabel || '—'} · ${art.status}`;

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

  f.autoplay.checked = art.playback?.autoplay !== false;
  f.loop.checked = art.playback?.loop !== false;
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
  const url = buildViewerUrl(dom.qrBaseUrl.value, art?.id, dom.qrDeepLink.checked);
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

  // Handle uniform scale lock
  if (dom.lockScale.checked && event?.target) {
    if (event.target.name === 'scaleX') {
      f.scaleY.value = f.scaleX.value;
    } else if (event.target.name === 'scaleY') {
      f.scaleX.value = f.scaleY.value;
    }
  }

  const newId = slugify(f.id.value);
  if (newId !== art.id) {
    // Re-key any local blobs if id changed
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

  art.playback = {
    autoplay: f.autoplay.checked,
    loop: f.loop.checked,
    startMuted: f.startMuted.checked,
    onTargetLost: f.onTargetLost.value,
  };

  art.transform = {
    position: {
      x: Number(f.posX.value),
      y: Number(f.posY.value),
      z: Number(f.posZ.value),
    },
    rotation: {
      x: Number(f.rotX.value),
      y: Number(f.rotY.value),
      z: Number(f.rotZ.value),
    },
    scale: {
      x: Number(f.scaleX.value),
      y: Number(f.scaleY.value),
      z: 1,
    },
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
  const id = `obra-${nextNum}-nueva`;
  const art = {
    id,
    targetIndex: state.catalog.artworks.length,
    title: { es: `Nueva Obra ${nextNum}`, en: `New Artwork ${nextNum}` },
    author: 'Artista invitado',
    credits: { es: 'Créditos de obra', en: 'Artwork credits' },
    year: String(new Date().getFullYear()),
    room: { es: `Sala ${nextNum}`, en: `Gallery ${nextNum}` },
    medium: { es: 'Obra con capa audiovisual AR', en: 'Artwork with AR video layer' },
    targetImage: 'assets/images/obra-01-portal-tungurahua.jpg',
    video: 'assets/videos/obra-01-portal-tungurahua.mp4',
    aspectRatio: 1.3333,
    aspectRatioLabel: '4:3',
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
    playback: {
      autoplay: true,
      loop: true,
      startMuted: true,
      onTargetLost: 'pause',
    },
    status: 'draft',
  };

  state.catalog.artworks.push(art);
  persistDraft();
  selectArtwork(art.id);
  showToast('Nueva obra creada. Carga su imagen JPG/PNG y video MP4.');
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
    showToast('El catálogo debe conservar al menos una obra.');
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
  showToast(`Obra "${removed.id}" eliminada.`);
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
    if (state.compiledMindBlobUrl) {
      URL.revokeObjectURL(state.compiledMindBlobUrl);
    }
    state.compiledMindBlobUrl = URL.createObjectURL(
      new Blob([result.buffer], { type: 'application/octet-stream' })
    );
    dom.compilerBadge.textContent = 'Compilado';
    dom.compilerBadge.classList.remove('is-working');
    dom.compileSizeLabel.textContent = `${result.targetCount} objetivos · ${kb} KB`;
    dom.compileStatusText.innerHTML =
      `Archivo <code>targets.mind</code> listo (${kb} KB). Colócalo en <code>assets/targets/targets.mind</code> junto a tu <code>data/catalog.json</code>.`;

    downloadBinaryFile(result.buffer, 'targets.mind');
    showToast(`targets.mind compilado con éxito (${result.targetCount} obras, ${kb} KB).`);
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
  a.download = 'catalog.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  showToast('catalog.json exportado. Guárdalo en /data/catalog.json.');
}

function launchViewerPreview() {
  normalizeTargetIndices();
  // Clone catalog and substitute live session blob URLs so newly uploaded media
  // and freshly compiled .mind can be tested in /viewer/?preview=studio before Git publish.
  const previewCatalog = JSON.parse(JSON.stringify(state.catalog));
  if (state.compiledMindBlobUrl) {
    previewCatalog.tracking = previewCatalog.tracking || {};
    previewCatalog.tracking.mindFile = state.compiledMindBlobUrl;
  }
  previewCatalog.artworks.forEach((art) => {
    if (state.localImages.has(art.id)) {
      art.targetImage = state.localImages.get(art.id);
    }
    if (state.localVideos.has(art.id)) {
      art.video = state.localVideos.get(art.id);
    }
  });
  localStorage.setItem(STUDIO_PREVIEW_KEY, JSON.stringify(previewCatalog));
  window.open('../viewer/?preview=studio', '_blank', 'noopener');
}

function wireEvents() {
  // Inspector tabs
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('is-active', b === btn));
      document.querySelectorAll('.tab-pane').forEach((p) => p.classList.toggle('is-active', p.dataset.pane === target));
    });
  });

  dom.form.addEventListener('input', applyFormChanges);
  dom.form.addEventListener('change', applyFormChanges);

  // Local image upload -> detects exact dimensions & aspectRatio
  dom.inputImageFile.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    const art = getSelectedArtwork();
    if (!file || !art) return;

    const objUrl = URL.createObjectURL(file);
    const probe = new Image();
    probe.onload = () => {
      art.aspectRatio = Number((probe.naturalWidth / probe.naturalHeight).toFixed(4));
      art.aspectRatioLabel = formatAspectLabel(probe.naturalWidth, probe.naturalHeight);
      art.targetImage = `assets/images/${file.name}`;
      state.localImages.set(art.id, objUrl);
      persistDraft();
      selectArtwork(art.id);
      showToast(`Imagen cargada (${probe.naturalWidth}×${probe.naturalHeight}, ${art.aspectRatioLabel}).`);
    };
    probe.src = objUrl;
    e.target.value = '';
  });

  // Local video upload
  dom.inputVideoFile.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    const art = getSelectedArtwork();
    if (!file || !art) return;

    const objUrl = URL.createObjectURL(file);
    art.video = `assets/videos/${file.name}`;
    state.localVideos.set(art.id, objUrl);
    persistDraft();
    selectArtwork(art.id);
    showToast(`Video "${file.name}" cargado en previsualización.`);
    e.target.value = '';
  });

  // Preview controls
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

  // Sidebar & topbar actions
  dom.btnAddArtwork.addEventListener('click', createNewArtwork);
  dom.btnMoveUp.addEventListener('click', () => moveSelected(-1));
  dom.btnMoveDown.addEventListener('click', () => moveSelected(1));
  dom.btnDeleteArtwork.addEventListener('click', deleteSelected);
  dom.btnExportJson.addEventListener('click', exportCatalogJson);
  dom.btnTestViewer.addEventListener('click', launchViewerPreview);
  dom.btnCompile1.addEventListener('click', handleCompileMind);
  dom.btnCompile2.addEventListener('click', handleCompileMind);

  // Import JSON
  dom.inputImportJson.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed.artworks) || !parsed.artworks.length) {
        throw new Error('JSON sin obras válidas.');
      }
      state.catalog = parsed;
      persistDraft();
      selectArtwork(state.catalog.artworks[0].id);
      showToast(`Catálogo importado (${state.catalog.artworks.length} obras).`);
    } catch (err) {
      showToast(`No se pudo importar JSON: ${err.message}`);
    }
    e.target.value = '';
  });

  // Reset to repository catalog.json
  dom.btnResetDefault.addEventListener('click', async () => {
    localStorage.removeItem(STUDIO_DRAFT_KEY);
    localStorage.removeItem(STUDIO_PREVIEW_KEY);
    state.localImages.clear();
    state.localVideos.clear();
    await loadBaseCatalog(true);
    showToast('Catálogo restaurado desde data/catalog.json.');
  });

  // QR Controls
  dom.qrBaseUrl.addEventListener('input', updateQr);
  dom.qrDeepLink.addEventListener('change', updateQr);
  dom.btnDownloadQrPng.addEventListener('click', () => {
    const art = getSelectedArtwork();
    const url = buildViewerUrl(dom.qrBaseUrl.value, art?.id, dom.qrDeepLink.checked);
    const label = dom.qrDeepLink.checked && art ? art.title?.es || art.id : 'Mundo Mágico AR';
    downloadQrPng(url, label, `qr-${art?.id || 'exposicion'}.png`);
  });
  dom.btnDownloadQrSvg.addEventListener('click', () => {
    const art = getSelectedArtwork();
    const url = buildViewerUrl(dom.qrBaseUrl.value, art?.id, dom.qrDeepLink.checked);
    downloadQrSvg(url, `qr-${art?.id || 'exposicion'}.svg`);
  });
}

async function loadBaseCatalog(forceFetch = false) {
  if (!forceFetch) {
    const draft = localStorage.getItem(STUDIO_DRAFT_KEY);
    if (draft) {
      try {
        const parsed = JSON.parse(draft);
        if (Array.isArray(parsed.artworks) && parsed.artworks.length) {
          state.catalog = parsed;
          selectArtwork(state.catalog.artworks[0].id);
          return;
        }
      } catch {
        // fall through to fetch
      }
    }
  }

  const res = await fetch(resolveRootAsset('data/catalog.json'), { cache: 'no-cache' });
  state.catalog = await res.json();
  selectArtwork(state.catalog.artworks[0].id);
}

async function init() {
  dom.qrBaseUrl.value = new URL('../viewer/', window.location.href).href;
  wireEvents();
  await loadBaseCatalog(false);
}

init();
