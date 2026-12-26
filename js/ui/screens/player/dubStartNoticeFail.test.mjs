import test from "node:test";
import assert from "node:assert/strict";
import { showDubStartNotice } from "./dubStartNotice.js";

function fakeDocument() {
  const make = () => ({
    children: [],
    isConnected: false,
    setAttribute() {},
    addEventListener(_, handler) {
      this.click = handler;
    },
    append(...kids) {
      this.children.push(...kids);
    },
    appendChild(kid) {
      kid.isConnected = true;
      this.children.push(kid);
    },
    insertBefore() {},
    remove() {
      this.isConnected = false;
    }
  });
  const body = make();
  return { body, createElement: make, getElementById: () => null };
}

test("a failed dub says why and can be tried again", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  globalThis.document = fakeDocument();
  let retried = 0;
  const notice = showDubStartNotice("Configurando");
  notice.fail("O servidor não respondeu.", { onRetry: () => (retried += 1) });
  const node = globalThis.document.body.children[0];
  assert.match(node.className, /is-failed/);
  const button = node.children.at(-1);
  assert.equal(button.textContent, "Tentar de novo");
  button.click({ stopPropagation() {} });
  assert.equal(retried, 1);
  assert.equal(node.isConnected, false);
  delete globalThis.document;
});
