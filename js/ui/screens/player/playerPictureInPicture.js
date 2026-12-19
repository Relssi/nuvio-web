export function isMobilePictureInPictureDevice(nav = globalThis.navigator) {
  if (!nav) return false;
  return Boolean(
    nav.userAgentData?.mobile ||
    /Android|iPhone|iPad|iPod/i.test(String(nav.userAgent || "")) ||
    (nav.platform === "MacIntel" && Number(nav.maxTouchPoints || 0) > 1)
  );
}

/** Native video Picture-in-Picture requires a supported video and user activation. */
export function supportsPictureInPicture(video, doc = globalThis.document) {
  if (!video || !doc || video.disablePictureInPicture) return false;
  try {
    const standard = Boolean(
      doc.pictureInPictureEnabled && typeof video.requestPictureInPicture === "function"
    );
    const webkit = Boolean(
      typeof video.webkitSetPresentationMode === "function" &&
      typeof video.webkitSupportsPresentationMode === "function" &&
      video.webkitSupportsPresentationMode("picture-in-picture")
    );
    return standard || webkit;
  } catch (_) {
    return false;
  }
}

export function isPictureInPictureActive(video, doc = globalThis.document) {
  return Boolean(
    video &&
    (doc?.pictureInPictureElement === video ||
      video.webkitPresentationMode === "picture-in-picture")
  );
}

export async function togglePictureInPicture(video, doc = globalThis.document) {
  if (!supportsPictureInPicture(video, doc)) throw new Error("Picture-in-Picture unavailable");
  if (doc.pictureInPictureElement === video && typeof doc.exitPictureInPicture === "function") {
    await doc.exitPictureInPicture();
    return;
  }
  if (video.webkitPresentationMode === "picture-in-picture") {
    video.webkitSetPresentationMode("inline");
    return;
  }
  if (doc.pictureInPictureEnabled && typeof video.requestPictureInPicture === "function") {
    await video.requestPictureInPicture();
    return;
  }
  video.webkitSetPresentationMode("picture-in-picture");
}
