/**
 * Mundo Mágico AR — Viewer Application Controller (Multi-Collection + Dual Playback Modes)
 */

import { loadCatalog, getActiveArtworks, resolveRootAsset } from './catalog.js';
import { detectInitialLanguage, applyStaticTranslations, localizedText, t } from './i18n.js';
import { AREngine } from './ar-engine.js';
import { SubtitleManager } from './subtitles.js';
import { AccessibleGallery } from './accessibility.js';

const dom = {
  arStage: document.getElementById('ar-stage'),
  welcomeScreen: document.getElementById('welcome-screen'),
  collectionSelect: document.getElementById('collection-select'),
  collectionHeading: document.getElementById('collection-heading'),
  modeBtns: document.querySelectorAll('[data-playback-mode]'),
  catalogSummary: document.getElementById('catalog-summary'),
  catalogSummaryText: document.getElementById('catalog-summary-text'),
  btnStartAr: document.getElementById('btn-start-ar'),
  btnOpenAccessible: document.getElementById('btn-open-accessible'),
  demoLink: document.getElementById('link-demo-markers'),
  langBtns: document.querySelectorAll('.lang-btn'),

  arHud: document.getElementById('ar-hud'),
  hudStatusDot: document.getElementById('hud-status-dot'),
  hudCollectionTitle: document.getElementById('hud-collection-title'),
  hudModeToggle: document.getElementById('hud-mode-toggle'),
  hudLangToggle: document.getElementById('hud-lang-toggle'),
  hudAccessibleBtn: document.getElementById('hud-accessible-btn'),
  hudExitBtn: document.getElementById('hud-exit-btn'),

  arLoading: document.getElementById('ar-loading'),
  scanGuide: document.getElementById('scan-guide'),
  recognizedBanner: document.getElementById('recognized-banner'),
  recognizedTitle: document.getElementById('recognized-title'),
  recognizedRoom: document.getElementById('recognized-room'),
  tapToPlayBtn: document.getElementById('tap-to-play-btn'),

  subtitleBar: document.getElementById('subtitle-bar'),
  subtitleText: document.getElementById('subtitle-text'),

  hudDock: document.getElementById('hud-dock'),
  btnSound: document.getElementById('btn-sound'),
  iconSoundOff: document.getElementById('icon-sound-off'),
  iconSoundOn: document.getElementById('icon-sound-on'),
  btnSoundLabel: document.getElementById('btn-sound-label'),

  btnPlayPause: document.getElementById('btn-playpause'),
  iconPause: document.getElementById('icon-pause'),
  iconPlay: document.getElementById('icon-play'),
  btnPlayPauseLabel: document.getElementById('btn-playpause-label'),

  btnCc: document.getElementById('btn-cc'),
  btnInfo: document.getElementById('btn-info'),

  // Fullscreen Videoguide Overlay (Playback Mode 2)
  vgOverlay: document.getElementById('videoguide-overlay'),
  vgTitle: document.getElementById('vg-title'),
  vgRoom: document.getElementById('vg-room'),
  vgVideo: document.getElementById('vg-video'),
  vgSoundBtn: document.getElementById('vg-sound-btn'),
  vgInfoBtn: document.getElementById('vg-info-btn'),
  vgCloseBtn: document.getElementById('vg-close-btn'),

  infoSheet: document.getElementById('info-sheet'),
  infoSheetRoom: document.getElementById('info-sheet-room'),
  infoSheetTitle: document.getElementById('info-sheet-title'),
  infoSheetMeta: document.getElementById('info-sheet-meta'),
  infoSheetDesc: document.getElementById('info-sheet-desc'),
  infoSheetCredits: document.getElementById('info-sheet-credits'),
  btnInfoAccessible: document.getElementById('btn-info-accessible'),

  accessibleModal: document.getElementById('accessible-modal'),
  accessibleList: document.getElementById('accessible-list'),
  accessibleVideo: document.getElementById('accessible-video'),
  accessibleRoom: document.getElementById('accessible-room'),
  accessibleArtworkTitle: document.getElementById('accessible-artwork-title'),
  accessibleMeta: document.getElementById('accessible-meta'),
  accessibleDesc: document.getElementById('accessible-desc'),
  accessibleCredits: document.getElementById('accessible-credits'),

  errorModal: document.getElementById('error-modal'),
  errorTitle: document.getElementById('error-title'),
  errorMessage: document.getElementById('error-message'),
  errorHint: document.getElementById('error-hint'),
  errorRetryBtn: document.getElementById('error-retry-btn'),
  errorAccessibleBtn: document.getElementById('error-accessible-btn'),
  errorBackBtn: document.getElementById('error-back-btn'),
};

const state = {
  lang: detectInitialLanguage('es'),
  registry: null,
  collectionId: null,
  catalog: null,
  artworks: [],
  isStudioPreview: false,
  playbackMode: 'ar', // 'ar' | 'videoguide'
  arEngine: null,
  currentArtwork: null,
  subtitlesEnabled: true,
  isMuted: true,
  isPlaying: false,
};

const subtitleManager = new SubtitleManager(dom.subtitleBar, dom.subtitleText);

const accessibleGallery = new AccessibleGallery({
  modalEl: dom.accessibleModal,
  listEl: dom.accessibleList,
  videoEl: dom.accessibleVideo,
  roomEl: dom.accessibleRoom,
  titleEl: dom.accessibleArtworkTitle,
  metaEl: dom.accessibleMeta,
  descEl: dom.accessibleDesc,
  creditsEl: dom.accessibleCredits,
});

function setPlaybackMode(mode) {
  state.playbackMode = mode === 'videoguide' ? 'videoguide' : 'ar';
  dom.modeBtns.forEach((btn) => {
    const active = btn.dataset.playbackMode === state.playbackMode;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
  if (dom.hudModeToggle) {
    dom.hudModeToggle.textContent = state.playbackMode === 'ar' ? 'AR' : 'VG';
    dom.hudModeToggle.title = t(state.lang, state.playbackMode === 'ar' ? 'modeAr' : 'modeVideoguide');
  }
  state.arEngine?.setPlaybackModeOverride(state.playbackMode);
}

function populateCollectionSelector() {
  if (!dom.collectionSelect || !state.registry?.collections) return;
  dom.collectionSelect.innerHTML = '';
  state.registry.collections
    .filter((c) => c.status === 'published' || c.id === state.collectionId)
    .forEach((col) => {
      const opt = document.createElement('option');
      opt.value = col.id;
      opt.textContent = localizedText(col.name, state.lang);
      if (col.id === state.collectionId) opt.selected = true;
      dom.collectionSelect.appendChild(opt);
    });
}

function updateCollectionBranding() {
  if (!state.catalog) return;
  const colName =
    localizedText(state.catalog.collection?.name, state.lang) ||
    state.catalog.project?.name ||
    'Mundo Mágico AR';
  if (dom.collectionHeading) {
    dom.collectionHeading.textContent = colName;
  }
  if (dom.hudCollectionTitle) {
    dom.hudCollectionTitle.textContent = colName;
  }
  if (dom.demoLink && state.collectionId) {
    dom.demoLink.href = `../demo/?collection=${encodeURIComponent(state.collectionId)}`;
  }
}

function setLanguage(lang) {
  state.lang = lang === 'en' ? 'en' : 'es';
  localStorage.setItem('mmar_lang', state.lang);
  applyStaticTranslations(state.lang);

  dom.langBtns.forEach((btn) => {
    const active = btn.dataset.lang === state.lang;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
  dom.hudLangToggle.textContent = state.lang.toUpperCase();

  populateCollectionSelector();
  updateCollectionBranding();
  updateCatalogBadge();
  updatePlaybackControls();
  accessibleGallery.setLanguage(state.lang);

  if (state.currentArtwork) {
    renderRecognizedArtwork(state.currentArtwork);
    loadArtworkSubtitles(state.currentArtwork);
    if (!dom.infoSheet.classList.contains('is-hidden')) {
      populateInfoSheet(state.currentArtwork);
    }
    if (!dom.vgOverlay.classList.contains('is-hidden')) {
      dom.vgTitle.textContent = localizedText(state.currentArtwork.title, state.lang);
      dom.vgRoom.textContent = localizedText(state.currentArtwork.room, state.lang);
    }
  }
}

function updateCatalogBadge() {
  if (!state.catalog) return;
  dom.catalogSummary.classList.add('is-ready');
  const key = state.isStudioPreview ? 'catalogPreview' : 'catalogReady';
  dom.catalogSummaryText.textContent = t(state.lang, key, state.artworks.length);
}

function updatePlaybackControls() {
  dom.iconSoundOff.classList.toggle('is-hidden', !state.isMuted);
  dom.iconSoundOn.classList.toggle('is-hidden', state.isMuted);
  dom.btnSoundLabel.textContent = t(state.lang, state.isMuted ? 'unmute' : 'mute');
  dom.btnSound.classList.toggle('is-active', !state.isMuted);
  dom.btnSound.setAttribute('aria-pressed', String(!state.isMuted));

  dom.iconPause.classList.toggle('is-hidden', !state.isPlaying);
  dom.iconPlay.classList.toggle('is-hidden', state.isPlaying);
  dom.btnPlayPauseLabel.textContent = t(state.lang, state.isPlaying ? 'pause' : 'play');
  dom.btnPlayPause.setAttribute('aria-pressed', String(state.isPlaying));

  dom.btnCc.classList.toggle('is-active', state.subtitlesEnabled);
  dom.btnCc.setAttribute('aria-pressed', String(state.subtitlesEnabled));
}

function renderRecognizedArtwork(artwork) {
  dom.recognizedTitle.textContent = localizedText(artwork.title, state.lang);
  dom.recognizedRoom.textContent = localizedText(artwork.room, state.lang);
  dom.recognizedBanner.classList.remove('is-hidden');
}

function populateInfoSheet(artwork) {
  if (!artwork) return;
  dom.infoSheetRoom.textContent = localizedText(artwork.room, state.lang);
  dom.infoSheetTitle.textContent = localizedText(artwork.title, state.lang);
  const medium = localizedText(artwork.medium, state.lang);
  dom.infoSheetMeta.textContent = [artwork.author, artwork.year, medium].filter(Boolean).join(' · ');
  dom.infoSheetDesc.textContent = localizedText(artwork.description, state.lang);
  dom.infoSheetCredits.textContent = localizedText(artwork.credits, state.lang);
}

async function loadArtworkSubtitles(artwork) {
  const vttPath = artwork?.subtitles?.[state.lang] || artwork?.subtitles?.es || artwork?.subtitles?.en;
  if (vttPath) {
    await subtitleManager.loadTrack(resolveRootAsset(vttPath));
  } else {
    subtitleManager.hide();
  }
}

/* ---------- Videoguide Fullscreen Overlay (Playback Mode 2) ---------- */
async function openVideoguideOverlay(artwork) {
  state.currentArtwork = artwork;
  dom.scanGuide.classList.add('is-hidden');
  dom.recognizedBanner.classList.add('is-hidden');
  dom.hudDock.classList.add('is-hidden');
  dom.hudStatusDot.classList.add('is-locked');

  dom.vgTitle.textContent = localizedText(artwork.title, state.lang);
  dom.vgRoom.textContent = localizedText(artwork.room, state.lang);
  dom.vgVideo.pause();
  dom.vgVideo.innerHTML = '';
  dom.vgVideo.poster = resolveRootAsset(artwork.targetImage);
  dom.vgVideo.src = resolveRootAsset(artwork.video);
  dom.vgVideo.loop = artwork.playback?.loop === true;

  if (artwork.subtitles?.es) {
    const tr = document.createElement('track');
    tr.kind = 'subtitles';
    tr.label = 'Español';
    tr.srclang = 'es';
    tr.src = resolveRootAsset(artwork.subtitles.es);
    if (state.lang === 'es') tr.default = true;
    dom.vgVideo.appendChild(tr);
  }
  if (artwork.subtitles?.en) {
    const tr = document.createElement('track');
    tr.kind = 'subtitles';
    tr.label = 'English';
    tr.srclang = 'en';
    tr.src = resolveRootAsset(artwork.subtitles.en);
    if (state.lang === 'en') tr.default = true;
    dom.vgVideo.appendChild(tr);
  }

  dom.vgOverlay.classList.remove('is-hidden');

  // Try playing with sound if user already unlocked; otherwise fall back to muted autoplay cleanly
  dom.vgVideo.muted = !state.arEngine?.userWantsSound;
  dom.vgSoundBtn.classList.toggle('is-hidden', !dom.vgVideo.muted);

  try {
    await dom.vgVideo.play();
  } catch {
    dom.vgVideo.muted = true;
    dom.vgSoundBtn.classList.remove('is-hidden');
    try {
      await dom.vgVideo.play();
    } catch {
      // User can tap native video play button
    }
  }
}

function closeVideoguideOverlay() {
  dom.vgVideo.pause();
  dom.vgVideo.removeAttribute('src');
  dom.vgVideo.load();
  dom.vgOverlay.classList.add('is-hidden');
  dom.vgSoundBtn.classList.add('is-hidden');
  dom.hudStatusDot.classList.remove('is-locked');
  state.currentArtwork = null;
  if (state.arEngine?.isRunning) {
    dom.scanGuide.classList.remove('is-hidden');
    state.arEngine.resumeFromVideoguide();
  }
}

function showError(titleKey, msgKey, hintKey) {
  dom.arLoading.classList.add('is-hidden');
  dom.errorTitle.textContent = t(state.lang, titleKey);
  dom.errorMessage.textContent = t(state.lang, msgKey);
  dom.errorHint.textContent = t(state.lang, hintKey);
  dom.errorModal.classList.remove('is-hidden');
}

function hideError() {
  dom.errorModal.classList.add('is-hidden');
}

function classifyAndShowArError(err) {
  const name = err?.name || '';
  const code = err?.code || '';

  if (code === 'INSECURE_CONTEXT') {
    showError('errHttpsTitle', 'errHttpsMsg', 'errHttpsHint');
    return;
  }
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    showError('errPermissionTitle', 'errPermissionMsg', 'errPermissionHint');
    return;
  }
  if (
    code === 'NO_CAMERA_API' ||
    name === 'NotFoundError' ||
    name === 'DevicesNotFoundError' ||
    name === 'NotReadableError' ||
    name === 'OverconstrainedError'
  ) {
    showError('errNoCameraTitle', 'errNoCameraMsg', 'errNoCameraHint');
    return;
  }
  showError('errTrackingTitle', 'errTrackingMsg', 'errTrackingHint');
}

async function startARExperience() {
  if (!state.catalog || !state.artworks.length) return;
  hideError();

  dom.welcomeScreen.classList.add('is-hidden');
  dom.arHud.classList.remove('is-hidden');
  dom.arLoading.classList.remove('is-hidden');
  dom.scanGuide.classList.add('is-hidden');
  dom.recognizedBanner.classList.add('is-hidden');
  dom.hudDock.classList.add('is-hidden');
  dom.tapToPlayBtn.classList.add('is-hidden');

  if (state.arEngine) {
    state.arEngine.stop();
  }

  state.arEngine = new AREngine({
    container: dom.arStage,
    catalog: state.catalog,
    artworks: state.artworks,
    playbackModeOverride: state.playbackMode,
    callbacks: {
      onVideoguideTrigger: (artwork) => {
        openVideoguideOverlay(artwork);
      },
      onTargetFound: (artwork, { muted }) => {
        state.currentArtwork = artwork;
        state.isMuted = muted;

        dom.hudStatusDot.classList.add('is-locked');
        dom.scanGuide.classList.add('is-hidden');
        dom.tapToPlayBtn.classList.add('is-hidden');
        dom.hudDock.classList.remove('is-hidden');
        dom.btnSound.classList.toggle('is-pulse', muted);

        renderRecognizedArtwork(artwork);
        updatePlaybackControls();
        loadArtworkSubtitles(artwork);
      },
      onTargetLost: () => {
        state.currentArtwork = null;
        state.isPlaying = false;

        dom.hudStatusDot.classList.remove('is-locked');
        dom.recognizedBanner.classList.add('is-hidden');
        dom.tapToPlayBtn.classList.add('is-hidden');
        dom.hudDock.classList.add('is-hidden');
        dom.scanGuide.classList.remove('is-hidden');
        subtitleManager.hide();
      },
      onPlaybackStateChange: ({ playing, muted }) => {
        state.isPlaying = playing;
        state.isMuted = muted;
        dom.tapToPlayBtn.classList.add('is-hidden');
        dom.btnSound.classList.toggle('is-pulse', muted && playing);
        updatePlaybackControls();
      },
      onAutoplayMuted: () => {
        state.isMuted = true;
        dom.btnSound.classList.add('is-pulse');
        updatePlaybackControls();
      },
      onPlaybackBlocked: () => {
        state.isPlaying = false;
        dom.tapToPlayBtn.classList.remove('is-hidden');
        updatePlaybackControls();
      },
      onTimeUpdate: (currentTime) => {
        subtitleManager.update(currentTime);
      },
    },
  });

  try {
    await state.arEngine.start();
    dom.arLoading.classList.add('is-hidden');
    dom.scanGuide.classList.remove('is-hidden');
  } catch (err) {
    console.error('[Mundo Mágico AR] Startup error:', err);
    stopARExperience(false);
    classifyAndShowArError(err);
  }
}

function stopARExperience(showWelcome = true) {
  if (!dom.vgOverlay.classList.contains('is-hidden')) {
    dom.vgVideo.pause();
    dom.vgVideo.removeAttribute('src');
    dom.vgVideo.load();
    dom.vgOverlay.classList.add('is-hidden');
  }

  if (state.arEngine) {
    state.arEngine.stop();
    state.arEngine = null;
  }
  state.currentArtwork = null;
  state.isPlaying = false;
  subtitleManager.hide();

  dom.hudStatusDot.classList.remove('is-locked');
  dom.arHud.classList.add('is-hidden');
  dom.arLoading.classList.add('is-hidden');
  dom.scanGuide.classList.add('is-hidden');
  dom.recognizedBanner.classList.add('is-hidden');
  dom.hudDock.classList.add('is-hidden');
  dom.tapToPlayBtn.classList.add('is-hidden');
  dom.infoSheet.classList.add('is-hidden');

  if (showWelcome) {
    dom.welcomeScreen.classList.remove('is-hidden');
  }
}

async function switchCollection(collectionId) {
  dom.btnStartAr.disabled = true;
  dom.catalogSummary.classList.remove('is-ready');
  dom.catalogSummaryText.textContent = t(state.lang, 'loadingCatalog');

  try {
    const loaded = await loadCatalog(collectionId);
    state.catalog = loaded.catalog;
    state.collectionId = loaded.collectionId;
    state.registry = loaded.registry || state.registry;
    state.isStudioPreview = loaded.isStudioPreview;
    state.artworks = getActiveArtworks(state.catalog, state.isStudioPreview);

    const urlMode = new URLSearchParams(window.location.search).get('playback');
    const defaultMode = urlMode || state.catalog.collection?.defaultPlaybackMode || 'ar';
    setPlaybackMode(defaultMode);

    accessibleGallery.setArtworks(state.artworks);
    accessibleGallery.setLanguage(state.lang);

    populateCollectionSelector();
    updateCollectionBranding();
    updateCatalogBadge();
    dom.btnStartAr.disabled = state.artworks.length === 0;
  } catch (err) {
    console.error('[Mundo Mágico AR] Catalog error:', err);
    showError('errCatalogTitle', 'errCatalogMsg', 'errCatalogHint');
  }
}

function wireEvents() {
  dom.langBtns.forEach((btn) => {
    btn.addEventListener('click', () => setLanguage(btn.dataset.lang));
  });
  dom.hudLangToggle.addEventListener('click', () => {
    setLanguage(state.lang === 'es' ? 'en' : 'es');
  });

  dom.collectionSelect?.addEventListener('change', (e) => {
    const nextId = e.target.value;
    const url = new URL(window.location.href);
    url.searchParams.set('collection', nextId);
    url.searchParams.delete('preview');
    window.history.replaceState({}, '', url);
    switchCollection(nextId);
  });

  dom.modeBtns.forEach((btn) => {
    btn.addEventListener('click', () => setPlaybackMode(btn.dataset.playbackMode));
  });

  dom.hudModeToggle?.addEventListener('click', () => {
    const next = state.playbackMode === 'ar' ? 'videoguide' : 'ar';
    setPlaybackMode(next);
  });

  dom.btnStartAr.addEventListener('click', () => startARExperience());
  dom.hudExitBtn.addEventListener('click', () => stopARExperience(true));

  // Videoguide controls
  dom.vgCloseBtn?.addEventListener('click', () => closeVideoguideOverlay());
  dom.vgSoundBtn?.addEventListener('click', () => {
    dom.vgVideo.muted = false;
    if (state.arEngine) state.arEngine.userWantsSound = true;
    dom.vgSoundBtn.classList.add('is-hidden');
    dom.vgVideo.play().catch(() => {});
  });
  dom.vgInfoBtn?.addEventListener('click', () => {
    if (!state.currentArtwork) return;
    populateInfoSheet(state.currentArtwork);
    dom.infoSheet.classList.remove('is-hidden');
  });

  // AR Dock controls
  dom.btnSound.addEventListener('click', async () => {
    if (!state.arEngine) return;
    const isNowMuted = await state.arEngine.toggleMute();
    state.isMuted = isNowMuted;
    dom.btnSound.classList.remove('is-pulse');
    updatePlaybackControls();
  });

  dom.btnPlayPause.addEventListener('click', () => {
    if (!state.arEngine) return;
    state.arEngine.togglePlayPause();
  });

  dom.tapToPlayBtn.addEventListener('click', async () => {
    if (!state.arEngine) return;
    await state.arEngine.playActive();
  });

  dom.btnCc.addEventListener('click', () => {
    state.subtitlesEnabled = !state.subtitlesEnabled;
    subtitleManager.setEnabled(state.subtitlesEnabled);
    updatePlaybackControls();
  });

  dom.btnInfo.addEventListener('click', () => {
    if (!state.currentArtwork) return;
    populateInfoSheet(state.currentArtwork);
    dom.infoSheet.classList.remove('is-hidden');
  });

  document.querySelectorAll('[data-close-sheet="info"]').forEach((el) => {
    el.addEventListener('click', () => dom.infoSheet.classList.add('is-hidden'));
  });

  dom.btnInfoAccessible.addEventListener('click', () => {
    const id = state.currentArtwork?.id || null;
    dom.infoSheet.classList.add('is-hidden');
    if (!dom.vgOverlay.classList.contains('is-hidden')) {
      dom.vgVideo.pause();
    }
    state.arEngine?.pauseActiveForBackground();
    accessibleGallery.open(id);
  });

  dom.btnOpenAccessible.addEventListener('click', () => {
    const queryObra = new URLSearchParams(window.location.search).get('obra');
    accessibleGallery.open(queryObra);
  });
  dom.hudAccessibleBtn.addEventListener('click', () => {
    state.arEngine?.pauseActiveForBackground();
    accessibleGallery.open(state.currentArtwork?.id || null);
  });
  document.querySelectorAll('[data-close-modal="accessible"]').forEach((el) => {
    el.addEventListener('click', () => accessibleGallery.close());
  });

  dom.errorRetryBtn.addEventListener('click', () => startARExperience());
  dom.errorAccessibleBtn.addEventListener('click', () => {
    hideError();
    dom.welcomeScreen.classList.remove('is-hidden');
    accessibleGallery.open();
  });
  dom.errorBackBtn.addEventListener('click', () => {
    hideError();
    dom.welcomeScreen.classList.remove('is-hidden');
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      state.arEngine?.pauseActiveForBackground();
      if (!dom.vgOverlay.classList.contains('is-hidden')) {
        dom.vgVideo.pause();
      }
    }
  });
  window.addEventListener('pagehide', () => {
    state.arEngine?.stop();
  });
}

async function init() {
  setLanguage(state.lang);
  wireEvents();
  await switchCollection(null);

  const params = new URLSearchParams(window.location.search);
  if (params.get('mode') === 'accessible') {
    accessibleGallery.open(params.get('obra'));
  }
}

init();
