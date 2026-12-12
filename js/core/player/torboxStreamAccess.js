// TorBox's converted stream, on the website (B94). Its CDN lets the page read
// it, and the browser's own HLS player copes with a sound track that starts
// late (common in Brazilian dubs: the first half minute has no audio), where
// hls.js fails and the film plays without sound.
export function isTorboxConvertedStream(url) {
  try {
    const parsed = new URL(String(url || ""));
    return /(^|\.)tb-cdn\.[a-z]+$/i.test(parsed.hostname) && /\.m3u8$/i.test(parsed.pathname);
  } catch (_) {
    return false;
  }
}

// iPhone and iPad keep the player they already use.
export function isAppleMobileAgent(navigatorLike = globalThis.navigator) {
  const agent = String(navigatorLike?.userAgent || "");
  return (
    /iPhone|iPad|iPod/i.test(agent) ||
    (/Macintosh/i.test(agent) && Number(navigatorLike?.maxTouchPoints || 0) > 1)
  );
}

// Must be set before the address: asks to load with permission to read, which
// is what lets the volume be adjusted.
export function setSoundAccess(video, url) {
  if (!video?.setAttribute) return;
  if (isTorboxConvertedStream(url) && !isAppleMobileAgent()) {
    video.setAttribute("crossorigin", "anonymous");
  } else {
    video.removeAttribute("crossorigin");
  }
}
