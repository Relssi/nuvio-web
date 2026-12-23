export async function requestTvFullscreen(doc = globalThis.document) {
  if (!doc) return false;
  if (doc.fullscreenElement || doc.webkitFullscreenElement) return true;
  const root = doc.documentElement;
  const request = root?.requestFullscreen || root?.webkitRequestFullscreen;
  if (!request) return false;
  try {
    await request.call(root);
    return true;
  } catch (_) {
    return false;
  }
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
