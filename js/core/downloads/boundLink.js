// Links that only work on the internet connection that asked for them (ElfHosted,
// B332 and B402). A download keeps its source for days, so its link is checked
// and, if needed, asked for again. Opened from another connection the server does
// not fail: it answers with a short video that explains the problem.
import { isElfHostedUrl } from "../network/browserProxy.js";
import { brokenStreamKey } from "../streams/brokenStreamStore.js";
import { DownloadError, probeUrl } from "./downloadEngine.js";

const NOTICE_MAX = 100 * 1024 * 1024;
const NOTICE_MAX_UNKNOWN = 30 * 1024 * 1024;

export function isNoticeSize(total, expected = 0) {
  if (!(total > 0)) return false;
  return expected > 0 ? total < NOTICE_MAX && total < expected * 0.1 : total < NOTICE_MAX_UNKNOWN;
}

// The same file in a new list of sources.
export function findSameSource(streams = [], source = {}) {
  const key = brokenStreamKey(source);
  return (key && streams.find((stream) => brokenStreamKey(stream) === key)) || null;
}

const isLink = (result) =>
  result?.status === "success" && /^https?:/i.test(String(result.url || ""));

// "bad": the notice, or refused. "ok": the film. "unknown": the page cannot tell.
async function judge(url, item, options) {
  try {
    const { total } = await probeUrl(url, options);
    return isNoticeSize(total, item.sizeBytes) ? "bad" : "ok";
  } catch (error) {
    if (error?.code === "aborted") throw error;
    return ["expired", "missing"].includes(error?.code) ? "bad" : "unknown";
  }
}

// `link` is what the source gives now. `renew` asks again even when it looks
// fine: used when another app (Safari, VLC) will open it, which shows no error.
export async function ensureBoundLink(
  link,
  item,
  { search, resolve, onSource = () => {}, renew = false, signal, fetchImpl } = {}
) {
  if (!isLink(link) || !isElfHostedUrl(link.url)) return link;
  const options = fetchImpl ? { signal, fetchImpl } : { signal };
  if (!renew && (await judge(link.url, item, options)) !== "bad") return link;
  let current = link;
  try {
    const source = findSameSource(await search(), item.source);
    if (source) {
      const fresh = await resolve(source);
      if (isLink(fresh)) {
        current = fresh;
        onSource(source);
      }
    }
  } catch (_) {
    // No answer from the add-on: the old link is judged below.
  }
  if (signal?.aborted) throw new DownloadError("aborted");
  if ((await judge(current.url, item, options)) === "bad")
    throw new DownloadError("other_connection", "", "link preso a outra conexão");
  return current;
}
