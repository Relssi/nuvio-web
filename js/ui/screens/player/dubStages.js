// B312: the dub's loading window shows the stages that are really happening, the
// server's own among them, instead of a percentage it had to guess. On iPhone the
// old one stayed at 0% for the whole measuring ("Tigre de papel não saiu de 0%")
// and then jumped to the end.

export const DUB_STEP_LABELS = {
  server: { now: "Ligando o servidor", done: "Servidor ligado" },
  torbox: { now: "Abrindo a dublagem no TorBox", done: "Dublagem aberta" },
  check: { now: "Conferindo a língua e a duração", done: "Língua e duração conferidas" },
  sync: { now: "Encaixando a voz no filme", done: "Voz encaixada no filme" },
  make: { now: "Preparando o áudio dublado", done: "Áudio dublado pronto" },
  load: { now: "Carregando o áudio", done: "Áudio carregado" }
};

// Where the server measures and makes the voice (iPhone, iPad), and elsewhere.
export const ALIGNED_DUB_STEPS = ["torbox", "check", "sync", "make", "load"];
export const PLAIN_DUB_STEPS = ["torbox", "load"];

function partOf(progress) {
  const part = Number(progress?.part);
  const parts = Number(progress?.parts);
  return parts > 1 && part >= 0 ? ` (${part} de ${parts})` : "";
}

// What the server says it is doing (dubsync.tell), in the window's words.
export function serverStageText(progress) {
  switch (progress?.stage) {
    case "abrindo":
      return "abrindo o filme e a voz";
    case "comparando":
      return progress.wide
        ? `procurando mais longe no filme${partOf(progress)}`
        : "comparando o começo do filme";
    case "pontos":
      return `conferindo pontos do filme${partOf(progress)}`;
    case "mapa-censo":
      return "outra versão do filme: olhando o filme todo";
    case "mapa-cortes":
      return Number(progress.parts) > 1
        ? `outra versão do filme: cortes achados${partOf(progress)}`
        : "outra versão do filme: achando o corte";
    case "mapa-conferindo":
      return "outra versão do filme: conferindo os trechos";
    case "pronto":
      return "encaixe achado";
    case "falhou":
      return "essa voz não encaixou";
    default:
      return "";
  }
}

// The loading of the voice itself: how much of what it needs is in (DubAudioSync's
// preloadProgress is 40% once the voice opens, 100% once enough of it loaded).
export function loadingText({ percent, waitingForPlay = false } = {}) {
  if (waitingForPlay) return "pronto; esperando o vídeo tocar";
  const value = Number(percent);
  if (!Number.isFinite(value) || value < 40) return "abrindo o áudio";
  return `${Math.round(((Math.min(100, value) - 40) / 60) * 100)}%`;
}

const SHOW_SECONDS_AFTER_S = 5;
const TICK_MS = 1000;

// One loading of the dub: up to four voices at the same time (B306), each at its
// own step. The window shows the voice that went furthest.
export class DubStageTracker {
  constructor({
    steps = ALIGNED_DUB_STEPS,
    voices = 1,
    render = () => {},
    poll = null,
    pollMs = 1500,
    now = () => Date.now()
  } = {}) {
    this.steps = steps;
    this.total = Math.max(1, Number(voices) || 1);
    this.render = render;
    this.poll = poll;
    this.pollMs = pollMs;
    this.now = now;
    this.entries = new Map();
    this.handles = new Map();
    this.timer = null;
    this.polling = false;
    this.lastPoll = 0;
    this.stopped = false;
  }

  entry(index) {
    if (!this.entries.has(index))
      this.entries.set(index, {
        index,
        step: null,
        detail: "",
        job: "",
        failed: false,
        since: this.now(),
        server: null
      });
    return this.entries.get(index);
  }

  // What one voice's loading tells: set(step, detail), job(id), loading(progress), fail().
  voice(index) {
    if (!this.handles.has(index)) {
      this.handles.set(index, {
        set: (step, detail = "") => this.set(index, step, detail),
        job: (id) => {
          this.entry(index).job = String(id || "");
        },
        loading: (progress) => this.set(index, "load", loadingText(progress)),
        fail: () => this.fail(index)
      });
    }
    return this.handles.get(index);
  }

  set(index, step, detail = "") {
    if (this.stopped || !this.steps.includes(step)) return;
    const entry = this.entry(index);
    if (entry.step !== step) {
      entry.since = this.now();
      if (step !== "sync") entry.server = null;
    }
    entry.step = step;
    entry.detail = String(detail || "");
    entry.failed = false;
    this.paint();
  }

  fail(index) {
    if (this.stopped) return;
    this.entry(index).failed = true;
    this.paint();
  }

  current() {
    let best = null;
    for (const entry of this.entries.values()) {
      if (entry.failed || entry.step == null) continue;
      const at = this.steps.indexOf(entry.step);
      const bestAt = best ? this.steps.indexOf(best.step) : -1;
      if (at > bestAt || (at === bestAt && entry.index < best.index)) best = entry;
    }
    return best;
  }

  detailOf(entry) {
    const said = entry.step === "sync" && entry.server ? serverStageText(entry.server) : "";
    const text = said || entry.detail;
    const seconds = Math.floor((this.now() - entry.since) / 1000);
    const clock = seconds >= SHOW_SECONDS_AFTER_S ? `${seconds}s` : "";
    return [text, clock].filter(Boolean).join(" · ");
  }

  view() {
    const voice = this.current();
    const at = voice ? this.steps.indexOf(voice.step) : -1;
    const failed = [...this.entries.values()].filter((entry) => entry.failed).length;
    const steps = this.steps.map((key, k) => {
      const labels = DUB_STEP_LABELS[key];
      const state = k < at ? "done" : k === at ? "now" : "todo";
      return {
        key,
        state,
        label: state === "done" ? labels.done : labels.now,
        detail: state === "now" ? this.detailOf(voice) : ""
      };
    });
    const now = steps.find((step) => step.state === "now");
    return {
      steps,
      note:
        failed && this.total > 1
          ? `tentando outra dublagem (${Math.min(this.total, failed + 1)} de ${this.total})`
          : "",
      line: now ? [now.label, now.detail].filter(Boolean).join(" · ") : ""
    };
  }

  paint() {
    if (this.stopped) return;
    try {
      this.render(this.view());
    } catch (_) {
      // The window may be gone; the loading goes on.
    }
  }

  start() {
    if (this.timer || this.stopped) return this;
    this.paint();
    this.timer = setInterval(() => {
      this.paint();
      if (this.now() - this.lastPoll >= this.pollMs) void this.pollNow();
    }, TICK_MS);
    return this;
  }

  // Asks the server what the measurings still running are doing.
  async pollNow() {
    if (!this.poll || this.polling || this.stopped) return;
    const waiting = [...this.entries.values()].filter(
      (entry) => !entry.failed && entry.step === "sync" && entry.job
    );
    if (!waiting.length) return;
    this.polling = true;
    this.lastPoll = this.now();
    try {
      const answer = await this.poll(waiting.map((entry) => entry.job));
      for (const entry of waiting) {
        const said = answer?.[entry.job];
        if (said?.stage && entry.step === "sync") entry.server = said;
      }
    } catch (_) {
      // No answer says nothing: the steps already shown stay.
    } finally {
      this.polling = false;
    }
    this.paint();
  }

  stop() {
    this.stopped = true;
    clearInterval(this.timer);
    this.timer = null;
  }
}

// Shows nothing and keeps nothing: for loadings no window follows.
export const NO_DUB_STAGE = Object.freeze({
  set() {},
  job() {},
  loading() {},
  fail() {}
});
