#!/usr/bin/env python3
"""
Production Public Build Pipeline: Mundo Mágico AR -> aldeamagica.art/ar/

Generates a clean, self-contained, minified & reasonably obfuscated public runtime bundle:
- Excludes AR Studio, demo gallery, tests, docs, source maps, master media, and unused libraries.
- Implements trigger-only decoupled playback by default for La Aldea Mágica (images & QR codes),
  suspending visual recognition (MindAR CV + QR scanner + WebGL) during playback to save battery,
  while keeping spatial 3D AR mode configurable exclusively from AR Studio.
- Keeps exact approved minimalist UX, discreet La Casa del Duende® credit, and all 11 stations.
- Preserves verbatim third-party open-source license notices (MindAR, Three.js, paulmillr/qr).
- Produces zero source maps (.map).
"""

import json
import os
import re
import shutil

SRC_REPO = r"C:\Users\nosve\.gemini\antigravity\scratch\mundo-magico-ar"
DST_AR = r"C:\Users\nosve\.gemini\antigravity\scratch\aldeamagica.art\ar"


def minify_css(css: str) -> str:
    css = re.sub(r"/\*[\s\S]*?\*/", "", css)
    css = re.sub(r"\s+", " ", css)
    css = re.sub(r"\s*([{:;,>~+])\s*", r"\1", css)
    css = css.replace(";}", "}")
    return css.strip()


def obfuscate_and_minify_js(js: str) -> str:
    """
    Lightweight, syntax-safe JS minifier & identifier mangler (zero external build deps).
    Preserves all string literals, ES module imports, and DOM/Three/MindAR API calls intact.
    """
    out = []
    i = 0
    n = len(js)
    while i < n:
        ch = js[i]
        # String literal (", ', `)
        if ch in ('"', "'", "`"):
            quote = ch
            j = i + 1
            while j < n:
                if js[j] == "\\":
                    j += 2
                    continue
                if js[j] == quote:
                    j += 1
                    break
                j += 1
            out.append(js[i:j])
            i = j
            continue
        # Block comment
        if ch == "/" and i + 1 < n and js[i + 1] == "*":
            end = js.find("*/", i + 2)
            i = n if end == -1 else end + 2
            continue
        # Line comment
        if ch == "/" and i + 1 < n and js[i + 1] == "/":
            end = js.find("\n", i + 2)
            i = n if end == -1 else end
            continue
        out.append(ch)
        i += 1

    code = "".join(out)

    # Mangle internal private/helper identifiers safely (whole-word replacement outside strings)
    mangle_map = {
        "AREngine": "_E0",
        "SILENT_UNLOCK_URI": "_U0",
        "CLOSE_COOLDOWN_MS": "_C0",
        "QR_SCAN_INTERVAL_MS": "_Q0",
        "QR_MAX_SCAN_DIM": "_Q1",
        "POS_DEADZONE": "_P0",
        "ROT_DEADZONE_RAD": "_R0",
        "SMOOTH_ALPHA": "_S0",
        "unlockMediaFromGesture": "_u1",
        "unlockAudioContextOnly": "_u2",
        "_initQrDetector": "_q1",
        "_startQrLoop": "_q2",
        "_stopQrLoop": "_q3",
        "_scanQrFrame": "_q4",
        "_isInCooldown": "_i1",
        "_suspendScanner": "_z1",
        "_resumeScanner": "_z2",
        "_startCvLoopNow": "_z3",
        "_registerAnchor": "_r1",
        "_buildMeshForArtwork": "_b1",
        "_disposeActiveMesh": "_d1",
        "_updateStabilizedPose": "_p1",
        "_handleTargetFound": "_f1",
        "_handleTargetLost": "_l1",
        "_triggerArtwork": "_g1",
        "triggerDirectArtwork": "_g2",
        "_playWithSoundFallback": "_y1",
        "enableSoundFromTap": "_s1",
        "playFromTap": "_t1",
        "closeActivePlayback": "_c1",
        "resumeCameraIfNeeded": "_k1",
        "resolvePlaybackMode": "_m1",
        "matchArtworkFromTrigger": "_m2",
        "isAudioOnlyArtwork": "_m3",
        "activateCameraScanner": "_a1",
        "startExperience": "_x0",
        "showCameraError": "_e0",
        "isDetectionLocked": "_dl",
        "scannerSuspended": "_ss",
        "stabilizedGroup": "_sg",
        "recentlyClosed": "_rc",
        "activeSession": "_as",
        "playbackOverride": "_po",
        "audioUnlocked": "_au",
        "videoTexture": "_vt",
        "activeGeometry": "_ag",
        "activeMaterial": "_am",
        "activeMesh": "_ax",
        "waitingForLoss": "_wl",
        "currentlyTracked": "_ct",
        "hasSnapped": "_hs",
    }

    parts = re.split(r"""('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`)""", code)
    for idx in range(0, len(parts), 2):
        seg = parts[idx]
        for old, new in mangle_map.items():
            seg = re.sub(rf"\b{re.escape(old)}\b", new, seg)
        lines = [ln.strip() for ln in seg.splitlines() if ln.strip()]
        parts[idx] = "\n".join(lines)

    bundled = "".join(parts)
    final_parts = re.split(r"""('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`)""", bundled)
    for idx in range(0, len(final_parts), 2):
        seg = re.sub(r"[ \t]{2,}", " ", final_parts[idx])
        seg = re.sub(r"\n{2,}", "\n", seg)
        final_parts[idx] = seg
    return "".join(final_parts).strip()


def build():
    if os.path.exists(DST_AR):
        shutil.rmtree(DST_AR)

    lib_dir = os.path.join(DST_AR, "lib")
    addons_dir = os.path.join(lib_dir, "addons", "renderers")
    qr_dir = os.path.join(lib_dir, "qr")
    media_dir = os.path.join(DST_AR, "media")
    vid_dir = os.path.join(media_dir, "v")
    for d in (lib_dir, addons_dir, qr_dir, media_dir, vid_dir):
        os.makedirs(d, exist_ok=True)

    # 1. Copy ONLY exact required runtime third-party libraries (no compiler, no QR generator)
    shutil.copy2(os.path.join(SRC_REPO, "vendor/three/three.module.js"), os.path.join(lib_dir, "three.module.js"))
    shutil.copy2(
        os.path.join(SRC_REPO, "vendor/three/addons/renderers/CSS3DRenderer.js"),
        os.path.join(addons_dir, "CSS3DRenderer.js"),
    )
    for fn in ("mindar-image-three.prod.js", "controller-mGt1s8dJ.js", "ui-fBadYuor.js"):
        shutil.copy2(os.path.join(SRC_REPO, "vendor/mind-ar", fn), os.path.join(lib_dir, fn))
    for fn in ("decode.js", "index.js"):
        shutil.copy2(os.path.join(SRC_REPO, "vendor/qr-decode", fn), os.path.join(qr_dir, fn))

    # 2. Verbatim THIRD_PARTY_NOTICES.txt (MIT / Apache-2.0 compliance for MindAR, Three.js, paulmillr/qr)
    mindar_lic = open(os.path.join(SRC_REPO, "vendor/mind-ar/LICENSE"), encoding="utf-8").read().strip()
    three_lic = open(os.path.join(SRC_REPO, "vendor/three/LICENSE"), encoding="utf-8").read().strip()
    qr_lic = open(os.path.join(SRC_REPO, "vendor/qr-decode/LICENSE"), encoding="utf-8").read().strip()
    notices = (
        "THIRD-PARTY SOFTWARE NOTICES AND LICENSES\n"
        "=========================================\n"
        "Mundo Mágico AR (tecnología desarrollada por La Casa del Duende®,\n"
        "© 2026 Fito Girolami y Catalina Lucz-Ligeti) integra las siguientes\n"
        "bibliotecas de código abierto de terceros bajo sus licencias originales.\n"
        "Estas bibliotecas no son creación de La Casa del Duende®.\n\n"
        "-----------------------------------------------------------------------\n"
        "1. MindAR (mind-ar v1.2.5) — MIT License\n"
        "-----------------------------------------------------------------------\n"
        f"{mindar_lic}\n\n"
        "-----------------------------------------------------------------------\n"
        "2. Three.js (three v0.160.0) — MIT License\n"
        "-----------------------------------------------------------------------\n"
        f"{three_lic}\n\n"
        "-----------------------------------------------------------------------\n"
        "3. paulmillr/qr (qr v0.5.3) — Dual License: MIT OR Apache-2.0\n"
        "   Copyright (c) 2023 Paul Miller (paulmillr.com)\n"
        "-----------------------------------------------------------------------\n"
        f"{qr_lic}\n"
    )
    with open(os.path.join(DST_AR, "THIRD_PARTY_NOTICES.txt"), "w", encoding="utf-8") as f:
        f.write(notices)

    # 3. Copy official emblem, compiled targets.mind, and the 11 optimized videos (clean runtime paths)
    shutil.copy2(os.path.join(SRC_REPO, "assets/brand/favicon-lcd-48.png"), os.path.join(media_dir, "emblem.png"))
    col_assets = os.path.join(SRC_REPO, "assets/collections/la-aldea-magica-videoguia")
    shutil.copy2(os.path.join(col_assets, "targets/targets.mind"), os.path.join(media_dir, "targets.mind"))

    src_cat = json.load(open(os.path.join(SRC_REPO, "data/collections/la-aldea-magica-videoguia/catalog.json"), encoding="utf-8"))
    prod_artworks = []
    for art in sorted(src_cat["artworks"], key=lambda a: a["targetIndex"]):
        idx = art["targetIndex"]
        src_vid = os.path.join(SRC_REPO, art["video"])
        dst_vid_rel = f"media/v/{idx:02d}.mp4"
        shutil.copy2(src_vid, os.path.join(DST_AR, dst_vid_rel))
        entry = {
            "id": art["id"],
            "targetIndex": idx,
            "video": dst_vid_rel,
            "aspectRatio": art["aspectRatio"],
            "videoAspectRatio": art.get("videoAspectRatio", art["aspectRatio"]),
            "transform": art["transform"],
            "playback": {
                "mode": art.get("playback", {}).get("mode", "inherit"),
            },
            "status": art.get("status", "published"),
        }
        if art.get("qrCode"):
            entry["qrCode"] = art["qrCode"]
        if art.get("qrTriggers"):
            entry["qrTriggers"] = art["qrTriggers"]
        if art.get("mediaType"):
            entry["mediaType"] = art["mediaType"]
        prod_artworks.append(entry)

    prod_catalog = {
        "schemaVersion": "2.0.0",
        "collection": {
            "id": src_cat["collection"]["id"],
            "name": src_cat["collection"]["name"]["es"],
            "defaultPlaybackMode": src_cat["collection"].get("defaultPlaybackMode", "videoguide"),
        },
        "tracking": {
            "mindFile": "media/targets.mind",
            "maxTrack": 1,
            "filterMinCF": src_cat["tracking"].get("filterMinCF", 0.0001),
            "filterBeta": src_cat["tracking"].get("filterBeta", 0.001),
            "warmupTolerance": src_cat["tracking"].get("warmupTolerance", 5),
            "missTolerance": src_cat["tracking"].get("missTolerance", 15),
        },
        "artworks": prod_artworks,
    }
    with open(os.path.join(DST_AR, "catalog.json"), "w", encoding="utf-8") as f:
        json.dump(prod_catalog, f, separators=(",", ":"), ensure_ascii=False)

    # 4. Build minified CSS (exact approved design + discreet attribution colophon)
    base_css = open(os.path.join(SRC_REPO, "viewer/styles.css"), encoding="utf-8").read()
    attribution_css = """
    .welcome-attribution {
      margin-top: 34px;
      font-size: 0.72rem;
      line-height: 1.55;
      color: rgba(245, 242, 235, 0.54);
      letter-spacing: 0.01em;
    }
    .welcome-attribution strong {
      color: rgba(245, 242, 235, 0.78);
      font-weight: 600;
    }
    .welcome-attribution a {
      color: rgba(235, 209, 127, 0.85);
      text-decoration: none;
      border-bottom: 1px solid rgba(212, 175, 55, 0.3);
    }
    .welcome-attribution a:hover {
      color: #ebd17f;
      border-bottom-color: rgba(235, 209, 127, 0.75);
    }
    """
    with open(os.path.join(DST_AR, "s.css"), "w", encoding="utf-8") as f:
        f.write(minify_css(base_css + "\n" + attribution_css))

    # 5. Bundle, minify & obfuscate proprietary JS into a single runtime module (ZERO source maps)
    ar_engine_src = open(os.path.join(SRC_REPO, "viewer/js/ar-engine.js"), encoding="utf-8").read()
    app_src = open(os.path.join(SRC_REPO, "viewer/js/app.js"), encoding="utf-8").read()

    # Strip internal cross-file imports cleanly
    ar_engine_clean = re.sub(r"import\s+\{[\s\S]*?\}\s+from\s+['\"][^'\"]+['\"];?", "", ar_engine_src)
    ar_engine_clean = re.sub(r"import\s+\*\s+as\s+THREE\s+from\s+['\"]three['\"];?", "", ar_engine_clean)
    ar_engine_clean = re.sub(r"import\s+decodeQR\s+from\s+['\"]qr-decode['\"];?", "", ar_engine_clean)
    ar_engine_clean = ar_engine_clean.replace("export class AREngine", "class AREngine")
    app_clean = re.sub(r"import\s+\{[\s\S]*?\}\s+from\s+['\"][^'\"]+['\"];?", "", app_src)

    helper_src = """
function resolveRootAsset(p) {
  if (!p) return '';
  if (/^(https?:|blob:|data:)/i.test(p)) return p;
  return new URL('./' + p.replace(/^\\/+/, ''), window.location.href).href;
}
function resolvePlaybackMode(art, cat, ov) {
  const norm = (v) => {
    if (v === 'ar') return 'ar';
    if (v === 'videoguide' || v === 'independent' || v === 'trigger') return 'videoguide';
    return null;
  };
  return norm(ov) || norm(art?.playback?.mode) || norm(cat?.collection?.defaultPlaybackMode) || 'videoguide';
}
function matchArtworkFromTrigger(rawValue, artworks) {
  if (!rawValue || !Array.isArray(artworks) || !artworks.length) return null;
  const trimmed = String(rawValue).trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  for (const art of artworks) {
    if (art.id && art.id.toLowerCase() === lower) return art;
    if (art.qrCode && String(art.qrCode).trim().toLowerCase() === lower) return art;
    if (Array.isArray(art.qrTriggers)) {
      for (const trig of art.qrTriggers) {
        if (String(trig).trim().toLowerCase() === lower) return art;
      }
    }
  }
  try {
    const parsed = new URL(trimmed, window.location.href);
    const idParam =
      parsed.searchParams.get('obra') ||
      parsed.searchParams.get('station') ||
      parsed.searchParams.get('estacion') ||
      parsed.searchParams.get('artwork');
    if (idParam) {
      const targetLower = idParam.trim().toLowerCase();
      const byId = artworks.find((a) => a.id.toLowerCase() === targetLower);
      if (byId) return byId;
      if (/^\\d+$/.test(targetLower)) {
        const idx = Number(targetLower);
        const byIdx = artworks.find((a) => a.targetIndex === idx);
        if (byIdx) return byIdx;
      }
    }
    const targetParam = parsed.searchParams.get('target') ?? parsed.searchParams.get('index');
    if (targetParam !== null && /^\\d+$/.test(targetParam.trim())) {
      const idx = Number(targetParam.trim());
      const byIdx = artworks.find((a) => a.targetIndex === idx);
      if (byIdx) return byIdx;
    }
  } catch {}
  const shortMatch = lower.match(/^(?:ar|mmar|obra|station|estacion|target)[:\\-_/](\\d+)$/);
  if (shortMatch) {
    const idx = Number(shortMatch[1]);
    return artworks.find((a) => a.targetIndex === idx) || null;
  }
  return null;
}
function isAudioOnlyArtwork(art) {
  if (!art) return false;
  if (art.mediaType === 'audio') return true;
  const m = String(art.audio || art.video || '').toLowerCase();
  return /\\.(mp3|m4a|aac|ogg|wav|opus)(?:[?#].*)?$/.test(m);
}
async function loadCatalog() {
  const r = await fetch(resolveRootAsset('catalog.json'), { cache: 'no-cache' });
  if (!r.ok) throw new Error('Catalog HTTP ' + r.status);
  const c = await r.json();
  return { catalog: c, isStudioPreview: false };
}
function getActiveArtworks(c) {
  return (c.artworks || []).filter((a) => a.status === 'published').sort((a, b) => a.targetIndex - b.targetIndex);
}
"""

    combined_js = (
        "import * as THREE from 'three';\n"
        "import { MindARThree } from 'mindar-image-three';\n"
        "import decodeQR from 'qr-decode';\n"
        + helper_src
        + "\n"
        + ar_engine_clean
        + "\n"
        + app_clean
        + "\n"
        + "document.getElementById('shared-video')?.addEventListener('contextmenu', (e) => e.preventDefault());\n"
    )
    minified_js = obfuscate_and_minify_js(combined_js)
    with open(os.path.join(DST_AR, "app.bundle.min.js"), "w", encoding="utf-8") as f:
        f.write(
            "/*! Mundo Mágico AR | Tecnología desarrollada por La Casa del Duende® (https://lacasadelduende.art) "
            "| © 2026 Fito Girolami y Catalina Lucz-Ligeti. Todos los derechos reservados. "
            "| Bibliotecas de terceros: ./THIRD_PARTY_NOTICES.txt */\n"
            + minified_js
        )

    # 6. Write production /ar/index.html (exact approved minimalist UX + discreet attribution + HTTPS guard)
    index_html = """<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
  <meta name="theme-color" content="#0b110e" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
  <meta name="robots" content="noindex, nofollow, noarchive, noimageindex" />
  <meta name="author" content="Fito Girolami y Catalina Lucz-Ligeti · La Casa del Duende®" />
  <meta name="copyright" content="© 2026 Fito Girolami y Catalina Lucz-Ligeti. Todos los derechos reservados." />
  <meta name="description" content="Mundo Mágico AR — Experiencia audiovisual y de realidad aumentada del Museo de Arte La Aldea Mágica. Tecnología desarrollada por La Casa del Duende®." />
  <link rel="canonical" href="https://aldeamagica.art/ar/" />
  <link rel="icon" type="image/png" sizes="48x48" href="./media/emblem.png" />
  <title>Mundo Mágico AR · Museo de Arte La Aldea Mágica</title>
  <script>
    if (location.protocol === 'http:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
      location.replace('https://' + location.host + location.pathname + location.search + location.hash);
    }
  </script>
  <link rel="stylesheet" href="./s.css" />
  <script type="importmap">
    {
      "imports": {
        "three": "./lib/three.module.js",
        "three/addons/": "./lib/addons/",
        "mindar-image-three": "./lib/mindar-image-three.prod.js",
        "qr-decode": "./lib/qr/decode.js"
      }
    }
  </script>
</head>
<body>
  <div id="ar-stage" class="ar-stage" aria-hidden="true"></div>

  <div id="videoguide-overlay" class="vg-overlay is-hidden" role="dialog" aria-modal="true" aria-label="Reproducción de contenido">
    <div id="audio-ambient" class="audio-ambient is-hidden" aria-hidden="true">
      <div class="audio-ring"></div>
      <img class="audio-emblem" src="./media/emblem.png" alt="" width="76" height="76" />
    </div>
    <video
      id="shared-video"
      class="shared-video"
      playsinline
      webkit-playsinline
      preload="none"
      controlsList="nodownload noplaybackrate"
      disablePictureInPicture
      disableRemotePlayback
      crossorigin="anonymous"
    ></video>
  </div>

  <main id="welcome-screen" class="welcome-screen" role="main">
    <div class="welcome-content">
      <img class="brand-emblem" src="./media/emblem.png" alt="La Casa del Duende" width="56" height="56" />
      <p class="museum-eyebrow">Museo de Arte La Aldea Mágica</p>
      <h1 class="brand-title">Mundo Mágico <em>AR</em></h1>
      <p id="collection-subtitle" class="collection-subtitle">La Aldea Mágica — Videoguía</p>

      <button type="button" id="btn-start" class="btn-start" disabled>
        Comenzar
      </button>

      <p id="welcome-status" class="welcome-status" aria-live="polite"></p>

      <footer class="welcome-attribution">
        <strong>Mundo Mágico AR</strong><br />
        Tecnología desarrollada por <a href="https://lacasadelduende.art" target="_blank" rel="noopener">La Casa del Duende®</a><br />
        © 2026 Fito Girolami y Catalina Lucz-Ligeti.<br />
        <a href="./aviso-legal.html">Todos los derechos reservados.</a>
      </footer>
    </div>
  </main>

  <div id="ar-loading" class="ar-loading is-hidden" role="status" aria-live="polite">
    <div class="spinner" aria-hidden="true"></div>
  </div>

  <div id="scan-guide" class="scan-guide is-hidden" aria-live="polite">
    <div class="scan-frame" aria-hidden="true">
      <span class="corner tl"></span>
      <span class="corner tr"></span>
      <span class="corner bl"></span>
      <span class="corner br"></span>
    </div>
    <p class="scan-caption">Apunta hacia la imagen</p>
  </div>

  <button type="button" id="btn-close-playback" class="btn-close-playback is-hidden" aria-label="Cerrar contenido y volver al escáner">
    ✕
  </button>

  <button type="button" id="btn-enable-sound" class="btn-floating is-hidden" aria-label="Activar sonido">
    Activar sonido
  </button>

  <button type="button" id="btn-tap-play" class="btn-floating is-hidden" aria-label="Reproducir">
    Tocar para reproducir
  </button>

  <section id="error-screen" class="error-screen is-hidden" role="alertdialog" aria-modal="true" aria-labelledby="error-title">
    <div class="error-card">
      <h2 id="error-title"></h2>
      <p id="error-message"></p>
      <button type="button" id="btn-error-retry" class="btn-start">Reintentar</button>
    </div>
  </section>

  <script type="module" src="./app.bundle.min.js"></script>
</body>
</html>
"""
    with open(os.path.join(DST_AR, "index.html"), "w", encoding="utf-8") as f:
        f.write(index_html)

    # 7. Write legal notice page (/ar/aviso-legal.html)
    legal_html = """<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="theme-color" content="#0b110e" />
  <meta name="robots" content="noindex, follow" />
  <meta name="author" content="Fito Girolami y Catalina Lucz-Ligeti · La Casa del Duende®" />
  <meta name="copyright" content="© 2026 Fito Girolami y Catalina Lucz-Ligeti. Todos los derechos reservados." />
  <link rel="icon" type="image/png" sizes="48x48" href="./media/emblem.png" />
  <title>Aviso Legal y Derechos de Autor · Mundo Mágico AR</title>
  <style>
    :root {
      --bg: #0b110e; --surface: #121c16; --gold: #d4af37; --gold-soft: #ebd17f;
      --ivory: #f5f2eb; --muted: #c2beb4; --border: rgba(245, 242, 235, 0.14);
      --serif: "Iowan Old Style", "Palatino Linotype", Georgia, serif;
      --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0; min-height: 100vh; background: var(--bg); color: var(--ivory);
      font-family: var(--sans); line-height: 1.68; padding: 32px 20px 64px;
    }
    main {
      max-width: 760px; margin: 0 auto; background: var(--surface);
      border: 1px solid var(--border); border-radius: 20px; padding: 32px 28px;
    }
    .eyebrow { font-size: 0.72rem; letter-spacing: 0.15em; text-transform: uppercase; color: var(--gold); font-weight: 700; }
    h1 { margin: 8px 0 18px; font-family: var(--serif); font-weight: 500; font-size: clamp(1.6rem, 4vw, 2.2rem); }
    h2 { margin: 26px 0 10px; font-family: var(--serif); font-weight: 500; font-size: 1.25rem; color: var(--gold-soft); }
    p, li { color: var(--muted); font-size: 0.94rem; }
    ul { padding-left: 20px; }
    a { color: var(--gold-soft); text-underline-offset: 3px; }
    .back {
      display: inline-block; margin-top: 26px; padding: 10px 20px; border-radius: 999px;
      border: 1px solid rgba(212, 175, 55, 0.45); color: var(--gold-soft); text-decoration: none;
      font-size: 0.88rem; font-weight: 600;
    }
  </style>
</head>
<body>
  <main>
    <span class="eyebrow">Museo de Arte La Aldea Mágica · La Casa del Duende®</span>
    <h1>Aviso Legal, Derechos de Autor y Condiciones de Uso</h1>

    <h2>1. Titularidad y autoría</h2>
    <p>
      <strong>Mundo Mágico AR</strong> es una experiencia audiovisual y de realidad aumentada integrada oficialmente en el portal del <strong>Museo de Arte La Aldea Mágica</strong> (Baños de Agua Santa, Ecuador).
    </p>
    <p>
      Tecnología desarrollada por <a href="https://lacasadelduende.art" target="_blank" rel="noopener">La Casa del Duende®</a>.<br />
      <strong>© 2026 Fito Girolami y Catalina Lucz-Ligeti. Todos los derechos reservados.</strong>
    </p>

    <h2>2. Propiedad intelectual y derechos reservados</h2>
    <p>Se encuentran protegidos por derechos de autor y propiedad intelectual todos los desarrollos y contenidos propios de esta plataforma, incluyendo:</p>
    <ul>
      <li>Desarrollos tecnológicos propios, integración WebAR, escáner universal de marcadores y códigos QR, gestión de reproducción y código propio.</li>
      <li>Interfaces, diseño visual y experiencia de usuario originales.</li>
      <li>Imágenes, fotografías, esculturas, ilustraciones y marcadores gráficos originales.</li>
      <li>Videos, animaciones, guiones, narraciones y pistas de audio.</li>
      <li>Textos curatoriales, identidad visual, signos distintivos y marcas (<strong>La Casa del Duende®</strong>, <strong>La Aldea Mágica</strong>, <strong>Mundo Mágico AR</strong>).</li>
      <li>Catálogos estructurados y recursos compilados de reconocimiento visual generados a partir de obras originales.</li>
    </ul>

    <h2>3. Condiciones de uso para visitantes</h2>
    <p>
      El acceso a <strong>Mundo Mágico AR</strong> autoriza únicamente la <strong>visualización y disfrute personal no comercial</strong> de la experiencia por parte de los visitantes.
    </p>
    <p>
      Dicho acceso <strong>no otorga licencia ni autorización</strong> para reproducir, descargar con fines de redistribución, modificar, realizar ingeniería inversa para reutilización, explotar comercialmente ni reutilizar total o parcialmente nuestros desarrollos tecnológicos o contenidos artísticos y audiovisuales protegidos, sin autorización previa y por escrito de sus titulares, sin perjuicio de las excepciones y limitaciones legalmente aplicables.
    </p>

    <h2>4. Privacidad y uso de cámara</h2>
    <p>
      El reconocimiento de imágenes y códigos QR mediante la cámara del dispositivo se ejecuta exclusivamente de forma local en el navegador del visitante y se suspende durante la reproducción de cada contenido. No se graban, almacenan ni envían fotografías ni video de la cámara a servidores externos.
    </p>

    <h2>5. Tecnologías y bibliotecas de terceros</h2>
    <p>
      <strong>Mundo Mágico AR</strong> desarrolla, adapta e integra software propio sobre bibliotecas de código abierto creadas por terceros, las cuales no son creación de La Casa del Duende® y conservan íntegramente sus licencias originales:
    </p>
    <ul>
      <li><strong>MindAR</strong> (v1.2.5, © hiukim) — Licencia MIT.</li>
      <li><strong>Three.js</strong> (v0.160.0, © three.js authors) — Licencia MIT.</li>
      <li><strong>paulmillr/qr</strong> (v0.5.3, © Paul Miller) — Licencia dual MIT / Apache-2.0.</li>
    </ul>
    <p>
      Los textos íntegros de dichas licencias están disponibles en <a href="./THIRD_PARTY_NOTICES.txt">THIRD_PARTY_NOTICES.txt</a>.
    </p>

    <a class="back" href="./">← Volver a Mundo Mágico AR</a>
  </main>
</body>
</html>
"""
    with open(os.path.join(DST_AR, "aviso-legal.html"), "w", encoding="utf-8") as f:
        f.write(legal_html)

    total = 0
    count = 0
    for dp, _, fns in os.walk(DST_AR):
        for fn in fns:
            count += 1
            total += os.path.getsize(os.path.join(dp, fn))
    print(f"BUILT {DST_AR}: {count} files, {total/1048576:.2f} MB")
    print(f"app.bundle.min.js: {os.path.getsize(os.path.join(DST_AR, 'app.bundle.min.js')):,} bytes (0 source maps)")


if __name__ == "__main__":
    build()
