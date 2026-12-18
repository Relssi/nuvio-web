// Updates a part of the page to look like new markup while touching only what
// changed. The quality window used to be rebuilt whole on every answer of an
// add-on or every change of picture quality, which is what made it flicker
// (B229).
export function morphChildren(target, source, keep = null) {
  const keepNode = (node) => Boolean(keep && node.nodeType === 1 && keep(node));
  const oldNodes = Array.from(target.childNodes).filter((node) => !keepNode(node));
  const newNodes = Array.from(source.childNodes);
  const count = Math.max(oldNodes.length, newNodes.length);
  for (let index = 0; index < count; index += 1) {
    const oldNode = oldNodes[index];
    const newNode = newNodes[index];
    if (!newNode) {
      oldNode.remove();
      continue;
    }
    if (!oldNode) {
      target.appendChild(newNode.cloneNode(true));
      continue;
    }
    if (oldNode.nodeType !== newNode.nodeType || oldNode.nodeName !== newNode.nodeName) {
      oldNode.replaceWith(newNode.cloneNode(true));
      continue;
    }
    if (newNode.nodeType === 3) {
      if (oldNode.nodeValue !== newNode.nodeValue) oldNode.nodeValue = newNode.nodeValue;
      continue;
    }
    if (newNode.nodeType !== 1) continue;
    if (oldNode.outerHTML === newNode.outerHTML) continue;
    Array.from(oldNode.attributes).forEach((attr) => {
      if (!newNode.hasAttribute(attr.name)) oldNode.removeAttribute(attr.name);
    });
    Array.from(newNode.attributes).forEach((attr) => {
      if (oldNode.getAttribute(attr.name) !== attr.value)
        oldNode.setAttribute(attr.name, attr.value);
    });
    morphChildren(oldNode, newNode, keep);
  }
}
