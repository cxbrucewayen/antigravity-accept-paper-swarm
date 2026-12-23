# Local Full-Matrix Real-Browser QA Report — Accept Paper Swarm Showcase (`v1.6`)

- **Date**: `2026-12-19`
- **QA Executor**: `@qa-tester`
- **QA Environment (`QA_ENV`)**: `local`
- **QA Verdict (`QA_VERDICT`)**: **`PASS`** (`GATE_STATUS: PASS`, **36 / 36 PASS**, `0 FAIL`, `0 BLOCKED`, `0 UNTESTED`)
- **Health Score**: **`100 / 100`** *(Round 1 baseline: `97 / 100` → 2 defects caught, fixed, rebuilt, and verified in Round 2 → Final: `100 / 100`)*
- **Design Integrity Hash**: `b552ad6afc32ca44646f4241b41b975581b6c09c6bb7eb71a9721f1f5124b2b3`
- **Targets Verified in Real Chromium (`gstack browse` & Playwright Chromium)**:
  1. Modular Static HTTP: `http://127.0.0.1:11588/showcase/index.html`
  2. Single-File Portable Bundle over HTTP: `http://127.0.0.1:11588/dist/accept-paper-swarm-showcase.html` (`317,147 bytes`)
  3. Modular Offline Dual-Protocol: `file:///g:/vscode/antigravity-accept-paper-swarm/showcase/index.html`
  4. Single-File Portable Offline Dual-Protocol: `file:///g:/vscode/antigravity-accept-paper-swarm/dist/accept-paper-swarm-showcase.html`

---

## 1. Health Score Breakdown (`gstack-qa` Rubric)

| Category | Weight | Round 1 | Final (Round 2) | Evidence Summary |
| :--- | :---: | :---: | :---: | :--- |
| **Console** | 15% | 100 | **100** | `0` Console Errors, `0` uncaught exceptions, `0` unhandled Promise rejections across all 36 flows, `F5` reloads, hash deep links, and `file://` loads |
| **Links** | 10% | 100 | **100** | `0` broken links; all `30` external HTTPS GitHub links (`1` nav + `1` footer + `22` acknowledgements + `6` sibling swarms) enforce `target="_blank" rel="noopener noreferrer"`; all `5` wayfinding anchors + brand capsule scroll smoothly |
| **Visual** | 10% | 85 | **100** | Deep-Space Aurora (`#060913`) & Daylight Glacier (`#EEF3FA`), `#ios26-liquid-refract` inline SVG refraction + `1px` Fresnel rim, Scenario ② 3-pane `#0000FF` / `#E66100` LaTeX PDF triptych, and `1440x900` / `768x1024` / `375x812` layouts all crisp after Round-2 `flex-shrink: 0` fix |
| **Functional** | 20% | 92 | **100** | All `36/36` cases (`TC-001`–`TC-036`) verified end-to-end including 8-state atomic `F5` persistence, strict enum/boolean sanitization (`"posterMode":"yes"` → `false`), `SecurityError` in-memory fallback, and `$HOME` / `$accept-paper-swarm` byte-for-byte preservation |
| **UX** | 15% | 100 | **100** | 3-tier zero-`alert()` clipboard pipeline (`navigator.clipboard` → offscreen `<textarea readonly>` `execCommand` → `Range` auto-select + `#F59E0B` amber well + inline hint + Dynamic Island `#lg-toast`), rapid-click timer debouncing, `0px` vertical jump on tab switches |
| **Performance** | 10% | 100 | **100** | `28/28` HTTP `200 OK` local requests, `0` `404`s, `0` external blocking Google Fonts / CDN calls, `0` cross-origin `localhost` leaks, `requestAnimationFrame`-gated pointer physics |
| **Content** | 5% | 100 | **100** | 100% recursive `zh`/`en` structural isomorphism, `0` banned internal jargon hits (`Wave 0-4`, `RL-1..12`, `TCB`, `Mode A..E`, etc.) and `0` AI slop words in main reading flow, `0` raw color Emojis (`30/30` dual-tone optical SVGs), `0` personal social solicitation |
| **Accessibility** | 15% | 100 | **100** | Measured WCAG AAA contrast `13.17:1–19.13:1` (Dark) & `12.98:1–16.89:1` (Light), visible `#skip-link` on first `Tab`, cyclic `ArrowLeft/Right/Home/End` roving `tabindex`, `Enter`/`Space` accordions, `63/63` tap targets `>= 44x44px`, full `prefers-reduced-motion: reduce` support |
| **Weighted Total** | **100%** | **97 / 100** | **100 / 100** | **All 36 sealed test cases PASS (`0 FAIL`, `0 UNTESTED`)** |

---

## 2. Defects Found in Round 1 & Verified Fixed in Round 2

### `ISSUE-001` (`TC-022` · Medium · Functional — Input Sanitization)
- **Symptom (Round 1)**: Writing an invalid enum payload `{"lang":"fr","theme":"neon","posterMode":"yes","painFilter":"all","activeScenario":"mode-z","activeTeamGroup":"group-99","activeHost":"cursor","activeShell":"zsh"}` into `localStorage['aps_showcase_state_v1']` and refreshing (`F5`) resulted in `window.__APS_BOOT_STATE__.posterMode === true` and `APSShowcaseApp.getState().posterMode === true` instead of falling back to default `false`.
- **Root Cause**: `showcase/index.html` (`#aps-boot-state`, line 43) used `Boolean(restored.posterMode)`, coercing non-boolean string `"yes"` to `true` before `app.js` hydrated state.
- **Fix & Round-2 Verification**: `@fe-dev-3` tightened `#aps-boot-state` and `app.js` to strict `typeof === 'boolean'` checking (plus non-plain-object JSON guard), and `@be-dev` rebuilt `dist/accept-paper-swarm-showcase.html` and added a V7 VM sandbox regression test. Re-tested in Chromium across both `showcase/index.html` and `dist/accept-paper-swarm-showcase.html` with malformed JSON, array JSON `[1,2,3]`, `"posterMode":"yes"`, and runtime XSS `setState`: all 8 keys sanitized cleanly to defaults (`posterMode: false`) with `0` console errors. **Status: `verified`**.

### `ISSUE-002` (`TC-031` · High · Visual / Responsive — `375x812` Mobile Handset)
- **Symptom (Round 1)**: At `375x812`, `.lg-segmented-btn, .lg-segmented > button, .lg-segmented > a` lacked `flex-shrink: 0` while keeping `white-space: nowrap` and `overflow: visible`. Inside `#scenario-tablist` (`347px`), all 5 buttons shrank to `55–69px` boxes while their `107–152px` labels bled across adjacent buttons into unreadable overlapping text and intercepted Playwright pointer clicks on `#tab-scenario-paper-revision`. In addition, `scroll-margin-top: 96px` was shorter than the 2-tier mobile sticky `#top-nav` (`174px`).
- **Fix & Round-2 Verification**: `@fe-dev-2` added `flex: 0 0 auto; flex-shrink: 0;` to `.lg-segmented-btn, .lg-segmented > button, .lg-segmented > a` in `showcase/styles/liquid-glass.css` and updated `@media (max-width: 1079px)` `scroll-padding-top` / `scroll-margin-top` to `196px` in `showcase/styles/layout.css`; `@be-dev` rebuilt `dist/accept-paper-swarm-showcase.html` and added a V5 CSS regression check. Re-tested in Chromium at `375x812` and `768x1024`: `scrollWidth === innerWidth` (`375 === 375`, `768 === 768`), all 5 segmented rails render full-width non-overlapping pills with smooth horizontal `scrollLeft` (`856px` on `#scenario-tablist`, `213px` on `#host-tablist`) and `0px` vertical scroll jump, real Playwright pointer clicks succeed on every tab, and all `63` visible interactive controls measure `>= 44x44px`. **Status: `verified`**.

---

## 3. Full-Window Real-Browser Screenshot Timeline

1. **Deep-Space Aurora Default Hero (`1440x900`)**:
   `<USER_HOME>/.gemini/antigravity/brain/5ed775d6-9203-4af0-890f-c0dc6ed4933a/showcase-01-hero-dark.png`
2. **Scenario ② 3-Pane Skeuomorphic LaTeX PDF Triptych (`1440x900`)**:
   `<USER_HOME>/.gemini/antigravity/brain/5ed775d6-9203-4af0-890f-c0dc6ed4933a/showcase-02-revision-triptych.png`
3. **Daylight Glacier Liquid Glass Theme (`1440x900`)**:
   `<USER_HOME>/.gemini/antigravity/brain/5ed775d6-9203-4af0-890f-c0dc6ed4933a/showcase-03-daylight-glacier.png`
4. **Mobile `375x812` Handset Responsive View (Post-Fix)**:
   `<USER_HOME>/.gemini/antigravity/brain/5ed775d6-9203-4af0-890f-c0dc6ed4933a/showcase-04-mobile-375.png`
5. **`TC-031` Mobile Segmented Rail Before / After Verification**:
   - Before fix: `<USER_HOME>/.gemini/antigravity/brain/5ed775d6-9203-4af0-890f-c0dc6ed4933a/tc031-mobile-tabs-overlap-fail.png`
   - After fix: `<USER_HOME>/.gemini/antigravity/brain/5ed775d6-9203-4af0-890f-c0dc6ed4933a/tc031-mobile-tabs-after-fix.png`

---

## 4. Exhaustive 36-Case Verification Matrix (`TC-001` – `TC-036`)

| ID | Category | Surface / Feature | Verdict | Key Real-Browser Evidence |
| :--- | :---: | :--- | :---: | :--- |
| `TC-001` | `happy` | Act 0 `#top-nav` Brand Capsule & GitHub Pill | **PASS** | Default `zh-CN`/`dark`/`posterMode=false`, sticky `top=14px` at `scrollY=9511`, smooth scroll back to `scrollY=0`, `noopener noreferrer`, `0` errors after `F5` |
| `TC-002` | `happy` | Act 0 `#nav-wayfinding` 5 Anchors & Scroll-Spy | **PASS** | Monotonic `--thumb-x` (`5px→90px→174px→265px→362px`), positive `--thumb-w`, accurate `IntersectionObserver` reverse scroll-spy, `F5` calibrated |
| `TC-003` | `happy` | Act 0 `#btn-toggle-lang` (`中 / EN`) | **PASS** | Instant 6-Act + meta + `#skip-link` bilingual switch without reload, thumb width recalibration, synchronous `#aps-boot-state` `F5` persistence |
| `TC-004` | `happy` | Act 0 `#btn-toggle-theme` (`深空 / 昼光`) | **PASS** | Toggled `#060913` ↔ `#EEF3FA` (`aria-pressed`, moon/sun SVG), zero-FOUC `#aps-boot-state` restoration across `F5` |
| `TC-005` | `happy` | Act 0 `#btn-toggle-poster` (`海报模式`) | **PASS** | Toggled `body[data-poster-mode]` `"true"`/`"false"`, Dynamic Island `#lg-toast[data-state="info"]`, `[data-poster-hide="true"]` suppression, `F5` persisted |
| `TC-006` | `happy` | Act 1 `#hero-cta-install` Copy + Scroll | **PASS** | Verbatim `zh` & `en` auto-install prompt copied, `.is-copied`, `#lg-toast[data-state="success"]`, smooth scroll to `#auto-install-pod`, survived `F5` |
| `TC-007` | `happy` | Act 1 `#hero-badges`, `#hero-pipeline` & Secondary CTA | **PASS** | 4 dual-tone SVG badges, 3 visible pipeline stages (3 inputs / 4 gates / 3 outputs), `0` raw Emoji, smooth jump to `#scenarios` |
| `TC-008` | `happy` | Act 2 `#pain-filter-bar` & 6 Contrast Cards | **PASS** | `compare` / `pain` / `solution` sliding thumb & exact column show/hide across all 6 pain cards, `painFilter="solution"` persisted across `F5` |
| `TC-009` | `happy` | Act 3 `#scenario-tablist` 5 Workflow Tabs | **PASS** | `①`–`⑤` plain-language tabs (`0` banned `Mode A..E`), `0px` vertical scroll jump on every switch, `activeScenario="paper-revision"` persisted across `F5` |
| `TC-010` | `happy` | Act 3 Scenario ② `#revision-pdf-triptych` | **PASS** | 3 skeuomorphic PDF sheets (`clean` 0 marks + `Table 2`, `marked` `rgb(0,0,255)` + `rgb(230,97,0)`, `response` `Fig. 4`/`Table 2`/`Page 6, Sec 3.2` + verbatim quote match in `zh` & `en`), hidden on `①/③/④/⑤` |
| `TC-011` | `happy` | Act 3 `#btn-copy-scenario-prompt` (All 5) | **PASS** | Exact `/swarm` prompt copied across all 5 scenarios (`deliverables/`, `inputs/my-paper/`, `deliverables/writing-standards/`, `deliverables/pdf-markdown/`, `references.bib`) + toast + `F5` |
| `TC-012` | `happy` | Act 4 `#team` 1+18=19 Specialists & 9 Accordions | **PASS** | 1 Managing Editor + 4 stages + 9 groups (`headSum=18`), sequential expand/collapse of 3 duty boxes (`maker`/`checker`/`redLine`), `group-6` persisted across `F5` |
| `TC-013` | `happy` | Act 4 Keyboard `Enter`/`Space` & 5 Emergencies | **PASS** | `Enter` (`group-3`) and `Space` (`group-7`, `0px` page scroll jump) activated native `<button>` accordions with solid `focus-visible`; 5 emergency cards in `zh` & `en` |
| `TC-014` | `happy` | Act 5 4 Bento Safeguards & 22 Open-Source Links | **PASS** | `wide`/`narrow`/`narrow`/`wide` 7:5 & 5:7 Bento spans; 22 static `.lg-ack-pill` GitHub links (`animation-name: none`, `noopener noreferrer`) |
| `TC-015` | `happy` | Act 5 `#geek-drawer` & Main-Flow Anti-Jargon | **PASS** | Closed by default (`open=false`) on load & `F5`, expands 17 CLI subcommands on click; main flow outside `#geek-drawer` has `0` jargon, `0` AI slop, `0` color Emoji |
| `TC-016` | `happy` | Act 6 `#host-tablist` (5 AI Hosts) & Copy | **PASS** | Switched `antigravity`, `claude-code`, `codex` (`$accept-paper-swarm`), `gemini-cli`, `aps-swarm` with `0px` scroll jump; copied host install cmd; persisted across `F5` |
| `TC-017` | `happy` | Act 6 `#auto-install-pod` Verbatim Prompt Copy | **PASS** | Preserved `~/.accept-paper-swarm/repo`, `$HOME\.accept-paper-swarm\repo`, `INSTALL.md`, `node scripts/install.mjs --force-reinstall` & exact copy in `zh` & `en` |
| `TC-018` | `happy` | Act 6 `#shell-tablist` PowerShell ↔ Bash & Copy | **PASS** | Switched `pwsh -ExecutionPolicy Bypass` ↔ `bash ./install.sh`, exact copy + success toast, persisted `activeShell="bash"` across `F5` |
| `TC-019` | `happy` | Act 6 `#folder-map` (6 Rows) & `#site-footer` | **PASS** | `my-paper-project/` + 6 rows (5 read-only + 1 clean-output), 6 sibling swarm GitHub links (`noopener noreferrer`), `0` personal social/donation clutter |
| `TC-020` | `happy` | Global 8-Key Non-Default Atomic `F5` Persistence | **PASS** | `en` + `light` + `posterMode=true` + `pain` + `paper-revision` + `group-8` + `codex` + `bash` restored atomically via `#aps-boot-state` across `F5` with `0` FOUC |
| `TC-021` | `validation_empty_error` | Rapid-Click & Timer Debounce Resilience | **PASS** | 5x copy burst (`<250ms`) & 6x tab/toggle burst (`<400ms`) cancelled prior timers cleanly: `0` stuck `.is-stretching`, clean `.is-copied` reset, `0` JS errors |
| `TC-022` | `validation_empty_error` | Corrupt JSON & Illegal Enum Sanitization | **PASS** | *(Fixed in Round 2)* Corrupt JSON, array JSON, `"posterMode":"yes"` + out-of-range enums, and runtime XSS `setState` all sanitized strictly to allowlisted defaults |
| `TC-023` | `validation_empty_error` | `localStorage` `SecurityError` In-Memory Fallback | **PASS** | Overriding `Storage.prototype.getItem/setItem` to throw `SecurityError` degraded seamlessly to `memoryState` across all 8 controls with `0` console errors |
| `TC-024` | `validation_empty_error` | 3-Tier Zero-Alert Clipboard Degradation | **PASS** | `0` `window.alert()` calls; Tier-2 `execCommand('copy')` succeeded; Tier-3 selected all 624 chars via `Range` + `#F59E0B` amber border + inline hint + `fallback` toast |
| `TC-025` | `validation_empty_error` | WAI-ARIA `#skip-link` & Cyclic Arrow/Home/End | **PASS** | First `Tab` focused visible `#skip-link` (`opacity: 1`) → `Enter` focused `#main-content`; cyclic `ArrowRight/Left/Home/End` worked on all 4 segmented bars |
| `TC-026` | `ui_states` | Dual-Theme WCAG AAA (`>=7:1`) & Backdrop Guard | **PASS** | `13.17:1–19.13:1` (Dark) & `12.98:1–16.89:1` (Light), `text-shadow: none` everywhere, outer `.lg-pod` refracts while inner `.lg-card` / liners have `backdrop-filter: none` |
| `TC-027` | `ui_states` | `#ios26-liquid-refract`, Fresnel Rim & `±2deg` Tilt | **PASS** | Inline SVG displacement filter + `data-refract="fallback"` blur, `1px` Fresnel mask, RAF pointer glint & tilt clamped to `[-1.92deg, +1.95deg]`, `0deg` reset on `pointerout` |
| `TC-028` | `ui_states` | Spring Physics `.is-stretching` & Resize Sync | **PASS** | `cubic-bezier(0.22, 1.38, 0.32, 1)` gel flight + `:active` `scale(0.96, 1.02)`, `ResizeObserver` recalibrated `--thumb-x`/`--thumb-w` within `0px` across `1440↔768` |
| `TC-029` | `ui_states` | Poster Compact Mode (`data-poster-mode="true"`) | **PASS** | `--section-gap: 32px`, `row-gap: 32px`, aurora orbs `paused`, all 9 `[data-poster-hide="true"]` elements hidden, 3-pane PDF triptych visible, pointer tilt locked at `0deg` |
| `TC-030` | `ui_states` | `@media (prefers-reduced-motion: reduce)` | **PASS** | Emulated in Chromium: orb `animation-name: none`, card `transform: none` (`0deg` tilt), `.is-stretching` skipped, calm `120ms ease-out` transitions |
| `TC-031` | `ui_states` | Responsive `768x1024` & `375x812` Choreography | **PASS** | *(Fixed in Round 2)* `scrollWidth === innerWidth` (`375` & `768`), `flex-shrink: 0` zero-overlap horizontal pill rails (`dy=0px`), `63/63` tap targets `>=44x44px`, `84%` PDF swipe carousel |
| `TC-032` | `auth_permission` | Public Zero-Auth & 30 External Links Security | **PASS** | Clean incognito HTTP `200`, `document.cookie === ""`, `0` `401/403`, exact `30` HTTPS GitHub anchors (`1+1+22+6`) with `target="_blank" rel="noopener noreferrer"` |
| `TC-033` | `auth_permission` | `Object.freeze` Immutability & Repo Boundary | **PASS** | Recursive `Object.isFrozen === true` on data & APIs (`TypeError` on strict write), `resolveContainedAsset` blocked `../` & `https://`, `0` modified bytes in protected repo paths |
| `TC-034` | `deploy_parity` | Static HTTP Parity & Hash Deep-Link `F5` | **PASS** | `28/28` HTTP `200 OK`, `0` `404`s, `0` external CDNs, `0` `localhost` leaks, `0` console/page errors across `#scenarios`, `#team`, `#quickstart` `F5` reloads |
| `TC-035` | `deploy_parity` | Offline `file://` & V1–V8 Automated Gate Suite | **PASS** | `0` `<script type="module">`, `file://` loaded cleanly with `0` CORS/console errors; `node showcase/verify-showcase.mjs` (`8/8` suites, `20/20` tests) & `npm run validate` exited `0` |
| `TC-036` | `deploy_parity` | Portable Single-File Bundle (`dist/...html`) | **PASS** | Rebuilt `dist/accept-paper-swarm-showcase.html` (`317,147 bytes`) verified over HTTP & `file://`: `0` external CSS/JS tags, `$HOME` & `$accept-paper-swarm` verbatim, full 8-state `F5` parity |
