'use strict';

// 中心长按切页：唯一计时源（1000ms）+ #rhine-hold-ring 进度描边 + 递进脉冲。
// 旧版 1.5s centerHold（rhine-orbit.js）已移除，本文件接管全部计时、进度、脉冲与取消。
(() => {
  const motif = window.RhineMotif;
  if (!motif?.rotate) return;

  const root = document.documentElement;
  const slot = document.getElementById('rhine-motif-slot');
  const hit = document.getElementById('rhine-rotate-hit');
  const specimen = document.getElementById('specimenPanel');
  const holdRing = document.getElementById('rhine-hold-ring');
  const holdArc = holdRing ? holdRing.querySelector('circle') : null;
  const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)');

  const HOLD_MS = 1000;          // 长按 1 秒，满圈切换页面
  const MOVE_TOLERANCE = 12;     // 位移容差，超出即取消
  const ARC_LENGTH = 360;        // 镜像半弧各占 pathLength 720 的一半
  const PULSE_FIRST_MS = 320;    // 首帧不立即脉冲，免得跟普通点击混同
  const PULSE_MIN_MS = 170;      // 越接近满圈越密（320 → 170）
  const ROLLBACK_MS = 180;       // 中途松手的回退动画

  let press = null;
  let arcRecovery = null;
  let previewFrame = 0;
  function clearPreview(progress) {
    cancelAnimationFrame(previewFrame);
    if (!progress || reducedQuery.matches || document.hidden) {
      motif.previewLedger(0);
      return;
    }
    const start = performance.now();
    function unwind(now) {
      const p = Math.min(1, Math.max(0, (now - start) / ROLLBACK_MS));
      motif.previewLedger(progress * (1 - p) ** 3);
      if (p < 1) previewFrame = requestAnimationFrame(unwind);
    }
    previewFrame = requestAnimationFrame(unwind);
  }

  new ResizeObserver(([{ contentRect }]) => {
    const diameter = Math.min(contentRect.width, contentRect.height) * 0.24;
    hit.style.setProperty('--rhine-rotate-diameter', `${diameter}px`);
  }).observe(motif.canvas);

  slot.addEventListener('rhine-renderer-lost',cancel);
  const available = () => !motif.flat && !root.hasAttribute('data-intercept') && motif.form() !== 'turbine' && !document.hidden && specimen.hidden &&
    !root.hasAttribute('data-startup') && !root.dataset.transition &&
    !slot.hasAttribute('data-rhine-rotating');

  // progress: 0..1 -> 圆环顺时针生长（dashoffset 360 -> 0）
  function setArc(progress) {
    if (!holdArc) return;
    holdArc.style.strokeDashoffset = String(ARC_LENGTH * (1 - Math.min(1, Math.max(0, progress))));
  }

  function hideRing() {
    if (holdRing) holdRing.removeAttribute('data-active');
  }

  function showRing() {
    if (arcRecovery && arcRecovery.cancel) arcRecovery.cancel();
    arcRecovery = null;
    if (holdRing) {
      holdRing.querySelector('text').textContent = {mobius:'LEDGER', dna:'DAILY'}[motif.form()];
      holdRing.setAttribute('data-active', '');
    }
  }

  // 回退：从当前进度平滑收回 0，动画结束后才隐藏圆环
  function rollback(progress) {
    if (!holdRing || !holdArc || reducedQuery.matches) {
      setArc(0);
      hideRing();
      return;
    }
    if (arcRecovery && arcRecovery.cancel) arcRecovery.cancel();
    const from = String(ARC_LENGTH * (1 - Math.min(1, Math.max(0, progress))));
    const anim = holdArc.animate(
      [{ strokeDashoffset: from }, { strokeDashoffset: String(ARC_LENGTH) }],
      { duration: ROLLBACK_MS, easing: 'ease-out' }
    );
    arcRecovery = anim;
    anim.onfinish = () => {
      if (arcRecovery !== anim) return;
      arcRecovery = null;
      setArc(0);
      hideRing();
    };
    if (anim.finished && anim.finished.catch) anim.finished.catch(() => {});
  }

  function cancel() {
    if (!press) return;
    const { frame, progress } = press;
    cancelAnimationFrame(frame);
    if (!press.attempted) window.RhineAudio?.cancelHold(press.target);
    if (press.preview) clearPreview(press.attempted ? 0 : progress);
    press = null;
    delete root.dataset.rotationHold;
    rollback(progress);
  }

  function completeHold() {
    if (!press || press.attempted) return;
    if (!available()) {
      cancel();
      return;
    }
    if (press.preview) motif.previewLedger(1);
    const target = motif.rotate();
    press.attempted = Boolean(target);
    if (target) hideRing();
    else cancel();
  }

  function tick(time) {
    if (!press) return;
    if (!available()) {
      cancel();
      return;
    }
    const progress = Math.min(1, (time - press.startedAt) / HOLD_MS);
    press.progress = progress;

    if (!press.reduced) {
      setArc(progress);
      if (press.preview) motif.previewLedger(progress);
      // 视觉递进脉冲：320ms 起，间隔线性收窄到 170ms
      if (time >= press.nextPulse) {
        motif.pulse?.({ source: 'hold' });
        press.nextPulse = time + (PULSE_FIRST_MS - (PULSE_FIRST_MS - PULSE_MIN_MS) * progress);
      }
    }

    if (progress < 1) {
      press.frame = requestAnimationFrame(tick);
      return;
    }
    completeHold();
  }

  hit.addEventListener('pointerdown', event => {
    // Keep the original document-level telemetry gesture away from this hit area.
    event.stopPropagation();
    if (event.button !== 0 || !event.isPrimary || press || !available()) return;

    hit.setPointerCapture(event.pointerId);
    const reduced = reducedQuery.matches;
    const startedAt = performance.now();
    clearPreview(0);
    press = {
      target: motif.form() === 'mobius' ? 'dna' : 'mobius',
      preview: !reduced && motif.form() === 'mobius',
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      startedAt,
      progress: 0,
      frame: 0,
      reduced,
      attempted: false,
      nextPulse: startedAt + PULSE_FIRST_MS,
    };
    root.dataset.rotationHold = "";
    window.RhineAudio?.hold(press.target);
    if (reduced) {
      // 减弱动效：不画进度环、不发脉冲，只保留静态计时（仍 1000ms 切页）
      hideRing();
    } else {
      setArc(0);
      showRing();
    }
    press.frame = requestAnimationFrame(tick);
  });

  hit.addEventListener('pointermove', event => {
    if (!press || press.id !== event.pointerId) return;
    const { left, top, right, bottom } = hit.getBoundingClientRect();
    const { clientX: x, clientY: y } = event;
    if (x < left || x > right || y < top || y > bottom ||
        Math.hypot(x - press.x, y - press.y) > MOVE_TOLERANCE) cancel();
  });

  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    hit.addEventListener(type, event => {
      if (!press || press.id !== event.pointerId) return;
      if (type === 'pointerup' && performance.now() - press.startedAt >= HOLD_MS &&
          Math.hypot(event.clientX - press.x, event.clientY - press.y) <= MOVE_TOLERANCE) {
        completeHold();
        if (press) cancel();
      } else {
        cancel();
      }
    });
  }

  hit.addEventListener('contextmenu', event => event.preventDefault());
  window.addEventListener('keydown', event => {
    if (press && event.key === 'Escape' && !event.isComposing && event.keyCode !== 229) {
      event.preventDefault();
      event.stopPropagation();
      cancel();
    }
  }, true);
  window.addEventListener('blur', cancel);
  document.addEventListener('visibilitychange', cancel);
  new MutationObserver(() => {
    if (!available()) cancel();
  }).observe(root, { attributes: true, attributeFilter: ['data-transition', 'data-startup'] });
})();
