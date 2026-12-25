import test from "node:test";
import assert from "node:assert/strict";
import {
  armTvBrowserFullscreen,
  requestTvFullscreen,
  showFullscreenConfirmation
} from "./castFullscreen.js";

test("a silent refusal (old TV browser) is not reported as fullscreen", async () => {
  assert.equal(
    await requestTvFullscreen({ documentElement: { webkitRequestFullscreen: () => {} } }),
    false
  );
  const doc = {};
  doc.documentElement = {
    webkitRequestFullscreen: () => {
      doc.webkitFullscreenElement = doc.documentElement;
    }
  };
  assert.equal(await requestTvFullscreen(doc), true);
});

test("on a TV browser the first key, not Back, enters fullscreen", async () => {
  const listeners = {};
  const win = {
    navigator: {
      userAgent: "Mozilla/5.0 (SMART-TV; Linux; Tizen 5.0) SamsungBrowser/2.2 TV Safari"
    },
    addEventListener: (type, fn) => (listeners[type] = fn),
    removeEventListener: (type) => delete listeners[type]
  };
  let calls = 0;
  const doc = {};
  doc.documentElement = {
    requestFullscreen: async () => {
      calls += 1;
    }
  };
  assert.equal(armTvBrowserFullscreen({ navigator: { userAgent: "Chrome" } }, doc), false);
  assert.equal(armTvBrowserFullscreen(win, doc), true);
  listeners.keydown({ keyCode: 10009 });
  assert.equal(calls, 0);
  listeners.keydown({ keyCode: 13 });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(calls, 1);
  assert.deepEqual(Object.keys(listeners), []);
});

test("requests fullscreen and reports denied or unsupported requests", async () => {
  assert.equal(await requestTvFullscreen({ fullscreenElement: {} }), true);
  assert.equal(await requestTvFullscreen({ documentElement: {} }), false);
  assert.equal(
    await requestTvFullscreen({
      documentElement: {
        requestFullscreen: async () => {
          throw Error("activation required");
        }
      }
    }),
    false
  );
  let entered = false;
  const doc = {
    documentElement: {
      requestFullscreen: async () => {
        entered = true;
      }
    }
  };
  assert.equal(await requestTvFullscreen(doc), true);
  assert.equal(entered, true);
});

test("TV confirmation retries from the actual button click", async () => {
  let listener;
  let focused = false;
  let removed = false;
  let result;
  const button = {
    setAttribute() {},
    addEventListener(_type, fn) {
      listener = fn;
    },
    focus() {
      focused = true;
    },
    remove() {
      removed = true;
    }
  };
  const doc = {
    querySelector: () => null,
    createElement: () => button,
    body: { appendChild() {} },
    documentElement: { requestFullscreen: async () => {} }
  };
  showFullscreenConfirmation((success) => {
    result = success;
  }, doc);
  assert.equal(focused, true);
  assert.match(button.textContent, /pressione OK/i);
  await listener();
  assert.equal(removed, true);
  assert.equal(result, true);
});
