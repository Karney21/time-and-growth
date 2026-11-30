// home.js — Home dashboard: greeting, globe, stats, timeline, widgets customization

(function () {
  const A = window.App;

  const WIDGET_DEFS = [
    { id: "globe", label: "Globe", visible: true },
    { id: "stats", label: "Task stats", visible: true },
    { id: "next", label: "Up next", visible: true },
    { id: "timeline", label: "Today timeline", visible: true },
    { id: "routines", label: "Routines today", visible: true },
    { id: "projects", label: "Project progress", visible: true },
    { id: "grades-home", label: "Grades overview", visible: true },
    { id: "focus", label: "Focus today", visible: true },
    { id: "insights", label: "Insights", visible: true },
  ];

  function widgets() {
    return A.state.prefs.homeWidgets || A.clone(WIDGET_DEFS);
  }

  function greeting() {
    const h = new Date().getHours();
    const name = A.state.profile.name ? ", " + A.state.profile.name : "";
    if (h < 5) return "Still up" + name + "? Late nights happen.";
    if (h < 12) return "Good morning" + name;
    if (h < 17) return "Good afternoon" + name;
    if (h < 22) return "Good evening" + name;
    return "Winding down" + name + "?";
  }

  A.register("home", {
    title: "Home",
    icon: ICONS.home,
    group: "workspace",
    render(root) {
      const t = A.todayStr();
      const open = A.state.tasks.filter((x) => !x.done);
      const doneToday = A.state.tasks.filter((x) => x.done && x.doneAt === t);
      const dueToday = open.filter((x) => x.due === t);
      const overdue = open.filter((x) => x.due && x.due < t);
      const dateLine = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());
      const ws = widgets();
      const parts = {};

      parts.globe = '<div class="widget card"><div class="hero">' +
        '<div class="globe-wrap"><div class="globe-glow" aria-hidden="true"></div>' +
        '<canvas id="globe-canvas" width="220" height="220" role="img" aria-label="Animated atom - drag to spin"></canvas></div>' +
        '<p class="globe-caption">Your world, in motion - element by element - drag to spin' + (A.state.focusCurrent ? " - focus active" : "") + "</p></div></div>";

      parts.stats = '<div class="widget card stat-card"><div class="stat-row">' +
        '<div class="stat"><span class="stat-num">' + open.length + '</span><span class="stat-label">open</span></div>' +
        '<div class="stat"><span class="stat-num c-green">' + doneToday.length + '</span><span class="stat-label">done today</span></div>' +
        '<div class="stat"><span class="stat-num c-blue">' + dueToday.length + '</span><span class="stat-label">due today</span></div>' +
        '<div class="stat"><span class="stat-num c-red">' + overdue.length + '</span><span class="stat-label">overdue</span></div>' +
        "</div></div>";

      const pick = [...open].sort((a, b) => A.taskRank(a) - A.taskRank(b))[0];
      parts.next = '<div class="widget card next-wide"><div class="next-copy"><p class="next-label">Up next</p>' +
        '<p class="next-title">' + (pick ? A.esc(pick.title) : "Nothing on the list. Free time is allowed.") + "</p>" +
        '<p class="next-meta">' + (pick ? A.catIcon(pick.category) + " " + A.esc(A.catOf(pick.category).label) +
          (pick.estimate ? " - ~" + pick.estimate + " min" : "") + (pick.due ? " - " + A.dueLabel(pick) : "") : "") + "</p></div>" +
        (pick ? '<button class="btn btn-blue" data-action="focus-suggested" data-id="' + pick.id + '">Start focus on this</button>' : "") + "</div>";

      const todays = A.state.events.filter((e) => e.date === t)
        .map((e) => ({ time: e.start || "", title: e.title, cat: e.category, kind: e.kind, ev: true }))
        .concat(dueToday.map((x) => ({ time: x.startTime || "", title: x.title, cat: x.category, kind: "task" })));
      todays.sort((a, b) => (a.time || "99") < (b.time || "99") ? -1 : 1);
      parts.timeline = '<div class="widget card"><h2 class="sec-title">Today, in order</h2>' +
        (todays.length ? '<div class="timeline">' + todays.map((x) =>
          '<div class="tl-row"><span class="tl-time">' + (x.time ? A.fmtTime(x.time) : "anytime") + "</span>" +
          '<span class="tl-dot k-' + A.esc(x.kind) + '"></span>' +
          '<span class="tl-title">' + A.catIcon(x.cat) + " " + A.esc(x.title) + (x.ev ? ' <span class="chip chip-other">event</span>' : "") + "</span></div>"
        ).join("") + "</div>"
        : '<p class="muted">Open space today. Add a task or event to fill it.</p>') + "</div>";

      const dow = new Date().getDay();
      const todows = A.state.routines.filter((r) => {
        const days = r.days && r.days.length ? r.days : [0, 1, 2, 3, 4, 5, 6];
        return days.includes(dow);
      });
      parts.routines = '<div class="widget card"><h2 class="sec-title">Routines today</h2>' +
        (todows.length ? todows.map((r) => {
          const hit = r.history && r.history[t];
          return '<div class="tl-row"><button class="done-tick' + (hit ? " on" : "") +
            '" data-action="routine-toggle" data-id="' + r.id + '" aria-label="Mark routine done">' + ICONS.check(13) + "</button>" +
            '<span class="tl-title">' + A.catIcon(r.category) + " " + A.esc(r.title) +
            (r.time ? ' <span class="muted-inline">' + A.fmtTime(r.time) + "</span>" : "") + "</span></div>";
        }).join("") : '<p class="muted">No routines scheduled today. Enjoy the open space.</p>') +
        '<button class="link-btn" data-action="go-routines">Manage routines</button></div>';

      const projs = A.state.projects.filter((p) => p.status === "active");
      parts.projects = '<div class="widget card"><h2 class="sec-title">Projects</h2>' +
        (projs.length ? projs.map((p) => {
          const pts = A.state.tasks.filter((x) => x.projectId === p.id);
          const dp = pts.filter((x) => x.done).length;
          const pct = pts.length ? Math.round((dp / pts.length) * 100) : 0;
          return '<div class="bar-row"><span class="bar-name">' + A.esc(p.name) + "</span>" +
            '<span class="bar-track"><span class="bar-fill" style="width:' + pct + "%;background:" + A.esc(p.color || "var(--blue)") + '"></span></span>' +
            '<span class="bar-mins">' + pct + "%</span></div>";
        }).join("") : '<p class="muted">No active projects yet.</p>') +
        '<button class="link-btn" data-action="go-projects">Open projects</button></div>';

      const fm = A.state.focusSessions.filter((s) => s.startIso && s.startIso.slice(0, 10) === t);
      const fmin = fm.reduce((s, x) => s + (x.minutes || 0), 0);
      parts.focus = '<div class="widget card"><h2 class="sec-title">Focus today</h2>' +
        '<p class="big-num">' + fmin + ' min <span class="muted-inline">- ' + fm.length + " session" + (fm.length === 1 ? "" : "s") + "</span></p>" +
        '<button class="link-btn" data-action="go-focus">Open focus mode</button></div>';

      const g1 = (n) => Math.round(n * 10) / 10;
      const gsubs = (A.state.grades || []).map((sub) => {
        let earned = 0, w = 0;
        (sub.cats || []).forEach((c) => {
          const its = (sub.items || []).filter((i) => i.catId === c.id);
          if (!its.length) return;
          const avg = its.reduce((a, i) => a + (Number(i.score) / Math.max(1, Number(i.max) || 100)) * 100, 0) / its.length;
          earned += avg * (Number(c.weight) || 0) / 100;
          w += Number(c.weight) || 0;
        });
        return { name: sub.subject, cur: w > 0 ? earned : null };
      });
      const gdone = gsubs.filter((s) => s.cur !== null);
      const goverall = gdone.length ? gdone.reduce((a, s) => a + s.cur, 0) / gdone.length : null;
      parts.gradesHome = '<div class="widget card"><h2 class="sec-title">Grades</h2>' +
        (gsubs.length
          ? gsubs.map((s) => '<div class="hw-grade"><span class="hw-name">' + A.esc(s.name) + '</span><span class="hw-val">' + (s.cur !== null ? g1(s.cur) + "%" : "-") + '</span><div class="grade-bar"><div class="grade-bar-fill" style="width:' + (s.cur || 0).toFixed(1) + '%"></div></div></div>').join("") +
            (goverall !== null ? '<p class="big-num" style="margin:8px 0 4px">' + g1(goverall) + '% <span class="muted-inline">average</span></p>' : "") +
            '<button class="link-btn" data-action="go-grades">Open grades</button>'
          : '<p class="muted">No subjects yet. Track report-card grades with weighted categories.</p><button class="link-btn" data-action="go-grades">Open grades</button>') + "</div>";

      const ins = [];
      if (overdue.length) ins.push(ICONS.flag(12) + " " + overdue.length + " task" + (overdue.length > 1 ? "s are" : " is") + " overdue - rescheduling beats staring at it.");
      if (dueToday.length > 5) ins.push("Heavy day: " + dueToday.length + " tasks due. Moving one or two to tomorrow is smart, not lazy.");
      if (fm >= 50) ins.push("You logged " + fmin + " focus minutes today - that compounds.");
      if (!open.length) ins.push("Inbox zero. A walk, a song, or an early night all count as wins.");
      if (!ins.length) ins.push("Steady day. Your next task is picked above - a ten-minute start is enough.");
      parts.insights = '<div class="widget card"><h2 class="sec-title">Insights</h2><ul class="insights">' +
        ins.map((i) => "<li>" + i + "</li>").join("") + "</ul>" +
        '<p class="muted tiny">Computed from your real data - nothing invented.</p></div>';

      // Fixed, neatly packed zones: top row (atom, stats, today), full-width
      // up-next, then a 60/40 two-column lower area. Visibility from Customize
      // is respected; reorder applies within each zone.
      const idx = {};
      ws.forEach((w, i) => { idx[w.id] = i; });
      const isVis = (id) => { const w = ws.find((x) => x.id === id); return w && w.visible; };
      const zone = (ids) => ids.filter(isVis).sort((a, b) => idx[a] - idx[b]);
      const top = zone(["globe", "stats", "timeline"]);
      const nxt = zone(["next"]);
      const colL = zone(["routines", "projects", "grades-home"]);
      const colR = zone(["focus", "insights"]);
      let homeBody = "";
      if (top.length) homeBody += '<div class="home-top">' + top.map((id) => parts[id]).join("") + "</div>";
      if (nxt.length) homeBody += '<div class="home-next">' + nxt.map((id) => parts[id]).join("") + "</div>";
      if (colL.length || colR.length) {
        homeBody += '<div class="home-cols">' +
          (colL.length ? '<div class="home-col">' + colL.map((id) => parts[id]).join("") + "</div>" : "") +
          (colR.length ? '<div class="home-col">' + colR.map((id) => parts[id]).join("") + "</div>" : "") +
          "</div>";
      }

      root.innerHTML = '<div class="view-head"><div><h1 class="view-title">' + A.esc(greeting()) + "</h1>" +
        '<p class="view-sub">' + A.esc(dateLine) + ' - <span id="home-clock"></span></p></div>' +
        '<button class="btn btn-ghost" data-action="toggle-customize">Customize</button></div>' +
        homeBody +
        '<div class="card" id="customize-panel" hidden><h2 class="sec-title">Dashboard widgets</h2>' +
        '<p class="muted">Reorder and show/hide. Layout applies instantly.</p>' +
        ws.map((w, i) =>
          '<div class="cust-row"><button class="mini-btn" data-action="w-up" data-i="' + i + '" aria-label="Move up">' + ICONS.chevL(12) + "</button>" +
          '<button class="mini-btn" data-action="w-down" data-i="' + i + '" aria-label="Move down">' + ICONS.chevR(12) + "</button>" +
          '<span class="cust-label">' + A.esc(w.label) + "</span>" +
          '<button class="mini-btn" data-action="w-vis" data-i="' + i + '">' + (w.visible ? "Hide" : "Show") + "</button></div>"
        ).join("") + "</div>";

      window.Globe.mount("globe-canvas", { size: 220, points: 360, radius: 82, interactive: true });

      const clock = root.querySelector("#home-clock");
      const tick = () => {
        try {
          clock.textContent = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: A.state.profile.timezone }).format(new Date()) +
            " (" + A.state.profile.timezone + ")";
        } catch (e) { /* invalid tz stored */ }
      };
      tick();
      if (root._clock) clearInterval(root._clock);
      root._clock = setInterval(tick, 1000);
    },
  });

  // Home interactions (delegated, set once per nav)
  document.addEventListener("click", (e) => {
    const b = e.target.closest('[data-action="routine-toggle"],[data-action="go-routines"],[data-action="go-projects"],[data-action="go-focus"],[data-action="go-grades"],[data-action="focus-suggested"],[data-action="toggle-customize"],[data-action="w-up"],[data-action="w-down"],[data-action="w-vis"]');
    if (!b) return;
    const act = b.dataset.action;

    if (act === "routine-toggle") {
      const r = A.state.routines.find((x) => x.id === b.dataset.id);
      if (!r) return;
      r.history = r.history || {};
      const t = A.todayStr();
      if (r.history[t]) delete r.history[t];
      else r.history[t] = true;
      A.save();
      A.nav("home");
    }
    else if (act === "go-routines") A.nav("routines");
    else if (act === "go-projects") A.nav("projects");
    else if (act === "go-grades") A.nav("grades");
    else if (act === "go-focus") A.nav("focus");
    else if (act === "focus-suggested") {
      A.state.focusTaskId = b.dataset.id;
      A.save();
      A.nav("focus");
    }
    else if (act === "toggle-customize") {
      const p = document.getElementById("customize-panel");
      if (p) p.hidden = !p.hidden;
    }
    else if (act === "w-up" || act === "w-down" || act === "w-vis") {
      const ws = widgets();
      const i = Number(b.dataset.i);
      if (act === "w-up" && i > 0) { const tmp = ws[i - 1]; ws[i - 1] = ws[i]; ws[i] = tmp; }
      else if (act === "w-down" && i < ws.length - 1) { const tmp = ws[i + 1]; ws[i + 1] = ws[i]; ws[i] = tmp; }
      else if (act === "w-vis") ws[i].visible = !ws[i].visible;
      A.state.prefs.homeWidgets = ws;
      A.save();
      A.nav("home");
    }
  });
})();
