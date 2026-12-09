/**
 * Universal Trigger & WebAR Engine — Mundo Mágico AR
 *
 * Core architecture:
 * - Trigger-only decoupled playback (default for La Aldea Mágica & all QR triggers):
 *   Once an image marker or QR code is recognized, detection locks immediately,
 *   visual recognition (MindAR CV + QR scanner + WebGL render) is suspended to save
 *   battery and resources, and media plays fixed, centered, aspect-preserved with sound
 *   regardless of phone movement or orientation changes until natural end or Close (✕).
 * - Universal scanner: supports both MindAR image targets AND in-camera QR codes
 *   (native BarcodeDetector on Android Chrome + MIT paulmillr/qr decoder on iOS Safari)
 *   plus direct QR URL deep-links (?obra= / ?station= / ?target=).
 * - Spatial 3D tracking ('ar' mode): preserved intact for artworks explicitly configured
 *   in AR Studio with dual-layer stabilization (MindAR One Euro + Three.js damped pose).
 */

import * as THREE from 'three';
import { MindARThree } from 'mindar-image-three';
import decodeQR from 'qr-decode';
import {
  resolveRootAsset,
  resolvePlaybackMode,
  matchArtworkFromTrigger,
  isAudioOnlyArtwork,
} from './catalog.js';

// 44-byte silent WAV (zero network requests) used to unlock unmuted media playback on user tap
const SILENT_UNLOCK_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

const CLOSE_COOLDOWN_MS = 4500;
const QR_SCAN_INTERVAL_MS = 280;
const QR_MAX_SCAN_DIM = 480;
const POS_DEADZONE = 0.003;
const ROT_DEADZONE_RAD = 0.006;
const SMOOTH_ALPHA = 0.16;

export class AREngine {
  constructor({ container, sharedVideo, catalog, artworks, playbackModeOverride = null, callbacks = {} }) {
    this.container = container;
    this.sharedVideo = sharedVideo;
    this.catalog = catalog;
    this.artworks = artworks;
    this.playbackModeOverride = playbackModeOverride;
    this.callbacks = callbacks;

    this.mindarThree = null;
    this.renderer = null;
    this.scene = null;
    this.camera = null;

    this.isRunning = false;
    this.isDetectionLocked = false;
    this.scannerSuspended = false;
    this._cvLoopExited = true;
    this._resumePending = false;
    this._resumeFallbackTimer = null;
    this._resizeTimer = null;

    this.audioUnlocked = false;
    this.audioCtx = null;

    // Universal QR scanner state (Android BarcodeDetector + iOS Safari paulmillr/qr fallback)
    this._barcodeDetector = null;
    this._qrCanvas = null;
    this._qrCtx = null;
    this._qrTimer = null;
    this._qrBusy = false;

    // Stabilized Three.js scene group & reusable texture (used only when an artwork is in 'ar' mode)
    this.stabilizedGroup = null;
    this.videoTexture = null;
    this.activeMesh = null;
    this.activeGeometry = null;
    this.activeMaterial = null;

    // Reusable math temporaries (zero per-frame GC churn)
    this._tmpPos = new THREE.Vector3();
    this._tmpQuat = new THREE.Quaternion();
    this._tmpScale = new THREE.Vector3();

    // Active playback session & anti-retrigger cooldown
    this.activeSession = null; // { artwork, anchor, mode, triggerType, triggerKey, audioOnly, hasSnapped, currentlyTracked }
    this.recentlyClosed = null; // { artworkId, triggerKey, closedAt, waitingForLoss }
    this.anchors = new Map();

    this._onVideoEnded = () => {
      if (this.activeSession) {
        this.closeActivePlayback(true);
      }
    };
    this._onOrientationOrResize = () => {
      // Never interrupt decoupled playback on orientation changes; only refresh scanner canvas when scanning
      if (!this.isRunning || this.scannerSuspended || !this.mindarThree) return;
      clearTimeout(this._resizeTimer);
      this._resizeTimer = setTimeout(() => {
        if (this.isRunning && !this.scannerSuspended && this.mindarThree) {
          try {
            this.mindarThree.resize();
          } catch {
            // ignore transient resize error
          }
        }
      }, 120);
    };

    this.sharedVideo.addEventListener('ended', this._onVideoEnded);
    window.addEventListener('orientationchange', this._onOrientationOrResize);
    window.addEventListener('resize', this._onOrientationOrResize);
  }

  /**
   * Unlocks Web Audio + the single shared <video> element inside the initial 'Comenzar' click gesture.
   */
  unlockMediaFromGesture() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.audioCtx = this.audioCtx || new AudioCtx();
        if (this.audioCtx.state === 'suspended') {
          this.audioCtx.resume().catch(() => {});
        }
      }
    } catch {
      // ignore AudioContext restriction
    }

    const v = this.sharedVideo;
    v.playsInline = true;
    v.setAttribute('playsinline', '');
    v.setAttribute('webkit-playsinline', '');
    v.muted = false;
    v.volume = 1;
    v.src = SILENT_UNLOCK_URI;

    const p = v.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        this.audioUnlocked = true;
        if (!this.activeSession) v.pause();
      }).catch(() => {
        if (!this.activeSession) v.pause();
      });
    }
  }

  unlockAudioContextOnly() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.audioCtx = this.audioCtx || new AudioCtx();
        if (this.audioCtx.state === 'suspended') {
          this.audioCtx.resume().catch(() => {});
        }
      }
    } catch {
      // ignore AudioContext restriction
    }
  }

  async _initQrDetector() {
    this._barcodeDetector = null;
    if (typeof window.BarcodeDetector === 'function') {
      try {
        const supported = await window.BarcodeDetector.getSupportedFormats();
        if (Array.isArray(supported) && supported.includes('qr_code')) {
          this._barcodeDetector = new window.BarcodeDetector({ formats: ['qr_code'] });
        }
      } catch {
        this._barcodeDetector = null;
      }
    }

    if (!this._qrCanvas) {
      this._qrCanvas = document.createElement('canvas');
      this._qrCtx = this._qrCanvas.getContext('2d', { willReadFrequently: true });
    }
  }

  async start() {
    if (this.isRunning) return;

    if (!window.isSecureContext) {
      const err = new Error('HTTPS required');
      err.code = 'INSECURE_CONTEXT';
      throw err;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const err = new Error('MediaDevices unavailable');
      err.code = 'NO_CAMERA_API';
      throw err;
    }

    this.container.innerHTML = '';

    const tracking = this.catalog.tracking || {};
    const mindUrl = resolveRootAsset(tracking.mindFile);

    this.mindarThree = new MindARThree({
      container: this.container,
      imageTargetSrc: mindUrl,
      maxTrack: 1,
      filterMinCF: tracking.filterMinCF ?? 0.0001,
      filterBeta: tracking.filterBeta ?? 0.001,
      warmupTolerance: tracking.warmupTolerance ?? 5,
      missTolerance: tracking.missTolerance ?? 15,
      uiLoading: 'no',
      uiScanning: 'no',
      uiError: 'no',
    });

    const { renderer, scene, camera } = this.mindarThree;
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    this.stabilizedGroup = new THREE.Group();
    this.stabilizedGroup.visible = false;
    scene.add(this.stabilizedGroup);

    this.videoTexture = new THREE.VideoTexture(this.sharedVideo);
    this.videoTexture.colorSpace = THREE.SRGBColorSpace;
    this.videoTexture.minFilter = THREE.LinearFilter;
    this.videoTexture.magFilter = THREE.LinearFilter;
    this.videoTexture.generateMipmaps = false;

    for (const artwork of this.artworks) {
      this._registerAnchor(artwork);
    }

    await this._initQrDetector();
    await this.mindarThree.start();

    // Wrap controller.onUpdate so suspended CV frames never fire stale events and resume never duplicates loops
    const ctrl = this.mindarThree.controller;
    if (ctrl) {
      const origOnUpdate = ctrl.onUpdate;
      ctrl.onUpdate = (event) => {
        if (this.scannerSuspended) {
          if (event?.type === 'processDone') {
            this._cvLoopExited = true;
            if (this._resumePending && this.isRunning && !this.activeSession) {
              this._startCvLoopNow();
            }
          }
          return;
        }
        if (origOnUpdate) origOnUpdate(event);
      };
    }

    this.isRunning = true;
    this.scannerSuspended = false;
    this._cvLoopExited = false;

    // Keep WebGL idle (0 GPU fps) until an 'ar' spatial session actually activates
    try {
      renderer.setAnimationLoop(null);
      renderer.clear();
    } catch {
      // ignore
    }

    this._startQrLoop();
  }

  /**
   * Triggers a station directly from a QR deep-link URL (?obra= / ?station= / ?target=)
   * using the exact same decoupled playback behavior without waiting for camera CV.
   */
  async triggerDirectArtwork(artwork, triggerKey = '') {
    if (!artwork || this.isDetectionLocked || this.activeSession) return;
    await this._triggerArtwork(artwork, {
      triggerType: 'qr',
      triggerKey: String(triggerKey || artwork.id).trim().toLowerCase(),
      anchor: null,
    });
  }

  _registerAnchor(artwork) {
    const anchor = this.mindarThree.addAnchor(artwork.targetIndex);
    this.anchors.set(artwork.id, anchor);

    anchor.onTargetFound = () => {
      this._handleTargetFound(artwork, anchor);
    };

    anchor.onTargetLost = () => {
      this._handleTargetLost(artwork);
    };
  }

  _startQrLoop() {
    this._stopQrLoop();
    if (!this.isRunning || this.scannerSuspended || this.isDetectionLocked || this.activeSession) return;

    const tick = async () => {
      if (!this.isRunning || this.scannerSuspended || this.isDetectionLocked || this.activeSession) {
        this._qrTimer = null;
        return;
      }
      await this._scanQrFrame();
      if (this.isRunning && !this.scannerSuspended && !this.isDetectionLocked && !this.activeSession) {
        this._qrTimer = setTimeout(tick, QR_SCAN_INTERVAL_MS);
      } else {
        this._qrTimer = null;
      }
    };

    this._qrTimer = setTimeout(tick, QR_SCAN_INTERVAL_MS);
  }

  _stopQrLoop() {
    if (this._qrTimer !== null) {
      clearTimeout(this._qrTimer);
      this._qrTimer = null;
    }
  }

  async _scanQrFrame() {
    if (this._qrBusy || this.scannerSuspended || this.isDetectionLocked || this.activeSession) return;
    const camVideo = this.mindarThree?.video;
    if (!camVideo || camVideo.readyState < 2 || !camVideo.videoWidth || !camVideo.videoHeight) return;

    this._qrBusy = true;
    try {
      let decodedText = null;

      if (this._barcodeDetector) {
        try {
          const codes = await this._barcodeDetector.detect(camVideo);
          if (codes && codes.length > 0 && codes[0].rawValue) {
            decodedText = codes[0].rawValue;
          }
        } catch {
          // fall back to JS decoder if native detector errors on a frame
          this._barcodeDetector = null;
        }
      }

      if (!decodedText && !this._barcodeDetector && this._qrCtx) {
        const vw = camVideo.videoWidth;
        const vh = camVideo.videoHeight;
        const scale = Math.min(1, QR_MAX_SCAN_DIM / Math.max(vw, vh));
        const sw = Math.max(1, Math.round(vw * scale));
        const sh = Math.max(1, Math.round(vh * scale));
        if (this._qrCanvas.width !== sw || this._qrCanvas.height !== sh) {
          this._qrCanvas.width = sw;
          this._qrCanvas.height = sh;
        }
        this._qrCtx.drawImage(camVideo, 0, 0, sw, sh);
        const imgData = this._qrCtx.getImageData(0, 0, sw, sh);
        try {
          decodedText = decodeQR({ width: sw, height: sh, data: imgData.data });
        } catch {
          // decodeQR throws when no QR code is present in the frame — expected on normal frames
          decodedText = null;
        }
      }

      if (decodedText && !this.isDetectionLocked && !this.activeSession) {
        const matched = matchArtworkFromTrigger(decodedText, this.artworks);
        if (matched) {
          await this._triggerArtwork(matched, {
            triggerType: 'qr',
            triggerKey: String(decodedText).trim().toLowerCase(),
            anchor: null,
          });
        }
      }
    } finally {
      this._qrBusy = false;
    }
  }

  _isInCooldown(artworkId, triggerKey = '') {
    if (!this.recentlyClosed) return false;
    const elapsed = Date.now() - this.recentlyClosed.closedAt;
    const sameArtwork = this.recentlyClosed.artworkId === artworkId;
    const sameKey = Boolean(triggerKey && this.recentlyClosed.triggerKey && this.recentlyClosed.triggerKey === triggerKey);

    if (!sameArtwork && !sameKey) {
      // Different marker scanned -> allow immediately (0ms delay)
      return false;
    }
    if (this.recentlyClosed.waitingForLoss || elapsed < CLOSE_COOLDOWN_MS) {
      return true;
    }
    this.recentlyClosed = null;
    return false;
  }

  _suspendScanner() {
    this.scannerSuspended = true;
    this._resumePending = false;
    clearTimeout(this._resumeFallbackTimer);
    this._resumeFallbackTimer = null;

    this._stopQrLoop();

    if (this.renderer) {
      try {
        this.renderer.setAnimationLoop(null);
      } catch {
        // ignore
      }
    }

    if (this.mindarThree?.controller) {
      try {
        if (this.mindarThree.controller.processingVideo) {
          this._cvLoopExited = false;
          this.mindarThree.controller.stopProcessVideo();
        }
      } catch {
        // ignore
      }
    }

    if (this.mindarThree?.anchors) {
      for (const a of this.mindarThree.anchors) {
        a.visible = false;
        if (a.group) a.group.visible = false;
      }
    }
  }

  _resumeScanner() {
    if (!this.isRunning || !this.mindarThree) return;

    this.scannerSuspended = false;

    if (this.mindarThree.anchors) {
      for (const a of this.mindarThree.anchors) {
        a.visible = false;
        if (a.group) a.group.visible = false;
      }
    }

    // Ensure camera video is active and adapted to current phone orientation
    try {
      const camVideo = this.mindarThree.video;
      if (camVideo && camVideo.paused && camVideo.srcObject) {
        camVideo.play().catch(() => {});
      }
      this.mindarThree.resize();
    } catch {
      // ignore
    }

    const ctrl = this.mindarThree.controller;
    if (ctrl && !ctrl.processingVideo && this._cvLoopExited) {
      this._startCvLoopNow();
    } else if (ctrl) {
      this._resumePending = true;
      clearTimeout(this._resumeFallbackTimer);
      this._resumeFallbackTimer = setTimeout(() => {
        if (this._resumePending && this.isRunning && !this.scannerSuspended && !this.activeSession) {
          this._startCvLoopNow();
        }
      }, 260);
    }

    this._startQrLoop();
  }

  _startCvLoopNow() {
    this._resumePending = false;
    clearTimeout(this._resumeFallbackTimer);
    this._resumeFallbackTimer = null;

    if (!this.isRunning || this.scannerSuspended || this.activeSession) return;
    const ctrl = this.mindarThree?.controller;
    const camVideo = this.mindarThree?.video;
    if (ctrl && camVideo && !ctrl.processingVideo) {
      this._cvLoopExited = false;
      ctrl.processVideo(camVideo);
    }
  }

  _buildMeshForArtwork(artwork) {
    this._disposeActiveMesh();

    const targetAspect = Number(artwork.aspectRatio) > 0 ? Number(artwork.aspectRatio) : 1;
    const videoAspect = Number(artwork.videoAspectRatio) > 0 ? Number(artwork.videoAspectRatio) : targetAspect;

    const targetHeight = 1 / targetAspect;
    let planeWidth = 1;
    let planeHeight = 1 / videoAspect;
    if (planeHeight > targetHeight * 1.12) {
      planeHeight = targetHeight;
      planeWidth = planeHeight * videoAspect;
    }

    this.activeGeometry = new THREE.PlaneGeometry(planeWidth, planeHeight);
    const opacity = artwork.transform?.opacity ?? 1;
    this.activeMaterial = new THREE.MeshBasicMaterial({
      map: this.videoTexture,
      transparent: opacity < 1,
      opacity,
      side: THREE.DoubleSide,
    });

    const mesh = new THREE.Mesh(this.activeGeometry, this.activeMaterial);
    const transform = artwork.transform || {};
    const pos = transform.position || { x: 0, y: 0, z: 0.005 };
    const rot = transform.rotation || { x: 0, y: 0, z: 0 };
    const scl = transform.scale || { x: 1, y: 1, z: 1 };

    mesh.position.set(Number(pos.x) || 0, Number(pos.y) || 0, Number(pos.z) || 0);
    mesh.rotation.set(
      THREE.MathUtils.degToRad(Number(rot.x) || 0),
      THREE.MathUtils.degToRad(Number(rot.y) || 0),
      THREE.MathUtils.degToRad(Number(rot.z) || 0)
    );
    mesh.scale.set(Number(scl.x) || 1, Number(scl.y) || 1, Number(scl.z) || 1);

    this.activeMesh = mesh;
    this.stabilizedGroup.add(mesh);
  }

  _disposeActiveMesh() {
    if (this.activeMesh) {
      this.stabilizedGroup?.remove(this.activeMesh);
      this.activeMesh = null;
    }
    if (this.activeGeometry) {
      this.activeGeometry.dispose();
      this.activeGeometry = null;
    }
    if (this.activeMaterial) {
      this.activeMaterial.dispose();
      this.activeMaterial = null;
    }
  }

  _updateStabilizedPose() {
    const session = this.activeSession;
    if (!session || session.mode !== 'ar' || !this.stabilizedGroup || !session.anchor) return;

    if (session.currentlyTracked && session.anchor.group.visible) {
      session.anchor.group.updateMatrixWorld(true);
      session.anchor.group.matrixWorld.decompose(this._tmpPos, this._tmpQuat, this._tmpScale);

      if (!session.hasSnapped) {
        this.stabilizedGroup.position.copy(this._tmpPos);
        this.stabilizedGroup.quaternion.copy(this._tmpQuat);
        this.stabilizedGroup.scale.copy(this._tmpScale);
        session.hasSnapped = true;
      } else {
        const posDist = this.stabilizedGroup.position.distanceTo(this._tmpPos);
        const rotAngle = this.stabilizedGroup.quaternion.angleTo(this._tmpQuat);

        if (posDist > POS_DEADZONE) {
          this.stabilizedGroup.position.lerp(this._tmpPos, SMOOTH_ALPHA);
        }
        if (rotAngle > ROT_DEADZONE_RAD) {
          this.stabilizedGroup.quaternion.slerp(this._tmpQuat, SMOOTH_ALPHA);
        }
        this.stabilizedGroup.scale.lerp(this._tmpScale, SMOOTH_ALPHA);
      }

      this.stabilizedGroup.visible = true;
    }
  }

  async _handleTargetFound(artwork, anchor) {
    // Spatial AR mode: if already playing this exact artwork, seamlessly update pose tracking
    if (this.activeSession) {
      if (this.activeSession.mode === 'ar' && this.activeSession.artwork.id === artwork.id) {
        this.activeSession.currentlyTracked = true;
      }
      return;
    }

    if (this.isDetectionLocked || this.scannerSuspended) return;

    await this._triggerArtwork(artwork, {
      triggerType: 'image',
      triggerKey: `img:${artwork.id}`,
      anchor,
    });
  }

  async _triggerArtwork(artwork, { triggerType = 'image', triggerKey = '', anchor = null } = {}) {
    if (this.isDetectionLocked || this.activeSession) return;
    if (this._isInCooldown(artwork.id, triggerKey)) return;

    // QR triggers always play in marker-independent mode; image triggers follow catalog/AR Studio mode
    const resolvedMode =
      triggerType === 'qr'
        ? 'videoguide'
        : resolvePlaybackMode(artwork, this.catalog, this.playbackModeOverride);
    const audioOnly = isAudioOnlyArtwork(artwork);
    const effectiveMode = audioOnly ? 'videoguide' : resolvedMode;

    // Lock new marker detections synchronously before any async work
    this.isDetectionLocked = true;

    this.activeSession = {
      artwork,
      anchor: effectiveMode === 'ar' ? anchor : null,
      mode: effectiveMode,
      triggerType,
      triggerKey,
      audioOnly,
      hasSnapped: false,
      currentlyTracked: effectiveMode === 'ar',
    };

    if (effectiveMode === 'ar' && this.stabilizedGroup && this.renderer) {
      // Spatial AR mode (configured in AR Studio): pause QR scanning, keep MindAR pose tracking active
      this._stopQrLoop();
      this._buildMeshForArtwork(artwork);
      this.stabilizedGroup.visible = false;
      this.renderer.setAnimationLoop(() => {
        this._updateStabilizedPose();
        this.renderer.render(this.scene, this.camera);
      });
    } else {
      // Trigger-only decoupled mode (default): suspend ALL visual recognition & WebGL rendering
      if (this.stabilizedGroup) {
        this.stabilizedGroup.visible = false;
      }
      this._suspendScanner();
    }

    // Load media lazily ONLY at trigger time (zero upfront preloads)
    const mediaPath = artwork.audio && audioOnly ? artwork.audio : artwork.video;
    const v = this.sharedVideo;
    v.pause();
    v.loop = effectiveMode === 'ar' ? Boolean(artwork.playback?.loop) : false;
    v.muted = false;
    v.volume = 1;
    v.src = resolveRootAsset(mediaPath);
    v.currentTime = 0;

    this.callbacks.onPlaybackStart?.(artwork, effectiveMode, { audioOnly, triggerType });

    await this._playWithSoundFallback();
  }

  _handleTargetLost(artwork) {
    if (this.recentlyClosed && this.recentlyClosed.artworkId === artwork.id) {
      this.recentlyClosed.waitingForLoss = false;
    }

    if (this.activeSession && this.activeSession.mode === 'ar' && this.activeSession.artwork.id === artwork.id) {
      this.activeSession.currentlyTracked = false;
    }
  }

  async _playWithSoundFallback() {
    const v = this.sharedVideo;
    try {
      v.muted = false;
      v.volume = 1;
      await v.play();
      this.audioUnlocked = true;
      this.callbacks.onPlaying?.({ muted: false });
    } catch (err) {
      if (err?.name === 'AbortError' && this.activeSession) {
        // Transient load/src swap abort — retry unmuted once
        try {
          v.muted = false;
          await v.play();
          this.audioUnlocked = true;
          this.callbacks.onPlaying?.({ muted: false });
          return;
        } catch {
          // continue to muted fallback below
        }
      }
      try {
        v.muted = true;
        await v.play();
        this.callbacks.onSoundRequired?.();
      } catch {
        this.callbacks.onPlayTapRequired?.();
      }
    }
  }

  async enableSoundFromTap() {
    const v = this.sharedVideo;
    v.muted = false;
    v.volume = 1;
    if (this.audioCtx?.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    try {
      await v.play();
      this.callbacks.onPlaying?.({ muted: false });
    } catch {
      // keep fallback visible if still blocked
    }
  }

  async playFromTap() {
    await this.enableSoundFromTap();
  }

  /**
   * Completely stops video/audio playback, unlocks detection with anti-retrigger cooldown,
   * and immediately reactivates the universal camera scanner.
   */
  closeActivePlayback(endedNaturally = false) {
    const session = this.activeSession;
    const v = this.sharedVideo;

    try {
      v.pause();
      v.muted = true;
      v.removeAttribute('src');
      v.load();
    } catch {
      // ignore cleanup errors
    }

    if (this.stabilizedGroup) {
      this.stabilizedGroup.visible = false;
    }
    this._disposeActiveMesh();

    if (this.renderer) {
      try {
        this.renderer.setAnimationLoop(null);
        this.renderer.clear();
      } catch {
        // ignore
      }
    }

    if (session) {
      this.recentlyClosed = {
        artworkId: session.artwork.id,
        triggerKey: session.triggerKey || '',
        closedAt: Date.now(),
        waitingForLoss: session.mode === 'ar' && Boolean(session.currentlyTracked),
      };
    }

    this.activeSession = null;
    this.isDetectionLocked = false;

    // Immediately reactivate visual + QR scanner if camera session is already running
    if (this.isRunning) {
      if (this.scannerSuspended) {
        this._resumeScanner();
      } else {
        this._startQrLoop();
      }
    }

    this.callbacks.onPlaybackStop?.({ endedNaturally, session });
  }

  /**
   * Keeps camera feed alive when returning from background tab without touching active playback.
   */
  resumeCameraIfNeeded() {
    if (!this.isRunning || this.scannerSuspended || this.activeSession) return;
    const camVideo = this.mindarThree?.video;
    if (camVideo && camVideo.paused && camVideo.srcObject) {
      camVideo.play().catch(() => {});
    }
  }

  stop() {
    this._stopQrLoop();
    clearTimeout(this._resumeFallbackTimer);
    clearTimeout(this._resizeTimer);

    this.isRunning = false;
    this.scannerSuspended = true;
    this.closeActivePlayback(false);

    this.sharedVideo.removeEventListener('ended', this._onVideoEnded);
    window.removeEventListener('orientationchange', this._onOrientationOrResize);
    window.removeEventListener('resize', this._onOrientationOrResize);

    if (this.renderer) {
      try {
        this.renderer.setAnimationLoop(null);
      } catch {
        // ignore
      }
    }

    if (this.mindarThree) {
      try {
        this.mindarThree.stop();
      } catch {
        // ignore
      }
      this.mindarThree = null;
    }

    this.container.querySelectorAll('video').forEach((camVideo) => {
      const stream = camVideo.srcObject;
      if (stream && typeof stream.getTracks === 'function') {
        stream.getTracks().forEach((track) => track.stop());
      }
      camVideo.srcObject = null;
    });

    this._disposeActiveMesh();
    if (this.videoTexture) {
      this.videoTexture.dispose();
      this.videoTexture = null;
    }
    if (this.renderer) {
      try {
        this.renderer.dispose();
      } catch {
        // ignore
      }
      this.renderer = null;
    }

    this.anchors.clear();
    this.stabilizedGroup = null;
    this.scene = null;
    this.camera = null;
    this.container.innerHTML = '';
  }
}
