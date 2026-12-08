/**
 * Interactive Live Overlay Preview for AR Studio.
 * Mirrors MindAR's spatial coordinate system (width = 1.0, height = 1 / aspectRatio)
 * so curators can inspect scale, position, rotation, and opacity before exporting.
 */

export class OverlayPreview {
  constructor({ boardEl, targetImgEl, videoLayerEl, videoEl, gridEl, metaEl }) {
    this.boardEl = boardEl;
    this.targetImgEl = targetImgEl;
    this.videoLayerEl = videoLayerEl;
    this.videoEl = videoEl;
    this.gridEl = gridEl;
    this.metaEl = metaEl;
    this.currentVideoSrc = '';
  }

  setGridVisible(visible) {
    this.gridEl.classList.toggle('is-hidden', !visible);
  }

  togglePlayback() {
    if (!this.videoEl.src) return;
    if (this.videoEl.paused) {
      this.videoEl.play().catch(() => {});
    } else {
      this.videoEl.pause();
    }
  }

  render(artwork, { resolvedImageUrl, resolvedVideoUrl }) {
    if (!artwork) return;

    const aspect = Number(artwork.aspectRatio) > 0 ? Number(artwork.aspectRatio) : 1;
    this.boardEl.style.aspectRatio = String(aspect);

    // Keep portrait and square artworks comfortably sized inside viewport
    if (aspect < 0.9) {
      this.boardEl.style.width = '280px';
    } else if (aspect <= 1.1) {
      this.boardEl.style.width = '340px';
    } else {
      this.boardEl.style.width = '420px';
    }

    if (resolvedImageUrl) {
      this.targetImgEl.src = resolvedImageUrl;
    }

    if (resolvedVideoUrl && this.currentVideoSrc !== resolvedVideoUrl) {
      this.currentVideoSrc = resolvedVideoUrl;
      this.videoEl.src = resolvedVideoUrl;
      this.videoEl.loop = artwork.playback?.loop !== false;
      this.videoEl.muted = true;
      this.videoEl.play().catch(() => {});
    }

    this.applyTransform(artwork.transform, aspect);
    this.metaEl.textContent = `Relación ${artwork.aspectRatioLabel || aspect.toFixed(2)} · Índice .mind: ${artwork.targetIndex} · ${artwork.id}`;
  }

  applyTransform(transform = {}, aspect = 1) {
    const pos = transform.position || { x: 0, y: 0, z: 0 };
    const rot = transform.rotation || { x: 0, y: 0, z: 0 };
    const scl = transform.scale || { x: 1, y: 1, z: 1 };
    const opacity = transform.opacity ?? 1;

    // MindAR coordinates: +X right (width = 1), +Y up (height = 1 / aspect)
    const txPercent = (Number(pos.x) || 0) * 100;
    const tyPercent = -(Number(pos.y) || 0) * aspect * 100;
    const tzPx = (Number(pos.z) || 0) * 180;

    const rx = -(Number(rot.x) || 0);
    const ry = Number(rot.y) || 0;
    const rz = -(Number(rot.z) || 0);

    const sx = Number(scl.x) || 1;
    const sy = Number(scl.y) || 1;

    this.videoLayerEl.style.opacity = String(opacity);
    this.videoLayerEl.style.transform =
      `translate3d(${txPercent.toFixed(2)}%, ${tyPercent.toFixed(2)}%, ${tzPx.toFixed(1)}px) ` +
      `rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${rz}deg) ` +
      `scale(${sx}, ${sy})`;
  }
}
