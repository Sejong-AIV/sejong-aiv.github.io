"use strict";

// Loaded synchronously in the Korean head only. Never redirect previews or history traversals.
(() => {
  if (window.top !== window || location.protocol === "file:") return;
  if (performance.getEntriesByType("navigation")[0]?.type === "back_forward") return;

  let choice;
  try {
    choice = localStorage.getItem("aiv.language");
  } catch {
    try { choice = sessionStorage.getItem("aiv.language"); } catch {}
  }
  // A browser that blocks both stores must still let the visitor switch to Korean.
  if (!choice && document.referrer) {
    const source = new URL(document.referrer);
    const english = new URL("en/", location.href);
    if (source.origin === english.origin && source.pathname.startsWith(english.pathname)) return;
  }
  const first = navigator.languages?.[0] || navigator.language || "";
  if (choice === "ko" || (choice !== "en" && !/^en(?:-|$)/i.test(first))) return;

  const target = new URL(document.currentScript.dataset.english, location.href);
  if (location.pathname.endsWith("/")) target.pathname = target.pathname.replace(/index\.html$/, "");
  target.search = location.search;
  target.hash = location.hash;
  location.replace(target.href);
})();
