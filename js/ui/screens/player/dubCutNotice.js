// B315: a dub of another cut of the film (the server's map, B310) is longer or
// shorter than the film. Where its parts do not match, the film's own sound
// plays for a moment. Said when it starts, so that moment is not taken for a
// dub that broke.
const ID = "nuvio-dub-cut-notice";
export const DUB_CUT_NOTICE_MS = 10000;
export const DUB_CUT_TITLE = "Dublagem ligada";
export const DUB_CUT_TEXT =
  "A dublagem e o filme têm duração diferente. Em alguma parte do filme a dublagem pode falhar por um momento, mas volta ao normal sozinha.";

export function closeDubCutNotice() {
  globalThis.document?.getElementById?.(ID)?.__close?.();
}

export function showDubCutNotice({ ms = DUB_CUT_NOTICE_MS } = {}) {
  const doc = globalThis.document;
  if (!doc?.body) return { close() {} };
  closeDubCutNotice();
  const node = doc.createElement("div");
  node.id = ID;
  node.className = "nv-dub-cut-notice";
  node.setAttribute("role", "status");
  node.setAttribute("aria-live", "polite");
  const title = doc.createElement("p");
  title.className = "nv-dub-cut-title";
  title.textContent = DUB_CUT_TITLE;
  const text = doc.createElement("p");
  text.className = "nv-dub-cut-text";
  text.textContent = DUB_CUT_TEXT;
  node.append(title, text);
  (doc.getElementById("player") || doc.body).appendChild(node);
  let timer = null;
  let leaving = null;
  const remove = () => {
    clearTimeout(timer);
    clearTimeout(leaving);
    node.remove();
  };
  const close = () => {
    clearTimeout(timer);
    if (!node.isConnected || leaving) return;
    node.classList.add("is-leaving");
    leaving = setTimeout(remove, 320);
  };
  node.__close = remove;
  timer = setTimeout(close, Math.max(1000, Number(ms) || DUB_CUT_NOTICE_MS));
  return { close };
}
