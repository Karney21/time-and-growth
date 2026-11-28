// boot.js — final wiring: fills nav icons, float layer, sidebar globe, badges

(function () {
  const A = window.App;

  function initFloats() {
    const layer = document.getElementById("float-layer");
    const colors = ["--blue", "--yellow", "--red", "--purple", "--green", "--teal"];
    let html = "";
    for (let i = 0; i < 20; i++) {
      const left = 3 + Math.random() * 92;
      const top = 3 + Math.random() * 90;
      const size = 16 + Math.floor(Math.random() * 24);
      const dur = 16 + Math.random() * 22;
      const delay = -Math.random() * dur;
      const anim = i % 2 === 0 ? "driftA" : "driftB";
      const color = colors[i % colors.length];
      const op = (0.14 + Math.random() * 0.16).toFixed(2);
      html += '<span class="float-item" style="left:' + left + "%;top:" + top + "%;width:" + size + "px;height:" + size +
        "px;color:var(" + color + ");opacity:" + op + ";animation:" + anim + " " + dur.toFixed(1) + "s linear " + delay.toFixed(1) + 's infinite">' +
        '<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        FLOAT_ICONS[i % FLOAT_ICONS.length] + "</svg></span>";
    }
    layer.innerHTML = html;
  }

  window.addEventListener("DOMContentLoaded", () => {
    // static icon spans (data-ico)
    document.querySelectorAll("[data-ico]").forEach((span) => {
      const name = span.dataset.ico;
      if (ICONS[name]) span.innerHTML = ICONS[name](16);
    });

    // sidebar nav icons from the view registry
    document.querySelectorAll("#sidebar .nav-item").forEach((btn) => {
      const id = btn.dataset.view;
      const def = A.viewsRef()[id];
      if (def && def.icon) btn.querySelector(".nav-ico").innerHTML = def.icon(16);
    });

    initFloats();
    window.Globe.mount("side-globe", { size: 72, points: 150, radius: 26, interactive: false, orbits: false });
    A.updateBadges();

    // offline app: register the service worker (secure origins only)
    if ("serviceWorker" in navigator && location.protocol === "https:") {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    }

    // personal accent color from Settings
    if (window.Accents) window.Accents.apply();

    // scroll craft: top-right pop-out controller
    const craft = document.getElementById("scroll-craft");
    const up = document.getElementById("sc-up");
    const down = document.getElementById("sc-down");
    if (craft && up && down) {
      up.innerHTML = ICONS.chevU(14);
      down.innerHTML = ICONS.chevD(14);
      const toggle = document.getElementById("sc-toggle");
      const setToggleIcon = () => {
        const collapsed = craft.classList.contains("collapsed");
        toggle.innerHTML = collapsed ? ICONS.scroll(16) : ICONS.x(14);
        toggle.setAttribute("aria-expanded", collapsed ? "false" : "true");
        toggle.setAttribute("aria-label", collapsed ? "Pop out scroll controls" : "Hide scroll controls");
      };
      setToggleIcon();
      toggle.addEventListener("click", () => {
        craft.classList.toggle("collapsed");
        setToggleIcon();
      });
      const fill = document.getElementById("sc-fill");
      const upd = () => {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        const pct = max > 0 ? Math.min(1, window.scrollY / max) : 0;
        if (fill) fill.style.height = Math.max(8, Math.round(pct * 100)) + "%";
        up.disabled = window.scrollY < 10;
        down.disabled = window.scrollY >= max - 10;
      };
      window.addEventListener("scroll", upd, { passive: true });
      window.addEventListener("resize", upd);
      up.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
      down.addEventListener("click", () => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "smooth" }));
      upd();
    }
  });
})();
