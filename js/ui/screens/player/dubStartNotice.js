// The message in the middle of the screen while the automatic dub starts (B283).
// B312: it lists the stages really happening, not a percentage it had to guess.
const ID = "nuvio-dub-start-notice";

// One line of the list. It is made once per step and changed in place after
// that: a line made again every second restarted the spinning circle, which
// then jumped back to the top (it flickered, B314).
function stepNode(doc) {
  const item = doc.createElement("li");
  const mark = doc.createElement("span");
  mark.className = "nv-dub-start-mark";
  mark.setAttribute("aria-hidden", "true");
  const text = doc.createElement("span");
  text.className = "nv-dub-start-text";
  const label = doc.createElement("span");
  label.className = "nv-dub-start-label";
  text.append(label);
  item.append(mark, text);
  return { item, text, label, detail: null };
}

function fillStep(doc, line, step) {
  const className = `nv-dub-start-step is-${step.state}`;
  if (line.item.className !== className) line.item.className = className;
  if (line.label.textContent !== step.label) line.label.textContent = step.label;
  if (step.detail) {
    if (!line.detail) {
      line.detail = doc.createElement("span");
      line.detail.className = "nv-dub-start-detail";
      line.text.append(line.detail);
    }
    if (line.detail.textContent !== step.detail) line.detail.textContent = step.detail;
  } else if (line.detail) {
    line.detail.remove();
    line.detail = null;
  }
}

export function showDubStartNotice(text) {
  const doc = globalThis.document;
  const noop = { update() {}, stages() {}, keep() {}, fail() {}, close() {} };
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
  const lines = new Map();
  const draw = (view) => {
    last = view || { steps: [], note: "" };
    const steps = [...before, ...(last.steps || [])];
    const wanted = new Set(steps.map((step) => step.key));
    for (const [key, line] of lines) {
      if (wanted.has(key)) continue;
      line.item.remove();
      lines.delete(key);
    }
    steps.forEach((step, index) => {
      let line = lines.get(step.key);
      if (!line) lines.set(step.key, (line = stepNode(doc)));
      fillStep(doc, line, step);
      // Moved only when the order changes: a moved line restarts its circle.
      if (list.children[index] !== line.item)
        list.insertBefore(line.item, list.children[index] || null);
    });
    const empty = !steps.length;
    if (list.hidden !== empty) list.hidden = empty;
    // The spinner moves to the step being done once there is one.
    const moved = steps.some((step) => step.state === "now");
    if (spinner.hidden !== moved) spinner.hidden = moved;
    const why = last.note || "";
    if (note.textContent !== why) note.textContent = why;
    if (note.hidden !== !why) note.hidden = !why;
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
    // B355: it did not get in: say why and how to try again, then leave.
    fail(reason, { onRetry = null } = {}) {
      if (!doc.body) return;
      title.textContent = "A dublagem não entrou";
      note.textContent = `${reason} O som original continua. Para tentar de novo, ligue a Dublagem automática outra vez.`;
      note.hidden = false;
      list.hidden = true;
      spinner.hidden = true;
      node.className = "nv-dub-start-notice is-failed";
      if (onRetry) {
        const retry = doc.createElement("button");
        retry.type = "button";
        retry.className = "nv-dub-start-retry";
        retry.setAttribute("data-native-click", "");
        retry.textContent = "Tentar de novo";
        retry.addEventListener("click", (event) => {
          event.stopPropagation();
          node.remove();
          onRetry();
        });
        node.append(retry);
      }
      if (!node.isConnected) (doc.getElementById("player") || doc.body).appendChild(node);
      setTimeout(() => node.remove(), 12000);
    },
    close() {
      node.remove();
    }
  };
}
