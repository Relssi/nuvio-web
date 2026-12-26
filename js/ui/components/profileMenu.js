// The phone's profile menu (B354): what left the bottom bar lives here, next to
// switching profile.
import { Router } from "../navigation/routerState.js";

const icon = (paths) =>
  `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

export function profileMenuEntries(profileName = "") {
  const name = String(profileName)
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  return [
    {
      id: "profileSelection",
      label: "Trocar de perfil",
      icon: icon('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>')
    },
    {
      id: "library",
      label: "Minha biblioteca",
      icon: icon('<path d="M6 3h12v18l-6-4-6 4z"/>')
    },
    {
      id: "downloads",
      label: "Downloads",
      icon: icon('<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>')
    },
    name === "joao" && {
      id: "plugin",
      label: "Addons",
      icon: icon('<path d="M9 4h6v5h5v6h-5v5H9v-5H4V9h5z"/>')
    },
    {
      id: "settings",
      label: "Ajustes",
      icon: icon(
        '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>'
      )
    }
  ].filter(Boolean);
}

export function closeProfileMenu() {
  document.querySelector(".nv-profile-menu")?.remove();
}

export function openProfileMenu(profileName = "") {
  closeProfileMenu();
  const root = document.createElement("div");
  root.className = "nv-profile-menu";
  root.setAttribute("data-native-click", "");
  const downloading = document.documentElement.dataset.nvDownloads || "";
  root.innerHTML = `<div class="nv-profile-card" role="menu" aria-label="Perfil">${profileMenuEntries(
    profileName
  )
    .map(
      (entry) =>
        `<button type="button" role="menuitem" data-menu="${entry.id}">${entry.icon}<span>${entry.label}</span>${
          entry.id === "downloads" && downloading ? `<b>${downloading}</b>` : ""
        }</button>`
    )
    .join("")}</div>`;
  root.addEventListener("click", (event) => {
    event.stopPropagation();
    const id = event.target.closest?.("[data-menu]")?.dataset.menu;
    if (!id && event.target !== root) return;
    closeProfileMenu();
    if (id === "downloads") {
      void import("./downloadsPanel.js").then((panel) => {
        panel.installDownloadsPill();
        panel.openDownloadsPanel();
      });
    } else if (id) Router.navigate(id);
  });
  document.body.appendChild(root);
}
