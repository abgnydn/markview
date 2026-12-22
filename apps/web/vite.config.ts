// SPDX-License-Identifier: Apache-2.0
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import fs from "node:fs";

// After the build, inject the real app-shell asset list into the service
// worker's precache so the app actually boots offline (the entry JS/CSS are
// content-hashed each build, so the list can't be hand-maintained). Lazy
// chunks stay runtime-cached on first use — precaching all of them would
// bloat the install — so this lists only the critical first-paint set.
function swPrecache(): Plugin {
  return {
    name: "sw-precache",
    apply: "build",
    closeBundle() {
      const outDir = path.resolve(__dirname, "out");
      const swPath = path.join(outDir, "sw.js");
      const htmlPath = path.join(outDir, "index.html");
      if (!fs.existsSync(swPath) || !fs.existsSync(htmlPath)) return;
      // The critical first-paint set is exactly what index.html references —
      // the entry script, its CSS, and any modulepreload. Globbing assets/
      // would wrongly sweep in every lazily-loaded chunk (Rollup names them
      // index-*.js too) and bloat the install.
      const html = fs.readFileSync(htmlPath, "utf8");
      const refs = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]);
      const shell = ["/", "/manifest.json", "/icon-192.png", "/icon-512.png", ...new Set(refs)];
      const sw = fs
        .readFileSync(swPath, "utf8")
        .replace(/const STATIC_ASSETS = \[[\s\S]*?\];/, `const STATIC_ASSETS = ${JSON.stringify(shell)};`);
      fs.writeFileSync(swPath, sw);
      // eslint-disable-next-line no-console
      console.log(`[sw-precache] injected ${shell.length} app-shell assets into sw.js`);
    },
  };
}

// Workers have no `document`, but some markdown dependencies resolve their
// browser build, which creates a DOM element at module scope (micromark's
// entity decoder does `document.createElement('i')` on import). Those
// packages usually ship a DOM-free entry behind a `worker` export
// condition that Vite's client resolution doesn't request. This plugin
// runs only inside worker bundles and swaps such a module for its own
// non-DOM entry, keeping the main bundle on the smaller browser build.
function workerSafeModules(): Plugin {
  return {
    name: "worker-safe-modules",
    enforce: "pre",
    async resolveId(source, importer, options) {
      if (source !== "decode-named-character-reference") return null;
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      if (!resolved || !resolved.id.endsWith("index.dom.js")) return resolved;
      return resolved.id.replace(/index\.dom\.js$/, "index.js");
    },
  };
}

// Dev-only: Vite's worker plugins don't run in the dev pipeline (the worker
// is served as plain modules), so `workerSafeModules` can't swap the entity
// decoder there. Locate the package's DOM-free entry in bun's isolated store
// instead; if the layout ever changes we return null and dev falls back to
// main-thread rendering (the worker is a pure accelerator).
function findBunStorePackageFile(name: string, file: string): string | null {
  const store = path.resolve(__dirname, "../../node_modules/.bun");
  try {
    for (const dir of fs.readdirSync(store)) {
      if (!dir.startsWith(`${name}@`)) continue;
      const candidate = path.join(store, dir, "node_modules", name, file);
      if (fs.existsSync(candidate)) return candidate;
    }
  } catch {
    /* no bun store (npm/pnpm layout) */
  }
  return null;
}

// Tauri reads from apps/web/out via `frontendDist` in tauri.conf.json.
// Keep the build output name in sync.
export default defineConfig(({ command }) => {
  const devEntityDecoder =
    command === "serve"
      ? findBunStorePackageFile("decode-named-character-reference", "index.js")
      : null;
  return {
    plugins: [react(), swPrecache()],
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
        ...(devEntityDecoder
          ? { "decode-named-character-reference": devEntityDecoder }
          : {}),
      },
    },
  build: {
    outDir: "out",
    target: "es2022",
    sourcemap: true,
    // Serve fonts as same-origin assets to satisfy Pages' font-src policy.
    assetsInlineLimit: (filePath) => /\.(?:woff2?|ttf)$/i.test(filePath) ? false : undefined,
  },
  server: {
    port: 3001,
    strictPort: true,
    // Pre-transform the lazy overlay chunks at dev-server start. Without
    // this, the FIRST click on Presentation/Edit/Split in a fresh dev
    // server triggers an on-demand esbuild transform of the whole chunk
    // graph (CodeMirror for the editor is the worst) — which is exactly
    // what made e2e's 5s overlay waits flake on loaded machines.
    warmup: {
      clientFiles: [
        "./src/components/viewer/presentation-mode.tsx",
        "./src/components/viewer/markdown-editor.tsx",
        "./src/components/viewer/split-view.tsx",
        "./src/components/viewer/diff-view.tsx",
        "./src/components/viewer/file-browser.tsx",
      ],
    },
  },
  worker: {
    // ES-format workers share split chunks with each other — the default
    // iife format bundled transformers.js + onnxruntime into BOTH the
    // depth worker and the embeddings worker (~154 KB gz duplicated when
    // the second one spins up). Both target browsers already run module
    // workers (the app requires es2022).
    format: "es",
    // Fresh instances per worker bundle, as Vite requires.
    plugins: () => [workerSafeModules()],
  },
  optimizeDeps: {
    // pdf.js + transformers.js ship large wasm/worker bundles — let Vite
    // pre-bundle them so the dev server doesn't choke on first request.
    // decode-named-character-reference stays unbundled so the dev alias
    // above can reach it.
    exclude: ["pdfjs-dist", "@huggingface/transformers", "decode-named-character-reference"],
  },
  };
});
