// tasks.js — My Tasks: list + board views, filters, search, sort, subtasks, recurrence, undo delete

(function () {
  const A = window.App;
  const clone = (o) => JSON.parse(JSON.stringify(o));

  let taskFilter = { q: "", tab: "all", cat: "", sort: "rank", mode: "list" };
  let subtaskDraft = [];

  // Finished tasks tidy themselves away: 12 hours after completion they leave
  // the list everywhere (they stay in your data, analytics and backups).
  const DONE_TTL = 12 * 60 * 60 * 1000;
  function doneMs(x) {
    if (x.doneAtMs) return x.doneAtMs;
    if (x.doneAt) { const d = new Date(x.doneAt + "T23:59:59"); if (!isNaN(d.getTime())) return d.getTime(); }
    return 0;
  }
  function doneStillVisible(x) { return !x.done || (Date.now() - doneMs(x)) < DONE_TTL; }

  function filteredTasks() {
    const t = A.todayStr();
    let list = [...A.state.tasks].filter(doneStillVisible);
    if (taskFilter.tab === "today") list = list.filter((x) => !x.done && x.due === t);
    else if (taskFilter.tab === "upcoming") list = list.filter((x) => !x.done && x.due && x.due > t);
    else if (taskFilter.tab === "overdue") list = list.filter((x) => !x.done && x.due && x.due < t);
    else if (taskFilter.tab === "done") list = list.filter((x) => x.done);
    if (taskFilter.cat) list = list.filter((x) => x.category === taskFilter.cat);
    if (taskFilter.q) {
      const q = taskFilter.q.toLowerCase();
      list = list.filter((x) => x.title.toLowerCase().includes(q) ||
        (x.desc || "").toLowerCase().includes(q) ||
        (x.tags || []).some((g) => g.toLowerCase().includes(q)));
    }
    if (taskFilter.sort === "due") list.sort((a, b) => (a.due || "9999") < (b.due || "9999") ? -1 : 1);
    else if (taskFilter.sort === "created") list.sort((a, b) => b.createdAt - a.createdAt);
    else list.sort((a, b) => A.taskRank(a) - A.taskRank(b));
    return list;
  }

  function priorityChip(p) {
    const cls = p === "high" ? "chip-overdue" : p === "low" ? "chip-other" : "chip-when";
    return '<span class="chip ' + cls + '">' + ICONS.flag(10) + " " + p[0].toUpperCase() + p.slice(1) + "</span>";
  }

  function taskRow(t, ctx) {
    const c = A.catOf(t.category);
    const proj = t.projectId ? A.state.projects.find((p) => p.id === t.projectId) : null;
    const meta = ['<span class="chip ' + c.chip + '">' + c.icon(11) + " " + A.esc(c.label) + "</span>", priorityChip(t.priority || "medium")];
    if (t.estimate) meta.push("<span>~" + t.estimate + " min</span>");
    if (t.due) {
      const dl = A.dueLabel(t);
      if (dl) meta.push('<span class="chip ' + (t.due < A.todayStr() && !t.done ? "chip-overdue" : t.due === A.todayStr() ? "chip-when" : "chip-other") + '">' + A.esc(dl) + "</span>");
    }
    if (t.startTime) meta.push("<span>" + A.fmtTime(t.startTime) + (t.endTime ? "-" + A.fmtTime(t.endTime) : "") + "</span>");
    if (proj) meta.push('<span class="chip chip-other">' + A.esc(proj.name) + "</span>");
    (t.tags || []).forEach((g) => meta.push('<span class="chip chip-other">#' + A.esc(g) + "</span>"));
    if (t.recurrence && t.recurrence !== "none") meta.push('<span class="chip chip-other">' + A.esc(t.recurrence) + "</span>");
    if ((t.subtasks || []).length) meta.push("<span>" + t.subtasks.filter((s) => s.done).length + "/" + t.subtasks.length + " steps</span>");
    if (t.done) meta.push('<span class="chip chip-done">' + ICONS.check(10) + " Done</span>");
    const st = t.status || (t.done ? "done" : "todo");
    return '<div class="row' + (t.done ? " done" : "") + '" data-task="' + t.id + '">' +
      '<button class="done-tick' + (t.done ? " on" : "") + '" data-action="toggle" data-id="' + t.id + '" aria-pressed="' + !!t.done + '" aria-label="Toggle done">' + ICONS.check(13) + "</button>" +
      '<div class="row-main"><p class="row-title">' + A.esc(t.title) +
      (st === "doing" && !t.done ? ' <span class="chip chip-coding">doing</span>' : "") + "</p>" +
      '<div class="row-meta">' + meta.join("") + "</div>" +
      ((t.subtasks || []).length && ctx === "list" ? '<div class="subtasks">' + t.subtasks.map((s) =>
        '<label class="subtask"><input type="checkbox" data-action="sub" data-id="' + t.id + '" data-sid="' + s.id + '"' + (s.done ? " checked" : "") + "> <span>" + A.esc(s.title) + "</span></label>").join("") + "</div>" : "") +
      "</div>" +
      '<div class="row-btns">' +
      (ctx === "board"
        ? '<button class="mini-btn" data-action="move" data-id="' + t.id + '" data-dir="-1" aria-label="Move back">' + ICONS.chevL(12) + '</button><button class="mini-btn" data-action="move" data-id="' + t.id + '" data-dir="1" aria-label="Move forward">' + ICONS.chevR(12) + "</button>"
        : (t.done ? "" : '<button class="mini-btn" data-action="focus-task" data-id="' + t.id + '">Focus</button><button class="mini-btn" data-action="status" data-id="' + t.id + '">' + (st === "doing" ? "Pause" : "Start") + "</button>")) +
      '<button class="mini-btn" data-action="edit" data-id="' + t.id + '">Edit</button>' +
      '<button class="mini-btn" data-action="del" data-id="' + t.id + '">Delete</button></div></div>';
  }

  function subtasksHtml() {
    if (!subtaskDraft.length) return '<p class="muted tiny">No steps yet.</p>';
    return subtaskDraft.map((s, i) =>
      '<div class="subtask-edit"><input type="text" value="' + A.esc(s.title) + '" data-sub-i="' + i + '" aria-label="Subtask title">' +
      '<button type="button" class="mini-btn" data-action="sub-del" data-i="' + i + '">' + ICONS.x(11) + "</button></div>").join("");
  }

  function taskForm(prefill) {
    const projOpts = A.state.projects.map((p) => '<option value="' + p.id + '"' + (prefill && prefill.projectId === p.id ? " selected" : "") + ">" + A.esc(p.name) + "</option>").join("");
    subtaskDraft = prefill ? clone(prefill.subtasks || []) : [];
    const catOpts = ["school", "basketball", "music", "coding", "mandarin", "personal", "other"].map((k) =>
      '<option value="' + k + '"' + (prefill && prefill.category === k ? " selected" : "") + ">" + A.catOf(k).label + "</option>").join("");
    const priOpts = ["high", "medium", "low"].map((p) =>
      '<option value="' + p + '"' + ((prefill ? prefill.priority : "medium") === p ? " selected" : "") + ">" + p[0].toUpperCase() + p.slice(1) + "</option>").join("");
    const recOpts = ["none", "daily", "weekly"].map((r) =>
      '<option value="' + r + '"' + ((prefill ? prefill.recurrence : "none") === r ? " selected" : "") + ">" + r + "</option>").join("");
    return '<form id="task-form" class="form card" data-edit="' + (prefill ? prefill.id : "") + '">' +
      '<h2 class="sec-title">' + (prefill ? "Edit task" : "New task") + "</h2>" +
      '<div class="field"><label for="tf-title">Title</label><input id="tf-title" type="text" required maxlength="140" value="' + (prefill ? A.esc(prefill.title) : "") + '"></div>' +
      '<div class="field"><label for="tf-desc">Description (optional)</label><textarea id="tf-desc" rows="2">' + (prefill ? A.esc(prefill.desc || "") : "") + "</textarea></div>" +
      '<div class="field-row">' +
      '<div class="field"><label for="tf-cat">Category</label><select id="tf-cat">' + catOpts + "</select></div>" +
      '<div class="field"><label for="tf-pri">Priority</label><select id="tf-pri">' + priOpts + "</select></div>" +
      '<div class="field"><label for="tf-est">Estimate (min)</label><input id="tf-est" type="number" min="5" max="600" step="5" value="' + (prefill && prefill.estimate ? prefill.estimate : "") + '"></div></div>' +
      '<div class="field-row">' +
      '<div class="field"><label for="tf-due">Due date</label><input id="tf-due" type="date" value="' + (prefill && prefill.due ? prefill.due : "") + '"></div>' +
      '<div class="field"><label for="tf-start">Start time</label><input id="tf-start" type="time" value="' + (prefill && prefill.startTime ? prefill.startTime : "") + '"></div>' +
      '<div class="field"><label for="tf-end">End time</label><input id="tf-end" type="time" value="' + (prefill && prefill.endTime ? prefill.endTime : "") + '"></div></div>' +
      '<div class="field-row">' +
      '<div class="field"><label for="tf-tags">Tags (comma-separated)</label><input id="tf-tags" type="text" value="' + (prefill ? A.esc((prefill.tags || []).join(", ")) : "") + '"></div>' +
      '<div class="field"><label for="tf-rec">Repeats</label><select id="tf-rec">' + recOpts + "</select></div>" +
      '<div class="field"><label for="tf-proj">Project</label><select id="tf-proj"><option value="">None</option>' + projOpts + "</select></div></div>" +
      '<div class="field"><label>Subtasks</label><div id="sub-list">' + subtasksHtml() + '</div><button type="button" class="link-btn" data-action="sub-add">+ Add step</button></div>' +
      '<div class="form-actions"><button type="submit" class="btn btn-blue">' + (prefill ? "Save changes" : "Add task") + '</button>' +
      '<button type="button" class="btn btn-ghost" data-action="form-cancel">Cancel</button></div></form>';
  }

  function renderTaskList() {
    const wrap = A.$("task-list-wrap");
    if (!wrap) return;
    const list = filteredTasks();
    if (!list.length) {
      wrap.innerHTML = '<div class="empty card"><svg class="empty-art" viewBox="0 0 64 64" width="56" height="56" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="14" y="22" width="36" height="30" rx="6"/><path d="M14 34h36M24 22v-4a8 8 0 0 1 16 0v4"/></svg><p>Nothing here - that includes nothing overdue. Add a small task or enjoy the calm.</p></div>';
      return;
    }
    if (taskFilter.mode === "board") {
      const cols = [["todo", "To do"], ["doing", "Doing"], ["done", "Done"]];
      wrap.innerHTML = '<div class="board">' + cols.map(([key, label]) => {
        const items = list.filter((x) => (x.status || (x.done ? "done" : "todo")) === key);
        return '<div class="board-col"><h3 class="board-head">' + label + ' <span class="count">' + items.length + "</span></h3>" +
          (items.length ? items.map((t) => taskRow(t, "board")).join("") : '<p class="muted tiny">Empty</p>') + "</div>";
      }).join("") + "</div>";
    } else {
      wrap.innerHTML = (taskFilter.tab === "done" ? '<p class="muted tiny">Finished tasks leave the list 12 hours after completion - they stay counted in Analytics.</p>' : "") +
        '<div class="list">' + list.map((t) => taskRow(t, "list")).join("") + "</div>";
    }
  }

  A.register("tasks", {
    title: "My Tasks",
    icon: ICONS.tasks,
    group: "workspace",
    render(root) {
      const catOpts = ["school", "basketball", "music", "coding", "mandarin", "personal", "other"].map((k) =>
        '<option value="' + k + '"' + (taskFilter.cat === k ? " selected" : "") + ">" + A.catOf(k).label + "</option>").join("");
      root.innerHTML = '<div class="view-head"><h1 class="view-title">My Tasks</h1>' +
        '<button class="btn btn-blue" data-action="new-task">' + ICONS.plus(13) + " New task</button></div>" +
        '<div class="toolbar card">' +
        '<input id="task-search" type="search" class="form-input slim grow" placeholder="Search tasks, tags..." value="' + A.esc(taskFilter.q) + '" aria-label="Search tasks">' +
        '<div class="seg" role="tablist">' + ["all", "today", "upcoming", "overdue", "done"].map((f) =>
          '<button class="seg-btn' + (taskFilter.tab === f ? " on" : "") + '" data-action="tab" data-tab="' + f + '" role="tab" aria-selected="' + (taskFilter.tab === f) + '">' + f[0].toUpperCase() + f.slice(1) + "</button>").join("") + "</div>" +
        '<select id="task-cat" class="form-input slim" aria-label="Filter by category"><option value="">All categories</option>' + catOpts + "</select>" +
        '<select id="task-sort" class="form-input slim" aria-label="Sort"><option value="rank"' + (taskFilter.sort === "rank" ? " selected" : "") + '>Smart order</option><option value="due"' + (taskFilter.sort === "due" ? " selected" : "") + '>By due date</option><option value="created"' + (taskFilter.sort === "created" ? " selected" : "") + '>Newest first</option></select>' +
        '<div class="seg"><button class="seg-btn' + (taskFilter.mode === "list" ? " on" : "") + '" data-action="mode" data-mode="list" aria-label="List view">' + ICONS.list(13) + '</button><button class="seg-btn' + (taskFilter.mode === "board" ? " on" : "") + '" data-action="mode" data-mode="board" aria-label="Board view">' + ICONS.board(13) + "</button></div>" +
        "</div>" +
        '<div id="task-list-wrap"></div><div id="task-form-slot"></div>';
      renderTaskList();
      if (root._ttl) clearInterval(root._ttl);
      root._ttl = setInterval(() => { if (A.currentView === "tasks") renderTaskList(); }, 60000);
    },
  });

  document.addEventListener("click", (e) => {
    const b = e.target.closest('[data-action="new-task"],[data-action="form-cancel"],[data-action="tab"],[data-action="mode"],[data-action="toggle"],[data-action="status"],[data-action="move"],[data-action="edit"],[data-action="del"],[data-action="focus-task"],[data-action="sub"],[data-action="sub-add"],[data-action="sub-del"]');
    if (!b) return;
    const act = b.dataset.action;
    const id = b.dataset.id;
    const S = A.state;

    if (act === "new-task") { A.$("task-form-slot").innerHTML = taskForm(null); A.$("tf-title").focus(); }
    else if (act === "form-cancel") { A.$("task-form-slot").innerHTML = ""; }
    else if (act === "tab") { taskFilter.tab = b.dataset.tab; A.nav("tasks"); }
    else if (act === "mode") { taskFilter.mode = b.dataset.mode; renderTaskList(); }
    else if (act === "toggle") {
      const task = S.tasks.find((x) => x.id === id);
      if (!task) return;
      task.done = !task.done;
      task.doneAt = task.done ? A.todayStr() : null;
      task.doneAtMs = task.done ? Date.now() : null;
      task.status = task.done ? "done" : "todo";
      let recurred = "";
      if (task.done && task.recurrence && task.recurrence !== "none") {
        S.tasks.push(A.newTask(Object.assign(clone(task), { id: A.uid(), done: false, doneAt: null, doneAtMs: null, status: "todo", due: A.addDaysStr(task.due || A.todayStr(), task.recurrence === "daily" ? 1 : 7) })));
        recurred = " Next occurrence: " + A.fmtDate(task.due || A.todayStr()) + ".";
      }
      A.save();
      renderTaskList();
      A.toast(task.done ? "Done - one less thing." + recurred : "Back on the list. No problem.");
    }
    else if (act === "status") {
      const task = S.tasks.find((x) => x.id === id);
      if (!task) return;
      task.status = task.status === "doing" ? "todo" : "doing";
      A.save();
      renderTaskList();
    }
    else if (act === "move") {
      const task = S.tasks.find((x) => x.id === id);
      if (!task) return;
      const order = ["todo", "doing", "done"];
      const cur = order.indexOf(task.status || (task.done ? "done" : "todo"));
      const next = order[Math.min(2, Math.max(0, cur + Number(b.dataset.dir)))];
      task.status = next;
      task.done = next === "done";
      task.doneAt = task.done ? A.todayStr() : null;
      task.doneAtMs = task.done ? Date.now() : null;
      A.save();
      renderTaskList();
    }
    else if (act === "edit") {
      const task = S.tasks.find((x) => x.id === id);
      if (task) { A.$("task-form-slot").innerHTML = taskForm(task); window.scrollTo(0, 0); }
    }
    else if (act === "del") {
      A.deleteWithUndo("task", id, () => { S.tasks = S.tasks.filter((x) => x.id !== id); }, "Task");
      renderTaskList();
    }
    else if (act === "focus-task") {
      const task = S.tasks.find((x) => x.id === id);
      if (task) {
        S.focusTaskId = id;
        A.save();
        A.toast("Focus will link to: " + task.title);
        A.nav("focus");
      }
    }
    else if (act === "sub") {
      const task = S.tasks.find((x) => x.id === id);
      const sub = task && (task.subtasks || []).find((s) => s.id === b.dataset.sid);
      if (sub) { sub.done = !sub.done; A.save(); renderTaskList(); }
    }
    else if (act === "sub-add") {
      subtaskDraft.push({ id: A.uid(), title: "", done: false });
      A.$("sub-list").innerHTML = subtasksHtml();
      const inputs = A.$("sub-list").querySelectorAll("input");
      if (inputs.length) inputs[inputs.length - 1].focus();
    }
    else if (act === "sub-del") {
      subtaskDraft.splice(Number(b.dataset.i), 1);
      A.$("sub-list").innerHTML = subtasksHtml();
    }
  });

  document.addEventListener("input", (e) => {
    if (e.target.id === "task-search") { taskFilter.q = e.target.value; renderTaskList(); }
  });
  document.addEventListener("change", (e) => {
    if (e.target.id === "task-cat") { taskFilter.cat = e.target.value; renderTaskList(); }
    if (e.target.id === "task-sort") { taskFilter.sort = e.target.value; renderTaskList(); }
  });
  document.addEventListener("submit", (e) => {
    if (e.target.id !== "task-form") return;
    e.preventDefault();
    const editId = e.target.dataset.edit;
    [...A.$("sub-list").querySelectorAll("input[data-sub-i]")].forEach((inp) => {
      const i = Number(inp.dataset.subI);
      if (subtaskDraft[i]) subtaskDraft[i].title = inp.value.trim();
    });
    const data = {
      title: A.$("tf-title").value.trim(),
      desc: A.$("tf-desc").value.trim(),
      category: A.$("tf-cat").value,
      priority: A.$("tf-pri").value,
      estimate: A.$("tf-est").value ? parseInt(A.$("tf-est").value, 10) : null,
      due: A.$("tf-due").value || null,
      startTime: A.$("tf-start").value || null,
      endTime: A.$("tf-end").value || null,
      tags: A.$("tf-tags").value.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 8),
      recurrence: A.$("tf-rec").value,
      projectId: A.$("tf-proj").value || null,
      subtasks: subtaskDraft.filter((s) => s.title),
    };
    if (!data.title) return;
    if (editId) {
      const task = A.state.tasks.find((x) => x.id === editId);
      if (task) Object.assign(task, data);
      A.toast("Task updated.");
    } else {
      A.state.tasks.push(A.newTask(data));
      A.toast("Task added.");
    }
    A.save();
    A.$("task-form-slot").innerHTML = "";
    renderTaskList();
  });
})();
