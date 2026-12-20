// Some addons (Meteor, ...) answer "nothing found" with a fake stream entry:
// a text such as "No releases were found for this title yet." plus a link to a
// short clip. Picked as a source it plays a random advert and then fails (B322).
// Entries that carry a torrent hash are real and never judged here.
const NOTHING_FOUND =
  /\bno\s+(?:releases?|results?|streams?|sources?|torrents?|links?)\s+(?:were\s+|was\s+|have\s+been\s+)?(?:found|available)\b|\bnothing\s+(?:was\s+)?found\b|\bnenhum(?:a)?\s+(?:fonte|resultado|stream|link)\s+(?:foi\s+)?encontrad/i;

export function isPlaceholderStream(stream) {
  if (!stream || stream.infoHash) return false;
  const text = [stream.name, stream.title, stream.description].filter(Boolean).join(" ");
  return text.length < 600 && NOTHING_FOUND.test(text);
}
