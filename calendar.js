// calendar.js — month grid + agenda, events with times, conflict flagging, move tasks

(function () {
  const A = window.App;
  let cursor = null; // first-of-month string
  let selected = null; // selected date string

  function monthDays(firstStr) {
    const [y, m] = firstStr.split("-").map(Number);
    const first = new Date(y, m - 1, 1);
    const startPad = (first.getDay() + 6) % 7; // Monday-first grid
    const days = [];
    for (let i = startPad; i > 0; i--) days.push(A.addDaysStr(firstStr, -i));
    const dim = new Date(y, m, 0).getDate();
    for (let i = 0; i < dim; i++) days.push(A.addDaysStr(firstStr, i));
    let k = 0;
    while (days.length % 7 !== 0) { days.push(A.addDaysStr(firstStr, dim + k)); k++; }
    return days;
  }

  function conflictsOn(dateStr) {
    const evs = A.state.events.filter((e) => e.date === dateStr && e.start && e.end).sort((a, b) => a.start < b.start ? -1 : 1);
    const out = [];
    for (let i = 1; i < evs.length; i++) {
      if (evs[i].start < evs[i - 1].end) { out.push(evs[i - 1].id); out.push(evs[i].id); }
    }
    return [...new Set(out)];
  }

  function render(root) {
    if (!cursor) cursor = A.todayStr().slice(0, 8) + "01";
    if (!selected) selected = A.todayStr();
    const [y, m] = cursor.split("-").map(Number);
    const monthName = new Date(y, m - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
    const days = monthDays(cursor);
    const t = A.todayStr();

    root.innerHTML = '<div class="view-head"><h1 class="view-title">Calendar</h1>' +
      '<div class="head-btns"><button class="mini-btn" data-action="prev" aria-label="Previous month">' + ICONS.chevL(13) + '</button>' +
      '<button class="btn btn-ghost" data-action="today">This month</button>' +
      '<button class="mini-btn" data-action="next" aria-label="Next month">' + ICONS.chevR(13) + "</button></div></div>" +
      '<p class="view-sub">' + A.esc(monthName) + " - times shown in " + A.esc(A.state.profile.timezone) + "</p>" +
      '<div class="cal-grid card" role="grid">' +
      ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => '<div class="cal-dow">' + d + "</div>").join("") +
      days.map((d) => {
        const evs = A.state.events.filter((e) => e.date === d);
        const tks = A.state.tasks.filter((x) => x.due === d && !x.done);
        const conf = conflictsOn(d).length > 0;
        const cls = "cal-day" + (d === t ? " is-today" : "") + (d === selected ? " is-sel" : "") + (d.slice(0, 8) !== cursor.slice(0, 8) ? " dim" : "");
        const dots = evs.slice(0, 3).map((e) => '<span class="cal-dot" style="background:' + A.esc(e.color || "var(--blue)") + '"></span>').join("") +
          (tks.length ? '<span class="cal-dot tk"></span>' : "") +
          (conf ? '<span class="cal-dot conf" title="Time conflict"></span>' : "");
        return '<button class="' + cls + '" data-action="pick" data-date="' + d + '" role="gridcell">' +
          '<span class="cal-num">' + Number(d.slice(8)) + "</span>" +
          '<span class="cal-dots">' + dots + "</span>" +
          (conf ? '<span class="cal-flag">' + ICONS.flag(10) + "</span>" : "") +
          "</button>";
      }).join("") + "</div>" +
      '<div id="cal-agenda"></div>';

    renderAgenda();
  }

  function renderAgenda() {
    const el = A.$("cal-agenda");
    const evs = A.state.events.filter((e) => e.date === selected).sort((a, b) => (a.start || "99") < (b.start || "99") ? -1 : 1);
    const tks = A.state.tasks.filter((x) => x.due === selected);
    const conf = conflictsOn(selected);
    el.innerHTML = '<div class="agenda card"><h2 class="sec-title">' + A.esc(new Date(selected + "T00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })) + "</h2>" +
      (conf.length ? '<p class="conf-note">' + ICONS.flag(12) + " " + conf.length + " events overlap in time on this day.</p>" : "") +
      (evs.length ? '<div class="timeline">' + evs.map((e) =>
        '<div class="tl-row"><span class="tl-time">' + (e.start ? A.fmtTime(e.start) + (e.end ? "-" + A.fmtTime(e.end) : "") : "all day") + "</span>" +
        '<span class="tl-dot" style="background:' + A.esc(e.color || "var(--blue)") + '"></span>' +
        '<span class="tl-title">' + A.esc(e.title) + ' <span class="chip chip-other">' + A.esc(e.kind) + "</span></span>" +
        '<span class="row-btns"><button class="mini-btn" data-action="ev-del" data-id="' + e.id + '">Delete</button></span></div>'
      ).join("") + "</div>" : '<p class="muted">No events. Add one below.</p>') +
      (tks.length ? '<p class="muted" style="margin:10px 0 4px">' + tks.length + " task" + (tks.length > 1 ? "s" : "") + " due:</p>" + tks.map((x) =>
        '<div class="tl-row"><span class="tl-time">' + (x.startTime ? A.fmtTime(x.startTime) : "anytime") + '</span><span class="tl-dot k-task"></span><span class="tl-title">' + A.esc(x.title) + "</span>" +
        '<span class="row-btns"><button class="mini-btn" data-action="tk-later" data-id="' + x.id + '">+1d</button></span></div>').join("") : "") +
      '<form id="event-form" class="form"><h3 class="sec-title">Add event</h3>' +
      '<input type="hidden" id="ev-date" value="' + selected + '">' +
      '<div class="field-row"><div class="field grow"><label for="ev-title">Title</label><input id="ev-title" type="text" required maxlength="100" placeholder="e.g. Study group"></div>' +
      '<div class="field"><label for="ev-kind">Type</label><select id="ev-kind"><option value="event">Event</option><option value="deadline">Deadline</option><option value="personal">Personal</option><option value="focus">Focus block</option></select></div></div>' +
      '<div class="field-row"><div class="field"><label for="ev-start">Start</label><input id="ev-start" type="time"></div>' +
      '<div class="field"><label for="ev-end">End</label><input id="ev-end" type="time"></div>' +
      '<div class="field"><label for="ev-cat">Category</label><select id="ev-cat">' + ["school", "basketball", "music", "coding", "mandarin", "personal", "other"].map((k) => '<option value="' + k + '">' + A.catOf(k).label + "</option>").join("") + "</select></div></div>" +
      '<div class="form-actions"><button type="submit" class="btn btn-blue">Add to calendar</button></div></form>' +
      "</div>";
  }

  A.register("calendar", {
    title: "Calendar",
    icon: ICONS.calendar,
    group: "workspace",
    render,
  });

  document.addEventListener("click", (e) => {
    const b = e.target.closest('[data-action="pick"],[data-action="prev"],[data-action="next"],[data-action="today"],[data-action="ev-del"],[data-action="tk-later"]');
    if (!b) return;
    const act = b.dataset.action;
    if (act === "pick") { selected = b.dataset.date; A.nav("calendar"); }
    else if (act === "prev") { cursor = A.addDaysStr(cursor, -15).slice(0, 8) + "01"; A.nav("calendar"); }
    else if (act === "next") { cursor = A.addDaysStr(cursor, 45).slice(0, 8) + "01"; A.nav("calendar"); }
    else if (act === "today") { cursor = A.todayStr().slice(0, 8) + "01"; selected = A.todayStr(); A.nav("calendar"); }
    else if (act === "ev-del") {
      A.deleteWithUndo("event", b.dataset.id, () => { A.state.events = A.state.events.filter((x) => x.id !== b.dataset.id); }, "Event");
      A.nav("calendar");
    }
    else if (act === "tk-later") {
      const task = A.state.tasks.find((x) => x.id === b.dataset.id);
      if (task) { task.due = A.addDaysStr(task.due, 1); A.save(); A.toast("Moved to " + A.fmtDate(task.due)); A.nav("calendar"); }
    }
  });

  document.addEventListener("submit", (e) => {
    if (e.target.id !== "event-form") return;
    e.preventDefault();
    const title = A.$("ev-title").value.trim();
    if (!title) return;
    const start = A.$("ev-start").value || null;
    const end = A.$("ev-end").value || null;
    if (start && end && end <= start) { A.toast("End time must be after start time."); return; }
    A.state.events.push({
      id: A.uid(), title, date: A.$("ev-date").value, start, end,
      category: A.$("ev-cat").value, kind: A.$("ev-kind").value,
      color: null, taskId: null, createdAt: Date.now(),
    });
    A.save();
    A.toast("Event added to " + A.fmtDate(selected) + ".");
    A.nav("calendar");
  });
})();
