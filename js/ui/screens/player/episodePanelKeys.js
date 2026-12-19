const keyNames = {
  ArrowLeft: "left",
  Left: "left",
  ArrowRight: "right",
  Right: "right",
  ArrowUp: "up",
  Up: "up",
  ArrowDown: "down",
  Down: "down",
  Enter: "select",
  NumpadEnter: "select",
  Return: "select",
  Select: "select",
  Accept: "select",
  OK: "select",
  DPadCenter: "select",
  " ": "select",
  Spacebar: "select"
};

const keyCodes = {
  37: "left",
  38: "up",
  39: "right",
  40: "down",
  19: "up",
  20: "down",
  21: "left",
  22: "right",
  13: "select",
  23: "select",
  32: "select",
  66: "select",
  16777220: "select",
  16777221: "select"
};

export function episodePanelKey(event) {
  const named = event?.keyName || event?.detail?.keyName;
  if (
    [event?.key, named, event?.code].some((value) =>
      /^(Media|Pause$|Play$)/i.test(String(value || ""))
    )
  )
    return null;
  const lookup = (name) =>
    Object.prototype.hasOwnProperty.call(keyNames, name) ? keyNames[name] : null;
  return (
    lookup(event?.key) ||
    lookup(named) ||
    lookup(event?.code) ||
    keyCodes[Number(event?.keyCode || event?.which || event?.originalKeyCode || 0)] ||
    null
  );
}

// Some TV browsers provide only key/keyName, with no legacy keyCode.
export function playerNavigationKeyCode(event) {
  const raw = Number(event?.keyCode || event?.which || event?.originalKeyCode || 0);
  const named = episodePanelKey({
    key: event?.key,
    keyName: event?.keyName || event?.detail?.keyName,
    code: event?.code
  });
  if (named && (named !== "select" || !raw || [13, 23, 66].includes(raw))) {
    return { left: 37, up: 38, right: 39, down: 40, select: 13 }[named];
  }
  if ([21, 22, 23].includes(raw)) return { 21: 37, 22: 39, 23: 13 }[raw];
  if (raw === 20 && (!event?.key || event.key === "Unidentified")) return 40;
  if (raw) return raw;
  return { left: 37, up: 38, right: 39, down: 40, select: 13 }[episodePanelKey(event)] || 0;
}
