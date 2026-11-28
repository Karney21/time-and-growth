// grades.js — subject grades with weighted assessments and a
// "what do I need on the remaining work" calculator. Syncs like every
// other collection (items have ids).

(function () {
  const A = window.App;
  A.state.grades = A.state.grades || [];

  const r1 = (n) => Math.round(n * 10) / 10;

  function subjectStats(sub) {
    let earned = 0, weight = 0;
    (sub.items || []).forEach((it) => {
      const max = Math.max(1, Number(it.max) || 100);
      earned += (Number(it.score) / max) * (Number(it.weight) || 0);
      weight += Number(it.weight) || 0;
    });
    return { current: weight > 0 ? (earned / weight) * 100 : null, earned, weight, remaining: 100 - weight };
  }

  function needLine(sub) {
    const s = subjectStats(sub);
    const goal = Number(sub.goal) || 0;
    if (s.current === null) return "<p class=\"grade-need\">Add an assessment to start tracking.</p>";
    if (s.remaining <= 0.01) {
      return "<p class=\"grade-need\">All weight graded - final: <strong>" + r1(s.current) + "%</strong>" +
        (goal ? (s.current >= goal ? " - goal met." : " - below the " + goal + "% goal.") : "") + "</p>";
    }
    if (!goal) return "<p class=\"grade-need\">Set a goal to unlock the calculator.</p>";
    const need = ((goal - s.earned) / s.remaining) * 100;
    if (need <= 0) return "<p class=\"grade-need\">Goal already secured - " + r1(s.remaining) + "% of the grade is still open.</p>";
    if (need > 100) {
      return "<p class=\"grade-need\">Strongest possible on remaining weight is <strong>" + r1(s.earned + s.remaining) + "%</strong> - the " + goal + "% goal needs an easier target or extra credit.</p>";
    }
    return "<p class=\"grade-need\">For " + goal + "%: average <strong>" + r1(need) + "%</strong> on the remaining " + r1(s.remaining) + "%.</p>";
  }

  A.register("grades", {
    title: "Grades",
    icon: ICONS.grades,
    group: "workspace",
    render(root) {
      const subs = A.state.grades || [];
      const cur = subs.map(subjectStats).filter((s) => s.current !== null);
      const overall = cur.length ? cur.reduce((a, s) => a + s.current, 0) / cur.length : null;

      root.innerHTML = '<div class="view-head"><h1 class="view-title">Grades</h1></div>' +
        '<p class="view-sub">Weighted per subject. Everything is computed from what you enter - no magic.</p>' +
        '<div class="form card"><h3 class="sec-title">Add subject</h3>' +
        '<div class="field-row"><div class="field grow"><label for="gs-name">Subject</label><input id="gs-name" type="text" required maxlength="40" placeholder="e.g. Mathematics"></div>' +
        '<div class="field"><label for="gs-goal">Goal %</label><input id="gs-goal" type="number" min="1" max="100" value="85"></div></div>' +
        '<div class="form-actions"><button type="button" class="btn btn-blue" data-action="gr-add-sub">Add subject</button></div></div>' +
        (subs.length ? '<p class="big-num" style="margin:14px 0 6px">' + (overall !== null ? r1(overall) + "% average" : "No scores yet") + "</p>" : "") +
        '<div class="grid2" style="margin-top:6px">' +
        subs.map((sub) => {
          const s = subjectStats(sub);
          return '<div class="card grade-sub"><div class="grade-head">' +
            "<h2 class=\"sec-title\" style=\"margin:0\">" + A.esc(sub.subject) + "</h2>" +
            '<span class="grade-cur">' + (s.current !== null ? r1(s.current) + "%" : "-") + "</span>" +
            '<button class="mini-btn danger" data-action="gr-del-sub" data-id="' + sub.id + '" aria-label="Delete subject">' + ICONS.x(12) + "</button></div>" +
            '<div class="grade-bar"><div class="grade-bar-fill" style="width:' + (s.current || 0).toFixed(1) + '%"></div></div>' +
            '<p class="muted tiny">' + r1(s.weight) + "% graded, " + r1(s.remaining) + "% remaining" + (sub.goal ? " - goal " + sub.goal + "%" : "") + "</p>" +
            '<div class="grade-items">' +
            (sub.items || []).map((it) =>
              '<div class="grade-row"><span>' + A.esc(it.name) + "</span><span>" + it.score + "/" + it.max + "</span><span>" + it.weight + "%</span>" +
              '<button class="mini-btn danger" data-action="gr-del-item" data-sub="' + sub.id + '" data-id="' + it.id + '" aria-label="Delete item">' + ICONS.x(11) + "</button></div>"
            ).join("") +
            ((sub.items || []).length ? "" : '<p class="muted tiny">No assessments yet.</p>') +
            "</div>" +
            '<form class="form grade-add" data-sub="' + sub.id + '"><div class="field-row">' +
            '<div class="field grow"><label>Name</label><input name="g-name" type="text" required maxlength="40" placeholder="e.g. Midterm"></div>' +
            '<div class="field"><label>Score</label><input name="g-score" type="number" min="0" step="0.5" required></div>' +
            '<div class="field"><label>Max</label><input name="g-max" type="number" min="1" step="0.5" value="100" required></div>' +
            '<div class="field"><label>Weight %</label><input name="g-weight" type="number" min="0" max="100" step="1" value="20" required></div></div>' +
            '<div class="form-actions"><button type="submit" class="btn btn-ghost">Add assessment</button></div></form>' +
            '<div class="set-row"><label for="g-goal-' + sub.id + '">Goal %</label><input id="g-goal-' + sub.id + '" type="number" min="1" max="100" value="' + (sub.goal || 85) + '" style="width:72px"></div>' +
            needLine(sub) +
            "</div>";
        }).join("") + "</div>" +
        '<p class="muted tiny">Tip: weights are your own model of the subject - they do not have to match the syllabus exactly, they just need to add up to 100 across the term.</p>';
    },
  });

  document.addEventListener("click", (e) => {
    const b = e.target.closest('[data-action="gr-add-sub"],[data-action="gr-del-sub"],[data-action="gr-del-item"]');
    if (!b) return;
    const act = b.dataset.action;
    if (act === "gr-add-sub") {
      const name = (A.$("gs-name").value || "").trim();
      if (!name) return;
      const goal = Math.min(100, Math.max(1, parseInt(A.$("gs-goal").value, 10) || 85));
      A.state.grades.push({ id: A.uid(), subject: name, goal, items: [] });
      A.save();
      A.toast("Subject added.");
      A.nav("grades");
    }
    else if (act === "gr-del-sub") {
      A.deleteWithUndo("grade", b.dataset.id, () => { A.state.grades = A.state.grades.filter((x) => x.id !== b.dataset.id); }, "Subject");
      A.nav("grades");
    }
    else if (act === "gr-del-item") {
      const sub = A.state.grades.find((x) => x.id === b.dataset.sub);
      if (!sub) return;
      sub.items = (sub.items || []).filter((x) => x.id !== b.dataset.id);
      A.save();
      A.nav("grades");
    }
  });

  document.addEventListener("submit", (e) => {
    if (!e.target.classList.contains("grade-add")) return;
    e.preventDefault();
    const sub = A.state.grades.find((x) => x.id === e.target.dataset.sub);
    if (!sub) return;
    const name = (e.target.querySelector("[name=g-name]").value || "").trim();
    const score = parseFloat(e.target.querySelector("[name=g-score]").value);
    const max = Math.max(1, parseFloat(e.target.querySelector("[name=g-max]").value) || 100);
    const weight = Math.min(100, Math.max(0, parseFloat(e.target.querySelector("[name=g-weight]").value) || 0));
    if (!name || isNaN(score)) return;
    sub.items = sub.items || [];
    sub.items.push({ id: A.uid(), name, score, max, weight });
    A.save();
    A.toast("Assessment added to " + sub.subject + ".");
    A.nav("grades");
  });

  document.addEventListener("change", (e) => {
    if (!e.target.id || !e.target.id.startsWith("g-goal-")) return;
    const sub = A.state.grades.find((x) => x.id === e.target.id.slice(7));
    if (!sub) return;
    sub.goal = Math.min(100, Math.max(1, parseInt(e.target.value, 10) || 85));
    A.save();
    A.toast("Goal updated for " + sub.subject + ".");
    A.nav("grades");
  });
})();
