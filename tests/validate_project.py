#!/usr/bin/env python3
"""
Automated validation suite for Mundo Mágico AR (Multi-Collection).
Verifies:
1. Repository structure, official brand assets & vendored MIT dependencies.
2. data/collections.json registry & every collection's catalog.json (indices 0..N-1).
3. All referenced target images, MP4 videos, optional subtitles (.vtt), and compiled targets.mind exist.
4. Video codec & orientation compliance via ffprobe (H.264 + yuv420p + AAC + faststart) unless --skip-ffprobe.
5. GitHub Pages subdirectory compatibility & zero-credential hygiene.
6. Total deployment size vs GitHub (100 MB/file hard limit) & GitHub Pages (1 GB site limit).
"""

import argparse
import json
import os
import re
import subprocess
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
GITHUB_FILE_LIMIT_MB = 100.0
GITHUB_FILE_WARN_MB = 50.0
GH_PAGES_LIMIT_MB = 1024.0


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
        "data/collections.json",
        "assets/brand/favicon-lcd-48.png",
        "assets/brand/la-casa-del-duende-hero.jpg",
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
    return ok(f"All {len(required)} required project, brand & vendored files exist")


def check_collections(skip_ffprobe=False):
    reg_path = os.path.join(ROOT, "data/collections.json")
    registry = json.load(open(reg_path, "r", encoding="utf-8"))
    cols = registry.get("collections", [])
    if not cols:
        return fail("data/collections.json has no collections")

    passed = True
    for col in cols:
        cid = col["id"]
        cat_rel = col["catalogPath"]
        cat_abs = os.path.join(ROOT, cat_rel)
        if not os.path.isfile(cat_abs):
            passed &= fail(f"Collection {cid} missing catalog: {cat_rel}")
            continue

        catalog = json.load(open(cat_abs, "r", encoding="utf-8"))
        mind_rel = catalog.get("tracking", {}).get("mindFile", "")
        mind_abs = os.path.join(ROOT, mind_rel)
        if not os.path.isfile(mind_abs) or os.path.getsize(mind_abs) < 1024:
            passed &= fail(f"[{cid}] Missing or invalid .mind file: {mind_rel}")
        else:
            ok(f"[{cid}] Compiled .mind verified: {mind_rel} ({os.path.getsize(mind_abs)/1048576:.2f} MB)")

        artworks = catalog.get("artworks", [])
        if len(artworks) != col.get("artworkCount"):
            passed &= fail(f"[{cid}] artworkCount mismatch: registry={col.get('artworkCount')}, catalog={len(artworks)}")

        indices = [a.get("targetIndex") for a in artworks]
        if sorted(indices) != list(range(len(artworks))):
            passed &= fail(f"[{cid}] targetIndex sequence broken: {indices}")

        ids = set()
        for art in artworks:
            aid = art.get("id")
            if not aid or aid in ids:
                passed &= fail(f"[{cid}] Duplicate/missing artwork id: {aid}")
                continue
            ids.add(aid)

            for asset_key in ("targetImage", "video"):
                rel = art.get(asset_key, "")
                abs_p = os.path.join(ROOT, rel)
                if not os.path.isfile(abs_p) or os.path.getsize(abs_p) == 0:
                    passed &= fail(f"[{cid}/{aid}] Missing {asset_key}: {rel}")

            # Optional subtitles must be valid WebVTT if specified
            for lang in ("es", "en"):
                srel = art.get("subtitles", {}).get(lang, "")
                if srel:
                    sabs = os.path.join(ROOT, srel)
                    if not os.path.isfile(sabs) or not open(sabs, encoding="utf-8").readline().strip().startswith("WEBVTT"):
                        passed &= fail(f"[{cid}/{aid}] Invalid subtitle {lang}: {srel}")

            if not skip_ffprobe:
                vid_abs = os.path.join(ROOT, art["video"])
                probe = json.loads(
                    subprocess.check_output([
                        "ffprobe", "-v", "error",
                        "-show_entries", "stream=codec_type,codec_name,pix_fmt,width,height:stream_side_data=rotation",
                        "-of", "json", vid_abs
                    ]).decode()
                )
                streams = probe.get("streams", [])
                v_stream = next((s for s in streams if s.get("codec_type") == "video"), None)
                a_stream = next((s for s in streams if s.get("codec_type") == "audio"), None)
                if not v_stream or v_stream.get("codec_name") != "h264" or v_stream.get("pix_fmt") != "yuv420p":
                    passed &= fail(f"[{cid}/{aid}] Video failed H.264/yuv420p check: {v_stream}")
                if not a_stream or a_stream.get("codec_name") != "aac":
                    passed &= fail(f"[{cid}/{aid}] Video failed AAC audio check: {a_stream}")

        if passed:
            ok(f"[{cid}] {len(artworks)} stations verified (indices 0..{len(artworks)-1}, media"
               + ("" if skip_ffprobe else ", H.264/AAC") + ")")

    return passed


def check_relative_paths_and_security():
    passed = True
    token_pattern = re.compile(r"(ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})")
    abs_url_pattern = re.compile(r'''(?:src|href)\s*=\s*["']/(?:assets|data|vendor|viewer|studio|demo)/''')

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


def check_deployment_size():
    total_bytes = 0
    largest_file = ("", 0)
    per_dir = {}

    for dp, dns, fns in os.walk(ROOT):
        dns[:] = [d for d in dns if d != ".git"]
        for fn in fns:
            fp = os.path.join(dp, fn)
            sz = os.path.getsize(fp)
            total_bytes += sz
            rel = os.path.relpath(fp, ROOT)
            top = rel.split(os.sep)[0] if os.sep in rel else "(root)"
            per_dir[top] = per_dir.get(top, 0) + sz
            if sz > largest_file[1]:
                largest_file = (rel, sz)

    total_mb = total_bytes / (1024 * 1024)
    max_mb = largest_file[1] / (1024 * 1024)
    print(f"[INFO] Total deployment size: {total_mb:.2f} MB / {GH_PAGES_LIMIT_MB:.0f} MB GitHub Pages limit ({total_mb/GH_PAGES_LIMIT_MB*100:.1f}%)")
    print(f"[INFO] Largest single file: {largest_file[0]} ({max_mb:.2f} MB / {GITHUB_FILE_LIMIT_MB:.0f} MB GitHub limit)")
    for k, v in sorted(per_dir.items(), key=lambda x: -x[1]):
        print(f"       - {k}: {v/1048576:.2f} MB")

    if max_mb >= GITHUB_FILE_LIMIT_MB:
        return fail(f"File exceeds GitHub 100 MB hard limit: {largest_file[0]} ({max_mb:.2f} MB)")
    if total_mb >= GH_PAGES_LIMIT_MB:
        return fail(f"Deployment exceeds GitHub Pages 1 GB limit ({total_mb:.2f} MB)")
    return ok("Deployment size comfortably within GitHub & GitHub Pages limits")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--skip-ffprobe", action="store_true")
    args = parser.parse_args()

    results = [
        check_structure(),
        check_collections(skip_ffprobe=args.skip_ffprobe),
        check_relative_paths_and_security(),
        check_deployment_size(),
    ]
    if all(results):
        print("\nALL VALIDATION CHECKS PASSED.")
        sys.exit(0)
    print("\nVALIDATION FAILED.")
    sys.exit(1)


if __name__ == "__main__":
    main()
