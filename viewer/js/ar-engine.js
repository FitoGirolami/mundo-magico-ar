/**
 * Stabilized WebAR Engine — Mundo Mágico AR
 *
 * Key properties:
 * - Single shared <video> element unlocked once inside the visitor's 'Comenzar' tap
 *   for reliable unmuted autoplay on iOS Safari & Android Chrome (0 upfront .mp4 preloads).
 * - Dual-layer visual stabilization: MindAR One Euro Filter (filterMinCF: 0.0001,
 *   filterBeta: 0.001, missTolerance: 15) + Three.js decoupled pose damping (lerp/slerp
 *   with micro-jitter deadzone).
 * - Continuous playback despite momentary tracking loss (never pauses or flickers on brief loss).
 * - Automatic return to scanner on video 'ended' or close (✕), with anti-retrigger cooldown.
 */

import * as THREE from 'three';
import { MindARThree } from 'mindar-image-three';
import { resolveRootAsset, resolvePlaybackMode } from './catalog.js';

// 44-byte silent WAV (zero network requests) used to unlock unmuted media playback on user tap
const SILENT_UNLOCK_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

const CLOSE_COOLDOWN_MS = 2800;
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
    this.audioUnlocked = false;
    this.audioCtx = null;

    // Stabilized Three.js scene group & reusable texture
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
    this.activeSession = null; // { artwork, anchor, mode, hasSnapped, currentlyTracked }
    this.recentlyClosed = null; // { artworkId, closedAt, waitingForLoss }
    this.anchors = new Map();

    this._onVideoEnded = () => {
      if (this.activeSession) {
        this.closeActivePlayback(true);
      }
    };
    this.sharedVideo.addEventListener('ended', this._onVideoEnded);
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
        v.pause();
      }).catch(() => {
        v.pause();
      });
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
      // Strong One Euro Filter stabilization (eliminates tremor & micro-jitter)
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

    // Decoupled stabilized root group allows smooth damping + continuous playback on momentary loss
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

    await this.mindarThree.start();
    this.isRunning = true;

    renderer.setAnimationLoop(() => {
      this._updateStabilizedPose();
      renderer.render(scene, camera);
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
    if (!session || session.mode !== 'ar' || !this.stabilizedGroup) return;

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

        // Micro-jitter deadzone: keep image rock-solid when holding phone still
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
    // When tracking is momentarily lost: keep stabilizedGroup visible at its last
    // smoothed pose and NEVER pause playback!
  }

  async _handleTargetFound(artwork, anchor) {
    // If already playing this exact artwork, simply resume pose tracking seamlessly
    if (this.activeSession) {
      if (this.activeSession.artwork.id === artwork.id) {
        this.activeSession.currentlyTracked = true;
      }
      return;
    }

    // Prevent immediate re-trigger of the artwork that was just closed or just ended
    if (this.recentlyClosed && this.recentlyClosed.artworkId === artwork.id) {
      const elapsed = Date.now() - this.recentlyClosed.closedAt;
      if (this.recentlyClosed.waitingForLoss || elapsed < CLOSE_COOLDOWN_MS) {
        return;
      }
      this.recentlyClosed = null;
    }

    const mode = resolvePlaybackMode(artwork, this.catalog, this.playbackModeOverride);

    this.activeSession = {
      artwork,
      anchor,
      mode,
      hasSnapped: false,
      currentlyTracked: true,
    };

    if (mode === 'ar') {
      this._buildMeshForArtwork(artwork);
      this.stabilizedGroup.visible = false; // becomes visible on first pose snap frame
    } else {
      this.stabilizedGroup.visible = false;
    }

    // Load video lazily ONLY at recognition time (never upfront!)
    const v = this.sharedVideo;
    v.pause();
    v.loop = false; // Always auto-return to scanner when finished
    v.muted = false;
    v.volume = 1;
    v.src = resolveRootAsset(artwork.video);
    v.currentTime = 0;

    this.callbacks.onPlaybackStart?.(artwork, mode);

    await this._playWithSoundFallback();
  }

  _handleTargetLost(artwork) {
    // Clear waitingForLoss gate once the visitor looks away from the closed image
    if (this.recentlyClosed && this.recentlyClosed.artworkId === artwork.id) {
      this.recentlyClosed.waitingForLoss = false;
    }

    // Momentary tracking loss: mark untracked for pose updates, but DO NOT stop or pause playback!
    if (this.activeSession && this.activeSession.artwork.id === artwork.id) {
      this.activeSession.currentlyTracked = false;
    }
  }

  async _playWithSoundFallback() {
    const v = this.sharedVideo;
    try {
      v.muted = false;
      await v.play();
      this.callbacks.onPlaying?.({ muted: false });
    } catch {
      // Browser blocked unmuted autoplay -> play muted immediately & reveal ONLY 'Activar sonido'
      try {
        v.muted = true;
        await v.play();
        this.callbacks.onSoundRequired?.();
      } catch {
        // Strict Low Power Mode blocked even muted play -> reveal ONLY 'Tocar para reproducir'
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
   * Immediately stops video + audio and returns cleanly to the camera scanner.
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

    if (session) {
      this.recentlyClosed = {
        artworkId: session.artwork.id,
        closedAt: Date.now(),
        waitingForLoss: Boolean(session.currentlyTracked),
      };
    }

    this.activeSession = null;
    this.callbacks.onPlaybackStop?.({ endedNaturally });
  }

  stop() {
    this.closeActivePlayback(false);
    this.isRunning = false;

    this.sharedVideo.removeEventListener('ended', this._onVideoEnded);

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
