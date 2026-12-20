# Commits — webgpu-q

## 2026-12-18

- `04:24` **Expose optimized geometry XYZ download in molecular report (#56)** — +61 −1 — [`077919a`](https://github.com/abgnydn/webgpu-q/commit/077919a64334a4a42a7a188c800a0bccfe0955fb)
- `04:23` **ci: restrict Vercel auto-deploys to main (#57)** — +4 −1 — [`72f1ee4`](https://github.com/abgnydn/webgpu-q/commit/72f1ee421ccbdbe5c865d16efe9ca3648fb3d54e)

## 2026-09-05

- `01:52` **Periodic table complete through argon + a repaired basis-set foundati…** — +8346 −331 — [`f6eb7a0`](https://github.com/abgnydn/webgpu-q/commit/f6eb7a0e4770b9549510396301e0b74946237747)
- `01:23` **ci: fix first-observed weekly failures (ccsd-t 600s cap, pure-json pe…** — +5 −2 — [`6aadb13`](https://github.com/abgnydn/webgpu-q/commit/6aadb135b7e2d06f48a9607987dbb3182048cbe6)

## 2026-09-04

- `19:39` **chore: knip entry-config, delete proven-dead protocol.ts + evalLDA (#53)** — +15 −99 — [`10b52ed`](https://github.com/abgnydn/webgpu-q/commit/10b52ed7c1eb44122c9486ce0f0bb97798a3e14a)
- `19:18` **perf: fuse dual makeTau passes into single makeTauPair (#52)** — +28 −2 — [`7b54ccc`](https://github.com/abgnydn/webgpu-q/commit/7b54ccc563fd3a0bbdbe0bfc45ffce18f562f5b5)
- `18:16` **perf: reuse W_abef scratch across CCSD iterations (#51)** — +15 −3 — [`e8ea1d3`](https://github.com/abgnydn/webgpu-q/commit/e8ea1d3f056ffa76c408f934184376bcad58433d)
- `18:11` **hygiene: named tolerance constants, getWebGPU helper (#50)** — +78 −37 — [`b1920f5`](https://github.com/abgnydn/webgpu-q/commit/b1920f5fb7f3e4ff2639182081882f0505923c60)
- `17:03` **refactor: split df-aux.ts by strategy behind identical export surface…** — +665 −627 — [`83bf33b`](https://github.com/abgnydn/webgpu-q/commit/83bf33b44190664bcab8fd8ca18ab884a3708ff0)
- `16:43` **chore: archive unreferenced tools/run-phase-* scripts, fix stale path…** — +4 −1 — [`20a5291`](https://github.com/abgnydn/webgpu-q/commit/20a5291608fa774f801af69ffb67cde0a54f0ab6)
- `16:04` **docs: fix stale RESEARCH_STANDARDS (§8/§14/§§2-3), add VALIDATION.md …** — +139 −25 — [`970dfbe`](https://github.com/abgnydn/webgpu-q/commit/970dfbea3eddf091625a2aa4f28dda8aeb4a38ce)
- `15:56` **test: node-runnable coverage for fusion-jit, circuits, cross-sections…** — +131 −0 — [`a498948`](https://github.com/abgnydn/webgpu-q/commit/a4989482501af58a32d747592f879925a9bfbd4c)
- `15:44` **docs: resync contributor docs with shipped reality + new CI layout, g…** — +56 −25 — [`1ea1875`](https://github.com/abgnydn/webgpu-q/commit/1ea18755b037370ee5077dbd95fd01cb29132e0a)
- `10:37` **ci: fix vacuous perf-track, enable PHASE_E5 nightly, add failure uplo…** — +51 −6 — [`02c45ed`](https://github.com/abgnydn/webgpu-q/commit/02c45ed00370a0936bd7318b4e0006e0f3e9d58a)
- `10:26` **ci: tracking-only perf policy (BENCH.md) + baseline + check script + …** — +151 −0 — [`89a97a4`](https://github.com/abgnydn/webgpu-q/commit/89a97a4f9c767b5a509fd2cf6a06f3f1583afc6e)
- `10:13` **ci: fast/slow vitest split, harness artifact-gate test, widen swarm-q…** — +5369 −4 — [`c0aaf62`](https://github.com/abgnydn/webgpu-q/commit/c0aaf62a06c32bbedfe00ae9213659290a21fccd)
- `09:46` **ci: parallelize lint/typecheck/test, add naga WGSL gate + knip info, …** — +160 −6 — [`52f24bf`](https://github.com/abgnydn/webgpu-q/commit/52f24bffcf589350236762e0e9f6a935e8f26bb1)
- `09:45` **harness: consolidate fidelityF32 forks into stateMetrics + norm gate,…** — +33 −51 — [`c46287d`](https://github.com/abgnydn/webgpu-q/commit/c46287d9a056400718827fbffc488c99f8fb9d9e)
- `09:40` **docs: fix stale status tables, filenames, CI scope, S66 blocker (#37)** — +15 −13 — [`219f4f0`](https://github.com/abgnydn/webgpu-q/commit/219f4f026c0051ac38832aeb91a9bbbbacc621e4)
- `09:40` **chore: remove dead bench harness, prove wasm-gemm seam (#39)** — +49 −152 — [`3c78492`](https://github.com/abgnydn/webgpu-q/commit/3c78492ab892a0a88541f991b5ec04854dcd2705)

## 2026-08-15

- `02:21` **footer: stop publishing a WGSL kernel count that keeps moving** — +1 −1 — [`c225e22`](https://github.com/abgnydn/webgpu-q/commit/c225e2213108c61a168728f05b0e6aaace14e439)
- `02:07` **docs: drop the withdrawn 592-device figure from companion links** — +1 −1 — [`1b73ec8`](https://github.com/abgnydn/webgpu-q/commit/1b73ec8839f460f78753bebb9d3ca22fd8382d32)
- `02:07` **footer: replace withdrawn 592 device count and stale WGSL count** — +2 −2 — [`6e0ae44`](https://github.com/abgnydn/webgpu-q/commit/6e0ae4455b8916631b6e48971f6ce52308cd2ad0)

## 2026-08-03

- `10:04` **docs: retract two honest negatives — both were the DF stride bug** — +68 −26 — [`413e76d`](https://github.com/abgnydn/webgpu-q/commit/413e76d5ac4ee074db2a4adbf667e64ebf782553)
- `06:46` **deploy: bump HF Space snapshot to d096eb3fc7a2** — +1 −1 — [`f9b57b1`](https://github.com/abgnydn/webgpu-q/commit/f9b57b101f0980a4d533a9dae54f67c71d5835a9)
- `06:44` **chore: sync package-lock version/license with package.json** — +3 −2 — [`d096eb3`](https://github.com/abgnydn/webgpu-q/commit/d096eb3fc7a26c3d936d55509aeaf75fdc712ecd)
- `06:42` **fix(build): only TRACKED changes mark a build -dirty** — +6 −1 — [`7ebcf8b`](https://github.com/abgnydn/webgpu-q/commit/7ebcf8b4ce243c63a075189ffeef6f3230454f57)
- `06:42` **chore: ignore .env* and the local .airlock/ index** — +4 −0 — [`651c224`](https://github.com/abgnydn/webgpu-q/commit/651c22473c767aca258cd48580ea619bee448ac5)
- `06:11` **Repo-wide audit: DF stride correctness fix, retire false published cl…** — +1004 −648 — [`b4d0a1b`](https://github.com/abgnydn/webgpu-q/commit/b4d0a1b0ca56da9e931fc6ddcc92e848b66efaf8)

## 2026-07-31

- `10:58` **test: remove two per-test timeout landmines that defeat the global ce…** — +14 −4 — [`6b5c638`](https://github.com/abgnydn/webgpu-q/commit/6b5c6384e773c0b2c6153142363aa35d2b716097)
- `10:47` **fix(e2e): stop the dev server reloading pages mid-test; assert in the…** — +35 −1 — [`cb82ffa`](https://github.com/abgnydn/webgpu-q/commit/cb82ffad27c816d51ecab37b874679e4f3982efe)
- `10:12` **docs: name WHICH e2e specs run in CI, not "none"** — +34 −17 — [`48001fa`](https://github.com/abgnydn/webgpu-q/commit/48001faa1a7206ca6078ac6af1f028095ef4cd9d)
- `10:07` **fix(web,tests): viz survives no-WebGPU; swarm claims and test leaks** — +120 −50 — [`acbcaf4`](https://github.com/abgnydn/webgpu-q/commit/acbcaf4aee338b044cce5abe88aab0261609bf75)
- `10:07` **fix: correct module specs, dead options, and unreachable fast paths** — +79 −30 — [`3b08dfe`](https://github.com/abgnydn/webgpu-q/commit/3b08dfe3eea8d470f92b282b81a52b25ad4ce145)
- `09:02` **docs(bench): disclose E34's single-shot timing instead of implying 5w…** — +29 −3 — [`e3e8efa`](https://github.com/abgnydn/webgpu-q/commit/e3e8efa9503cd8df2b23af5c3044c5caa3abe0bf)
- `08:55` **fix(web,e2e): real links, real labels, falsifiable swarm artifacts** — +325 −488 — [`9a310e6`](https://github.com/abgnydn/webgpu-q/commit/9a310e6267214c7073b89eaf8b2feeb5eff3ba7b)
- `08:55` **fix: stop silently substituting — label, throw, or handle** — +102 −25 — [`46275fd`](https://github.com/abgnydn/webgpu-q/commit/46275fd453b169d6fcf2117e1a3974de390524d5)
- `08:55` **docs: retire superseded numbers and stop claiming e2e runs in CI** — +182 −44 — [`ccd2a05`](https://github.com/abgnydn/webgpu-q/commit/ccd2a05806dd2ddd16fea4e3708434734dd20525)
- `08:54` **fix(df): report B's real stride, not the kept-mode count** — +101 −3 — [`4ca951c`](https://github.com/abgnydn/webgpu-q/commit/4ca951c5e7df356cf6da7fdf74db62534e390da7)

## 2026-07-28

- `09:05` **deploy: HF Space lands on index.html, snapshot 2a7b175c88e2** — +3 −3 — [`1caa88d`](https://github.com/abgnydn/webgpu-q/commit/1caa88dbff3acb572145a1592724c1fd5d06602d)
- `09:05` **fix(learn): move the site nav above the header** — +19 −14 — [`2a7b175`](https://github.com/abgnydn/webgpu-q/commit/2a7b175c88e2e0cd6095c527b462608b932c7525)
- `08:55` **docs(deploy): record the bare-directory-URL breakage on HF Spaces** — +7 −0 — [`2e289da`](https://github.com/abgnydn/webgpu-q/commit/2e289daf65bed3e49127b97ab4f9c32390c92469)
- `08:54` **deploy: bump HF Space snapshot to cf8c39eb122f** — +1 −1 — [`87526ab`](https://github.com/abgnydn/webgpu-q/commit/87526ab9eebaf0517cb6de3bcedd8deb479e2493)
- `08:54` **fix(learn): link /experiments/index.html explicitly** — +3 −1 — [`cf8c39e`](https://github.com/abgnydn/webgpu-q/commit/cf8c39eb122fda7714c265b963bfa43812f25e48)
- `08:53` **deploy: bump HF Space snapshot to ec257087725b** — +1 −1 — [`65e67ef`](https://github.com/abgnydn/webgpu-q/commit/65e67ef95775daabaca4a18c889a06169f1faca3)
- `08:52` **fix(learn): give the lesson a route out — it was a dead end** — +12 −0 — [`ec25708`](https://github.com/abgnydn/webgpu-q/commit/ec257087725b2d5afc0687d202e0cbe6a606de4c)
- `07:07` **deploy: record the HF Space card and its deploy procedure** — +123 −0 — [`0228f5c`](https://github.com/abgnydn/webgpu-q/commit/0228f5c746b46ea0fbd862bba13ec67d4c06f8a4)

## 2026-07-06

- `11:27` **feat(learn): interactive education wedge — "why is water special?" (4…** — +1227 −23 — [`a6bf89c`](https://github.com/abgnydn/webgpu-q/commit/a6bf89ce0fa74ef419812f9726ca6c69d3d2f2df)
- `11:27` **Benchmark honesty (PySCF comparison is real) + WASM-SIMD GEMM lever (…** — +1740 −1 — [`6cd0397`](https://github.com/abgnydn/webgpu-q/commit/6cd0397dfb650015ba2864047268bf165b0e56b6)
- `11:26` **feat(screen): headless batch molecular screening + window.__webgpuq.s…** — +303 −0 — [`60818b2`](https://github.com/abgnydn/webgpu-q/commit/60818b265fa442f152cf7bdef623c23c032ecb1f)
