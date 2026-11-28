// settings-profile.js — Settings (theme, timezone, formats, hours, export/import) + Profile

(function () {
  const A = window.App;

  const TIMEZONES = ["Asia/Jakarta", "Asia/Singapore", "Asia/Shanghai", "Asia/Tokyo", "Asia/Dubai", "Europe/London", "Europe/Berlin", "Europe/Moscow", "America/New_York", "America/Chicago", "America/Los_Angeles", "Australia/Sydney", "UTC"];

  // Accent presets: base hues + translucent soft variants for the tints.
  const ACCENTS = {
    default: null,
    teal:   { blue: "#14b8a6", purple: "#0ea5a0", blueSoft: "#14b8a63d", purpleSoft: "#0ea5a03d" },
    ocean:  { blue: "#3b82f6", purple: "#22d3ee", blueSoft: "#3b82f63d", purpleSoft: "#22d3ee3d" },
    rose:   { blue: "#ff5c8a", purple: "#b47bff", blueSoft: "#ff5c8a3d", purpleSoft: "#b47bff3d" },
    sunset: { blue: "#ff7a45", purple: "#ff3d81", blueSoft: "#ff7a453d", purpleSoft: "#ff3d813d" },
  };
  window.Accents = {
    apply() {
      const a = ACCENTS[A.state.prefs.accent] || null;
      const s = document.documentElement.style;
      if (!a) { ["--blue", "--purple", "--blue-soft", "--purple-soft"].forEach((v) => s.removeProperty(v)); return; }
      s.setProperty("--blue", a.blue);
      s.setProperty("--purple", a.purple);
      s.setProperty("--blue-soft", a.blueSoft);
      s.setProperty("--purple-soft", a.purpleSoft);
    },
  };

  A.register("settings", {
    title: "Settings",
    icon: ICONS.settings,
    group: "preferences",
    render(root) {
      const p = A.state.prefs;
      root.innerHTML = '<div class="view-head"><h1 class="view-title">Settings</h1></div>' +
        '<div class="grid2">' +
        '<div class="card"><h2 class="sec-title">Appearance</h2>' +
        '<div class="set-row"><span>Theme</span><div class="seg">' +
        '<button class="seg-btn' + (p.theme === "dark" ? " on" : "") + '" data-action="set-theme" data-v="dark">Dark</button>' +
        '<button class="seg-btn' + (p.theme === "light" ? " on" : "") + '" data-action="set-theme" data-v="light">Light</button></div></div>' +
        '<div class="set-row"><span>Sidebar</span><button class="mini-btn" data-action="set-sidebar">' + (p.sidebarCollapsed ? "Expanded" : "Collapsible - click to collapse") + "</button></div>" +
        '<div class="set-row"><span>Accent color</span><div class="accent-row">' +
        Object.keys(ACCENTS).map((k) => {
          const a = ACCENTS[k];
          const bg = a ? "background:linear-gradient(135deg," + a.blue + "," + a.purple + ")" : "background:linear-gradient(135deg,#3b6cff,#a855f7)";
          return '<button class="accent-dot' + ((p.accent || "default") === k ? " on" : "") + '" data-action="set-accent" data-v="' + k + '" style="' + bg + '" aria-label="Accent: ' + k + '" title="' + k + '"></button>';
        }).join("") + "</div></div>" +
        "</div>" +
        '<div class="card"><h2 class="sec-title">Time</h2>' +
        '<div class="set-row"><label for="set-tz">Timezone (display only; stored times never shift)</label></div>' +
        '<select id="set-tz" class="form-input">' + TIMEZONES.map((z) => '<option value="' + z + '"' + (A.state.profile.timezone === z ? " selected" : "") + ">" + z + "</option>").join("") + "</select>" +
        '<div class="set-row"><span>Time format</span><div class="seg">' +
        '<button class="seg-btn' + (p.timeFormat === "24" ? " on" : "") + '" data-action="set-tf" data-v="24">24h</button>' +
        '<button class="seg-btn' + (p.timeFormat === "12" ? " on" : "") + '" data-action="set-tf" data-v="12">12h</button></div></div>' +
        '<div class="set-row"><label for="set-ws">Working hours</label></div>' +
        '<div class="field-row"><input id="set-ws" type="time" class="form-input slim" value="' + p.workStart + '" aria-label="Work start"><input id="set-we" type="time" class="form-input slim" value="' + p.workEnd + '" aria-label="Work end"></div>' +
        "</div>" +
        '<div class="card"><h2 class="sec-title">Focus defaults</h2>' +
        '<div class="field-row">' +
        '<div class="field"><label for="set-fm">Focus min</label><input id="set-fm" type="number" min="5" max="120" value="' + p.focusMinutes + '"></div>' +
        '<div class="field"><label for="set-br">Break min</label><input id="set-br" type="number" min="1" max="30" value="' + p.breakMinutes + '"></div>' +
        '<div class="field"><label for="set-lb">Long break min</label><input id="set-lb" type="number" min="5" max="60" value="' + p.longBreakMinutes + '"></div>' +
        '<div class="field"><label for="set-lbe">Long break every</label><input id="set-lbe" type="number" min="2" max="8" value="' + p.longBreakEvery + '"></div></div></div>' +
        '<div class="card"><h2 class="sec-title">Notifications</h2>' +
        '<div class="set-row"><span>Browser notifications</span><button class="mini-btn" data-action="set-notif">' + (p.browserNotifications ? "Enabled" : ("Notification" in window ? "Enable" : "Unsupported")) + "</button></div>" +
        '<div class="set-row"><span>Quiet hours</span><button class="mini-btn" data-action="set-quiet">' + (p.quietEnabled ? "On " + p.quietStart + "-" + p.quietEnd : "Off") + "</button></div>" +
        '<div class="field-row"><input id="set-qs" type="time" class="form-input slim" value="' + p.quietStart + '" aria-label="Quiet start"><input id="set-qe" type="time" class="form-input slim" value="' + p.quietEnd + '" aria-label="Quiet end"></div>' +
        "</div>" +
        '<div class="card"><h2 class="sec-title">Your data</h2>' +
        '<p class="muted">Everything lives in this browser only. Export creates a backup file; import restores it.</p>' +
        '<div class="form-actions"><button class="btn btn-ghost" data-action="set-export">' + ICONS.download(13) + ' Export</button>' +
        '<label class="btn btn-ghost file-btn">' + ICONS.upload(13) + ' Import<input type="file" id="set-import" accept="application/json" hidden></label>' +
        '<button class="btn btn-ghost danger" data-action="set-clear">' + ICONS.trash(13) + " Erase all</button></div>" +
        '<p class="muted tiny" id="set-status"></p></div>' +
        "</div>" +
        (window.Sync ? window.Sync.card() : "");
    },
  });

  function downloadExport() {
    const blob = new Blob([JSON.stringify(A.state, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "time-and-growth-backup-" + A.todayStr() + ".json";
    a.click();
    URL.revokeObjectURL(a.href);
    A.toast("Backup downloaded.");
  }

  document.addEventListener("click", (e) => {
    const b = e.target.closest('[data-action="set-theme"],[data-action="set-tf"],[data-action="set-sidebar"],[data-action="set-notif"],[data-action="set-quiet"],[data-action="set-export"],[data-action="set-clear"],[data-action="set-accent"]');
    if (!b) return;
    const act = b.dataset.action;
    const p = A.state.prefs;
    if (act === "set-theme") {
      p.theme = b.dataset.v;
      document.documentElement.classList.toggle("dark", p.theme === "dark");
      A.$("theme-toggle").innerHTML = p.theme === "dark" ? ICONS.sun() : ICONS.moon();
      A.save(); A.nav("settings");
    }
    else if (act === "set-accent") {
      p.accent = b.dataset.v;
      if (window.Accents) window.Accents.apply();
      A.save(); A.nav("settings");
    }
    else if (act === "set-tf") { p.timeFormat = b.dataset.v; A.save(); A.nav("settings"); }
    else if (act === "set-sidebar") { p.sidebarCollapsed = document.body.classList.toggle("sidebar-collapsed"); A.save(); A.nav("settings"); }
    else if (act === "set-notif") {
      if (!("Notification" in window)) { A.toast("This browser does not support notifications."); return; }
      Notification.requestPermission().then((perm) => {
        p.browserNotifications = perm === "granted";
        A.save();
        A.toast(perm === "granted" ? "Browser notifications enabled." : perm === "denied" ? "Blocked by the browser - in-app reminders still work." : "Permission dismissed.");
        A.nav("settings");
      });
    }
    else if (act === "set-quiet") { p.quietEnabled = !p.quietEnabled; A.save(); A.nav("settings"); }
    else if (act === "set-export") downloadExport();
    else if (act === "set-clear") {
      if (b.dataset.confirm === "1") {
        localStorage.removeItem("tg-data-v3");
        localStorage.removeItem("tg-data-v2");
        location.hash = "";
        location.reload();
      } else {
        b.dataset.confirm = "1";
        b.textContent = "Really erase everything?";
        setTimeout(() => { if (A.$("set-status")) { b.dataset.confirm = ""; b.innerHTML = ICONS.trash(13) + " Erase all"; } }, 4000);
      }
    }
  });

  document.addEventListener("change", (e) => {
    const p = A.state.prefs;
    if (e.target.id === "set-tz") { A.state.profile.timezone = e.target.value; A.save(); A.toast("Timezone set to " + e.target.value + ". Stored times were not changed."); }
    else if (e.target.id === "set-ws") { p.workStart = e.target.value || "08:00"; A.save(); }
    else if (e.target.id === "set-we") { p.workEnd = e.target.value || "21:00"; A.save(); }
    else if (e.target.id === "set-qs") { p.quietStart = e.target.value || "22:00"; A.save(); }
    else if (e.target.id === "set-qe") { p.quietEnd = e.target.value || "07:00"; A.save(); }
    else if (e.target.id === "set-fm") { p.focusMinutes = Math.min(120, Math.max(5, parseInt(e.target.value, 10) || 25)); A.save(); }
    else if (e.target.id === "set-br") { p.breakMinutes = Math.min(30, Math.max(1, parseInt(e.target.value, 10) || 5)); A.save(); }
    else if (e.target.id === "set-lb") { p.longBreakMinutes = Math.min(60, Math.max(5, parseInt(e.target.value, 10) || 15)); A.save(); }
    else if (e.target.id === "set-lbe") { p.longBreakEvery = Math.min(8, Math.max(2, parseInt(e.target.value, 10) || 4)); A.save(); }
    else if (e.target.id === "set-import") {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          if (!parsed || !Array.isArray(parsed.tasks)) throw new Error("Not a Time & Growth backup");
          localStorage.setItem("tg-data-v3", JSON.stringify(parsed.version === 3 ? parsed : parsed));
          A.toast("Backup loaded. Reloading...");
          setTimeout(() => location.reload(), 800);
        } catch (err) {
          A.toast("Import failed: " + err.message);
        }
      };
      reader.readAsText(file);
    }
  });

  // ============ PROFILE ============
  A.register("profile", {
    title: "Profile",
    icon: ICONS.profile,
    group: "preferences",
    render(root) {
      const p = A.state.profile;
      const initials = (p.name || "You").split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
      const totalDone = A.state.tasks.filter((x) => x.done).length;
      const focusAll = A.state.focusSessions.reduce((a, s) => a + (s.minutes || 0), 0);
      root.innerHTML = '<div class="view-head"><h1 class="view-title">Profile</h1></div>' +
        '<div class="card profile-card"><div class="avatar">' + A.esc(initials) + "</div>" +
        '<div class="field grow"><label for="pr-name">Your name (used in the greeting)</label><input id="pr-name" type="text" maxlength="40" value="' + A.esc(p.name || "") + '" placeholder="Your name"></div></div>' +
        '<div class="grid2">' +
        '<div class="card"><h2 class="sec-title">Journey so far</h2><ul class="insights">' +
        "<li>Using Time &amp; Growth since <strong>" + (p.firstRun ? A.fmtDate(p.firstRun) : "today") + "</strong></li>" +
        "<li><strong>" + totalDone + "</strong> tasks completed</li>" +
        "<li><strong>" + focusAll + " min</strong> of logged focus time</li>" +
        "<li><strong>" + A.state.routines.length + "</strong> routines, <strong>" + A.state.projects.length + "</strong> projects</li>" +
        "</ul><p class=\"muted tiny\">Rest, hobbies, and people count as a life well planned too.</p></div>" +
        '<div class="card"><h2 class="sec-title">Privacy</h2>' +
        "<p class=\"muted\">All data stays in this browser's storage. No accounts, no servers you do not control, no tracking, no third parties. The assistant runs entirely offline on your own numbers.</p></div></div>";
    },
  });

  document.addEventListener("change", (e) => {
    if (e.target.id === "pr-name") {
      A.state.profile.name = e.target.value.trim();
      A.save();
      A.toast("Saved. The greeting on Home now uses your name.");
    }
  });
})();
