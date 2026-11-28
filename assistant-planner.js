// assistant-planner.js — AI Assistant (local, rule-based over real data — never fabricates)
// + Smart Planner (greedy scheduler with preview & explicit apply)

(function () {
  const A = window.App;

  // ============ SMART PLANNER ============
  function toMin(hhmm) { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; }
  function toHHMM(min) { return String(Math.floor(min / 60)).padStart(2, "0") + ":" + String(min % 60).padStart(2, "0"); }

  function buildPlan(dateStr) {
    const ws = toMin(A.state.prefs.workStart), we = toMin(A.state.prefs.workEnd);
    let slots = ws < we ? [[ws, we]] : [];
    // subtract events with times
    A.state.events.filter((e) => e.date === dateStr && e.start && e.end).forEach((e) => {
      const s = toMin(e.start), en = toMin(e.end);
      slots = slots.flatMap(([a, b]) => {
        if (en <= a || s >= b) return [[a, b]];
        const out = [];
        if (s > a) out.push([a, Math.min(s, b)]);
        if (en < b) out.push([Math.max(en, a), b]);
        return out;
      });
    });
    // subtract already-scheduled timed tasks (events generated for tasks)
    const busyTaskIds = new Set(A.state.events.filter((e) => e.date === dateStr && e.taskId).map((e) => e.taskId));

    const candidates = A.state.tasks
      .filter((x) => !x.done && !busyTaskIds.has(x.id) && (!x.due || x.due <= A.addDaysStr(dateStr, 2)))
      .sort((a, b) => (A.taskRank(a) - A.taskRank(b)) || ((a.due || "9999") < (b.due || "9999") ? -1 : 1));

    const blocks = [];
    const skipped = [];
    const GRAN = 25;
    let freeTotal = slots.reduce((s, [a, b]) => s + (b - a), 0);

    for (const task of candidates) {
      const need = task.estimate || 30;
      let placed = false;
      for (let i = 0; i < slots.length && !placed; i++) {
        const [a, b] = slots[i];
        if (b - a >= Math.min(need, GRAN)) {
          const len = Math.min(need, b - a);
          blocks.push({ start: toHHMM(a), end: toHHMM(a + len), task, minutes: len });
          if (b - (a + len) >= GRAN) slots[i] = [a + len, b]; else slots.splice(i, 1);
          placed = true;
        }
      }
      if (!placed) skipped.push(task);
    }

    const demand = candidates.reduce((s, t) => s + (t.estimate || 30), 0);
    return { blocks, skipped, freeTotal, demand, overloaded: demand > freeTotal };
  }

  A.register("planner", {
    title: "Smart Planner",
    icon: ICONS.planner,
    group: "intelligence",
    render(root) {
      const date = A.state._planDate || A.todayStr();
      const plan = buildPlan(date);
      A.state._lastPlan = plan;
      A.state._planDate = date;
      A.save();

      root.innerHTML = '<div class="view-head"><h1 class="view-title">Smart Planner</h1>' +
        '<input id="plan-date" type="date" class="form-input slim" value="' + date + '" aria-label="Plan for date"></div>' +
        '<p class="muted">Proposed for ' + A.fmtDate(date) + ', working hours ' + A.fmtTime(A.state.prefs.workStart) + " to " + A.fmtTime(A.state.prefs.workEnd) +
        " (change in Settings). Existing events and scheduled tasks are respected - nothing is overwritten without Apply.</p>" +
        (plan.overloaded ? '<div class="banner card warn"><p>' + ICONS.flag(12) + " Overloaded: tasks need about " + plan.demand + " min but only " + plan.freeTotal + " min are free. Move something to another day or extend your hours - your call.</p></div>" : "") +
        (plan.blocks.length ? '<div class="card"><h2 class="sec-title">Proposed schedule</h2><div class="timeline">' +
          plan.blocks.map((b) => '<div class="tl-row"><span class="tl-time">' + A.fmtTime(b.start) + "-" + A.fmtTime(b.end) + '</span><span class="tl-dot k-task"></span><span class="tl-title">' + A.catIcon(b.task.category) + " " + A.esc(b.task.title) + " <span class=\"muted-inline\">" + b.minutes + " min</span></span></div>").join("") +
          '</div><div class="form-actions"><button class="btn btn-blue" data-action="pl-apply">Apply to calendar</button>' +
          '<button class="btn btn-ghost" data-action="pl-clear">Clear proposals</button></div></div>'
        : '<div class="empty card"><p>' + (A.state.tasks.filter((x) => !x.done).length ? "No free work time left today, or nothing fits - check tomorrow or adjust working hours." : "No open tasks to schedule. Enjoy it.") + "</p></div>") +
        (plan.skipped.length ? '<div class="card"><h2 class="sec-title">Did not fit</h2><p class="muted">' +
          plan.skipped.map((t) => A.esc(t.title)).join(", ") + " - schedule another day or trim the list.</p></div>" : "");

      const inp = A.$("plan-date");
      if (inp) inp.addEventListener("change", () => { A.state._planDate = inp.value || A.todayStr(); A.save(); A.nav("planner"); });
    },
  });

  document.addEventListener("click", (e) => {
    const b = e.target.closest('[data-action="pl-apply"],[data-action="pl-clear"]');
    if (!b) return;
    const plan = A.state._lastPlan;
    const date = A.state._planDate || A.todayStr();
    if (b.dataset.action === "pl-apply" && plan && plan.blocks.length) {
      let added = 0;
      plan.blocks.forEach((blk) => {
        const exists = A.state.events.some((ev) => ev.date === date && ev.taskId === blk.task.id);
        if (!exists) {
          A.state.events.push({ id: A.uid(), title: blk.task.title, date, start: blk.start, end: blk.end, category: blk.task.category, kind: "task", color: null, taskId: blk.task.id, createdAt: Date.now() });
          added++;
        }
      });
      A.save();
      A.toast(added + " block" + (added === 1 ? "" : "s") + " added to " + A.fmtDate(date) + ". Nothing was overwritten.");
      A.nav("calendar");
    } else if (b.dataset.action === "pl-clear") {
      A.state._lastPlan = null;
      A.save();
      A.toast("Proposals cleared - nothing was changed.");
      A.nav("planner");
    }
  });

  // ============ AI ASSISTANT (local, deterministic, real data only) ============
  function assistantReply(text) {
    const q = text.toLowerCase();
    const t = A.todayStr();
    const open = A.state.tasks.filter((x) => !x.done);

    const nl = (list) => list.slice(0, 6).map((x) => "- " + x.title + (x.due ? " (" + A.dueLabel(x) + ")" : "")).join("\n");

    // natural-language task creation
    if (/\b(add|create|new)\b.*\btask\b/.test(q) || /^task[: ]/.test(q)) {
      let title = text.replace(/^.*?\btask\b[:\s]*/i, "").trim();
      let due = null, est = null, matchedCat = null;
      const estM = title.match(/for (\d{1,3})\s*(min|minute)/i);
      if (estM) { est = parseInt(estM[1], 10); title = title.replace(estM[0], "").trim(); }
      if (/\btoday\b/i.test(title)) { due = t; title = title.replace(/\btoday\b/i, "").trim(); }
      else if (/\btomorrow\b/i.test(title)) { due = A.addDaysStr(t, 1); title = title.replace(/\btomorrow\b/i, "").trim(); }
      const catMap = { basketball: "basketball", guitar: "music", music: "music", code: "coding", coding: "coding", science: "coding", mandarin: "mandarin", chinese: "mandarin", school: "school", study: "school", personal: "personal" };
      for (const [word, catVal] of Object.entries(catMap)) {
        if (title.toLowerCase().includes(word)) { matchedCat = catVal; break; }
      }
      title = title.replace(/^(to|:|,|-)\s*/, "").trim() || "Untitled task";
      const task = A.newTask({ title, due, estimate: est, category: matchedCat || "other" });
      A.state.tasks.push(task);
      A.save();
      return "Added task: \"" + task.title + "\"" + (due ? " (due " + A.dueLabel(task) + ", " + A.fmtDate(due) + ")" : "") + (est ? ", ~" + est + " min" : "") + ". It is in your list now - I only create what you ask me to.";
    }

    if (q.includes("due today")) { const l = open.filter((x) => x.due === t); return l.length ? "Due today:\n" + nl(l) : "Nothing due today."; }
    if (q.includes("due this week") || q.includes("this week")) {
      const end = A.addDaysStr(t, 7);
      const l = open.filter((x) => x.due && x.due >= t && x.due <= end);
      return l.length ? "Due in the next 7 days:\n" + nl(l) : "Nothing due in the next 7 days.";
    }
    if (q.includes("overdue")) { const l = open.filter((x) => x.due && x.due < t); return l.length ? "Overdue:\n" + nl(l) + "\nRescheduling beats staring - want me to leave them as they are? I never change things without you." : "Nothing overdue. Clean slate."; }
    if (q.includes("priorit")) {
      const top = [...open].sort((a, b) => A.taskRank(a) - A.taskRank(b)).slice(0, 3);
      return top.length ? "Based on urgency (overdue > due today > soonest) and priority:\n" + nl(top) : "No open tasks to prioritize.";
    }
    if (q.includes("focus")) {
      const t2 = A.todayStr();
      const min = A.state.focusSessions.filter((s) => s.startIso && s.startIso.slice(0, 10) === t2).reduce((a, s) => a + (s.minutes || 0), 0);
      return "You have logged " + min + " focus minutes today across " + A.state.focusSessions.filter((s) => s.startIso && s.startIso.slice(0, 10) === t2).length + " sessions. The Focus Mode tab has the full history.";
    }
    if (q.includes("project")) {
      const ps = A.state.projects.map((p) => {
        const pts = A.state.tasks.filter((x) => x.projectId === p.id);
        return "- " + p.name + " (" + p.status + "): " + pts.filter((x) => x.done).length + "/" + pts.length + " tasks";
      });
      return ps.length ? "Projects:\n" + ps.join("\n") : "You have no projects yet - create one under Projects & Goals.";
    }
    if (q.includes("plan") && (q.includes("afternoon") || q.includes("day") || q.includes("schedule"))) {
      return "Open the Smart Planner tab - it builds a real schedule from your working hours, events, and task estimates, and only applies it when you press Apply. I cannot see a preview from here, but it is two clicks away.";
    }
    if (q.includes("behind") || q.includes("falling")) {
      const overdue = open.filter((x) => x.due && x.due < t).length;
      return overdue
        ? "You have " + overdue + " overdue task" + (overdue === 1 ? "" : "s") + ". The usual causes: too many tasks per day, or estimates that are too optimistic. Check Analytics - if your tasks take longer than estimated, padding estimates fixes the spiral. And cutting a task is a decision, not a failure."
        : "You are not behind on anything with a deadline. If it still feels that way, that is a signal to rest, not to add more.";
    }
    if (q.includes("help") || q.trim() === "") {
      return "I work only with your real data. Try:\n- \"What is due this week?\"\n- \"What should I prioritize?\"\n- \"Add task practice chords tomorrow for 20 min\"\n- \"How much focus time today?\"\n- \"Why am I falling behind?\"\n- \"Summarize my projects\"";
    }
    return "I did not catch that. I can list what is due, suggest priorities, create tasks (say \"add task ...\"), report focus time, summarize projects, or point you to the Smart Planner. Type \"help\" for examples.";
  }

  A.register("assistant", {
    title: "AI Assistant",
    icon: ICONS.assistant,
    group: "intelligence",
    render(root) {
      const msgs = A.state.chat.slice(-30);
      root.innerHTML = '<div class="view-head"><h1 class="view-title">AI Assistant</h1></div>' +
        '<p class="muted">A local, rule-based assistant. It reads your real tasks, events, and sessions - no accounts, no external APIs, no invented answers. Destructive actions always ask first.</p>' +
        '<div class="card chat-card"><div class="chat-log" id="chat-log" aria-live="polite">' +
        (msgs.length ? msgs.map((m) => '<div class="chat-msg ' + m.role + '"><div class="bubble">' + A.esc(m.content).replace(/\n/g, "<br>") + '</div><div class="chat-ts">' + new Date(m.ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) + "</div></div>").join("")
          : '<div class="chat-msg assistant"><div class="bubble">Hi. I can see your tasks, events, and focus history - ask me anything about them, or say "help".</div></div>') +
        '</div><form id="chat-form" class="chat-form"><input id="chat-input" type="text" maxlength="200" placeholder="Ask about your tasks, or say: add task read 20 pages tomorrow for 25 min" aria-label="Message the assistant"><button type="submit" class="btn btn-blue">Send</button></form></div>';
      const log = A.$("chat-log");
      log.scrollTop = log.scrollHeight;
    },
  });

  document.addEventListener("submit", (e) => {
    if (e.target.id !== "chat-form") return;
    e.preventDefault();
    const inp = A.$("chat-input");
    const text = inp.value.trim();
    if (!text) return;
    A.state.chat.push({ role: "user", content: text, ts: Date.now() });
    const reply = assistantReply(text);
    A.state.chat.push({ role: "assistant", content: reply, ts: Date.now() });
    if (A.state.chat.length > 60) A.state.chat = A.state.chat.slice(-60);
    A.save();
    A.nav("assistant");
  });
})();
