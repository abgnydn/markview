# Commits — markview

## 2026-12-29

- `03:39` **fix(pages): return 404 for missing assets without cache poisoning (#372)** — +67 −37 — [`e5c3a20`](https://github.com/abgnydn/markview/commit/e5c3a20219d18f3ada8a04aa32582dc7c82470d2)
- `02:27` **fix: surface retryable error when saving a shared copy fails (#371)** — +79 −14 — [`1e050eb`](https://github.com/abgnydn/markview/commit/1e050ebabd9cd70016102100aee8b60228efe018)
- `01:42` **fix: flush host collab edits when the tab becomes hidden (#370)** — +45 −2 — [`a14b49e`](https://github.com/abgnydn/markview/commit/a14b49e2393d7fb4724e2cd41fab1d19c0f14c2a)
- `01:21` **fix(a11y): summarize session participants for screen readers (#369)** — +32 −2 — [`028b97f`](https://github.com/abgnydn/markview/commit/028b97ffba937f6c897dcc97b4143b8d31a9852a)
- `01:00` **fix(a11y): give presence avatars accessible names (#368)** — +26 −0 — [`40d0b43`](https://github.com/abgnydn/markview/commit/40d0b437f3f6f3e74445b4ed6cbc85583b0d0a39)
- `00:40` **fix: preserve shared order and display names in saved copies (#367)** — +34 −12 — [`caa91ee`](https://github.com/abgnydn/markview/commit/caa91ee6f1f8efce126ac61da5d8457e77d215a2)
- `00:11` **ci: extend deploy edge-convergence gate to 22 minutes (#366)** — +9 −6 — [`db3d284`](https://github.com/abgnydn/markview/commit/db3d28484b539d598014409ff4b19ff35c5287ea)

## 2026-12-28

- `23:43` **fix: validate peer follow file ids before switching views (#365)** — +141 −3 — [`5989e02`](https://github.com/abgnydn/markview/commit/5989e0218b53e8d4bd85ace2dbcc030ce7fd19e7)
- `23:15` **fix(a11y): return focus to name button after inline edit (#364)** — +45 −0 — [`fcc0cfc`](https://github.com/abgnydn/markview/commit/fcc0cfcf4cd8acc94dcaccbcf9974395ab57731b)
- `22:49` **fix: prevent duplicate guest join attempts from double Enter (#363)** — +64 −4 — [`20a4d65`](https://github.com/abgnydn/markview/commit/20a4d6580a68eb6fedc7461bcf677b6acdb3af66)
- `22:10` **fix(a11y): focus collab session card on open and enlarge mobile contr…** — +125 −3 — [`add826c`](https://github.com/abgnydn/markview/commit/add826ce694b8f5bb2c5ae8c34d649c29fd4c9b0)
- `21:31` **fix(deps): actually install @codemirror/view 6.44.5 via override (#361)** — +7 −7 — [`8e4ea8e`](https://github.com/abgnydn/markview/commit/8e4ea8eea9bdb12a13af2ee078f9d46e2c7d0c0d)
- `20:44` **chore(deps): bump lucide-react from 1.31.0 to 1.96.0 (#357)** — +3 −3 — [`2f66193`](https://github.com/abgnydn/markview/commit/2f66193031403a789c2249c17d406114c59dbe50)
- `20:16` **chore(deps): bump docx from 9.7.1 to 9.21.0 (#358)** — +4 −18 — [`d7fc816`](https://github.com/abgnydn/markview/commit/d7fc8165f33ad485aa6a072a6650108ca76eb103)
- `20:07` **chore(deps-dev): bump @vitejs/plugin-react (#356)** — +3 −3 — [`2905c2c`](https://github.com/abgnydn/markview/commit/2905c2c7e1a6d3e590a594104f5e0d1414a7e6d0)
- `19:53` **fix: refresh shared transclusions when embedded notes change (#360)** — +132 −3 — [`af3dec4`](https://github.com/abgnydn/markview/commit/af3dec497ca19967b4b08caccb1004832894acf4)
- `18:58` **fix: let guests join empty shared workspaces and open the first added…** — +183 −5 — [`bc301da`](https://github.com/abgnydn/markview/commit/bc301dadc15e1732a77bcab74f036a8f74d00924)
- `18:11` **fix: toggle tasks in the note that owns them (#354)** — +617 −76 — [`f9425fd`](https://github.com/abgnydn/markview/commit/f9425fd3a5f6182641aa3403aa2de1bce827be57)
- `16:54` **fix: expand transclusions in static site export (#353)** — +41 −1 — [`ddccae2`](https://github.com/abgnydn/markview/commit/ddccae276da4d3255d8b94e7bbcc360d58100816)
- `16:30` **fix: prevent iOS zoom and enlarge mobile collab dialog controls (#352)** — +74 −0 — [`c9ba464`](https://github.com/abgnydn/markview/commit/c9ba46488facc1bbf4ee7956a6d06145b749513a)
- `16:09` **fix: resolve nested internal markdown link navigation (#351)** — +96 −6 — [`78f3cdf`](https://github.com/abgnydn/markview/commit/78f3cdfe1974f0a26f65795b5f9e32a1d4e8bc59)
- `16:04` **fix: align share dialog copy with signaling and peer transport (#350)** — +20 −2 — [`615cca2`](https://github.com/abgnydn/markview/commit/615cca29cc0b8ca23b49954c978ac83373798e6d)
- `15:55` **fix: restore styling and theme contrast on public docs/legal pages (#…** — +454 −50 — [`109159c`](https://github.com/abgnydn/markview/commit/109159cc730d74879e93194cdf6460927e1b21a0)
- `15:25` **fix: keep guest shared tree read-only (#348)** — +98 −14 — [`ba282dc`](https://github.com/abgnydn/markview/commit/ba282dc91f4895064d23644893b206b3932383c1)
- `14:54` **fix: align first-run welcome and collab copy with privacy boundaries …** — +63 −7 — [`1ad4c44`](https://github.com/abgnydn/markview/commit/1ad4c44f835d147f5baa5058896b29b7df50b4be)
- `14:44` **fix: expand shared transclusions in rendered exports (#346)** — +127 −30 — [`c5509f8`](https://github.com/abgnydn/markview/commit/c5509f8d8ad5ce49ae5a95862f90bad191c10b91)
- `14:28` **fix: offer the correct macOS desktop build architecture (#345)** — +304 −59 — [`1d92196`](https://github.com/abgnydn/markview/commit/1d921964c3660617bb138c6e0e861b6ed2d67817)
- `10:46` **docs: add contribution and good-first-issue onboarding links (#344)** — +25 −3 — [`161ac57`](https://github.com/abgnydn/markview/commit/161ac57f5dba61462f6c19253ce822348791bf5a)
- `10:11` **feat: add starter templates to docs onboarding (#343)** — +92 −2 — [`52457d1`](https://github.com/abgnydn/markview/commit/52457d19bd48b661346378c5dd571bb33771535f)
- `10:05` **feat: allow guest export of active shared doc only (#342)** — +117 −36 — [`1659840`](https://github.com/abgnydn/markview/commit/16598406c1ef506e1485f26c6f06f4db9ccb214e)
- `09:47` **fix: harmonize privacy boundaries and legal-page CTA consistency (#341)** — +80 −44 — [`793a4a0`](https://github.com/abgnydn/markview/commit/793a4a0b84cae68df4076a4699111b4be108c5af)
- `08:59` **feat: stage 1 guest collab editor and toolbar UX (#340)** — +176 −29 — [`a8f2308`](https://github.com/abgnydn/markview/commit/a8f2308ef04f94cb468e5c01a1499decbbee60c2)
- `08:56` **feat: make docs crawlable and improve landing mobile first action (#339)** — +134 −12 — [`fe6acdf`](https://github.com/abgnydn/markview/commit/fe6acdf0ae4b85d92fcd3bc8b6c15f7cab4d63d1)
- `07:58` **feat: add indexable docs getting-started route (#337)** — +252 −27 — [`6d86df8`](https://github.com/abgnydn/markview/commit/6d86df8a2f7c957392bca59b38a2b41bae107c00)
- `07:56` **fix: load collab dialog styles on cold join route (#338)** — +76 −0 — [`fc70201`](https://github.com/abgnydn/markview/commit/fc702018eac30ff75dca8b1967a01cb75df4200f)
- `07:08` **fix: resolve encoded and mixed-case internal markdown links (#335)** — +39 −4 — [`d3389e2`](https://github.com/abgnydn/markview/commit/d3389e28fee380f1098bcc3a65432bc3d8b0c8c4)
- `05:59` **fix: handle .markdown titles in shared links (#334)** — +31 −2 — [`14fcdd5`](https://github.com/abgnydn/markview/commit/14fcdd594a6380141709dc0413aadd70df07ed23)
- `04:58` **fix: normalize markdown extension for non-HTML exports (#333)** — +84 −10 — [`06bbc81`](https://github.com/abgnydn/markview/commit/06bbc81fe8f5d7c9afa152ca06c96061e78a6a98)
- `01:59` **fix-html-export-markdown-extension (#332)** — +42 −1 — [`38cf5fd`](https://github.com/abgnydn/markview/commit/38cf5fdca76353be8f0ab56f260ad0a2bdd48640)
- `01:02` **fix-static-site-markdown-labels (#331)** — +5 −2 — [`64fa036`](https://github.com/abgnydn/markview/commit/64fa0361461df43624684a49ad7c3e1bd3a4eaeb)
- `00:34` **fix-static-site-internal-markdown-links (#330)** — +173 −1 — [`76aaa75`](https://github.com/abgnydn/markview/commit/76aaa7529350b75fdaddeb33fae65bcec6b684d0)

## 2026-12-27

- `08:42` **Assert-one-toast-per-drop-host-and-guest (#329)** — +127 −0 — [`d4c7d0e`](https://github.com/abgnydn/markview/commit/d4c7d0e83880e33c59538be816f8df65b576ef03)
- `07:20` **Resolve-static-site-links-relative-to-page-folder (#328)** — +150 −5 — [`4ae8aba`](https://github.com/abgnydn/markview/commit/4ae8aba2a3dd908e1e80b8bffc74096cf1bdd842)
- `05:04` **Encode-static-site-filename-URL-delimiters (#327)** — +64 −2 — [`c733880`](https://github.com/abgnydn/markview/commit/c7338806e3bc4397a89836d1c603c0e5f6a0f6b4)
- `04:33` **Export-long-Markdown-extensions-as-HTML-pages (#326)** — +50 −1 — [`90ae6e0`](https://github.com/abgnydn/markview/commit/90ae6e01e62ae14a8f33cecd83a2e88d2cb8649e)
- `04:03` **Skip-file-updates-from-a-superseded-workspace (#325)** — +178 −4 — [`db50688`](https://github.com/abgnydn/markview/commit/db50688290fe42363bcdf0bbbd71f7390c8ca433)
- `03:03` **Skip-superseded-file-scroll-restores (#324)** — +116 −0 — [`f03ff96`](https://github.com/abgnydn/markview/commit/f03ff96073190a7992eeea76ef7898ef929ff01a)

## 2026-12-26

- `22:33` **Fix-stale-content-when-reselecting-an-open-file (#323)** — +95 −4 — [`6cf2720`](https://github.com/abgnydn/markview/commit/6cf2720c7103b5f1047099cb92dfc2cf4f5f5b11)
- `22:03` **docs: clarify standing approval for routine repository releases (#322)** — +1 −1 — [`7e0a0fd`](https://github.com/abgnydn/markview/commit/7e0a0fdde49bf7fc4dd3e147a6033bea03bfc917)
- `21:03` **fix-editor-handle-image-drop-paste-without-local-workspace (#321)** — +199 −5 — [`8301034`](https://github.com/abgnydn/markview/commit/83010340f07084d7833feba927cd227570edc46c)
