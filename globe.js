// globe.js — the rotating dot sphere, now breathing as an atom.
// The original blue-purple dot sphere is kept as the NUCLEUS (protons +
// neutrons as two subtle dot families); electrons circle it in Bohr shells
// whose counts match the current element. The hero shows the element number
// (top-left), atomic mass (top-right) and name (bottom) on the canvas.
// The element rotates through F -> Cu -> Xe every 10 minutes on the wall
// clock, so every device shows the same element at the same time.
// Still fully interactive: drag to spin, spins faster while focusing.

(function () {
  const instances = [];

  // Bohr shell electron counts + relative atomic mass (u).
  const ELEMENTS = {
    F:  { sym: "F",  name: "Fluorine", num: 9,  mass: "18.998",  shells: [2, 7] },
    Cu: { sym: "Cu", name: "Copper",   num: 29, mass: "63.546",  shells: [2, 8, 18, 1] },
    Xe: { sym: "Xe", name: "Xenon",    num: 54, mass: "131.293", shells: [2, 8, 18, 18, 8] },
  };
  const KEYS = ["F", "Cu", "Xe"];
  const PERIOD = 10 * 60 * 1000;
  function elementNow() {
    return ELEMENTS[KEYS[Math.floor(Date.now() / PERIOD) % KEYS.length]];
  }

  function makeGlobe(canvas, opts) {
    const o = Object.assign({ size: 220, points: 360, radius: 82, interactive: true, orbits: true }, opts);
    o.atom = opts.atom !== undefined ? !!opts.atom : !!o.orbits;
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
      pts.push({ x: r * Math.cos(th), y, z: r * Math.sin(th), neutron: i % 2 === 1 });
    }
    const c1 = [59, 108, 255], c2 = [168, 85, 247];
    const nuc = [128, 138, 168]; // neutrons: quieter silver-blue inside the same palette
    pts.forEach((p) => {
      const t = (p.y + 1) / 2;
      const base = p.neutron ? nuc : [0, 1, 2].map((k) => Math.round(c1[k] + (c2[k] - c1[k]) * t));
      p.col = base;
    });

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const CX = o.size / 2, CY = o.size / 2, TILT = -0.38;
    const R = o.atom ? Math.round(o.radius * 0.62) : o.radius;
    const BASE = o.interactive ? 0.0045 : 0.003;
    let rotY = 0.6;
    let vel = BASE;
    let boost = 1;
    let dragging = false;
    let lastX = 0;
    const inst = { canvas, boostFor(a) { boost = a; }, o };
    const FONT = "'Segoe UI', system-ui, -apple-system, sans-serif";

    // Integrated per-shell motion: persists across element switches and boosts
    // so transitions and action boosts never jump.
    const shellAcc = [0, 0, 0, 0, 0];
    const rotAcc = [0, 0, 0, 0, 0];

    function shellGeom(el, dt) {
      const n = el.shells.length;
      const out = [];
      for (let k = 0; k < n; k++) {
        const r = R + 8 + (n > 1 ? (o.size * 0.235 - 8) * k / (n - 1) : 0);
        const dir = k % 2 ? -1 : 1;
        const speed = (0.00115 - 0.00016 * k) * dir;
        rotAcc[k] += 0.00005 * dt * dir;
        shellAcc[k] += speed * dt * boost;
        out.push({
          r,
          ry: r * (0.42 - 0.045 * k),
          rot: k * 1.13 + rotAcc[k],
          acc: shellAcc[k],
          count: el.shells[k],
          phase: k * 0.7,
        });
      }
      return out;
    }

    function drawShellRings(shells) {
      ctx.save();
      ctx.translate(CX, CY);
      for (const s of shells) {
        ctx.save();
        ctx.rotate(s.rot);
        ctx.strokeStyle = "rgba(125, 100, 255, 0.16)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(0, 0, s.r, s.ry, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }

    function drawElectrons(shells, back) {
      ctx.save();
      ctx.translate(CX, CY);
      for (const s of shells) {
        const cosR = Math.cos(s.rot), sinR = Math.sin(s.rot);
        const step = (Math.PI * 2) / s.count;
        for (let i = 0; i < s.count; i++) {
          const a = s.phase + i * step + s.acc;
          const sa = Math.sin(a);
          if (sa < 0 !== back) continue;
          const ex = Math.cos(a) * s.r, ey = sa * s.ry;
          const x = ex * cosR - ey * sinR;
          const y = ex * sinR + ey * cosR;
          const depth = back ? 0.45 + 0.25 * (1 - Math.abs(sa)) : 0.7 + 0.3 * (1 - Math.abs(sa));
          const size = (back ? 1.8 : 2.4) * (o.size / 220);
          // glow halo + bright core, electric blue in the existing palette
          ctx.fillStyle = "rgba(120, 175, 255, " + (0.16 * depth).toFixed(3) + ")";
          ctx.beginPath();
          ctx.arc(x, y, size * 2.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "rgba(190, 220, 255, " + (0.95 * depth).toFixed(3) + ")";
          ctx.beginPath();
          ctx.arc(x, y, size, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    function drawLabels(el) {
      const muted = "rgba(154, 163, 189, 0.85)";
      const bright = "rgba(214, 222, 245, 0.95)";
      ctx.textBaseline = "top";
      ctx.textAlign = "left";
      ctx.font = "700 12px " + FONT;
      ctx.fillStyle = bright;
      ctx.fillText(String(el.num), 10, 8);
      ctx.font = "500 7.5px " + FONT;
      ctx.fillStyle = muted;
      ctx.fillText("PROTONS", 10, 24);
      ctx.textAlign = "right";
      ctx.font = "700 12px " + FONT;
      ctx.fillStyle = bright;
      ctx.fillText(el.mass + " u", o.size - 10, 8);
      ctx.font = "500 7.5px " + FONT;
      ctx.fillStyle = muted;
      ctx.fillText("MASS", o.size - 10, 24);
      // element identity at the bottom
      const grad = ctx.createLinearGradient(CX - 30, 0, CX + 30, 0);
      grad.addColorStop(0, "rgb(" + c1.join(",") + ")");
      grad.addColorStop(1, "rgb(" + c2.join(",") + ")");
      ctx.textAlign = "center";
      ctx.font = "800 17px " + FONT;
      ctx.fillStyle = grad;
      ctx.fillText(el.sym, CX, o.size - 34);
      ctx.font = "600 8px " + FONT;
      ctx.fillStyle = muted;
      ctx.fillText(el.name.toUpperCase(), CX, o.size - 13);
    }

    function frame() {
      if (!dragging) vel += (BASE - vel) * 0.02;
      rotY += vel * boost;
      ctx.clearRect(0, 0, o.size, o.size);
      const now = performance.now();
      const dt = Math.min(50, now - (frame.last || now));
      frame.last = now;

      const el = o.atom ? elementNow() : null;
      const shells = el ? shellGeom(el, dt) : [];
      if (shells.length) {
        drawShellRings(shells);
        drawElectrons(shells, true); // behind the nucleus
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

      if (shells.length) drawElectrons(shells, false); // in front of the nucleus
      if (el) drawLabels(el);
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
    currentElement: elementNow,
    elements: ELEMENTS,
  };
})();
