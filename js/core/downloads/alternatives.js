// When the link of a download fails (B329): which source to try next. First
// another file of the same add-on, then another add-on. Always at the same
// resolution, and dubbed when the first one was dubbed (or the season was asked
// in PT-BR). Lightest first.
export const sourceKey = (source = {}) =>
  `${String(source?.infoHash || source?.url || source?.title || source?.name || "").slice(0, 200)}|${source?.fileIdx ?? ""}`;

export const addonOf = (source = {}) =>
  String(source?.addonName || source?.addonId || source?.pluginSourceName || "")
    .trim()
    .toLowerCase();

const BIG = Number.MAX_SAFE_INTEGER;

// `describe(source)` gives { quality, isPtBr }; `isReady` says TorBox has it.
export function rankAlternatives(
  streams = [],
  {
    current = null,
    plan = null,
    tried = [],
    avoidAddon = false,
    describe = () => ({ quality: "", isPtBr: false }),
    sizeOf = () => 0,
    isReady = () => true
  } = {}
) {
  const want = current
    ? describe(current)
    : { quality: plan?.quality || "", isPtBr: Boolean(plan?.ptBr) };
  const requireDub = Boolean(want.isPtBr || plan?.ptBr);
  const quality = want.quality || plan?.quality || "";
  const addon = current ? addonOf(current) : "";
  const skip = new Set(tried);
  if (current) skip.add(sourceKey(current));
  const fits = (Array.isArray(streams) ? streams : []).filter((stream) => {
    if (!stream || !isReady(stream) || skip.has(sourceKey(stream))) return false;
    if (avoidAddon && addon && addonOf(stream) === addon) return false;
    const found = describe(stream);
    if (requireDub && !found.isPtBr) return false;
    if (quality && found.quality !== quality) return false;
    return true;
  });
  const bySize = (a, b) => (sizeOf(a) || BIG) - (sizeOf(b) || BIG);
  const same = addon ? fits.filter((stream) => addonOf(stream) === addon).sort(bySize) : [];
  const other = fits.filter((stream) => !same.includes(stream)).sort(bySize);
  return { ordered: [...same, ...other], sameCount: same.length, requireDub, quality };
}
