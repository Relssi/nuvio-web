// The download link(s), shown to be clicked (website, B97). Clicking from code
// after waiting for TorBox is blocked as a popup by the browser, silently.
export function showDownloadLink(
  screen,
  { url = "", filename = "", size = "", loading = false, total = 0, items = null } = {}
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
    title.textContent = `Downloads disponíveis (${items.length})`;

    const list = document.createElement("div");
    list.className = "player-download-list";

    for (const item of items) {
      if (!item?.url) continue;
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

      link.onclick = () => setTimeout(remove, 500);
      list.append(link);
    }

    const close = document.createElement("button");
    close.type = "button";
    close.className = "player-download-close";
    close.textContent = "Fechar";
    close.onclick = remove;

    box.append(title, list, close);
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
