/**
 * Lightweight WebVTT parser and real-time subtitle controller synced to the active video.
 */

function parseTimestamp(ts) {
  const parts = ts.trim().replace(',', '.').split(':');
  if (parts.length === 3) {
    return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
  }
  if (parts.length === 2) {
    return Number(parts[0]) * 60 + Number(parts[1]);
  }
  return Number(parts[0]) || 0;
}

export function parseVTT(vttText) {
  if (!vttText) return [];
  const cues = [];
  const blocks = vttText.replace(/\r\n/g, '\n').split(/\n{2,}/);

  for (const block of blocks) {
    const lines = block.trim().split('\n').filter(Boolean);
    if (!lines.length || lines[0].startsWith('WEBVTT') || lines[0].startsWith('NOTE')) {
      continue;
    }
    const timeLineIndex = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIndex === -1) continue;

    const [startRaw, endRaw] = lines[timeLineIndex].split('-->');
    const start = parseTimestamp(startRaw);
    const end = parseTimestamp(endRaw.trim().split(/\s+/)[0]);
    const text = lines.slice(timeLineIndex + 1).join('\n').trim();

    if (text && !Number.isNaN(start) && !Number.isNaN(end)) {
      cues.push({ start, end, text });
    }
  }
  return cues;
}

export class SubtitleManager {
  constructor(barEl, textEl) {
    this.barEl = barEl;
    this.textEl = textEl;
    this.enabled = true;
    this.cache = new Map();
    this.activeCues = [];
    this.lastRendered = '';
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (!this.enabled) {
      this.hide();
    }
  }

  async loadTrack(url) {
    this.activeCues = [];
    this.hide();
    if (!url) return;

    if (this.cache.has(url)) {
      this.activeCues = this.cache.get(url);
      return;
    }

    try {
      const res = await fetch(url);
      if (!res.ok) return;
      const text = await res.text();
      const cues = parseVTT(text);
      this.cache.set(url, cues);
      this.activeCues = cues;
    } catch {
      this.activeCues = [];
    }
  }

  update(currentTime) {
    if (!this.enabled || !this.activeCues.length) {
      this.hide();
      return;
    }
    const match = this.activeCues.find(
      (cue) => currentTime >= cue.start && currentTime <= cue.end
    );
    if (match) {
      if (this.lastRendered !== match.text) {
        this.textEl.textContent = match.text;
        this.lastRendered = match.text;
      }
      this.barEl.classList.remove('is-hidden');
    } else {
      this.hide();
    }
  }

  hide() {
    this.lastRendered = '';
    this.textEl.textContent = '';
    this.barEl.classList.add('is-hidden');
  }
}
