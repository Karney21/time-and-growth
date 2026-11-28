// routines-projects.js — Routines (no-shame habit tracking) + Projects & Goals

(function () {
  const A = window.App;
  const clone = (o) => JSON.parse(JSON.stringify(o));

  // ============ ROUTINES ============
  const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  function routineDays(r) { return r.days && r.days.length ? r.days : [0, 1, 2, 3, 4, 5, 6]; }

  function routineRow(r, root) {
    const t = A.todayStr();
    const hit = r.history && r.history[t];
    const days = routineDays(r);
    const cells = [];
    for (let i = 13; i >= 0; i--) {
      const d = A.addDaysStr(t, -i);
      const scheduled = days.includes(new Date(d + "T00:00").getDay());
      cells.push('<span class="hist-dot' + (r.history && r.history[d] ? " hit" : "") + (scheduled ? "" : " off") + '" title="' + d + '"></span>');
    }
    const schedDays = [...Array(14)].map((_, i) => A.addDaysStr(t, -i)).filter((d) => days.includes(new Date(d + "T00:00").getDay()));
    const hits = schedDays.filter((d) => r.history && r.history[d]).length;
    const pct = schedDays.length ? Math.round((hits / schedDays.length) * 100) : 0;
    return '<div class="row" data-cat="' + A.esc(r.category || "other") + '">' +
      '<button class="done-tick' + (hit ? " on" : "") + '" data-action="r-toggle" data-id="' + r.id + '" aria-pressed="' + !!hit + '" aria-label="Toggle today">' + ICONS.check(13) + "</button>" +
      '<div class="row-main"><p class="row-title">' + A.catIcon(r.category) + " " + A.esc(r.title) + (r.time ? ' <span class="muted-inline">' + A.fmtTime(r.time) + "</span>" : "") + "</p>" +
      '<div class="row-meta"><span class="chip chip-other">' + days.map((d) => DOW[d]).join(" ") + "</span>" +
      "<span>last 14 days: " + pct + "% on your schedule</span></div>" +
      '<div class="hist-strip">' + cells.join("") + "</div></div>" +
      '<div class="row-btns"><button class="mini-btn" data-action="r-del" data-id="' + r.id + '">Delete</button></div></div>';
  }

  A.register("routines", {
    title: "Routines",
    icon: ICONS.routines,
    group: "workspace",
    render(root) {
      const t = A.todayStr();
      const dow = new Date().getDay();
      const todays = A.state.routines.filter((r) => routineDays(r).includes(dow));
      const missed = todays.filter((r) => !(r.history && r.history[t])).length;
      root.innerHTML = '<div class="view-head"><h1 class="view-title">Routines</h1>' +
        '<button class="btn btn-blue" data-action="r-new">' + ICONS.plus(13) + " New routine</button></div>" +
        '<p class="muted">Missed days are information, not failure. Pick up wherever it makes sense.</p>' +
        (todays.length ? '<div class="banner card"><p>' + todows(todays, t) + "</p></div>" : "") +
        '<div class="list" id="routines-list">' +
        (A.state.routines.length ? A.state.routines.map((r) => routineRow(r)).join("") : "") + "</div>" +
        (!A.state.routines.length ? '<div class="empty card"><p>No routines yet. Morning stretches, 15 minutes of guitar, nightly review - start with one.</p></div>' : "") +
        '<form id="routine-form" class="form card" hidden><h2 class="sec-title">New routine</h2>' +
        '<div class="field"><label for="rf-title">What is the routine?</label><input id="rf-title" type="text" required maxlength="100" placeholder="e.g. 15 min guitar"></div>' +
        '<div class="field-row"><div class="field"><label for="rf-cat">Category</label><select id="rf-cat">' +
        ["school", "basketball", "music", "coding", "mandarin", "personal", "other"].map((k) => '<option value="' + k + '">' + A.catOf(k).label + "</option>").join("") + "</select></div>" +
        '<div class="field"><label for="rf-time">Preferred time (optional)</label><input id="rf-time" type="time"></div></div>' +
        '<div class="field"><label>Days</label><div class="seg wrap">' + DOW.map((d, i) =>
          '<button type="button" class="seg-btn day-btn on" data-day="' + i + '" aria-pressed="true">' + d + "</button>").join("") + "</div></div>" +
        '<div class="form-actions"><button type="submit" class="btn btn-blue">Create routine</button>' +
        '<button type="button" class="btn btn-ghost" data-action="r-cancel">Cancel</button></div></form>';

      function todows(list, tt) {
        const done = list.filter((r) => r.history && r.history[tt]).length;
        return done === list.length
          ? "All " + list.length + " routines done today. Smooth."
          : done + " of " + list.length + " routines done today - " + (missed ? "the rest can wait or slide, your call." : "keep going if it feels good.");
      }
    },
  });

  let routineDaysSel = [0, 1, 2, 3, 4, 5, 6];

  document.addEventListener("click", (e) => {
    const b = e.target.closest('[data-action="r-new"],[data-action="r-cancel"],[data-action="r-toggle"],[data-action="r-del"],[data-action="p-status"],[data-action="p-del"],[data-action="ms-add"],[data-action="ms-toggle"],[data-action="ms-del"],[data-action="g-del"],[data-action="day-btn"]');
    if (!b) return;
    const act = b.dataset.action;
    const S = A.state;

    if (act === "r-new") { routineDaysSel = [0, 1, 2, 3, 4, 5, 6]; A.$("routine-form").hidden = false; A.$("rf-title").focus(); }
    else if (act === "r-cancel") { A.$("routine-form").hidden = true; }
    else if (act === "day-btn") {
      const d = Number(b.dataset.day);
      if (routineDaysSel.includes(d)) routineDaysSel = routineDaysSel.filter((x) => x !== d);
      else routineDaysSel.push(d);
      b.classList.toggle("on");
      b.setAttribute("aria-pressed", b.classList.contains("on"));
    }
    else if (act === "r-toggle") {
      const r = S.routines.find((x) => x.id === b.dataset.id);
      if (!r) return;
      r.history = r.history || {};
      const t = A.todayStr();
      if (r.history[t]) delete r.history[t];
      else { r.history[t] = true; A.toast("Logged. Consistency is built gently."); }
      A.save();
      A.nav("routines");
    }
    else if (act === "r-del") {
      A.deleteWithUndo("routine", b.dataset.id, () => { S.routines = S.routines.filter((x) => x.id !== b.dataset.id); }, "Routine");
      A.nav("routines");
    }
    else if (act === "g-new") { A.$("goal-form").hidden = false; A.$("gf-title").focus(); }
    else if (act === "g-cancel") { A.$("goal-form").hidden = true; }
    else if (act === "g-del") {
      A.deleteWithUndo("goal", b.dataset.id, () => { S.goals = S.goals.filter((x) => x.id !== b.dataset.id); }, "Goal");
      A.nav("projects");
    }
    else if (act === "p-status") {
      const p = S.projects.find((x) => x.id === b.dataset.id);
      if (!p) return;
      p.status = p.status === "active" ? "paused" : p.status === "paused" ? "done" : "active";
      A.save();
      A.toast("Project: " + p.status + ".");
      A.nav("projects");
    }
    else if (act === "p-del") {
      A.deleteWithUndo("project", b.dataset.id, () => { S.projects = S.projects.filter((x) => x.id !== b.dataset.id); }, "Project");
      A.nav("projects");
    }
    else if (act === "ms-add") {
      const p = S.projects.find((x) => x.id === b.dataset.id);
      const inp = A.$("ms-input-" + p.id);
      if (p && inp && inp.value.trim()) {
        p.milestones.push({ id: A.uid(), title: inp.value.trim(), done: false });
        A.save();
        A.nav("projects");
      }
    }
    else if (act === "ms-toggle") {
      const p = S.projects.find((x) => x.id === b.dataset.pid);
      const m = p && p.milestones.find((x) => x.id === b.dataset.id);
      if (m) { m.done = !m.done; A.save(); A.nav("projects"); }
    }
    else if (act === "ms-del") {
      const p = S.projects.find((x) => x.id === b.dataset.pid);
      if (p) { p.milestones = p.milestones.filter((x) => x.id !== b.dataset.id); A.save(); A.nav("projects"); }
    }
  });

  document.addEventListener("submit", (e) => {
    if (e.target.id === "routine-form") {
      e.preventDefault();
      const title = A.$("rf-title").value.trim();
      if (!title) return;
      A.state.routines.push({ id: A.uid(), title, category: A.$("rf-cat").value, days: [...routineDaysSel], time: A.$("rf-time").value || null, history: {}, createdAt: Date.now() });
      A.save();
      A.toast("Routine created. Small and repeatable wins.");
      A.nav("routines");
    }
    if (e.target.id === "goal-form") {
      e.preventDefault();
      const title = A.$("gf-title").value.trim();
      if (!title) return;
      A.state.goals.push({ id: A.uid(), title, category: A.$("gf-cat").value, target: parseInt(A.$("gf-target").value, 10) || 3, progress: 0, weekKey: A.weekKey(A.todayStr()) });
      A.save();
      A.toast("Goal set. Small is fine.");
      A.nav("projects");
    }
    if (e.target.id === "project-form") {
      e.preventDefault();
      const name = A.$("pf-name").value.trim();
      if (!name) return;
      A.state.projects.push({ id: A.uid(), name, desc: A.$("pf-desc").value.trim(), color: ["var(--blue)", "var(--purple)", "var(--teal)", "var(--yellow)", "var(--green)"][Math.floor(Math.random() * 5)], status: "active", deadline: A.$("pf-deadline").value || null, milestones: [], createdAt: Date.now() });
      A.save();
      A.toast("Project created.");
      A.nav("projects");
    }
  });

  // ============ PROJECTS & GOALS ============
  A.register("projects", {
    title: "Projects & Goals",
    icon: ICONS.projects,
    group: "workspace",
    render(root) {
      const wk = A.weekKey(A.todayStr());
      A.state.goals.forEach((g) => { if (g.weekKey !== wk) { g.weekKey = wk; g.progress = 0; } });

      root.innerHTML = '<div class="view-head"><h1 class="view-title">Projects &amp; Goals</h1>' +
        '<div class="head-btns"><button class="btn btn-blue" data-action="p-new">' + ICONS.plus(13) + ' Project</button>' +
        '<button class="btn btn-ghost" data-action="g-new">' + ICONS.target(13) + " Goal</button></div></div>" +
        '<div id="project-form-slot"></div><div id="goal-form-slot"></div>' +
        (A.state.projects.length ? '<div class="grid2">' + A.state.projects.map((p) => {
          const pts = A.state.tasks.filter((x) => x.projectId === p.id);
          const dp = pts.filter((x) => x.done).length;
          const mp = p.milestones.length ? Math.round(p.milestones.filter((m) => m.done).length / p.milestones.length * 100) : null;
          return '<div class="card project-card"><div class="proj-head"><h2 class="sec-title">' + A.esc(p.name) + '</h2><span class="chip ' + (p.status === "active" ? "chip-coding" : p.status === "paused" ? "chip-when" : "chip-done") + '">' + A.esc(p.status) + "</span></div>" +
            (p.desc ? '<p class="muted">' + A.esc(p.desc) + "</p>" : "") +
            (p.deadline ? '<p class="muted tiny">' + ICONS.calendar(11) + " Deadline " + A.fmtDate(p.deadline) + (p.deadline < A.todayStr() && p.status === "active" ? " - passed" : "") + "</p>" : "") +
            '<div class="meter"><div class="meter-head"><span>' + dp + " of " + pts.length + ' tasks</span><span>' + (mp !== null ? "milestones " + mp + "%" : "") + '</span></div>' +
            '<div class="meter-track"><div class="meter-fill" style="width:' + (pts.length ? Math.round(dp / pts.length * 100) : 0) + '%;background:' + A.esc(p.color || "var(--blue)") + '"></div></div></div>' +
            '<div class="ms-list">' + p.milestones.map((m) =>
              '<div class="tl-row"><button class="done-tick' + (m.done ? " on" : "") + '" data-action="ms-toggle" data-pid="' + p.id + '" data-id="' + m.id + '" aria-label="Toggle milestone">' + ICONS.check(11) + '</button><span class="tl-title' + (m.done ? " struck" : "") + '">' + A.esc(m.title) + '</span><button class="mini-btn" data-action="ms-del" data-pid="' + p.id + '" data-id="' + m.id + '">' + ICONS.x(10) + "</button></div>").join("") +
            '<div class="ms-add"><input id="ms-input-' + p.id + '" type="text" maxlength="80" placeholder="Add milestone..." aria-label="New milestone"><button class="mini-btn" data-action="ms-add" data-id="' + p.id + '">Add</button></div></div>' +
            '<div class="form-actions"><button class="mini-btn" data-action="p-status" data-id="' + p.id + '">Cycle status</button>' +
            '<button class="mini-btn" data-action="p-del" data-id="' + p.id + '">Delete</button></div></div>';
        }).join("") + "</div>" : '<div class="empty card"><p>No projects yet. A project is just a goal with steps - make one when something matters for a while.</p></div>') +
        '<h2 class="sec-title" style="margin-top:18px">Weekly goals</h2>' +
        '<p class="muted">Fresh start every Monday. No streaks, no guilt.</p>' +
        (A.state.goals.length ? '<div class="list">' + A.state.goals.map((g) => {
          const c = A.catOf(g.category);
          const pct = Math.min(100, Math.round((g.progress / g.target) * 100));
          const status = pct >= 100 ? "Target hit this week" : g.progress + " of " + g.target + " this week";
          return '<div class="row" data-cat="' + A.esc(g.category) + '"><div class="row-main">' +
            '<p class="row-title">' + A.catIcon(g.category, 15) + " " + A.esc(g.title) + "</p>" +
            '<div class="row-meta"><span class="chip ' + c.chip + '">' + c.icon(11) + " " + A.esc(c.label) + "</span><span>" + A.esc(status) + "</span></div>" +
            '<div class="goal-progress-track"><div class="goal-progress-fill" style="width:' + pct + '%"></div></div></div>' +
            '<div class="row-btns"><button class="mini-btn" data-action="g-bump" data-id="' + g.id + '">+1</button>' +
            '<button class="mini-btn" data-action="g-del" data-id="' + g.id + '">Delete</button></div></div>';
        }).join("") + "</div>" : '<div class="empty card"><p>No goals yet. One small weekly goal beats five ambitious ones.</p></div>');
    },
  });

  document.addEventListener("click", (e) => {
    const b = e.target.closest('[data-action="g-bump"]');
    if (!b) return;
    const g = A.state.goals.find((x) => x.id === b.dataset.id);
    if (g) { g.progress = (g.progress || 0) + 1; A.save(); A.toast("Progress logged."); A.nav("projects"); }
  });

  // injected forms for projects/goals
  document.addEventListener("click", (e) => {
    const b = e.target.closest('[data-action="p-new"],[data-action="g-new"]');
    if (!b) return;
    const catOpts = ["music", "basketball", "mandarin", "coding", "personal"].map((k) => '<option value="' + k + '">' + A.catOf(k).label + "</option>").join("");
    if (b.dataset.action === "p-new" && !A.$("project-form")) {
      A.$("project-form-slot").innerHTML = '<form id="project-form" class="form card"><h2 class="sec-title">New project</h2>' +
        '<div class="field"><label for="pf-name">Name</label><input id="pf-name" type="text" required maxlength="80" placeholder="e.g. Portfolio site"></div>' +
        '<div class="field"><label for="pf-desc">Description</label><input id="pf-desc" type="text" maxlength="140"></div>' +
        '<div class="field"><label for="pf-deadline">Deadline (optional)</label><input id="pf-deadline" type="date"></div>' +
        '<div class="form-actions"><button type="submit" class="btn btn-blue">Create</button><button type="button" class="btn btn-ghost" data-action="p-cancel">Cancel</button></div></form>';
      A.$("pf-name").focus();
    }
    if (b.dataset.action === "g-new" && !A.$("goal-form")) {
      A.$("goal-form-slot").innerHTML = '<form id="goal-form" class="form card"><h2 class="sec-title">New weekly goal</h2>' +
        '<div class="field"><label for="gf-title">Goal</label><input id="gf-title" type="text" required maxlength="100" placeholder="e.g. Practice guitar 3x"></div>' +
        '<div class="field-row"><div class="field"><label for="gf-cat">Category</label><select id="gf-cat">' + catOpts + '</select></div>' +
        '<div class="field"><label for="gf-target">Times per week</label><input id="gf-target" type="number" min="1" max="7" value="3"></div></div>' +
        '<div class="form-actions"><button type="submit" class="btn btn-blue">Set goal</button><button type="button" class="btn btn-ghost" data-action="g-cancel">Cancel</button></div></form>';
      A.$("gf-title").focus();
    }
  });
  document.addEventListener("click", (e) => {
    const b = e.target.closest('[data-action="p-cancel"],[data-action="g-cancel"]');
    if (!b) return;
    if (b.dataset.action === "p-cancel" && A.$("project-form")) A.$("project-form").remove();
    if (b.dataset.action === "g-cancel" && A.$("goal-form")) A.$("goal-form").remove();
  });
})();
