import { clearProblems, formatProblems, readProblems } from "../../core/diagnostics/problemLog.js";

// The bell lists the latest problems first and loads more on demand (B281).
const PROBLEMS_FIRST = 2;
const PROBLEMS_STEP = 10;
// The "novidades" bell (B113): replaces the start-up update pop-up on the web build.
// A small orange dot shows while there is a note the person has not opened yet.
const SEEN_KEY = "nuvioNewsSeenId";
let entries = [];
let latestId = "";
let modal = null;

function esc(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function readSeen() {
  try {
    return globalThis.localStorage?.getItem(SEEN_KEY) || "";
  } catch {
    return "";
  }
}

function writeSeen(value) {
  try {
    globalThis.localStorage?.setItem(SEEN_KEY, value);
  } catch {
    /* private mode: the dot simply comes back next time */
  }
}

function syncDot() {
  const hasNews = Boolean(latestId) && readSeen() !== latestId;
  document.documentElement.classList.toggle("nv-has-news", hasNews);
}

function closeModal() {
  if (!modal) return;
  const node = modal;
  modal = null;
  node.classList.remove("is-open");
  setTimeout(() => node.remove(), 320);
}

function openModal() {
  if (modal) return;
  modal = document.createElement("div");
  modal.className = "nv-news";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-label", "Novidades");
  modal.innerHTML = `
    <div class="nv-news-panel">
      <header><h2>Novidades</h2><button type="button" class="nv-news-close" aria-label="Fechar">×</button></header>
      <div class="nv-news-list">
        ${
          entries.length
            ? entries
                .map(
                  (entry, index) => `
          <article class="${index === 0 ? "is-latest" : ""}">
            <div class="nv-news-meta"><span>${esc(entry.date)}</span>${index === 0 ? "<b>Novo</b>" : ""}</div>
            <h3>${esc(entry.title)}</h3>
            <ul>${(entry.items || []).map((item) => `<li>${esc(item)}</li>`).join("")}</ul>
          </article>`
                )
                .join("")
            : "<p>Nada de novo por enquanto.</p>"
        }
        <details class="nv-problems">
          <summary>Problemas registrados (${readProblems().length})</summary>
          <pre data-nv-problems-text>${esc(formatProblems(readProblems().slice(0, PROBLEMS_FIRST))) || "Nenhum problema até agora."}</pre>
          <div>
            ${readProblems().length > PROBLEMS_FIRST ? '<button type="button" data-nv-problems-more>Ver mais</button>' : ""}
            <button type="button" data-nv-problems-copy>Copiar tudo</button>
            <button type="button" data-nv-problems-clear>Limpar</button>
          </div>
        </details>
      </div>
    </div>`;
  let shown = PROBLEMS_FIRST;
  modal.addEventListener("click", (event) => {
    const copy = event.target.closest("[data-nv-problems-copy]");
    if (copy) {
      void Promise.resolve(globalThis.navigator?.clipboard?.writeText(formatProblems())).then(
        () => (copy.textContent = "Copiado"),
        () => (copy.textContent = "Não deu para copiar")
      );
      return;
    }
    const more = event.target.closest("[data-nv-problems-more]");
    if (more) {
      const text = more.closest(".nv-problems").querySelector("[data-nv-problems-text]");
      const all = readProblems();
      shown = Math.min(all.length, shown + PROBLEMS_STEP);
      text.textContent = formatProblems(all.slice(0, shown));
      if (shown >= all.length) more.remove();
      return;
    }
    if (event.target.closest("[data-nv-problems-clear]")) {
      clearProblems();
      const box = event.target.closest(".nv-problems");
      box.querySelector("summary").textContent = "Problemas registrados (0)";
      box.querySelector("pre").textContent = "Nenhum problema até agora.";
      return;
    }
    if (event.target === modal || event.target.closest(".nv-news-close")) closeModal();
  });
  document.body.appendChild(modal);
  requestAnimationFrame(() => modal?.classList.add("is-open"));
  if (latestId) writeSeen(latestId);
  syncDot();
}

export const BELL_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9z"/><path d="M10.2 20a2 2 0 0 0 3.6 0"/></svg>';

export function renderNewsBell(className = "") {
  return `<button type="button" class="nv-bell${className ? ` ${className}` : ""}" data-nv-news aria-label="Novidades">${BELL_ICON}<i class="nv-bell-dot"></i></button>`;
}

export async function installWhatsNew() {
  if (typeof document === "undefined") return;
  document.addEventListener(
    "click",
    (event) => {
      if (event.target?.closest?.("[data-nv-news]")) {
        event.preventDefault();
        event.stopPropagation();
        openModal();
      }
    },
    true
  );
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeModal();
  });
  try {
    const response = await fetch("assets/data/novidades.json", { cache: "no-cache" });
    if (response.ok) entries = await response.json();
  } catch {
    entries = [];
  }
  latestId = entries[0]?.id || "";
  // First visit: nothing to announce yet, only later notes light the dot.
  if (latestId && !readSeen()) {
    writeSeen(entries[1]?.id || "");
  }
  syncDot();
}
