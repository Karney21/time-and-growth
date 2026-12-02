// focus-analytics.js — Focus Mode (pomodoro/stopwatch, refresh-safe, ambient sound) + Analytics + Weekly Review

(function () {
  const A = window.App;
  const RING_C = 339.3;

  // ---------- focus core (persists across refresh) ----------
  function currentRemaining() {
    const c = A.state.focusCurrent;
    if (!c || !c.target) return null;
    const elapsed = c.accum + (c.running ? Date.now() - c.startedAt : 0);
    return Math.max(0, c.target - elapsed);
  }

  function fmtMMSS(ms) {
    const s = Math.ceil(ms / 1000);
    return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  }

  function startPause() {
    const c = A.state.focusCurrent;
    if (!c) return;
    if (c.running) {
      c.accum += Date.now() - c.startedAt;
      c.running = false;
    } else {
      c.startedAt = Date.now();
      c.running = true;
      askNotifyPermission();
    }
    A.save();
    window.Globe.boostAll(c.running ? 2.6 : 1);
    renderFocus();
  }

  function stopLog(completed) {
    const c = A.state.focusCurrent;
    if (!c) return;
    const elapsed = c.accum + (c.running ? Date.now() - c.startedAt : 0);
    const minutes = Math.round(elapsed / 60000);
    if (minutes >= 1 && c.mode !== "break") {
      A.state.focusSessions.push({ id: A.uid(), mode: c.mode, taskId: c.taskId || null, startIso: new Date(Date.now() - elapsed).toISOString(), endIso: new Date().toISOString(), minutes, completed: !!completed });
    }
    A.state.focusCurrent = null;
    A.state.focusTaskId = null;
    A.save();
    window.Globe.boostAll(1);
    A.toast(completed ? "Session complete - " + minutes + " min logged. Take a breather." : "Stopped - " + minutes + " min logged.");
    // Flowtime: the break is a fraction of how long you focused
    if (!completed && c.mode === "focus" && c.kind === "flowtime" && minutes >= 1) {
      const brk = Math.max(3, Math.round(minutes / 5));
      A.state.focusCurrent = { mode: "break", target: brk * 60000, startedAt: Date.now(), accum: 0, running: true, taskId: null, cycleCount: c.cycleCount || 0, kind: "flowtime" };
      A.save();
      A.toast("Flowtime: " + minutes + " min focused - " + brk + " min break started.");
    }
    renderFocus();
  }

  function askNotifyPermission() {
    if ("Notification" in window && Notification.permission === "default") {
      Notification.requestPermission().then((p) => {
        A.state.prefs.browserNotifications = p === "granted";
        A.save();
      });
    }
  }

  // End-of-session chime: three sine partials with a fast attack and a bell-like
  // decay. Respects the soundscape volume slider; silent-respects volume 0.
  let dingCtx = null;
  function playDing() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      dingCtx = dingCtx || new AC();
      if (dingCtx.state === "suspended") dingCtx.resume();
      const v = (typeof A.state.prefs.focusVolume === "number" ? A.state.prefs.focusVolume : 60) / 100;
      if (v <= 0) return;
      const t0 = dingCtx.currentTime;
      const master = dingCtx.createGain();
      master.gain.value = Math.pow(v, 1.2) * 0.9;
      master.connect(dingCtx.destination);
      [880, 1320, 1760].forEach((f, i) => {
        const osc = dingCtx.createOscillator();
        osc.type = "sine";
        osc.frequency.value = f;
        const g = dingCtx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.3 / (i + 1), t0 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.9 - i * 0.18);
        osc.connect(g).connect(master);
        osc.start(t0);
        osc.stop(t0 + 1.1);
      });
    } catch (e) { /* audio unavailable - the notification still fires */ }
  }

  function tick() {
    const c = A.state.focusCurrent;
    if (!c || !c.running) return;
    const rem = currentRemaining();
    if (c.target && rem <= 0) {
      if (c.mode === "focus") {
        c.cycleCount = (c.cycleCount || 0) + 1;
        playDing();
        stopLog(true);
        A.pushNotification("Focus session complete. Break time.", "focus", null);
        // auto-start break
        const brk = (c.cycleCount % A.state.prefs.longBreakEvery === 0) ? A.state.prefs.longBreakMinutes : A.state.prefs.breakMinutes;
        A.state.focusCurrent = { mode: "break", target: brk * 60000, startedAt: Date.now(), accum: 0, running: true, taskId: null, cycleCount: c.cycleCount };
        A.save();
        A.toast("Break started - " + brk + " min. Stand up, look far away.");
        window.Globe.boostAll(1);
      } else {
        playDing();
        stopLog(true);
        A.toast("Break over. Ready when you are.");
      }
      return;
    }
    const el = A.$("focus-display");
    if (el) {
      el.textContent = c.target ? fmtMMSS(rem) : fmtMMSS(c.accum + (c.running ? Date.now() - c.startedAt : 0));
      if (c.target) A.$("ring-progress").style.strokeDashoffset = (RING_C * (rem / c.target)).toFixed(1);
    }
  }
  setInterval(tick, 500);

  // ---------- ambient soundscapes (procedural WebAudio, no files) ----------
  // Every soundscape is synthesized live: noise beds with drifting filters plus
  // thousands of tiny randomized events (droplets, crackles, plinks, chirps)
  // panned across the stereo field, so it reads as a real place, not a loop.
  const Sound = (() => {
    let ctx = null, master = null, out = null, current = null, curName = null;
    let liveNodes = [];

    const rnd = (a, b) => a + Math.random() * (b - a);
    const LABELS = {
      rain: "Rain", storm: "Rainstorm", waves: "Ocean waves", fire: "Campfire",
      night: "Forest night", stream: "Creek", deep: "Deep hum",
    };

    function volCurve() {
      const v = (typeof A.state.prefs.focusVolume === "number" ? A.state.prefs.focusVolume : 60) / 100;
      return Math.pow(v, 1.4) * 0.9;
    }

    function ensure() {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = volCurve();
        out = master;
        out.connect(ctx.destination);
      }
      if (ctx.state === "suspended") ctx.resume();
      master.gain.value = volCurve();
      return true;
    }

    function noiseBuf(seconds, color) {
      const len = Math.floor(ctx.sampleRate * seconds);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      if (color === "brown") {
        let last = 0;
        for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
      } else if (color === "pink") {
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < len; i++) {
          const w = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.96900 * b2 + w * 0.1538520;
          b3 = 0.86650 * b3 + w * 0.3104856; b4 = 0.55000 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.0168980;
          d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
          b6 = w * 0.115926;
        }
      } else {
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      return buf;
    }

    function loopNoise(color, secs) {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf(secs || 4, color);
      src.loop = true;
      liveNodes.push(src);
      src.start();
      return src;
    }
    function filt(type, freq, q) {
      const f = ctx.createBiquadFilter();
      f.type = type; f.frequency.value = freq;
      if (q) f.Q.value = q;
      return f;
    }
    function gain(v) { const g = ctx.createGain(); g.gain.value = v; return g; }
    function pan(p) {
      if (ctx.createStereoPanner) { const n = ctx.createStereoPanner(); n.pan.value = p; return n; }
      return gain(1);
    }
    function chain(...nodes) { for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]); return nodes[nodes.length - 1]; }
    function lfo(freq, depth, target, base) {
      const osc = ctx.createOscillator();
      osc.frequency.value = freq;
      const g = gain(depth);
      target.value = base;
      osc.connect(g).connect(target);
      liveNodes.push(osc);
      osc.start();
      return osc;
    }
    // randomized repeating events; returns a kill function
    function every(stopList, minMs, maxMs, fn) {
      let alive = true;
      stopList.push(() => { alive = false; });
      const tick = () => {
        if (!alive) return;
        fn();
        setTimeout(tick, rnd(minMs, maxMs));
      };
      setTimeout(tick, rnd(minMs, maxMs) * 0.25);
    }

    // one short noise burst shaped by a bandpass and an envelope
    function burst(stopList, opts) {
      const t = ctx.currentTime + (opts.delay || 0);
      const src = ctx.createBufferSource();
      src.buffer = opts.buffer;
      const f = filt("bandpass", opts.freq, opts.q || 4);
      const g = gain(0.0001);
      const p = pan(opts.pan || 0);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(opts.peak, t + (opts.attack || 0.004));
      g.gain.exponentialRampToValueAtTime(0.0001, t + (opts.decay || 0.08));
      chain(src, f, g, p, master);
      src.start(t, rnd(0, opts.buffer.duration - opts.dur - 0.01), opts.dur);
      src.stop(t + opts.dur + (opts.decay || 0.08) + 0.05);
    }

    // ---------- soundscape builders ----------

    // Rain / Rainstorm: pink-noise bed, fine spray hiss, thousands of random
    // droplet bursts panned across the field, bed loudness drifting in gusts.
    function rainish(o) {
      const stops = [];
      const white = noiseBuf(3, "white");
      const bedGain = gain(0.0001);
      chain(loopNoise("pink", 4), filt("lowpass", o.bedFreq), bedGain, pan(0), master);
      chain(loopNoise("white", 3), filt("highpass", o.hissFreq || 3800), gain(o.hiss || 0.035), master);
      bedGain.gain.linearRampToValueAtTime(o.bedGain, ctx.currentTime + 1.5);
      // breeze gusts: bed slowly breathes
      every(stops, 3500, 9000, () => {
        bedGain.gain.cancelScheduledValues(ctx.currentTime);
        bedGain.gain.linearRampToValueAtTime(o.bedGain * rnd(0.6, 1.25), ctx.currentTime + rnd(2, 5));
      });
      // droplets
      every(stops, o.dropMin, o.dropMax, () => {
        burst(stops, {
          buffer: white, dur: rnd(0.02, 0.05), freq: rnd(900, 6500), q: rnd(6, 14),
          peak: rnd(0.02, o.peak), decay: rnd(0.03, 0.12), pan: rnd(-0.85, 0.85),
        });
      });
      if (o.thunder) {
        const brown = noiseBuf(6, "brown");
        every(stops, 20000, 50000, () => {
          const t = ctx.currentTime;
          const src = ctx.createBufferSource();
          src.buffer = brown;
          const g = gain(0.0001);
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(rnd(0.3, 0.5), t + rnd(0.6, 1.4));
          g.gain.exponentialRampToValueAtTime(0.0001, t + rnd(4, 7));
          chain(src, filt("lowpass", 140), g, pan(rnd(-0.5, 0.5)), master);
          src.start(t, 0, 7);
          src.stop(t + 7.2);
          // distant echo roll
          burst(stops, { buffer: brown, dur: 3, freq: 90, q: 0.6, peak: 0.12, attack: 0.8, decay: 4, pan: rnd(-0.6, 0.6), delay: rnd(1.2, 2.2) });
        });
      }
      return { stops, sources: [white] };
    }

    // Ocean waves: slow brown swells with two slightly different LFOs (never
    // exactly repeats) plus a foam hiss that blooms as each wave breaks.
    function waves() {
      const stops = [];
      const swellG = gain(0.28);
      chain(loopNoise("brown", 5), filt("lowpass", 420), swellG, pan(0), master);
      lfo(0.09, 0.17, swellG.gain, 0.28);
      lfo(0.068, 0.09, swellG.gain, 0.28);
      const foamG = gain(0.012);
      chain(loopNoise("white", 3), filt("bandpass", 2600, 0.7), foamG, master);
      lfo(0.083, 0.05, foamG.gain, 0.012);
      const white = noiseBuf(3, "white");
      every(stops, 7000, 16000, () => {
        burst(stops, { buffer: white, dur: 1.6, freq: 1100, q: 0.5, peak: rnd(0.14, 0.26), attack: rnd(0.7, 1.4), decay: rnd(1.8, 3), pan: rnd(-0.4, 0.4) });
      });
      return { stops, sources: [] };
    }

    // Campfire: warm low bed with irregular crackle bursts and occasional pops.
    function fire() {
      const stops = [];
      chain(loopNoise("brown", 5), filt("lowpass", 320), gain(0.16), master);
      const white = noiseBuf(2, "white");
      every(stops, 55, 340, () => {
        burst(stops, {
          buffer: white, dur: rnd(0.015, 0.06), freq: rnd(1000, 5600), q: rnd(1.5, 6),
          peak: rnd(0.04, 0.17), decay: rnd(0.02, 0.09), pan: rnd(-0.6, 0.6),
        });
      });
      every(stops, 2000, 7000, () => {
        const t = ctx.currentTime;
        const osc = ctx.createOscillator();
        osc.frequency.value = rnd(65, 140);
        const g = gain(0.0001);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(rnd(0.12, 0.2), t + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, t + rnd(0.1, 0.18));
        chain(osc, g, pan(rnd(-0.5, 0.5)), master);
        osc.start(t);
        osc.stop(t + 0.25);
        burst(stops, { buffer: white, dur: 0.09, freq: 700, q: 0.8, peak: 0.1, decay: 0.12, pan: rnd(-0.4, 0.4) });
      });
      return { stops, sources: [white] };
    }

    // Forest night: dark quiet floor, cricket choruses with distinct voices,
    // and a distant owl every so often.
    function night() {
      const stops = [];
      chain(loopNoise("brown", 5), filt("lowpass", 210), gain(0.05), master);
      const voices = [
        { f: rnd(4100, 4400), rate: rnd(0.4, 0.9) },
        { f: rnd(4400, 4750), rate: rnd(0.6, 1.4) },
        { f: rnd(4750, 5100), rate: rnd(0.3, 0.7) },
      ];
      for (const v of voices) {
        every(stops, 400 / v.rate, 2600 / v.rate, () => {
          const pulses = Math.floor(rnd(3, 7));
          const t0 = ctx.currentTime;
          for (let k = 0; k < pulses; k++) {
            const osc = ctx.createOscillator();
            osc.frequency.value = v.f * rnd(0.99, 1.01);
            const g = gain(0.0001);
            const t = t0 + k * 0.03;
            g.gain.setValueAtTime(0.0001, t);
            g.gain.linearRampToValueAtTime(rnd(0.015, 0.035), t + 0.004);
            g.gain.exponentialRampToValueAtTime(0.0001, t + 0.022);
            chain(osc, g, pan(rnd(-0.7, 0.7)), master);
            osc.start(t);
            osc.stop(t + 0.04);
          }
        });
      }
      every(stops, 20000, 45000, () => {
        const hoot = (delay, dur, f0) => {
          const t = ctx.currentTime + delay;
          const osc = ctx.createOscillator();
          osc.frequency.setValueAtTime(f0, t);
          osc.frequency.linearRampToValueAtTime(f0 * 0.88, t + dur);
          const g = gain(0.0001);
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(0.09, t + 0.18);
          g.gain.setValueAtTime(0.09, t + dur * 0.6);
          g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
          chain(osc, filt("lowpass", 900), g, pan(rnd(-0.3, 0.3)), master);
          osc.start(t);
          osc.stop(t + dur + 0.1);
        };
        hoot(0, 0.55, rnd(300, 340));
        hoot(rnd(0.45, 0.7), 0.8, rnd(300, 340));
      });
      return { stops, sources: [] };
    }

    // Creek: rushing band-passed water with random plinks dropping pitch.
    function stream() {
      const stops = [];
      chain(loopNoise("white", 3), filt("bandpass", 1400, 0.6), gain(0.13), master);
      chain(loopNoise("brown", 5), filt("lowpass", 480), gain(0.05), master);
      chain(loopNoise("white", 3), filt("highpass", 5200), gain(0.012), master);
      every(stops, 150, 900, () => {
        const t = ctx.currentTime;
        const osc = ctx.createOscillator();
        const f0 = rnd(900, 2400);
        osc.frequency.setValueAtTime(f0, t);
        osc.frequency.exponentialRampToValueAtTime(rnd(300, 700), t + rnd(0.05, 0.13));
        const g = gain(0.0001);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(rnd(0.04, 0.14), t + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, t + rnd(0.07, 0.16));
        chain(osc, g, pan(rnd(-0.75, 0.75)), master);
        osc.start(t);
        osc.stop(t + 0.22);
      });
      return { stops, sources: [] };
    }

    // Deep hum: the original soft brown noise, kept as a minimal option.
    function deep() {
      const stops = [];
      chain(loopNoise("brown", 5), filt("lowpass", 500), gain(0.2), master);
      return { stops, sources: [] };
    }

    const BUILDERS = {
      rain: () => rainish({ bedFreq: 1200, bedGain: 0.3, hiss: 0.035, dropMin: 28, dropMax: 95, peak: 0.09 }),
      storm: () => rainish({ bedFreq: 900, bedGain: 0.42, hiss: 0.05, dropMin: 10, dropMax: 45, peak: 0.15, thunder: true }),
      waves, fire, night, stream, deep,
    };

    function stopInternal(fast) {
      if (!current) return;
      if (out && master) {
        try {
          master.gain.cancelScheduledValues(ctx.currentTime);
          master.gain.setValueAtTime(master.gain.value, ctx.currentTime);
          master.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + (fast ? 0.05 : 0.2));
        } catch (e) { /* context closing */ }
      }
      const c = current;
      const nodes = liveNodes;
      liveNodes = [];
      current = null;
      curName = null;
      setTimeout(() => {
        for (const s of c.stops) { try { s(); } catch (e) {} }
        for (const n of nodes) { try { n.stop(); } catch (e) {} }
      }, fast ? 20 : 260);
    }

    function play(name) {
      if (!ensure()) { A.toast("Audio not available in this browser."); return false; }
      stopInternal(true);
      const build = BUILDERS[name] || BUILDERS.rain;
      current = build();
      curName = BUILDERS[name] ? name : "rain";
      try {
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setValueAtTime(0.0001, ctx.currentTime);
        master.gain.linearRampToValueAtTime(volCurve(), ctx.currentTime + 0.4);
      } catch (e) { /* ignore */ }
      return true;
    }

    function stop() { stopInternal(false); }
    function toggle(name) {
      if (current) { stop(); return false; }
      return play(name || A.state.prefs.focusSound || "rain");
    }
    function playing() { return !!current; }
    function currentName() { return curName; }
    function labels() { return LABELS; }
    function setVolume() {
      if (ctx && master) {
        try { master.gain.cancelScheduledValues(ctx.currentTime); master.gain.linearRampToValueAtTime(volCurve(), ctx.currentTime + 0.08); } catch (e) {}
      }
    }

    return { play, stop, toggle, playing, currentName, labels, setVolume };
  })();

  window.addEventListener("beforeunload", () => { try { Sound.stop(); } catch (e) {} });

  A.register("focus", {
    title: "Focus Mode",
    icon: ICONS.focus,
    group: "productivity",
    render(root) {
      const c = A.state.focusCurrent;
      const open = A.state.tasks.filter((x) => !x.done);
      const linked = A.state.focusTaskId ? A.state.tasks.find((x) => x.id === A.state.focusTaskId) : null;
      const mode = c ? c.mode : "focus";
      const target = c && c.target ? c.target : A.state.prefs.focusMinutes * 60000;
      const rem = currentRemaining();
      const disp = c ? (c.target ? fmtMMSS(rem) : fmtMMSS(c.accum + (c.running ? Date.now() - c.startedAt : 0))) : fmtMMSS(target);
      const sndLabels = Sound.labels();
      const sndOn = Sound.playing();
      const curSnd = A.state.prefs.focusSound || "rain";
      const soundOpts = Object.keys(sndLabels).map((k) => '<option value="' + k + '"' + (k === curSnd ? " selected" : "") + ">" + sndLabels[k] + "</option>").join("");
      const soundVol = typeof A.state.prefs.focusVolume === "number" ? A.state.prefs.focusVolume : 60;

      root.innerHTML = '<div class="view-head"><h1 class="view-title">Focus Mode</h1>' +
        (c ? '<span class="chip ' + (c.mode === "break" ? "chip-personal" : "chip-coding") + '">' + (c.running ? "Running" : "Paused") + " - " + c.mode + "</span>" : "") + "</div>" +
        '<div class="focus-layout">' +
        '<div class="card focus-main">' +
        '<div class="ring-wrap big"><svg class="ring" viewBox="0 0 120 120" aria-hidden="true">' +
        '<defs><linearGradient id="ringGrad" x1="0%" y1="0%" x2="100%" y2="100%"><stop class="ring-stop-a" offset="0%"/><stop class="ring-stop-b" offset="55%"/><stop class="ring-stop-c" offset="100%"/></linearGradient></defs>' +
        '<circle class="ring-track" cx="60" cy="60" r="54"/>' +
        '<circle class="ring-fill" id="ring-progress" cx="60" cy="60" r="54"/></svg>' +
        '<div class="timer-display" id="focus-display">' + disp + "</div></div>" +
        '<p class="muted" id="focus-linked">' + (linked ? "Linked to: " + A.esc(linked.title) : "No task linked - focusing is fine on its own.") + "</p>" +
        '<div class="timer-controls">' +
        '<button class="btn btn-blue" data-action="f-startpause">' + (c && c.running ? ICONS.pause(12) + " Pause" : ICONS.play(12) + " " + (c ? "Resume" : "Start")) + "</button>" +
        '<button class="btn btn-ghost" data-action="f-finish">' + (c ? "Finish & log" : "") + "</button>" +
        '<button class="btn btn-ghost" data-action="f-discard">' + (c ? "Discard" : "") + "</button>" +
        '<button class="mini-btn sound-btn' + (sndOn ? " on" : "") + '" id="ambient-btn" data-action="f-ambient" aria-pressed="' + sndOn + '" aria-label="Toggle ambient sound">' + ICONS.sound(13) + " " + (sndOn ? "On" : "Ambient") + "</button>" +
        "</div>" +
        '<div class="field-row sound-row">' +
        '<div class="field grow"><label for="sound-pick">Soundscape</label><select id="sound-pick" class="form-input">' + soundOpts + "</select></div>" +
        '<div class="field"><label for="sound-vol">Volume</label><input id="sound-vol" type="range" min="0" max="100" step="1" value="' + soundVol + '" style="margin-top:18px"></div>' +
        "</div></div>" +
        '<div class="card focus-side"><h2 class="sec-title">Session setup</h2>' +
        '<div class="field"><label for="ff-mode">Study method</label><select id="ff-mode" data-action="f-mode">' +
        [["pomodoro", "Pomodoro - 25 min focus, 5 break"], ["52-17", "52/17 rule - 52 focus, 17 break"], ["ultradian", "Ultradian - 90 focus, 20 break"], ["flowtime", "Flowtime - focus until you stop, break scales"], ["custom", "Custom timer"], ["stopwatch", "Stopwatch"]].map(([v, l]) =>
          '<option value="' + v + '"' + ((A.state.prefs.studyMethod || "pomodoro") === v ? " selected" : "") + ">" + l + "</option>").join("") + "</select></div>" +
        '<div class="field-row"><div class="field"><label for="ff-min">Focus minutes</label><input id="ff-min" type="number" min="5" max="120" step="5" value="' + A.state.prefs.focusMinutes + '"></div>' +
        '<div class="field"><label for="ff-task">Linked task</label><select id="ff-task"><option value="">Just focusing</option>' +
        open.map((x) => '<option value="' + x.id + '"' + (A.state.focusTaskId === x.id ? " selected" : "") + ">" + A.esc(x.title) + "</option>").join("") + "</select></div></div>" +
        '<button class="btn btn-blue wide" data-action="f-begin">' + (c ? "Restart with these settings" : "Begin session") + "</button>" +
        '<h2 class="sec-title" style="margin-top:16px">Today</h2>' +
        '<p class="big-num">' + focusTodayMin() + ' min <span class="muted-inline">- ' + focusTodayCount() + " sessions</span></p>" +
        '<div class="timeline">' + (focusTodayList() || '<p class="muted">No sessions yet today.</p>') + "</div>" +
        "</div></div>";
    },
  });

  function focusTodaySessions() {
    const t = A.todayStr();
    return A.state.focusSessions.filter((s) => s.startIso && s.startIso.slice(0, 10) === t);
  }
  function focusTodayMin() { return focusTodaySessions().reduce((s, x) => s + (x.minutes || 0), 0); }
  function focusTodayCount() { return focusTodaySessions().length; }
  function focusTodayList() {
    return focusTodaySessions().slice().reverse().map((s) => {
      const task = s.taskId ? A.state.tasks.find((x) => x.id === s.taskId) : null;
      return '<div class="tl-row"><span class="tl-time">' + new Date(s.startIso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) + '</span><span class="tl-dot k-focus"></span><span class="tl-title">' + (task ? A.esc(task.title) : "Free focus") + " - " + s.minutes + " min</span></div>";
    }).join("");
  }

  document.addEventListener("click", (e) => {
    const b = e.target.closest('[data-action="f-startpause"],[data-action="f-finish"],[data-action="f-discard"],[data-action="f-ambient"],[data-action="f-begin"],[data-action="rv-save"],[data-action="rv-del"]');
    if (!b) return;
    const act = b.dataset.action;
    if (act === "f-startpause") startPause();
    else if (act === "f-finish" && A.state.focusCurrent) stopLog(false);
    else if (act === "f-discard" && A.state.focusCurrent) {
      A.state.focusCurrent = null;
      A.save();
      window.Globe.boostAll(1);
      A.toast("Session discarded - nothing logged.");
      renderFocus();
    }
    else if (act === "f-ambient") {
      const pick = A.$("sound-pick");
      const on = Sound.toggle(pick ? pick.value : undefined);
      const btn2 = A.$("ambient-btn");
      if (btn2) {
        btn2.classList.toggle("on", on);
        btn2.setAttribute("aria-pressed", String(on));
        btn2.innerHTML = ICONS.sound(13) + " " + (on ? "On" : "Ambient");
      }
      if (on) A.toast((Sound.labels()[Sound.currentName()] || "Soundscape") + " on. Pick another soundscape below to switch.");
    }
    else if (act === "f-begin") beginSession();
    else if (act === "rv-save") saveReview();
    else if (act === "rv-del") {
      A.state.reviews = A.state.reviews.filter((r) => r.id !== b.dataset.id);
      A.save();
      A.toast("Review deleted.");
      A.nav("review");
    }
  });

  document.addEventListener("input", (e) => {
    if (e.target.id === "sound-vol") {
      A.state.prefs.focusVolume = Math.min(100, Math.max(0, parseInt(e.target.value, 10) || 0));
      Sound.setVolume();
    }
  });

  document.addEventListener("change", (e) => {
    if (e.target.id === "ff-mode") {
      // study-method presets fill the session numbers; everything stays editable
      const m = e.target.value;
      const p = A.state.prefs;
      p.studyMethod = m;
      const set = (f, brk, lb, ev) => { p.focusMinutes = f; p.breakMinutes = brk; p.longBreakMinutes = lb; p.longBreakEvery = ev; };
      if (m === "pomodoro") { set(25, 5, 15, 4); if (A.$("ff-min")) A.$("ff-min").value = 25; }
      else if (m === "52-17") { set(52, 17, 17, 99); if (A.$("ff-min")) A.$("ff-min").value = 52; }
      else if (m === "ultradian") { set(90, 20, 20, 99); if (A.$("ff-min")) A.$("ff-min").value = 90; }
      A.save();
    }
    if (e.target.id === "ff-min") {
      A.state.prefs.focusMinutes = Math.min(120, Math.max(5, parseInt(e.target.value, 10) || 25));
      A.save();
    }
    if (e.target.id === "sound-vol") {
      A.state.prefs.focusVolume = Math.min(100, Math.max(0, parseInt(e.target.value, 10) || 0));
      A.save();
    }
    if (e.target.id === "sound-pick") {
      A.state.prefs.focusSound = e.target.value;
      A.save();
      if (Sound.playing()) {
        Sound.play(e.target.value);
        A.toast((Sound.labels()[Sound.currentName()] || "Soundscape") + " on.");
      }
    }
    if (e.target.id === "ff-task") {
      A.state.focusTaskId = e.target.value || null;
      A.save();
      const linked = A.state.tasks.find((x) => x.id === A.state.focusTaskId);
      const p = A.$("focus-linked");
      if (p) p.textContent = linked ? "Linked to: " + linked.title : "No task linked - focusing is fine on its own.";
    }
  });

  function beginSession() {
    const mode = A.$("ff-mode").value;
    A.state.prefs.studyMethod = mode;
    const mins = Math.min(120, Math.max(5, parseInt(A.$("ff-min").value, 10) || A.state.prefs.focusMinutes));
    A.state.prefs.focusMinutes = mins;
    A.state.focusTaskId = A.$("ff-task").value || null;
    if (mode === "stopwatch" || mode === "flowtime") {
      A.state.focusCurrent = { mode: "focus", target: 0, startedAt: Date.now(), accum: 0, running: true, taskId: A.state.focusTaskId, cycleCount: 0, kind: mode };
    } else {
      A.state.focusCurrent = { mode: "focus", target: mins * 60000, startedAt: Date.now(), accum: 0, running: true, taskId: A.state.focusTaskId, cycleCount: 0, kind: mode };
    }
    A.save();
    askNotifyPermission();
    window.Globe.boostAll(2.6);
    A.toast("Focus started." + (A.state.focusTaskId ? " The globe is spinning harder too." : ""));
    renderFocus();
  }

  function renderFocus() { if (A.currentView === "focus") A.nav("focus"); }

  // ============ ANALYTICS ============
  function dayLabel(d) { return d.slice(5).replace("-", "/"); }

  function drawBars(canvas, labels, values, color) {
    const DPR = Math.min(window.devicePixelRatio || 1, 2);
    const W = canvas.clientWidth || 600, H = canvas.clientHeight || 160;
    canvas.width = W * DPR; canvas.height = H * DPR;
    const ctx = canvas.getContext("2d");
    ctx.scale(DPR, DPR);
    ctx.clearRect(0, 0, W, H);
    const max = Math.max(1, ...values);
    const pad = 6, n = values.length;
    const bw = (W - pad * 2) / n;
    const styles = getComputedStyle(document.documentElement);
    const cMain = styles.getPropertyValue(color || "--blue").trim() || "#5865f2";
    const cFg = styles.getPropertyValue("--fg").trim();
    const cMut = styles.getPropertyValue("--muted").trim();
    values.forEach((v, i) => {
      const h = (v / max) * (H - 26);
      ctx.fillStyle = cMain;
      ctx.globalAlpha = v ? 0.85 : 0.15;
      const x = pad + i * bw + bw * 0.15;
      ctx.beginPath();
      const w = bw * 0.7, r = Math.min(4, w / 2, h / 2);
      if (h > 0) {
        ctx.moveTo(x, H - 18);
        ctx.lineTo(x, H - 18 - h + r);
        ctx.arcTo(x, H - 18 - h, x + r, H - 18 - h, r);
        ctx.lineTo(x + w - r, H - 18 - h);
        ctx.arcTo(x + w, H - 18 - h, x + w, H - 18 - h + r, r);
        ctx.lineTo(x + w, H - 18);
        ctx.closePath();
        ctx.fill();
        if (v > 0) { ctx.globalAlpha = 1; ctx.fillStyle = cFg; ctx.font = "9px system-ui"; ctx.textAlign = "center"; ctx.fillText(v, x + w / 2, H - 22 - h); }
      }
      ctx.globalAlpha = 1;
      if (n <= 14 || i % 2 === 0) { ctx.fillStyle = cMut; ctx.font = "8.5px system-ui"; ctx.textAlign = "center"; ctx.fillText(labels[i], x + w / 2, H - 5); }
    });
  }

  function lastNDays(n) {
    const out = [];
    for (let i = n - 1; i >= 0; i--) out.push(A.addDaysStr(A.todayStr(), -i));
    return out;
  }

  A.register("analytics", {
    title: "Analytics",
    icon: ICONS.analytics,
    group: "productivity",
    render(root) {
      const range = A.state._chartRange || 14;
      const days = lastNDays(range);
      const labels = days.map(dayLabel);
      const donePerDay = days.map((d) => A.state.tasks.filter((x) => x.done && x.doneAt === d).length);
      const createdPerDay = days.map((d) => A.state.tasks.filter((x) => new Date(x.createdAt).toISOString().slice(0, 10) === d).length);
      const focusPerDay = days.map((d) => A.state.focusSessions.filter((s) => s.startIso && s.startIso.slice(0, 10) === d).reduce((s2, x) => s2 + (x.minutes || 0), 0));

      const total = A.state.tasks.length;
      const doneN = A.state.tasks.filter((x) => x.done).length;
      const overdue = A.state.tasks.filter((x) => !x.done && x.due && x.due < A.todayStr()).length;
      const estRealism = estimateRealism();

      root.innerHTML = '<div class="view-head"><h1 class="view-title">Analytics</h1>' +
        '<div class="seg">' + [7, 14, 30].map((r) => '<button class="seg-btn' + (range === r ? " on" : "") + '" data-action="rng" data-r="' + r + '">' + r + "d</button>").join("") + "</div></div>" +
        '<div class="stat-row"><div class="stat"><span class="stat-num">' + doneN + '</span><span class="stat-label">completed all-time</span></div>' +
        '<div class="stat"><span class="stat-num c-blue">' + (total ? Math.round(doneN / total * 100) : 0) + '%</span><span class="stat-label">completion rate</span></div>' +
        '<div class="stat"><span class="stat-num c-red">' + overdue + '</span><span class="stat-label">overdue now</span></div>' +
        '<div class="stat"><span class="stat-num c-green">' + focusPerDay.reduce((a, b) => a + b, 0) + '</span><span class="stat-label">focus min / ' + range + "d</span></div></div>" +
        '<div class="grid2">' +
        '<div class="card"><h2 class="sec-title">Tasks completed per day</h2><canvas id="ch-done" class="chart" height="160"></canvas></div>' +
        '<div class="card"><h2 class="sec-title">Focus minutes per day</h2><canvas id="ch-focus" class="chart" height="160"></canvas></div>' +
        '<div class="card"><h2 class="sec-title">Time by category (estimates of open tasks)</h2>' + catAllocation() + "</div>" +
        '<div class="card"><h2 class="sec-title">Are your estimates realistic?</h2>' + estRealism + "</div>" +
        "</div>" +
        '<p class="muted tiny">Every number here comes from your logged data. Nothing is simulated.</p>';

      drawBars(A.$("ch-done"), labels, donePerDay, "--green");
      drawBars(A.$("ch-focus"), labels, focusPerDay, "--purple");
    },
  });

  function estimateRealism() {
    const doneWithEst = A.state.tasks.filter((x) => x.done && x.estimate);
    if (doneWithEst.length < 3) return '<p class="muted">Complete a few estimated tasks and I can compare estimates vs. logged focus time.</p>';
    const focusByTask = {};
    A.state.focusSessions.forEach((s) => { if (s.taskId) focusByTask[s.taskId] = (focusByTask[s.taskId] || 0) + (s.minutes || 0); });
    const pairs = doneWithEst.map((x) => ({ est: x.estimate, act: focusByTask[x.id] })).filter((p) => p.act > 0);
    if (!pairs.length) return '<p class="muted">No focus sessions linked to completed tasks yet - link tasks in Focus Mode to unlock this.</p>';
    const avgRatio = pairs.reduce((s, p) => s + p.act / p.est, 0) / pairs.length;
    const msg = avgRatio > 1.25 ? "Tasks take about " + Math.round(avgRatio * 100) + "% of your estimate - consider padding estimates." : avgRatio < 0.75 ? "You finish in about " + Math.round(avgRatio * 100) + "% of your estimates - you can trust shorter blocks." : "Your estimates are well-calibrated (" + Math.round(avgRatio * 100) + "% actual vs estimated).";
    return '<p class="big-num">' + Math.round(avgRatio * 100) + '%</p><p class="muted">' + msg + "</p>";
  }

  function catAllocation() {
    const open = A.state.tasks.filter((x) => !x.done && x.estimate);
    if (!open.length) return '<p class="muted">Add estimates to open tasks to see where your planned time goes.</p>';
    const byCat = {};
    let total = 0;
    open.forEach((x) => { byCat[x.category] = (byCat[x.category] || 0) + x.estimate; total += x.estimate; });
    return Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([k, m]) =>
      '<div class="bar-row"><span class="bar-name">' + A.catIcon(k) + " " + A.esc(A.catOf(k).label) + '</span><span class="bar-track"><span class="bar-fill fill-' + k + '" style="width:' + Math.round(m / total * 100) + '%"></span></span><span class="bar-mins">' + m + " min</span></div>").join("");
  }

  document.addEventListener("click", (e) => {
    const b = e.target.closest('[data-action="rng"]');
    if (!b) return;
    A.state._chartRange = Number(b.dataset.r);
    A.nav("analytics");
  });

  // ============ WEEKLY REVIEW ============
  function compileReview() {
    const end = A.todayStr();
    const start = A.addDaysStr(end, -6);
    const inRange = (d) => d >= start && d <= end;
    const done = A.state.tasks.filter((x) => x.done && x.doneAt && inRange(x.doneAt));
    const created = A.state.tasks.filter((x) => inRange(new Date(x.createdAt).toISOString().slice(0, 10)));
    const overdue = A.state.tasks.filter((x) => !x.done && x.due && x.due < end);
    const focusMin = A.state.focusSessions.filter((s) => inRange(s.startIso.slice(0, 10))).reduce((a, s) => a + (s.minutes || 0), 0);
    const routineDays = A.state.routines.reduce((a, r) => a + Object.keys(r.history || {}).filter(inRange).length, 0);
    const catCount = {};
    done.forEach((x) => { catCount[x.category] = (catCount[x.category] || 0) + 1; });
    const topCat = Object.entries(catCount).sort((a, b) => b[1] - a[1])[0];
    const upcoming = A.state.tasks.filter((x) => !x.done && x.due && x.due > end && x.due <= A.addDaysStr(end, 7));
    return {
      weekKey: A.weekKey(end), start, end,
      doneCount: done.length, createdCount: created.length, overdueCount: overdue.length,
      focusMin, focusSessions: A.state.focusSessions.filter((s) => inRange(s.startIso.slice(0, 10))).length,
      routineHits: routineDays, topCat: topCat ? A.catOf(topCat[0]).label : null,
      upcomingCount: upcoming.length,
    };
  }

  A.register("review", {
    title: "Weekly Review",
    icon: ICONS.review,
    group: "productivity",
    render(root) {
      const s = compileReview();
      const saved = A.state.reviews.find((r) => r.weekKey === s.weekKey);
      root.innerHTML = '<div class="view-head"><h1 class="view-title">Weekly Review</h1></div>' +
        '<p class="view-sub">' + A.fmtDate(s.start) + " to " + A.fmtDate(s.end) + " - auto-compiled from your data.</p>" +
        '<div class="grid2">' +
        '<div class="card"><h2 class="sec-title">This week</h2>' +
        '<ul class="insights">' +
        "<li><strong>" + s.doneCount + "</strong> tasks completed" + (s.topCat ? " - most in " + A.esc(s.topCat) : "") + "</li>" +
        "<li><strong>" + s.createdCount + "</strong> new tasks created</li>" +
        "<li><strong>" + s.focusMin + " min</strong> focus across " + s.focusSessions + " session" + (s.focusSessions === 1 ? "" : "s") + "</li>" +
        "<li><strong>" + s.overdueCount + "</strong> task" + (s.overdueCount === 1 ? "" : "s") + " overdue right now</li>" +
        "<li><strong>" + s.routineHits + "</strong> routine check-ins logged</li>" +
        "<li><strong>" + s.upcomingCount + "</strong> task" + (s.upcomingCount === 1 ? "" : "s") + " due in the next 7 days</li>" +
        "</ul></div>" +
        '<div class="card"><h2 class="sec-title">Patterns worth noticing</h2><ul class="insights">' +
        (s.overdueCount > 3 ? "<li>Several overdue tasks - deadlines may be too tight, or the list is too long. Cutting scope is allowed.</li>" : s.overdueCount > 0 ? "<li>" + s.overdueCount + " overdue - reschedule the important ones, delete the rest without guilt.</li>" : "<li>Nothing overdue. Your deadlines are currently believable.</li>") +
        (s.focusMin === 0 ? "<li>No focus sessions logged this week - try one 15-minute session to restart the habit.</li>" : s.focusMin < 60 ? "<li>Focus time was light this week (" + s.focusMin + " min). One session a day would double it.</li>" : "<li>" + s.focusMin + " focus minutes this week - that is real progress.</li>") +
        (s.createdCount > s.doneCount * 2 && s.createdCount > 5 ? "<li>You added more than you finished - the list may be collecting wishes. Prune or schedule.</li>" : "") +
        "</ul></div></div>" +
        '<div class="card"><h2 class="sec-title">Your notes on this week</h2>' +
        '<textarea id="rv-notes" rows="5" placeholder="What went well? What got in the way? What is the one thing next week is about?">' + (saved ? A.esc(saved.notes) : "") + "</textarea>" +
        '<div class="form-actions"><button class="btn btn-blue" data-action="rv-save">Save review</button></div></div>' +
        '<h2 class="sec-title" style="margin-top:14px">Past reviews</h2>' +
        (A.state.reviews.length ? '<div class="list">' + A.state.reviews.slice().reverse().map((r) =>
          '<div class="card review-item"><div class="meter-head"><span>Week of ' + A.fmtDate(r.weekKey) + '</span><button class="mini-btn" data-action="rv-del" data-id="' + r.id + '">Delete</button></div>' +
          '<p class="muted">' + A.esc(r.notes || "(no notes)") + "</p></div>").join("") + "</div>"
        : '<p class="muted">Saved reviews will appear here. They are yours to keep.</p>');
    },
  });

  function saveReview() {
    const s = compileReview();
    const notes = A.$("rv-notes").value.trim();
    const existing = A.state.reviews.find((r) => r.weekKey === s.weekKey);
    if (existing) existing.notes = notes;
    else A.state.reviews.push({ id: A.uid(), weekKey: s.weekKey, notes, stats: s, createdAt: Date.now() });
    A.save();
    A.toast("Review saved for the week of " + A.fmtDate(s.weekKey) + ".");
    A.nav("review");
  }
})();
