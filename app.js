// app.js — core: state (v3, migrated losslessly from v2), router, sidebar,
// command palette, notifications, toast (with undo), boot.

window.App = (function () {
  const STORAGE_KEY = "tg-data-v3";
  const LEGACY_KEY = "tg-data-v2";

  const CATEGORIES = {
    school:     { label: "School",           icon: ICONS.school,     chip: "chip-school" },
    basketball: { label: "Basketball",       icon: ICONS.basketball, chip: "chip-basketball" },
    music:      { label: "Music",            icon: ICONS.music,      chip: "chip-music" },
    coding:     { label: "Coding & Science", icon: ICONS.coding,     chip: "chip-coding" },
    mandarin:   { label: "Mandarin",         icon: ICONS.mandarin,   chip: "chip-mandarin" },
    personal:   { label: "Personal",         icon: ICONS.personal,   chip: "chip-personal" },
    other:      { label: "Other",            icon: ICONS.other,      chip: "chip-other" },
  };

  const DEFAULTS = {
    version: 3,
    profile: { name: "", timezone: "Asia/Jakarta", firstRun: null },
    prefs: {
      theme: "dark",
      focusMinutes: 25, breakMinutes: 5, longBreakMinutes: 15, longBreakEvery: 4,
      workStart: "08:00", workEnd: "21:00",
      quietStart: "22:00", quietEnd: "07:00", quietEnabled: true,
      sidebarCollapsed: false, homeWidgets: null,
      timeFormat: "24", weekStart: 1,
      browserNotifications: false,
    },
    tasks: [],        // {id,title,desc,category,priority,status,estimate,due,startTime,endTime,tags,subtasks,projectId,recurrence,done,doneAt,createdAt}
    events: [],       // {id,title,date,start,end,category,kind,taskId,createdAt}
    routines: [],     // {id,title,category,days:[0-6],time,history:{},createdAt}
    projects: [],     // {id,name,desc,color,status,deadline,milestones:[{id,title,done}],createdAt}
    goals: [],        // legacy+kept: {id,title,category,target,progress,weekKey}
    grades: [],       // {id,subject,goal,items:[{id,name,score,max,weight}]}
    focusSessions: [],// {id,mode,taskId,startIso,endIso,minutes}
    reviews: [],      // {id,weekKey,notes,stats,createdAt}
    notifications: [],// {id,message,type,refId,date,read}
    chat: [],         // {role,content,ts}
    checkins: [],     // preserved from v2
    notes: "",
    focusCurrent: null,
  };

  // ---------- helpers ----------
  const $ = (id) => document.getElementById(id);
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  function todayStr(d) {
    const dt = d ? new Date(d) : new Date();
    return dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0") + "-" + String(dt.getDate()).padStart(2, "0");
  }
  function addDaysStr(dateStr, n) {
    const [y, m, d] = dateStr.split("-").map(Number);
    const dt = new Date(y, m - 1, d + n);
    return dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0") + "-" + String(dt.getDate()).padStart(2, "0");
  }
  function weekKey(dateStr) {
    const [y, m, d] = dateStr.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    const day = (dt.getDay() + 6) % 7;
    return addDaysStr(dateStr, -day);
  }
  const fmtDate = (dateStr) => {
    if (!dateStr) return "";
    const [y, m, d] = dateStr.split("-");
    return state && state.prefs && state.prefs.timeFormat === "12"
      ? `${Number(m)}/${Number(d)}/${y.slice(2)}`
      : `${d}/${m}/${y.slice(2)}`;
  };
  function fmtTime(hhmm) {
    if (!hhmm) return "";
    const [h, m] = hhmm.split(":").map(Number);
    if (state.prefs.timeFormat === "12") {
      const ap = h >= 12 ? "PM" : "AM";
      return ((h % 12) || 12) + ":" + String(m).padStart(2, "0") + " " + ap;
    }
    return hhmm;
  }
  function catOf(key) { return CATEGORIES[key] || CATEGORIES.other; }
  function catIcon(key, size) {
    const c = catOf(key);
    return '<span class="cat-ico ' + c.chip + '">' + c.icon(size) + "</span>";
  }
  const dueLabel = (task) => {
    const t = todayStr();
    if (!task.due) return "";
    if (task.due === t) return "Today";
    if (task.due === addDaysStr(t, 1)) return "Tomorrow";
    if (task.due < t) return "Overdue";
    return fmtDate(task.due);
  };
  const PRIORITY_RANK = { high: 0, medium: 1, low: 2 };
  function taskRank(t) {
    const r = PRIORITY_RANK[t.priority || "medium"];
    const overdue = t.due && t.due < todayStr() && !t.done ? 0 : t.due === todayStr() && !t.done ? 1 : t.due ? 2 : 3;
    return overdue * 10 + r;
  }

  // ---------- state ----------
  let state = load();
  const views = {};
  let currentView = "home";
  let lastDeleted = null;

  function migrateV2(v2) {
    const s = clone(DEFAULTS);
    s.tasks = (v2.tasks || []).map((t) => ({
      id: t.id, title: t.title, desc: "", category: t.category || "other",
      priority: "medium", status: t.done ? "done" : "todo",
      estimate: t.estimate || null, due: t.due || null, startTime: null, endTime: null,
      tags: [], subtasks: [], projectId: null, recurrence: "none",
      done: !!t.done, doneAt: t.doneAt || null, createdAt: t.createdAt || Date.now(),
    }));
    s.goals = v2.goals || [];
    s.checkins = v2.checkins || [];
    s.notes = v2.notes || "";
    if (v2.prefs) s.prefs = { ...s.prefs, ...v2.prefs, browserNotifications: false };
    return s;
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_KEY);
      if (!raw) { const s = clone(DEFAULTS); s.profile.firstRun = todayStr(); return s; }
      const parsed = JSON.parse(raw);
      if (parsed.version === 3) {
        const s = { ...clone(DEFAULTS), ...parsed };
        s.prefs = { ...clone(DEFAULTS.prefs), ...(parsed.prefs || {}) };
        s.profile = { ...clone(DEFAULTS.profile), ...(parsed.profile || {}) };
        return s;
      }
      return migrateV2(parsed);
    } catch (e) {
      const s = clone(DEFAULTS);
      s.profile.firstRun = todayStr();
      return s;
    }
  }

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
    catch (e) { toast("Couldn't save - storage may be full or blocked."); }
    updateBadges();
  }

  // ---------- toast (with optional undo action) ----------
  let toastTimer = null;
  let toastAction = null;
  function toast(msg, opts) {
    const el = $("toast");
    toastAction = opts && opts.action ? opts.action : null;
    el.innerHTML = esc(msg) + (toastAction ? ' <button class="toast-btn" id="toast-act">' + esc(opts.label || "Undo") + "</button>" : "");
    el.hidden = false;
    if (toastAction) $("toast-act").addEventListener("click", () => { const a = toastAction; toastAction = null; el.hidden = true; a(); });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; toastAction = null; }, opts && opts.action ? 6000 : 2500);
  }

  // ---------- notifications ----------
  function pushNotification(message, type, refId) {
    const id = (refId || uid()) + ":" + todayStr() + ":" + type;
    if (state.notifications.some((n) => n.id === id)) return;
    state.notifications.unshift({ id, message, type, refId: refId || null, date: new Date().toISOString(), read: false });
    if (state.notifications.length > 100) state.notifications = state.notifications.slice(0, 100);
    save();
    maybeBrowserNotify(message);
  }
  function maybeBrowserNotify(message) {
    if (!state.prefs.browserNotifications) return;
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    if (inQuietHours()) return;
    try { new Notification("Time & Growth", { body: message }); } catch (e) {}
  }
  function inQuietHours() {
    if (!state.prefs.quietEnabled) return false;
    const now = new Date();
    const cur = String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");
    const [qs, qe] = [state.prefs.quietStart, state.prefs.quietEnd];
    return qs <= qe ? (cur >= qs && cur <= qe) : (cur >= qs || cur <= qe);
  }
  function scanReminders() {
    const t = todayStr();
    const now = new Date();
      state.tasks.forEach((task) => {
        if (task.done || !task.due) return;
        const dueSoon = task.due === t || task.due === addDaysStr(t, 1);
        if (dueSoon) pushNotification('Task "' + task.title + '" is ' + (task.due === t ? "due today" : "due tomorrow") + ".", "task-reminder", task.id);
      });
      // tasks with a start time today: ping at the minute they start (once)
      state.tasks.forEach((task) => {
        if (task.done || task.due !== t || !task.startTime) return;
        const key = "tg-notified-" + task.id + "-" + t;
        if (localStorage.getItem(key)) return;
        const [h, m] = task.startTime.split(":").map(Number);
        const nowMin = now.getHours() * 60 + now.getMinutes();
        const startMin = h * 60 + m;
        if (nowMin >= startMin && nowMin - startMin <= 1) {
          localStorage.setItem(key, "1");
          pushNotification('"' + task.title + '" starts now (' + fmtTime(task.startTime) + ").", "task-start", task.id);
        }
      });
    state.events.forEach((ev) => {
      if (ev.date !== t || !ev.start) return;
      const [h, m] = ev.start.split(":").map(Number);
      const evMin = h * 60 + m;
      const nowMin = now.getHours() * 60 + now.getMinutes();
      if (evMin - nowMin <= 60 && evMin - nowMin >= 0) pushNotification('"' + ev.title + '" starts at ' + fmtTime(ev.start) + ".", "event-reminder", ev.id);
    });
  }

  // ---------- router ----------
  function register(id, def) { views[id] = def; }

  function nav(id) {
    if (!views[id]) return;
    currentView = id;
    const root = $("view-root");
    root.innerHTML = "";
    views[id].render(root);
    document.querySelectorAll("#sidebar .nav-item").forEach((b) => {
      b.classList.toggle("active", b.dataset.view === id);
    });
    location.hash = "#/" + id;
    window.scrollTo(0, 0);
    root.classList.remove("view-fade");
    void root.offsetWidth;
    root.classList.add("view-fade");
  }

  function updateBadges() {
    const open = state.tasks.filter((t) => !t.done);
    const overdue = open.filter((t) => t.due && t.due < todayStr()).length;
    const unread = state.notifications.filter((n) => !n.read).length;
    const set = (id, n, danger) => {
      const el = document.querySelector('[data-badge="' + id + '"]');
      if (!el) return;
      el.textContent = n || "";
      el.classList.toggle("show", !!n);
      el.classList.toggle("danger", !!danger);
    };
    set("tasks", open.length);
    set("tasks-overdue", overdue, true);
    set("bell", unread, true);
    set("focus", state.focusCurrent ? "LIVE" : "");
  }

  // ---------- command palette ----------
  let paletteOpen = false;
  function openPalette() {
    if (paletteOpen) return;
    paletteOpen = true;
    const p = $("palette");
    p.hidden = false;
    const input = $("palette-input");
    input.value = "";
    renderPalette("");
    input.focus();
  }
  function closePalette() {
    paletteOpen = false;
    $("palette").hidden = true;
  }
  function renderPalette(q) {
    const list = $("palette-list");
    const items = [];
    Object.entries(views).forEach(([id, v]) => {
      if (v.title.toLowerCase().includes(q.toLowerCase())) items.push({ icon: v.icon(16), label: "Go to " + v.title, fn: () => nav(id) });
    });
    if (q.trim()) {
      const parsed = parseQuickAdd(q.trim());
      const bits = [];
      if (parsed.due) bits.push(fmtDate(parsed.due));
      if (parsed.startTime) bits.push(fmtTime(parsed.startTime));
      if (parsed.estimate) bits.push("~" + parsed.estimate + " min");
      items.unshift({ icon: ICONS.plus(16), label: 'Add task "' + parsed.title + '"' + (bits.length ? " - " + bits.join(", ") : ""), fn: () => {
        state.tasks.push(newTask(parsed));
        save();
        toast("Task added" + (bits.length ? ": " + bits.join(", ") : "") + ".");
        if (currentView === "tasks") nav("tasks");
      } });
    }
    items.push({ icon: ICONS.focus(16), label: "Start focus session", fn: () => { nav("focus"); } });
    items.push({ icon: ICONS.spark(16), label: "Ask the assistant", fn: () => { nav("assistant"); } });
    list.innerHTML = items.slice(0, 8).map((it, i) =>
      '<button class="palette-item" data-pi="' + i + '">' + it.icon + " " + esc(it.label) + "</button>"
    ).join("");
    list.onclick = (e) => {
      const b = e.target.closest("[data-pi]");
      if (b) { closePalette(); items[Number(b.dataset.pi)].fn(); }
    };
  }

  // Parses a plain sentence into task fields: "math homework tomorrow 4pm ~45m"
  // -> { title: "math homework", due: <tomorrow>, startTime: "16:00", estimate: 45 }.
  // Deterministic and offline - no AI involved.
  function parseQuickAdd(q) {
    let title = q, due = null, startTime = null, estimate = null;
    const tm = title.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i) || title.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
    if (tm) {
      let h = parseInt(tm[1], 10);
      const m = tm[2] ? parseInt(tm[2], 10) : 0;
      const ap = tm[3] ? tm[3].toLowerCase() : null;
      if (ap === "pm" && h < 12) h += 12;
      if (ap === "am" && h === 12) h = 0;
      if (h >= 0 && h < 24) startTime = String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0");
      title = title.replace(tm[0], "");
    }
    const em = title.match(/~?\s*(\d+(?:\.\d+)?)\s*(min|mins|minutes|m|hr|hrs|hours?|h)\b/i);
    if (em) {
      const v = parseFloat(em[1]);
      const unit = em[2].toLowerCase();
      estimate = Math.round(unit[0] === "h" ? v * 60 : v);
      title = title.replace(em[0], "");
    }
    const days = { sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 };
    const dm = title.match(/\b(today|tomorrow|sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i);
    if (dm) {
      const w = dm[1].toLowerCase();
      const t = todayStr();
      if (w === "today") due = t;
      else if (w === "tomorrow") due = addDaysStr(t, 1);
      else {
        let diff = (days[w] - new Date(t + "T00:00").getDay() + 7) % 7;
        if (diff === 0) diff = 7;
        due = addDaysStr(t, diff);
      }
      title = title.replace(dm[0], "");
    }
    return { title: title.replace(/\s{2,}/g, " ").replace(/\s+([,.!?])/g, "$1").trim() || q.trim(), due, startTime, estimate };
  }

  // ---------- newTask factory ----------
  function newTask(over) {
    return Object.assign({
      id: uid(), title: "", desc: "", category: "other", priority: "medium", status: "todo",
      estimate: null, due: null, startTime: null, endTime: null, tags: [], subtasks: [],
      projectId: null, recurrence: "none", done: false, doneAt: null, createdAt: Date.now(),
    }, over || {});
  }

  // ---------- boot ----------
  function boot() {
    document.documentElement.classList.toggle("dark", state.prefs.theme !== "light");
    $("theme-toggle").innerHTML = document.documentElement.classList.contains("dark") ? ICONS.sun() : ICONS.moon();
    document.body.classList.toggle("sidebar-collapsed", !!state.prefs.sidebarCollapsed);

    $("theme-toggle").addEventListener("click", () => {
      const dark = document.documentElement.classList.toggle("dark");
      state.prefs.theme = dark ? "dark" : "light";
      $("theme-toggle").innerHTML = dark ? ICONS.sun() : ICONS.moon();
      save();
    });
    $("menu-btn").addEventListener("click", () => {
      document.body.classList.toggle("sidebar-open"); // mobile drawer
    });
    $("collapse-btn").addEventListener("click", () => {
      state.prefs.sidebarCollapsed = document.body.classList.toggle("sidebar-collapsed");
      save();
    });
    $("palette-btn").addEventListener("click", openPalette);
    $("palette-input").addEventListener("input", (e) => renderPalette(e.target.value));
    $("palette-close").addEventListener("click", closePalette);
    $("palette").addEventListener("click", (e) => { if (e.target.id === "palette") closePalette(); });
    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); paletteOpen ? closePalette() : openPalette(); }
      if (e.key === "Escape") closePalette();
    });

    $("bell-btn").addEventListener("click", () => {
      const panel = $("notif-panel");
      panel.hidden = !panel.hidden;
      if (!panel.hidden) {
        renderNotifPanel();
        state.notifications.forEach((n) => (n.read = true));
        save();
      }
    });
    document.addEventListener("click", (e) => {
      const panel = $("notif-panel");
      if (!panel.hidden && !panel.contains(e.target) && e.target.closest("#bell-btn") === null) panel.hidden = true;
    });

    $("sidebar").addEventListener("click", (e) => {
      const b = e.target.closest("[data-view]");
      if (b) {
        nav(b.dataset.view);
        document.body.classList.remove("sidebar-open");
      }
    });

    window.addEventListener("hashchange", () => {
      const id = (location.hash || "").replace("#/", "");
      if (views[id] && id !== currentView) nav(id);
    });

    if ("Notification" in window && Notification.permission === "default" && !state.prefs.browserNotifications) {
      // asked lazily from Settings / Focus, never on load
    }

    scanReminders();
    setInterval(scanReminders, 60000);
    setInterval(() => { if (currentView === "home") nav("home"); }, 60000); // clock refresh

    nav((location.hash || "").replace("#/", "") || "home");
  }

  function renderNotifPanel() {
    const list = $("notif-list");
    if (!state.notifications.length) {
      list.innerHTML = '<p class="notif-empty">Nothing here yet. Reminders about your tasks and events will show up.</p>';
      return;
    }
    list.innerHTML = state.notifications.slice(0, 30).map((n) =>
      '<div class="notif-item' + (n.read ? "" : " unread") + '">' +
        '<div class="notif-msg">' + esc(n.message) + "</div>" +
        '<div class="notif-date">' + new Date(n.date).toLocaleString() + "</div>" +
      "</div>"
    ).join("");
  }

  function deleteWithUndo(kind, id, remove, restoreLabel) {
    let item = null;
      if (kind === "task") item = state.tasks.find((t) => t.id === id);
      else if (kind === "event") item = state.events.find((t) => t.id === id);
      else if (kind === "routine") item = state.routines.find((t) => t.id === id);
      else if (kind === "project") item = state.projects.find((t) => t.id === id);
      else if (kind === "goal") item = state.goals.find((t) => t.id === id);
      else if (kind === "grade") item = (state.grades || []).find((t) => t.id === id);
    if (!item) return;
    remove();
    save();
    lastDeleted = { kind, item };
    toast(restoreLabel + " deleted.", {
      label: "Undo",
      action: () => {
        if (kind === "task") state.tasks.push(lastDeleted.item);
        else if (kind === "event") state.events.push(lastDeleted.item);
        else if (kind === "routine") state.routines.push(lastDeleted.item);
        else if (kind === "project") state.projects.push(lastDeleted.item);
        else if (kind === "goal") state.goals.push(lastDeleted.item);
        else if (kind === "grade") (state.grades = state.grades || []).push(lastDeleted.item);
        lastDeleted = null;
        save();
        nav(currentView);
      },
    });
  }

  window.addEventListener("DOMContentLoaded", boot);

  // clock in topbar
  setInterval(() => {
    const el = $("clock");
    if (!el) return;
    try {
      el.textContent = new Intl.DateTimeFormat("en-GB", {
        hour: "2-digit", minute: "2-digit",
        timeZone: state.profile.timezone || "Asia/Jakarta",
      }).format(new Date());
    } catch (e) { el.textContent = ""; }
  }, 1000);

  return {
    get state() { return state; },
    set state(v) { state = v; },
    save, $, esc, uid, clone,
    todayStr, addDaysStr, weekKey, fmtDate, fmtTime,
    catOf, catIcon, dueLabel, taskRank, newTask,
    toast, nav, register, updateBadges,
    openPalette, closePalette,
    pushNotification, deleteWithUndo, inQuietHours,
    viewsRef: () => views,
    get currentView() { return currentView; },
  };
})();
