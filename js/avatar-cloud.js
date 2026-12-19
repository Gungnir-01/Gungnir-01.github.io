/* ==========================================================================
 * Interactive avatar point cloud
 * --------------------------------------------------------------------------
 * A dependency-free Canvas 2D implementation of the interaction supplied in
 * point-cloud.html: coloured 3D dots rendered back-to-front, repelled by the
 * pointer, drag to orbit, wheel to zoom, double-click / R to reset.
 *
 * Scene data comes from avatar-cloud-data.js (see tools/build_avatar_cloud.py).
 * ========================================================================== */
(function () {
  'use strict';

  const canvas = document.getElementById('avatar-cloud');
  const scene = window.AVATAR_CLOUD;

  if (!canvas || !scene || !Array.isArray(scene.points)) return;

  const doc = canvas.ownerDocument;
  const win = doc.defaultView;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  function mount(canvas, scene) {
    const context = canvas.getContext('2d');
    const reduced = win.matchMedia('(prefers-reduced-motion: reduce)');
    const initial = { ...scene.view };
    const target = { ...initial };
    const camera = { ...initial };
    const pointer = { x: 0, y: 0, active: false, nx: 0, ny: 0 };
    const offsets = scene.points.map(() => ({ x: 0, y: 0 }));
    const size = { width: 1, height: 1 };
    const bounds = { left: 0, top: 0 };
    let drag = null;
    let frame = 0;
    let lastTime = 0;
    let disposed = false;
    let dpr = 1;

    function project(view, box) {
      const yaw = scene.threeD ? view.yaw : 0;
      const pitch = scene.threeD ? view.pitch : 0;
      const cY = Math.cos(yaw), sY = Math.sin(yaw);
      const cX = Math.cos(pitch), sX = Math.sin(pitch);
      const focal = Math.max(scene.width, scene.height) * 2.4;
      const fit = Math.min(box.width / scene.width, box.height / scene.height) * (scene.threeD ? 0.9 : 1) * view.zoom;
      const result = scene.points.map((p, index) => {
        const rotatedX = p[0] * cY + p[2] * sY;
        const z = p[2] * cY - p[0] * sY;
        const rotatedY = p[1] * cX - z * sX;
        const rotatedZ = p[1] * sX + z * cX;
        const perspective = scene.threeD ? focal / Math.max(focal * 0.1, focal - rotatedZ) : 1;
        return {
          index,
          x: box.width / 2 + rotatedX * fit * perspective,
          y: box.height / 2 + rotatedY * fit * perspective,
          r: p[3] * fit * perspective,
          z: rotatedZ,
          color: p[4] || scene.foreground
        };
      });
      // Draw far-to-near; keep the original order for equal depth.
      if (scene.threeD) result.sort((a, b) => a.z - b.z || a.index - b.index);
      return result;
    }

    function paint(targetContext, box, view, usePointer, factor = 1) {
      targetContext.globalAlpha = 1;
      targetContext.clearRect(0, 0, box.width, box.height);
      if (scene.background) {
        targetContext.fillStyle = scene.background;
        targetContext.fillRect(0, 0, box.width, box.height);
      }
      const points = project(view, box);
      const reach = Math.min(box.width, box.height) * 0.145;
      let moving = false;
      for (const p of points) {
        let dx = 0, dy = 0;
        if (usePointer) {
          const off = offsets[p.index];
          let tx = 0, ty = 0;
          if (scene.interactive && pointer.active) {
            const vx = p.x - pointer.x, vy = p.y - pointer.y;
            const distance = Math.hypot(vx, vy);
            if (distance > 0 && distance < reach) {
              const push = (1 - distance / reach) ** 2 * reach * 0.32;
              tx = vx / distance * push;
              ty = vy / distance * push;
            }
          }
          off.x += (tx - off.x) * factor;
          off.y += (ty - off.y) * factor;
          if (Math.abs(tx - off.x) + Math.abs(ty - off.y) < 0.02) {
            off.x = tx;
            off.y = ty;
          } else moving = true;
          dx = off.x;
          dy = off.y;
        }
        const x = p.x + dx, y = p.y + dy;
        if (p.r < 0.12 || x + p.r < 0 || y + p.r < 0 || x - p.r > box.width || y - p.r > box.height) continue;
        targetContext.fillStyle = p.color;
        targetContext.beginPath();
        targetContext.arc(x, y, p.r, 0, Math.PI * 2);
        targetContext.fill();
      }
      return moving;
    }

    function render(time) {
      frame = 0;
      if (disposed || doc.hidden) { lastTime = 0; return; }
      const factor = reduced.matches ? 1 : 1 - Math.exp(-Math.min(40, time - (lastTime || time - 16)) / 70);
      lastTime = time;
      const parallax = scene.threeD && scene.interactive && pointer.active && !drag;
      const desired = {
        yaw: target.yaw + (parallax ? pointer.nx * 0.16 : 0),
        pitch: target.pitch - (parallax ? pointer.ny * 0.12 : 0),
        zoom: target.zoom
      };
      let moving = false;
      for (const key of ['yaw', 'pitch', 'zoom']) {
        camera[key] += (desired[key] - camera[key]) * factor;
        if (Math.abs(desired[key] - camera[key]) < 0.0001) camera[key] = desired[key];
        else moving = true;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      moving = paint(ctx, size, camera, true, factor) || moving;
      if (moving) frame = win.requestAnimationFrame(render);
      else lastTime = 0;
    }
    function wake() { if (!disposed && !frame && !doc.hidden) frame = win.requestAnimationFrame(render); }
    function release() {
      if (drag && canvas.hasPointerCapture(drag.id)) canvas.releasePointerCapture(drag.id);
      drag = null;
      canvas.style.cursor = scene.threeD ? 'grab' : 'default';
    }
    function leave() { pointer.active = false; pointer.nx = 0; pointer.ny = 0; wake(); }
    // Pointer users do not need the keyboard focus ring; a key press or Tab brings it back.
    function forgetPointerFocus() { delete canvas.dataset.pointerFocus; }
    function resize() {
      const rect = canvas.getBoundingClientRect();
      bounds.left = rect.left;
      bounds.top = rect.top;
      // clientWidth/Height ignore the entrance transform on the parent, so the
      // backing store always matches the final layout size (crisp dots).
      size.width = Math.max(1, canvas.clientWidth || rect.width);
      size.height = Math.max(1, canvas.clientHeight || rect.height);
      dpr = Math.min(2, win.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.round(size.width * dpr));
      canvas.height = Math.max(1, Math.round(size.height * dpr));
      offsets.forEach(off => { off.x = 0; off.y = 0; });
      leave();
    }
    function locate(event) {
      // Re-read the rect on every move so fast scrolling never leaves stale coordinates.
      const rect = canvas.getBoundingClientRect();
      bounds.left = rect.left;
      bounds.top = rect.top;
      pointer.x = event.clientX - bounds.left;
      pointer.y = event.clientY - bounds.top;
      pointer.nx = Math.max(-1, Math.min(1, pointer.x / size.width * 2 - 1));
      pointer.ny = Math.max(-1, Math.min(1, pointer.y / size.height * 2 - 1));
      pointer.active = true;
    }
    function move(event) {
      if (drag && event.pointerId !== drag.id) return;
      locate(event);
      if (drag && scene.threeD) {
        target.yaw += (event.clientX - drag.x) * 0.006;
        // Screen Y grows downward: dragging down lowers pitch so nearby points follow the pointer.
        target.pitch = Math.max(-1.15, Math.min(1.15, target.pitch - (event.clientY - drag.y) * 0.006));
        drag.x = event.clientX;
        drag.y = event.clientY;
      }
      wake();
    }
    function down(event) {
      if (!scene.threeD || drag || event.button !== 0) return;
      canvas.dataset.pointerFocus = 'true';
      canvas.focus({ preventScroll: true });
      locate(event);
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
      canvas.setPointerCapture(event.pointerId);
      canvas.style.cursor = 'grabbing';
      wake();
    }
    function up(event) {
      if (!drag || event.pointerId !== drag.id) return;
      release();
      leave();
    }
    function cancel() { release(); leave(); }
    function wheel(event) {
      if (!scene.threeD) return;
      event.preventDefault();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? size.height : 1);
      target.zoom = Math.max(0.55, Math.min(2.5, target.zoom * Math.exp(-delta * 0.001)));
      wake();
    }
    function resetView() { Object.assign(target, initial); release(); leave(); }
    function key(event) {
      if (!scene.threeD) return;
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-', 'Home', 'r', 'R'].includes(event.key)) event.preventDefault();
      else return;
      forgetPointerFocus();
      if (event.key === 'ArrowLeft') target.yaw -= 0.1;
      if (event.key === 'ArrowRight') target.yaw += 0.1;
      if (event.key === 'ArrowUp') target.pitch = Math.min(1.15, target.pitch + 0.1);
      if (event.key === 'ArrowDown') target.pitch = Math.max(-1.15, target.pitch - 0.1);
      if (event.key === '+' || event.key === '=') target.zoom = Math.min(2.5, target.zoom * 1.1);
      if (event.key === '-') target.zoom = Math.max(0.55, target.zoom / 1.1);
      if (['Home', 'r', 'R'].includes(event.key)) resetView();
      wake();
    }
    function visibility() {
      if (doc.hidden) {
        win.cancelAnimationFrame(frame);
        frame = 0;
        lastTime = 0;
        release();
        pointer.active = false;
        pointer.nx = 0;
        pointer.ny = 0;
        offsets.forEach(off => { off.x = 0; off.y = 0; });
        Object.assign(camera, target);
      } else wake();
    }

    const events = [
      [canvas, 'pointermove', move], [canvas, 'pointerdown', down], [canvas, 'pointerup', up],
      [canvas, 'pointerleave', leave], [canvas, 'pointercancel', cancel],
      [canvas, 'lostpointercapture', cancel], [canvas, 'dblclick', resetView],
      [canvas, 'blur', forgetPointerFocus],
      [canvas, 'wheel', wheel, { passive: false }], [canvas, 'keydown', key],
      [win, 'blur', cancel], [win, 'pagehide', cancel], [win, 'pageshow', wake],
      [doc, 'visibilitychange', visibility]
    ];
    events.forEach(([el, type, fn, opts]) => el.addEventListener(type, fn, opts));

    canvas.style.cursor = scene.threeD ? 'grab' : 'default';
    const observer = new win.ResizeObserver(resize);
    observer.observe(canvas);
    resize();

    return {
      getView: () => ({ ...target }),
      reset: resetView,
      snapshot: (scale = 2) => {
        const result = doc.createElement('canvas');
        result.width = Math.round(scene.width * scale);
        result.height = Math.round(scene.height * scale);
        const snapshotContext = result.getContext('2d');
        if (!snapshotContext) throw new Error('无法导出点云图像。');
        paint(snapshotContext, { width: result.width, height: result.height }, target, false);
        return result;
      },
      destroy: () => {
        disposed = true;
        win.cancelAnimationFrame(frame);
        observer.disconnect();
        events.forEach(([el, type, fn, opts]) => el.removeEventListener(type, fn, opts));
        release();
      }
    };
  }

  const cloud = mount(canvas, scene);
  win.avatarCloud = cloud;

  // Small live readout under the portrait.
  const counter = document.querySelector('[data-avatar-count]');
  if (counter) counter.textContent = scene.points.length.toLocaleString('en-US');

  const resetButton = document.querySelector('.avatar-reset');
  if (resetButton) resetButton.addEventListener('click', () => cloud.reset());

  // Mark the canvas as ready so CSS can swap it in over the fallback state.
  canvas.classList.add('is-ready');
})();
