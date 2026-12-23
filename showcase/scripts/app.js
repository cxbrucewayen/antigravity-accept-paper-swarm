/**
 * Accept Paper Swarm Showcase · Application State, Bilingual View Orchestration & 3-Tier Clipboard
 * Implements all 30 frozen dual-tone optical SVG icons (ICON_MAP), F5 persistent state with
 * in-memory fallback, accessible WAI-ARIA tablists/accordions, Scenario 2 3-pane LaTeX PDF
 * triptych rendering, and zero-alert 3-tier clipboard copy degradation.
 */
(function (globalScope) {
  'use strict';

  var win = globalScope || {};
  var doc = win.document || null;

  var STORAGE_KEY_DEFAULT = 'aps_showcase_state_v1';
  var ALLOWED_LANGS = ['zh', 'en'];
  var ALLOWED_THEMES = ['dark', 'light'];
  var ALLOWED_PAIN_FILTERS = ['compare', 'pain', 'solution'];
  var ALLOWED_SCENARIOS = ['full-paper', 'paper-revision', 'style-pack', 'pdf-to-md', 'bib-audit'];
  var ALLOWED_HOSTS = ['antigravity', 'claude-code', 'codex', 'gemini-cli', 'aps-swarm'];
  var ALLOWED_SHELLS = ['powershell', 'bash'];
  var ALLOWED_NAV_ANCHORS = ['pain-points', 'scenarios', 'team', 'guarantees', 'quickstart'];

  function wrapSvg(inner) {
    return (
      '<svg class="lg-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" ' +
      'aria-hidden="true" focusable="false">' +
      inner +
      '</svg>'
    );
  }

  /**
   * All 30 frozen dual-tone optical SVG icons (1.75px stroke + 0.16 core fill, zero raw emoji).
   */
  var ICON_MAP = Object.freeze({
    'crystal-logo': wrapSvg(
      '<polygon points="12,2.5 21,12 12,21.5 3,12" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
      '<polygon points="12,2.5 21,12 12,21.5 3,12" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/>' +
      '<path d="M3 12h18M12 2.5L8.2 12 12 21.5 15.8 12 12 2.5z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>'
    ),
    'shield-lock': wrapSvg(
      '<path d="M12 2.75l7.25 3.1v5.65c0 4.95-3.1 8.55-7.25 9.85-4.15-1.3-7.25-4.9-7.25-9.85V5.85L12 2.75z" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
      '<path d="M12 2.75l7.25 3.1v5.65c0 4.95-3.1 8.55-7.25 9.85-4.15-1.3-7.25-4.9-7.25-9.85V5.85L12 2.75z" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/>' +
      '<rect x="9.25" y="11" width="5.5" height="4.5" rx="1.2" stroke="currentColor" stroke-width="1.75"/>' +
      '<path d="M10.4 11V9.5a1.6 1.6 0 0 1 3.2 0V11" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>'
    ),
    'search-check': wrapSvg(
      '<circle cx="10.75" cy="10.75" r="6.5" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
      '<circle cx="10.75" cy="10.75" r="6.5" stroke="currentColor" stroke-width="1.75"/>' +
      '<path d="M15.6 15.6L20.5 20.5" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>' +
      '<path d="M8.2 10.8l1.8 1.8 3.3-3.4" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>'
    ),
    'eye-off': wrapSvg(
      '<path d="M2.5 12C4.6 7.8 8 5.75 12 5.75S19.4 7.8 21.5 12c-2.1 4.2-5.5 6.25-9.5 6.25S4.6 16.2 2.5 12z" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
      '<path d="M9.9 5.95A8.9 8.9 0 0 1 12 5.75c4 0 7.4 2.05 9.5 6.25a11.7 11.7 0 0 1-3.15 4.05M6.3 7.85A11.8 11.8 0 0 0 2.5 12c2.1 4.2 5.5 6.25 9.5 6.25 1.35 0 2.62-.24 3.8-.7" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M9.88 9.88a3 3 0 0 0 4.24 4.24" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>' +
      '<path d="M3.5 3.5l17 17" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>'
    ),
    'files-trio': wrapSvg(
      '<rect x="8.5" y="6.5" width="11" height="14" rx="2" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
      '<rect x="8.5" y="6.5" width="11" height="14" rx="2" stroke="currentColor" stroke-width="1.75"/>' +
      '<path d="M6 17.5H5.5a2 2 0 0 1-2-2v-10a2 2 0 0 1 2-2h7.5a2 2 0 0 1 2 2V6" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>' +
      '<path d="M11.5 11h5M11.5 14.25h5M11.5 17.25h3.2" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>'
    ),
    'copy': wrapSvg(
      '<rect x="9" y="8.5" width="11" height="12" rx="2.2" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
      '<rect x="9" y="8.5" width="11" height="12" rx="2.2" stroke="currentColor" stroke-width="1.75"/>' +
      '<path d="M6 15.5H5.4A1.9 1.9 0 0 1 3.5 13.6V5.4A1.9 1.9 0 0 1 5.4 3.5h8.2a1.9 1.9 0 0 1 1.9 1.9V6" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>'
    ),
    'check': wrapSvg(
      '<circle cx="12" cy="12" r="8.75" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
      '<circle cx="12" cy="12" r="8.75" stroke="currentColor" stroke-width="1.75"/>' +
      '<path d="M8.3 12.2l2.5 2.5 5-5.2" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>'
    ),
    'arrow-down': wrapSvg(
      '<circle cx="12" cy="12" r="8.75" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
      '<path d="M12 5.5v13M7.25 13.75L12 18.5l4.75-4.75" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>'
    ),
    'external-link': wrapSvg(
      '<rect x="4" y="5" width="15" height="15" rx="2.5" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
      '<path d="M13.5 4.5h6v6M19.25 4.75L10.5 13.5" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M18 13.5v4.25a1.75 1.75 0 0 1-1.75 1.75H6.25A1.75 1.75 0 0 1 4.5 17.75V7.75A1.75 1.75 0 0 1 6.25 6H10.5" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>'
    ),
    'github': wrapSvg(
      '<path d="M12 2.75a9.25 9.25 0 0 0-2.92 18.03c.46.08.63-.2.63-.44v-1.6c-2.57.56-3.11-1.1-3.11-1.1-.42-1.06-1.03-1.35-1.03-1.35-.84-.57.06-.56.06-.56.93.07 1.42.96 1.42.96.82 1.41 2.16 1 2.69.77.08-.6.32-1.01.58-1.24-2.05-.23-4.2-1.03-4.2-4.56 0-1.01.36-1.83.95-2.48-.1-.23-.41-1.17.09-2.44 0 0 .77-.25 2.53.95a8.77 8.77 0 0 1 4.62 0c1.76-1.2 2.53-.95 2.53-.95.5 1.27.19 2.21.09 2.44.59.65.95 1.47.95 2.48 0 3.54-2.16 4.32-4.22 4.55.33.29.63.85.63 1.72v2.55c0 .25.17.53.64.44A9.25 9.25 0 0 0 12 2.75z" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>'
    ),
    'sun': wrapSvg(
      '<circle cx="12" cy="12" r="4.25" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
      '<circle cx="12" cy="12" r="4.25" stroke="currentColor" stroke-width="1.75"/>' +
      '<path d="M12 2.75v2.1M12 19.15v2.1M2.75 12h2.1M19.15 12h2.1M5.45 5.45l1.5 1.5M17.05 17.05l1.5 1.5M18.55 5.45l-1.5 1.5M6.95 17.05l-1.5 1.5" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>'
    ),
    'moon': wrapSvg(
      '<path d="M19.75 14.35A7.85 7.85 0 0 1 9.65 4.25a7.86 7.86 0 1 0 10.1 10.1z" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/>'
    ),
    'frame-poster': wrapSvg(
      '<rect x="6.5" y="6.5" width="11" height="11" rx="1.8" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
      '<rect x="6.5" y="6.5" width="11" height="11" rx="1.8" stroke="currentColor" stroke-width="1.75"/>' +
      '<path d="M3.5 8V5.25A1.75 1.75 0 0 1 5.25 3.5H8M16 3.5h2.75A1.75 1.75 0 0 1 20.5 5.25V8M20.5 16v2.75a1.75 1.75 0 0 1-1.75 1.75H16M8 20.5H5.25A1.75 1.75 0 0 1 3.5 18.75V16" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>'
    ),
    'alert-octagon': wrapSvg(
      '<polygon points="8.1,3 15.9,3 21,8.1 21,15.9 15.9,21 8.1,21 3,15.9 3,8.1" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
      '<polygon points="8.1,3 15.9,3 21,8.1 21,15.9 15.9,21 8.1,21 3,15.9 3,8.1" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/>' +
      '<path d="M12 8v4.75" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>' +
      '<circle cx="12" cy="16" r="0.95" fill="currentColor"/>'
    ),
    'shield-check': wrapSvg(
      '<path d="M12 2.75l7.25 3.1v5.65c0 4.95-3.1 8.55-7.25 9.85-4.15-1.3-7.25-4.9-7.25-9.85V5.85L12 2.75z" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
      '<path d="M12 2.75l7.25 3.1v5.65c0 4.95-3.1 8.55-7.25 9.85-4.15-1.3-7.25-4.9-7.25-9.85V5.85L12 2.75z" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/>' +
      '<path d="M8.75 12.1l2.2 2.2 4.4-4.5" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>'
    ),
    'code-csv': wrapSvg(
      '<rect x="3.5" y="4" width="17" height="16" rx="2.4" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
      '<rect x="3.5" y="4" width="17" height="16" rx="2.4" stroke="currentColor" stroke-width="1.75"/>' +
      '<path d="M3.5 9.25h17M9.2 9.25V20" stroke="currentColor" stroke-width="1.75"/>' +
      '<path d="M13.25 13l-1.5 1.6 1.5 1.6M16.5 13l1.5 1.6-1.5 1.6" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>'
    ),
    'book-exemplar': wrapSvg(
      '<path d="M3.5 5.75A2.25 2.25 0 0 1 5.75 3.5H12v16H5.75A2.25 2.25 0 0 0 3.5 21V5.75z" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
      '<path d="M12 5.25C10.6 4.1 8.6 3.75 5.5 3.75A1.75 1.75 0 0 0 3.75 5.5v13c0 .97.78 1.75 1.75 1.75 3.1 0 5.1.35 6.5 1.5 1.4-1.15 3.4-1.5 6.5-1.5.97 0 1.75-.78 1.75-1.75v-13a1.75 1.75 0 0 0-1.75-1.75c-3.1 0-5.1.35-6.5 1.5z" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/>' +
      '<path d="M12 5.25v16" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>'
    ),
    'layout-template': wrapSvg(
      '<rect x="3.75" y="3.75" width="16.5" height="16.5" rx="2.4" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
      '<rect x="3.75" y="3.75" width="16.5" height="16.5" rx="2.4" stroke="currentColor" stroke-width="1.75"/>' +
      '<path d="M3.75 9h16.5M12 9v11.25" stroke="currentColor" stroke-width="1.75"/>'
    ),
    'sparkles-clean': wrapSvg(
      '<path d="M12 3l2.15 6.1L20.25 11.25l-6.1 2.15L12 19.5l-2.15-6.1-6.1-2.15 6.1-2.15L12 3z" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/>' +
      '<path d="M18.75 3.5v3M17.25 5h3M5.25 17.25v2.5M4 18.5h2.5" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>'
    ),
    'file-check': wrapSvg(
      '<path d="M6 3.5h8.2L18.5 7.8v11.7a1.75 1.75 0 0 1-1.75 1.75H6A1.75 1.75 0 0 1 4.25 19.5V5.25A1.75 1.75 0 0 1 6 3.5z" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/>' +
      '<path d="M14 3.5V8h4.5" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/>' +
      '<path d="M8.75 14.1l2.1 2.15 4.4-4.5" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>'
    ),
    'file-diff': wrapSvg(
      '<path d="M6 3.5h8.2L18.5 7.8v11.7a1.75 1.75 0 0 1-1.75 1.75H6A1.75 1.75 0 0 1 4.25 19.5V5.25A1.75 1.75 0 0 1 6 3.5z" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/>' +
      '<path d="M14 3.5V8h4.5" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/>' +
      '<path d="M11.35 10.5v4.3M9.2 12.65h4.3M9.2 17h4.3" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>'
    ),
    'mail-reply': wrapSvg(
      '<rect x="3.5" y="5.25" width="17" height="13.5" rx="2.3" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
      '<rect x="3.5" y="5.25" width="17" height="13.5" rx="2.3" stroke="currentColor" stroke-width="1.75"/>' +
      '<path d="M4.2 6.2L12 12l7.8-5.8" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M9.5 15.75H15M9.5 15.75l1.9-1.8M9.5 15.75l1.9 1.8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>'
    ),
    'pen-paper': wrapSvg(
      '<path d="M5.75 3.75h8.75v16.5H5.75A1.75 1.75 0 0 1 4 18.5V5.5a1.75 1.75 0 0 1 1.75-1.75z" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
      '<path d="M14 3.75H5.75A1.75 1.75 0 0 0 4 5.5v13a1.75 1.75 0 0 0 1.75 1.75h10.5A1.75 1.75 0 0 0 18 18.5v-5.25" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>' +
      '<path d="M17.6 3.9a1.65 1.65 0 0 1 2.34 2.34L12.3 13.9l-3.2.85.85-3.2 7.65-7.65z" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/>'
    ),
    'git-revision': wrapSvg(
      '<circle cx="7" cy="6" r="2.25" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.75"/>' +
      '<circle cx="7" cy="18" r="2.25" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.75"/>' +
      '<circle cx="17" cy="9" r="2.25" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.75"/>' +
      '<path d="M7 8.25v7.5M17 11.25c0 3.5-2.5 4.75-10 4.75" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>'
    ),
    'layers-playbook': wrapSvg(
      '<polygon points="12,3.5 20.5,8 12,12.5 3.5,8" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/>' +
      '<path d="M3.5 12.25L12 16.75l8.5-4.5M3.5 16.25L12 20.75l8.5-4.5" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>'
    ),
    'file-markdown': wrapSvg(
      '<rect x="3.25" y="5.25" width="17.5" height="13.5" rx="2.3" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.75"/>' +
      '<path d="M6.5 15V9l2.4 2.8L11.3 9v6M16.2 9.25v5.5M14.3 13l1.9 2 1.9-2" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>'
    ),
    'bib-audit': wrapSvg(
      '<rect x="4.5" y="3.5" width="15" height="17" rx="2.2" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.75"/>' +
      '<path d="M8.5 3.5v6.25l2.25-1.6 2.25 1.6V3.5" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/>' +
      '<path d="M9 15.1l1.9 1.9 4.1-4.1" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>'
    ),
    'compass-editor': wrapSvg(
      '<circle cx="12" cy="12" r="8.75" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.75"/>' +
      '<polygon points="15.8,8.2 13.5,13.5 8.2,15.8 10.5,10.5" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/>'
    ),
    'users-pair': wrapSvg(
      '<circle cx="9.25" cy="8.5" r="3" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.75"/>' +
      '<path d="M3.75 18.75c0-2.75 2.45-4.75 5.5-4.75s5.5 2 5.5 4.75" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>' +
      '<circle cx="16.25" cy="9.25" r="2.35" stroke="currentColor" stroke-width="1.75"/>' +
      '<path d="M16.5 14.35c2.2.2 3.75 1.75 3.75 4.15" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>'
    ),
    'terminal-cli': wrapSvg(
      '<rect x="3.25" y="4.5" width="17.5" height="15" rx="2.4" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.75"/>' +
      '<path d="M7.25 9.5L10.5 12l-3.25 2.5M12.5 14.75h4.25" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>'
    )
  });

  function renderIcon(key) {
    if (key && Object.prototype.hasOwnProperty.call(ICON_MAP, key)) {
      return ICON_MAP[key];
    }
    return ICON_MAP['crystal-logo'];
  }

  function escapeHtml(raw) {
    return String(raw == null ? '' : raw)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function inList(list, value, fallback) {
    return list.indexOf(value) >= 0 ? value : fallback;
  }

  function isReducedMotion() {
    try {
      return Boolean(
        win.matchMedia &&
        win.matchMedia('(prefers-reduced-motion: reduce)').matches
      );
    } catch (_err) {
      return false;
    }
  }

  function getData() {
    return (win && win.APS_SHOWCASE_DATA) ? win.APS_SHOWCASE_DATA : null;
  }

  function getDefaults(data) {
    var meta = (data && data.meta) ? data.meta : {};
    return {
      lang: inList(ALLOWED_LANGS, meta.defaultLang, 'zh'),
      theme: inList(ALLOWED_THEMES, meta.defaultTheme, 'dark'),
      posterMode: Boolean(meta.defaultPosterMode),
      painFilter: inList(ALLOWED_PAIN_FILTERS, meta.defaultPainFilter, 'compare'),
      activeScenario: inList(ALLOWED_SCENARIOS, meta.defaultScenarioId, 'full-paper'),
      activeTeamGroup: (typeof meta.defaultTeamGroupId === 'string' && /^group-[1-9]$/.test(meta.defaultTeamGroupId))
        ? meta.defaultTeamGroupId
        : 'group-1',
      activeHost: inList(ALLOWED_HOSTS, meta.defaultHostId, 'antigravity'),
      activeShell: inList(ALLOWED_SHELLS, meta.defaultShellId, 'powershell')
    };
  }

  function sanitizeState(candidate, defaults) {
    var base = defaults || getDefaults(getData());
    var src = candidate && typeof candidate === 'object' ? candidate : {};
    return {
      lang: inList(ALLOWED_LANGS, src.lang, base.lang),
      theme: inList(ALLOWED_THEMES, src.theme, base.theme),
      posterMode: typeof src.posterMode === 'boolean' ? src.posterMode : Boolean(base.posterMode),
      painFilter: inList(ALLOWED_PAIN_FILTERS, src.painFilter, base.painFilter),
      activeScenario: inList(ALLOWED_SCENARIOS, src.activeScenario, base.activeScenario),
      activeTeamGroup: (typeof src.activeTeamGroup === 'string' && /^group-[1-9]$/.test(src.activeTeamGroup))
        ? src.activeTeamGroup
        : base.activeTeamGroup,
      activeHost: inList(ALLOWED_HOSTS, src.activeHost, base.activeHost),
      activeShell: inList(ALLOWED_SHELLS, src.activeShell, base.activeShell)
    };
  }

  function getStorageKey() {
    var data = getData();
    return (data && data.meta && data.meta.storageKey) ? data.meta.storageKey : STORAGE_KEY_DEFAULT;
  }

  /* ---------------- Single-Owner State Store (localStorage + In-Memory Fallback) ---------------- */
  var memoryState = sanitizeState(win.__APS_BOOT_STATE__ || null, getDefaults(getData()));
  var activeNavAnchor = 'pain-points';
  var collapsedTeamGroup = null;
  var scrollSpyPausedUntil = 0;
  var toastTimerId = 0;
  var heroGateAnimated = false;
  var appInitialized = false;

  function loadPersistedState() {
    var defaults = getDefaults(getData());
    var boot = win.__APS_BOOT_STATE__ || {};
    var stored = {};
    try {
      if (win.localStorage && typeof win.localStorage.getItem === 'function') {
        var raw = win.localStorage.getItem(getStorageKey());
        if (raw) {
          var parsed = JSON.parse(raw);
          stored = (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
        }
      }
    } catch (_err) {
      stored = {};
    }
    var merged = {
      lang: stored.lang !== undefined ? stored.lang : boot.lang,
      theme: stored.theme !== undefined ? stored.theme : boot.theme,
      posterMode: stored.posterMode !== undefined ? stored.posterMode : boot.posterMode,
      painFilter: stored.painFilter !== undefined ? stored.painFilter : boot.painFilter,
      activeScenario: stored.activeScenario !== undefined ? stored.activeScenario : boot.activeScenario,
      activeTeamGroup: stored.activeTeamGroup !== undefined ? stored.activeTeamGroup : boot.activeTeamGroup,
      activeHost: stored.activeHost !== undefined ? stored.activeHost : boot.activeHost,
      activeShell: stored.activeShell !== undefined ? stored.activeShell : boot.activeShell
    };
    memoryState = sanitizeState(merged, defaults);
    return memoryState;
  }

  function persistState() {
    try {
      if (win.localStorage && typeof win.localStorage.setItem === 'function') {
        win.localStorage.setItem(getStorageKey(), JSON.stringify(memoryState));
      }
    } catch (_err) {
      // SecurityError / QuotaExceededError under strict file:// privacy mode degrades cleanly to memoryState
    }
  }

  function getState() {
    return Object.freeze({
      lang: memoryState.lang,
      theme: memoryState.theme,
      posterMode: memoryState.posterMode,
      painFilter: memoryState.painFilter,
      activeScenario: memoryState.activeScenario,
      activeTeamGroup: memoryState.activeTeamGroup,
      activeHost: memoryState.activeHost,
      activeShell: memoryState.activeShell
    });
  }

  function byId(id) {
    if (!doc || typeof doc.getElementById !== 'function') return null;
    return doc.getElementById(id);
  }

  function setText(id, text) {
    var el = byId(id);
    if (el) el.textContent = text == null ? '' : String(text);
  }

  function setHtml(id, html) {
    var el = byId(id);
    if (el) el.innerHTML = html;
  }

  function setMetaContent(selector, content) {
    if (!doc || typeof doc.querySelector !== 'function') return;
    var el = doc.querySelector(selector);
    if (el && typeof el.setAttribute === 'function') {
      el.setAttribute('content', content);
    }
  }

  function getActiveLocale() {
    var data = getData();
    if (!data) return null;
    return data[memoryState.lang] || data.zh || data.en || null;
  }

  /* ---------------- Root Attributes & Head Synchronization ---------------- */
  function syncRootAttributes() {
    if (!doc) return;
    var root = doc.documentElement;
    if (root && typeof root.setAttribute === 'function') {
      root.setAttribute('data-theme', memoryState.theme);
      root.setAttribute('data-lang', memoryState.lang);
      root.setAttribute('lang', memoryState.lang === 'en' ? 'en' : 'zh-CN');
    }
    if (doc.body && typeof doc.body.setAttribute === 'function') {
      doc.body.setAttribute('data-poster-mode', memoryState.posterMode ? 'true' : 'false');
    }

    var locale = getActiveLocale();
    if (locale && locale.ui) {
      if (typeof doc.title === 'string') {
        doc.title = locale.ui.pageTitle;
      }
      setMetaContent('meta[name="description"]', locale.ui.pageDescription);
      setMetaContent('meta[property="og:title"]', locale.ui.pageTitle);
      setMetaContent('meta[property="og:description"]', locale.ui.pageDescription);
      setText('skip-link', locale.ui.skipToContent);
    }
  }

  /* ---------------- Dynamic Island Gel Toast ---------------- */
  function showToast(message, toastState, iconKey, durationMs) {
    var toast = byId('lg-toast');
    if (!toast) return;
    if (toastTimerId) {
      clearTimeout(toastTimerId);
      toastTimerId = 0;
    }

    var iconEl = byId('lg-toast-icon');
    var textEl = byId('lg-toast-text');
    if (iconEl) iconEl.innerHTML = renderIcon(iconKey || 'check');
    if (textEl) textEl.textContent = message || '';

    var nextState = toastState || 'info';
    toast.setAttribute('data-state', nextState);
    toast.setAttribute('aria-hidden', 'false');
    if (toast.classList) toast.classList.add('is-visible');

    var ttl = typeof durationMs === 'number' ? durationMs : 2800;
    toastTimerId = setTimeout(function () {
      toast.setAttribute('data-state', 'idle');
      toast.setAttribute('aria-hidden', 'true');
      if (toast.classList) toast.classList.remove('is-visible');
      toastTimerId = 0;
    }, ttl);
  }

  /* ---------------- Act 0: Floating Pill Navbar Rendering ---------------- */
  function renderNavbar(locale, meta) {
    if (!locale || !locale.nav || !locale.ui) return;
    var nav = locale.nav;
    var ui = locale.ui;

    var brandLink = byId('nav-brand-link');
    if (brandLink) {
      brandLink.setAttribute('aria-label', nav.backToTopAria);
    }
    setHtml('nav-brand-icon', renderIcon('crystal-logo'));
    setText('nav-brand-name', nav.brandName);
    setText('nav-version-pill', nav.versionBadge);

    var wayfinding = byId('nav-wayfinding');
    if (wayfinding && Array.isArray(nav.anchors)) {
      wayfinding.setAttribute('aria-label', memoryState.lang === 'en' ? 'Section navigation' : '页面章节导航');
      var linksHtml = '<span class="lg-segmented-thumb lg-refract lg-fresnel-rim" aria-hidden="true"></span>';
      for (var i = 0; i < nav.anchors.length; i += 1) {
        var item = nav.anchors[i];
        var isCurrent = item.id === activeNavAnchor;
        linksHtml +=
          '<a class="lg-segmented-btn' + (isCurrent ? ' is-active' : '') + '" ' +
          'href="' + escapeHtml(item.href) + '" ' +
          'data-nav-anchor="' + escapeHtml(item.id) + '">' +
          escapeHtml(item.label) +
          '</a>';
      }
      wayfinding.innerHTML = linksHtml;
    }

    var langBtn = byId('btn-toggle-lang');
    if (langBtn) {
      langBtn.setAttribute('aria-label', ui.langSwitchAria);
      var zhActive = memoryState.lang === 'zh';
      langBtn.innerHTML =
        '<span class="lg-lang-opt' + (zhActive ? ' is-active' : '') + '" data-lang-opt="zh">' +
        escapeHtml(nav.langToggle.zhLabel) +
        '</span>' +
        '<span class="lg-lang-sep" aria-hidden="true">/</span>' +
        '<span class="lg-lang-opt' + (!zhActive ? ' is-active' : '') + '" data-lang-opt="en">' +
        escapeHtml(nav.langToggle.enLabel) +
        '</span>';
    }

    var themeBtn = byId('btn-toggle-theme');
    if (themeBtn) {
      var isLight = memoryState.theme === 'light';
      themeBtn.setAttribute('aria-label', ui.themeSwitchAria);
      themeBtn.setAttribute('aria-pressed', isLight ? 'true' : 'false');
      setHtml('theme-toggle-icon', renderIcon(isLight ? 'sun' : 'moon'));
      setText('theme-toggle-label', isLight ? nav.themeToggle.lightLabel : nav.themeToggle.darkLabel);
    }

    var posterBtn = byId('btn-toggle-poster');
    if (posterBtn) {
      posterBtn.setAttribute('aria-label', ui.posterSwitchAria);
      posterBtn.setAttribute('aria-pressed', memoryState.posterMode ? 'true' : 'false');
      if (posterBtn.classList) {
        posterBtn.classList.toggle('is-active', Boolean(memoryState.posterMode));
      }
      setHtml('poster-toggle-icon', renderIcon('frame-poster'));
      setText(
        'poster-toggle-label',
        memoryState.posterMode ? nav.posterToggle.activeLabel : nav.posterToggle.label
      );
    }

    var ghLink = byId('nav-github-link');
    if (ghLink) {
      ghLink.setAttribute('href', (meta && meta.repoUrl) || 'https://github.com/cxbrucewayen/antigravity-accept-paper-swarm');
      ghLink.setAttribute('aria-label', ui.githubLinkAria);
      setHtml('nav-github-icon', renderIcon('github'));
      setText('nav-github-label', nav.githubLabel);
    }
  }

  /* ---------------- Act 1: Hero Stage & 3-Stage Refraction Pipeline ---------------- */
  function renderHero(locale) {
    if (!locale || !locale.hero) return;
    var hero = locale.hero;

    setText('hero-eyebrow', hero.eyebrow);
    var headingEl = byId('hero-heading');
    if (headingEl && Array.isArray(hero.headlineLines)) {
      headingEl.innerHTML =
        escapeHtml(hero.headlineLines[0] || '') +
        '<br>' +
        escapeHtml(hero.headlineLines[1] || '');
    }
    setText('hero-subheadline', hero.subheadline);

    var badgesEl = byId('hero-badges');
    if (badgesEl && Array.isArray(hero.badges)) {
      var badgesHtml = '';
      for (var i = 0; i < hero.badges.length; i += 1) {
        var b = hero.badges[i];
        badgesHtml +=
          '<li class="lg-chip lg-hero-badge" data-badge-id="' + escapeHtml(b.id) + '">' +
          renderIcon(b.icon) +
          '<span>' + escapeHtml(b.label) + '</span>' +
          '</li>';
      }
      badgesEl.innerHTML = badgesHtml;
    }

    var primaryCta = byId('hero-cta-install');
    if (primaryCta && hero.primaryCta) {
      if (!primaryCta.classList || !primaryCta.classList.contains('is-copied')) {
        primaryCta.innerHTML =
          renderIcon(hero.primaryCta.icon || 'copy') +
          '<span>' + escapeHtml(hero.primaryCta.label) + '</span>';
      }
      primaryCta.setAttribute('data-default-label', hero.primaryCta.label);
      primaryCta.setAttribute('data-default-icon', hero.primaryCta.icon || 'copy');
    }

    var secondaryCta = byId('hero-cta-scenarios');
    if (secondaryCta && hero.secondaryCta) {
      secondaryCta.setAttribute('href', hero.secondaryCta.href || '#scenarios');
      secondaryCta.innerHTML =
        renderIcon(hero.secondaryCta.icon || 'arrow-down') +
        '<span>' + escapeHtml(hero.secondaryCta.label) + '</span>';
    }

    var pipeEl = byId('hero-pipeline');
    if (pipeEl && hero.pipeline) {
      var pipe = hero.pipeline;
      pipeEl.setAttribute('aria-label', pipe.ariaLabel || '');

      var inputItemsHtml = '';
      var inItems = (pipe.inputPod && pipe.inputPod.items) || [];
      for (var j = 0; j < inItems.length; j += 1) {
        inputItemsHtml +=
          '<li class="lg-pipeline-item">' +
          renderIcon(inItems[j].icon) +
          '<div class="lg-pipeline-item-text">' +
          '<strong>' + escapeHtml(inItems[j].title) + '</strong>' +
          '<span>' + escapeHtml(inItems[j].detail) + '</span>' +
          '</div>' +
          '</li>';
      }

      var gatesHtml = '';
      var gates = (pipe.gatesPod && pipe.gatesPod.gates) || [];
      for (var k = 0; k < gates.length; k += 1) {
        gatesHtml +=
          '<div class="lg-gate-pill lg-reading-liner" data-gate-step="' + escapeHtml(gates[k].step) + '">' +
          '<span class="lg-gate-step">' + escapeHtml(gates[k].step) + '</span>' +
          renderIcon(gates[k].icon) +
          '<span class="lg-gate-label">' + escapeHtml(gates[k].label) + '</span>' +
          '</div>';
      }

      var outItemsHtml = '';
      var outItems = (pipe.outputPod && pipe.outputPod.items) || [];
      for (var m = 0; m < outItems.length; m += 1) {
        outItemsHtml +=
          '<li class="lg-pipeline-item">' +
          renderIcon(outItems[m].icon) +
          '<div class="lg-pipeline-item-text">' +
          '<strong>' + escapeHtml(outItems[m].title) + '</strong>' +
          '<span class="lg-chip lg-badge-output">' + escapeHtml(outItems[m].tag) + '</span>' +
          '</div>' +
          '</li>';
      }

      pipeEl.innerHTML =
        '<div class="lg-pipeline-stage" data-pipeline-stage="input">' +
        '<div class="lg-pipeline-head lg-pipeline-stage-head">' +
        '<span class="lg-pipeline-step-tag lg-step-tag">' + escapeHtml(pipe.inputPod.stepTag) + '</span>' +
        '<h3 class="lg-pipeline-title lg-stage-name">' + renderIcon(pipe.inputPod.icon) + '<span>' + escapeHtml(pipe.inputPod.title) + '</span></h3>' +
        '<span class="lg-chip lg-badge-readonly">' + escapeHtml(pipe.inputPod.lockBadge) + '</span>' +
        '</div>' +
        '<ul class="lg-pipeline-list" role="list">' + inputItemsHtml + '</ul>' +
        '</div>' +
        '<div class="lg-pipeline-stage" data-pipeline-stage="gates">' +
        '<div class="lg-pipeline-head lg-pipeline-stage-head">' +
        '<span class="lg-pipeline-step-tag lg-step-tag">' + escapeHtml(pipe.gatesPod.stepTag) + '</span>' +
        '<h3 class="lg-pipeline-title lg-stage-name"><span>' + escapeHtml(pipe.gatesPod.title) + '</span></h3>' +
        '<span class="lg-chip lg-badge-solve">' + escapeHtml(pipe.gatesPod.statusBadge) + '</span>' +
        '</div>' +
        '<div class="lg-pipeline-gates">' + gatesHtml + '</div>' +
        '</div>' +
        '<div class="lg-pipeline-stage" data-pipeline-stage="output">' +
        '<div class="lg-pipeline-head lg-pipeline-stage-head">' +
        '<span class="lg-pipeline-step-tag lg-step-tag">' + escapeHtml(pipe.outputPod.stepTag) + '</span>' +
        '<h3 class="lg-pipeline-title lg-stage-name">' + renderIcon(pipe.outputPod.icon) + '<span>' + escapeHtml(pipe.outputPod.title) + '</span></h3>' +
        '<span class="lg-chip lg-badge-output">' + escapeHtml(pipe.outputPod.cleanBadge) + '</span>' +
        '</div>' +
        '<ul class="lg-pipeline-list" role="list">' + outItemsHtml + '</ul>' +
        '</div>';

      triggerHeroGatePulseOnce(pipeEl);
    }
  }

  function triggerHeroGatePulseOnce(pipeEl) {
    if (heroGateAnimated || isReducedMotion() || memoryState.posterMode) return;
    heroGateAnimated = true;
    var pills = pipeEl.querySelectorAll('.lg-gate-pill');
    for (var i = 0; i < pills.length; i += 1) {
      (function (pill, idx) {
        setTimeout(function () {
          if (!pill || !pill.classList || isReducedMotion() || memoryState.posterMode) return;
          pill.classList.add('is-active');
          setTimeout(function () {
            if (pill && pill.classList) pill.classList.remove('is-active');
          }, 340);
        }, 120 + idx * 240);
      })(pills[i], i);
    }
  }

  /* ---------------- Act 2: 6 Pain-Point Contrast Pod ---------------- */
  function renderPainPoints(locale) {
    if (!locale || !locale.painSection || !Array.isArray(locale.painPoints)) return;
    var meta = locale.painSection;

    setText('pain-eyebrow', meta.eyebrow);
    setText('pain-heading', meta.title);
    setText('pain-subtitle', meta.subtitle);

    var filterBar = byId('pain-filter-bar');
    if (filterBar && Array.isArray(meta.filters)) {
      var barHtml = '<span class="lg-segmented-thumb lg-refract lg-fresnel-rim" aria-hidden="true"></span>';
      for (var i = 0; i < meta.filters.length; i += 1) {
        var f = meta.filters[i];
        var active = f.id === memoryState.painFilter;
        barHtml +=
          '<button type="button" class="lg-segmented-btn' + (active ? ' is-active' : '') + '" ' +
          'data-pain-filter-btn="' + escapeHtml(f.id) + '" ' +
          'aria-pressed="' + (active ? 'true' : 'false') + '">' +
          escapeHtml(f.label) +
          '</button>';
      }
      filterBar.innerHTML = barHtml;
    }

    var painGrid = byId('pain-grid');
    if (painGrid) {
      painGrid.setAttribute('data-pain-filter', memoryState.painFilter);
      var cardsHtml = '';
      for (var j = 0; j < locale.painPoints.length; j += 1) {
        var card = locale.painPoints[j];
        cardsHtml +=
          '<article class="lg-card lg-surface lg-fresnel-rim lg-pain-card" data-liquid-card data-pain-id="' + escapeHtml(card.id) + '">' +
          '<header class="lg-pain-card-head">' +
          '<span class="lg-index-pill">' + escapeHtml(card.indexLabel) + '</span>' +
          renderIcon(card.icon) +
          '<h3 class="lg-card-title">' + escapeHtml(card.title) + '</h3>' +
          '</header>' +
          '<div class="lg-pain-pair">' +
          '<div class="lg-reading-liner lg-pain-side lg-pain-side--pain is-pain" data-side="pain" data-pain-side="pain">' +
          '<div class="lg-pain-badge-row">' +
          '<span class="lg-chip lg-badge-pain">' + renderIcon('alert-octagon') + '<span>' + escapeHtml(meta.singleAiBadge) + '</span></span>' +
          '</div>' +
          '<p class="lg-pain-copy">' + escapeHtml(card.painText) + '</p>' +
          '</div>' +
          '<div class="lg-reading-liner lg-pain-side lg-pain-side--solution lg-pain-side--solve is-solution" data-side="solution" data-pain-side="solution">' +
          '<div class="lg-pain-badge-row">' +
          '<span class="lg-chip lg-badge-solve">' + renderIcon('shield-check') + '<span>' + escapeHtml(meta.teamBadge) + '</span></span>' +
          '</div>' +
          '<p class="lg-solve-copy"><strong>' + escapeHtml(card.solveLead) + '</strong> ' + escapeHtml(card.solveText) + '</p>' +
          '</div>' +
          '</div>' +
          '</article>';
      }
      painGrid.innerHTML = cardsHtml;
    }
  }

  function updatePainFilterOnly(animateThumb) {
    var painGrid = byId('pain-grid');
    if (painGrid) {
      painGrid.setAttribute('data-pain-filter', memoryState.painFilter);
    }
    var filterBar = byId('pain-filter-bar');
    if (filterBar) {
      var btns = filterBar.querySelectorAll('[data-pain-filter-btn]');
      for (var i = 0; i < btns.length; i += 1) {
        var isMatch = btns[i].getAttribute('data-pain-filter-btn') === memoryState.painFilter;
        btns[i].setAttribute('aria-pressed', isMatch ? 'true' : 'false');
        if (btns[i].classList) btns[i].classList.toggle('is-active', isMatch);
      }
      if (win.APSLiquidPhysics) {
        win.APSLiquidPhysics.syncSegmented(filterBar, { animate: Boolean(animateThumb) });
      }
    }
  }

  /* ---------------- Act 3: 5 Everyday Research Scenarios & 3-Pane PDF Triptych ---------------- */
  function renderPdfTriptychSheet(sheet) {
    if (!sheet) return '';
    if (sheet.kind === 'clean') {
      var rowsHtml = '';
      var rows = Array.isArray(sheet.tableRows) ? sheet.tableRows : [];
      for (var r = 0; r < rows.length; r += 1) {
        var cells = Array.isArray(rows[r]) ? rows[r] : [];
        var tag = r === 0 ? 'th' : 'td';
        rowsHtml += '<tr>';
        for (var c = 0; c < cells.length; c += 1) {
          rowsHtml += '<' + tag + '>' + escapeHtml(cells[c]) + '</' + tag + '>';
        }
        rowsHtml += '</tr>';
      }
      return (
        '<article class="lg-pdf-sheet" data-kind="clean" data-pdf-kind="clean">' +
        '<header class="lg-pdf-header">' +
        '<span class="lg-pdf-file">' + renderIcon(sheet.icon || 'file-check') + '<code class="lg-pdf-filename">' + escapeHtml(sheet.fileName) + '</code></span>' +
        '<span class="lg-chip lg-pdf-badge">' + escapeHtml(sheet.badge) + '</span>' +
        '</header>' +
        '<div class="lg-pdf-body">' +
        '<h4 class="lg-pdf-section-title">' + escapeHtml(sheet.paperSectionTitle) + '</h4>' +
        '<div class="lg-pdf-cols">' +
        '<div class="lg-pdf-col">' +
        '<p>' + escapeHtml(sheet.paragraphBefore) + '</p>' +
        '<div class="lg-pdf-equation">' + escapeHtml(sheet.equationTex) + '</div>' +
        '</div>' +
        '<div class="lg-pdf-col">' +
        '<table class="lg-pdf-table"><caption>' + escapeHtml(sheet.tableCaption) + '</caption><tbody>' + rowsHtml + '</tbody></table>' +
        '<p>' + escapeHtml(sheet.cleanParagraphAfter) + '</p>' +
        '</div>' +
        '</div>' +
        '</div>' +
        '</article>'
      );
    }

    if (sheet.kind === 'marked') {
      return (
        '<article class="lg-pdf-sheet" data-kind="marked" data-pdf-kind="marked">' +
        '<header class="lg-pdf-header">' +
        '<span class="lg-pdf-file">' + renderIcon(sheet.icon || 'file-diff') + '<code class="lg-pdf-filename">' + escapeHtml(sheet.fileName) + '</code></span>' +
        '<span class="lg-chip lg-pdf-badge">' + escapeHtml(sheet.badge) + '</span>' +
        '</header>' +
        '<div class="lg-pdf-body">' +
        '<div class="lg-pdf-legend">' +
        '<span class="pdf-mark-blue">' + escapeHtml(sheet.legendBlue) + '</span>' +
        '<span class="pdf-mark-orange">' + escapeHtml(sheet.legendOrange) + '</span>' +
        '</div>' +
        '<div class="lg-pdf-cols">' +
        '<div class="lg-pdf-untouched">' +
        '<span class="lg-chip lg-badge-readonly">' + escapeHtml(sheet.untouchedTag) + '</span>' +
        '<p>' + escapeHtml(sheet.untouchedExcerpt) + '</p>' +
        '</div>' +
        '<div class="lg-pdf-col">' +
        '<p class="lg-pdf-edited-line"><span class="pdf-mark-blue">' + escapeHtml(sheet.blueAddedText) + '</span></p>' +
        '<div class="pdf-mark-orange">' + escapeHtml(sheet.orangeAuthorCheck) + '</div>' +
        '</div>' +
        '</div>' +
        '</div>' +
        '</article>'
      );
    }

    var xrefsHtml = '';
    var xrefs = Array.isArray(sheet.xrefBadges) ? sheet.xrefBadges : [];
    for (var x = 0; x < xrefs.length; x += 1) {
      xrefsHtml += '<span class="pdf-xref-badge">' + escapeHtml(xrefs[x]) + '</span>';
    }
    return (
      '<article class="lg-pdf-sheet" data-kind="response" data-pdf-kind="response">' +
      '<header class="lg-pdf-header">' +
      '<span class="lg-pdf-file">' + renderIcon(sheet.icon || 'mail-reply') + '<code class="lg-pdf-filename">' + escapeHtml(sheet.fileName) + '</code></span>' +
      '<span class="lg-chip lg-pdf-badge">' + escapeHtml(sheet.badge) + '</span>' +
      '</header>' +
      '<div class="lg-pdf-body">' +
      '<div class="lg-pdf-reviewer-head">' + escapeHtml(sheet.reviewerHeader) + '</div>' +
      '<blockquote class="lg-pdf-reviewer-quote">' + escapeHtml(sheet.reviewerQuote) + '</blockquote>' +
      '<p class="lg-pdf-reply-copy">' + escapeHtml(sheet.politeReply) + '</p>' +
      '<div class="lg-pdf-xrefs">' + xrefsHtml + '</div>' +
      '<div class="lg-pdf-verbatim-label">' + escapeHtml(sheet.verbatimLabel) + '</div>' +
      '<blockquote class="pdf-verbatim-quote">' + escapeHtml(sheet.verbatimQuote) + '</blockquote>' +
      '</div>' +
      '</article>'
    );
  }

  function renderScenarioPanel(locale) {
    if (!locale || !locale.scenariosSection || !Array.isArray(locale.scenarios)) return;
    var secMeta = locale.scenariosSection;
    var labels = secMeta.fieldLabels || {};
    var scenarios = locale.scenarios;

    var current = null;
    for (var i = 0; i < scenarios.length; i += 1) {
      if (scenarios[i].id === memoryState.activeScenario) {
        current = scenarios[i];
        break;
      }
    }
    if (!current) current = scenarios[0];
    if (!current) return;

    var panel = byId('scenario-panel');
    if (panel) {
      panel.setAttribute('aria-labelledby', 'tab-scenario-' + current.id);
      panel.setAttribute('data-active-scenario', current.id);
    }

    setHtml(
      'scenario-head',
      '<div class="lg-scenario-title-group">' +
      renderIcon(current.icon) +
      '<h3 class="lg-card-title">' + escapeHtml(current.title) + '</h3>' +
      '<span class="lg-chip">' + escapeHtml(current.shortBadge) + '</span>' +
      '</div>'
    );

    var provideItems = '';
    for (var p = 0; p < (current.youProvide || []).length; p += 1) {
      provideItems += '<li>' + escapeHtml(current.youProvide[p]) + '</li>';
    }
    var teamItems = '';
    for (var t = 0; t < (current.teamDoes || []).length; t += 1) {
      teamItems += '<li>' + escapeHtml(current.teamDoes[t]) + '</li>';
    }
    var getItems = '';
    for (var g = 0; g < (current.youGet || []).length; g += 1) {
      getItems += '<li>' + escapeHtml(current.youGet[g]) + '</li>';
    }

    setHtml(
      'scenario-io-grid',
      '<div class="lg-reading-liner lg-scenario-col">' +
      '<div class="lg-scenario-block">' +
      '<h4 class="lg-field-label">' + escapeHtml(labels.whenToUse) + '</h4>' +
      '<p>' + escapeHtml(current.whenToUse) + '</p>' +
      '</div>' +
      '<div class="lg-scenario-block">' +
      '<h4 class="lg-field-label">' + escapeHtml(labels.youProvide) + '</h4>' +
      '<ul class="lg-io-list">' + provideItems + '</ul>' +
      '</div>' +
      '</div>' +
      '<div class="lg-reading-liner lg-scenario-col">' +
      '<h4 class="lg-field-label">' + escapeHtml(labels.teamDoes) + '</h4>' +
      '<ol class="lg-io-list lg-io-ordered">' + teamItems + '</ol>' +
      '</div>' +
      '<div class="lg-reading-liner lg-scenario-col">' +
      '<h4 class="lg-field-label">' + escapeHtml(labels.youGet) + '</h4>' +
      '<ul class="lg-io-list">' + getItems + '</ul>' +
      '</div>'
    );

    var triptychIntro = byId('revision-triptych-intro');
    var triptychEl = byId('revision-pdf-triptych');
    if (triptychEl) {
      if (current.revisionTriptych && Array.isArray(current.revisionTriptych.sheets)) {
        if (triptychIntro) {
          triptychIntro.hidden = false;
          if (triptychIntro.style) triptychIntro.style.display = '';
          setText('revision-triptych-heading', current.revisionTriptych.heading);
          setText('revision-triptych-subheading', current.revisionTriptych.subheading);
        }
        var sheetsHtml = '';
        for (var s = 0; s < current.revisionTriptych.sheets.length; s += 1) {
          sheetsHtml += renderPdfTriptychSheet(current.revisionTriptych.sheets[s]);
        }
        triptychEl.innerHTML = sheetsHtml;
        triptychEl.hidden = false;
        if (triptychEl.style) triptychEl.style.display = '';
      } else {
        if (triptychIntro) {
          triptychIntro.hidden = true;
          if (triptychIntro.style) triptychIntro.style.display = 'none';
        }
        triptychEl.innerHTML = '';
        triptychEl.hidden = true;
        if (triptychEl.style) triptychEl.style.display = 'none';
      }
    }

    setText('scenario-prompt-label', labels.launchPrompt);
    setText('scenario-prompt-code', current.launchPrompt);
    clearFallbackState(byId('scenario-prompt-well'), byId('scenario-copy-hint'));

    var copyScenarioBtn = byId('btn-copy-scenario-prompt');
    if (copyScenarioBtn && locale.ui) {
      var btnLabel = locale.ui.copyLaunchPromptBtn || locale.ui.copyBtn;
      copyScenarioBtn.setAttribute('data-default-label', btnLabel);
      copyScenarioBtn.setAttribute('data-default-icon', 'copy');
      if (!copyScenarioBtn.classList || !copyScenarioBtn.classList.contains('is-copied')) {
        copyScenarioBtn.innerHTML = renderIcon('copy') + '<span>' + escapeHtml(btnLabel) + '</span>';
      }
    }
  }

  function renderScenarios(locale) {
    if (!locale || !locale.scenariosSection || !Array.isArray(locale.scenarios)) return;
    setText('scenarios-eyebrow', locale.scenariosSection.eyebrow);
    setText('scenarios-heading', locale.scenariosSection.title);
    setText('scenarios-subtitle', locale.scenariosSection.subtitle);

    var tablist = byId('scenario-tablist');
    if (tablist) {
      var tabsHtml = '<span class="lg-segmented-thumb lg-refract lg-fresnel-rim" aria-hidden="true"></span>';
      for (var i = 0; i < locale.scenarios.length; i += 1) {
        var sc = locale.scenarios[i];
        var selected = sc.id === memoryState.activeScenario;
        tabsHtml +=
          '<button type="button" role="tab" ' +
          'id="tab-scenario-' + escapeHtml(sc.id) + '" ' +
          'class="lg-segmented-btn' + (selected ? ' is-active' : '') + '" ' +
          'aria-selected="' + (selected ? 'true' : 'false') + '" ' +
          'aria-controls="scenario-panel" ' +
          'tabindex="' + (selected ? '0' : '-1') + '" ' +
          'data-scenario-id="' + escapeHtml(sc.id) + '">' +
          renderIcon(sc.icon) +
          '<span>' + escapeHtml(sc.tabLabel) + '</span>' +
          '</button>';
      }
      tablist.innerHTML = tabsHtml;
    }

    renderScenarioPanel(locale);
  }

  function updateScenarioSelectionOnly(animateThumb) {
    var locale = getActiveLocale();
    var tablist = byId('scenario-tablist');
    if (tablist) {
      var tabs = tablist.querySelectorAll('[role="tab"][data-scenario-id]');
      for (var i = 0; i < tabs.length; i += 1) {
        var selected = tabs[i].getAttribute('data-scenario-id') === memoryState.activeScenario;
        tabs[i].setAttribute('aria-selected', selected ? 'true' : 'false');
        tabs[i].setAttribute('tabindex', selected ? '0' : '-1');
        if (tabs[i].classList) tabs[i].classList.toggle('is-active', selected);
      }
      if (win.APSLiquidPhysics) {
        win.APSLiquidPhysics.syncSegmented(tablist, { animate: Boolean(animateThumb) });
      }
    }
    if (locale) renderScenarioPanel(locale);
  }

  /* ---------------- Act 4: 19-Specialist Editorial Office ---------------- */
  function isGroupExpanded(groupId) {
    if (collapsedTeamGroup === groupId) return false;
    return memoryState.activeTeamGroup === groupId;
  }

  function renderTeam(locale) {
    if (!locale || !locale.team) return;
    var team = locale.team;
    var ui = locale.ui || {};

    setText('team-eyebrow', team.eyebrow);
    setText('team-heading', team.title);
    setText('team-subtitle', team.subtitle);

    var coordEl = byId('team-coordinator');
    if (coordEl && team.coordinator) {
      var c = team.coordinator;
      var hlHtml = '';
      var highlights = Array.isArray(c.highlights) ? c.highlights : [];
      for (var h = 0; h < highlights.length; h += 1) {
        hlHtml += '<li>' + renderIcon('shield-check') + ' <span>' + escapeHtml(highlights[h]) + '</span></li>';
      }
      coordEl.innerHTML =
        '<div class="lg-coordinator-main">' +
        '<div class="lg-prompt-bar-head">' +
        '<h3 class="lg-card-title">' + renderIcon(c.icon || 'compass-editor') + '<span>' + escapeHtml(c.title) + '</span></h3>' +
        '<span class="lg-chip">' + escapeHtml(c.badge) + '</span>' +
        '</div>' +
        '<div class="lg-reading-liner">' +
        '<p>' + escapeHtml(c.summary) + '</p>' +
        '</div>' +
        '</div>' +
        '<ul class="lg-coordinator-highlights" role="list">' + hlHtml + '</ul>';
    }

    var stagesGrid = byId('team-stages-grid');
    if (stagesGrid && Array.isArray(team.stages) && Array.isArray(team.groups)) {
      var fl = team.fieldLabels || {};
      var stagesHtml = '';
      for (var s = 0; s < team.stages.length; s += 1) {
        var stage = team.stages[s];
        var groupsHtml = '';
        for (var g = 0; g < team.groups.length; g += 1) {
          var grp = team.groups[g];
          if (grp.stageId !== stage.id) continue;
          var expanded = isGroupExpanded(grp.id);
          groupsHtml +=
            '<article class="lg-card lg-surface lg-fresnel-rim lg-team-card' + (expanded ? ' is-expanded' : '') + '" ' +
            'data-liquid-card data-group-id="' + escapeHtml(grp.id) + '">' +
            '<button type="button" class="lg-team-trigger" ' +
            'data-group-trigger="' + escapeHtml(grp.id) + '" ' +
            'aria-expanded="' + (expanded ? 'true' : 'false') + '" ' +
            'aria-controls="team-details-' + escapeHtml(grp.id) + '">' +
            '<span class="lg-team-trigger-top">' +
            '<span class="lg-index-pill">' + escapeHtml(grp.groupNumber) + '</span>' +
            renderIcon(grp.icon) +
            '<strong class="lg-team-name">' + escapeHtml(grp.name) + '</strong>' +
            '<span class="lg-chip">' + escapeHtml(grp.countBadge) + '</span>' +
            '</span>' +
            '<span class="lg-team-tagline">' + escapeHtml(grp.tagline) + '</span>' +
            '<span class="lg-team-expand-cue">' + escapeHtml(expanded ? ui.expandedGroupLabel : ui.expandGroupLabel) + '</span>' +
            '</button>' +
            '<div id="team-details-' + escapeHtml(grp.id) + '" class="lg-team-details"' + (expanded ? '' : ' hidden') + '>' +
            '<div class="lg-reading-liner lg-duty-box">' +
            '<span class="lg-chip lg-badge-output">' + escapeHtml(fl.maker) + '</span>' +
            '<p>' + escapeHtml(grp.makerDuty) + '</p>' +
            '</div>' +
            '<div class="lg-reading-liner lg-duty-box">' +
            '<span class="lg-chip lg-badge-solve">' + escapeHtml(fl.checker) + '</span>' +
            '<p>' + escapeHtml(grp.checkerDuty) + '</p>' +
            '</div>' +
            '<div class="lg-reading-liner lg-duty-box">' +
            '<span class="lg-chip lg-badge-readonly">' + escapeHtml(fl.redLine) + '</span>' +
            '<p>' + escapeHtml(grp.redLine) + '</p>' +
            '</div>' +
            '</div>' +
            '</article>';
        }
        stagesHtml +=
          '<div class="lg-stage-block" data-stage-id="' + escapeHtml(stage.id) + '">' +
          '<div class="lg-stage-header lg-stage-head">' +
          '<span class="lg-chip">' + escapeHtml(stage.stepBadge) + '</span>' +
          '<h3 class="lg-stage-title">' + escapeHtml(stage.title) + '</h3>' +
          '</div>' +
          '<div class="lg-stage-groups">' + groupsHtml + '</div>' +
          '</div>';
      }
      stagesGrid.innerHTML = stagesHtml;
    }

    setText('team-emergencies-title', team.emergenciesTitle);
    setText('team-emergencies-subtitle', team.emergenciesSubtitle);

    var emEl = byId('team-emergencies');
    if (emEl && Array.isArray(team.emergencies)) {
      var emHtml = '';
      for (var e = 0; e < team.emergencies.length; e += 1) {
        var em = team.emergencies[e];
        emHtml +=
          '<article class="lg-card lg-surface lg-fresnel-rim lg-emergency-card" data-liquid-card data-emergency-id="' + escapeHtml(em.id) + '">' +
          '<div class="lg-emergency-head">' +
          '<span class="lg-index-pill">' + escapeHtml(em.number) + '</span>' +
          renderIcon(em.icon) +
          '<h4 class="lg-emergency-title">' + escapeHtml(em.trigger) + '</h4>' +
          '</div>' +
          '<div class="lg-reading-liner">' +
          '<p>' + escapeHtml(em.resolution) + '</p>' +
          '</div>' +
          '</article>';
      }
      emEl.innerHTML = emHtml;
    }
  }

  function updateTeamExpansionOnly() {
    var stagesGrid = byId('team-stages-grid');
    if (!stagesGrid) return;
    var locale = getActiveLocale();
    var ui = (locale && locale.ui) ? locale.ui : {};
    var cards = stagesGrid.querySelectorAll('.lg-team-card[data-group-id]');
    for (var i = 0; i < cards.length; i += 1) {
      var card = cards[i];
      var gid = card.getAttribute('data-group-id');
      var expanded = isGroupExpanded(gid);
      if (card.classList) card.classList.toggle('is-expanded', expanded);
      var btn = card.querySelector('[data-group-trigger]');
      if (btn) {
        btn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
        var cue = btn.querySelector('.lg-team-expand-cue');
        if (cue) {
          cue.textContent = (expanded ? ui.expandedGroupLabel : ui.expandGroupLabel) || '';
        }
      }
      var details = card.querySelector('.lg-team-details');
      if (details) {
        details.hidden = !expanded;
      }
    }
  }

  /* ---------------- Act 5: 4 Hard Guarantees + 22 Acknowledgements + Geek Drawer ---------------- */
  function renderGuaranteesAndAcks(locale) {
    if (!locale) return;
    if (locale.guaranteesSection) {
      setText('guarantees-eyebrow', locale.guaranteesSection.eyebrow);
      setText('guarantees-heading', locale.guaranteesSection.title);
      setText('guarantees-subtitle', locale.guaranteesSection.subtitle);
    }

    var gGrid = byId('guarantees-grid');
    if (gGrid && Array.isArray(locale.guarantees)) {
      var gHtml = '';
      for (var i = 0; i < locale.guarantees.length; i += 1) {
        var g = locale.guarantees[i];
        gHtml +=
          '<article class="lg-card lg-surface lg-fresnel-rim lg-guarantee-card" ' +
          'data-liquid-card data-span="' + escapeHtml(g.bentoSpan) + '" ' +
          'data-guarantee-id="' + escapeHtml(g.id) + '">' +
          '<div class="lg-guarantee-head">' +
          '<div class="lg-guarantee-title-row">' +
          renderIcon(g.icon) +
          '<h3 class="lg-card-title">' + escapeHtml(g.title) + '</h3>' +
          '</div>' +
          '<span class="lg-chip lg-badge-solve">' + escapeHtml(g.chip) + '</span>' +
          '</div>' +
          '<div class="lg-reading-liner">' +
          '<p>' + escapeHtml(g.description) + '</p>' +
          '</div>' +
          '</article>';
      }
      gGrid.innerHTML = gHtml;
    }

    if (locale.acknowledgements) {
      setText('ack-title', locale.acknowledgements.title);
      setText('ack-subtitle', locale.acknowledgements.subtitle);
      var ackCloud = byId('ack-cloud');
      if (ackCloud && Array.isArray(locale.acknowledgements.items)) {
        var ackHtml = '';
        for (var a = 0; a < locale.acknowledgements.items.length; a += 1) {
          var item = locale.acknowledgements.items[a];
          ackHtml +=
            '<a class="lg-ack-pill" role="listitem" ' +
            'href="' + escapeHtml(item.url) + '" target="_blank" rel="noopener noreferrer" ' +
            'title="' + escapeHtml(item.borrowedIdea) + '">' +
            '<span class="lg-ack-idx">' + escapeHtml(String(item.index)) + '</span>' +
            '<strong class="lg-ack-name">' + escapeHtml(item.name) + '</strong>' +
            '<span class="lg-ack-idea">' + escapeHtml(item.borrowedIdea) + '</span>' +
            renderIcon('external-link') +
            '</a>';
        }
        ackCloud.innerHTML = ackHtml;
      }
    }

    if (locale.geekDrawer) {
      // Preserve closed-by-default state; never force open=true programmatically
      setHtml('geek-summary-icon', renderIcon('terminal-cli'));
      setText('geek-summary-label', locale.geekDrawer.summaryLabel);
      setText('geek-cli-badge', locale.geekDrawer.cliBadge);
      setText('geek-intro-note', locale.geekDrawer.introNote);
      var subGrid = byId('geek-subcommands-grid');
      if (subGrid && Array.isArray(locale.geekDrawer.subcommands)) {
        var subHtml = '';
        for (var k = 0; k < locale.geekDrawer.subcommands.length; k += 1) {
          var cmd = locale.geekDrawer.subcommands[k];
          subHtml +=
            '<div class="lg-reading-liner lg-geek-item" role="listitem">' +
            '<div class="lg-geek-item-head">' +
            '<span class="lg-index-pill">' + escapeHtml(String(cmd.index)) + '</span>' +
            '<code class="lg-geek-cmd">' + escapeHtml(cmd.name) + '</code>' +
            '</div>' +
            '<p class="lg-geek-desc">' + escapeHtml(cmd.summary) + '</p>' +
            '</div>';
        }
        subGrid.innerHTML = subHtml;
      }
    }
  }

  /* ---------------- Act 6: 30-Second Quickstart & Pure Footer ---------------- */
  function renderHostDetail(locale) {
    if (!locale || !locale.quickstart || !Array.isArray(locale.quickstart.hosts)) return;
    var qs = locale.quickstart;
    var ui = locale.ui || {};
    var host = null;
    for (var i = 0; i < qs.hosts.length; i += 1) {
      if (qs.hosts[i].id === memoryState.activeHost) {
        host = qs.hosts[i];
        break;
      }
    }
    if (!host) host = qs.hosts[0];
    if (!host) return;

    var hostCard = byId('host-detail-card');
    if (hostCard) {
      hostCard.setAttribute('aria-labelledby', 'tab-host-' + host.id);
      hostCard.setAttribute('data-active-host', host.id);
    }

    setHtml('host-card-icon', renderIcon('terminal-cli'));
    setText('host-detail-name', host.label);
    setText('host-detail-badge', host.badge);
    setText('host-detail-summary', host.summary);
    setText('host-launch-label', host.launchPrefixLabel);
    setText('host-launch-example', host.launchExample);
    if (qs.manualShellCard) {
      setText('host-specific-cmd-label', qs.manualShellCard.hostSpecificLabel);
    }
    setText('host-install-code', host.hostInstallCmd);
    clearFallbackState(byId('host-install-well'), byId('host-copy-hint'));

    var copyHostBtn = byId('btn-copy-host-cmd');
    if (copyHostBtn) {
      var label = ui.copyHostCmdBtn || ui.copyBtn || 'Copy';
      copyHostBtn.setAttribute('data-default-label', label);
      copyHostBtn.setAttribute('data-default-icon', 'copy');
      if (!copyHostBtn.classList || !copyHostBtn.classList.contains('is-copied')) {
        copyHostBtn.innerHTML = renderIcon('copy') + '<span>' + escapeHtml(label) + '</span>';
      }
    }
  }

  function renderManualShellDetail(locale) {
    if (!locale || !locale.quickstart || !locale.quickstart.manualShellCard) return;
    var shells = locale.quickstart.manualShellCard.shells || [];
    var ui = locale.ui || {};
    var active = null;
    for (var i = 0; i < shells.length; i += 1) {
      if (shells[i].id === memoryState.activeShell) {
        active = shells[i];
        break;
      }
    }
    if (!active) active = shells[0];
    if (!active) return;

    var pre = byId('manual-shell-code');
    if (pre) {
      pre.setAttribute('aria-labelledby', 'tab-shell-' + active.id);
      pre.setAttribute('data-active-shell', active.id);
    }
    var innerCode = byId('manual-shell-code-inner');
    if (innerCode) {
      innerCode.textContent = active.code;
    } else if (pre) {
      pre.textContent = active.code;
    }
    clearFallbackState(pre, byId('manual-shell-copy-hint'));

    var copyShellBtn = byId('btn-copy-manual-shell');
    if (copyShellBtn) {
      var label = ui.copyShellCmdBtn || ui.copyBtn || 'Copy';
      copyShellBtn.setAttribute('data-default-label', label);
      copyShellBtn.setAttribute('data-default-icon', 'copy');
      if (!copyShellBtn.classList || !copyShellBtn.classList.contains('is-copied')) {
        copyShellBtn.innerHTML = renderIcon('copy') + '<span>' + escapeHtml(label) + '</span>';
      }
    }
  }

  function renderQuickstartAndFooter(locale, meta) {
    if (!locale || !locale.quickstart) return;
    var qs = locale.quickstart;
    var ui = locale.ui || {};

    setText('quickstart-eyebrow', qs.eyebrow);
    setText('quickstart-heading', qs.title);
    setText('quickstart-subtitle', qs.subtitle);
    setText('quickstart-step1-title', qs.step1Title);
    setText('quickstart-step2-title', qs.step2Title);
    setText('quickstart-step3-title', qs.step3Title);

    var hostTablist = byId('host-tablist');
    if (hostTablist && Array.isArray(qs.hosts)) {
      var hHtml = '<span class="lg-segmented-thumb lg-refract lg-fresnel-rim" aria-hidden="true"></span>';
      for (var i = 0; i < qs.hosts.length; i += 1) {
        var h = qs.hosts[i];
        var sel = h.id === memoryState.activeHost;
        hHtml +=
          '<button type="button" role="tab" ' +
          'id="tab-host-' + escapeHtml(h.id) + '" ' +
          'class="lg-segmented-btn' + (sel ? ' is-active' : '') + '" ' +
          'aria-selected="' + (sel ? 'true' : 'false') + '" ' +
          'aria-controls="host-detail-card" ' +
          'tabindex="' + (sel ? '0' : '-1') + '" ' +
          'data-host-id="' + escapeHtml(h.id) + '">' +
          escapeHtml(h.label) +
          '</button>';
      }
      hostTablist.innerHTML = hHtml;
    }
    renderHostDetail(locale);

    if (qs.autoPromptCard) {
      setText('auto-install-badge', qs.autoPromptCard.recommendedBadge);
      setText('auto-install-title', qs.autoPromptCard.title);
      setText('auto-install-desc', qs.autoPromptCard.description);
      setText('auto-install-code', qs.autoPromptCard.promptText);
      clearFallbackState(byId('auto-install-well'), byId('auto-install-copy-hint'));

      var autoBtn = byId('btn-copy-auto-install');
      if (autoBtn) {
        var autoLabel = ui.copyInstallPromptBtn || ui.copyBtn || 'Copy';
        autoBtn.setAttribute('data-default-label', autoLabel);
        autoBtn.setAttribute('data-default-icon', 'copy');
        if (!autoBtn.classList || !autoBtn.classList.contains('is-copied')) {
          autoBtn.innerHTML = renderIcon('copy') + '<span>' + escapeHtml(autoLabel) + '</span>';
        }
      }
    }

    if (qs.manualShellCard) {
      setText('manual-shell-title', qs.manualShellCard.title);
      var shellTablist = byId('shell-tablist');
      if (shellTablist && Array.isArray(qs.manualShellCard.shells)) {
        var shHtml = '<span class="lg-segmented-thumb lg-refract lg-fresnel-rim" aria-hidden="true"></span>';
        for (var s = 0; s < qs.manualShellCard.shells.length; s += 1) {
          var sh = qs.manualShellCard.shells[s];
          var shSel = sh.id === memoryState.activeShell;
          shHtml +=
            '<button type="button" role="tab" ' +
            'id="tab-shell-' + escapeHtml(sh.id) + '" ' +
            'class="lg-segmented-btn' + (shSel ? ' is-active' : '') + '" ' +
            'aria-selected="' + (shSel ? 'true' : 'false') + '" ' +
            'aria-controls="manual-shell-code" ' +
            'tabindex="' + (shSel ? '0' : '-1') + '" ' +
            'data-shell-id="' + escapeHtml(sh.id) + '">' +
            escapeHtml(sh.label) +
            '</button>';
        }
        shellTablist.innerHTML = shHtml;
      }
      renderManualShellDetail(locale);
    }

    if (qs.folderMap) {
      setText('folder-root-name', qs.folderMap.projectRoot);
      setText('folder-map-subtitle', qs.folderMap.subtitle);
      var folderRows = byId('folder-map-rows');
      if (folderRows && Array.isArray(qs.folderMap.items)) {
        var fHtml = '';
        for (var f = 0; f < qs.folderMap.items.length; f += 1) {
          var row = qs.folderMap.items[f];
          var badgeClass = row.kind === 'output' ? 'lg-badge-output' : 'lg-badge-readonly';
          fHtml +=
            '<div class="lg-reading-liner lg-folder-row" role="listitem" data-kind="' + escapeHtml(row.kind) + '" data-folder-kind="' + escapeHtml(row.kind) + '">' +
            '<div class="lg-folder-path-wrap">' +
            renderIcon(row.icon) +
            '<code class="lg-folder-path">' + escapeHtml(row.path) + '</code>' +
            '</div>' +
            '<span class="lg-folder-purpose">' + escapeHtml(row.purpose) + '</span>' +
            '<span class="lg-chip ' + badgeClass + '">' + escapeHtml(row.badge) + '</span>' +
            '</div>';
        }
        folderRows.innerHTML = fHtml;
      }
    }

    if (locale.footer) {
      var ft = locale.footer;
      setText('footer-tagline', ft.tagline);
      var metaBadgesEl = byId('footer-meta-badges');
      if (metaBadgesEl && Array.isArray(ft.metaBadges)) {
        var mbHtml = '';
        for (var b = 0; b < ft.metaBadges.length; b += 1) {
          mbHtml += '<span class="lg-chip">' + escapeHtml(ft.metaBadges[b]) + '</span>';
        }
        metaBadgesEl.innerHTML = mbHtml;
      }
      var footerGh = byId('footer-github-link');
      if (footerGh) {
        footerGh.setAttribute('href', (meta && meta.repoUrl) || 'https://github.com/cxbrucewayen/antigravity-accept-paper-swarm');
        footerGh.innerHTML =
          renderIcon('github') +
          '<span>' + escapeHtml(ft.githubCtaLabel) + '</span>' +
          renderIcon('external-link');
      }
      setText('footer-matrix-title', ft.matrixTitle);
      var sibGrid = byId('footer-siblings-grid');
      if (sibGrid && Array.isArray(ft.siblingSwarms)) {
        var sibHtml = '';
        for (var m = 0; m < ft.siblingSwarms.length; m += 1) {
          var sib = ft.siblingSwarms[m];
          sibHtml +=
            '<a class="lg-card lg-surface lg-fresnel-rim lg-sibling-card" role="listitem" ' +
            'href="' + escapeHtml(sib.url) + '" target="_blank" rel="noopener noreferrer">' +
            '<div class="lg-sibling-head">' +
            '<code class="lg-sibling-name">' + escapeHtml(sib.name) + '</code>' +
            renderIcon('external-link') +
            '</div>' +
            '<p class="lg-sibling-domain">' + escapeHtml(sib.domain) + '</p>' +
            '</a>';
        }
        sibGrid.innerHTML = sibHtml;
      }
      setText('footer-copyright', ft.copyrightNote);
    }
  }

  function updateHostSelectionOnly(animateThumb) {
    var locale = getActiveLocale();
    var hostTablist = byId('host-tablist');
    if (hostTablist) {
      var tabs = hostTablist.querySelectorAll('[role="tab"][data-host-id]');
      for (var i = 0; i < tabs.length; i += 1) {
        var sel = tabs[i].getAttribute('data-host-id') === memoryState.activeHost;
        tabs[i].setAttribute('aria-selected', sel ? 'true' : 'false');
        tabs[i].setAttribute('tabindex', sel ? '0' : '-1');
        if (tabs[i].classList) tabs[i].classList.toggle('is-active', sel);
      }
      if (win.APSLiquidPhysics) {
        win.APSLiquidPhysics.syncSegmented(hostTablist, { animate: Boolean(animateThumb) });
      }
    }
    if (locale) renderHostDetail(locale);
  }

  function updateShellSelectionOnly(animateThumb) {
    var locale = getActiveLocale();
    var shellTablist = byId('shell-tablist');
    if (shellTablist) {
      var tabs = shellTablist.querySelectorAll('[role="tab"][data-shell-id]');
      for (var i = 0; i < tabs.length; i += 1) {
        var sel = tabs[i].getAttribute('data-shell-id') === memoryState.activeShell;
        tabs[i].setAttribute('aria-selected', sel ? 'true' : 'false');
        tabs[i].setAttribute('tabindex', sel ? '0' : '-1');
        if (tabs[i].classList) tabs[i].classList.toggle('is-active', sel);
      }
      if (win.APSLiquidPhysics) {
        win.APSLiquidPhysics.syncSegmented(shellTablist, { animate: Boolean(animateThumb) });
      }
    }
    if (locale) renderManualShellDetail(locale);
  }

  /* ---------------- Full Render & Granular State Mutations ---------------- */
  function renderAll() {
    syncRootAttributes();
    var data = getData();
    var locale = getActiveLocale();
    if (data && locale) {
      renderNavbar(locale, data.meta);
      renderHero(locale);
      renderPainPoints(locale);
      renderScenarios(locale);
      renderTeam(locale);
      renderGuaranteesAndAcks(locale);
      renderQuickstartAndFooter(locale, data.meta);
    }
    if (win.APSLiquidPhysics) {
      win.APSLiquidPhysics.syncAllSegmented({ animate: false });
    }
  }

  function setState(patch, internalOpts) {
    if (!patch || typeof patch !== 'object') return;
    var prev = getState();
    var nextCandidate = {
      lang: patch.lang !== undefined ? patch.lang : memoryState.lang,
      theme: patch.theme !== undefined ? patch.theme : memoryState.theme,
      posterMode: typeof patch.posterMode === 'boolean' ? patch.posterMode : memoryState.posterMode,
      painFilter: patch.painFilter !== undefined ? patch.painFilter : memoryState.painFilter,
      activeScenario: patch.activeScenario !== undefined ? patch.activeScenario : memoryState.activeScenario,
      activeTeamGroup: patch.activeTeamGroup !== undefined ? patch.activeTeamGroup : memoryState.activeTeamGroup,
      activeHost: patch.activeHost !== undefined ? patch.activeHost : memoryState.activeHost,
      activeShell: patch.activeShell !== undefined ? patch.activeShell : memoryState.activeShell
    };

    memoryState = sanitizeState(nextCandidate, getDefaults(getData()));
    persistState();

    var animate = !(internalOpts && internalOpts.animate === false);

    if (prev.lang !== memoryState.lang) {
      renderAll();
      return;
    }

    if (prev.theme !== memoryState.theme || prev.posterMode !== memoryState.posterMode) {
      syncRootAttributes();
      var locale = getActiveLocale();
      var data = getData();
      if (locale) renderNavbar(locale, data ? data.meta : null);
      if (win.APSLiquidPhysics) {
        win.APSLiquidPhysics.refresh();
      }
    }

    if (prev.painFilter !== memoryState.painFilter) {
      updatePainFilterOnly(animate);
    }
    if (prev.activeScenario !== memoryState.activeScenario) {
      updateScenarioSelectionOnly(animate);
    }
    if (prev.activeTeamGroup !== memoryState.activeTeamGroup) {
      collapsedTeamGroup = null;
      updateTeamExpansionOnly();
    }
    if (prev.activeHost !== memoryState.activeHost) {
      updateHostSelectionOnly(animate);
    }
    if (prev.activeShell !== memoryState.activeShell) {
      updateShellSelectionOnly(animate);
    }
  }

  /* ---------------- 3-Tier Zero-Alert Clipboard Degradation Pipeline ---------------- */
  function clearFallbackState(wellEl, hintEl) {
    if (wellEl) {
      if (wellEl.__apsFallbackTimer) {
        clearTimeout(wellEl.__apsFallbackTimer);
        wellEl.__apsFallbackTimer = 0;
      }
      if (typeof wellEl.removeAttribute === 'function') {
        wellEl.removeAttribute('data-copy-fallback');
      }
    }
    if (hintEl) {
      hintEl.hidden = true;
      if (hintEl.style) hintEl.style.display = 'none';
      hintEl.textContent = '';
    }
  }

  function resolveHintElement(wellEl) {
    if (!wellEl || !wellEl.parentNode || typeof wellEl.parentNode.querySelector !== 'function') {
      return null;
    }
    return wellEl.parentNode.querySelector('.lg-manual-copy-hint, .lg-copy-fallback-hint');
  }

  function tryExecCommandCopy(text) {
    if (!doc || !doc.body || typeof doc.createElement !== 'function' || typeof doc.execCommand !== 'function') {
      return false;
    }
    var ta = doc.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.setAttribute('aria-hidden', 'true');
    if (ta.style) {
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      ta.style.left = '-9999px';
      ta.style.opacity = '0';
      ta.style.pointerEvents = 'none';
    }
    doc.body.appendChild(ta);
    var ok = false;
    try {
      if (typeof ta.focus === 'function') ta.focus({ preventScroll: true });
      if (typeof ta.select === 'function') ta.select();
      if (typeof ta.setSelectionRange === 'function') ta.setSelectionRange(0, text.length);
      ok = Boolean(doc.execCommand('copy'));
    } catch (_err) {
      ok = false;
    } finally {
      if (ta.parentNode) {
        ta.parentNode.removeChild(ta);
      }
    }
    return ok;
  }

  function selectCodeRange(targetEl) {
    if (!doc || !targetEl || typeof doc.createRange !== 'function' || typeof win.getSelection !== 'function') {
      return;
    }
    try {
      var codeNode = (typeof targetEl.querySelector === 'function' && targetEl.querySelector('code')) || targetEl;
      var range = doc.createRange();
      range.selectNodeContents(codeNode);
      var selection = win.getSelection();
      if (selection) {
        selection.removeAllRanges();
        selection.addRange(range);
      }
    } catch (_err) {
      // Ignore synthetic DOM selection restrictions
    }
  }

  function markButtonCopied(triggerBtn) {
    if (!triggerBtn) return;
    var locale = getActiveLocale();
    var copiedLabel = (locale && locale.ui && locale.ui.copiedBtn) ? locale.ui.copiedBtn : 'Copied';

    if (triggerBtn.__apsCopyTimer) {
      clearTimeout(triggerBtn.__apsCopyTimer);
      triggerBtn.__apsCopyTimer = 0;
    }
    if (triggerBtn.classList) {
      triggerBtn.classList.add('is-copied');
    }
    triggerBtn.innerHTML = renderIcon('check') + '<span>' + escapeHtml(copiedLabel) + '</span>';

    triggerBtn.__apsCopyTimer = setTimeout(function () {
      triggerBtn.__apsCopyTimer = 0;
      if (triggerBtn.classList) {
        triggerBtn.classList.remove('is-copied');
      }
      var restoreLabel = triggerBtn.getAttribute('data-default-label') || 'Copy';
      var restoreIcon = triggerBtn.getAttribute('data-default-icon') || 'copy';
      triggerBtn.innerHTML = renderIcon(restoreIcon) + '<span>' + escapeHtml(restoreLabel) + '</span>';
    }, 2200);
  }

  function resolveCodeWell(codeContainer) {
    if (!codeContainer) return null;
    if (codeContainer.classList && codeContainer.classList.contains('lg-code-well')) {
      return codeContainer;
    }
    if (typeof codeContainer.closest === 'function') {
      var closestWell = codeContainer.closest('.lg-code-well');
      if (closestWell) return closestWell;
    }
    return codeContainer;
  }

  /**
   * 3-Tier Zero-Alert Clipboard Pipeline:
   * 1. navigator.clipboard.writeText(text)
   * 2. Offscreen readonly <textarea> + document.execCommand('copy')
   * 3. Automatic Range text selection + .lg-code-well[data-copy-fallback="true"] + Dynamic Island Toast
   */
  function copyText(text, triggerBtn, codeContainer) {
    var payload = String(text == null ? '' : text);
    var locale = getActiveLocale();
    var ui = (locale && locale.ui) ? locale.ui : {};
    var wellEl = resolveCodeWell(codeContainer);
    var hintEl = resolveHintElement(wellEl);

    function onSuccess(tier) {
      clearFallbackState(wellEl, hintEl);
      markButtonCopied(triggerBtn);
      showToast(
        ui.toastCopySuccess || 'Copied to clipboard',
        'success',
        'check',
        2800
      );
      return tier;
    }

    function onManualFallback() {
      selectCodeRange(wellEl || codeContainer);
      if (wellEl && typeof wellEl.setAttribute === 'function') {
        if (wellEl.__apsFallbackTimer) {
          clearTimeout(wellEl.__apsFallbackTimer);
        }
        wellEl.setAttribute('data-copy-fallback', 'true');
        wellEl.__apsFallbackTimer = setTimeout(function () {
          clearFallbackState(wellEl, hintEl);
        }, 6500);
      }
      if (hintEl && ui.manualCopyInlineHint) {
        hintEl.textContent = ui.manualCopyInlineHint;
        hintEl.hidden = false;
        if (hintEl.style) hintEl.style.display = '';
      }
      showToast(
        ui.toastCopyFallback || 'Selected—press Ctrl+C / Cmd+C to copy',
        'fallback',
        'copy',
        4200
      );
      return 'manual-select';
    }

    if (
      win.navigator &&
      win.navigator.clipboard &&
      typeof win.navigator.clipboard.writeText === 'function'
    ) {
      try {
        var clipPromise = win.navigator.clipboard.writeText(payload);
        if (clipPromise && typeof clipPromise.then === 'function') {
          return clipPromise.then(
            function () {
              return onSuccess('clipboard');
            },
            function () {
              return tryExecCommandCopy(payload) ? onSuccess('execCommand') : onManualFallback();
            }
          );
        }
      } catch (_err) {
        // Fall through synchronously to Tier 2
      }
    }

    var execOk = tryExecCommandCopy(payload);
    return Promise.resolve(execOk ? onSuccess('execCommand') : onManualFallback());
  }

  /* ---------------- Smooth Scrolling, Scroll-Spy & Event Delegation ---------------- */
  function setActiveNavAnchor(anchorId, animateThumb) {
    if (ALLOWED_NAV_ANCHORS.indexOf(anchorId) < 0) return;
    if (activeNavAnchor === anchorId && !animateThumb) return;
    activeNavAnchor = anchorId;

    var wayfinding = byId('nav-wayfinding');
    if (!wayfinding) return;
    var links = wayfinding.querySelectorAll('[data-nav-anchor]');
    for (var i = 0; i < links.length; i += 1) {
      var isMatch = links[i].getAttribute('data-nav-anchor') === anchorId;
      if (links[i].classList) links[i].classList.toggle('is-active', isMatch);
    }
    if (win.APSLiquidPhysics) {
      win.APSLiquidPhysics.syncSegmented(wayfinding, { animate: Boolean(animateThumb) });
    }
  }

  function smoothScrollToSection(sectionId) {
    var target = byId(sectionId);
    if (!target) return;
    if (ALLOWED_NAV_ANCHORS.indexOf(sectionId) >= 0) {
      scrollSpyPausedUntil = Date.now() + 700;
      setActiveNavAnchor(sectionId, true);
    }
    var behavior = (isReducedMotion() || memoryState.posterMode) ? 'auto' : 'smooth';
    try {
      if (typeof target.scrollIntoView === 'function') {
        target.scrollIntoView({ behavior: behavior, block: 'start' });
      }
    } catch (_err) {
      if (typeof target.scrollIntoView === 'function') {
        target.scrollIntoView();
      }
    }
  }

  function setupWayfindingObserver() {
    if (!doc || typeof win.IntersectionObserver !== 'function') return;
    var observer = new win.IntersectionObserver(function (entries) {
      if (Date.now() < scrollSpyPausedUntil) return;
      var bestId = null;
      var bestRatio = 0;
      for (var i = 0; i < entries.length; i += 1) {
        var entry = entries[i];
        if (entry && entry.isIntersecting && entry.target && entry.target.id) {
          var ratio = entry.intersectionRatio || 0.01;
          if (ratio >= bestRatio) {
            bestRatio = ratio;
            bestId = entry.target.id;
          }
        }
      }
      if (bestId) {
        setActiveNavAnchor(bestId, true);
      }
    }, {
      root: null,
      rootMargin: '-22% 0px -55% 0px',
      threshold: [0, 0.15, 0.35]
    });

    for (var i = 0; i < ALLOWED_NAV_ANCHORS.length; i += 1) {
      var sec = byId(ALLOWED_NAV_ANCHORS[i]);
      if (sec) observer.observe(sec);
    }
  }

  function handleSegmentedKeydown(evt) {
    var key = evt.key;
    if (
      key !== 'ArrowRight' &&
      key !== 'ArrowLeft' &&
      key !== 'ArrowDown' &&
      key !== 'ArrowUp' &&
      key !== 'Home' &&
      key !== 'End'
    ) {
      return;
    }
    var target = evt.target;
    if (!target || typeof target.closest !== 'function') return;

    var tablist = target.closest('[role="tablist"], #pain-filter-bar');
    if (!tablist) return;

    var items = tablist.querySelectorAll('.lg-segmented-btn');
    if (!items || items.length < 2) return;

    var currentIndex = -1;
    for (var i = 0; i < items.length; i += 1) {
      if (items[i] === target) {
        currentIndex = i;
        break;
      }
    }
    if (currentIndex < 0) return;

    evt.preventDefault();
    var nextIndex = currentIndex;
    if (key === 'ArrowRight' || key === 'ArrowDown') {
      nextIndex = (currentIndex + 1) % items.length;
    } else if (key === 'ArrowLeft' || key === 'ArrowUp') {
      nextIndex = (currentIndex - 1 + items.length) % items.length;
    } else if (key === 'Home') {
      nextIndex = 0;
    } else if (key === 'End') {
      nextIndex = items.length - 1;
    }

    var nextBtn = items[nextIndex];
    if (!nextBtn) return;
    if (typeof nextBtn.focus === 'function') {
      nextBtn.focus();
    }
    if (typeof nextBtn.click === 'function') {
      nextBtn.click();
    }
  }

  function bindGlobalEvents() {
    if (!doc || typeof doc.addEventListener !== 'function') return;

    doc.addEventListener('keydown', handleSegmentedKeydown);

    doc.addEventListener('click', function (evt) {
      var target = evt.target;
      if (!target || typeof target.closest !== 'function') return;

      // 1. Navbar action toggles (lang / theme / poster)
      var actionBtn = target.closest('[data-action]');
      if (actionBtn) {
        var action = actionBtn.getAttribute('data-action');
        if (action === 'toggle-lang') {
          setState({ lang: memoryState.lang === 'zh' ? 'en' : 'zh' });
          return;
        }
        if (action === 'toggle-theme') {
          setState({ theme: memoryState.theme === 'dark' ? 'light' : 'dark' });
          return;
        }
        if (action === 'toggle-poster') {
          var nextPoster = !memoryState.posterMode;
          setState({ posterMode: nextPoster });
          var locale = getActiveLocale();
          if (locale && locale.ui) {
            showToast(
              nextPoster ? locale.ui.toastPosterOn : locale.ui.toastPosterOff,
              'info',
              'frame-poster',
              2400
            );
          }
          return;
        }
      }

      // 2. Pain-point 3-way filter
      var painFilterBtn = target.closest('[data-pain-filter-btn]');
      if (painFilterBtn) {
        var filterId = painFilterBtn.getAttribute('data-pain-filter-btn');
        setState({ painFilter: filterId });
        return;
      }

      // 3. Scenario 5-workflow tabs
      var scenarioTab = target.closest('[data-scenario-id]');
      if (scenarioTab) {
        var scenarioId = scenarioTab.getAttribute('data-scenario-id');
        setState({ activeScenario: scenarioId });
        return;
      }

      // 4. Team 9-group maker-checker accordion
      var groupTrigger = target.closest('[data-group-trigger]');
      if (groupTrigger) {
        var groupId = groupTrigger.getAttribute('data-group-trigger');
        if (memoryState.activeTeamGroup === groupId) {
          collapsedTeamGroup = collapsedTeamGroup === groupId ? null : groupId;
          updateTeamExpansionOnly();
        } else {
          collapsedTeamGroup = null;
          setState({ activeTeamGroup: groupId });
        }
        return;
      }

      // 5. Quickstart 5-host environment tabs
      var hostTab = target.closest('[data-host-id]');
      if (hostTab) {
        var hostId = hostTab.getAttribute('data-host-id');
        setState({ activeHost: hostId });
        return;
      }

      // 6. Quickstart PowerShell / Bash manual shell tabs
      var shellTab = target.closest('[data-shell-id]');
      if (shellTab) {
        var shellId = shellTab.getAttribute('data-shell-id');
        setState({ activeShell: shellId });
        return;
      }

      // 7. Hero Primary CTA -> copy auto-install prompt & glide to #auto-install-pod
      var heroInstallBtn = target.closest('#hero-cta-install');
      if (heroInstallBtn) {
        var loc = getActiveLocale();
        var promptText = (loc && loc.quickstart && loc.quickstart.autoPromptCard)
          ? loc.quickstart.autoPromptCard.promptText
          : (byId('auto-install-code') ? byId('auto-install-code').textContent : '');
        copyText(promptText, heroInstallBtn, byId('auto-install-well') || byId('auto-install-code'));
        smoothScrollToSection('quickstart');
        var autoPod = byId('auto-install-pod');
        if (autoPod && typeof autoPod.scrollIntoView === 'function') {
          try {
            autoPod.scrollIntoView({
              behavior: (isReducedMotion() || memoryState.posterMode) ? 'auto' : 'smooth',
              block: 'center'
            });
          } catch (_err) {
            // Ignore scroll options unsupported in mock DOM
          }
        }
        return;
      }

      // 8. Generic [data-copy-target] copy buttons
      var copyBtn = target.closest('[data-copy-target]');
      if (copyBtn) {
        var targetId = copyBtn.getAttribute('data-copy-target');
        var wellId = copyBtn.getAttribute('data-copy-well');
        var codeEl = targetId ? byId(targetId) : null;
        var wellEl = wellId ? byId(wellId) : codeEl;
        var textToCopy = codeEl ? codeEl.textContent : '';
        copyText(textToCopy, copyBtn, wellEl || codeEl);
        return;
      }

      // 9. Smooth in-page anchor navigation (#nav-wayfinding, #nav-brand-link, #hero-cta-scenarios)
      var anchor = target.closest('a[href^="#"]');
      if (anchor) {
        var href = anchor.getAttribute('href') || '';
        if (href.length > 1) {
          var destId = href.slice(1);
          var destEl = byId(destId);
          if (destEl) {
            evt.preventDefault();
            smoothScrollToSection(destId);
            if (destId === 'main-content' && typeof destEl.focus === 'function') {
              destEl.setAttribute('tabindex', '-1');
              destEl.focus({ preventScroll: true });
            }
          }
        }
      }
    });
  }

  function init() {
    loadPersistedState();
    if (win.APSLiquidPhysics && typeof win.APSLiquidPhysics.init === 'function') {
      win.APSLiquidPhysics.init();
    }
    renderAll();
    if (!appInitialized) {
      appInitialized = true;
      bindGlobalEvents();
      setupWayfindingObserver();
    }
  }

  var publicApi = Object.freeze({
    init: init,
    getState: getState,
    setState: setState,
    copyText: copyText,
    renderIcon: renderIcon,
    ICON_MAP: ICON_MAP
  });

  win.APSShowcaseApp = publicApi;

  if (doc) {
    if (doc.readyState === 'loading' && typeof doc.addEventListener === 'function') {
      doc.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
