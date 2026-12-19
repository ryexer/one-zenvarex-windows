"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("OneZenvarexDesktop", {
  isDesktop: true,
  platform: process.platform
});

function reportTheme() {
  try {
    const docEl = document.documentElement;
    if (!docEl) return;
    let theme = docEl.getAttribute("data-zx-theme");
    if (theme !== "dark" && theme !== "light") {
      theme = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
    ipcRenderer.send("zx:lms-theme", theme);
  } catch (_) {}
}

window.addEventListener("DOMContentLoaded", () => {
  reportTheme();
  try {
    const obs = new MutationObserver(reportTheme);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-zx-theme"] });
  } catch (_) {}
});

window.addEventListener("load", reportTheme);
