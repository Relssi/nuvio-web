// The download link(s), shown to be clicked (website, B97). Clicking from code
// after waiting for TorBox is blocked as a popup by the browser, silently.
export function showDownloadLink(
  screen,
  {
    url = "",
    filename = "",
    size = "",
    loading = false,
    total = 0,
    items = null,
    onPick = null
  } = {}
) {
  const host = screen.uiRefs?.aspectToast?.parentElement;
  if (!host) return false;
  host.querySelector(".player-download-box")?.remove();

  const box = document.createElement("div");
  box.className = "player-download-box";
  box.setAttribute("data-native-click", "");
  const remove = () => box.remove();

  if (loading) {
    const title = document.createElement("div");
    title.className = "player-download-title";
    title.textContent = "Verificando downloads disponíveis...";

    const status = document.createElement("div");
    status.className = "player-download-status";
    status.textContent =
      total > 1 ? `Checando ${total} fontes disponíveis...` : "Preparando link direto...";

    const close = document.createElement("button");
    close.type = "button";
    close.className = "player-download-close";
    close.textContent = "Cancelar";
    close.onclick = remove;

    box.append(title, status, close);
    host.append(box);
    return true;
  }

  if (Array.isArray(items) && items.length > 0) {
    const title = document.createElement("div");
    title.className = "player-download-title";

    const list = document.createElement("div");
    list.className = "player-download-list";

    const qualities = ["4K", "1080p", "720p"].filter((q) =>
      items.some((item) => item?.quality === q)
    );
    const hasPtBr = items.some((item) => item?.isPtBr);
    const filterDefs = [
      { id: "all", label: "Todos" },
      ...qualities.map((q) => ({ id: q, label: q })),
      ...(hasPtBr ? [{ id: "pt-br", label: "PT-BR" }] : [])
    ];

    let activeFilter = "all";
    const filtersBar = document.createElement("div");
    filtersBar.className = "player-download-filters";

    const renderList = () => {
      const visible = items.filter((item) => {
        if (!item?.url) return false;
        if (activeFilter === "all") return true;
        if (activeFilter === "pt-br") return Boolean(item.isPtBr);
        return item.quality === activeFilter;
      });
      title.textContent = `Downloads disponíveis (${visible.length})`;
      list.innerHTML = "";
      for (const item of visible) {
        const link = document.createElement("a");
        link.className = "player-download-option";
        link.href = item.url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        if (item.filename) link.download = item.filename;

        const top = document.createElement("div");
        top.className = "player-download-option-top";

        const label = document.createElement("span");
        label.className = "player-download-option-label";
        label.textContent = item.label || (item.size ? `Baixar (${item.size})` : "Baixar arquivo");
        top.append(label);

        if (item.badge) {
          const badge = document.createElement("span");
          badge.className = "player-download-badge";
          badge.textContent = item.badge;
          top.append(badge);
        }

        link.append(top);
        if (item.filename) {
          const sub = document.createElement("div");
          sub.className = "player-download-option-sub";
          sub.textContent = item.filename;
          link.append(sub);
        }

        // The tap adds it to the download queue (B326); the link stays as a
        // fallback when the queue is not available.
        link.onclick = (event) => {
          if (typeof onPick === "function" && item.source) {
            event.preventDefault();
            onPick(item);
          }
          setTimeout(remove, 500);
        };
        list.append(link);
      }
      filtersBar.querySelectorAll(".player-download-filter-btn").forEach((btn) => {
        btn.classList.toggle("is-active", btn.dataset.filter === activeFilter);
      });
    };

    if (filterDefs.length > 1) {
      for (const def of filterDefs) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "player-download-filter-btn";
        btn.dataset.filter = def.id;
        btn.textContent = def.label;
        btn.onclick = () => {
          activeFilter = def.id;
          renderList();
        };
        filtersBar.append(btn);
      }
    }

    renderList();

    const close = document.createElement("button");
    close.type = "button";
    close.className = "player-download-close";
    close.textContent = "Fechar";
    close.onclick = remove;

    if (filterDefs.length > 1) {
      box.append(title, filtersBar, list, close);
    } else {
      box.append(title, list, close);
    }
    host.append(box);
    return true;
  }

  if (!url) return false;
  const link = document.createElement("a");
  link.className = "player-download-link";
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  if (filename) link.download = filename;
  link.textContent = size ? `Baixar arquivo (${size})` : "Baixar arquivo";

  const name = document.createElement("div");
  name.className = "player-download-name";
  name.textContent = filename;

  const close = document.createElement("button");
  close.type = "button";
  close.className = "player-download-close";
  close.textContent = "Fechar";

  // After the click, so the browser still follows the link.
  link.onclick = () => setTimeout(remove, 500);
  close.onclick = remove;
  box.append(link, name, close);
  host.append(box);
  return true;
}
