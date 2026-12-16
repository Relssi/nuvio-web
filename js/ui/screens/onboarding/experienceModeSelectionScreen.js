import { ExperienceModeStore } from "../../../data/local/experienceModeStore.js";
import { LayoutPreferences } from "../../../data/local/layoutPreferences.js";
import { ProfileManager } from "../../../core/profile/profileManager.js";
import { ProfileSettingsSyncService } from "../../../core/profile/profileSettingsSyncService.js";
import { addonRepository } from "../../../data/repository/addonRepository.js";
import { Router } from "../../navigation/routerState.js";
import { ScreenUtils } from "../../navigation/screen.js";
import { renderBrandWordmarkImage } from "../../components/brandWordmark.js";

function escapeHtml(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const LAYOUTS = [
  { id: "modern", name: "Moderno", text: "Destaque grande e fileiras de filmes.", mock: "modern" },
  { id: "grid", name: "Grade", text: "Muitos títulos de uma vez, em grade.", mock: "grid" },
  { id: "classic", name: "Clássico", text: "Fileiras compactas, como na TV.", mock: "classic" }
];

// Same rows on both cards: what Advanced adds is the part Essential greys out.
const FEATURES = [
  { label: "Fontes (addons) e conta", essential: true },
  { label: "Reprodução e legendas", essential: true },
  { label: "Escolher o visual da tela inicial", essential: false },
  { label: "Ordem dos catálogos e coleções", essential: false },
  { label: "Plugins e diagnóstico", essential: false },
  { label: "Todos os ajustes do app", essential: false }
];

const ICON_ESSENTIAL =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 16l.7 1.8L21.5 18.5l-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7z"/></svg>';
const ICON_ADVANCED =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>';
const TICK =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const DASH =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M7 12h10"/></svg>';

function featureList(isAdvanced) {
  return `<ul class="exp-features">${FEATURES.map((feature) => {
    const on = isAdvanced || feature.essential;
    return `<li class="${on ? "is-on" : "is-off"}${isAdvanced && !feature.essential ? " is-extra" : ""}"><i>${on ? TICK : DASH}</i><em>${escapeHtml(feature.label)}</em></li>`;
  }).join("")}</ul>`;
}

function layoutMock(kind) {
  if (kind === "grid") {
    return '<div class="exp-mock exp-mock-grid">' + "<b></b>".repeat(8) + "</div>";
  }
  if (kind === "classic") {
    return '<div class="exp-mock exp-mock-classic"><u></u><u></u><u></u></div>';
  }
  return '<div class="exp-mock exp-mock-modern"><s></s><u></u><u></u></div>';
}

export const ExperienceModeSelectionScreen = {
  step: "mode",

  async mount() {
    this.container = document.getElementById("experienceModeSelection");
    this.step = "mode";
    ScreenUtils.show(this.container);
    this.render();
    this.onClickBound = this.onClick.bind(this);
    this.container.addEventListener("click", this.onClickBound);
    ScreenUtils.setInitialFocus(this.container);
  },

  render() {
    const isLayout = this.step === "layout";
    const modeCards = `
      <button class="experience-mode-card exp-card focusable" data-index="0" data-mode="ESSENTIAL">
        <span class="exp-badge">Recomendado</span>
        <span class="exp-icon">${ICON_ESSENTIAL}</span>
        <strong>Essencial</strong>
        <span class="exp-tag">Simples e pronto para assistir.</span>
        ${featureList(false)}
      </button>
      <button class="experience-mode-card exp-card exp-card-advanced focusable" data-index="1" data-mode="ADVANCED">
        <span class="exp-icon">${ICON_ADVANCED}</span>
        <strong>Avançado</strong>
        <span class="exp-tag">Controle total, do seu jeito.</span>
        ${featureList(true)}
      </button>`;
    const layoutCards = LAYOUTS.map(
      (layout, index) =>
        `<button class="experience-mode-card exp-card focusable" data-index="${index}" data-layout="${layout.id}">${layoutMock(layout.mock)}<strong>${escapeHtml(layout.name)}</strong><span class="exp-tag">${escapeHtml(layout.text)}</span></button>`
    ).join("");
    this.container.innerHTML = `
      <main class="experience-mode-screen">
        ${renderBrandWordmarkImage({ className: "experience-mode-logo" })}
        <h1>${isLayout ? "Como você quer ver a tela inicial?" : "Como você quer usar o app?"}</h1>
        <p>${isLayout ? "Você pode trocar depois, nos ajustes." : "Comece simples ou libere todos os ajustes. Dá para mudar quando quiser."}</p>
        <div class="experience-mode-options ${isLayout ? "is-layout" : ""}">${isLayout ? layoutCards : modeCards}</div>
      </main>`;
  },

  async chooseMode(mode) {
    const profileId = ProfileManager.getActiveProfileId();
    if (mode === "ADVANCED") {
      this.step = "layout";
      this.render();
      ScreenUtils.setInitialFocus(this.container);
      return;
    }
    LayoutPreferences.setForProfile(profileId, { homeLayout: "modern", hasChosenLayout: true });
    ExperienceModeStore.setForProfile(profileId, { mode: "ESSENTIAL" });
    await ProfileSettingsSyncService.push(profileId);
    const addons = await addonRepository.getInstalledAddons().catch(() => []);
    await Router.navigate(
      addons.length ? "profileSelection" : "essentialAddonSetup",
      {},
      {
        replaceHistory: true,
        skipStackPush: true
      }
    );
  },

  async chooseLayout(layout) {
    const profileId = ProfileManager.getActiveProfileId();
    LayoutPreferences.setForProfile(profileId, { homeLayout: layout, hasChosenLayout: true });
    ExperienceModeStore.setForProfile(profileId, { mode: "ADVANCED" });
    await ProfileSettingsSyncService.push(profileId);
    // Depois de escolher modo e visual, a pessoa vai para a escolha de perfil (B156).
    await Router.navigate("profileSelection", {}, { replaceHistory: true, skipStackPush: true });
  },

  async onClick(event) {
    const node = event.target.closest("[data-mode], [data-layout]");
    if (!node) return;
    if (node.dataset.mode) await this.chooseMode(node.dataset.mode);
    if (node.dataset.layout) await this.chooseLayout(node.dataset.layout);
  },

  // FocusEngine owns Back: as on Android TV, the layout step leaves onboarding like the mode step.
  async onKeyDown(event) {
    const code = Number(event?.keyCode || 0);
    if (code === 37 || code === 39) {
      event.preventDefault();
      ScreenUtils.moveFocus(this.container, code === 37 ? -1 : 1);
    } else if (code === 13) {
      event.preventDefault();
      this.container.querySelector(".focusable.focused")?.click();
    }
  },

  cleanup() {
    this.container?.removeEventListener("click", this.onClickBound);
    ScreenUtils.hide(this.container);
  }
};
