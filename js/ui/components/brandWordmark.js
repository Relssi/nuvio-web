import { ThemeStore } from "../../data/local/themeStore.js";

// One logo for every theme (B110): Vip's Club, red and cream.
const BRAND_LOGO = "assets/brand/vips-club-logo.svg";
const BRAND_WORDMARK_ASSETS = Object.freeze({
  GOLD: BRAND_LOGO,
  JADE: BRAND_LOGO,
  ROSE_GOLD: BRAND_LOGO,
  ARCTIC_BLUE: BRAND_LOGO,
  GRAPHITE: BRAND_LOGO
});

function escapeHtml(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export function getBrandWordmarkAsset(themeName = null) {
  const storedThemeName =
    themeName || (typeof window !== "undefined" ? ThemeStore.get()?.themeName : "WHITE");
  const normalizedThemeName = String(storedThemeName || "WHITE")
    .trim()
    .toUpperCase();
  return BRAND_WORDMARK_ASSETS[normalizedThemeName] || BRAND_LOGO;
}

export function syncBrandWordmarks(themeName) {
  if (typeof document === "undefined") return;
  const src = getBrandWordmarkAsset(themeName);
  document.querySelectorAll("[data-theme-brand-wordmark]").forEach((image) => {
    if (image.getAttribute("src") !== src) {
      image.setAttribute("src", src);
    }
  });
}

export function renderBrandWordmarkImage({ className = "", alt = "Vip's Club" } = {}) {
  const safeClassName = className ? ` ${escapeHtml(className)}` : "";
  return `<img src="${getBrandWordmarkAsset()}" class="theme-brand-wordmark${safeClassName}" data-theme-brand-wordmark alt="${escapeHtml(alt)}" />`;
}
