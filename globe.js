// globe.js — the rotating dot sphere (unchanged look), now a reusable factory.
// Used as: Home hero (interactive, drag to spin) + sidebar emblem (small, ambient).
// Spins faster while a focus session is running (focus-link boost).

(function () {
  const instances = [];

  function makeGlobe(canvas, opts) {
    const o = Object.assign({ size: 220, points: 360, radius: 82, interactive: true, orbits: true }, opts);
    const ctx = canvas.getContext("2d");
    const DPR = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = o.size * DPR;
    canvas.height = o.size * DPR;
    ctx.scale(DPR, DPR);

    const pts = [];
    for (let i = 0; i < o.points; i++) {
      const y = 1 - (2 * (i + 0.5)) / o.points;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const th = i * 2.399963229728653;
      pts.push({ x: r * Math.cos(th), y, z: r * Math.sin(th) });
    }
    const c1 = [59, 108, 255], c2 = [168, 85, 247];
    pts.forEach((p) => {
      const t = (p.y + 1) / 2;
      p.col = [0, 1, 2].map((k) => Math.round(c1[k] + (c2[k] - c1[k]) * t));
    });

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const CX = o.size / 2, CY = o.size / 2, R = o.radius, TILT = -0.38;
    const BASE = o.interactive ? 0.0045 : 0.003;
    let rotY = 0.6;
    let vel = BASE;
    let boost = 1;
    let dragging = false;
    let lastX = 0;
    const inst = { canvas, boostFor(a) { boost = a; }, o };

    const ORBITS = o.orbits ? [[o.size / 2 + 12, o.size * 0.155, 0.45, 1, 0], [o.size / 2 + 8, o.size * 0.21, 2.2, -1.35, 2.1]] : [];

    function frame() {
      if (!dragging) vel += (BASE - vel) * 0.02;
      rotY += vel * boost;
      ctx.clearRect(0, 0, o.size, o.size);
      const now = performance.now();

      if (ORBITS.length) {
        ctx.save();
        ctx.translate(CX, CY);
        for (const [rx, ry, rot, speed, phase] of ORBITS) {
          ctx.save();
          ctx.rotate(rot + now * 0.00006 * speed);
          ctx.strokeStyle = "rgba(125, 100, 255, 0.16)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
          ctx.stroke();
          const a = phase + now * 0.00035 * speed;
          ctx.fillStyle = "rgba(165, 125, 255, 0.85)";
          ctx.beginPath();
          ctx.arc(Math.cos(a) * rx, Math.sin(a) * ry, 2.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();
      }

      const cosY = Math.cos(rotY), sinY = Math.sin(rotY);
      const cosX = Math.cos(TILT), sinX = Math.sin(TILT);
      for (const p of pts) {
        const x1 = p.x * cosY + p.z * sinY;
        const z1 = -p.x * sinY + p.z * cosY;
        const y2 = p.y * cosX - z1 * sinX;
        const z2 = p.y * sinX + z1 * cosX;
        const depth = (z2 + 1) / 2;
        ctx.fillStyle = "rgba(" + p.col[0] + "," + p.col[1] + "," + p.col[2] + "," + (0.14 + depth * 0.86).toFixed(3) + ")";
        ctx.beginPath();
        ctx.arc(CX + x1 * R, CY - y2 * R, (0.9 + depth * 1.5) * (o.size / 220), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function loop() {
      if (!canvas.isConnected) return; // stop rendering once removed from the DOM
      if (document.hidden) { requestAnimationFrame(loop); return; }
      frame();
      requestAnimationFrame(loop);
    }

    if (o.interactive) {
      canvas.addEventListener("pointerdown", (e) => {
        dragging = true;
        lastX = e.clientX;
        try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
      });
      canvas.addEventListener("pointermove", (e) => {
        if (!dragging) return;
        const dx = e.clientX - lastX;
        lastX = e.clientX;
        vel = Math.max(-0.12, Math.min(0.12, vel + dx * 0.0006));
        rotY += dx * 0.006;
        if (reduced) frame();
      });
      canvas.addEventListener("pointerup", () => { dragging = false; });
      canvas.addEventListener("pointercancel", () => { dragging = false; });
    }

    if (reduced) frame();
    else requestAnimationFrame(loop);
    instances.push(inst);
    return inst;
  }

  // Hero on Home + emblem in sidebar are created by views/app calling window.Globe.mount.
  window.Globe = {
    mount(canvasId, opts) {
      const c = document.getElementById(canvasId);
      return c ? makeGlobe(c, opts) : null;
    },
    boostAll(factor) {
      instances.forEach((i) => i.boostFor(factor));
    },
  };
})();
