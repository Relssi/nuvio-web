import test from "node:test";
import assert from "node:assert/strict";
import {
  DUB_CUT_NOTICE_MS,
  DUB_CUT_TEXT,
  DUB_CUT_TITLE,
  closeDubCutNotice,
  showDubCutNotice
} from "./dubCutNotice.js";

function fakeDocument() {
  const byId = new Map();
  const element = (tag) => {
    const node = {
      tag,
      id: "",
      className: "",
      textContent: "",
      children: [],
      attributes: {},
      parent: null,
      classList: {
        add(name) {
          node.className = `${node.className} ${name}`.trim();
        }
      },
      get isConnected() {
        return node === body || Boolean(node.parent?.isConnected);
      },
      setAttribute(name, value) {
        node.attributes[name] = value;
      },
      append(...items) {
        for (const item of items) node.appendChild(item);
      },
      appendChild(item) {
        node.children.push(item);
        item.parent = node;
        if (item.id) byId.set(item.id, item);
        return item;
      },
      remove() {
        if (!node.parent) return;
        node.parent.children.splice(node.parent.children.indexOf(node), 1);
        node.parent = null;
        if (byId.get(node.id) === node) byId.delete(node.id);
      }
    };
    return node;
  };
  const body = element("body");
  return { body, createElement: element, getElementById: (id) => byId.get(id) || null };
}

test("B315: a dub of another cut says that a moment of it may fail, and goes away by itself", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const doc = fakeDocument();
  globalThis.document = doc;
  try {
    assert.match(DUB_CUT_TEXT, /duração diferente/);
    assert.match(DUB_CUT_TEXT, /volta ao normal/);
    showDubCutNotice();
    const node = doc.getElementById("nuvio-dub-cut-notice");
    assert.ok(node?.isConnected);
    assert.equal(node.attributes.role, "status");
    assert.deepEqual(
      node.children.map((item) => item.textContent),
      [DUB_CUT_TITLE, DUB_CUT_TEXT]
    );
    // Shown again (another voice): one notice, not two.
    showDubCutNotice();
    assert.equal(doc.body.children.length, 1);
    const again = doc.getElementById("nuvio-dub-cut-notice");
    t.mock.timers.tick(DUB_CUT_NOTICE_MS - 1);
    assert.ok(again.isConnected);
    t.mock.timers.tick(1);
    assert.match(again.className, /is-leaving/);
    t.mock.timers.tick(320);
    assert.equal(again.isConnected, false);
    // The dub turned off: the notice goes with it.
    showDubCutNotice();
    closeDubCutNotice();
    assert.equal(doc.getElementById("nuvio-dub-cut-notice"), null);
  } finally {
    delete globalThis.document;
  }
});
