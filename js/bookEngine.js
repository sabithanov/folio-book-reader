/**
 * Realistic 3D Interactive Book Page-Turning Engine
 *
 * Supports:
 * - True physical forward (right -> left) AND reverse (left -> right) page flips
 * - Live pointer drag-to-turn with velocity flick detection & spring-back cancellation
 * - Subtle paper flex (skewY + translateZ arc) coupled to drag grab point
 * - Dynamic overhead reading-lamp specular lighting across the turning leaf
 * - Dynamic directional cast shadows on the stationary underlying pages
 * - Interactive corner-peel hover affordances on both left (reverse) and right (forward) corners
 * - Cascading rapid multi-page flips when jumping across chapters or clicking rapidly
 * - Dynamic left & right stacked page-edge thickness synced with book progress
 */

export class BookFlipEngine {
  constructor(elements, { onSpreadChange, onTurnSound } = {}) {
    this.el = elements;
    this.onSpreadChange = onSpreadChange || (() => {});
    this.onTurnSound = onTurnSound || (() => {});

    this.pages = [];
    this.totalSpreads = 1;
    this.currentSpread = 0;

    // Active single-leaf state (either dragging or animating)
    this.activeTurn = null;
    // Queued steps for smooth rapid clicks or chapter jumps
    this.stepQueue = [];
    this.rafId = null;

    this._bindInteractions();
  }

  loadPages(pages, initialSpread = 0) {
    this._cancelAllAnimations();
    this.pages = pages;
    this.totalSpreads = Math.max(1, Math.floor(pages.length / 2));
    this.currentSpread = Math.max(0, Math.min(initialSpread, this.totalSpreads - 1));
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
   * Re-renders the currently resting spread in-place (used when live page translation arrives).
   */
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

  /**
   * Public trigger for a realistic forward turn (right -> left)
   */
  turnForward() {
    if (this.activeTurn && this.activeTurn.isDragging) return;
    if (this.activeTurn) {
      // Queue another rapid turn if we're within bounds
      const projected = this._projectedSpread();
      if (projected < this.totalSpreads - 1 && this.stepQueue.length < 4) {
        this.stepQueue.push(1);
        // Slightly speed up current turn for snappy cascading feel
        this.activeTurn.duration = Math.min(this.activeTurn.duration, 260);
      }
      return;
    }
    if (!this.canTurnForward()) return;
    this._startAnimatedTurn('forward');
  }

  /**
   * Public trigger for a realistic reverse turn (left -> right)
   */
  turnReverse() {
    if (this.activeTurn && this.activeTurn.isDragging) return;
    if (this.activeTurn) {
      const projected = this._projectedSpread();
      if (projected > 0 && this.stepQueue.length < 4) {
        this.stepQueue.push(-1);
        this.activeTurn.duration = Math.min(this.activeTurn.duration, 260);
      }
      return;
    }
    if (!this.canTurnReverse()) return;
    this._startAnimatedTurn('reverse');
  }

  /**
   * Smoothly jump to a target spread (with a quick 1-3 page flutter animation!)
   */
  jumpToSpread(targetSpread) {
    const clamped = Math.max(0, Math.min(targetSpread, this.totalSpreads - 1));
    if (clamped === this.currentSpread && !this.activeTurn) return;

    this._cancelAllAnimations();
    const diff = clamped - this.currentSpread;

    if (Math.abs(diff) === 1) {
      this._startAnimatedTurn(diff > 0 ? 'forward' : 'reverse');
      return;
    }

    // For larger jumps, perform a realistic brisk 2-leaf flutter into the destination spread
    const dir = diff > 0 ? 'forward' : 'reverse';
    const intermediate = diff > 0 ? clamped - 1 : clamped + 1;
    this.currentSpread = intermediate;
    this._renderStaticSpread(this.currentSpread);
    this._updateStacks(this.currentSpread);
    this._startAnimatedTurn(dir, 460);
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

    // Hover corner peel previews (distinctly inviting forward & reverse turns)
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

    // Pointer down initiates interactive drag or click-to-turn
    const onPointerDown = (e, side) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (e.target.closest('button')) return;
      if (this.activeTurn) return;

      const direction = side === 'right' ? 'forward' : 'reverse';
      if (direction === 'forward' && !this.canTurnForward()) return;
      if (direction === 'reverse' && !this.canTurnReverse()) return;

      cornerPeelLeft.classList.remove('visible');
      cornerPeelRight.classList.remove('visible');

      const rect = bookSpread.getBoundingClientRect();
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
      turn.velocity = dx / dt; // px per ms
      turn.lastX = e.clientX;
      turn.lastTime = now;

      if (Math.abs(e.clientX - turn.startX) > 9) {
        turn.moved = true;
      }

      const rect = turn.bookRect;
      // Map pointer X across the book spread width into [0, 1] turn progress
      // Right edge = 0, Left edge = 1
      const rawProgress = (rect.right - e.clientX) / Math.max(120, rect.width);
      const clamped = Math.max(0.005, Math.min(0.995, rawProgress));
      turn.progress = clamped;

      // Update vertical grab flex dynamically as the user pulls up/down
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
        // Ignore if capture already released
      }

      // Simple click (minimal drag): complete the turn gracefully!
      if (!turn.moved) {
        this._finishTurnAnimation(true, 620);
        return;
      }

      // Determine whether to complete or spring back based on progress & flick velocity
      let shouldComplete = false;
      if (turn.direction === 'forward') {
        // Negative velocity = flicking leftward (forward)
        shouldComplete = turn.progress > 0.42 || turn.velocity < -0.35;
      } else {
        // Positive velocity = flicking rightward (reverse)
        shouldComplete = turn.progress < 0.58 || turn.velocity > 0.35;
      }

      const remainingDist = shouldComplete
        ? (turn.direction === 'forward' ? 1 - turn.progress : turn.progress)
        : (turn.direction === 'forward' ? turn.progress : 1 - turn.progress);

      const duration = Math.max(220, Math.min(580, 180 + remainingDist * 440));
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

  /**
   * Build the 3D turning leaf DOM and reveal the underlying target half-page.
   */
  _prepareLeaf(direction, initialProgress) {
    const s = this.currentSpread;
    const isForward = direction === 'forward';
    const targetSpread = isForward ? s + 1 : s - 1;

    // Front face (facing viewer on right side, 0..90 deg)
    // Back face (facing viewer on left side, 90..180 deg)
    const frontPageIndex = isForward ? 2 * s + 1 : 2 * targetSpread + 1;
    const backPageIndex = isForward ? 2 * targetSpread : 2 * s;

    // Reveal the newly uncovered stationary half underneath the lifting leaf!
    if (isForward) {
      // Static left keeps current left page; static right reveals NEXT right page
      this._renderHalfPage('left', 2 * s);
      this._renderHalfPage('right', 2 * targetSpread + 1);
    } else {
      // Static right keeps current right page; static left reveals PREVIOUS left page
      this._renderHalfPage('left', 2 * targetSpread);
      this._renderHalfPage('right', 2 * s + 1);
    }

    const leaf = document.createElement('div');
    leaf.className = 'turning-leaf';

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

  _startAnimatedTurn(direction, duration = 640) {
    const startP = direction === 'forward' ? 0 : 1;
    this._prepareLeaf(direction, startP);
    this._finishTurnAnimation(true, duration);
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

    const startFlex = turn.grabNormY || 0.3;
    const startTime = performance.now();

    // Trigger natural paper rustle audio
    if (willComplete) {
      this.onTurnSound(turn.direction, 0.9);
    } else {
      this.onTurnSound('cancel', 0.45);
    }

    const step = (now) => {
      if (!this.activeTurn || this.activeTurn !== turn) return;

      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / Math.max(100, turn.duration));
      // Weighted paper-settle easing: smooth lift with gentle cushioned landing
      const eased = 1 - Math.pow(1 - t, 3.2);

      turn.progress = startProgress + (endProgress - startProgress) * eased;
      // Flex gracefully relaxes to 0 as the page lands flat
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

    // Process any queued rapid turns smoothly
    if (this.stepQueue.length > 0) {
      const nextStep = this.stepQueue.shift();
      if (nextStep > 0 && this.canTurnForward()) {
        this._startAnimatedTurn('forward', 340);
      } else if (nextStep < 0 && this.canTurnReverse()) {
        this._startAnimatedTurn('reverse', 340);
      } else {
        this.stepQueue = [];
      }
    }
  }

  /**
   * Apply realistic 3D rotation, gentle airborne paper arc, subtle corner flex,
   * dynamic specular lighting across the bending paper, and cast shadows onto
   * the stationary pages underneath.
   *
   * @param {number} p 0 (flat right) -> 0.5 (vertical at spine) -> 1 (flat left)
   * @param {number} grabNormY -1 (top corner) to +1 (bottom corner)
   */
  _applyTurnPose(p, grabNormY = 0) {
    const turn = this.activeTurn;
    if (!turn) return;

    const clampedP = Math.max(0, Math.min(1, p));
    const angleDeg = -180 * clampedP;
    const arc = Math.sin(Math.PI * clampedP); // Peaks at 1.0 when perpendicular

    // Subtle physical paper lift and corner flex while mid-air
    const liftZ = arc * 12;
    const flexSkewY = grabNormY * arc * 2.1;

    turn.leaf.style.transform = `translateZ(${liftZ.toFixed(2)}px) rotateY(${angleDeg.toFixed(3)}deg) skewY(${flexSkewY.toFixed(2)}deg)`;

    // Dynamic lighting on the turning leaf (simulating overhead reading lamp + curved bend)
    if (clampedP <= 0.5) {
      // Front face visible (lifting from right)
      const local = clampedP * 2; // 0 -> 1
      const shadeAlpha = (0.04 + local * 0.24).toFixed(3);
      const specAlpha = (Math.sin(local * Math.PI) * 0.26).toFixed(3);
      const specPos = Math.round(82 - local * 58);
      turn.frontLighting.style.background = `linear-gradient(90deg,
        rgba(15, 10, 5, ${(local * 0.22).toFixed(3)}) 0%,
        rgba(255, 250, 238, ${specAlpha}) ${specPos}%,
        rgba(15, 10, 5, ${shadeAlpha}) 100%)`;
      turn.backLighting.style.background = 'none';
    } else {
      // Back face visible (settling onto left)
      const local = (clampedP - 0.5) * 2; // 0 -> 1
      const inv = 1 - local; // 1 at vertical -> 0 when flat left
      const shadeAlpha = (0.03 + inv * 0.25).toFixed(3);
      const specAlpha = (Math.sin(local * Math.PI) * 0.24).toFixed(3);
      const specPos = Math.round(22 + local * 58);
      turn.backLighting.style.background = `linear-gradient(270deg,
        rgba(15, 10, 5, ${(inv * 0.22).toFixed(3)}) 0%,
        rgba(255, 250, 238, ${specAlpha}) ${specPos}%,
        rgba(15, 10, 5, ${shadeAlpha}) 100%)`;
      turn.frontLighting.style.background = 'none';
    }

    // Dynamic cast shadows on underlying stationary pages
    const { castShadowLeft, castShadowRight } = this.el;
    if (clampedP < 0.5) {
      // Leaf hovering above right page -> shadow falls across revealed right page
      const intensity = Math.pow(1 - clampedP * 2, 0.75);
      const reach = Math.round(28 + intensity * 68);
      castShadowRight.style.opacity = (0.48 * intensity + 0.08 * arc).toFixed(3);
      castShadowRight.style.background = `linear-gradient(90deg,
        rgba(12, 8, 4, 0.62) 0%,
        rgba(12, 8, 4, 0.24) ${Math.round(reach * 0.45)}%,
        rgba(12, 8, 4, 0) ${reach}%)`;

      // Soft ambient edge shadow near spine on left page as leaf approaches 90 deg
      castShadowLeft.style.opacity = (arc * 0.22).toFixed(3);
      castShadowLeft.style.background = `linear-gradient(270deg,
        rgba(12, 8, 4, 0.45) 0%,
        rgba(12, 8, 4, 0) 32%)`;
    } else {
      // Leaf descending over left page -> shadow sweeps across old left page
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

  _renderStaticSpread(spreadIndex) {
    this._renderHalfPage('left', 2 * spreadIndex);
    this._renderHalfPage('right', 2 * spreadIndex + 1);
  }

  _renderHalfPage(side, pageIndex) {
    const target = side === 'left' ? this.el.staticLeft : this.el.staticRight;
    target.innerHTML = this.pages[pageIndex]?.html || '';
  }

  _updateStacks(spreadIndex) {
    const ratio = this.totalSpreads <= 1 ? 0.5 : spreadIndex / (this.totalSpreads - 1);
    const minW = 2;
    const maxW = 14;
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
