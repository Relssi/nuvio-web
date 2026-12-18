const movieId = "tt1254207";
const url = "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8";

// Run only after the normal login, profile picker and startup screens.
export async function openPlayerPreview(router, library) {
  if (router.getCurrent() !== "home") return;
  const pull = library.pull().catch(() => null);
  await router.navigate("player", {
    itemType: "movie",
    itemId: movieId,
    videoId: movieId,
    playerTitle: "Big Buck Bunny",
    playerPreview: true,
    streamUrl: url,
    streamCandidates: [
      {
        name: "Big Buck Bunny",
        addonName: "Mux · Demonstração",
        url,
        mimeType: "application/vnd.apple.mpegurl"
      }
    ]
  });
  const screen = router.getCurrentScreen();
  const mount = screen?.playerMountToken;
  const active = () =>
    router.getCurrent() === "player" &&
    screen?.params?.playerPreview &&
    screen.playerMountToken === mount;
  if (!active()) return;
  screen.previewAddonStatus = "Sincronizando os addons da conta…";
  screen.openSourcesPanel({ skipReload: true });
  await pull;
  if (!active()) return;
  const status = library.getLastPullStatus();
  screen.previewAddonStatus =
    status.state === "ok"
      ? `${status.count} addons instalados · procurando fontes…`
      : "Falha ao sincronizar os addons. Usando a lista local.";
  screen.renderSourcesPanel();
  await screen.reloadSources({ forceRefresh: true });
  if (!active()) return;
  const count = new Set(
    screen.streamCandidates
      .filter((item) => item.url !== url)
      .map((item) => item.addonId || item.addonName)
      .filter(Boolean)
  ).size;
  screen.previewAddonStatus =
    status.state === "ok"
      ? `${status.count} addons instalados · ${count} com fontes para este filme`
      : `Lista local · ${count} addons com fontes para este filme`;
  screen.renderSourcesPanel();
  screen.showAspectToast?.(screen.previewAddonStatus, 6000);
}
