import test from "node:test";
import assert from "node:assert/strict";
import { ALIGNED_DUB_STEPS, DubStageTracker, loadingText, serverStageText } from "./dubStages.js";
import { showDubStartNotice } from "./dubStartNotice.js";

test("B312: what the server says it is doing, in the window's words", () => {
  assert.equal(serverStageText({ stage: "abrindo" }), "abrindo o filme e a voz");
  assert.equal(
    serverStageText({ stage: "comparando", part: 1, parts: 1 }),
    "comparando o começo do filme"
  );
  assert.equal(
    serverStageText({ stage: "comparando", part: 2, parts: 3, wide: true }),
    "procurando mais longe no filme (2 de 3)"
  );
  assert.equal(
    serverStageText({ stage: "pontos", part: 2, parts: 4 }),
    "conferindo pontos do filme (2 de 4)"
  );
  assert.equal(
    serverStageText({ stage: "mapa-cortes", part: 1, parts: 2 }),
    "outra versão do filme: cortes achados (1 de 2)"
  );
  assert.equal(
    serverStageText({ stage: "mapa-cortes", part: 0, parts: 1 }),
    "outra versão do filme: achando o corte"
  );
  assert.equal(serverStageText({ stage: "algo-novo" }), "");
  assert.equal(serverStageText(null), "");
});

test("B312: the voice's own loading is what of it is in, not a guess", () => {
  assert.equal(loadingText({ percent: 35 }), "abrindo o áudio");
  assert.equal(loadingText({ percent: 40 }), "0%");
  assert.equal(loadingText({ percent: 70 }), "50%");
  assert.equal(loadingText({ percent: 100 }), "100%");
  assert.equal(
    loadingText({ percent: 95, waitingForPlay: true }),
    "pronto; esperando o vídeo tocar"
  );
});

test("B312: the window follows the voice that went furthest, and the server's words", async () => {
  let clock = 0;
  const views = [];
  const asked = [];
  const tracker = new DubStageTracker({
    steps: ALIGNED_DUB_STEPS,
    voices: 3,
    render: (view) => views.push(view),
    poll: async (jobs) => {
      asked.push(jobs);
      return { "job-1": { stage: "pontos", part: 2, parts: 4, seconds: 9 } };
    },
    now: () => clock
  });
  const first = tracker.voice(0);
  const second = tracker.voice(1);
  first.set("torbox");
  second.set("torbox");
  first.set("check");
  first.job("job-1");
  first.set("sync");
  second.set("check");
  let view = tracker.view();
  assert.deepEqual(
    view.steps.map((step) => step.state),
    ["done", "done", "now", "todo", "todo"]
  );
  assert.equal(view.steps[0].label, "Dublagem aberta");
  assert.equal(view.steps[2].label, "Encaixando a voz no filme");
  assert.equal(view.note, "");
  // The server is asked about the measurings going on, and its words show.
  await tracker.pollNow();
  assert.deepEqual(asked, [["job-1"]]);
  view = tracker.view();
  assert.equal(view.steps[2].detail, "conferindo pontos do filme (2 de 4)");
  assert.equal(view.line, "Encaixando a voz no filme · conferindo pontos do filme (2 de 4)");
  // The seconds of a long step show, from when it began.
  clock = 12000;
  assert.equal(tracker.view().steps[2].detail, "conferindo pontos do filme (2 de 4) · 12s");
  // That voice does not fit: the next one shows, and the window says so.
  first.fail();
  view = tracker.view();
  assert.deepEqual(
    view.steps.map((step) => step.state),
    ["done", "now", "todo", "todo", "todo"]
  );
  assert.equal(view.note, "tentando outra dublagem (2 de 3)");
  // A failed voice is not asked about any more.
  await tracker.pollNow();
  assert.equal(asked.length, 1);
  second.set("sync");
  second.set("make");
  second.loading({ percent: 70 });
  view = tracker.view();
  assert.equal(view.steps[4].state, "now");
  assert.equal(view.steps[4].detail, "50%");
  assert.equal(view.steps[3].label, "Áudio dublado pronto");
  const painted = views.length;
  tracker.stop();
  second.set("load", "x");
  assert.equal(views.length, painted);
});

test("B312: the window in the middle lists the steps, the one being done with its detail", () => {
  const made = [];
  const element = (tag) => {
    const node = {
      tag,
      className: "",
      textContent: "",
      hidden: false,
      children: [],
      attributes: {},
      parent: null,
      moves: 0,
      get isConnected() {
        return node === body || Boolean(node.parent?.isConnected);
      },
      setAttribute(name, value) {
        node.attributes[name] = value;
      },
      insertBefore(item, ref) {
        if (item.parent) item.remove();
        const at = ref ? node.children.indexOf(ref) : -1;
        node.children.splice(at < 0 ? node.children.length : at, 0, item);
        item.parent = node;
        item.moves += 1;
        return item;
      },
      append(...items) {
        for (const item of items) node.insertBefore(item, null);
      },
      appendChild(item) {
        return node.insertBefore(item, null);
      },
      remove() {
        if (!node.parent) return;
        node.parent.children.splice(node.parent.children.indexOf(node), 1);
        node.parent = null;
      }
    };
    made.push(node);
    return node;
  };
  let body = null;
  body = element("body");
  globalThis.document = {
    body,
    createElement: element,
    getElementById: () => null
  };
  try {
    const notice = showDubStartNotice("Configurando sua dublagem, aguarde…");
    const root = body.children[0];
    const [head, note, list] = root.children;
    const spinner = head.children[0];
    assert.equal(head.children[1].textContent, "Configurando sua dublagem, aguarde…");
    assert.equal(list.hidden, true);
    assert.equal(spinner.hidden, false);
    notice.stages({
      steps: [
        {
          key: "server",
          state: "now",
          label: "Ligando o servidor",
          detail: "pode levar até 1 minuto"
        }
      ]
    });
    assert.equal(list.children.length, 1);
    assert.equal(spinner.hidden, true); // the step being done has the spinner
    notice.keep({ key: "server", label: "Servidor ligado" });
    assert.equal(list.children.length, 1);
    assert.equal(list.children[0].className, "nv-dub-start-step is-done");
    assert.equal(spinner.hidden, false);
    notice.stages({
      steps: [
        { key: "torbox", state: "done", label: "Dublagem aberta", detail: "" },
        {
          key: "sync",
          state: "now",
          label: "Encaixando a voz no filme",
          detail: "conferindo pontos do filme (1 de 4)"
        },
        { key: "load", state: "todo", label: "Carregando o áudio", detail: "" }
      ],
      note: "tentando outra dublagem (2 de 4)"
    });
    assert.deepEqual(
      list.children.map((item) => item.className),
      [
        "nv-dub-start-step is-done",
        "nv-dub-start-step is-done",
        "nv-dub-start-step is-now",
        "nv-dub-start-step is-todo"
      ]
    );
    const [, text] = list.children[2].children;
    assert.deepEqual(
      text.children.map((item) => item.textContent),
      ["Encaixando a voz no filme", "conferindo pontos do filme (1 de 4)"]
    );
    assert.equal(list.children[0].children[1].children[0].textContent, "Servidor ligado");
    assert.equal(note.textContent, "tentando outra dublagem (2 de 4)");
    assert.equal(note.hidden, false);
    // B314: the window is painted every second; the lines stay the same ones
    // (a line made again restarted its spinning circle, which flickered).
    const now = list.children[2];
    const moves = list.children.map((item) => item.moves);
    notice.stages({
      steps: [
        { key: "torbox", state: "done", label: "Dublagem aberta", detail: "" },
        {
          key: "sync",
          state: "now",
          label: "Encaixando a voz no filme",
          detail: "conferindo pontos do filme (2 de 4) · 6s"
        },
        { key: "load", state: "todo", label: "Carregando o áudio", detail: "" }
      ],
      note: "tentando outra dublagem (2 de 4)"
    });
    assert.equal(list.children[2], now);
    assert.deepEqual(
      list.children.map((item) => item.moves),
      moves
    );
    assert.equal(
      now.children[1].children[1].textContent,
      "conferindo pontos do filme (2 de 4) · 6s"
    );
    // The next step starts: the same lines change state, nothing is made again.
    notice.stages({
      steps: [
        { key: "torbox", state: "done", label: "Dublagem aberta", detail: "" },
        { key: "sync", state: "done", label: "Voz encaixada no filme", detail: "" },
        { key: "load", state: "now", label: "Carregando o áudio", detail: "50%" }
      ]
    });
    assert.equal(list.children[2], now);
    assert.equal(now.className, "nv-dub-start-step is-done");
    assert.equal(now.children[1].children.length, 1);
    assert.equal(list.children[3].className, "nv-dub-start-step is-now");
    assert.deepEqual(
      list.children.map((item) => item.moves),
      moves
    );
    assert.equal(note.hidden, true);
    notice.close();
    assert.equal(root.isConnected, false);
  } finally {
    delete globalThis.document;
  }
});
