// The message in the middle of the screen while the automatic dub starts (B283).
// B312: it lists the stages really happening, not a percentage it had to guess.
const ID = "nuvio-dub-start-notice";

function stepNode(doc, step) {
  const item = doc.createElement("li");
  item.className = `nv-dub-start-step is-${step.state}`;
  const mark = doc.createElement("span");
  mark.className = "nv-dub-start-mark";
  mark.setAttribute("aria-hidden", "true");
  const text = doc.createElement("span");
  text.className = "nv-dub-start-text";
  const label = doc.createElement("span");
  label.className = "nv-dub-start-label";
  label.textContent = step.label;
  text.append(label);
  if (step.detail) {
    const detail = doc.createElement("span");
    detail.className = "nv-dub-start-detail";
    detail.textContent = step.detail;
    text.append(detail);
  }
  item.append(mark, text);
  return item;
}

export function showDubStartNotice(text) {
  const doc = globalThis.document;
  const noop = { update() {}, stages() {}, keep() {}, close() {} };
  if (!doc?.body) return noop;
  doc.getElementById(ID)?.remove();
  const node = doc.createElement("div");
  node.id = ID;
  node.className = "nv-dub-start-notice";
  node.setAttribute("role", "status");
  node.setAttribute("aria-live", "polite");
  const head = doc.createElement("div");
  head.className = "nv-dub-start-row";
  const spinner = doc.createElement("span");
  spinner.className = "nv-dub-start-spinner";
  spinner.setAttribute("aria-hidden", "true");
  const title = doc.createElement("p");
  title.className = "nv-dub-start-title";
  head.append(spinner, title);
  const list = doc.createElement("ol");
  list.className = "nv-dub-start-steps";
  const note = doc.createElement("p");
  note.className = "nv-dub-start-note";
  // Why the steps went back (another voice), right under the title.
  node.append(head, note, list);
  // Steps done before the loading itself (waking the server), kept above it.
  let before = [];
  let last = { steps: [], note: "" };
  const draw = (view) => {
    last = view || { steps: [], note: "" };
    const steps = [...before, ...(last.steps || [])];
    list.replaceChildren(...steps.map((step) => stepNode(doc, step)));
    list.hidden = !steps.length;
    // The spinner moves to the step being done once there is one.
    spinner.hidden = steps.some((step) => step.state === "now");
    note.textContent = last.note || "";
    note.hidden = !last.note;
  };
  node.__stages = draw;
  title.textContent = text;
  draw(last);
  (doc.getElementById("player") || doc.body).appendChild(node);
  return {
    update(next) {
      if (node.isConnected) title.textContent = next;
    },
    stages(view) {
      if (node.isConnected) draw(view);
    },
    // A step done before the loading's own steps (B312): stays at the top.
    keep(step) {
      before = [...before.filter((item) => item.key !== step.key), { ...step, state: "done" }];
      const steps = (last.steps || []).filter((item) => item.key !== step.key);
      if (node.isConnected) draw({ ...last, steps });
    },
    close() {
      node.remove();
    }
  };
}
