/**
 * Accessible Conventional Playback Mode.
 * Allows visitors without camera access, on unsupported hardware, or preferring standard controls
 * to watch every artwork video with bilingual subtitles and curatorial information.
 */

import { resolveRootAsset } from './catalog.js';
import { localizedText } from './i18n.js';

export class AccessibleGallery {
  constructor({ modalEl, listEl, videoEl, roomEl, titleEl, metaEl, descEl, creditsEl }) {
    this.modalEl = modalEl;
    this.listEl = listEl;
    this.videoEl = videoEl;
    this.roomEl = roomEl;
    this.titleEl = titleEl;
    this.metaEl = metaEl;
    this.descEl = descEl;
    this.creditsEl = creditsEl;

    this.artworks = [];
    this.lang = 'es';
    this.selectedId = null;
  }

  setArtworks(artworks) {
    this.artworks = artworks || [];
  }

  setLanguage(lang) {
    this.lang = lang;
    if (!this.modalEl.classList.contains('is-hidden')) {
      this._renderTabs();
      const current = this.artworks.find((a) => a.id === this.selectedId) || this.artworks[0];
      if (current) this.selectArtwork(current.id, false);
    }
  }

  open(initialArtworkId = null) {
    if (!this.artworks.length) return;
    this.modalEl.classList.remove('is-hidden');
    const target = this.artworks.find((a) => a.id === initialArtworkId) || this.artworks[0];
    this.selectedId = target.id;
    this._renderTabs();
    this.selectArtwork(target.id, true);
  }

  close() {
    this.videoEl.pause();
    this.modalEl.classList.add('is-hidden');
  }

  _renderTabs() {
    this.listEl.innerHTML = '';
    this.artworks.forEach((art, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.role = 'tab';
      btn.className = 'selector-tab' + (art.id === this.selectedId ? ' is-active' : '');
      btn.setAttribute('aria-selected', String(art.id === this.selectedId));
      btn.textContent = `${String(idx + 1).padStart(2, '0')} · ${localizedText(art.title, this.lang)}`;
      btn.addEventListener('click', () => this.selectArtwork(art.id, true));
      this.listEl.appendChild(btn);
    });
  }

  selectArtwork(artworkId, reloadMedia = true) {
    const art = this.artworks.find((a) => a.id === artworkId);
    if (!art) return;

    this.selectedId = art.id;
    this._renderTabs();

    this.roomEl.textContent = localizedText(art.room, this.lang);
    this.titleEl.textContent = localizedText(art.title, this.lang);
    const medium = localizedText(art.medium, this.lang);
    this.metaEl.textContent = [art.author, art.year, medium].filter(Boolean).join(' · ');
    this.descEl.textContent = localizedText(art.description, this.lang);
    this.creditsEl.textContent = localizedText(art.credits, this.lang);

    if (reloadMedia) {
      this.videoEl.pause();
      this.videoEl.innerHTML = '';
      this.videoEl.poster = resolveRootAsset(art.targetImage);
      this.videoEl.src = resolveRootAsset(art.video);

      if (art.subtitles?.es) {
        const trackEs = document.createElement('track');
        trackEs.kind = 'subtitles';
        trackEs.label = 'Español';
        trackEs.srclang = 'es';
        trackEs.src = resolveRootAsset(art.subtitles.es);
        if (this.lang === 'es') trackEs.default = true;
        this.videoEl.appendChild(trackEs);
      }
      if (art.subtitles?.en) {
        const trackEn = document.createElement('track');
        trackEn.kind = 'subtitles';
        trackEn.label = 'English';
        trackEn.srclang = 'en';
        trackEn.src = resolveRootAsset(art.subtitles.en);
        if (this.lang === 'en') trackEn.default = true;
        this.videoEl.appendChild(trackEn);
      }

      this.videoEl.load();
    } else {
      // Switch active text track when language changes without restarting playback
      Array.from(this.videoEl.textTracks || []).forEach((tr) => {
        tr.mode = tr.language === this.lang ? 'showing' : 'hidden';
      });
    }
  }
}
