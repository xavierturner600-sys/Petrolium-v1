"use strict";
// Light / dark / auto theme. Loaded in <head> so the right theme is set before the page paints.
(function () {
  const KEY = "theme", root = document.documentElement;
  const mq = matchMedia("(prefers-color-scheme: dark)"), RM = matchMedia("(prefers-reduced-motion: reduce)");
  const read = () => { try { const v = localStorage.getItem(KEY); return v === "light" || v === "dark" ? v : "system"; } catch (e) { return "system"; } };
  const resolve = m => m === "system" ? (mq.matches ? "dark" : "light") : m;
  let mode = read(), timer, smokeOrigin = { x: innerWidth / 2, y: innerHeight / 2 };
  document.addEventListener("click", e => {
    const trigger = e.target.closest("#btnTheme, #themeSeg");
    if (trigger) {
      const r = trigger.getBoundingClientRect();
      smokeOrigin = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }
  }, true);
  function smokeReveal() {
    if (RM.matches) return;
    const layer = document.createElement("div");
    layer.className = "theme-smoke-reveal";
    layer.setAttribute("aria-hidden", "true");
    layer.style.setProperty("--smoke-x", smokeOrigin.x + "px");
    layer.style.setProperty("--smoke-y", smokeOrigin.y + "px");
    document.body.appendChild(layer);
    layer.addEventListener("animationend", () => layer.remove(), { once: true });
  }
  function paint(t, animate) {
    if (animate && !RM.matches) {
      root.classList.add("theme-anim");
      clearTimeout(timer);
      timer = setTimeout(() => root.classList.remove("theme-anim"), 1100);
      smokeReveal();
    }
    root.dataset.theme = t;
    const m = document.querySelector("meta[name=theme-color]"); if (m) m.content = t === "dark" ? "#0f1612" : "#5ea86f";
    document.dispatchEvent(new CustomEvent("themechange", { detail: { mode, theme: t } }));
  }
  paint(resolve(mode), false);
  mq.addEventListener("change", () => { if (mode === "system") paint(resolve(mode), true); });
  addEventListener("storage", e => { if (e.key === KEY) { mode = read(); paint(resolve(mode), true); } });
  window.Theme = {
    mode: () => mode,
    set(m) { mode = m; try { m === "system" ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, m); } catch (e) { } paint(resolve(m), true); },
    toggle() { this.set(root.dataset.theme === "dark" ? "light" : "dark"); }
  };
})();
