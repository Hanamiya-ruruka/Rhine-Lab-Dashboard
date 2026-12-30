'use strict';

// The clock is a gesture, never an authentication or data status source.
(() => {
  const clock = document.getElementById('time-access');
  const shell = document.getElementById('rhine-shell');
  const slot = document.getElementById('rhine-motif-slot');
  const screen = document.getElementById('time-intercept');
  const command = screen.querySelector('.ta-command');
  const code = screen.querySelector('.ta-code span');
  const percent = screen.querySelector('.ta-code b');
  const motif = window.RhineMotif;
  if (!motif?.canvas) { clock.hidden = true; return; }
  const root = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const HOLD = 1800;
  let hold, frame, abortTimer, deadline;
  slot.addEventListener('rhine-renderer-lost',()=>{ reset(); clock.hidden=true; });
  function available() {
    return !motif.flat && !document.hidden && !root.matches('[data-startup],[data-transition]') &&
      shell.matches('[data-shared-stage]:is([data-form=mobius],[data-form=dna])') &&
      !slot.hasAttribute('data-rhine-rotating') &&
      !document.querySelector('dialog[open],#specimenPanel:not([hidden]),#led-drawerBackdrop:not([hidden]),#rhine-hold-ring[data-active]');
  }
  function freeze(on) {
    shell.toggleAttribute('data-clock-frozen', on);
    if (!on) clock.dispatchEvent(new Event('clock-resume'));
  }
  function stage(name) {
    if (root.dataset.intercept === name) return;
    root.dataset.intercept = name;
    if (name === 'denied' || name === 'override') {
      command.textContent = name === 'denied' ? 'ACCESS DENIED' : 'OVERRIDE';
      command.dataset.echo = command.textContent;
    }
    if (name === 'cut') window.RhineAudio?.commitAccess();
  }
  function reset() {
    clearTimeout(deadline);
    cancelAnimationFrame(frame);
    if (hold && !hold.committed) window.RhineAudio?.cancelHold('turbine');
    const id = hold?.pointer;
    hold = null;
    if (id != null && clock.hasPointerCapture(id)) clock.releasePointerCapture(id);
    screen.hidden = true;
    delete root.dataset.intercept;
    clock.style.removeProperty('--progress');
    motif.setIntercept(0);
    freeze(false);
  }
  function cancel() {
    if (!hold || hold.committed) return;
    const hint = performance.now() - hold.start > 360;
    reset();
    clock.dataset.abort = hint ? 'OVERRIDE ABORTED' : uiText('长按 1.8 秒 · 时长档案');
    abortTimer = setTimeout(() => delete clock.dataset.abort, 850);
  }
  function draw() {
    if (!hold) return;
    const elapsed = performance.now() - hold.start;
    if (hold.committed) {
      const t = elapsed - hold.committed;
      if (t >= 1420 || document.hidden) { reset(); return; }
      if (t >= 220) stage('lock');
      screen.style.setProperty('--acquire', Math.min(1, Math.max(0, (t - 220) / 650)));
      screen.style.setProperty('--reveal', Math.min(1, Math.max(0, (t - 935) / 485)));
    } else if (!available()) {
      cancel();
      return;
    } else if (elapsed >= HOLD) {
      motif.setIntercept(0);
      let target;
      try { target = motif.rotate('turbine'); }
      finally { if (!target) cancel(); }
      if (!target) return;
      hold.committed = performance.now() - hold.start;
      deadline = setTimeout(reset, 2500);
      stage('cut');
      freeze(false);
    } else {
      const p = elapsed / HOLD;
      stage(elapsed < 450 ? 'probe' : elapsed < 1100 ? 'denied' : 'override');
      clock.style.setProperty('--progress', p);
      if (elapsed >= 450) {
        screen.style.setProperty('--progress', p);
        percent.textContent = Math.floor(p * 100) + '%';
        const beat = Math.floor(elapsed / 76);
        if (hold.beat !== beat) {
          hold.beat = beat;
          const key = ['54','49','4D','45','03','F0'];
          code.textContent = 'KEY   ' + key.map((byte, i) =>
            elapsed >= 980 + i * 145 ? byte : reduce.matches ? '––' :
            ((beat * 73 + i * 19 + i * beat) % 256).toString(16).padStart(2,'0').toUpperCase()).join('  ');
          if (!reduce.matches) {
            screen.style.setProperty('--slip', (beat % 3 - 1) * 5 + 'px');
            screen.style.setProperty('--jump', (beat * 19 % 34 - 17) + 'vh');
            motif.setIntercept((p - .25) * (beat % 4 === 0 ? 1.3 : .82));
          }
        }
      }
    }
    frame = requestAnimationFrame(draw);
  }
  function start(input) {
    if (hold || !available()) return;
    clearTimeout(abortTimer);
    delete clock.dataset.abort;
    hold = {start:performance.now(), ...input};
    window.RhineAudio?.hold('turbine');
    screen.style.setProperty('--acquire', 0);
    screen.style.setProperty('--reveal', 0);
    screen.hidden = false;
    freeze(true);
    draw();
  }
  function end() {
    if (!hold || hold.committed) return;
    if (performance.now() - hold.start < HOLD) cancel();
    else { cancelAnimationFrame(frame); draw(); }
  }
  clock.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !e.isPrimary || hold || !available()) return;
    e.stopPropagation();
    clock.setPointerCapture(e.pointerId);
    start({pointer:e.pointerId});
  });
  clock.addEventListener('pointermove', e => {
    if (hold?.pointer !== e.pointerId || hold.committed) return;
    const r = clock.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) cancel();
  });
  clock.addEventListener('pointerup', e => { if (hold?.pointer === e.pointerId) end(); });
  for (const type of ['pointercancel','lostpointercapture']) {
    clock.addEventListener(type, e => { if (hold?.pointer === e.pointerId) cancel(); });
  }
  clock.addEventListener('contextmenu', e => e.preventDefault());
  clock.addEventListener('keydown', e => {
    if (!['Space','Enter'].includes(e.code)) return;
    e.preventDefault();
    if (!e.repeat) start({key:e.code});
  });
  clock.addEventListener('keyup', e => { if (hold?.key === e.code) end(); });
  clock.addEventListener('blur', cancel);
  window.addEventListener('blur', cancel);
  window.chrome?.webview?.addEventListener?.('message', event => {
    if (event.data === 'rhine:hidden' && hold) reset();
  });
  window.addEventListener('keydown', e => {
    if (hold && !hold.committed && !e.isComposing && e.keyCode!==229 && e.key === 'Escape') { e.stopPropagation(); cancel(); }
  }, true);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hold?.committed ? reset() : cancel();
  });
})();
