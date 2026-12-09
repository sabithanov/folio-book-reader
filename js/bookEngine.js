/**
 * Realistic 3D Interactive Book Page-Turning Engine
 *
 * Supports BOTH:
 * - Desktop 2-Page Hardcover Spread Mode (left + right pages, full 0deg <-> -180deg flip)
 * - Mobile Single-Page 3D Flip Mode (100% full-width readable page, 0deg <-> -125deg paperback sweep)
 *
 * Features:
 * - True physical forward AND reverse page flips
 * - Live pointer/touch drag-to-turn with velocity flick detection & spring-back cancellation
 * - Dynamic overhead specular paper lighting & directional cast shadows
 * - Corner-peel hover affordances & dynamic stacked page-edge thickness
 */

export class BookFlipEngine {
  constructor(elements, { onSpreadChange, onTurnSound } = {}) {
    this.el = elements;
    this.onSpreadChange = onSpreadChange || (() => {});
    this.onTurnSound = onTurnSound || (() => {});

    this.pages = [];
    this.singlePageMode = false;
    this.totalSpreads = 1;
    this.currentSpread = 0;

    this.activeTurn = null;
    this.stepQueue = [];
    this.rafId = null;

    this._bindInteractions();
  }

  setSinglePageMode(isSingle) {
    this.singlePageMode = Boolean(isSingle);
    if (this.el.bookShell) {
      this.el.bookShell.classList.toggle('single-page-mode', this.singlePageMode);
    }
  }

  isSinglePageMode() {
    return this.singlePageMode;
  }

  loadPages(pages, initialStep = 0) {
    this._cancelAllAnimations();
    this.pages = pages;
    this.totalSpreads = this.singlePageMode
      ? Math.max(1, pages.length)
      : Math.max(1, Math.floor(pages.length / 2));
    this.currentSpread = Math.max(0, Math.min(initialStep, this.totalSpreads - 1));
    this._renderStaticSpread(this.currentSpread);
    this._updateStacks(this.currentSpread);
    this._hideShadows();
    this.onSpreadChange(this.currentSpread, this.totalSpreads);
  }

  getSpread() {
    return this.currentSpread;
  }

  getTotalSpreads() {
    return this.totalSpreads;
  }

  /**
   * Returns the array of 1 (mobile) or 2 (desktop) visible page indices for a given step.
   */
  getPageIndicesForStep(step = this.currentSpread) {
    if (this.singlePageMode) {
      return [step];
    }
    return [step * 2, step * 2 + 1];
  }

  refreshCurrentSpread() {
    if (this.activeTurn) return;
    this._renderStaticSpread(this.currentSpread);
  }

  canTurnForward() {
    return this.currentSpread < this.totalSpreads - 1;
  }

  canTurnReverse() {
    return this.currentSpread > 0;
  }

  turnForward() {
    if (this.activeTurn && this.activeTurn.isDragging) return;
    if (this.activeTurn) {
      const projected = this._projectedSpread();
      if (projected < this.totalSpreads - 1 && this.stepQueue.length < 4) {
        this.stepQueue.push(1);
        this.activeTurn.duration = Math.min(this.activeTurn.duration, 240);
      }
      return;
    }
    if (!this.canTurnForward()) return;
    this._startAnimatedTurn('forward');
  }

  turnReverse() {
    if (this.activeTurn && this.activeTurn.isDragging) return;
    if (this.activeTurn) {
      const projected = this._projectedSpread();
      if (projected > 0 && this.stepQueue.length < 4) {
        this.stepQueue.push(-1);
        this.activeTurn.duration = Math.min(this.activeTurn.duration, 240);
      }
      return;
    }
    if (!this.canTurnReverse()) return;
    this._startAnimatedTurn('reverse');
  }

  jumpToSpread(targetSpread) {
    const clamped = Math.max(0, Math.min(targetSpread, this.totalSpreads - 1));
    if (clamped === this.currentSpread && !this.activeTurn) return;

    this._cancelAllAnimations();
    const diff = clamped - this.currentSpread;

    if (Math.abs(diff) === 1) {
      this._startAnimatedTurn(diff > 0 ? 'forward' : 'reverse');
      return;
    }

    const dir = diff > 0 ? 'forward' : 'reverse';
    const intermediate = diff > 0 ? clamped - 1 : clamped + 1;
    this.currentSpread = intermediate;
    this._renderStaticSpread(this.currentSpread);
    this._updateStacks(this.currentSpread);
    this._startAnimatedTurn(dir, 420);
  }

  _projectedSpread() {
    let spread = this.currentSpread;
    if (this.activeTurn && this.activeTurn.willComplete) {
      spread += this.activeTurn.direction === 'forward' ? 1 : -1;
    }
    for (const s of this.stepQueue) spread += s;
    return spread;
  }

  _bindInteractions() {
    const { dragZoneLeft, dragZoneRight, cornerPeelLeft, cornerPeelRight, bookSpread } = this.el;

    dragZoneRight.addEventListener('pointerenter', () => {
      if (!this.activeTurn && this.canTurnForward()) {
        cornerPeelRight.classList.add('visible');
      }
    });
    dragZoneRight.addEventListener('pointerleave', () => {
      cornerPeelRight.classList.remove('visible');
    });

    dragZoneLeft.addEventListener('pointerenter', () => {
      if (!this.activeTurn && this.canTurnReverse()) {
        cornerPeelLeft.classList.add('visible');
      }
    });
    dragZoneLeft.addEventListener('pointerleave', () => {
      cornerPeelLeft.classList.remove('visible');
    });

    const onPointerDown = (e, side) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (e.target.closest('button')) return;
      if (this.activeTurn) return;

      const rect = bookSpread.getBoundingClientRect();
      // In mobile single-page mode, determine side cleanly by tap/touch horizontal position
      let resolvedSide = side;
      if (this.singlePageMode) {
        const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
        resolvedSide = relX < 0.36 ? 'left' : 'right';
      }

      const direction = resolvedSide === 'right' ? 'forward' : 'reverse';
      if (direction === 'forward' && !this.canTurnForward()) return;
      if (direction === 'reverse' && !this.canTurnReverse()) return;

      cornerPeelLeft.classList.remove('visible');
      cornerPeelRight.classList.remove('visible');

      const startProgress = direction === 'forward' ? 0.015 : 0.985;
      const grabNormY = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height) * 2 - 1));

      this._prepareLeaf(direction, startProgress);
      this.activeTurn.isDragging = true;
      this.activeTurn.pointerId = e.pointerId;
      this.activeTurn.startX = e.clientX;
      this.activeTurn.lastX = e.clientX;
      this.activeTurn.lastTime = performance.now();
      this.activeTurn.velocity = 0;
      this.activeTurn.moved = false;
      this.activeTurn.grabNormY = grabNormY;
      this.activeTurn.bookRect = rect;

      e.currentTarget.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e) => {
      const turn = this.activeTurn;
      if (!turn || !turn.isDragging || turn.pointerId !== e.pointerId) return;

      const now = performance.now();
      const dt = Math.max(8, now - turn.lastTime);
      const dx = e.clientX - turn.lastX;
      turn.velocity = dx / dt;
      turn.lastX = e.clientX;
      turn.lastTime = now;

      if (Math.abs(e.clientX - turn.startX) > 9) {
        turn.moved = true;
      }

      const rect = turn.bookRect;
      const rawProgress = (rect.right - e.clientX) / Math.max(120, rect.width);
      const clamped = Math.max(0.005, Math.min(0.995, rawProgress));
      turn.progress = clamped;
      turn.grabNormY = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height) * 2 - 1));
      this._applyTurnPose(turn.progress, turn.grabNormY);
    };

    const onPointerUpOrCancel = (e) => {
      const turn = this.activeTurn;
      if (!turn || !turn.isDragging || turn.pointerId !== e.pointerId) return;

      turn.isDragging = false;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch (_) {
        // Ignore
      }

      if (!turn.moved) {
        this._finishTurnAnimation(true, this.singlePageMode ? 480 : 620);
        return;
      }

      let shouldComplete = false;
      const threshold = this.singlePageMode ? 0.32 : 0.42;
      if (turn.direction === 'forward') {
        shouldComplete = turn.progress > threshold || turn.velocity < -0.3;
      } else {
        shouldComplete = turn.progress < 1 - threshold || turn.velocity > 0.3;
      }

      const remainingDist = shouldComplete
        ? (turn.direction === 'forward' ? 1 - turn.progress : turn.progress)
        : (turn.direction === 'forward' ? turn.progress : 1 - turn.progress);

      const duration = Math.max(200, Math.min(540, 160 + remainingDist * 380));
      this._finishTurnAnimation(shouldComplete, duration);
    };

    dragZoneRight.addEventListener('pointerdown', (e) => onPointerDown(e, 'right'));
    dragZoneRight.addEventListener('pointermove', onPointerMove);
    dragZoneRight.addEventListener('pointerup', onPointerUpOrCancel);
    dragZoneRight.addEventListener('pointercancel', onPointerUpOrCancel);

    dragZoneLeft.addEventListener('pointerdown', (e) => onPointerDown(e, 'left'));
    dragZoneLeft.addEventListener('pointermove', onPointerMove);
    dragZoneLeft.addEventListener('pointerup', onPointerUpOrCancel);
    dragZoneLeft.addEventListener('pointercancel', onPointerUpOrCancel);
  }

  _prepareLeaf(direction, initialProgress) {
    const s = this.currentSpread;
    const isForward = direction === 'forward';
    const targetSpread = isForward ? s + 1 : s - 1;

    const leaf = document.createElement('div');
    leaf.className = this.singlePageMode ? 'turning-leaf turning-leaf-single' : 'turning-leaf';

    if (this.singlePageMode) {
      // Single-page mobile flip:
      // Forward: reveal target page (s+1) underneath; turning leaf carries current page (s)
      // Reverse: keep current page (s) underneath; turning leaf swings target page (s-1) back over it
      const underlyingIdx = isForward ? targetSpread : s;
      const leafFrontIdx = isForward ? s : targetSpread;

      this._renderHalfPage('right', underlyingIdx);

      const frontFace = document.createElement('div');
      frontFace.className = 'leaf-face leaf-front';
      frontFace.innerHTML = `
        <div class="page-surface page-surface-right">${this.pages[leafFrontIdx]?.html || ''}</div>
        <div class="gutter-shadow gutter-shadow-right"></div>
        <div class="leaf-lighting"></div>
      `;

      const backFace = document.createElement('div');
      backFace.className = 'leaf-face leaf-back leaf-back-paper';
      backFace.innerHTML = `<div class="leaf-lighting"></div>`;

      leaf.appendChild(frontFace);
      leaf.appendChild(backFace);

      this.el.turningLayer.innerHTML = '';
      this.el.turningLayer.appendChild(leaf);

      this.activeTurn = {
        direction,
        targetSpread,
        leaf,
        frontLighting: frontFace.querySelector('.leaf-lighting'),
        backLighting: backFace.querySelector('.leaf-lighting'),
        progress: initialProgress,
        isDragging: false,
        willComplete: true,
        grabNormY: 0.25,
        duration: 480,
      };

      this._applyTurnPose(initialProgress, 0.25);
      return;
    }

    // Desktop 2-page spread flip
    const frontPageIndex = isForward ? 2 * s + 1 : 2 * targetSpread + 1;
    const backPageIndex = isForward ? 2 * targetSpread : 2 * s;

    if (isForward) {
      this._renderHalfPage('left', 2 * s);
      this._renderHalfPage('right', 2 * targetSpread + 1);
    } else {
      this._renderHalfPage('left', 2 * targetSpread);
      this._renderHalfPage('right', 2 * s + 1);
    }

    const frontFace = document.createElement('div');
    frontFace.className = 'leaf-face leaf-front';
    frontFace.innerHTML = `
      <div class="page-surface page-surface-right">${this.pages[frontPageIndex]?.html || ''}</div>
      <div class="gutter-shadow gutter-shadow-right"></div>
      <div class="leaf-lighting"></div>
    `;

    const backFace = document.createElement('div');
    backFace.className = 'leaf-face leaf-back';
    backFace.innerHTML = `
      <div class="page-surface page-surface-left">${this.pages[backPageIndex]?.html || ''}</div>
      <div class="gutter-shadow gutter-shadow-left"></div>
      <div class="leaf-lighting"></div>
    `;

    leaf.appendChild(frontFace);
    leaf.appendChild(backFace);

    this.el.turningLayer.innerHTML = '';
    this.el.turningLayer.appendChild(leaf);

    this.activeTurn = {
      direction,
      targetSpread,
      leaf,
      frontLighting: frontFace.querySelector('.leaf-lighting'),
      backLighting: backFace.querySelector('.leaf-lighting'),
      progress: initialProgress,
      isDragging: false,
      willComplete: true,
      grabNormY: 0.35,
      duration: 640,
    };

    this._applyTurnPose(initialProgress, 0.35);
  }

  _startAnimatedTurn(direction, duration) {
    const startP = direction === 'forward' ? 0 : 1;
    const dur = duration || (this.singlePageMode ? 480 : 640);
    this._prepareLeaf(direction, startP);
    this._finishTurnAnimation(true, dur);
  }

  _finishTurnAnimation(willComplete, duration = 600) {
    const turn = this.activeTurn;
    if (!turn) return;

    turn.willComplete = willComplete;
    turn.duration = duration;

    const startProgress = turn.progress;
    const endProgress = willComplete
      ? (turn.direction === 'forward' ? 1 : 0)
      : (turn.direction === 'forward' ? 0 : 1);

    const startFlex = turn.grabNormY || 0.25;
    const startTime = performance.now();

    if (willComplete) {
      this.onTurnSound(turn.direction, 0.9);
    } else {
      this.onTurnSound('cancel', 0.45);
    }

    const step = (now) => {
      if (!this.activeTurn || this.activeTurn !== turn) return;

      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / Math.max(100, turn.duration));
      const eased = 1 - Math.pow(1 - t, 3.2);

      turn.progress = startProgress + (endProgress - startProgress) * eased;
      const currentFlex = startFlex * (1 - eased);
      this._applyTurnPose(turn.progress, currentFlex);

      if (t < 1) {
        this.rafId = requestAnimationFrame(step);
      } else {
        this._completeTurn(turn);
      }
    };

    this.rafId = requestAnimationFrame(step);
  }

  _completeTurn(turn) {
    if (turn.willComplete) {
      this.currentSpread = turn.targetSpread;
    }

    this.el.turningLayer.innerHTML = '';
    this._renderStaticSpread(this.currentSpread);
    this._updateStacks(this.currentSpread);
    this._hideShadows();
    this.activeTurn = null;
    this.rafId = null;

    this.onSpreadChange(this.currentSpread, this.totalSpreads);

    if (this.stepQueue.length > 0) {
      const nextStep = this.stepQueue.shift();
      if (nextStep > 0 && this.canTurnForward()) {
        this._startAnimatedTurn('forward', 300);
      } else if (nextStep < 0 && this.canTurnReverse()) {
        this._startAnimatedTurn('reverse', 300);
      } else {
        this.stepQueue = [];
      }
    }
  }

  _applyTurnPose(p, grabNormY = 0) {
    const turn = this.activeTurn;
    if (!turn) return;

    const clampedP = Math.max(0, Math.min(1, p));
    const arc = Math.sin(Math.PI * clampedP);

    if (this.singlePageMode) {
      // Single-page paperback sweep (0deg flat -> -118deg off left edge)
      const angleDeg = -118 * clampedP;
      const liftZ = arc * 8;
      const flexSkewY = grabNormY * arc * 1.4;
      const fadeOut = clampedP > 0.78 ? Math.max(0, 1 - (clampedP - 0.78) / 0.22) : 1;

      turn.leaf.style.transform = `translateZ(${liftZ.toFixed(2)}px) rotateY(${angleDeg.toFixed(3)}deg) skewY(${flexSkewY.toFixed(2)}deg)`;
      turn.leaf.style.opacity = fadeOut.toFixed(3);

      const shadeAlpha = (0.04 + clampedP * 0.28).toFixed(3);
      const specAlpha = (Math.sin(clampedP * Math.PI) * 0.22).toFixed(3);
      const specPos = Math.round(80 - clampedP * 60);
      turn.frontLighting.style.background = `linear-gradient(90deg,
        rgba(15, 10, 5, ${(clampedP * 0.2).toFixed(3)}) 0%,
        rgba(255, 250, 238, ${specAlpha}) ${specPos}%,
        rgba(15, 10, 5, ${shadeAlpha}) 100%)`;

      const { castShadowRight } = this.el;
      const shadowStrength = Math.max(0, 1 - clampedP);
      const reach = Math.round(25 + shadowStrength * 70);
      castShadowRight.style.opacity = (0.48 * shadowStrength).toFixed(3);
      castShadowRight.style.background = `linear-gradient(90deg,
        rgba(12, 8, 4, 0.58) 0%,
        rgba(12, 8, 4, 0.2) ${Math.round(reach * 0.45)}%,
        rgba(12, 8, 4, 0) ${reach}%)`;
      return;
    }

    // Desktop 2-page spread pose
    const angleDeg = -180 * clampedP;
    const liftZ = arc * 12;
    const flexSkewY = grabNormY * arc * 2.1;

    turn.leaf.style.transform = `translateZ(${liftZ.toFixed(2)}px) rotateY(${angleDeg.toFixed(3)}deg) skewY(${flexSkewY.toFixed(2)}deg)`;
    turn.leaf.style.opacity = '1';

    if (clampedP <= 0.5) {
      const local = clampedP * 2;
      const shadeAlpha = (0.04 + local * 0.24).toFixed(3);
      const specAlpha = (Math.sin(local * Math.PI) * 0.26).toFixed(3);
      const specPos = Math.round(82 - local * 58);
      turn.frontLighting.style.background = `linear-gradient(90deg,
        rgba(15, 10, 5, ${(local * 0.22).toFixed(3)}) 0%,
        rgba(255, 250, 238, ${specAlpha}) ${specPos}%,
        rgba(15, 10, 5, ${shadeAlpha}) 100%)`;
      turn.backLighting.style.background = 'none';
    } else {
      const local = (clampedP - 0.5) * 2;
      const inv = 1 - local;
      const shadeAlpha = (0.03 + inv * 0.25).toFixed(3);
      const specAlpha = (Math.sin(local * Math.PI) * 0.24).toFixed(3);
      const specPos = Math.round(22 + local * 58);
      turn.backLighting.style.background = `linear-gradient(270deg,
        rgba(15, 10, 5, ${(inv * 0.22).toFixed(3)}) 0%,
        rgba(255, 250, 238, ${specAlpha}) ${specPos}%,
        rgba(15, 10, 5, ${shadeAlpha}) 100%)`;
      turn.frontLighting.style.background = 'none';
    }

    const { castShadowLeft, castShadowRight } = this.el;
    if (clampedP < 0.5) {
      const intensity = Math.pow(1 - clampedP * 2, 0.75);
      const reach = Math.round(28 + intensity * 68);
      castShadowRight.style.opacity = (0.48 * intensity + 0.08 * arc).toFixed(3);
      castShadowRight.style.background = `linear-gradient(90deg,
        rgba(12, 8, 4, 0.62) 0%,
        rgba(12, 8, 4, 0.24) ${Math.round(reach * 0.45)}%,
        rgba(12, 8, 4, 0) ${reach}%)`;

      castShadowLeft.style.opacity = (arc * 0.22).toFixed(3);
      castShadowLeft.style.background = `linear-gradient(270deg,
        rgba(12, 8, 4, 0.45) 0%,
        rgba(12, 8, 4, 0) 32%)`;
    } else {
      const intensity = Math.pow((clampedP - 0.5) * 2, 0.75);
      const openFactor = 1 - intensity;
      const reach = Math.round(24 + openFactor * 72);
      castShadowLeft.style.opacity = (0.5 * openFactor + 0.06 * arc).toFixed(3);
      castShadowLeft.style.background = `linear-gradient(270deg,
        rgba(12, 8, 4, 0.62) 0%,
        rgba(12, 8, 4, 0.22) ${Math.round(reach * 0.48)}%,
        rgba(12, 8, 4, 0) ${reach}%)`;

      castShadowRight.style.opacity = (arc * 0.2).toFixed(3);
      castShadowRight.style.background = `linear-gradient(90deg,
        rgba(12, 8, 4, 0.42) 0%,
        rgba(12, 8, 4, 0) 30%)`;
    }
  }

  _renderStaticSpread(stepIndex) {
    if (this.singlePageMode) {
      this._renderHalfPage('right', stepIndex);
      return;
    }
    this._renderHalfPage('left', 2 * stepIndex);
    this._renderHalfPage('right', 2 * stepIndex + 1);
  }

  _renderHalfPage(side, pageIndex) {
    const target = side === 'left' ? this.el.staticLeft : this.el.staticRight;
    target.innerHTML = this.pages[pageIndex]?.html || '';
  }

  _updateStacks(spreadIndex) {
    const ratio = this.totalSpreads <= 1 ? 0.5 : spreadIndex / (this.totalSpreads - 1);
    const minW = 2;
    const maxW = this.singlePageMode ? 9 : 14;
    const leftW = Math.round(minW + ratio * (maxW - minW));
    const rightW = Math.round(maxW - ratio * (maxW - minW));

    this.el.leftPageStack.style.width = `${leftW}px`;
    this.el.leftPageStack.style.left = `${-leftW + 1}px`;
    this.el.rightPageStack.style.width = `${rightW}px`;
    this.el.rightPageStack.style.right = `${-rightW + 1}px`;
  }

  _hideShadows() {
    this.el.castShadowLeft.style.opacity = '0';
    this.el.castShadowRight.style.opacity = '0';
  }

  _cancelAllAnimations() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.activeTurn = null;
    this.stepQueue = [];
    this.el.turningLayer.innerHTML = '';
    this._hideShadows();
  }
}
