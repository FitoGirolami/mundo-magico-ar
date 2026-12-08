/**
 * AR Engine: MindAR.js (v1.2.5) + Three.js (v0.160.0) spatial video tracking.
 *
 * Key guarantees:
 * - True spatial 3D plane anchored to each physical target (never fullscreen fallback).
 * - Exact aspect ratio alignment (MindAR target width = 1.0, height = 1 / aspectRatio).
 * - Lazy video loading: only downloads and plays the currently recognized artwork.
 * - iOS Safari & Android Chrome compliant (<video playsinline webkit-playsinline muted>).
 * - Full resource cleanup on exit (camera tracks, WebGL textures, geometries, video buffers).
 */

import * as THREE from 'three';
import { MindARThree } from 'mindar-image-three';
import { resolveRootAsset } from './catalog.js';

const MAX_CACHED_VIDEOS = 2;

export class AREngine {
  constructor({ container, catalog, artworks, callbacks = {} }) {
    this.container = container;
    this.catalog = catalog;
    this.artworks = artworks;
    this.callbacks = callbacks;

    this.mindarThree = null;
    this.renderer = null;
    this.scene = null;
    this.camera = null;

    this.isRunning = false;
    this.userWantsSound = false;
    this.activeArtworkId = null;

    // Map<artworkId, { artwork, anchor, mesh, geometry, material, video, texture, lastUsedAt }>
    this.entries = new Map();
  }

  /**
   * Starts MindAR camera capture, image tracking, and Three.js render loop.
   * Must be invoked inside a user gesture handler (click/tap) for mobile compatibility.
   */
  async start() {
    if (this.isRunning) return;

    if (!window.isSecureContext) {
      const err = new Error('HTTPS required');
      err.code = 'INSECURE_CONTEXT';
      throw err;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const err = new Error('MediaDevices API unavailable');
      err.code = 'NO_CAMERA_API';
      throw err;
    }

    // Clear any leftover nodes before mounting MindAR
    this.container.innerHTML = '';

    const tracking = this.catalog.tracking || {};
    const mindUrl = resolveRootAsset(tracking.mindFile);

    this.mindarThree = new MindARThree({
      container: this.container,
      imageTargetSrc: mindUrl,
      maxTrack: tracking.maxTrack ?? 1,
      filterMinCF: tracking.filterMinCF ?? 0.0005,
      filterBeta: tracking.filterBeta ?? 500,
      warmupTolerance: tracking.warmupTolerance ?? 4,
      missTolerance: tracking.missTolerance ?? 8,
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

    // Register anchors for every published artwork matching its compiled .mind targetIndex
    for (const artwork of this.artworks) {
      this._registerArtworkAnchor(artwork);
    }

    await this.mindarThree.start();
    this.isRunning = true;

    renderer.setAnimationLoop(() => {
      const activeEntry = this.activeArtworkId ? this.entries.get(this.activeArtworkId) : null;
      if (activeEntry?.video && !activeEntry.video.paused) {
        this.callbacks.onTimeUpdate?.(activeEntry.video.currentTime, activeEntry.artwork);
      }
      renderer.render(scene, camera);
    });
  }

  _registerArtworkAnchor(artwork) {
    const anchor = this.mindarThree.addAnchor(artwork.targetIndex);
    const aspect = Number(artwork.aspectRatio) > 0 ? Number(artwork.aspectRatio) : 1;
    const planeWidth = 1;
    const planeHeight = 1 / aspect;

    const geometry = new THREE.PlaneGeometry(planeWidth, planeHeight);
    const opacity = artwork.transform?.opacity ?? 1;
    const material = new THREE.MeshBasicMaterial({
      color: 0x0d0e12,
      transparent: opacity < 1,
      opacity,
      side: THREE.DoubleSide,
    });

    const mesh = new THREE.Mesh(geometry, material);
    this._applyTransform(mesh, artwork.transform);
    anchor.group.add(mesh);

    const entry = {
      artwork,
      anchor,
      mesh,
      geometry,
      material,
      video: null,
      texture: null,
      lastUsedAt: 0,
    };
    this.entries.set(artwork.id, entry);

    anchor.onTargetFound = () => {
      this._handleTargetFound(entry);
    };

    anchor.onTargetLost = () => {
      this._handleTargetLost(entry);
    };
  }

  _applyTransform(mesh, transform = {}) {
    const pos = transform.position || { x: 0, y: 0, z: 0.005 };
    const rot = transform.rotation || { x: 0, y: 0, z: 0 };
    const scl = transform.scale || { x: 1, y: 1, z: 1 };

    mesh.position.set(Number(pos.x) || 0, Number(pos.y) || 0, Number(pos.z) || 0);
    mesh.rotation.set(
      THREE.MathUtils.degToRad(Number(rot.x) || 0),
      THREE.MathUtils.degToRad(Number(rot.y) || 0),
      THREE.MathUtils.degToRad(Number(rot.z) || 0)
    );
    mesh.scale.set(
      Number(scl.x) || 1,
      Number(scl.y) || 1,
      Number(scl.z) || 1
    );
  }

  _ensureVideoAttached(entry) {
    entry.lastUsedAt = Date.now();
    if (entry.video && entry.texture) {
      return entry;
    }

    // Evict oldest inactive videos if exceeding mobile memory budget
    this._evictInactiveVideos(entry.artwork.id);

    const { artwork } = entry;
    const video = document.createElement('video');
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    video.crossOrigin = 'anonymous';
    video.loop = artwork.playback?.loop !== false;
    video.preload = 'auto';
    video.muted = this.userWantsSound ? false : (artwork.playback?.startMuted !== false);
    video.src = resolveRootAsset(artwork.video);

    video.addEventListener('error', () => {
      this.callbacks.onVideoError?.(artwork);
    });

    const texture = new THREE.VideoTexture(video);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;

    entry.video = video;
    entry.texture = texture;
    entry.material.color.setHex(0xffffff);
    entry.material.map = texture;
    entry.material.needsUpdate = true;

    return entry;
  }

  _evictInactiveVideos(keepArtworkId) {
    const loaded = [];
    for (const [id, entry] of this.entries.entries()) {
      if (id !== keepArtworkId && id !== this.activeArtworkId && entry.video) {
        loaded.push(entry);
      }
    }
    if (loaded.length < MAX_CACHED_VIDEOS) return;

    loaded.sort((a, b) => a.lastUsedAt - b.lastUsedAt);
    while (loaded.length >= MAX_CACHED_VIDEOS) {
      const oldest = loaded.shift();
      this._releaseEntryMedia(oldest);
    }
  }

  _releaseEntryMedia(entry) {
    if (entry.video) {
      try {
        entry.video.pause();
        entry.video.removeAttribute('src');
        entry.video.load();
      } catch {
        // ignore cleanup errors
      }
      entry.video = null;
    }
    if (entry.texture) {
      entry.texture.dispose();
      entry.texture = null;
    }
    if (entry.material) {
      entry.material.map = null;
      entry.material.color.setHex(0x0d0e12);
      entry.material.needsUpdate = true;
    }
  }

  async _handleTargetFound(entry) {
    const { artwork } = entry;

    // Pause any previously active artwork so only one station plays at once
    if (this.activeArtworkId && this.activeArtworkId !== artwork.id) {
      const prev = this.entries.get(this.activeArtworkId);
      if (prev?.video && !prev.video.paused) {
        prev.video.pause();
      }
    }

    this.activeArtworkId = artwork.id;
    this._ensureVideoAttached(entry);

    // Sync mute preference
    entry.video.muted = !this.userWantsSound;

    this.callbacks.onTargetFound?.(artwork, {
      muted: entry.video.muted,
      autoplay: artwork.playback?.autoplay !== false,
    });

    if (artwork.playback?.autoplay === false) {
      this.callbacks.onPlaybackBlocked?.(artwork);
      return;
    }

    await this._safePlay(entry);
  }

  _handleTargetLost(entry) {
    const { artwork } = entry;
    const behavior = artwork.playback?.onTargetLost || 'pause';

    if (entry.video) {
      if (behavior === 'reset') {
        entry.video.pause();
        try {
          entry.video.currentTime = 0;
        } catch {
          // ignore if metadata not yet loaded
        }
      } else if (behavior !== 'keep') {
        entry.video.pause();
      }
    }

    if (this.activeArtworkId === artwork.id) {
      this.activeArtworkId = null;
      this.callbacks.onTargetLost?.(artwork);
    }
  }

  async _safePlay(entry) {
    const { video, artwork } = entry;
    if (!video) return;

    try {
      await video.play();
      this.callbacks.onPlaybackStateChange?.({
        playing: true,
        muted: video.muted,
        artwork,
      });
    } catch (err) {
      // iOS Safari frequently blocks unmuted autoplay -> fall back to muted autoplay cleanly
      if (!video.muted) {
        video.muted = true;
        this.userWantsSound = false;
        try {
          await video.play();
          this.callbacks.onAutoplayMuted?.(artwork);
          this.callbacks.onPlaybackStateChange?.({
            playing: true,
            muted: true,
            artwork,
          });
          return;
        } catch {
          // Low Power Mode or strict policy blocked even muted play
        }
      }
      this.callbacks.onPlaybackBlocked?.(artwork, err);
    }
  }

  getActiveArtwork() {
    return this.activeArtworkId ? this.entries.get(this.activeArtworkId)?.artwork || null : null;
  }

  async playActive() {
    const entry = this.activeArtworkId ? this.entries.get(this.activeArtworkId) : null;
    if (!entry?.video) return;
    await this._safePlay(entry);
  }

  togglePlayPause() {
    const entry = this.activeArtworkId ? this.entries.get(this.activeArtworkId) : null;
    if (!entry?.video) return false;

    if (entry.video.paused) {
      this._safePlay(entry);
      return true;
    }
    entry.video.pause();
    this.callbacks.onPlaybackStateChange?.({
      playing: false,
      muted: entry.video.muted,
      artwork: entry.artwork,
    });
    return false;
  }

  async toggleMute() {
    this.userWantsSound = !this.userWantsSound;
    const entry = this.activeArtworkId ? this.entries.get(this.activeArtworkId) : null;

    if (entry?.video) {
      entry.video.muted = !this.userWantsSound;
      if (entry.video.paused) {
        await this._safePlay(entry);
      } else {
        this.callbacks.onPlaybackStateChange?.({
          playing: !entry.video.paused,
          muted: entry.video.muted,
          artwork: entry.artwork,
        });
      }
    }
    return !this.userWantsSound;
  }

  pauseActiveForBackground() {
    const entry = this.activeArtworkId ? this.entries.get(this.activeArtworkId) : null;
    if (entry?.video && !entry.video.paused) {
      entry.video.pause();
    }
  }

  /**
   * Stops MindAR tracking, releases camera tracks, disposes WebGL resources and video buffers.
   */
  stop() {
    this.isRunning = false;
    this.activeArtworkId = null;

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

    // Explicitly stop any MediaStream camera tracks attached inside container
    this.container.querySelectorAll('video').forEach((camVideo) => {
      const stream = camVideo.srcObject;
      if (stream && typeof stream.getTracks === 'function') {
        stream.getTracks().forEach((track) => track.stop());
      }
      camVideo.srcObject = null;
    });

    for (const entry of this.entries.values()) {
      this._releaseEntryMedia(entry);
      entry.geometry?.dispose();
      entry.material?.dispose();
    }
    this.entries.clear();

    if (this.renderer) {
      try {
        this.renderer.dispose();
      } catch {
        // ignore
      }
      this.renderer = null;
    }

    this.scene = null;
    this.camera = null;
    this.container.innerHTML = '';
  }
}
