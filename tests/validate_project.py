#!/usr/bin/env python3
"""
Automated validation suite for Mundo Mágico AR.
Verifies:
1. Repository structure & vendored MIT dependencies.
2. data/catalog.json schema, unique IDs, sequential targetIndex integrity (0..N-1).
3. All referenced target images, MP4 videos, subtitles (.vtt), and compiled targets.mind exist.
4. Video codec compliance via ffprobe (H.264 + yuv420p + AAC) unless --skip-ffprobe is passed.
5. GitHub Pages subdirectory compatibility (no root-anchored '/assets/' or '/data/' URLs in viewer/studio).
6. Security hygiene (no GitHub tokens or credentials in repository code).
"""

import argparse
import json
import os
import re
import subprocess
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))


def fail(msg):
    print(f"[FAIL] {msg}")
    return False


def ok(msg):
    print(f"[PASS] {msg}")
    return True


def check_structure():
    required = [
        "index.html",
        ".nojekyll",
        "LICENSE",
        "README.md",
        "viewer/index.html",
        "viewer/styles.css",
        "viewer/js/app.js",
        "viewer/js/ar-engine.js",
        "viewer/js/catalog.js",
        "viewer/js/i18n.js",
        "viewer/js/subtitles.js",
        "viewer/js/accessibility.js",
        "studio/index.html",
        "studio/styles.css",
        "studio/js/studio-app.js",
        "studio/js/mind-compiler.js",
        "studio/js/preview.js",
        "studio/js/qr-generator.js",
        "demo/index.html",
        "data/catalog.json",
        "vendor/VERSIONS.json",
        "vendor/mind-ar/mindar-image.prod.js",
        "vendor/mind-ar/mindar-image-three.prod.js",
        "vendor/mind-ar/controller-mGt1s8dJ.js",
        "vendor/mind-ar/ui-fBadYuor.js",
        "vendor/three/three.module.js",
        "vendor/three/addons/renderers/CSS3DRenderer.js",
        "vendor/qrcode-generator/qrcode.js",
        ".github/workflows/deploy-pages.yml",
    ]
    missing = [p for p in required if not os.path.isfile(os.path.join(ROOT, p))]
    if missing:
        return fail(f"Missing required files: {missing}")
    return ok(f"All {len(required)} required project & vendored files exist")


def check_catalog_and_assets(skip_ffprobe=False):
    catalog_path = os.path.join(ROOT, "data/catalog.json")
    with open(catalog_path, "r", encoding="utf-8") as f:
        catalog = json.load(f)

    passed = True
    mind_rel = catalog.get("tracking", {}).get("mindFile", "")
    mind_abs = os.path.join(ROOT, mind_rel)
    if not os.path.isfile(mind_abs) or os.path.getsize(mind_abs) < 1024:
        passed &= fail(f"Compiled .mind target file missing or too small: {mind_rel}")
    else:
        passed &= ok(f"Compiled .mind file verified: {mind_rel} ({os.path.getsize(mind_abs):,} bytes)")

    artworks = catalog.get("artworks", [])
    if len(artworks) < 3:
        passed &= fail(f"Expected at least 3 MVP artworks, found {len(artworks)}")

    indices = [a.get("targetIndex") for a in artworks]
    expected_indices = list(range(len(artworks)))
    if sorted(indices) != expected_indices:
        passed &= fail(f"targetIndex mismatch: got {indices}, expected {expected_indices}")
    else:
        passed &= ok(f"Catalog targetIndex integrity verified: {indices}")

    ids = set()
    for art in artworks:
        aid = art.get("id")
        if not aid or aid in ids:
            passed &= fail(f"Invalid or duplicate artwork id: {aid}")
            continue
        ids.add(aid)

        for field in ["title", "description", "credits"]:
            obj = art.get(field, {})
            if not obj.get("es") or not obj.get("en"):
                passed &= fail(f"Artwork {aid} missing ES/EN text for '{field}'")

        for asset_key in ["targetImage", "video"]:
            rel = art.get(asset_key, "")
            abs_p = os.path.join(ROOT, rel)
            if not os.path.isfile(abs_p) or os.path.getsize(abs_p) == 0:
                passed &= fail(f"Artwork {aid} missing asset {asset_key}: {rel}")

        subs = art.get("subtitles", {})
        for lang in ("es", "en"):
            srel = subs.get(lang, "")
            sabs = os.path.join(ROOT, srel)
            if not srel or not os.path.isfile(sabs):
                passed &= fail(f"Artwork {aid} missing {lang} subtitle: {srel}")
            else:
                first_line = open(sabs, encoding="utf-8").readline().strip()
                if not first_line.startswith("WEBVTT"):
                    passed &= fail(f"Subtitle {srel} is not valid WebVTT")

        if not skip_ffprobe:
            vid_abs = os.path.join(ROOT, art["video"])
            probe = json.loads(
                subprocess.check_output([
                    "ffprobe", "-v", "error",
                    "-show_entries", "stream=codec_type,codec_name,pix_fmt,width,height",
                    "-of", "json", vid_abs
                ]).decode()
            )
            streams = probe.get("streams", [])
            v_stream = next((s for s in streams if s.get("codec_type") == "video"), None)
            a_stream = next((s for s in streams if s.get("codec_type") == "audio"), None)
            if not v_stream or v_stream.get("codec_name") != "h264" or v_stream.get("pix_fmt") != "yuv420p":
                passed &= fail(f"Video {art['video']} failed H.264/yuv420p check: {v_stream}")
            if not a_stream or a_stream.get("codec_name") != "aac":
                passed &= fail(f"Video {art['video']} failed AAC audio check: {a_stream}")

    if passed:
        ok(f"All {len(artworks)} artworks validated (metadata, images, videos, VTT subtitles"
           + ("" if skip_ffprobe else ", H.264/AAC codecs") + ")")
    return passed


def check_relative_paths_and_security():
    passed = True
    token_pattern = re.compile(r"(ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})")
    abs_url_pattern = re.compile(r'''(?:src|href)\s*=\s*["']/(?:assets|data|vendor|viewer|studio)/''')

    for folder in ["viewer", "studio", "demo"]:
        for root_dir, _, files in os.walk(os.path.join(ROOT, folder)):
            for fn in files:
                if not fn.endswith((".html", ".js", ".css")):
                    continue
                fp = os.path.join(root_dir, fn)
                txt = open(fp, encoding="utf-8", errors="ignore").read()
                if token_pattern.search(txt):
                    passed &= fail(f"Potential credential/token detected in {fp}")
                if abs_url_pattern.search(txt):
                    passed &= fail(f"Root-anchored path breaks GitHub Pages subdirectories in {fp}")

    if passed:
        ok("GitHub Pages relative paths and zero-credential security checks passed")
    return passed


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--skip-ffprobe", action="store_true")
    args = parser.parse_args()

    results = [
        check_structure(),
        check_catalog_and_assets(skip_ffprobe=args.skip_ffprobe),
        check_relative_paths_and_security(),
    ]
    if all(results):
        print("\nALL VALIDATION CHECKS PASSED.")
        sys.exit(0)
    print("\nVALIDATION FAILED.")
    sys.exit(1)


if __name__ == "__main__":
    main()
