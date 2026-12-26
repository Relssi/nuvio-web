(function detectLegacyFeatureSupport(window, document) {
  "use strict";

  var root = document.documentElement;

  // B340: TV browsers (Chrome 63) have no replaceChildren; screens that use it crashed.
  [window.Element, window.DocumentFragment].forEach(function addReplaceChildren(type) {
    if (!type || !type.prototype || type.prototype.replaceChildren) return;
    type.prototype.replaceChildren = function replaceChildren() {
      while (this.firstChild) this.removeChild(this.firstChild);
      for (var i = 0; i < arguments.length; i += 1) {
        var node = arguments[i];
        this.appendChild(typeof node === "string" ? document.createTextNode(node) : node);
      }
    };
  });

  // B351: Chrome 63 has no AbortController (it came in Chrome 66), so every
  // request with a time limit crashed there, the automatic dub among them.
  if (typeof window.AbortController !== "function") {
    var abortError = function abortError() {
      return new window.DOMException("The operation was aborted.", "AbortError");
    };
    var Signal = function AbortSignal() {
      this.aborted = false;
      this.onabort = null;
      this.listeners = [];
    };
    Signal.prototype.addEventListener = function (type, listener) {
      if (type === "abort") this.listeners.push(listener);
    };
    Signal.prototype.removeEventListener = function (type, listener) {
      var index = this.listeners.indexOf(listener);
      if (index >= 0) this.listeners.splice(index, 1);
    };
    window.AbortController = function AbortController() {
      this.signal = new Signal();
    };
    window.AbortController.prototype.abort = function () {
      var signal = this.signal;
      if (signal.aborted) return;
      signal.aborted = true;
      var event = { type: "abort", target: signal };
      if (signal.onabort) signal.onabort(event);
      signal.listeners.slice().forEach(function (listener) {
        if (typeof listener === "function") listener.call(signal, event);
        else listener.handleEvent(event);
      });
    };
    window.AbortSignal = Signal;

    // The old fetch ignores the signal: the wait ends here when it is aborted.
    var nativeFetch = window.fetch;
    if (nativeFetch) {
      window.fetch = function fetch(input, init) {
        var signal = init && init.signal;
        if (!(signal instanceof Signal)) return nativeFetch.call(window, input, init);
        return new window.Promise(function (resolve, reject) {
          if (signal.aborted) return reject(abortError());
          var stop = function () {
            reject(abortError());
          };
          signal.addEventListener("abort", stop);
          var done = function (settle) {
            return function (value) {
              signal.removeEventListener("abort", stop);
              settle(value);
            };
          };
          nativeFetch.call(window, input, init).then(done(resolve), done(reject));
        });
      };
    }
  }

  function removeClass(name) {
    root.className = (" " + root.className + " ")
      .replace(new RegExp(" " + name + " ", "g"), " ")
      .replace(/^\s+|\s+$/g, "");
  }

  function supports(prop, value) {
    var css = window.CSS;
    return Boolean(css && typeof css.supports === "function" && css.supports(prop, value));
  }

  try {
    var test = document.createElement("div");
    var child = document.createElement("div");
    test.style.position = "absolute";
    test.style.left = "-9999px";
    test.style.top = "-9999px";
    test.style.display = "flex";
    test.style.flexDirection = "column";
    test.style.rowGap = "1px";
    child.style.height = "1px";
    test.appendChild(child.cloneNode());
    test.appendChild(child.cloneNode());
    root.appendChild(test);
    if (test.scrollHeight === 3) {
      removeClass("no-flex-gap");
    }
    root.removeChild(test);
  } catch (error) {
    removeClass("no-flex-gap");
  }

  if (supports("display", "grid")) removeClass("no-css-grid");
  // B347: Chrome 63 (Samsung TV browser) cannot dissolve a wrapper box.
  if (supports("display", "contents")) removeClass("no-display-contents");
  if (supports("font-size", "clamp(1px, 2px, 3px)")) removeClass("no-css-math");
  if (supports("aspect-ratio", "1 / 1")) removeClass("no-aspect-ratio");
  if (
    supports("backdrop-filter", "blur(1px)") ||
    supports("-webkit-backdrop-filter", "blur(1px)")
  ) {
    removeClass("no-backdrop-filter");
  }
})(window, document);
