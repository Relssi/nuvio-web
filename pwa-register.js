/* Registration is independent of the player and never delays startup. */
(function registerVipClubPwa() {
  if (
    window.__NUVIO_PLATFORM__ !== "browser" ||
    !window.isSecureContext ||
    !navigator.serviceWorker
  )
    return;
  window.addEventListener(
    "load",
    function () {
      navigator.serviceWorker.register("./pwa-sw.js", { scope: "./" }).catch(function (error) {
        console.warn("PWA registration unavailable", error);
      });
    },
    { once: true }
  );
})();
