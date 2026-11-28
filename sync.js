// sync.js — cross-device sync through the sync server, paired by key.
// Hardened edition:
// - End-to-end encryption: payloads are AES-256-GCM encrypted with a
//   PBKDF2-derived key (150k iterations). The server only stores ciphertext.
// - The sync key is the credential AND the encryption password. Minimum 12 chars.
// - Rotate key / erase cloud copy / forget key on this device supported.
// - Falls back to plaintext only on insecure origins (e.g. http LAN) where
//   WebCrypto is unavailable — with a visible warning.

(function () {
  const A = window.App;
  const PULL_ECHO_GUARD = 1500;
  const PBKDF2_ITER = 150000;
  let lastPullAt = 0;
  let lastPushedAt = 0;
  let pushTimer = null;
  let lastRemoteWasEncrypted = false; // set once the cloud is known to hold an encrypted copy
  let lastPullOkAt = 0, lastPushOkAt = 0; // this device's own successful syncs

  // ---------- per-item merge ----------
  // Devices MERGE instead of replacing whole states: items are combined by id,
  // the newest edit wins, and deletions win via tombstones. Neither device can
  // clobber the other, and tasks created on different devices both survive.
  const TRACKED = ["tasks", "events", "routines", "projects", "goals", "focusSessions", "reviews", "grades"];
  const TOMBSTONE_TTL = 45 * 24 * 60 * 60 * 1000;
  const itemTs = (it) => (it && (it.updatedAt || it.createdAt)) || 0;
  let lastSavedSnapshot = null;

  function snapshotOf(state) {
    const snap = {};
    for (const c of TRACKED) {
      const m = {};
      const arr = state[c];
      if (Array.isArray(arr)) for (const it of arr) if (it && it.id) m[it.id] = JSON.stringify(it);
      snap[c] = m;
    }
    return snap;
  }

  // Runs just before every save: compares the state against the last saved
  // snapshot and stamps what changed — per-item updatedAt for edits and adds,
  // tombstones for removals — so the merge on the other device knows what
  // happened without the whole state being overwritten.
  function reconcileFromSnapshot() {
    if (!lastSavedSnapshot) return;
    const now = Date.now();
    if (!A.state.tombstones || typeof A.state.tombstones !== "object") A.state.tombstones = {};
    const tb = A.state.tombstones;
    for (const c of TRACKED) {
      const arr = A.state[c];
      const cur = {};
      if (Array.isArray(arr)) for (const it of arr) if (it && it.id) cur[it.id] = it;
      const prev = lastSavedSnapshot[c] || {};
      for (const id in prev) {
        if (!cur[id]) {
          if (!tb[c] || typeof tb[c] !== "object") tb[c] = {};
          if (!tb[c][id] || tb[c][id] < now) tb[c][id] = now;
        }
      }
      for (const id in cur) {
        const it = cur[id];
        const before = prev[id];
        if (before === undefined) { if (!it.updatedAt) it.updatedAt = it.createdAt || now; }
        else if (before !== JSON.stringify(it)) it.updatedAt = now;
      }
    }
    for (const c in tb) {
      const m = tb[c];
      if (!m || typeof m !== "object") { delete tb[c]; continue; }
      for (const id in m) if (!m[id] || now - m[id] > TOMBSTONE_TTL) delete m[id];
      if (!Object.keys(m).length) delete tb[c];
    }
  }

  const mergeableColl = (arr) => Array.isArray(arr) && arr.every((it) => it && typeof it === "object" && it.id);

  function mergeStates(local, remote) {
    const out = A.clone(local);
    const counts = { added: 0, updated: 0, removed: 0 };
    let changed = false;
    const now = Date.now();
    const tbOut = {};
    for (const c of TRACKED) {
      const L = Array.isArray(local[c]) ? local[c] : [];
      const R = Array.isArray(remote[c]) ? remote[c] : [];
      if (!mergeableColl(L) || !mergeableColl(R)) { out[c] = A.clone(L); continue; }
      const t = {};
      const addTb = (src) => {
        const m = src && src.tombstones && src.tombstones[c];
        if (m && typeof m === "object") for (const id in m) t[id] = Math.max(t[id] || 0, m[id]);
      };
      addTb(local); addTb(remote);
      const map = {};
      for (const it of L) map[it.id] = { l: it, r: null };
      for (const it of R) { if (map[it.id]) map[it.id].r = it; else map[it.id] = { l: null, r: it }; }
      const items = [];
      for (const id in map) {
        const e = map[id];
        const winner = !e.l ? e.r : (!e.r ? e.l : (itemTs(e.r) > itemTs(e.l) ? e.r : e.l));
        if (t[id] && t[id] >= itemTs(winner)) {
          if (e.l) counts.removed++;
          changed = true;
          t[id] = Math.max(t[id], now);
          continue;
        }
        if (!e.l) { counts.added++; changed = true; }
        else if (e.r && JSON.stringify(e.l) !== JSON.stringify(e.r)) { counts.updated++; changed = true; }
        const win = A.clone(winner);
        // same task edited on two devices: keep both sides' subtasks
        if (e.l && e.r && win.subtasks && e.l.subtasks && e.r.subtasks) {
          const seen = new Set(e.l.subtasks.map((x) => x && x.id).filter(Boolean));
          e.r.subtasks.forEach((x) => { if (x && x.id && !seen.has(x.id)) win.subtasks.push(A.clone(x)); });
        }
        items.push(win);
      }
      out[c] = items;
      if (Object.keys(t).length) tbOut[c] = t;
    }
    out.tombstones = tbOut;
    // single-value fields adopt the cloud copy only when this device has none
    if ((!local.notes || !String(local.notes).trim()) && remote.notes) out.notes = remote.notes;
    if ((!local.profile || !local.profile.name) && remote.profile && remote.profile.name) out.profile = A.clone(remote.profile);
    return { state: out, counts, changed };
  }

  lastSavedSnapshot = snapshotOf(A.state);

  function apiUrl(path) {
    const base = (A.state.prefs.syncUrl || "").trim().replace(/\/+$/, "");
    return (base ? base : "") + (path.startsWith("/") ? path : "/" + path);
  }

  // The cloud server shipped with the app (sync-config.json). Used as a fallback
  // when this device has no explicit Server address, so a pairing code created
  // on the cloud is still redeemable from a device that opened the site locally.
  let cachedDefaultServer = null;
  async function defaultServer() {
    if (cachedDefaultServer !== null) return cachedDefaultServer;
    cachedDefaultServer = "";
    try {
      const res = await fetch("sync-config.json", { cache: "no-store" });
      if (res.ok) {
        const j = await res.json();
        if (j && typeof j.defaultServer === "string" && /^https?:\/\//i.test(j.defaultServer)) {
          cachedDefaultServer = j.defaultServer.trim().replace(/\/+$/, "");
        }
      }
    } catch (e) { /* offline or file missing — empty fallback */ }
    return cachedDefaultServer;
  }

  function e2eeAvailable() {
    return !!(window.crypto && window.crypto.subtle && window.isSecureContext);
  }

  // Parses a response as JSON, translating the classic "HTML instead of JSON"
  // failure (wrong Server address — e.g. pasting the site URL instead of the
  // worker URL) into a message a human can act on.
  async function jsonOrExplain(res) {
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch (e) {
      if (text.trim().startsWith("<")) {
        throw new Error("That address returned a web page, not the sync API. Set 'Server address' to the workers.dev URL (it ends in .workers.dev), not the site address.");
      }
      throw new Error("Server answered with something unexpected: " + text.slice(0, 80));
    }
  }

  // ---------- crypto ----------
  const b64enc = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
  const b64dec = (str) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0));

  async function deriveAesKey(syncKey) {
    const enc = new TextEncoder();
    const salt = await crypto.subtle.digest("SHA-256", enc.encode("tg-e2ee-v1:" + syncKey));
    const base = await crypto.subtle.importKey("raw", enc.encode(syncKey), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: salt.slice(0, 16), iterations: PBKDF2_ITER, hash: "SHA-256" },
      base,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  }

  async function encryptState(syncKey, state) {
    const aes = await deriveAesKey(syncKey);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aes, new TextEncoder().encode(JSON.stringify(state)));
    return { v: 2, alg: "AES-GCM-256-PBKDF2-" + PBKDF2_ITER, iv: b64enc(iv), ct: b64enc(ct) };
  }

  async function decryptState(syncKey, envelope) {
    const aes = await deriveAesKey(syncKey);
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: b64dec(envelope.iv) },
      aes,
      b64dec(envelope.ct)
    );
    return JSON.parse(new TextDecoder().decode(plain));
  }

  // ---------- transport ----------
  async function apiGet(key) {
    const res = await fetch(apiUrl("/api/sync?key=" + encodeURIComponent(key)), { cache: "no-store" });
    if (res.status === 404) {
      const text = await res.text();
      if (text.trim().startsWith("<")) throw new Error("Wrong Server address — that is a website, not the sync API (use the .workers.dev URL).");
      return { empty: true };
    }
    if (res.status === 429) throw new Error("Rate limited — wait a minute");
    if (!res.ok) throw new Error("Server said " + res.status);
    return jsonOrExplain(res);
  }

  async function apiPost(key, payload) {
    const res = await fetch(apiUrl("/api/sync?key=" + encodeURIComponent(key)), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.status === 429) throw new Error("Rate limited — wait a minute");
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      throw new Error(j.error || "Server said " + res.status);
    }
    return jsonOrExplain(res);
  }

  async function apiDelete(key) {
    const res = await fetch(apiUrl("/api/sync?key=" + encodeURIComponent(key)), { method: "DELETE" });
    if (!res.ok) throw new Error("Server said " + res.status);
    return jsonOrExplain(res);
  }

  async function apiMeta(key) {
    const res = await fetch(apiUrl("/api/meta?key=" + encodeURIComponent(key)), { cache: "no-store" });
    if (!res.ok) throw new Error("Server said " + res.status);
    return jsonOrExplain(res);
  }

  function stamp() { A.state._updatedAt = Date.now(); }

  const origSave = A.save.bind(A);
  A.save = function (...args) {
    reconcileFromSnapshot();
    stamp();
    const r = origSave(...args);
    lastSavedSnapshot = snapshotOf(A.state);
    if (A.state.prefs.syncAuto && A.state.prefs.syncKey && Date.now() - lastPullAt > PULL_ECHO_GUARD) {
      clearTimeout(pushTimer);
      pushTimer = setTimeout(() => { push(true); }, 2500);
    }
    return r;
  };

  function status(msg, isError) {
    const el = A.$("sync-status");
    if (el) {
      el.textContent = msg;
      el.style.color = isError ? "var(--red)" : "var(--muted)";
    }
  }

  // Failures used to hide in the tiny settings status line - surface them.
  const toastSeen = {};
  function toastOnce(msg) {
    if (toastSeen[msg]) return;
    toastSeen[msg] = true;
    A.toast(msg);
  }

  async function push(silent) {
    const key = A.state.prefs.syncKey;
    if (!key) { if (!silent) status("Set a sync key first.", true); return; }
    if (!e2eeAvailable() && lastRemoteWasEncrypted) {
      // This device can only send plaintext; the cloud holds an encrypted
      // copy from another device. Overwriting it would destroy that data.
      status("This device is on http and cannot encrypt. Pushing would overwrite your encrypted cloud data - use the https site (GitHub Pages address) on this device instead.", true);
      toastOnce("Push blocked: http device cannot encrypt - open the https site here.");
      return;
    }
    try {
      stamp();
      if (A.state._updatedAt <= lastPushedAt) return; // nothing changed since last push
      const payload = e2eeAvailable()
        ? await encryptState(key, A.state)
        : cloneForPlaintext(A.state);
      await apiPost(key, payload);
      lastPushedAt = A.state._updatedAt;
      lastPushOkAt = Date.now();
      refreshPill();
      status(silent ? "Synced (push) " + new Date().toLocaleTimeString() : "Pushed (" + (e2eeAvailable() ? "encrypted" : "PLAINTEXT — insecure connection") + ").");
    } catch (e) {
      status("Push failed: " + e.message, true);
      toastOnce("Push failed: " + e.message);
    }
  }

  function cloneForPlaintext(state) {
    // explicit legacy fallback for insecure origins
    const copy = JSON.parse(JSON.stringify(state));
    copy.__insecure = true;
    return copy;
  }

  async function pull(silent, auto) {
    const key = A.state.prefs.syncKey;
    if (!key) { if (!silent) status("Set a sync key first.", true); return; }
    try {
      const remote = await apiGet(key);
      if (remote.empty) {
        if (!silent && confirm("No cloud data for this key yet. Push this device's data to the cloud?")) await push(true);
        return;
      }
      let incoming = null;
      if (remote.v === 2 && remote.ct) {
        // The cloud copy is encrypted. A device on an insecure origin (http,
        // e.g. the LAN address) has no WebCrypto and can never decrypt it -
        // say so plainly instead of failing with a cryptic error.
        if (!e2eeAvailable()) {
          lastRemoteWasEncrypted = true;
          const msg = "This device is on http and cannot decrypt your synced data. Open the https site (GitHub Pages address) here and sign in.";
          status(msg, true);
          if (!pull.httpWarned) { pull.httpWarned = true; A.toast(msg); }
          return;
        }
        lastRemoteWasEncrypted = true;
        incoming = await decryptState(key, remote);
      } else if (remote.version === 3) {
        incoming = remote; // legacy plaintext payload (pre-hardening or insecure-origin push)
      } else {
        throw new Error("Unrecognized cloud payload");
      }

      // Merge, don't replace: items combine by id, newest edit wins, deletions
      // win via tombstones. Edits made on either device survive the sync.
      const m = mergeStates(A.state, incoming);
      lastPullOkAt = Date.now();
      if (!m.changed) {
        status("Already up to date.");
        refreshPill();
        return;
      }
      A.state = m.state;
      A.state._updatedAt = Date.now();
      lastPullAt = Date.now();
      lastSavedSnapshot = snapshotOf(A.state);
      origSave();
      const bits = [];
      if (m.counts.added) bits.push("+" + m.counts.added);
      if (m.counts.updated) bits.push("~" + m.counts.updated);
      if (m.counts.removed) bits.push("-" + m.counts.removed);
      const summary = "Synced: " + (bits.length ? bits.join(", ") + " item(s)" : "up to date") + ".";
      A.toast(summary);
      status(summary);
      const ae = document.activeElement;
      const editing = ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA");
      if (A.currentView && !editing) A.nav(A.currentView);
      refreshPill();
      push(true); // share the merged result so both sides converge
    } catch (e) {
      status("Pull failed: " + e.message, true);
      toastOnce("Pull failed: " + e.message);
    }
  }

  // ---------- sidebar sync pill ----------
  // Honest states: "Synced" only after THIS device pulled or pushed; meta-only
  // reachability says "Cloud reachable" so a lying green dot can't hide a
  // failed pull.
  function setPill(txt, state) {
    const p = A.$("sync-pill");
    if (!p) return;
    p.hidden = !txt;
    p.dataset.state = state || "ok";
    const t = A.$("sync-pill-txt");
    if (t && txt) t.textContent = txt;
  }
  function refreshPill() {
    const key = A.state.prefs.syncKey;
    if (!key) { setPill(null); return; }
    if (!e2eeAvailable() && lastRemoteWasEncrypted) { setPill("http: cannot decrypt", "off"); return; }
    fetch(apiUrl("/api/meta?key=" + encodeURIComponent(key)), { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(() => {
        const last = Math.max(lastPullOkAt, lastPushOkAt);
        setPill(last ? "Synced " + new Date(last).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "Cloud reachable", "ok");
      })
      .catch((e) => {
        if (e && e.message === "404") setPill("Cloud OK - nothing stored", "ok");
        else setPill("Offline", "off");
      });
  }
  setInterval(refreshPill, 60000);
  window.addEventListener("DOMContentLoaded", () => setTimeout(refreshPill, 1600));

  // ---------- settings card ----------
  function card() {
    const p = A.state.prefs;
    const secure = e2eeAvailable();
    return '<div class="card"><h2 class="sec-title">Sync between devices</h2>' +
      '<p class="muted">' + (secure
        ? "End-to-end encrypted: the server stores ciphertext it cannot read. Your sync key is both the credential and the encryption password."
        : '<strong style="color:var(--yellow)">This site was opened over http, so this device cannot encrypt or decrypt. Other devices that use the https site store encrypted data this device can never read. Open the https site (the GitHub Pages address) on this device, sign in, and sync will work.</strong>') + "</p>" +
      '<div class="field-row">' +
      '<div class="field grow"><label for="sync-key">Sync key (min 12 chars — treat it like a password)</label>' +
      '<input id="sync-key" type="text" class="form-input" maxlength="64" autocomplete="off" spellcheck="false" value="' + A.esc(p.syncKey || "") + '"></div>' +
      '<button class="mini-btn" data-action="sync-gen" style="margin-top:18px">Generate</button></div>' +
      '<div class="field-row"><div class="field grow"><label for="sync-url">Server address (leave empty on the laptop itself)</label>' +
      '<input id="sync-url" type="text" class="form-input" placeholder="https://tg-sync....workers.dev" value="' + A.esc(p.syncUrl || "") + '"></div></div>' +
      '<div class="set-row"><span>Auto-sync (pull on open, push after changes)</span>' +
      '<button class="mini-btn' + (p.syncAuto ? " on-mini" : "") + '" data-action="sync-auto" aria-pressed="' + !!p.syncAuto + '">' + (p.syncAuto ? "On" : "Off") + "</button></div>" +
      '<div class="set-row"><span>Remember key on this device</span>' +
      '<button class="mini-btn' + (p.syncRemember === false ? "" : " on-mini") + '" data-action="sync-remember" aria-pressed="' + (p.syncRemember !== false) + '">' + (p.syncRemember === false ? "No" : "Yes") + "</button></div>" +
      '<div class="form-actions"><button class="btn btn-blue" data-action="sync-connect">Connect</button>' +
      '<button class="btn btn-ghost" data-action="sync-pull">Pull now</button>' +
      '<button class="btn btn-ghost" data-action="sync-push">Push now</button>' +
      '<button class="btn btn-ghost" data-action="sync-rotate">Rotate key</button>' +
      '<button class="btn btn-ghost danger" data-action="sync-erase">Erase cloud copy</button></div>' +
      '<p class="muted tiny" id="sync-status">' + (p.syncKey ? "Key set on this device." : "No key yet.") + "</p>" +
      '<p class="muted tiny" id="sync-meta"></p>' +
      '<div class="sync-health card"><h3 class="sec-title">Sync health</h3>' +
      '<p class="muted tiny">Local: <strong>' + (A.state.tasks || []).filter((x) => !x.done).length + " open tasks</strong>, " +
      (A.state.events || []).length + " events, " + (A.state.routines || []).length + " routines, " +
      (A.state.projects || []).length + " projects, " + (A.state.grades || []).length + " grade subjects</p>" +
      '<p class="muted tiny">Key on this device: <strong>' + (p.syncKey ? p.syncKey.slice(0, 12) + "…" : "none") + "</strong> — it must match exactly on every device. Server: <strong>" + A.esc((p.syncUrl || "same origin as this page").slice(0, 60)) + "</strong></p>" +
      '<p class="muted tiny" id="sync-test">Self-test checks: server reachable, push works, and this device can actually encrypt and read back its own data.</p>' +
      '<div class="form-actions"><button class="btn btn-ghost" data-action="sync-selftest">Run sync self-test</button></div></div>' +
      '<div class="pairing"><h3 class="sec-title">Sign in on another device with a code</h3>' +
      '<p class="muted tiny">No typing long keys. This device creates a short code; the other device enters it and inherits this session — key, server, everything.</p>' +
      '<div class="pair-zone">' +
      '<button class="btn btn-ghost" data-action="pair-create">This device is already signed in — create a code</button>' +
      '<div id="pair-show" hidden><div class="pair-code" id="pair-code-value">------</div>' +
      '<p class="muted tiny" id="pair-countdown">Single use, expires in 10:00.</p></div>' +
      '<button class="btn btn-ghost" data-action="pair-open">New device — sign in with a code</button>' +
      '<div id="pair-claim" hidden><div class="field-row"><div class="field grow">' +
      '<label for="pair-input">Pairing code</label>' +
      '<input id="pair-input" type="text" class="form-input" maxlength="8" placeholder="e.g. K7PX2M" autocomplete="off" spellcheck="false" style="text-transform:uppercase"></div>' +
      '<button class="btn btn-blue" data-action="pair-claim" style="margin-top:18px">Sign in</button></div>' +
      '<p class="muted tiny" id="pair-status"></p></div>' +
      "</div></div></div>";
  }

  function genKey() {
    const words = ["sun", "moon", "guitar", "hoop", "bamboo", "river", "spark", "cedar", "comet", "pixel", "mango", "tiger", "ember", "quartz", "willow", "onyx"];
    const w = () => words[Math.floor(Math.random() * words.length)];
    let tail = "";
    for (let i = 0; i < 2; i++) tail += Math.floor(Math.random() * 36).toString(36);
    return w() + "-" + w() + "-" + w() + "-" + tail;
  }

  async function showMeta() {
    const el = A.$("sync-meta");
    if (!el) return;
    try {
      const j = await apiMeta(A.state.prefs.syncKey);
      if (j.meta) {
        el.textContent = "Last cloud activity: " + new Date(j.meta.seen).toLocaleString() + " - device " + j.meta.device + ".";
      } else {
        el.textContent = "No cloud activity recorded for this key yet.";
      }
    } catch (e) { /* silent */ }
  }

  // End-to-end check of everything THIS device needs for sync to work: reach,
  // write, encrypt/decrypt, read-back, cleanup. Names the exact failing leg.
  async function selfTest() {
    const el = A.$("sync-test");
    const out = (msg, err) => {
      if (el) { el.textContent = msg; el.style.color = err ? "var(--red)" : "var(--muted)"; }
      A.toast(msg);
    };
    const p = A.state.prefs;
    if (!p.syncKey) return out("No sync key on this device - connect or pair first.", true);
    const probeKey = (p.syncKey + "-probe9").slice(0, 64);
    try {
      const ping = await fetch(apiUrl("/api/ping"));
      if (!ping.ok) return out("1/3 Server unreachable (ping said " + ping.status + ").", true);
      const payload = e2eeAvailable()
        ? await encryptState(probeKey, { version: 3, probe: Date.now() })
        : { version: 3, probe: Date.now(), __insecure: true };
      await apiPost(probeKey, payload);
      const back = await apiGet(probeKey);
      if (back.empty) return out("2/3 Push+read failed: the server reports nothing stored. Push to this server is broken.", true);
      if (back.v === 2) {
        const dec = await decryptState(probeKey, back);
        if (!dec || !dec.probe) return out("3/3 This device cannot decrypt its own push (crypto unavailable or corrupted) - sync against other devices cannot work here.", true);
      }
      apiDelete(probeKey).catch(() => {});
      out("All checks passed on this device (reach, write, encrypt, read back). If tasks still differ between devices, they are not on the SAME key or server - compare the key prefixes in Sync health on each device.", false);
    } catch (e) {
      out("Self-test failed: " + e.message, true);
    }
  }

  // ---------- pairing (sign in on a new device with a short code) ----------
  const PAIR_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no I, L, O, 0, 1
  let pairCountdown = null;

  function genPairCode() {
    let c = "";
    for (let i = 0; i < 6; i++) c += PAIR_CHARS[Math.floor(Math.random() * PAIR_CHARS.length)];
    return c;
  }

  async function createPairing() {
    const key = A.state.prefs.syncKey;
    if (!key) { status("Connect this device first — it must hold the session to share.", true); return; }
    const code = genPairCode();
    try {
      await apiPostPair(code, key, A.state.prefs.syncUrl || location.origin);
      // The code shares the sign-in; make sure it shares the data too — push
      // this device's session now so the cloud copy exists before redemption.
      await push(true);
      A.$("pair-show").hidden = false;
      A.$("pair-claim").hidden = true;
      A.$("pair-code-value").textContent = code;
      let left = 600;
      clearInterval(pairCountdown);
      const cd = () => {
        left--;
        if (left <= 0) {
          clearInterval(pairCountdown);
          A.$("pair-show").hidden = true;
          return;
        }
        A.$("pair-countdown").textContent = "Single use, expires in " + Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0") + ".";
      };
      cd();
      pairCountdown = setInterval(cd, 1000);
      A.toast("Pairing code live for 10 minutes. Enter it on the other device.");
    } catch (e) {
      status("Pairing failed: " + e.message, true);
    }
  }

  async function apiPostPair(code, key, url) {
    const res = await fetch(apiUrl("/api/pair"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, key, url }),
    });
    if (res.status === 429) throw new Error("Rate limited — wait a minute");
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      throw new Error(j.error || "Server said " + res.status);
    }
    return res.json();
  }

  async function claimPairing() {
    const code = (A.$("pair-input").value || "").trim().toUpperCase();
    const st = A.$("pair-status");
    if (!/^[A-HJ-NP-Z2-9]{6,8}$/.test(code)) {
      st.textContent = "That does not look like a pairing code (6-8 letters/digits).";
      st.style.color = "var(--red)";
      return;
    }
    try {
      // Cloudflare KV is eventually consistent: the trusted device's write can
      // take up to ~60s to reach the edge that serves this read. Retry through
      // the propagation window instead of failing on the first miss.
      // The code lives on the server the OTHER device posts to — which this
      // device cannot know — so try every plausible server in turn: this
      // device's configured one, the app's default cloud, then this origin.
      const bases = [];
      const addBase = (b) => {
        b = (b || "").trim().replace(/\/+$/, "");
        if (b && /^https?:\/\//i.test(b) && !bases.includes(b)) bases.push(b);
      };
      addBase(A.state.prefs.syncUrl);
      addBase(await defaultServer());
      addBase(location.origin);

      let grant = null;
      for (let bi = 0; bi < bases.length && !grant; bi++) {
        for (let attempt = 1; attempt <= 4; attempt++) {
          st.textContent = "Checking the code (server " + (bi + 1) + " of " + bases.length + ", try " + attempt + ")..." + (attempt > 1 ? " The cloud can take up to a minute to propagate." : "");
          st.style.color = "var(--muted)";
          let res;
          try {
            res = await fetch(bases[bi] + "/api/pair?code=" + encodeURIComponent(code), { cache: "no-store" });
          } catch (err) {
            break; // server unreachable — try the next one
          }
          if (res.status === 404 || res.status === 429) {
            if (attempt === 4) break;
            await new Promise((r) => setTimeout(r, 2000));
            continue;
          }
          if (res.ok) grant = await jsonOrExplain(res);
          else throw new Error("Server said " + res.status);
          break;
        }
      }
      if (!grant) {
        st.textContent = "Still not found. If the countdown on the other device is still running, either a letter was mistyped or the code was regenerated — ask for a fresh code and try again.";
        st.style.color = "var(--red)";
        return;
      }
      if (!/^[A-Za-z0-9-]{12,64}$/.test(grant.key || "")) throw new Error("Server returned an invalid key");

      const hadKey = !!A.state.prefs.syncKey;
      A.state.prefs.syncKey = grant.key;
      if (grant.url) A.state.prefs.syncUrl = grant.url;
      A.state.prefs.syncRemember = true;
      A.save();
      if (!hadKey) {
        // The save above stamped this device "now", which would make the cloud
        // copy look older than it is and the pull would never apply. Mark the
        // local copy ageless so the inherited session is trusted instead.
        A.state._updatedAt = 0;
        origSave();
      }
      st.textContent = "Signed in — pulling your data...";
      st.style.color = "var(--muted)";
      A.toast("Signed in via pairing code.");
      A.nav("settings");
      // not silent: if the cloud has no data for this key yet, ask whether to
      // push this device's copy instead of failing quietly
      setTimeout(() => pull(false, true), 400);
    } catch (e) {
      st.textContent = "Pairing failed: " + e.message;
      st.style.color = "var(--red)";
    }
  }

  document.addEventListener("click", async (e) => {
    const b = e.target.closest('[data-action="pair-create"],[data-action="pair-open"],[data-action="pair-claim"],[data-action="sync-connect"],[data-action="sync-pull"],[data-action="sync-push"],[data-action="sync-gen"],[data-action="sync-auto"],[data-action="sync-rotate"],[data-action="sync-erase"],[data-action="sync-remember"],[data-action="sync-selftest"]');
    if (!b) return;
    const act = b.dataset.action;

    if (act === "pair-create") { createPairing(); return; }
    if (act === "pair-open") {
      A.$("pair-claim").hidden = false;
      A.$("pair-show").hidden = true;
      A.$("pair-input").focus();
      return;
    }
    if (act === "pair-claim") { claimPairing(); return; }

    if (act === "sync-gen") { A.$("sync-key").value = genKey(); return; }
    if (act === "sync-auto") {
      A.state.prefs.syncAuto = !A.state.prefs.syncAuto;
      A.save();
      A.toast("Auto-sync " + (A.state.prefs.syncAuto ? "on." : "off."));
      A.nav("settings");
      return;
    }
    if (act === "sync-remember") {
      A.state.prefs.syncRemember = A.state.prefs.syncRemember === false ? true : false;
      A.save();
      A.toast(A.state.prefs.syncRemember === false
        ? "Key will be forgotten when you close the browser."
        : "Key stays remembered on this device.");
      A.nav("settings");
      return;
    }
    if (act === "sync-connect") {
      const key = (A.$("sync-key").value || "").trim();
      const url = (A.$("sync-url").value || "").trim();
      if (!/^[A-Za-z0-9-]{12,64}$/.test(key)) {
        status("Key must be 12-64 characters (letters, numbers, dashes). Use Generate.", true);
        return;
      }
      A.state.prefs.syncKey = key;
      A.state.prefs.syncUrl = url;
      A.save();
      try {
        const res = await fetch(apiUrl("/api/ping"));
        const j = await res.json();
        if (j.ok) {
          status("Connected. Payloads will be " + (e2eeAvailable() ? "end-to-end encrypted." : "PLAINTEXT (insecure origin)."));
          showMeta();
        } else status("Ping odd — check the server.", true);
      } catch (err) {
        status("Could not reach the server: " + err.message, true);
      }
      return;
    }
    if (act === "sync-pull") { pull(false, false); return; }
    if (act === "sync-push") { push(false); return; }
    if (act === "sync-selftest") { selfTest(); return; }

    if (act === "sync-rotate") {
      const oldKey = A.state.prefs.syncKey;
      if (!oldKey) { status("Connect first — nothing to rotate.", true); return; }
      if (!confirm("Rotate to a brand-new key?\n\nData moves to the new key, the old key (and its cloud copy) is erased. Other devices must be updated with the new key.")) return;
      const newKey = genKey();
      try {
        stamp();
        const payload = e2eeAvailable() ? await encryptState(newKey, A.state) : cloneForPlaintext(A.state);
        await apiPost(newKey, payload);
        await apiDelete(oldKey);
        A.state.prefs.syncKey = newKey;
        lastPushedAt = A.state._updatedAt;
        A.save();
        status("Key rotated. Update other devices with the new key: " + newKey);
        A.toast("Key rotated. Copy the new key from the key field for your other devices.");
        if (A.$("sync-key")) A.$("sync-key").value = newKey;
        showMeta();
      } catch (err) {
        status("Rotation failed: " + err.message + " — old key still valid.", true);
      }
      return;
    }

    if (act === "sync-erase") {
      if (b.dataset.confirm !== "1") {
        b.dataset.confirm = "1";
        b.textContent = "Confirm erase";
        setTimeout(() => { if (A.$("sync-erase")) { b.dataset.confirm = ""; b.textContent = "Erase cloud copy"; } }, 4000);
        return;
      }
      try {
        await apiDelete(A.state.prefs.syncKey);
        lastPushedAt = 0;
        status("Cloud copy erased. Local data untouched.");
        A.toast("Cloud copy erased. Next Auto-sync push will recreate it.");
      } catch (err) {
        status("Erase failed: " + err.message, true);
      }
    }
  });

  document.addEventListener("change", (e) => {
    if (e.target.id === "sync-key") {
      const v = e.target.value.trim();
      if (v && v.length < 12) status("Key too short (min 12) — it would be weak.", true);
      else if (v) status("Key looks acceptable. Press Connect.", false);
    }
    if (e.target.id === "sync-url") { A.state.prefs.syncUrl = e.target.value.trim(); A.save(); }
  });

  // auto-sync on load + every 45s so changes flow between devices without a reload
  window.addEventListener("DOMContentLoaded", () => {
    if (A.state.prefs.syncRemember === false) {
      A.state.prefs.syncKey = "";
      origSave();
    }
    const autoPull = () => {
      if (A.state.prefs.syncAuto && A.state.prefs.syncKey) pull(true, true);
    };
    setTimeout(autoPull, 800);
    setInterval(autoPull, 45000);
  });

  window.Sync = { card, showMeta };
})();
