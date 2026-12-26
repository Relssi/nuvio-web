// The catalog add-on often answers 502/504. Keep its last good answer and use it then.
const MAX_ENTRIES = 300;
const MAX_CHARS = 1_500_000;
const entries = new Map();

export function isCatalogRequest(method, url) {
  return method === "GET" && /(\/manifest\.json|\/catalog\/.+\.json)$/.test(url.pathname);
}

export function rememberCatalog(key, value) {
  if (value.text.length > MAX_CHARS) return;
  entries.delete(key);
  entries.set(key, value);
  if (entries.size > MAX_ENTRIES) entries.delete(entries.keys().next().value);
}

export function savedCatalog(key) {
  return entries.get(key) || null;
}
