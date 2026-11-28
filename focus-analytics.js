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

  function tick() {
    const c = A.state.focusCurrent;
    if (!c || !c.running) return;
    const rem = currentRemaining();
    if (c.target && rem <= 0) {
      if (c.mode === "focus") {
        c.cycleCount = (c.cycleCount || 0) + 1;
        stopLog(true);
        A.pushNotification("Focus session complete. Break time.", "focus", null);
        // auto-start break
        const brk = (c.cycleCount % A.state.prefs.longBreakEvery === 0) ? A.state.prefs.longBreakMinutes : A.state.prefs.breakMinutes;
        A.state.focusCurrent = { mode: "break", target: brk * 60000, startedAt: Date.now(), accum: 0, running: true, taskId: null, cycleCount: c.cycleCount };
        A.save();
        A.toast("Break started - " + brk + " min. Stand up, look far away.");
        window.Globe.boostAll(1);
      } else {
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

  // ---------- ambient sound (WebAudio, no files) ----------
  let audioCtx = null, noiseNode = null, gainNode = null;
  function toggleAmbient() {
    const btn = A.$("ambient-btn");
    if (!btn) return;
    if (noiseNode) {
      noiseNode.stop();
      noiseNode = null;
      btn.classList.remove("on");
      btn.setAttribute("aria-pressed", "false");
      return;
    }
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const bufferSize = 2 * audioCtx.sampleRate;
      const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
      const data = buffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.5;
      }
      noiseNode = audioCtx.createBufferSource();
      noiseNode.buffer = buffer;
      noiseNode.loop = true;
      gainNode = audioCtx.createGain();
      gainNode.gain.value = 0.05;
      noiseNode.connect(gainNode).connect(audioCtx.destination);
      noiseNode.start();
      btn.classList.add("on");
      btn.setAttribute("aria-pressed", "true");
      A.toast("Ambient rain-like noise on. Click again to stop.");
    } catch (e) {
      A.toast("Audio not available in this browser.");
    }
  }
  window.addEventListener("beforeunload", () => { if (noiseNode) try { noiseNode.stop(); } catch (e) {} });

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
        '<button class="mini-btn sound-btn" id="ambient-btn" data-action="f-ambient" aria-pressed="false" aria-label="Toggle ambient sound">' + ICONS.sound(13) + " Ambient</button>" +
        "</div></div>" +
        '<div class="card focus-side"><h2 class="sec-title">Session setup</h2>' +
        '<div class="field"><label for="ff-mode">Type</label><select id="ff-mode" data-action="f-mode"><option value="pomodoro">Pomodoro (focus + breaks)</option><option value="custom">Custom timer</option><option value="stopwatch">Stopwatch</option></select></div>' +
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
    else if (act === "f-ambient") toggleAmbient();
    else if (act === "f-begin") beginSession();
    else if (act === "rv-save") saveReview();
    else if (act === "rv-del") {
      A.state.reviews = A.state.reviews.filter((r) => r.id !== b.dataset.id);
      A.save();
      A.toast("Review deleted.");
      A.nav("review");
    }
  });

  document.addEventListener("change", (e) => {
    if (e.target.id === "ff-min") {
      A.state.prefs.focusMinutes = Math.min(120, Math.max(5, parseInt(e.target.value, 10) || 25));
      A.save();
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
    const mins = Math.min(120, Math.max(5, parseInt(A.$("ff-min").value, 10) || A.state.prefs.focusMinutes));
    A.state.prefs.focusMinutes = mins;
    A.state.focusTaskId = A.$("ff-task").value || null;
    if (mode === "stopwatch") {
      A.state.focusCurrent = { mode: "focus", target: 0, startedAt: Date.now(), accum: 0, running: true, taskId: A.state.focusTaskId, cycleCount: 0 };
    } else {
      A.state.focusCurrent = { mode: "focus", target: mins * 60000, startedAt: Date.now(), accum: 0, running: true, taskId: A.state.focusTaskId, cycleCount: 0 };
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
        (s.focusMin === 0 ? "<li>No focus sessions logged this week - try one 15-minute session to restart the habit.</li>" : s.focusMin < 60 ? "<li>Focus time was light this week (" + s.focusMin + " min). One session a day would double it.</li>" : "<li>" + s.focusMin + " focus minutes is real progress. Protect the habit that made it happen.</li>") +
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
