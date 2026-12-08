/**
 * Mundo Mágico AR — Viewer Application Controller
 * Coordinates catalog loading, bilingual i18n, AR Engine, subtitles, HUD, and error recovery.
 */

import { loadCatalog, getActiveArtworks, resolveRootAsset } from './catalog.js';
import { detectInitialLanguage, applyStaticTranslations, localizedText, t } from './i18n.js';
import { AREngine } from './ar-engine.js';
import { SubtitleManager } from './subtitles.js';
import { AccessibleGallery } from './accessibility.js';

const dom = {
  arStage: document.getElementById('ar-stage'),
  welcomeScreen: document.getElementById('welcome-screen'),
  catalogSummary: document.getElementById('catalog-summary'),
  catalogSummaryText: document.getElementById('catalog-summary-text'),
  btnStartAr: document.getElementById('btn-start-ar'),
  btnOpenAccessible: document.getElementById('btn-open-accessible'),
  langBtns: document.querySelectorAll('.lang-btn'),

  arHud: document.getElementById('ar-hud'),
  hudStatusDot: document.getElementById('hud-status-dot'),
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
  catalog: null,
  artworks: [],
  isStudioPreview: false,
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

  updateCatalogBadge();
  updatePlaybackControls();
  accessibleGallery.setLanguage(state.lang);

  if (state.currentArtwork) {
    renderRecognizedArtwork(state.currentArtwork);
    loadArtworkSubtitles(state.currentArtwork);
    if (!dom.infoSheet.classList.contains('is-hidden')) {
      populateInfoSheet(state.currentArtwork);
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
  // Sound button
  dom.iconSoundOff.classList.toggle('is-hidden', !state.isMuted);
  dom.iconSoundOn.classList.toggle('is-hidden', state.isMuted);
  dom.btnSoundLabel.textContent = t(state.lang, state.isMuted ? 'unmute' : 'mute');
  dom.btnSound.classList.toggle('is-active', !state.isMuted);
  dom.btnSound.setAttribute('aria-pressed', String(!state.isMuted));

  // Play/Pause button
  dom.iconPause.classList.toggle('is-hidden', !state.isPlaying);
  dom.iconPlay.classList.toggle('is-hidden', state.isPlaying);
  dom.btnPlayPauseLabel.textContent = t(state.lang, state.isPlaying ? 'pause' : 'play');
  dom.btnPlayPause.setAttribute('aria-pressed', String(state.isPlaying));

  // Subtitles toggle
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
    callbacks: {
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

function wireEvents() {
  // Language controls
  dom.langBtns.forEach((btn) => {
    btn.addEventListener('click', () => setLanguage(btn.dataset.lang));
  });
  dom.hudLangToggle.addEventListener('click', () => {
    setLanguage(state.lang === 'es' ? 'en' : 'es');
  });

  // Start & Exit AR
  dom.btnStartAr.addEventListener('click', () => startARExperience());
  dom.hudExitBtn.addEventListener('click', () => stopARExperience(true));

  // Playback & HUD controls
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

  // Curatorial Info Sheet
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
    state.arEngine?.pauseActiveForBackground();
    accessibleGallery.open(id);
  });

  // Accessible Mode Modal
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

  // Error modal actions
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

  // Pause video when switching apps / locking phone; clean up camera on page unload
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      state.arEngine?.pauseActiveForBackground();
    }
  });
  window.addEventListener('pagehide', () => {
    state.arEngine?.stop();
  });
}

async function init() {
  setLanguage(state.lang);
  wireEvents();

  try {
    const { catalog, isStudioPreview } = await loadCatalog();
    state.catalog = catalog;
    state.isStudioPreview = isStudioPreview;
    state.artworks = getActiveArtworks(catalog, isStudioPreview);

    accessibleGallery.setArtworks(state.artworks);
    accessibleGallery.setLanguage(state.lang);

    updateCatalogBadge();
    dom.btnStartAr.disabled = state.artworks.length === 0;

    // Deep link ?mode=accessible opens the accessible gallery immediately
    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') === 'accessible') {
      accessibleGallery.open(params.get('obra'));
    }
  } catch (err) {
    console.error('[Mundo Mágico AR] Catalog error:', err);
    showError('errCatalogTitle', 'errCatalogMsg', 'errCatalogHint');
  }
}

init();
