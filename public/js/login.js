"use strict";
const $ = id => document.getElementById(id);
let setup = false;
fetch("/api/status").then(r => r.json()).then(s => {
  setup = s.needs_setup;
  if (setup) {
    $("title").textContent = "Create your admin login";
    $("sub").textContent = s.setup_enabled ? "First-time setup: enter the setup key from your Cloudflare secrets, then choose your admin username and password." : "The server secrets SETUP_KEY and PEPPER are not set yet. Follow the deploy guide, step “Set the secrets”.";
    ["keyRow", "nameRow", "hint", "pw2Row"].forEach(i => $(i).classList.remove("hidden"));
    $("go").textContent = "Create admin login";
    document.querySelector("[name=password]").autocomplete = "new-password";
  }
}).catch(() => { $("err").textContent = "Cannot reach the server."; });
$("f").addEventListener("submit", async e => {
  e.preventDefault(); $("err").textContent = "";
  const d = Object.fromEntries(new FormData(e.target));
  $("go").disabled = true;
  try {
    const call = (url, b) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "X-Requested-With": "fetch" }, body: JSON.stringify(b) }).then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || "Failed"); return j; });
    if (setup) {
      if (d.password !== d.password2) throw new Error("The two passwords do not match");
      await call("/api/setup", { setup_key: d.setup_key, username: d.username, password: d.password, displayName: d.displayName });
    }
    await call("/api/login", { username: d.username, password: d.password });
    location.href = "/";
  } catch (x) { $("err").textContent = x.message; $("go").disabled = false; }
});
if (window.gsap && !matchMedia("(prefers-reduced-motion: reduce)").matches)
  gsap.from(".auth__card", { y: 24, opacity: 0, duration: .8, ease: "power3.out" });

$("btnTheme").addEventListener("click", () => Theme.toggle());
