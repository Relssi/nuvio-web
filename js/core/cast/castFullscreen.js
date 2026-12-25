export async function requestTvFullscreen(doc = globalThis.document) {
  if (!doc) return false;
  if (doc.fullscreenElement || doc.webkitFullscreenElement) return true;
  const root = doc.documentElement;
  const request = root?.requestFullscreen || root?.webkitRequestFullscreen;
  if (!request) return false;
  try {
    const pending = request.call(root);
    if (pending && typeof pending.then === "function") {
      await pending;
      return true;
    }
    // B342: old TV browsers return nothing and refuse in silence, so look at the screen.
    await new Promise((resolve) => setTimeout(resolve, 600));
    return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
  } catch (_) {
    return false;
  }
}

// Back / return / exit keys keep their own job (Escape, Backspace, webOS, Tizen).
const BACK_KEYS = [8, 27, 461, 10009, 10182];

// B343: a web page may only enter fullscreen from a key or click on the TV itself,
// so the first one does it, whatever it was pressed for.
export function armTvBrowserFullscreen(win = globalThis.window, doc = globalThis.document) {
  const agent = String(win?.navigator?.userAgent || "").toLowerCase();
  if (agent.indexOf("samsungbrowser") === -1 || agent.indexOf("smart-tv") === -1) return false;
  const enter = (event) => {
    if (BACK_KEYS.indexOf(event.keyCode) !== -1) return;
    void requestTvFullscreen(doc).then((success) => {
      if (!success) return;
      win.removeEventListener("keydown", enter, true);
      win.removeEventListener("click", enter, true);
      doc.querySelector?.("[data-cast-fullscreen-confirm]")?.remove();
    });
  };
  win.addEventListener("keydown", enter, true);
  win.addEventListener("click", enter, true);
  return true;
}

export function showFullscreenConfirmation(onConfirm, doc = globalThis.document) {
  if (!doc?.body) return;
  doc.querySelector("[data-cast-fullscreen-confirm]")?.remove();
  const button = doc.createElement("button");
  button.type = "button";
  button.className = "nv-cast-fullscreen-confirm";
  button.setAttribute("data-cast-fullscreen-confirm", "");
  button.setAttribute("data-native-click", "");
  button.textContent = "Pressione OK para tela cheia";
  button.addEventListener("click", async () => {
    const success = await requestTvFullscreen(doc);
    if (success) button.remove();
    else button.textContent = "Tela cheia indisponível neste navegador";
    onConfirm(success);
  });
  doc.body.appendChild(button);
  button.focus();
}
