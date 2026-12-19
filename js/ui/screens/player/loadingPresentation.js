/** Coalesce brief player state changes without delaying playback or engine recovery. */
export function createLoadingPresentation({
  onChange = () => {},
  schedule = (fn, delay) => setTimeout(fn, delay),
  cancel = (timer) => clearTimeout(timer),
  startupShowDelay = 220,
  startupHideDelay = 300,
  switchingShowDelay = 700,
  switchingHideDelay = 150
} = {}) {
  let initialized = false;
  let everPlayed = false;
  let startup = false;
  let switching = false;
  let startupTimer = null;
  let switchingTimer = null;
  let startupTarget = null;
  let switchingTarget = null;

  function setStartup(target, delay) {
    if (startupTimer !== null && startupTarget === target) return;
    if (startupTimer !== null) cancel(startupTimer);
    startupTimer = null;
    startupTarget = null;
    if (startup === target) return;
    startupTarget = target;
    startupTimer = schedule(() => {
      startupTimer = null;
      startupTarget = null;
      startup = target;
      onChange();
    }, delay);
  }

  function setSwitching(target, delay) {
    if (switchingTimer !== null && switchingTarget === target) return;
    if (switchingTimer !== null) cancel(switchingTimer);
    switchingTimer = null;
    switchingTarget = null;
    if (switching === target) return;
    switchingTarget = target;
    switchingTimer = schedule(() => {
      switchingTimer = null;
      switchingTarget = null;
      switching = target;
      onChange();
    }, delay);
  }

  return {
    update({ startupRequested, loadingRequested, hasPlayed }) {
      everPlayed ||= Boolean(hasPlayed);
      if (!initialized) {
        initialized = true;
        startup = Boolean(startupRequested && !everPlayed);
      }
      // Once a frame has played, a new source must never bring back the artwork.
      // Keep an existing startup cover until the initial playback settles.
      const wantStartup = Boolean(startupRequested && (startup || !everPlayed));
      setStartup(wantStartup, wantStartup ? startupShowDelay : startupHideDelay);
      const wantSwitching = Boolean(everPlayed && loadingRequested && !startup);
      setSwitching(wantSwitching, wantSwitching ? switchingShowDelay : switchingHideDelay);
      return { startup, switching };
    },
    reset() {
      if (startupTimer !== null) cancel(startupTimer);
      if (switchingTimer !== null) cancel(switchingTimer);
      initialized = false;
      everPlayed = false;
      startup = false;
      switching = false;
      startupTimer = null;
      switchingTimer = null;
      startupTarget = null;
      switchingTarget = null;
    }
  };
}
