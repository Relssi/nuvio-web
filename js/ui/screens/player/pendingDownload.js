// "Baixar" on the title page: the player downloads once the video has opened.
let requestedAt = 0;

export const requestDownload = () => {
  requestedAt = Date.now();
};

export function takeDownloadRequest() {
  const wanted = requestedAt > 0 && Date.now() - requestedAt < 90_000;
  requestedAt = 0;
  return wanted;
}
