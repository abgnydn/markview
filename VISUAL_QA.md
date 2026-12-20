# MarkView visual quality protocol

Apply to changes affecting rendering, layout, themes, atmospheres, editor, viewer, presentation or exports. Read CLAUDE.md and CONTRIBUTING.md first.

## Matrix
Use CSS viewport sizes 320x568, 390x844, 430x932, 844x390, 768x1024, 1024x1366, 1280x800, 1440x900, 1920x1080, 3840x2160. Test Chromium, Firefox and WebKit; record engine, OS, DPR, browser version and commit. Emulation is not physical-device validation. Separately test real iOS Safari, Android Chrome and supported Tauri desktop OSes when available.

Enumerate ATMOSPHERES from apps/web/src/components/atmosphere/atmospheres.ts, never hardcode counts in automation. Current baseline: Fuji 8, Wave 7, Snow 8, Fields 6, Rain 5; plus None. Capture each painting in light and dark at every viewport and engine for full audits (currently 2100 base cases). For PR smoke checks use one representative painting per pack plus None at mobile/tablet/desktop; expand to affected states. Run full audits before major visual releases.

## Reproducibility
Use synthetic fixtures, fresh isolated storage, pinned painting via supported UI or verified sessionStorage keys, fixed time, local fonts, and wait for decoded images and rendering readiness. Record selected painting and verify it matches the screenshot. Stabilize animation only for static baselines; separately inspect motion at multiple times, transitions, reduced-motion, WebGL/WebGPU fallback, background/foreground and resize. Do not hide defects through arbitrary waits or masks.

## Inspect
- Artwork focal point, cropping, aspect ratio, seams, blur, layering, paper opacity, color fidelity and credits (including audio credits when unmuted).
- Text contrast against every painting, typography, hierarchy, spacing, line length, focus indicators, selection and code highlighting.
- Particle density, creature placement, depth effects, canvas sizing, stacking, pointer interception, motion comfort and fallback.
- Editor, reader, split view, presentation, landing, shared view, dialogs, menus, navigation, sidebar, toolbars and settings where supported.
- Fixture: headings, long paragraphs, lists, tables, wide code, Mermaid, KaTeX, images, links, alerts, RTL/CJK, long unbroken text, empty and long documents.
- Touch targets, safe areas, mobile keyboard, scroll, orientation changes, 200% zoom, keyboard navigation, reduced motion, no horizontal page overflow.
- Painting rotation, next/shuffle, persistence, theme switching, loading/error/offline states; audio opt-in and controls.
- Capture console errors, failed assets, layout overflow, accessibility violations and rendering performance. WCAG AA contrast targets: 4.5:1 normal text, 3:1 large text and relevant UI components.

## Evidence and acceptance
Capture viewport and relevant full-page screenshots with deterministic filenames (commit/engine/viewport/theme/atmosphere/painting/mode). Store artifacts in CI, not bulk images in git. Produce contact sheets for navigation plus inspect originals at native resolution. Compare against approved baselines, investigate diffs, and manually assess composition; pixel similarity alone is insufficient. Record pass/fail/not-run for each case, screenshot path, reproduction, severity and proposed fix. P0 unusable/data loss; P1 unreadable or blocked core interaction; P2 significant visual regression; P3 polish. No P0/P1 visual regressions may be accepted for release. Never automatically approve changed baselines. Do not claim unexecuted devices passed.

Use focused PRs for fixes and rerun affected matrix plus smoke checks. Owner approval is required for production-impacting merges. This protocol specifies required testing; it does not itself implement or execute the harness.
