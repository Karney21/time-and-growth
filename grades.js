// grades.js — subject grades the way report cards work: each subject has
// categories with weights (e.g. Formative 30%, Summative 70%), assessments go
// into a category, the category averages its items, and the subject grade is
// the weight-total. Includes a "what do I need on the remaining work"
// calculator and a bar chart of all subjects.

(function () {
  const A = window.App;
  A.state.grades = A.state.grades || [];

  const r1 = (n) => Math.round(n * 10) / 10;

  // Older subjects stored flat items with per-item weights - convert them into
  // one category per item so the resulting numbers stay exactly the same.
  function migrate() {
    let changed = false;
    (A.state.grades || []).forEach((sub) => {
      if (sub.cats) return;
      sub.cats = [];
      const newItems = [];
      (sub.items || []).forEach((it) => {
        const cat = { id: A.uid(), name: it.name || "Assessments", weight: Number(it.weight) || 0 };
        sub.cats.push(cat);
        newItems.push({ id: it.id || A.uid(), catId: cat.id, name: it.name || "Assessment", score: Number(it.score) || 0, max: Number(it.max) || 100 });
      });
      sub.items = newItems;
      changed = true;
    });
    if (changed) A.save();
  }

  function catAvg(sub, cat) {
    const its = (sub.items || []).filter((i) => i.catId === cat.id);
    if (!its.length) return null;
    return its.reduce((a, i) => a + (Number(i.score) / Math.max(1, Number(i.max) || 100)) * 100, 0) / its.length;
  }

  function subjectStats(sub) {
    let earned = 0, gradedW = 0, totalW = 0;
    (sub.cats || []).forEach((c) => {
      totalW += Number(c.weight) || 0;
      const pct = catAvg(sub, c);
      if (pct === null) return;
      earned += pct * (Number(c.weight) || 0) / 100;
      gradedW += Number(c.weight) || 0;
    });
    return { current: gradedW > 0 ? earned : null, earned, gradedW, remaining: 100 - gradedW, totalW };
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

  function drawChart() {
    const cv = A.$("grades-chart");
    if (!cv) return;
    const data = (A.state.grades || [])
      .map((s) => ({ name: s.subject, cur: subjectStats(s).current, goal: Number(s.goal) || null }))
      .filter((s) => s.cur !== null);
    const DPR = Math.min(window.devicePixelRatio || 1, 2);
    const W = Math.max(280, cv.clientWidth || 600), H = 210;
    cv.width = W * DPR;
    cv.height = H * DPR;
    const ctx = cv.getContext("2d");
    ctx.scale(DPR, DPR);
    ctx.clearRect(0, 0, W, H);
    const padL = 34, padR = 12, padT = 14, padB = 36;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const FONT = "'Segoe UI', system-ui, sans-serif";
    [0, 25, 50, 75, 100].forEach((v) => {
      const y = padT + plotH * (1 - v / 100);
      ctx.strokeStyle = "rgba(154, 163, 189, 0.22)";
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + plotW, y); ctx.stroke();
      ctx.fillStyle = "rgba(154, 163, 189, 0.9)";
      ctx.font = "10px " + FONT;
      ctx.textAlign = "right"; ctx.textBaseline = "middle";
      ctx.fillText(v + "%", padL - 5, y);
    });
    if (!data.length) {
      ctx.fillStyle = "rgba(154, 163, 189, 0.9)";
      ctx.font = "12px " + FONT;
      ctx.textAlign = "center";
      ctx.fillText("Add subjects and assessments to see the chart.", padL + plotW / 2, padT + plotH / 2);
      return;
    }
    const n = data.length;
    const bw = Math.min(72, (plotW / n) * 0.55);
    const grad = ctx.createLinearGradient(0, padT, 0, padT + plotH);
    grad.addColorStop(0, "#a855f7");
    grad.addColorStop(1, "#3b6cff");
    data.forEach((s, i) => {
      const x = padL + (i + 0.5) * (plotW / n);
      const h = plotH * (s.cur / 100);
      const bx = x - bw / 2, by = padT + plotH - h;
      const rad = Math.min(6, bw / 2, Math.max(0, h));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(bx, padT + plotH);
      ctx.lineTo(bx, by + rad);
      ctx.quadraticCurveTo(bx, by, bx + rad, by);
      ctx.lineTo(bx + bw - rad, by);
      ctx.quadraticCurveTo(bx + bw, by, bx + bw, by + rad);
      ctx.lineTo(bx + bw, padT + plotH);
      ctx.closePath();
      ctx.fill();
      if (s.goal) {
        const gy = padT + plotH * (1 - s.goal / 100);
        ctx.strokeStyle = "#ffb020";
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(bx - 4, gy); ctx.lineTo(bx + bw + 4, gy); ctx.stroke();
      }
      ctx.fillStyle = "rgba(214, 222, 245, 0.95)";
      ctx.font = "700 11px " + FONT;
      ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
      ctx.fillText(r1(s.cur) + "%", x, by - 6);
      const nm = s.name.length > 12 ? s.name.slice(0, 11) + "…" : s.name;
      ctx.fillStyle = "rgba(154, 163, 189, 0.9)";
      ctx.font = "10px " + FONT;
      ctx.fillText(nm, x, padT + plotH + 16);
    });
    ctx.fillStyle = "rgba(154, 163, 189, 0.75)";
    ctx.font = "9px " + FONT;
    ctx.textAlign = "right";
    ctx.fillText("yellow line = goal", W - 8, 10);
  }

  A.register("grades", {
    title: "Grades",
    icon: ICONS.grades,
    group: "workspace",
    render(root) {
      migrate();
      const subs = A.state.grades || [];
      const cur = subs.map(subjectStats).filter((s) => s.current !== null);
      const overall = cur.length ? cur.reduce((a, s) => a + s.current, 0) / cur.length : null;

      root.innerHTML = '<div class="view-head"><h1 class="view-title">Grades</h1></div>' +
        '<p class="view-sub">Report-card style: categories carry a weight (Formative 30% + Summative 70% = 100), each category averages its assessments, and the subject grade is the total.</p>' +
        '<div class="card" style="margin-bottom:12px"><h2 class="sec-title">Overview</h2>' +
        '<p class="big-num">' + (overall !== null ? r1(overall) + "% average across subjects" : "No scores yet") + "</p>" +
        '<canvas id="grades-chart" style="width:100%" height="210"></canvas></div>' +
        '<div class="form card"><h3 class="sec-title">Add subject</h3>' +
        '<div class="field-row"><div class="field grow"><label for="gs-name">Subject</label><input id="gs-name" type="text" required maxlength="40" placeholder="e.g. Mathematics"></div>' +
        '<div class="field"><label for="gs-goal">Goal %</label><input id="gs-goal" type="number" min="1" max="100" value="85"></div></div>' +
        '<div class="form-actions"><button type="button" class="btn btn-blue" data-action="gr-add-sub">Add subject</button></div></div>' +
        subs.map((sub) => {
          const s = subjectStats(sub);
          const wTotal = r1(s.totalW);
          return '<div class="card grade-sub" style="margin-top:12px"><div class="grade-head">' +
            "<h2 class=\"sec-title\" style=\"margin:0\">" + A.esc(sub.subject) + "</h2>" +
            '<span class="grade-cur">' + (s.current !== null ? r1(s.current) + "%" : "-") + "</span>" +
            '<button class="mini-btn danger" data-action="gr-del-sub" data-id="' + sub.id + '" aria-label="Delete subject">' + ICONS.x(12) + "</button></div>" +
            '<div class="grade-bar"><div class="grade-bar-fill" style="width:' + (s.current || 0).toFixed(1) + '%"></div></div>' +
            '<p class="muted tiny">' + r1(s.gradedW) + "% graded, " + r1(s.remaining) + "% remaining" + (sub.goal ? " - goal " + sub.goal + "%" : "") +
            (Math.abs(wTotal - 100) > 0.05 ? ' - <strong style="color:var(--yellow)">weights total ' + wTotal + "%, aim for 100</strong>" : "") + "</p>" +
            '<div class="grade-cats">' +
            (sub.cats || []).map((cat) => {
              const avg = catAvg(sub, cat);
              const its = (sub.items || []).filter((i) => i.catId === cat.id);
              return '<div class="grade-cat"><div class="grade-cat-head">' +
                "<span><strong>" + A.esc(cat.name) + "</strong></span>" +
                '<span class="muted">' + cat.weight + "%</span>" +
                "<span>" + (avg !== null ? r1(avg) + "%" : "no scores") + "</span>" +
                '<button class="mini-btn danger" data-action="gr-del-cat" data-sub="' + sub.id + '" data-id="' + cat.id + '" aria-label="Delete category">' + ICONS.x(11) + "</button></div>" +
                '<div class="grade-items-sm">' +
                its.map((i) => '<div class="grade-sm-row"><span>' + A.esc(i.name) + "</span><span>" + i.score + "/" + i.max + "</span>" +
                  '<button class="mini-btn danger" data-action="gr-del-item" data-sub="' + sub.id + '" data-id="' + i.id + '" aria-label="Delete assessment">' + ICONS.x(10) + "</button></div>").join("") +
                (its.length ? "" : '<p class="muted tiny">No assessments yet.</p>') +
                "</div>" +
                '<form class="form grade-add" data-sub="' + sub.id + '" data-cat="' + cat.id + '"><div class="field-row">' +
                '<div class="field grow"><label>Assessment</label><input name="g-name" type="text" required maxlength="40" placeholder="e.g. Quiz 1"></div>' +
                '<div class="field"><label>Score</label><input name="g-score" type="number" min="0" step="0.5" required></div>' +
                '<div class="field"><label>Max</label><input name="g-max" type="number" min="1" step="0.5" value="100" required></div></div>' +
                '<div class="form-actions"><button type="submit" class="btn btn-ghost">Add to ' + A.esc(cat.name) + "</button></div></form>" +
                "</div>";
            }).join("") + "</div>" +
            '<form class="form grade-add" data-sub="' + sub.id + '"><div class="field-row">' +
            '<div class="field grow"><label for="gc-name-' + sub.id + '">New category</label><input id="gc-name-' + sub.id + '" name="c-name" type="text" required maxlength="30" placeholder="e.g. Formative"></div>' +
            '<div class="field"><label>Weight %</label><input name="c-weight" type="number" min="0" max="100" step="1" required></div></div>' +
            '<div class="form-actions"><button type="submit" class="btn btn-ghost">Add category</button></div></form>' +
            '<div class="set-row"><label for="g-goal-' + sub.id + '">Goal %</label><input id="g-goal-' + sub.id + '" type="number" min="1" max="100" value="' + (sub.goal || 85) + '" style="width:72px"></div>' +
            needLine(sub) +
            "</div>";
        }).join("") +
        '<p class="muted tiny">Weights are your model of the subject - Formative 30% + Summative 70% is the classic setup. Example: 100 on a 30% category and 70 on a 70% one = 30 + 49 = <strong>79%</strong>.</p>';
      drawChart();
    },
  });

  document.addEventListener("click", (e) => {
    const b = e.target.closest('[data-action="gr-add-sub"],[data-action="gr-del-sub"],[data-action="gr-del-item"],[data-action="gr-del-cat"]');
    if (!b) return;
    const act = b.dataset.action;
    if (act === "gr-add-sub") {
      const name = (A.$("gs-name").value || "").trim();
      if (!name) return;
      const goal = Math.min(100, Math.max(1, parseInt(A.$("gs-goal").value, 10) || 85));
      A.state.grades.push({ id: A.uid(), subject: name, goal, cats: [], items: [] });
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
    else if (act === "gr-del-cat") {
      const sub = A.state.grades.find((x) => x.id === b.dataset.sub);
      if (!sub) return;
      sub.cats = (sub.cats || []).filter((c) => c.id !== b.dataset.id);
      sub.items = (sub.items || []).filter((i) => i.catId !== b.dataset.id);
      A.save();
      A.toast("Category and its assessments removed.");
      A.nav("grades");
    }
  });

  document.addEventListener("submit", (e) => {
    if (!e.target.classList.contains("grade-add")) return;
    e.preventDefault();
    const sub = A.state.grades.find((x) => x.id === e.target.dataset.sub);
    if (!sub) return;
    if (e.target.dataset.cat) {
      // assessment into a category
      const cat = (sub.cats || []).find((c) => c.id === e.target.dataset.cat);
      if (!cat) return;
      const name = (e.target.querySelector("[name=g-name]").value || "").trim();
      const score = parseFloat(e.target.querySelector("[name=g-score]").value);
      const max = Math.max(1, parseFloat(e.target.querySelector("[name=g-max]").value) || 100);
      if (!name || isNaN(score)) return;
      sub.items = sub.items || [];
      sub.items.push({ id: A.uid(), catId: cat.id, name, score, max });
      A.save();
      A.toast("Added to " + cat.name + ".");
    } else {
      // new category
      const name = (e.target.querySelector("[name=c-name]").value || "").trim();
      const weight = Math.min(100, Math.max(0, parseFloat(e.target.querySelector("[name=c-weight]").value) || 0));
      if (!name) return;
      sub.cats = sub.cats || [];
      sub.cats.push({ id: A.uid(), name, weight });
      A.save();
      A.toast("Category added: " + name + " " + weight + "%.");
    }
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
