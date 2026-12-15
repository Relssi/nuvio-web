// The download link, shown to be clicked (website, B97). Clicking it from code
// after waiting for TorBox is blocked as a popup by the browser, silently.
export function showDownloadLink(screen, { url = "", filename = "", size = "" } = {}) {
  const host = screen.uiRefs?.aspectToast?.parentElement;
  if (!host || !url) return false;
  host.querySelector(".player-download-box")?.remove();
  const box = document.createElement("div");
  box.className = "player-download-box";
  box.setAttribute("data-native-click", "");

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

  const remove = () => box.remove();
  // After the click, so the browser still follows the link.
  link.onclick = () => setTimeout(remove, 500);
  close.onclick = remove;
  box.append(link, name, close);
  host.append(box);
  return true;
}
