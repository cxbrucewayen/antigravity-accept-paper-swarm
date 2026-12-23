/**
 * Accept Paper Swarm Showcase · Liquid Jelly Glass Physics Engine
 * Pure optical refraction capability detection, RAF pointer specular glint,
 * clamped +-2deg micro-tilt, and elastic segmented gel thumb kinematics.
 * Zero business-copy coupling; compatible with file:// and single-file bundles.
 */
(function (globalScope) {
  'use strict';

  var win = globalScope || {};
  var doc = win.document || null;

  var initialized = false;
  var activeCard = null;
  var pendingPointer = null;
  var pointerRafId = 0;
  var resizeRafId = 0;
  var segmentedResizeObserver = null;
  var observedRails = typeof WeakSet === 'function' ? new WeakSet() : null;

  function scheduleFrame(cb) {
    if (typeof win.requestAnimationFrame === 'function') {
      return win.requestAnimationFrame(cb);
    }
    return setTimeout(cb, 16);
  }

  function cancelFrame(id) {
    if (!id) return;
    if (typeof win.cancelAnimationFrame === 'function') {
      win.cancelAnimationFrame(id);
    } else {
      clearTimeout(id);
    }
  }

  function clamp(val, min, max) {
    return val < min ? min : (val > max ? max : val);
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

  function isFinePointer() {
    try {
      return Boolean(
        win.matchMedia &&
        win.matchMedia('(hover: hover) and (pointer: fine)').matches
      );
    } catch (_err) {
      return false;
    }
  }

  function isPosterMode() {
    if (!doc || !doc.body || typeof doc.body.getAttribute !== 'function') {
      return false;
    }
    return doc.body.getAttribute('data-poster-mode') === 'true';
  }

  /**
   * Probes whether the current browser engine reliably renders SVG feDisplacementMap
   * inside CSS backdrop-filter. Chromium engines retain "svg"; Safari/WebKit and
   * Firefox degrade cleanly to "fallback" high-saturation optical blur.
   */
  function detectRefractionEngine() {
    if (!doc || !doc.documentElement || typeof doc.documentElement.setAttribute !== 'function') {
      return 'fallback';
    }
    var ua = (win.navigator && win.navigator.userAgent) ? String(win.navigator.userAgent) : '';
    var isFirefox = /Firefox|FxiOS/i.test(ua);
    var isChromium = /Chrome|Chromium|CriOS|Edg|OPR|Electron/i.test(ua) && !isFirefox;
    var isWebKitOnly = /AppleWebKit/i.test(ua) && !isChromium && !isFirefox;

    var cssSupportsUrl = false;
    try {
      cssSupportsUrl = Boolean(
        win.CSS &&
        typeof win.CSS.supports === 'function' &&
        (
          win.CSS.supports('backdrop-filter', 'url(#ios26-liquid-refract)') ||
          win.CSS.supports('backdrop-filter', 'url("#ios26-liquid-refract")')
        )
      );
    } catch (_err) {
      cssSupportsUrl = false;
    }

    var mode = (isChromium && !isWebKitOnly && cssSupportsUrl) ? 'svg' : 'fallback';
    doc.documentElement.setAttribute('data-refract', mode);
    return mode;
  }

  function resetCardTransform(card) {
    if (!card || !card.style || typeof card.style.setProperty !== 'function') return;
    card.style.setProperty('--glint-opacity', '0');
    card.style.setProperty('--tilt-x', '0deg');
    card.style.setProperty('--tilt-y', '0deg');
  }

  function resetAllCards() {
    if (!doc || typeof doc.querySelectorAll !== 'function') return;
    var cards = doc.querySelectorAll('[data-liquid-card]');
    for (var i = 0; i < cards.length; i += 1) {
      resetCardTransform(cards[i]);
    }
    activeCard = null;
    pendingPointer = null;
  }

  function flushPointerFrame() {
    pointerRafId = 0;
    if (!pendingPointer || !pendingPointer.card) return;

    var card = pendingPointer.card;
    if (!card.style || typeof card.style.setProperty !== 'function' || typeof card.getBoundingClientRect !== 'function') {
      return;
    }

    var rect = card.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;

    var relX = clamp((pendingPointer.clientX - rect.left) / rect.width, 0, 1);
    var relY = clamp((pendingPointer.clientY - rect.top) / rect.height, 0, 1);

    card.style.setProperty('--glint-x', (relX * 100).toFixed(2) + '%');
    card.style.setProperty('--glint-y', (relY * 100).toFixed(2) + '%');
    card.style.setProperty('--glint-opacity', '1');

    if (isReducedMotion() || isPosterMode()) {
      card.style.setProperty('--tilt-x', '0deg');
      card.style.setProperty('--tilt-y', '0deg');
      return;
    }

    // Damped +-2deg micro-tilt ceiling to preserve calm academic legibility
    var tiltX = clamp((relY - 0.5) * -4, -2, 2);
    var tiltY = clamp((relX - 0.5) * 4, -2, 2);
    card.style.setProperty('--tilt-x', tiltX.toFixed(2) + 'deg');
    card.style.setProperty('--tilt-y', tiltY.toFixed(2) + 'deg');
  }

  function findLiquidCard(target) {
    if (!target || typeof target.closest !== 'function') return null;
    return target.closest('[data-liquid-card]');
  }

  function bindPointerDelegation() {
    if (!doc || typeof doc.addEventListener !== 'function') return;

    doc.addEventListener('pointermove', function (evt) {
      if (evt && evt.pointerType && evt.pointerType !== 'mouse' && evt.pointerType !== 'pen') {
        return;
      }
      if (!isFinePointer()) return;

      var card = findLiquidCard(evt.target);
      if (activeCard && activeCard !== card) {
        resetCardTransform(activeCard);
      }
      activeCard = card;
      if (!card) {
        pendingPointer = null;
        return;
      }

      pendingPointer = {
        card: card,
        clientX: evt.clientX,
        clientY: evt.clientY
      };
      if (!pointerRafId) {
        pointerRafId = scheduleFrame(flushPointerFrame);
      }
    }, { passive: true });

    doc.addEventListener('pointerout', function (evt) {
      var card = findLiquidCard(evt.target);
      if (!card) return;
      var related = evt.relatedTarget || null;
      if (related && typeof card.contains === 'function' && card.contains(related)) {
        return;
      }
      resetCardTransform(card);
      if (activeCard === card) {
        activeCard = null;
        pendingPointer = null;
      }
    }, { passive: true });

    doc.addEventListener('pointercancel', function () {
      if (activeCard) {
        resetCardTransform(activeCard);
        activeCard = null;
        pendingPointer = null;
      }
    }, { passive: true });
  }

  function findActiveSegmentedButton(segmentedEl) {
    if (!segmentedEl || typeof segmentedEl.querySelector !== 'function') return null;
    return (
      segmentedEl.querySelector('[aria-selected="true"]') ||
      segmentedEl.querySelector('[aria-pressed="true"]') ||
      segmentedEl.querySelector('.lg-segmented-btn.is-active') ||
      segmentedEl.querySelector('.is-active') ||
      segmentedEl.querySelector('.lg-segmented-btn')
    );
  }

  function getThumbBaseLeft(thumb) {
    if (!win.getComputedStyle || !thumb) return 0;
    try {
      var cs = win.getComputedStyle(thumb);
      var parsed = cs && cs.left ? parseFloat(cs.left) : 0;
      return Number.isFinite(parsed) ? parsed : 0;
    } catch (_err) {
      return 0;
    }
  }

  function setCustomProp(el, prop, value) {
    if (el && el.style && typeof el.style.setProperty === 'function') {
      el.style.setProperty(prop, value);
    }
  }

  function observeSegmentedRail(segmentedEl) {
    if (!segmentedResizeObserver || !segmentedEl) return;
    if (observedRails) {
      if (observedRails.has(segmentedEl)) return;
      observedRails.add(segmentedEl);
    }
    try {
      segmentedResizeObserver.observe(segmentedEl);
    } catch (_err) {
      // Ignore observer attach errors in synthetic DOM environments
    }
  }

  /**
   * Synchronizes the sliding gel thumb inside a .lg-segmented controller.
   * Uses track-local horizontal scrollTo() exclusively so mobile pill selection
   * never triggers unintended vertical window jumps.
   */
  function syncSegmented(segmentedEl, options) {
    if (!segmentedEl || typeof segmentedEl.querySelector !== 'function') return;
    observeSegmentedRail(segmentedEl);

    var opts = options || {};
    var shouldAnimate = Boolean(opts.animate) && !isReducedMotion() && !isPosterMode();
    var thumb = segmentedEl.querySelector('.lg-segmented-thumb');
    var activeBtn = findActiveSegmentedButton(segmentedEl);

    if (!thumb || !activeBtn) return;

    var baseLeft = getThumbBaseLeft(thumb);
    var rawOffsetLeft = typeof activeBtn.offsetLeft === 'number' ? activeBtn.offsetLeft : 0;
    var rawOffsetWidth = typeof activeBtn.offsetWidth === 'number' ? activeBtn.offsetWidth : 0;
    var nextX = Math.max(0, rawOffsetLeft - baseLeft);
    var nextW = Math.max(0, rawOffsetWidth);

    var prevX = typeof segmentedEl.__apsThumbX === 'number' ? segmentedEl.__apsThumbX : nextX;
    var midX = (prevX + nextX) / 2;
    segmentedEl.__apsThumbX = nextX;

    var prevPx = prevX.toFixed(2) + 'px';
    var midPx = midX.toFixed(2) + 'px';
    var nextPx = nextX.toFixed(2) + 'px';
    var widthPx = nextW.toFixed(2) + 'px';

    setCustomProp(segmentedEl, '--thumb-prev-x', prevPx);
    setCustomProp(segmentedEl, '--thumb-mid-x', midPx);
    setCustomProp(segmentedEl, '--thumb-x', nextPx);
    setCustomProp(segmentedEl, '--thumb-w', widthPx);

    setCustomProp(thumb, '--thumb-prev-x', prevPx);
    setCustomProp(thumb, '--thumb-mid-x', midPx);
    setCustomProp(thumb, '--thumb-x', nextPx);
    setCustomProp(thumb, '--thumb-w', widthPx);
    setCustomProp(thumb, 'opacity', nextW > 0 ? '1' : '');

    if (thumb.__apsStretchTimer) {
      clearTimeout(thumb.__apsStretchTimer);
      thumb.__apsStretchTimer = 0;
    }

    if (thumb.classList) {
      thumb.classList.remove('is-stretching');
      if (shouldAnimate && Math.abs(nextX - prevX) > 1) {
        // Force style flush so repeated rapid tab flights re-trigger the gel stretch keyframe
        void thumb.offsetWidth;
        thumb.classList.add('is-stretching');
        thumb.__apsStretchTimer = setTimeout(function () {
          if (thumb && thumb.classList) {
            thumb.classList.remove('is-stretching');
          }
          thumb.__apsStretchTimer = 0;
        }, 400);
      }
    }

    // Center active pill horizontally inside scrollable mobile rail without touching window scrollY
    var scrollWidth = typeof segmentedEl.scrollWidth === 'number' ? segmentedEl.scrollWidth : 0;
    var clientWidth = typeof segmentedEl.clientWidth === 'number' ? segmentedEl.clientWidth : 0;
    var maxScroll = scrollWidth - clientWidth;
    if (maxScroll > 2) {
      var desiredLeft = rawOffsetLeft - (clientWidth - rawOffsetWidth) / 2;
      var targetLeft = clamp(desiredLeft, 0, maxScroll);
      try {
        if (typeof segmentedEl.scrollTo === 'function') {
          segmentedEl.scrollTo({
            left: targetLeft,
            behavior: shouldAnimate ? 'smooth' : 'auto'
          });
        } else {
          segmentedEl.scrollLeft = targetLeft;
        }
      } catch (_err) {
        segmentedEl.scrollLeft = targetLeft;
      }
    }
  }

  function syncAllSegmented(options) {
    if (!doc || typeof doc.querySelectorAll !== 'function') return;
    var rails = doc.querySelectorAll('.lg-segmented');
    for (var i = 0; i < rails.length; i += 1) {
      syncSegmented(rails[i], options);
    }
  }

  function clearAllStretching() {
    if (!doc || typeof doc.querySelectorAll !== 'function') return;
    var thumbs = doc.querySelectorAll('.lg-segmented-thumb.is-stretching');
    for (var i = 0; i < thumbs.length; i += 1) {
      if (thumbs[i].__apsStretchTimer) {
        clearTimeout(thumbs[i].__apsStretchTimer);
        thumbs[i].__apsStretchTimer = 0;
      }
      if (thumbs[i].classList) {
        thumbs[i].classList.remove('is-stretching');
      }
    }
  }

  function bindEnvironmentObservers() {
    if (typeof win.ResizeObserver === 'function') {
      segmentedResizeObserver = new win.ResizeObserver(function (entries) {
        if (!entries || !entries.length) return;
        for (var i = 0; i < entries.length; i += 1) {
          var target = entries[i] && entries[i].target;
          if (target) {
            syncSegmented(target, { animate: false });
          }
        }
      });
    }

    if (typeof win.addEventListener === 'function') {
      win.addEventListener('resize', function () {
        if (resizeRafId) return;
        resizeRafId = scheduleFrame(function () {
          resizeRafId = 0;
          syncAllSegmented({ animate: false });
        });
      }, { passive: true });
    }

    if (win.matchMedia) {
      try {
        var mq = win.matchMedia('(prefers-reduced-motion: reduce)');
        var onMotionChange = function () {
          if (isReducedMotion()) {
            cancelFrame(pointerRafId);
            pointerRafId = 0;
            resetAllCards();
            clearAllStretching();
          }
          syncAllSegmented({ animate: false });
        };
        if (mq && typeof mq.addEventListener === 'function') {
          mq.addEventListener('change', onMotionChange);
        } else if (mq && typeof mq.addListener === 'function') {
          mq.addListener(onMotionChange);
        }
      } catch (_err) {
        // Ignore matchMedia subscription issues in minimal runtimes
      }
    }

    if (doc && doc.fonts && doc.fonts.ready && typeof doc.fonts.ready.then === 'function') {
      doc.fonts.ready.then(function () {
        syncAllSegmented({ animate: false });
      }).catch(function () {
        // Ignore font readiness rejections offline
      });
    }
  }

  function refresh() {
    detectRefractionEngine();
    if (isReducedMotion() || isPosterMode()) {
      resetAllCards();
      clearAllStretching();
    }
    syncAllSegmented({ animate: false });
  }

  function init() {
    detectRefractionEngine();
    if (!initialized) {
      initialized = true;
      bindPointerDelegation();
      bindEnvironmentObservers();
    }
    syncAllSegmented({ animate: false });
  }

  var api = Object.freeze({
    init: init,
    syncSegmented: syncSegmented,
    syncAllSegmented: syncAllSegmented,
    refresh: refresh
  });

  win.APSLiquidPhysics = api;
})(typeof window !== 'undefined' ? window : globalThis);
