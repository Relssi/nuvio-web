// The message in the middle of the screen while the automatic dub starts (B283).
const ID = "nuvio-dub-start-notice";

export function showDubStartNotice(text) {
  const doc = globalThis.document;
  const noop = { update() {}, close() {} };
  if (!doc?.body) return noop;
  doc.getElementById(ID)?.remove();
  const node = doc.createElement("div");
  node.id = ID;
  node.className = "nv-dub-start-notice";
  node.setAttribute("role", "status");
  node.setAttribute("aria-live", "polite");
  node.innerHTML = '<span class="nv-dub-start-spinner" aria-hidden="true"></span><p></p>';
  const label = node.querySelector("p");
  label.textContent = text;
  (doc.getElementById("player") || doc.body).appendChild(node);
  return {
    update(next) {
      if (node.isConnected) label.textContent = next;
    },
    close() {
      node.remove();
    }
  };
}
