// sync.js — cross-device sync through the laptop's sync server, paired by key.
// Rules: the key is the credential; auto mode pulls on load and pushes after saves;
// manual Push/Pull always confirm before replacing anything.

(function () {
  const A = window.App;
  const PULL_ECHO_GUARD = 1500;
  let lastPullAt = 0;
  let pushTimer = null;

  function apiUrl(path) {
    const base = (A.state.prefs.syncUrl || "").trim().replace(/\/+$/, "");
    return (base || "") + path;
  }

  async function apiGet(key) {
    const res = await fetch(apiUrl("/api/sync?key=" + encodeURIComponent(key)), { cache: "no-store" });
    if (res.status === 404) return { empty: true };
    if (!res.ok) throw new Error("Server said " + res.status);
    return res.json();
  }

  async function apiPost(key, payload) {
    const res = await fetch(apiUrl("/api/sync?key=" + encodeURIComponent(key)), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      throw new Error(j.error || "Server said " + res.status);
    }
    return res.json();
  }

  function stamp() {
    A.state._updatedAt = Date.now();
  }

  // wrap App.save so every change schedules a push when auto-sync is on
  const origSave = A.save.bind(A);
  A.save = function (...args) {
    stamp();
    const r = origSave(...args);
    if (A.state.prefs.syncAuto && A.state.prefs.syncKey && Date.now() - lastPullAt > PULL_ECHO_GUARD) {
      clearTimeout(pushTimer);
      pushTimer = setTimeout(() => { push(true); }, 1500);
    }
    return r;
  };

  function status(msg, isError) {
    const el = A.$("sync-status");
    if (el) {
      el.textContent = msg;
      el.style.color = isError ? "var(--red)" : "var(--muted)";
    }
    console.log("[sync] " + msg);
  }

  async function push(silent) {
    const key = A.state.prefs.syncKey;
    if (!key) { if (!silent) status("Set a sync key first.", true); return; }
    try {
      stamp();
      await apiPost(key, A.state);
      status(silent ? "Synced (push) " + new Date().toLocaleTimeString() : "Pushed to the server.");
    } catch (e) {
      status("Push failed: " + e.message, true);
    }
  }

  async function pull(silent, auto) {
    const key = A.state.prefs.syncKey;
    if (!key) { if (!silent) status("Set a sync key first.", true); return; }
    try {
      const remote = await apiGet(key);
      if (remote.empty) {
        if (!silent) {
          if (confirm("No data on the server for this key yet. Push this device's data to it?")) await push(true);
        }
        return;
      }
      const remoteAt = remote._updatedAt || 0;
      const localAt = A.state._updatedAt || 0;
      if (remoteAt > localAt) {
        const apply = auto || silent || confirm("The server has newer data than this device (" + new Date(remoteAt).toLocaleString() + ").\nReplace what is on this device with the server copy?");
        if (!apply) { status("Pull cancelled — local data kept."); return; }
        // apply remote, preserving device-only prefs? keep it simple: full replace + keep theme of this device
        const theme = A.state.prefs.theme;
        const sidebarCollapsed = A.state.prefs.sidebarCollapsed;
        A.state = remote;
        A.state.prefs.theme = theme;
        A.state.prefs.sidebarCollapsed = sidebarCollapsed;
        A.state._updatedAt = remoteAt;
        lastPullAt = Date.now();
        origSave();
        A.toast("Synced from server — " + (A.state.tasks ? A.state.tasks.length : 0) + " tasks.");
        if (A.currentView) A.nav(A.currentView);
      } else if (remoteAt < localAt && !silent) {
        if (confirm("This device has newer data than the server. Push it up?")) await push(true);
      } else {
        status(silent ? "Already up to date." : "Already up to date.");
      }
    } catch (e) {
      status("Pull failed: " + e.message, true);
    }
  }

  // -------- Settings card --------
  function card() {
    const p = A.state.prefs;
    const connected = !!p.syncKey;
    return '<div class="card"><h2 class="sec-title">Sync between devices</h2>' +
      '<p class="muted">Laptop server: <code>' + A.esc(p.syncUrl || "(same as this page)") + "</code>. The sync key is your credential — anyone with it can read and change your tasks. Keep it private.</p>" +
      '<div class="field-row">' +
      '<div class="field grow"><label for="sync-key">Sync key</label>' +
      '<input id="sync-key" type="text" class="form-input" maxlength="64" placeholder="e.g. sun-guitar-8f2k91" value="' + A.esc(p.syncKey || "") + '"></div>' +
      '<button class="mini-btn" data-action="sync-gen" style="margin-top:18px">Generate</button></div>' +
      '<div class="field-row"><div class="field grow"><label for="sync-url">Server address (leave empty when opening the site from the laptop itself)</label>' +
      '<input id="sync-url" type="text" class="form-input" placeholder="https://your-tunnel-url.trycloudflare.com" value="' + A.esc(p.syncUrl || "") + '"></div></div>' +
      '<div class="set-row"><span>Auto-sync (pull on open, push after every change)</span>' +
      '<button class="mini-btn' + (p.syncAuto ? " on-mini" : "") + '" data-action="sync-auto" aria-pressed="' + !!p.syncAuto + '">' + (p.syncAuto ? "On" : "Off") + "</button></div>" +
      '<div class="form-actions"><button class="btn btn-blue" data-action="sync-connect">Connect</button>' +
      '<button class="btn btn-ghost" data-action="sync-pull">Pull now</button>' +
      '<button class="btn btn-ghost" data-action="sync-push">Push now</button></div>' +
      '<p class="muted tiny" id="sync-status">' + (connected ? "Key set. Press Connect to test." : "No key yet.") + "</p></div>";
  }

  function genKey() {
    const words = ["sun", "moon", "guitar", "hoop", "bamboo", "river", "spark", "cedar", "comet", "pixel", "mango", "tiger"];
    const w = () => words[Math.floor(Math.random() * words.length)];
    return w() + "-" + w() + "-" + Math.random().toString(36).slice(2, 8);
  }

  document.addEventListener("click", async (e) => {
    const b = e.target.closest('[data-action="sync-connect"],[data-action="sync-pull"],[data-action="sync-push"],[data-action="sync-gen"],[data-action="sync-auto"]');
    if (!b) return;
    const act = b.dataset.action;
    if (act === "sync-gen") { A.$("sync-key").value = genKey(); return; }
    if (act === "sync-auto") {
      A.state.prefs.syncAuto = !A.state.prefs.syncAuto;
      A.save();
      A.toast("Auto-sync " + (A.state.prefs.syncAuto ? "on — pulls on open, pushes after changes." : "off."));
      A.nav("settings");
      return;
    }
    if (act === "sync-connect") {
      const key = (A.$("sync-key").value || "").trim();
      const url = (A.$("sync-url").value || "").trim();
      if (!/^[A-Za-z0-9-]{6,64}$/.test(key)) { status("Key must be 6-64 characters (letters, numbers, dashes).", true); return; }
      A.state.prefs.syncKey = key;
      A.state.prefs.syncUrl = url;
      A.save();
      try {
        const res = await fetch(apiUrl("/api/ping"));
        const j = await res.json();
        if (j.ok) { status("Connected to the server. Use Pull/Push, or turn on Auto-sync."); }
        else status("Ping odd — check the server.", true);
      } catch (err) {
        status("Could not reach the server: " + err.message + " — check the address and that the laptop server is running.", true);
      }
    }
    else if (act === "sync-pull") pull(false, false);
    else if (act === "sync-push") push(false);
  });

  document.addEventListener("change", (e) => {
    if (e.target.id === "sync-key") { A.state.prefs.syncKey = e.target.value.trim(); A.save(); }
    if (e.target.id === "sync-url") { A.state.prefs.syncUrl = e.target.value.trim(); A.save(); }
  });

  // auto-sync on load
  window.addEventListener("DOMContentLoaded", () => {
    if (A.state.prefs.syncAuto && A.state.prefs.syncKey) {
      setTimeout(() => pull(true, true), 800);
    }
  });

  window.Sync = { card };
})();
