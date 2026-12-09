/**
 * Mundo Mágico AR — Ultra-Minimalist Universal Scanner & Visitor Controller
 * Flow: Comenzar -> Apunta hacia la imagen (o QR) -> Auto-play decoupled with sound -> Close (✕) or End -> Scanner.
 */

import { loadCatalog, getActiveArtworks, matchArtworkFromTrigger } from './catalog.js';
import { AREngine } from './ar-engine.js';

const dom = {
  arStage: document.getElementById('ar-stage'),
  vgOverlay: document.getElementById('videoguide-overlay'),
  audioAmbient: document.getElementById('audio-ambient'),
  sharedVideo: document.getElementById('shared-video'),

  welcomeScreen: document.getElementById('welcome-screen'),
  collectionSubtitle: document.getElementById('collection-subtitle'),
  btnStart: document.getElementById('btn-start'),
  welcomeStatus: document.getElementById('welcome-status'),

  arLoading: document.getElementById('ar-loading'),
  scanGuide: document.getElementById('scan-guide'),

  btnClosePlayback: document.getElementById('btn-close-playback'),
  btnEnableSound: document.getElementById('btn-enable-sound'),
  btnTapPlay: document.getElementById('btn-tap-play'),

  errorScreen: document.getElementById('error-screen'),
  errorTitle: document.getElementById('error-title'),
  errorMessage: document.getElementById('error-message'),
  btnErrorRetry: document.getElementById('btn-error-retry'),
};

const state = {
  catalog: null,
  artworks: [],
  playbackOverride: null,
  pendingTriggerArtwork: null,
  pendingTriggerKey: '',
  arEngine: null,
};

function showError(title, message) {
  dom.arLoading.classList.add('is-hidden');
  dom.scanGuide.classList.add('is-hidden');
  dom.errorTitle.textContent = title;
  dom.errorMessage.textContent = message;
  dom.errorScreen.classList.remove('is-hidden');
}

function hideError() {
  dom.errorScreen.classList.add('is-hidden');
}

function showCameraError(err) {
  const code = err?.code || '';
  const name = err?.name || '';

  if (code === 'INSECURE_CONTEXT') {
    showError('Conexión segura requerida', 'Abre esta experiencia mediante HTTPS para activar la cámara.');
    return;
  }
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    showError('Permiso de cámara requerido', 'Permite el acceso a la cámara en tu navegador y toca Reintentar.');
    return;
  }
  showError('Cámara no disponible', 'Verifica que ninguna otra aplicación esté usando la cámara e intenta nuevamente.');
}

async function activateCameraScanner() {
  if (!state.arEngine || state.arEngine.isRunning) return;
  dom.arLoading.classList.remove('is-hidden');
  dom.scanGuide.classList.add('is-hidden');
  try {
    await state.arEngine.start();
    dom.arLoading.classList.add('is-hidden');
    if (!state.arEngine.activeSession) {
      dom.scanGuide.classList.remove('is-hidden');
    }
  } catch (err) {
    console.error('[Mundo Mágico AR] Camera/AR error:', err);
    state.arEngine?.stop();
    state.arEngine = null;
    showCameraError(err);
  }
}

async function startExperience() {
  if (!state.catalog || !state.artworks.length) return;
  hideError();

  dom.welcomeScreen.classList.add('is-hidden');
  dom.scanGuide.classList.add('is-hidden');

  if (state.arEngine) {
    state.arEngine.stop();
  }

  state.arEngine = new AREngine({
    container: dom.arStage,
    sharedVideo: dom.sharedVideo,
    catalog: state.catalog,
    artworks: state.artworks,
    playbackModeOverride: state.playbackOverride,
    callbacks: {
      onPlaybackStart: (_artwork, mode, meta = {}) => {
        dom.arLoading.classList.add('is-hidden');
        dom.scanGuide.classList.add('is-hidden');
        dom.btnClosePlayback.classList.remove('is-hidden');
        dom.btnEnableSound.classList.add('is-hidden');
        dom.btnTapPlay.classList.add('is-hidden');

        if (mode === 'videoguide') {
          dom.vgOverlay.classList.remove('is-hidden');
          dom.vgOverlay.classList.toggle('is-audio-only', Boolean(meta.audioOnly));
          dom.audioAmbient?.classList.toggle('is-hidden', !meta.audioOnly);
        } else {
          dom.vgOverlay.classList.add('is-hidden');
          dom.vgOverlay.classList.remove('is-audio-only');
          dom.audioAmbient?.classList.add('is-hidden');
        }
      },
      onPlaying: ({ muted }) => {
        dom.btnTapPlay.classList.add('is-hidden');
        dom.btnEnableSound.classList.toggle('is-hidden', !muted);
      },
      onSoundRequired: () => {
        dom.btnTapPlay.classList.add('is-hidden');
        dom.btnEnableSound.classList.remove('is-hidden');
      },
      onPlayTapRequired: () => {
        dom.btnEnableSound.classList.add('is-hidden');
        dom.btnTapPlay.classList.remove('is-hidden');
      },
      onPlaybackStop: () => {
        dom.vgOverlay.classList.add('is-hidden');
        dom.vgOverlay.classList.remove('is-audio-only');
        dom.audioAmbient?.classList.add('is-hidden');
        dom.btnClosePlayback.classList.add('is-hidden');
        dom.btnEnableSound.classList.add('is-hidden');
        dom.btnTapPlay.classList.add('is-hidden');

        if (state.arEngine) {
          if (state.arEngine.isRunning) {
            dom.scanGuide.classList.remove('is-hidden');
          } else {
            // Arrived via direct QR deep-link -> start universal camera scanner immediately upon close/end
            activateCameraScanner();
          }
        }
      },
    },
  });

  // If visitor opened a station directly via a QR code URL (?obra= / ?station= / ?target=),
  // play the station directly inside this user tap so unmuted sound works immediately with zero CV overhead.
  if (state.pendingTriggerArtwork) {
    state.arEngine.unlockAudioContextOnly();
    const artwork = state.pendingTriggerArtwork;
    const key = state.pendingTriggerKey;
    state.pendingTriggerArtwork = null;
    state.pendingTriggerKey = '';

    try {
      const cleanUrl = new URL(window.location.href);
      ['obra', 'station', 'estacion', 'artwork', 'target', 'index'].forEach((k) => cleanUrl.searchParams.delete(k));
      window.history.replaceState({}, '', cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
    } catch {
      // ignore history API restriction
    }

    await state.arEngine.triggerDirectArtwork(artwork, key);
    return;
  }

  // Unlock unmuted audio & shared video element synchronously inside this user tap
  state.arEngine.unlockMediaFromGesture();

  await activateCameraScanner();
}

function wireEvents() {
  dom.btnStart.addEventListener('click', () => startExperience());
  dom.btnErrorRetry.addEventListener('click', () => startExperience());

  dom.btnClosePlayback.addEventListener('click', () => {
    state.arEngine?.closeActivePlayback(false);
  });

  dom.btnEnableSound.addEventListener('click', () => {
    state.arEngine?.enableSoundFromTap();
  });

  dom.btnTapPlay.addEventListener('click', () => {
    state.arEngine?.playFromTap();
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      state.arEngine?.resumeCameraIfNeeded();
    }
  });

  window.addEventListener('pagehide', () => {
    state.arEngine?.stop();
  });
}

async function init() {
  wireEvents();

  const params = new URLSearchParams(window.location.search);
  const urlMode = params.get('playback');
  if (urlMode === 'ar' || urlMode === 'videoguide' || urlMode === 'independent') {
    state.playbackOverride = urlMode === 'independent' ? 'videoguide' : urlMode;
  }

  try {
    const loaded = await loadCatalog(null);
    state.catalog = loaded.catalog;
    state.artworks = getActiveArtworks(state.catalog, loaded.isStudioPreview);

    // Check for QR deep-link trigger in URL (?obra=, ?station=, ?estacion=, ?target=)
    const hasTriggerParam = ['obra', 'station', 'estacion', 'artwork', 'target', 'index'].some((k) =>
      params.has(k)
    );
    if (hasTriggerParam) {
      const matched = matchArtworkFromTrigger(window.location.href, state.artworks);
      if (matched) {
        state.pendingTriggerArtwork = matched;
        state.pendingTriggerKey = window.location.href.toLowerCase();
      }
    }

    const colName =
      state.catalog.collection?.name?.es ||
      state.catalog.collection?.name ||
      state.catalog.project?.name ||
      'La Aldea Mágica — Videoguía';
    dom.collectionSubtitle.textContent = typeof colName === 'string' ? colName : colName.es || 'La Aldea Mágica — Videoguía';
    dom.welcomeStatus.textContent = '';
    dom.btnStart.disabled = state.artworks.length === 0;
  } catch (err) {
    console.error('[Mundo Mágico AR] Catalog load error:', err);
    dom.welcomeStatus.textContent = 'No se pudo cargar la experiencia.';
  }
}

init();
