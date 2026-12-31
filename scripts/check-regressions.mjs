// Regression checks for the web build. Run before every change/push:
//
//   node scripts/check-regressions.mjs            (builds first)
//   node scripts/check-regressions.mjs --no-build (reuses dist/)
//
// Each check names the docs/BUGS.md entry it protects. Exit code 1 on failure.

import http from "node:http";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const skipBuild = process.argv.includes("--no-build");
const PASSWORD = "regression-check-password";

const results = [];
function record(id, name, ok, detail = "") {
  results.push({ id, name, ok, detail });
  console.log(
    `${ok ? "PASS" : "FAIL"}  ${id}  ${name}${!ok && detail ? `\n        ${detail}` : ""}`
  );
}

async function check(id, name, fn) {
  try {
    const detail = await fn();
    record(
      id,
      name,
      detail === true || detail === undefined,
      typeof detail === "string" ? detail : ""
    );
  } catch (error) {
    record(id, name, false, String(error?.message || error));
  }
}

function run(command, args, { env = {}, quiet = true } = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd: rootDir,
      env: { ...process.env, ...env },
      // Only .cmd shims (npm.cmd) need a shell on Windows; node itself must
      // not go through one because its path contains spaces.
      shell: /\.cmd$/i.test(command),
      stdio: quiet ? ["ignore", "pipe", "pipe"] : "inherit"
    });
    let output = "";
    child.stdout?.on("data", (chunk) => (output += chunk));
    child.stderr?.on("data", (chunk) => (output += chunk));
    child.on("close", (code) => resolve({ code, output }));
  });
}

function listen(server) {
  return new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve(server.address().port))
  );
}

async function freePort() {
  const server = http.createServer();
  const port = await listen(server);
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function startEchoServer() {
  const server = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(
      JSON.stringify({
        method: request.method,
        headers: request.headers,
        body: Buffer.concat(chunks).toString("utf8")
      })
    );
  });
  const port = await listen(server);
  return { server, port };
}

const FAKE_ANON_KEY = "fake-anon-key";
const FAKE_SERVICE_KEY = "fake-service-role-key";

// Minimal stand-in for Supabase Auth (GoTrue), enough for householdSession.mjs.
// It starts with the household account already present but with a stale
// password, so the "reset password" path is exercised too.
async function startFakeSupabase() {
  const users = new Map([
    ["nuvio-household@example.com", { id: "user-household", password: "stale-password" }]
  ]);
  let tokenCounter = 0;
  const server = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
    const url = new URL(request.url, "http://fake");
    const bearer = String(request.headers.authorization || "").replace(/^Bearer /, "");
    const send = (status, payload) => {
      response.writeHead(status, { "Content-Type": "application/json" });
      response.end(JSON.stringify(payload));
    };
    if (url.pathname === "/auth/v1/token" && url.searchParams.get("grant_type") === "password") {
      if (bearer !== FAKE_ANON_KEY) return send(401, { message: "bad apikey" });
      const user = users.get(String(body.email || "").toLowerCase());
      if (!user || user.password !== body.password) return send(400, { error: "invalid_grant" });
      tokenCounter += 1;
      const claims = Buffer.from(JSON.stringify({ sub: user.id, role: "authenticated" })).toString(
        "base64url"
      );
      return send(200, {
        access_token: `eyJhbGciOiJIUzI1NiJ9.${claims}.sig${tokenCounter}`,
        refresh_token: `refresh-${tokenCounter}`
      });
    }
    if (url.pathname === "/rest/v1/rpc/sync_pull_profiles") {
      return send(200, [
        { profile_index: 1, name: "Relssi", avatar_url: "data:image/jpeg;base64,AAAA" }
      ]);
    }
    if (url.pathname === "/rest/v1/addons") {
      // Simulates a project that does not expose tables to the API (B18).
      return send(403, { code: "42501", message: "permission denied for table addons" });
    }
    if (url.pathname === "/rest/v1/rpc/sync_pull_addons") {
      return send(200, [{ url: "https://torrentio.strem.fun", name: "Torrentio", enabled: true }]);
    }
    if (url.pathname === "/rest/v1/rpc/sync_pull_provider_credentials") {
      return send(200, [
        { provider: "debrid:torbox", credential_json: { apiKey: "SECRET-TORBOX-KEY" } }
      ]);
    }
    if (url.pathname.startsWith("/auth/v1/admin/users")) {
      if (bearer !== FAKE_SERVICE_KEY) return send(401, { message: "not admin" });
      const id = url.pathname.split("/")[5];
      if (request.method === "POST") {
        if (users.has(body.email)) return send(422, { msg: "already registered" });
        users.set(body.email, { id: `user-${users.size + 1}`, password: body.password });
        return send(200, { id: `user-${users.size}` });
      }
      if (request.method === "GET") {
        return send(200, { users: [...users].map(([email, user]) => ({ id: user.id, email })) });
      }
      if (request.method === "PUT" && id) {
        const entry = [...users.values()].find((user) => user.id === id);
        if (!entry) return send(404, {});
        entry.password = body.password;
        return send(200, { id });
      }
    }
    send(404, { message: "not found" });
  });
  const port = await listen(server);
  return { server, url: `http://127.0.0.1:${port}` };
}

async function startAppServer(port, extraEnv = {}) {
  const child = spawn(process.execPath, [path.join(rootDir, "scripts", "serve.mjs")], {
    cwd: rootDir,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: "127.0.0.1",
      NUVIO_PASSWORD: PASSWORD,
      NUVIO_DISABLE_MEDIA_RUNTIME: "1",
      NUVIO_PROXY_ALLOW_LOOPBACK: "1",
      ...extraEnv
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let log = "";
  child.stdout.on("data", (chunk) => (log += chunk));
  child.stderr.on("data", (chunk) => (log += chunk));
  const base = `http://127.0.0.1:${port}`;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(`${base}/healthz`);
      if (response.ok) return { child, base, getLog: () => log };
    } catch (_) {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  child.kill();
  throw new Error(`serve.mjs did not start:\n${log}`);
}

const encodeHeaders = (headers) => Buffer.from(JSON.stringify(headers)).toString("base64");

async function main() {
  // ---- Build -------------------------------------------------------------
  if (!skipBuild) {
    console.log("Building (npm run build)...");
    const build = await run(process.platform === "win32" ? "npm.cmd" : "npm", ["run", "build"]);
    record("BUILD", "npm run build", build.code === 0, build.output.slice(-800));
    if (build.code !== 0) return;
  }

  // ---- Static source checks ---------------------------------------------
  const source = async (file) => readFile(path.join(rootDir, file), "utf8");
  await check("B05", "proxy requests send the session cookie", async () => {
    const text = await source("js/core/network/browserProxy.js");
    const block = text.slice(text.indexOf("export function fetchViaBrowserProxy"));
    if (!/credentials:\s*"same-origin"/.test(block.slice(0, 1500))) {
      return 'fetchViaBrowserProxy must use credentials: "same-origin"';
    }
  });
  await check("B01", "httpClient falls back to the proxy on CORS", async () => {
    const text = await source("js/core/network/httpClient.js");
    if (!text.includes("fetchWithBrowserCorsFallback(url, fetchInit)")) {
      return "httpClient.js no longer uses fetchWithBrowserCorsFallback";
    }
  });
  await check("B01", "plugin fetches go through the proxy in the browser", async () => {
    const text = await source("js/platform/pluginServiceClient.js");
    if (!text.includes("fetchViaBrowserProxy(validation.url")) {
      return "pluginServiceClient.js no longer uses fetchViaBrowserProxy";
    }
  });
  await check("B03", "debrid API calls fall back to the proxy", async () => {
    const text = await source("js/data/remote/api/debridApi.js");
    if (!text.includes("fetchWithBrowserCorsFallback(url, init)")) {
      return "debridApi.js no longer uses fetchWithBrowserCorsFallback";
    }
  });
  await check("B07", "profile editor has the photo upload", async () => {
    const overlay = await source(
      "js/core/profile/profileSelectionScreenMethods-02-render-editor-overlay.js"
    );
    const actions = await source(
      "js/core/profile/profileSelectionScreenMethods-07-activate-focused-node.js"
    );
    if (
      !overlay.includes('data-action="upload-avatar"') ||
      !actions.includes("pickAvatarImage()")
    ) {
      return "upload-avatar button or handler missing";
    }
  });
  await check("B08", "addons/plugins/settings resolve to the shared profile", async () => {
    const addons = await source("js/data/repository/addonRepository.js");
    const plugins = await source("js/data/local/pluginStore.js");
    const settings = await source("js/data/local/profileScopedStore.js");
    const ok =
      /getActiveStorageProfileId\(_profileId = null\) \{\s*\/\/[^\n]*\n\s*return sharedProfileId\(\);/.test(
        addons
      ) &&
      /getEffectivePluginProfileId\(_profileId = null\) \{\s*\/\/[^\n]*\n\s*return sharedProfileId\(\);/.test(
        plugins
      ) &&
      settings.includes("isGeneral ? sharedProfileId() : normalizeProfileId(profileId)");
    if (!ok) return "a store no longer resolves general settings to sharedProfileId()";
  });

  await check("B15", "only the primary profile changes general settings", async () => {
    const addons = await source("js/data/repository/addonRepository.js");
    const library = await source("js/core/profile/librarySyncService.js");
    const plugins = await source("js/core/profile/pluginSyncService.js");
    const sections = await source(
      "js/ui/screens/settings/settingsScreenHelpers-08-update-settings-scroll-indicators.js"
    );
    const problems = [];
    if (!/canEdit\(_profileId = null\) \{[^}]*return isPrimaryProfileActive\(\);/.test(addons)) {
      problems.push("addonRepository.canEdit must require the primary profile");
    }
    if (!/if \(!isPrimaryProfileActive\(\)\) \{\s*return true;\s*\}\s*const urls/.test(library)) {
      problems.push("addon cloud push must be primary-only");
    }
    if (
      !/async push\(profileId = null\) \{[\s\S]{0,200}if \(!isPrimaryProfileActive\(\)\)/.test(
        plugins
      )
    ) {
      problems.push("plugin cloud push must be primary-only");
    }
    for (const id of ["contentDiscovery", "plugins", "integration", "streams"]) {
      if (
        !sections.includes(`"${id}"`) ||
        !sections.includes("GENERAL_SETTINGS_SECTION_IDS.has(section.id)")
      ) {
        problems.push(`settings section ${id} must be hidden for other profiles`);
      }
    }
    return problems.length ? problems.join("; ") : true;
  });
  await check("B15", "stage 3 SQL keeps general settings on the primary profile", async () => {
    const sql = await source("docs/supabase/03-general-vs-personal.sql");
    const needed = [
      "nuvio_general_features",
      "nuvio_settings_blobs",
      "if v_profile <> 1 then",
      "if coalesce(p_profile_id, 1) <> 1 then return; end if;"
    ];
    const missing = needed.filter((text) => !sql.includes(text));
    if (missing.length) return `missing in SQL: ${missing.join(", ")}`;
  });

  await check("B14", "cloud addon sync always uses the shared list", async () => {
    const text = await source("js/core/profile/librarySyncService.js");
    const block = text.slice(text.indexOf("async function resolveAddonProfileId"));
    if (!/return Number\(sharedProfileId\(\)\);/.test(block.slice(0, 400))) {
      return "resolveAddonProfileId must return the shared profile id";
    }
    if (/if \(requestedProfileId !== profileId\) \{\s*return true;/.test(text)) {
      return "push still skips secondary profiles";
    }
  });
  await check("B14", "stage 2 SQL keeps settings/credentials/addons shared", async () => {
    const sql = await source("docs/supabase/02-shared-addons-settings.sql");
    const needed = [
      "sync_push_addons",
      "sync_push_plugins",
      "sync_pull_profile_settings_blob",
      "sync_push_profile_settings_blob",
      "sync_pull_provider_credentials",
      "sync_push_provider_credentials",
      "sync_seed_provider_credentials",
      "nuvio_force_shared_profile"
    ];
    const missing = needed.filter((name) => !sql.includes(name));
    if (missing.length) return `missing in SQL: ${missing.join(", ")}`;
  });

  await check("B16", "build rewrites every vw/vh to follow the browser scale", async () => {
    const css = await source("dist/css/bundle.css");
    const rewritten = (css.match(/var\(--nuvio-v[wh],\s*1v[wh]\)/g) || []).length;
    const raw = (css.match(/[^0-9a-z.(-]-?\d*\.?\d+v[wh]/gi) || []).filter(
      (match) => !/^.1v[wh]$/.test(match)
    );
    if (rewritten < 100) return `only ${rewritten} rewritten units in dist/css/bundle.css`;
    if (raw.length)
      return `${raw.length} vw/vh left unrewritten, e.g. ${raw.slice(0, 3).join(" ")}`;
    const build = await source("scripts/build.mjs");
    if (!build.includes(String.raw`/var\(--nuvio-v[wh]\b/i.test(text)`)) {
      return "rewriteViewportUnits lost its idempotency guard (infinite build loop)";
    }
  });
  await check("B17", "browser scaling is loaded and skips TV apps and phones", async () => {
    const html = await source("dist/index.html");
    const script = await source("assets/runtime/browser-viewport-scale.js");
    const problems = [];
    if (!html.includes("assets/runtime/browser-viewport-scale.js"))
      problems.push("script not in dist/index.html");
    for (const needle of [
      "root.tizen",
      "root.PalmSystem",
      "MIN_WIDTH = 1000",
      "html.style.zoom",
      "--nuvio-vw"
    ]) {
      if (!script.includes(needle)) problems.push(`missing ${needle}`);
    }
    return problems.length ? problems.join("; ") : true;
  });

  await check(
    "B45",
    "Rotten Tomatoes scores ship small and Discover keeps its RT filters",
    async () => {
      const raw = await source("assets/data/rt-scores.json");
      if (raw.length > 600 * 1024)
        return `rt-scores.json is ${Math.round(raw.length / 1024)} KB (keep it under 600 KB)`;
      const payload = JSON.parse(raw);
      const count = Object.keys(payload?.s || {}).length;
      if (count < 1000) return `rt-scores.json has only ${count} titles`;
      const discover = await source("js/ui/screens/search/discoverScreen.js");
      for (const kind of ["rtCritics", "rtReviews", "rtAudience", "rtDecade", "rtSort"]) {
        if (!discover.includes(kind)) return `Discover lost the ${kind} picker`;
      }
      const app = await source("js/app.js");
      if (!app.includes("loadRtScores()")) return "js/app.js no longer loads the scores at start";
    }
  );

  await check("B48", "Rotten Tomatoes lists reach Home as a built-in catalog addon", async () => {
    const raw = await source("assets/data/rt-lists.json");
    if (raw.length > 400 * 1024) return `rt-lists.json is ${Math.round(raw.length / 1024)} KB`;
    const lists = JSON.parse(raw)?.lists || [];
    if (lists.length < 5) return `rt-lists.json has only ${lists.length} lists`;
    if (
      !lists.some((l) => l.home && l.type === "movie") ||
      !lists.some((l) => l.home && l.type === "series")
    ) {
      return "rt-lists.json needs Home lists for movies and series";
    }
    const repo = await source("js/data/repository/addonRepository.js");
    if (!repo.includes("...rtListsAddons()"))
      return "addonRepository no longer adds the RT lists addon";
    const catalogs = await source("js/data/repository/catalogRepository.js");
    if (!catalogs.includes("isRtListsBase(addonBaseUrl)"))
      return "catalogRepository no longer answers RT lists locally";
    const home = await source("js/ui/screens/home/homeScreenMethods-21-load-data.js");
    if (!home.includes("rtListsAddons()")) return "Home's cached addon path lost the RT lists";
  });

  await check("B18", "addon pull falls back to the RPC when the table read is denied", async () => {
    const text = await source("js/core/profile/librarySyncService.js");
    if (!/isTableAccessDeniedError\(addonsTableError\)[\s\S]{0,400}"sync_pull_addons"/.test(text)) {
      return "librarySyncService no longer retries sync_pull_addons after a permission error";
    }
    const sql = await source("docs/supabase/04-table-access.sql");
    if (
      !sql.includes("grant select, insert, update, delete on table public.addons to authenticated")
    ) {
      return "04-table-access.sql must grant the addons table to authenticated";
    }
  });

  await check("B19", "phone layout rules only apply on phones", async () => {
    const css = await source("css/mobile.css");
    const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
    const selectors = [];
    withoutComments.replace(/([^{}]+)\{/g, (match, group) => {
      group
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean)
        .forEach((selector) => selectors.push(selector));
      return match;
    });
    // "@media (...)" is the condition of a block whose rules are checked too.
    const unscoped = selectors.filter(
      (selector) =>
        !selector.startsWith('html[data-layout="mobile"]') && !selector.startsWith("@media")
    );
    if (!selectors.length) return "css/mobile.css has no rules";
    if (unscoped.length) return `unscoped selectors: ${unscoped.slice(0, 3).join(" | ")}`;
    const script = await source("assets/runtime/browser-viewport-scale.js");
    if (!script.includes('setLayout("mobile")') || !script.includes('setLayout("desktop")')) {
      return "browser-viewport-scale.js no longer marks data-layout";
    }
    const bundle = await source("dist/css/bundle.css");
    if (!bundle.includes("html[data-layout=mobile]"))
      return "mobile rules missing from dist/css/bundle.css";
  });

  await check("B20", "phone Home: page scrolls and rows do not move by themselves", async () => {
    const css = await source("css/mobile.css");
    const problems = [];
    if (
      !/\.home-modern-rows-viewport \{[^}]*position: relative;[^}]*overflow: visible;/.test(css)
    ) {
      problems.push("rows viewport must flow in the scrolling page on phones");
    }
    if (!/\.home-main \{[^}]*overflow-y: auto;/.test(css)) {
      problems.push("home-main must scroll on phones");
    }
    const anim = await source(
      "js/ui/screens/home/homeScreenMethods-02-restore-modern-focus-state.js"
    );
    // B28 widened the guard from horizontal only to both directions.
    if (!anim.includes("if (!options?.allowOnPhone && isPhoneTouchScroll())")) {
      problems.push("animateScroll no longer blocks automatic scrolling on phones");
    }
    const hover = await source("js/ui/screens/home/homeScreenMethods-19-handle-home-dpad.js");
    if (
      !/boundHomeMouseOverHandler = \(event\) => \{[\s\S]{0,400}if \(isPhoneLayout\(\)\) \{\s*return;/.test(
        hover
      )
    ) {
      problems.push("hover focus must be disabled on phones");
    }
    return problems.length ? problems.join("; ") : true;
  });

  await check(
    "B21",
    "phone Home: highlight buttons, tabs and tall covers; the hero opens the title",
    async () => {
      const css = await source("css/mobile.css");
      const problems = [];
      if (!css.includes(".home-continue-play"))
        problems.push("continue watching play circle missing");
      if (!/\.home-nav-label \{[^}]*display: block;/.test(css))
        problems.push("bottom bar labels hidden");
      if (!css.includes(".home-phone-play")) problems.push("hero button missing");
      const script = await source("assets/runtime/browser-viewport-scale.js");
      if (!script.includes("openHeroTitleOnPhone"))
        problems.push("hero tap no longer opens the title");
      return problems.length ? problems.join("; ") : true;
    }
  );

  await check(
    "B24",
    "browser player video fills the zoomed canvas so it stays centered",
    async () => {
      const code = await source(
        "js/ui/screens/player/playerScreenMethods-64-move-sources-focus.js"
      );
      if (!/useFullViewport = [^;]*usingBrowserVideo/.test(code))
        return "browser video no longer uses the full viewport";
      if (!code.includes("var(--nuvio-vw, 1vw)"))
        return "browser video size ignores the zoomed canvas";
      return true;
    }
  );

  await check(
    "B25",
    "browser asks TorBox for its converted stream and plays it as HLS",
    async () => {
      const code = await source("js/core/debrid/directDebridResolver.js");
      if (!code.includes("requestTorboxWebStream(apiKey, torrentId, file.id"))
        return "TorBox resolve no longer asks for the converted stream";
      if (!code.includes("mimeType: result.mimeType"))
        return "converted stream is no longer marked as HLS";
      return true;
    }
  );

  await check("B26", "TorBox conversion asks for the preferred audio language", async () => {
    const code = await source("js/core/debrid/directDebridResolver.js");
    if (!code.includes("decideTorboxAudio(")) return "preferred audio track is no longer chosen";
    return true;
  });

  await check(
    "B27",
    "phone layout shrinks TV screens and the player, and has a full screen button",
    async () => {
      const problems = [];
      const css = await source("css/mobile.css");
      if (!css.includes("--mobile-ui-zoom")) problems.push("phone zoom rules missing");
      if (!css.includes("#playerUiRoot")) problems.push("player overlay not sized for phones");
      const build = await source("scripts/build.mjs");
      if (!build.includes("/^--nuvio-v[wh]$/i.test(decl.prop)"))
        problems.push("build rewrites the canvas variables themselves");
      const controls = await source(
        "js/ui/screens/player/playerScreenMethods-28-unbind-video-events.js"
      );
      if (!controls.includes('action: "fullscreen"')) problems.push("full screen button missing");
      return problems.length ? problems.join("; ") : true;
    }
  );

  await check(
    "B28",
    "touch: tapping the picture toggles the player controls; finger drags are not hovers",
    async () => {
      const problems = [];
      const player = await source(
        "js/ui/screens/player/playerScreenMethods-69-sync-pointer-focus.js"
      );
      if (!player.includes('target?.closest?.("#playerUiRoot")'))
        problems.push("taps on the player layer are ignored");
      const focus = await source("js/ui/navigation/focusEngine.js");
      if (!focus.includes('event?.pointerType === "touch"'))
        problems.push("touch drags move the focus");
      return problems.length ? problems.join("; ") : true;
    }
  );

  await check(
    "B29",
    "phone hero swipe moves the Home focus (and the hero) along the row",
    async () => {
      const runtime = await source("assets/runtime/browser-viewport-scale.js");
      if (!runtime.includes("nuvio:phone-hero-swipe")) return "hero swipe event missing";
      const home = await source("js/ui/screens/home/homeScreenMethods-19-handle-home-dpad.js");
      if (!home.includes("moveFocusFromHeroSwipe")) return "Home no longer handles the hero swipe";
      return true;
    }
  );

  await check("B30", "Brazilian Portuguese is the default audio language", async () => {
    const store = await source("js/data/local/playerSettingsStore.js");
    if (!store.includes('preferredAudioLanguage: "pt-br"')) return "default audio language changed";
    return true;
  });

  await check("B31", "series seasons, episodes and cast are phone-sized", async () => {
    const css = await source("css/mobile.css");
    if (!css.includes(":not(:has(.detail-hero-section))"))
      return "lower part of the details screen is not sized for phones";
    return true;
  });

  await check("B32", "rows follow a finger or mouse drag like a carousel", async () => {
    const runtime = await source("assets/runtime/browser-viewport-scale.js");
    if (!runtime.includes("carouselDragStart")) return "carousel drag missing";
    if (!runtime.includes("swallowClickAfterDrag")) return "a drag would open the poster";
    return true;
  });

  await check("B33", "Discover / See all show three posters per row on phones", async () => {
    const css = await source("css/mobile.css");
    if (!/\.seeall-grid \{[^}]*repeat\(3/.test(css)) return "phone grid is not three columns";
    return true;
  });

  await check("B35", "dubbed sources first and confirmed in the background", async () => {
    const ordering = await source("js/core/streams/streamOrdering.js");
    if (!ordering.includes("export function preferDubbedStreams"))
      return "dubbed-first ordering missing";
    if (/[\u0000-\u0008]/.test(ordering)) return "control character in streamOrdering.js";
    const helpers = await source(
      "js/ui/screens/stream/streamScreenHelpers-03-render-image-badge-chip.js"
    );
    if (!helpers.includes("preferDubbedStreams(")) return "source list is not dubbed-first";
    const loader = await source("js/ui/screens/stream/streamScreenMethods-04-load-streams.js");
    if (!loader.includes("checkDubbedSourcesInBackground("))
      return "background dub check not started";
    const resolver = await source("js/core/debrid/directDebridResolver.js");
    if (!resolver.includes("probePreferredAudio(")) return "TorBox audio probe missing";
    return true;
  });

  await check("B36", "inside each language group the highest resolution comes first", async () => {
    const ordering = await source("js/core/streams/streamOrdering.js");
    if (!ordering.includes("right.resolution - left.resolution"))
      return "sources are no longer sorted by resolution inside the language groups";
    return true;
  });

  await check("B92", "a direct file is not silent after the audio engine was used", async () => {
    const level = await source("js/ui/screens/player/playerSoundLevel.js");
    if (
      !level.includes('getSoundLevel() === "off" && !isRouted(') ||
      !level.includes("listenablePicture(")
    )
      return "a direct file on a routed video is no longer converted";
    const events = await source("js/ui/screens/player/playerVideoLifecycleHandlers.js");
    if (!events.includes("applySoundLevel(this)")) return "the volume level is not applied on play";
    return true;
  });

  await check("B93", "a ready link from an add-on can be converted too", async () => {
    const menu = await source("js/ui/screens/player/playerAudioMenu.js");
    if (!menu.includes("adoptTorboxStream(candidate, {"))
      return "a link Nuvio did not open is refused again";
    return true;
  });

  await check("B94", "a dub that starts late still has sound, and can be leveled", async () => {
    const play = await source("js/core/player/playerControllerMethods-18-play.js");
    if (!play.includes("isTorboxConvertedStream(url)"))
      return "TorBox's converted stream is back on hls.js";
    const engine = await source("js/core/player/engines/nativeVideoEngine.js");
    if (!engine.includes("setSoundAccess("))
      return "the stream is loaded without permission to read its sound";
    return true;
  });

  await check("B96", "the gear updates itself and lets a stream be picked", async () => {
    const opening = await source(
      "js/ui/screens/player/playerScreenMethods-62-render-audio-control-item.js"
    );
    if (!opening.includes("forceReload || isAudioMenuOn()"))
      return "the source list is stale again until Reload is pressed";
    const panel = await source(
      "js/ui/screens/player/playerScreenMethods-63-get-source-request-key.js"
    );
    if (!panel.includes("this.checkListedSources?.()"))
      return "links that arrive on reload are never tried";
    const bar = await source("js/ui/screens/player/playerScreenMethods-28-unbind-video-events.js");
    if (bar.includes('action: "streamList"'))
      return "the redundant stream button returned to the player bar";
    if (!bar.includes('action: "source"') || !bar.includes("base.push(qualityControl)"))
      return "the quality gear left the player bar";
    return true;
  });

  await check("B99", "one Streams window that searches again by itself", async () => {
    const view = await source(
      "js/ui/screens/player/playerScreenMethods-66-get-filtered-episode-panel-streams.js"
    );
    if (!view.includes("forceRefresh: forceReload || web"))
      return "the Streams window shows the old list until Reload is pressed";
    const actions = await source("js/ui/screens/player/playerScreenMethods-68-load-subtitles.js");
    if (!actions.includes("openStreamWindow(this)"))
      return "the stream button no longer opens the Streams window";
    return true;
  });

  await check(
    "B98",
    "phones: the trailer does not take over the title page by itself",
    async () => {
      const code = await source(
        "js/ui/screens/detail/metaDetailsScreenMethods-17-capture-detail-focus.js"
      );
      if (code.includes("playTrailer("))
        return "trailer autoplay hides the title page on phones again";
      return true;
    }
  );

  await check("B97", "the player download gets the file and is not blocked", async () => {
    const resolver = await source("js/core/debrid/directDebridResolver.js");
    if (!resolver.includes("await torboxOriginalLink(stream)"))
      return "the converted stream cannot be downloaded again";
    const player = await source("js/ui/screens/player/playerScreenMethods-68-load-subtitles.js");
    if (!player.includes("openDownloadChooser("))
      return "the download is opened by code again, which the browser blocks";
    return true;
  });

  await check("B95", "a choice on the gear is not remembered as already applied", async () => {
    const panel = await source(
      "js/ui/screens/player/playerScreenMethods-63-get-source-request-key.js"
    );
    const playing = await source("js/ui/screens/player/playerVideoLifecycleHandlers.js");
    if (panel.includes("data-torbox-quality") || playing.includes("applySeriesExtras"))
      return "the removed lighter-quality option can still be applied";
    const audio = await source("js/ui/screens/player/playerScreenMethods-61-apply-audio-track.js");
    if (!audio.includes("candidate.torboxStreamMeta = nextMeta"))
      return "the audio track is written into the resolver's kept copy again";
    return true;
  });

  await check("B105", "the chosen add-on stays across episodes", async () => {
    const playing = await source("js/ui/screens/player/playerVideoLifecycleHandlers.js");
    if (!playing.includes("!loadSeriesChoice(this.params.itemId)?.addon")) {
      return "a source that started by itself replaces the chosen add-on";
    }
    const order = await source("js/core/streams/seriesPreference.js");
    if (!order.includes("stream.addonName === choice.addon ? 8 : 0")) {
      return "another add-on can beat the chosen one";
    }
  });
  await check("B106", "Baixar takes a light version", async () => {
    const options = await source("js/ui/screens/player/downloadOptions.js");
    if (!options.includes("pickLightDownload("))
      return "the heavy playing file is downloaded again";
  });
  await check("B109", "the website opens the details page before anything plays", async () => {
    const detail = await source(
      "js/ui/screens/detail/metaDetailsScreenMethods-05-resolve-initial-selected-season.js"
    );
    if (!/detailsFirst\(\) \|\|\s+!this\.params\?\.playOnLoad/.test(detail))
      return "Play on the home highlight starts the title without the details page";
    if (!detail.includes("this.detailsFirst() || !this.params?.autoOpenContinueWatching"))
      return "a Continue Watching card starts the title without the details page";
    const home = await source("js/ui/screens/home/homeScreenMethods-08-open-hold-menu-for-node.js");
    if (
      !home.includes(
        "return this.openContinueWatchingDetails(item);\n      }\n\n      const params"
      )
    )
      return "Continue Watching skips the details page again";
  });
  await check("B91", "series keep the choice and prepare the next episode", async () => {
    const next = await source(
      "js/ui/screens/player/playerScreenMethods-23-maybe-autoplay-next-episode.js"
    );
    if (!next.includes("orderForSeries(streamItems, choice)"))
      return "the next episode ignores the dubbed order and the earlier choice";
    if (!next.includes("preloadNextEpisode(this)")) return "the next episode is not prepared";
    const menu = await source("js/ui/screens/player/playerAudioMenu.js");
    if (!menu.includes("saveSeriesChoice(") || !menu.includes("applySeriesChoice("))
      return "the choice in the gear is no longer remembered";
    return true;
  });

  await check("B89", "a dubbed version TorBox lacks can be downloaded", async () => {
    const repository = await source("js/data/repository/streamRepository.js");
    if (!repository.includes("rememberUncachedDubs("))
      return "uncached dubbed sources are dropped again";
    const menu = await source("js/ui/screens/player/playerAudioMenu.js");
    if (!menu.includes("startDubDownload(")) return "the download button is gone";
    // B205 (asked for by the owner): no Portuguese file borrows the best voice.
    if (!menu.includes('if (intent?.kind === "original")'))
      return "the original sound, when chosen, is no longer kept";
    return true;
  });

  await check("B90", "the same file from two add-ons is listed once", async () => {
    const menu = await source("js/ui/screens/player/playerAudioMenu.js");
    if (!menu.includes("oncePerFile(files)") || !menu.includes("oncePerFile(sources)"))
      return "duplicate files are listed (and marked) twice again";
    return true;
  });

  await check("B88", "every sound is offered, Portuguese first", async () => {
    const menu = await source("js/ui/screens/player/playerAudioMenu.js");
    if (!menu.includes('kind: "file"')) return "dubbed files are no longer offered in the gear";
    if (menu.includes("MAX_BORROWED")) return "the dubbed voices are capped again";
    if (!menu.includes('trackSays(track, "pt") ? 0')) return "Portuguese is no longer listed first";
    return true;
  });

  await check("B87", "a borrowed dub is only heard once it is in sync", async () => {
    const sync = await source("js/ui/screens/player/dubAudioSync.js");
    if (!sync.includes("this.userMuted || !dubHeard"))
      return "the dub is heard before it is in sync again";
    if (!sync.includes('error.code = "cannot-sync"'))
      return "a dub that cannot be synced is played anyway";
    const menu = await source("js/ui/screens/player/playerAudioMenu.js");
    const auto = await source("js/ui/screens/player/playerAutoDub.js");
    const borrow = menu.slice(
      menu.indexOf("async function borrow("),
      menu.indexOf("async function playDubbedFile(")
    );
    if (/listenablePicture\(|playStream(ByUrl|Candidate)\(/.test(auto + borrow))
      return "borrowing audio may replace the playing picture";
    return true;
  });

  await check("B37", "beta: dubbed audio from another source plays in sync", async () => {
    const controls = await source(
      "js/ui/screens/player/playerScreenMethods-28-unbind-video-events.js"
    );
    // The entry point is inside the gear menu now (B74).
    if (controls.includes('action: "dubAudio"'))
      return "the Dub β button is back on the player bar";
    const panel63 = await source(
      "js/ui/screens/player/playerScreenMethods-63-get-source-request-key.js"
    );
    if (!panel63.includes("data-audio-row")) return "sound choices missing from the gear menu";
    const actions = await source("js/ui/screens/player/playerScreenMethods-68-load-subtitles.js");
    if (!actions.includes("toggleDubAudio(")) return "Dub β action missing";
    const cleanup = await source("js/ui/screens/player/playerScreenMethods-73-cleanup.js");
    if (!cleanup.includes("stopDubAudio(this)"))
      return "dub audio not stopped when leaving the player";
    const resolver = await source("js/core/debrid/directDebridResolver.js");
    if (!resolver.includes("resolveDubbedAudioSource(")) return "dub source resolve missing";
    return true;
  });

  await check("B39", "dub sync: automatic speed+offset, smooth sound, preload", async () => {
    const sync = await source("js/ui/screens/player/dubAudioSync.js");
    if (!sync.includes("estimateDubAlignment(")) return "automatic offset finder not used";
    if (!sync.includes("setPictureFactor(")) return "corrections no longer move the picture";
    if (!sync.includes("PRELOAD_AHEAD_S")) return "dub is no longer preloaded";
    if (!sync.includes("pictureSeekBroken")) return "no fallback when the picture cannot seek";
    const estimator = await source("js/ui/screens/player/dubOffsetEstimator.js");
    if (!estimator.includes("COMMON_SPEED_RATIOS")) return "speed candidates missing";
    return true;
  });

  await check("B40", "dub: a suspended audio engine cannot freeze the movie", async () => {
    const sync = await source("js/ui/screens/player/dubAudioSync.js");
    if (!sync.includes("installContextKeeper(")) return "taps no longer wake the audio engine";
    if (!sync.includes("await ensureRunning(context)"))
      return "movie attached to a suspended audio engine";
    if (!sync.includes('this.setStatus("tap")')) return "watchdog for a suspended engine missing";
    return true;
  });

  await check("B41", "dub loading shows percent and time left, and can be cancelled", async () => {
    const sync = await source("js/ui/screens/player/dubAudioSync.js");
    if (!sync.includes("export function preloadProgress")) return "loading progress missing";
    const panel = await source("js/ui/screens/player/playerDubAudio.js");
    // B312: the panel shows the stage being done (the voice's own loading with its percent).
    if (!panel.includes("panel.__stage")) return "panel no longer shows the loading progress";
    if (!panel.includes("dubAudioLoading")) return "loading can no longer be cancelled";
    return true;
  });

  await check(
    "B42",
    "dub: different cuts are not read as speed; search follows the offset",
    async () => {
      const sync = await source("js/ui/screens/player/dubAudioSync.js");
      if (!sync.includes("COMMON_SPEED_RATIOS.find("))
        return "speed guessed from any duration difference again";
      if (!sync.includes("center: synced ? this.offset : 0"))
        return "offset search no longer centred on the current offset";
      if (!sync.includes("WIDE_SEARCH_S")) return "no wide search when the match is lost";
      const panel = await source("js/ui/screens/player/playerDubAudio.js");
      if (!panel.includes("sameTitle")) return "dub source choice ignores the title";
      return true;
    }
  );

  await check("B43", "dub: a source with another film's duration is skipped", async () => {
    const sync = await source("js/ui/screens/player/dubAudioSync.js");
    if (!sync.includes("export function dubDurationMatches")) return "dub duration check missing";
    if (!sync.includes("throw new DubDurationMismatch"))
      return "engine no longer refuses another film";
    const panel = await source("js/ui/screens/player/playerDubAudio.js");
    if (!panel.includes("findDubSources(")) return "no longer tries the next dubbed source";
    if (!panel.includes("rejected.add(")) return "refused sources are offered again";
    return true;
  });

  await check(
    "B44",
    "iPhone layout: desktop styles stay off phones, menus and dialogs sized for phones",
    async () => {
      const runtime = await source("assets/runtime/browser-viewport-scale.js");
      if (!runtime.includes('html.classList.toggle("desktop-web", layout !== "mobile")'))
        return "desktop-only styles reach phones again (hero hidden)";
      if (!runtime.includes("nuvio-phone-back-btn"))
        return "phone back button missing on screens without the tab bar";
      const css = await source("css/mobile.css");
      if (!css.includes(".nuvio-dialog-panel {")) return "dialogs no longer sized for phones";
      if (!css.includes("#account .qr-layout"))
        return "sign-in screen no longer one column on phones";
      if (!css.includes("--player-overlay-label-font: 28px"))
        return "player menus back to 5-7px text on phones";
      if (!css.includes(".player-volume-slider"))
        return "player buttons overlap the volume slider again";
      if (!/home-modern-hero-card \{\s*min-height: 0;/.test(css))
        return "phone hero text pushed below the card again";
      const screen = await source("js/ui/navigation/screen.js");
      if (!screen.includes('getAttribute?.("data-layout") === "mobile"'))
        return "first focus scrolls the phone Home past the hero again";
      const pointer = await source(
        "js/ui/screens/player/playerScreenMethods-70-on-pointer-activate.js"
      );
      if (!pointer.includes("data-player-dialog-close"))
        return "audio / speed menus cannot be closed on a phone";
      return true;
    }
  );

  await check(
    "B46",
    "iPhone profile screen: phone sizes, chosen profile does not cover the others",
    async () => {
      const css = await source("css/mobile.css");
      if (!css.includes("Profile selection on a phone (B46)"))
        return "phone rules for the profile screen missing";
      if (!/profile-card\.focused \.profile-avatar-ring[^{]*\{\s*width: 104px/.test(css))
        return "chosen profile circle back to TV size";
      if (!css.includes(".profile-main-layer > * {"))
        return "title squeezed away when the phone is sideways";
      return true;
    }
  );

  await check("B47", "Dub β panel buttons receive their taps and stay put", async () => {
    const engine = await source("js/ui/navigation/focusEngine.js");
    if (!engine.includes('closest?.("[data-native-click]")'))
      return "FocusEngine swallows clicks on the Dub β panel again";
    const panel = await source("js/ui/screens/player/playerDubAudio.js");
    if (!panel.includes('setAttribute("data-native-click"'))
      return "Dub β panel no longer opts out of FocusEngine clicks";
    // Either the Auto button keeps its space (visibility) or it is the last one in the
    // row, so showing and hiding it cannot move the - / + buttons (Codex layout, B271).
    if (
      !panel.includes("autoButton.style.visibility") &&
      !panel.includes("adjustment.append(minus, offset, plus, autoButton)")
    )
      return "Auto button shifts the other buttons under the finger again";
    if (!panel.includes("__pinnedUntil"))
      return "panel hides in the middle of a series of taps again";
    return true;
  });

  await check(
    "B49",
    "the selected source is kept when the browser reports no decoded audio",
    async () => {
      const watch = await source("js/ui/screens/player/silentAudioWatch.js");
      if (watch.includes("switchAwayFromSilentSource("))
        return "the silent-audio watcher can still switch sources";
      const mount = await source("js/ui/screens/player/playerScreenMethods-01-mount.js");
      if (!mount.includes("startSilentAudioWatch(this)"))
        return "first source of a title not watched";
      const play = await source(
        "js/ui/screens/player/playerScreenMethods-34-play-stream-by-url.js"
      );
      if (!play.includes("startSilentAudioWatch(this)")) return "sources picked later not watched";
      return true;
    }
  );

  await check(
    "B50",
    "skip intro times reach the browser; skip / next-episode buttons sized for phones",
    async () => {
      const repo = await source("js/data/repository/skipIntroRepository.js");
      if (!repo.includes("fetchViaBrowserProxy(url, init)"))
        return "IntroDB / AnimeSkip fetched directly again (blocked by CORS in the browser)";
      const css = await source("css/mobile.css");
      if (!css.includes(".player-skip-intro-btn"))
        return "Skip Intro button back to TV size on phones";
      if (!css.includes(".player-next-episode-card {"))
        return "next-episode card back to TV size on phones";
      return true;
    }
  );

  await check(
    "B51",
    "next episode plays by itself for everyone unless a profile turned it off",
    async () => {
      const store = await source("js/data/local/playerSettingsStore.js");
      if (!store.includes("autoplayNextEpisode: true,"))
        return "autoplay of the next episode is off by default again";
      if (!store.includes("persistentSettings.autoplayNextEpisodeChosen === true"))
        return "old saved 'off' values switch it off again";
      const sync = await source("js/core/profile/profileSettingsSyncFeature-player-settings.js");
      if (!sync.includes('"stream_auto_play_next_episode_chosen"'))
        return "a profile's own choice no longer syncs";
      return true;
    }
  );

  await check(
    "B52",
    "the progress bar can be dragged like YouTube (finger and mouse)",
    async () => {
      const scrub = await source("js/ui/screens/player/progressScrub.js");
      for (const needle of [
        "setPointerCapture",
        "pointermove",
        "seekProgressToRatio",
        "data-native-click"
      ]) {
        if (!scrub.includes(needle)) return `progress bar drag lost ${needle}`;
      }
      const mount = await source(
        "js/ui/screens/player/playerScreenMethods-15-apply-manifest-track-selection.js"
      );
      if (!mount.includes("attachProgressScrub(this, progressShellEl)"))
        return "the drag is not attached to the bar";
      const css = await source("css/mobile.css");
      if (!css.includes("padding: 42px 0 20px;"))
        return "phone touch area of the bar changed (must not cover the buttons)";
      return true;
    }
  );

  await check(
    "B53",
    "first-visit tutorial: shown once on Home, replayable from Settings and the profile picker",
    async () => {
      for (const file of [
        "js/ui/onboarding/onboardingTour.js",
        "js/ui/onboarding/onboardingSteps.js",
        "css/onboarding.css"
      ]) {
        if (!(await source(file)).length) return `${file} is empty`;
      }
      const app = await source("js/app.js");
      if (!app.includes("watchForFirstVisit(Router)"))
        return "app.js no longer starts the tutorial";
      const tour = await source("js/ui/onboarding/onboardingTour.js");
      if (!tour.includes("nuvioTutorialSeen"))
        return "the tutorial no longer remembers it was seen";
      if (!tour.includes("data-native-click")) return "the tutorial overlay lost data-native-click";
      const settings = await source(
        "js/ui/screens/settings/settingsScreenMethods-12-render-trakt-stats-strip.js"
      );
      if (!settings.includes("about:tutorial")) return "Settings > About lost 'Ver tutorial'";
      const picker = await source("js/core/profile/profileSelectionScreenMethods-01-mount.js");
      if (!picker.includes("profile-tutorial-btn") || !picker.includes("startOnboardingTour"))
        return "the profile picker lost its 'Ver tutorial' button";
      return true;
    }
  );

  await check(
    "B56",
    "desktop Home: a preview card with synopsis and Play opens on the poster; the page does not scroll",
    async () => {
      const card = await source("js/ui/screens/home/homeHoverCard.js");
      for (const needle of [
        "installHomeHoverCard",
        "placeHoverCard",
        "playOnLoad",
        "hhc-desc",
        "Mais informações"
      ]) {
        if (!card.includes(needle)) return `preview card lost ${needle}`;
      }
      const layout = await source("js/ui/screens/home/modernHomeLayout.js");
      if (!layout.includes('data-hero-action="play"')) return "the highlight has no Play button";
      const dpad = await source("js/ui/screens/home/homeScreenMethods-19-handle-home-dpad.js");
      if (dpad.includes("this.scheduleHoverHeroVisible?.(target)"))
        return "hovering a poster brings the fixed hero over the page again";
      if (dpad.includes("showHeroForNode") || dpad.includes("shouldShowHeroFirst"))
        return "a click scrolls the page back up to the highlight again";
      if (
        !dpad.includes("installHomeHoverCard(this)") ||
        !dpad.includes("installHomeHeroActions(this)")
      )
        return "the preview card / highlight buttons are not wired into Home";
      const css = await source("css/home-hero-desktop.css");
      if (!/home-hero-modern {[^}]*position: relative/s.test(css))
        return "the desktop highlight is no longer part of the page";
      return true;
    }
  );

  await check("B63", "addons: turning one on or off is sent to the account", async () => {
    const screen = await source("js/ui/screens/plugin/pluginScreen.js");
    if (!screen.includes('notifyAddonsChanged("toggle")'))
      return "the on/off button no longer syncs, so the addon comes back";
    return true;
  });

  // ---- Unit tests --------------------------------------------------------
  const tests = await run(process.execPath, [
    "--test",
    "js/data/local/autoplayNextDefault.test.mjs",
    "js/ui/screens/player/progressScrub.test.mjs",
    "js/ui/screens/home/homeHoverCard.test.mjs",
    "js/core/streams/brokenStreamStore.test.mjs",
    "js/core/streams/streamCategories.test.mjs",
    "js/core/streams/playerQualityMenu.test.mjs",
    "js/core/streams/oneClickPlay.test.mjs",
    "js/core/streams/fakeVideo.test.mjs",
    "js/ui/screens/player/playableSources.test.mjs",
    "js/ui/screens/player/portugueseSearch.test.mjs",
    "js/ui/screens/player/playerAudioMenu.test.mjs",
    "js/core/streams/audioDefault.test.mjs",
    "js/core/streams/linkCheck.test.mjs",
    "js/ui/screens/player/dubOffsetMemory.test.mjs",
    "js/ui/onboarding/onboardingTour.test.mjs",
    "js/ui/screens/player/silentAudioWatch.test.mjs",
    "js/ui/screens/player/playerDubAudio.test.mjs",
    "js/ui/screens/player/dubOffsetEstimator.test.mjs",
    "js/ui/screens/player/dubAudioSync.test.mjs",
    "js/ui/screens/player/dubStages.test.mjs",
    "js/ui/screens/player/dubCutNotice.test.mjs",
    "js/ui/screens/player/cinemaEnhance.test.mjs",
    "js/core/streams/dubbedStreamOrdering.test.mjs",
    "js/core/debrid/torboxAudioChoice.test.mjs",
    "js/core/debrid/torboxWebStream.test.mjs",
    "scripts/test-profile-scoped-store-cache.mjs",
    "scripts/test-general-settings-store.mjs",
    "scripts/test-supports-root-dedupe.mjs",
    "scripts/test-flex-gap-fallback-selectors.mjs",
    "js/core/network/httpClientCooldown.test.mjs",
    "js/data/remote/api/debridApiTimeout.test.mjs",
    "scripts/test-plugin-service-lifecycle.mjs"
  ]);
  record(
    "B08",
    "unit tests (profile store, http client, debrid, plugins)",
    tests.code === 0,
    tests.output.slice(-1500)
  );

  // ---- Live server checks -----------------------------------------------
  const echo = await startEchoServer();
  const fakeSupabase = await startFakeSupabase();
  const appPort = await freePort();
  let app;
  try {
    app = await startAppServer(appPort, {
      NUVIO_SUPABASE_URL: fakeSupabase.url,
      NUVIO_SUPABASE_ANON_KEY: FAKE_ANON_KEY,
      SUPABASE_SERVICE_ROLE_KEY: FAKE_SERVICE_KEY
    });
    const echoUrl = `http://127.0.0.1:${echo.port}/echo`;
    const proxyUrl = (target) => `${app.base}/__nuvio_proxy?url=${encodeURIComponent(target)}`;

    await check("B06", "site redirects to the login page without a session", async () => {
      const response = await fetch(`${app.base}/`, {
        redirect: "manual",
        headers: { Accept: "text/html" }
      });
      if (
        response.status !== 302 ||
        !String(response.headers.get("location")).includes("/__login")
      ) {
        return `expected 302 to /__login, got ${response.status} ${response.headers.get("location")}`;
      }
    });
    await check(
      "B06",
      "player preview keeps the login gate and returns to the test link",
      async () => {
        const suffix = "?playerTeste=1";
        const response = await fetch(app.base + "/" + suffix, { redirect: "manual" });
        if (response.status !== 302 || response.headers.get("location") !== "/__login" + suffix)
          return "preview skipped login or lost the test flag";
        const signedIn = await fetch(app.base + "/__login" + suffix, {
          method: "POST",
          redirect: "manual",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: "password=" + encodeURIComponent(PASSWORD)
        });
        if (signedIn.status !== 302 || signedIn.headers.get("location") !== "/" + suffix)
          return "login did not return to player preview";
      }
    );
    await check("B06", "proxy refuses requests without a session", async () => {
      const response = await fetch(proxyUrl(echoUrl));
      if (response.status !== 401) return `expected 401, got ${response.status}`;
    });
    await check(
      "B334",
      "PWA metadata is installable while private app files remain behind login",
      async () => {
        const loginPage = await fetch(`${app.base}/__login`);
        if (!(await loginPage.text()).includes('href="/manifest.webmanifest"'))
          return "login has no manifest";
        for (const resource of [
          "/manifest.webmanifest",
          "/assets/brand/vips-club-icon-192.png",
          "/assets/brand/vips-club-icon-512.png",
          "/pwa-sw.js",
          "/offline-downloads.html",
          "/offline-downloads.js",
          "/js/core/downloads/downloadQueueStore.js",
          "/js/core/downloads/opfsSink.js",
          "/js/core/downloads/downloadFile.js",
          "/js/core/downloads/fileKind.js",
          "/js/core/downloads/saveToDevice.js"
        ]) {
          const response = await fetch(app.base + resource, { redirect: "manual" });
          if (response.status !== 200) return `${resource} returned ${response.status}`;
        }
        for (const resource of ["/app.bundle.js", "/nuvio.env.js", "/build-id.json"]) {
          const response = await fetch(app.base + resource, { redirect: "manual" });
          if (response.status !== 401) return `${resource} escaped the login gate`;
        }
      }
    );
    await check("B06", "wrong password is rejected", async () => {
      const response = await fetch(`${app.base}/__login`, {
        method: "POST",
        redirect: "manual",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "password=wrong"
      });
      if (response.status !== 401) return `expected 401, got ${response.status}`;
    });

    const login = await fetch(`${app.base}/__login`, {
      method: "POST",
      redirect: "manual",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `password=${encodeURIComponent(PASSWORD)}`
    });
    const cookie = String(login.headers.get("set-cookie") || "").split(";")[0];
    record(
      "B06",
      "correct password logs in",
      login.status === 302 && cookie.startsWith("nuvio_session="),
      `status ${login.status}`
    );
    const withCookie = (init = {}) => ({
      ...init,
      headers: { ...(init.headers || {}), Cookie: cookie }
    });

    await check("B01", "nuvio.env.js enables the proxy and browser plugins", async () => {
      const text = await (await fetch(`${app.base}/nuvio.env.js`, withCookie())).text();
      if (
        !text.includes("__NUVIO_WEB_PROXY__") ||
        !text.includes("__NUVIO_ALLOW_BROWSER_PLUGIN_RUNTIME__ = true")
      ) {
        return "web dev flags missing from nuvio.env.js";
      }
    });
    await check("B05", "proxy works with the session cookie and forwards headers", async () => {
      const response = await fetch(
        proxyUrl(echoUrl),
        withCookie({
          headers: {
            "X-Nuvio-Proxy-Headers": encodeHeaders({
              "User-Agent": "RegressionUA/1",
              Referer: "https://example.com/"
            })
          }
        })
      );
      if (response.status !== 200) return `expected 200, got ${response.status}`;
      const echoed = await response.json();
      if (
        echoed.headers["user-agent"] !== "RegressionUA/1" ||
        echoed.headers.referer !== "https://example.com/"
      ) {
        return `headers not forwarded: ${JSON.stringify(echoed.headers)}`;
      }
    });
    await check(
      "B04",
      "multipart form bodies keep their content type through the proxy",
      async () => {
        const form = new FormData();
        form.set("magnet", "magnet:?xt=urn:btih:regression");
        form.set("add_only_if_cached", "true");
        const response = await fetch(proxyUrl(echoUrl), withCookie({ method: "POST", body: form }));
        const echoed = await response.json();
        const contentType = String(echoed.headers["content-type"] || "");
        if (!/^multipart\/form-data; boundary=/.test(contentType))
          return `content-type lost: "${contentType}"`;
        if (!echoed.body.includes("magnet:?xt=urn:btih:regression"))
          return "form field missing from body";
      }
    );
    await check("B02", "proxy refuses metadata/link-local targets", async () => {
      const response = await fetch(
        proxyUrl("http://169.254.169.254/latest/meta-data"),
        withCookie()
      );
      if (response.status !== 403) return `expected 403, got ${response.status}`;
    });
    await check("BUILD", "app bundle is served after login", async () => {
      const response = await fetch(`${app.base}/app.bundle.js`, withCookie());
      if (response.status !== 200) return `expected 200, got ${response.status}`;
    });

    await check("B104", "a TV browser gets the same player as PC and phone", async () => {
      const text = await (await fetch(`${app.base}/nuvio.env.js`, withCookie())).text();
      if (!text.includes('__NUVIO_PLATFORM__ = "browser"')) {
        return "TV browsers fall back to the old player";
      }
    });
    await check("B11", "automatic sign-in requires the site password", async () => {
      const response = await fetch(`${app.base}/__auto_session`);
      if (response.status !== 401) return `expected 401 without a session, got ${response.status}`;
    });
    await check("B11", "automatic sign-in returns a household session", async () => {
      const response = await fetch(`${app.base}/__auto_session`, withCookie());
      if (response.status !== 200) {
        return `expected 200, got ${response.status}: ${await response.text()}\n${app.getLog().slice(-600)}`;
      }
      const session = await response.json();
      if (!session.access_token || !session.refresh_token) return "tokens missing";
    });
    await check("B11", "nuvio.env.js signs a new browser in before the app starts", async () => {
      const text = await (await fetch(`${app.base}/nuvio.env.js`, withCookie())).text();
      if (!text.includes("nuvioHouseholdAutoSession") || !text.includes('"/__auto_session"')) {
        return "auto sign-in snippet missing from nuvio.env.js";
      }
      if (text.includes(FAKE_SERVICE_KEY)) return "service role key leaked into nuvio.env.js";
      if (!text.includes("__nuvioAuthDebugLog"))
        return "login history (B13) missing from nuvio.env.js";
    });
    await check("B12", "status page needs the site password", async () => {
      const response = await fetch(`${app.base}/__status`);
      if (response.status !== 401) return `expected 401 without a session, got ${response.status}`;
    });
    await check("B12", "status page shows Supabase profiles without leaking keys", async () => {
      const response = await fetch(`${app.base}/__status`, withCookie());
      const html = await response.text();
      if (response.status !== 200) return `expected 200, got ${response.status}`;
      if (html.includes(FAKE_SERVICE_KEY) || html.includes(FAKE_ANON_KEY)) {
        return "a key leaked into /__status";
      }
      if (!html.includes("1. Relssi (foto)")) return "profiles from Supabase not listed";
      if (!html.includes("user-household")) return "household account id missing";
      if (!html.includes("1: Torrentio")) return "saved addons not listed";
      if (!html.includes("conectado: torbox")) return "TorBox connection not shown";
      if (!html.includes("04-table-access.sql")) return "denied table read (B18) not reported";
      if (html.includes("SECRET-TORBOX-KEY")) return "TorBox credential leaked into /__status";
    });

    await check("B213", "dub sync server measures with EternalDub", async () => {
      const dir = path.join(rootDir, "services", "vipsclub");
      const sync = await readFile(path.join(dir, "dubsync.py"), "utf8");
      if (!sync.includes("eternal.detectar_rapido")) return "dubsync.py no longer calls EternalDub";
      const detector = await readFile(path.join(dir, "eternaldub_detect.py"), "utf8");
      if (!detector.includes("def detectar_rapido"))
        return "eternaldub_detect.py lost detectar_rapido";
      const license = await readFile(path.join(dir, "ETERNALDUB-LICENSE.txt"), "utf8");
      if (!license.includes("MIT License")) return "EternalDub license missing";
    });

    await check(
      "B304",
      "the dub server reads the files and the iPhone never goes silent",
      async () => {
        const dir = path.join(rootDir, "services", "vipsclub");
        const remux = await readFile(path.join(dir, "remux.py"), "utf8");
        if (remux.includes("stderr=subprocess.PIPE"))
          return "remux.py pipes ffmpeg's log again (a full pipe stalls the dub)";
        const sync = await readFile(path.join(dir, "dubsync.py"), "utf8");
        if (!sync.includes("0:a:{track}"))
          return "dubsync.py no longer reads the chosen audio track";
        const player = await readFile(
          path.join(rootDir, "js", "ui", "screens", "player", "playerDubAudio.js"),
          "utf8"
        );
        if (!player.includes("withFile: true"))
          return "the dub no longer sends the file to the server";
        const dubSync = await readFile(
          path.join(rootDir, "js", "ui", "screens", "player", "dubAudioSync.js"),
          "utf8"
        );
        if (!dubSync.includes('plan.action === "jump" && this.aligned'))
          return "the server's dub moves the picture again";
      }
    );

    await check(
      "B305",
      "on iPhone the server's dub is paused, never unmuted while it plays",
      async () => {
        const dubSync = await readFile(
          path.join(rootDir, "js", "ui", "screens", "player", "dubAudioSync.js"),
          "utf8"
        );
        const hold = dubSync.slice(
          dubSync.indexOf("  holdOriginal(on"),
          dubSync.indexOf("  releaseOriginal(")
        );
        if (!hold) return "holdOriginal / releaseOriginal not found";
        if (hold.includes("dub.muted = true"))
          return "the original sound mutes the dub again (iPhone pauses it when unmuted)";
        if (!dubSync.includes("this.tickAligned(target, now)"))
          return "the server's dub on iPhone no longer waits ahead of the picture";
        const sync = await readFile(
          path.join(rootDir, "services", "vipsclub", "dubsync.py"),
          "utf8"
        );
        if (!sync.includes("pace=MIN_READ_PACE")) return "a slow voice is read to the end again";
      }
    );

    await check(
      "B306",
      "on iPhone the server's dub keeps playing; voices are measured four at once",
      async () => {
        const dubSync = await readFile(
          path.join(rootDir, "js", "ui", "screens", "player", "dubAudioSync.js"),
          "utf8"
        );
        const hold = dubSync.slice(
          dubSync.indexOf("  holdOriginal(on"),
          dubSync.indexOf("  releaseOriginal(")
        );
        if (hold.includes("dub.pause()"))
          return "the original sound pauses the dub again (iPhone does not load it while paused)";
        if (dubSync.includes("cueDub(")) return "the dub waits paused for the picture again";
        const dub = await readFile(
          path.join(rootDir, "js", "ui", "screens", "player", "playerDubAudio.js"),
          "utf8"
        );
        if (!/const PARALLEL_MEASURES = [4-9];/.test(dub)) return "fewer than four voices at once";
        if (!dub.includes("await firstMeasured(prepared, i, to)"))
          return "a ready voice waits again behind a slow one";
        const sync = await readFile(
          path.join(rootDir, "services", "vipsclub", "dubsync.py"),
          "utf8"
        );
        if (!sync.includes("antes_dos_pontos=ahead"))
          return "the checking places are read one after another again";
        if (!/_slots = threading\.BoundedSemaphore\([4-9]\)/.test(sync))
          return "the server takes fewer than four measurings";
      }
    );

    await check(
      "B307",
      "a TorBox file the browser does not open plays from TorBox's HLS; one voice is measured once",
      async () => {
        const player = (file) =>
          readFile(path.join(rootDir, "js", "ui", "screens", "player", file), "utf8");
        const race = await player("sourceRace.js");
        if (!race.includes("torboxHlsOf(stream)"))
          return "the race drops a TorBox file that does not open instead of using its HLS";
        const errors = await player(
          "playerScreenMethods-17-get-web-header-restricted-stream-message.js"
        );
        if (!errors.includes("this.tryTorboxHlsAfterError?.()"))
          return "a playback error no longer tries TorBox's HLS of the same file";
        const resolver = await readFile(
          path.join(rootDir, "js", "core", "debrid", "directDebridResolver.js"),
          "utf8"
        );
        if (!resolver.includes("hlsUrl: resolvedHlsUrl"))
          return "TorBox's HLS of a file kept direct is not kept";
        if (!resolver.includes("_torboxFileAsks"))
          return "four voices ask for the same link four times";
        const dub = await player("playerDubAudio.js");
        if (!dub.includes("sameVoice(screen, seen, dub)"))
          return "the same voice from two add-ons is measured twice";
        const detect = await readFile(
          path.join(rootDir, "services", "vipsclub", "eternaldub_detect.py"),
          "utf8"
        );
        if (!detect.includes("if len(janelas) + (len(pontos) - k - 1) < 3:"))
          return "a dub of another cut is checked to the end";
      }
    );

    await check(
      "B308",
      "a failed automatic dub tells the person to look for a source with its own dub",
      async () => {
        const player = (file) =>
          readFile(path.join(rootDir, "js", "ui", "screens", "player", file), "utf8");
        const dub = await player("playerDubAudio.js");
        if (
          !dub.includes(
            "Dublagem automática indisponível. Confira se há uma fonte com dublagem nativa"
          )
        )
          return "the sentence for a failed automatic dub is gone";
        if (!dub.includes("stillWanted: stillLoading"))
          return "a voice measured beside the playing one logs its failure again";
        const autoDub = await player("movieAutoDub.js");
        if ((autoDub.match(/showAspectToast\?\.\(AUTO_DUB_UNAVAILABLE/g) || []).length < 2)
          return "every round tried (or the server asleep) ends without telling the person";
        const pointer = await readFile(
          path.join(rootDir, "scripts", "test-player-pointer-surface.mjs"),
          "utf8"
        );
        if (!pointer.includes("renderControlButtons() {}"))
          return "the picture-click test no longer matches the website's click";
      }
    );

    await check(
      "B309",
      "the measurings left on the server stop once a voice plays or the search ends",
      async () => {
        const dub = await readFile(
          path.join(rootDir, "js", "ui", "screens", "player", "playerDubAudio.js"),
          "utf8"
        );
        if (!dub.includes("dropDubMeasures(screen, measureJobs);"))
          return "the search leaves its other measurings running on the server";
        if (!dub.includes("stillWanted: stillLoading, job }"))
          return "a measuring has no name the site can stop it by";
        const client = await readFile(
          path.join(rootDir, "js", "ui", "screens", "player", "remuxDubClient.js"),
          "utf8"
        );
        if (!client.includes("/gradio_api/remux/cancel"))
          return "the site cannot ask the server to stop a measuring";
        const server = await readFile(
          path.join(rootDir, "services", "vipsclub", "dubsync.py"),
          "utf8"
        );
        if (
          !server.includes('if job_stopped(job):\r\n            raise SyncError("cancelled")') &&
          !server.includes('if job_stopped(job):\n            raise SyncError("cancelled")')
        )
          return "the server keeps reading for a measuring nobody wants";
        const app = await readFile(path.join(rootDir, "services", "vipsclub", "app.py"), "utf8");
        if (!app.includes('sub == "/cancel"')) return "the server has no way to stop a measuring";
      }
    );

    await check(
      "B310",
      "a dub of another cut plays piece by piece, with the movie's own sound between",
      async () => {
        const vips = (name) => readFile(path.join(rootDir, "services", "vipsclub", name), "utf8");
        const map = await vips("dubmap.py");
        if (!map.includes("def build_map(")) return "the server has no map of another cut";
        if (!map.includes("MIN_COVER"))
          return "a map that covers little of the movie is still used";
        if (!(await vips("enviar-para-o-space.ps1")).includes('"dubmap.py"'))
          return "the map is not sent to the server, which then does not start";
        const server = await vips("dubsync.py");
        if (!server.includes("_map_cut(")) return "the measuring no longer maps another cut";
        if (!server.includes('"end": round(float(main_duration), 3)'))
          return "the map does not say where the movie ends";
        const remux = await vips("remux.py");
        if (!remux.includes("class _Feeder(") || !remux.includes("def plan("))
          return "the server no longer makes the voice piece by piece";
        const app = await vips("app.py");
        if (!app.includes('body.get("fill_url")'))
          return "the server is not told the movie's sound";
        const client = await readFile(
          path.join(rootDir, "js", "ui", "screens", "player", "remuxDubClient.js"),
          "utf8"
        );
        if (!client.includes("export function cleanDubPieces(") || !client.includes("fill_url:"))
          return "the site no longer passes the pieces to the server";
        const dub = await readFile(
          path.join(rootDir, "js", "ui", "screens", "player", "playerDubAudio.js"),
          "utf8"
        );
        if (!dub.includes('fillUrl: pieces.length ? movie.url : ""'))
          return "the scenes the dub lacks are silent instead of the movie's own sound";
        if (!dub.includes("{ timeoutMs: 210000, stillWanted: stillLoading, job }"))
          return "the site stops waiting before the map can be made";
      }
    );

    await check(
      "B311",
      "the map of another cut reads each second once and is not misled by dialogue",
      async () => {
        const vips = (name) => readFile(path.join(rootDir, "services", "vipsclub", name), "utf8");
        const map = await vips("dubmap.py");
        if (!map.includes("class _Held:") || !map.includes('self.held["dub"].get(start, end)'))
          return "the map reads the same part of the dub again for every look";
        if (!map.includes("self.dub_budget = max(DUB_BUDGET_S, 1.05 * self.dub_dur)"))
          return "the map gives up on a long dub before it has read it once";
        if (map.includes("for n_lo, n_hi in neither:"))
          return "a probe that heard only dialogue still moves the cut";
        if (!map.includes("def _two_places("))
          return "the probes between two cuts stay inside one dialogue scene";
        if (!map.includes('raise MapError("nothing-heard")'))
          return "a dub found nowhere along the movie still costs the 40 s looks";
        const detect = await vips("eternaldub_detect.py");
        if (!detect.includes("outras, falhas_outras = verificar(outra)"))
          return "the points are not tried at the other speed the first place found";
        if (!(await vips("dubsync.py")).includes("[dubsync] 1º trecho:"))
          return "the server's log does not say which speeds the first place had";
      }
    );

    await check(
      "B313",
      "on a tablet the player's tools sit right of the play button, not under it",
      async () => {
        const css = await readFile(path.join(rootDir, "css", "zz-responsive-player.css"), "utf8");
        if (css.includes("@media (orientation: portrait), (min-height: 521px) {"))
          return "the phone's centered tools row also applies on tablets, under the play button";
        if (!css.includes("@media (max-width: 719px) and (orientation: portrait)"))
          return "the phone's tools row is no longer limited to phone widths";
        if (!css.includes("flex: 0 0 calc(44 * var(--ctl-u, 2px)) !important;"))
          return "the tablet's tools shrink to 26px beside the play button";
      }
    );

    await check(
      "B319",
      "the sound of a cinema recording brings the voice forward and has its own switch, off at first",
      async () => {
        const fix = await source("js/ui/screens/player/cinemaEnhance.js");
        if (!fix.includes("data-cinema-sound-switch"))
          return "the gear lost the cinema sound switch";
        if (!fix.includes('getItem(SOUND_KEY) === "1"'))
          return "the cinema sound is no longer off until turned on";
        const remux = await source("services/vipsclub/remux.py");
        if (
          remux.includes("afftdn") ||
          !remux.includes("extrastereo") ||
          !remux.includes("treble=")
        )
          return "the cinema sound went back to taking noise out instead of bringing the voice back";
      }
    );

    await check(
      "B318",
      "a film recorded in a cinema is framed, brightened and its sound cleaned",
      async () => {
        const fix = await source("js/ui/screens/player/cinemaEnhance.js");
        if (!fix.includes("data-cinema-fix-switch")) return "the gear lost the cinema switch";
        if (!fix.includes("requestCinemaScreen(") || !fix.includes("startCinemaSound("))
          return "the cinema fix no longer asks for the screen or the cleaned sound";
        const life = await source("js/ui/screens/player/playerVideoLifecycleHandlers.js");
        if (!life.includes("startCinemaFix(this)"))
          return "the cinema fix no longer starts with the film";
        const aspect = await source(
          "js/ui/screens/player/playerScreenMethods-64-move-sources-focus.js"
        );
        if (!aspect.includes("video.dataset?.cinemaTransform"))
          return "the screen zoom is lost when the picture is fitted";
        const remux = await source("services/vipsclub/remux.py");
        if (
          !remux.includes("def find_screen(") ||
          !remux.includes("if clean and audio_only and not pieces:")
        )
          return "the server no longer finds the screen or cleans the sound";
      }
    );

    await check(
      "B316",
      "a series waits for the add-on it was watched on and does not race it away",
      async () => {
        const auto = await source(
          "js/ui/screens/stream/streamScreenMethods-05-maybe-auto-resume-stream.js"
        );
        if (!auto.includes("rememberedAddonMissing(choice, ready, installedAddonNames)"))
          return "automatic play no longer waits for the remembered add-on";
        const race = await source("js/ui/screens/player/sourceRace.js");
        if (!race.includes("if (keepsRememberedAddon(screen, primary)) return primary;"))
          return "the source race can replace the remembered add-on";
      }
    );

    await check(
      "B315",
      "a dub of another cut of the film says a moment of it may fail and comes back",
      async () => {
        const notice = await source("js/ui/screens/player/dubCutNotice.js");
        if (!notice.includes("duração diferente") || !notice.includes("volta ao normal"))
          return "the notice no longer says the dub and the film differ and that it comes back";
        const dub = await source("js/ui/screens/player/playerDubAudio.js");
        if (!dub.includes("if (pieces.length) showDubCutNotice();"))
          return "a dub of another cut starts without the notice";
        if (!dub.includes("closeDubCutNotice();"))
          return "the notice stays after the dub is turned off";
      }
    );

    await check(
      "B314",
      "the dub window's lines are changed in place, the voice is nudged from 40 ms, cut points are looked for far",
      async () => {
        const notice = await source("js/ui/screens/player/dubStartNotice.js");
        if (notice.includes("replaceChildren"))
          return "the dub window makes its lines again every second (the circle flickers)";
        if (!notice.includes("list.insertBefore(line.item"))
          return "the dub window's lines are not kept";
        const sync = await source("js/ui/screens/player/dubAudioSync.js");
        if (
          !sync.includes("const START_NUDGE_S = 0.04;") ||
          !sync.includes("const STOP_NUDGE_S = 0.015;")
        )
          return "a voice 64 ms ahead of the lips is left there";
        const detect = await readFile(
          path.join(rootDir, "services", "vipsclub", "eternaldub_detect.py"),
          "utf8"
        );
        if (!detect.includes("tentativas_ponto.append((0.0, folga_corte, Z_LONGE))"))
          return "a point of another cut is only looked for 60 s away";
        if (!detect.includes('abs(x["r"] - esc["r"]) * dur_filme > folga_ponto'))
          return "the points are tried again at a speed their slack already covers";
      }
    );

    await check(
      "B312",
      "the dub's loading window shows the stages the server reports, not a guessed percent",
      async () => {
        const vips = (name) => readFile(path.join(rootDir, "services", "vipsclub", name), "utf8");
        const sync = await vips("dubsync.py");
        if (!sync.includes("def tell(job, stage") || !sync.includes("def progress_of(jobs)"))
          return "the server no longer keeps what each measuring is doing";
        if (!sync.includes("etapa=stage,")) return "the measuring's places and points are not told";
        if (!sync.includes('step=lambda name, part=None, parts=None: tell(job, f"mapa-{name}"'))
          return "the map of another cut is not told";
        if (!(await vips("app.py")).includes('sub == "/progress"'))
          return "the server has no /progress for the site";
        const dub = await source("js/ui/screens/player/playerDubAudio.js");
        if (!dub.includes("poll: alignedMode ? requestDubProgress : null"))
          return "the loading window does not ask the server what it is doing";
        if (dub.includes("askPercent") || dub.includes("const creep = setInterval"))
          return "a percentage that only creeps is back in the dub's loading";
        if (!dub.includes("stage.job(job);")) return "the window cannot ask about a measuring";
        const notice = await source("js/ui/screens/player/dubStartNotice.js");
        if (!notice.includes("node.__stages = draw"))
          return "the message in the middle no longer lists the stages";
        const auto = await source("js/ui/screens/player/movieAutoDub.js");
        if (!auto.includes("const until = Date.now() + NOTICE_MAX_MS;"))
          return "the message closes before a long measuring ends";
      }
    );

    await check("B217", "the website reloads itself when a newer build is online", async () => {
      const id = JSON.parse(await readFile(path.join(rootDir, "dist", "build-id.json"), "utf8")).id;
      if (!/^\d{10,}$/.test(String(id))) return "dist/build-id.json has no build id";
      const bundle = await readFile(path.join(rootDir, "dist", "app.bundle.js"), "utf8");
      if (!bundle.includes(`"${id}"`)) return "the bundle does not carry the same build id";
    });

    await check(
      "B320",
      "assets are cached but the bundle and html still revalidate; compression is async",
      async () => {
        const srv = await source("scripts/serve.mjs");
        if (!srv.includes("function cacheControlFor")) return "cache policy function is gone";
        if (srv.includes("brotliCompressSync") || srv.includes("gzipSync"))
          return "compression is synchronous again and blocks the server";
        if (!/assets\\\/runtime/.test(srv))
          return "assets/runtime is no longer excluded from the long cache";
        const m = srv.match(/function cacheControlFor[\s\S]*?\r?\n}\r?\n/);
        if (!m || /bundle|index\.html|\.css/.test(m[0].replace(/\/\/.*$/gm, "")))
          return "the bundle, css or html would be cached for a long time";
      }
    );

    await check(
      "B321",
      "index.html opens connections to fonts, posters and catalog early",
      async () => {
        const html = await source("index.html");
        for (const host of ["fonts.googleapis.com", "fonts.gstatic.com", "image.tmdb.org"])
          if (!html.includes(`rel="preconnect" href="https://${host}"`))
            return `preconnect to ${host} is missing`;
      }
    );

    await check(
      "B322",
      "addon 'nothing found' placeholder streams are dropped before selection",
      async () => {
        const repo = await source("js/data/repository/streamRepository.js");
        if (!repo.includes(".filter((stream) => !isPlaceholderStream(stream))"))
          return "streamRepository no longer filters placeholder streams";
        await source("js/core/streams/placeholderStream.js");
      }
    );

    await check(
      "B323",
      "sound leveling adds a missing file to TorBox only after a click",
      async () => {
        const level = await source("js/ui/screens/player/playerSoundLevel.js");
        if (!level.includes("listenablePicture(screen, video, { addIfMissing: true })"))
          return "sound leveling no longer adds a missing file to TorBox";
        const resolver = await source("js/core/debrid/directDebridResolver.js");
        if (!resolver.includes("export async function addToTorbox("))
          return "addToTorbox is missing";
      }
    );

    await check(
      "B324",
      "Nivelado holds explosions below speech and ends in a limiter",
      async () => {
        const leveler = await source("js/ui/screens/player/soundLeveler.js");
        if (!leveler.includes("chain.trim.connect(chain.limiter)")) return "the limiter is gone";
        if (!leveler.includes("soft: { threshold: -36")) return "Nivelado is gentle again";
      }
    );

    await check("B325", "the torrent hash is read from an add-on's ready link", async () => {
      const resolver = await source("js/core/debrid/directDebridResolver.js");
      if (!resolver.includes("hashInLink(stream)")) return "the link's hash is not used";
    });

    await check(
      "B331",
      "search ranks well-known matches first; Discover has services and Ver mais",
      async () => {
        const search = await source(
          "js/ui/screens/search/searchScreenMethods-02-load-discover-rows.js"
        );
        if (!search.includes("rankSearchResults("))
          return "search rows keep the add-on's raw order";
        if (!search.includes("fetchTmdbPopularity("))
          return "search no longer asks TMDB which titles are popular";
        const reload = await source(
          "js/ui/screens/search/discoverScreenMethods-02-reload-items.js"
        );
        if (!reload.includes("fetchServicePage("))
          return "the Serviço filter no longer loads the service list";
        if (!reload.includes("loadMoreFromButton()")) return "Ver mais is gone";
        const events = await source(
          "js/ui/screens/search/discoverScreenMethods-06-bind-card-events.js"
        );
        if (!events.includes('"discoverLoadMore"')) return "Ver mais does not answer Enter";
        const rt = await source("js/core/rt/rtFilters.js");
        if (!rt.includes("score.criticsCount != null && score.criticsCount < f.minReviews"))
          return "Nº de críticas drops titles without a count again (the screen goes empty)";
      }
    );

    await check("B330", "the sources window stays on the add-on that is playing", async () => {
      const render = await source(
        "js/ui/screens/player/playerScreenMethods-62-render-audio-control-item.js"
      );
      if (!render.includes("visibleSources("))
        return "the sources list is not built per add-on page";
      if (!render.includes("revealPlayingSource()"))
        return "the playing source is not scrolled into view";
      const move = await source(
        "js/ui/screens/player/playerScreenMethods-64-move-sources-focus.js"
      );
      if (!move.includes("this.sourceSwitchStream = selectedStream"))
        return "switching a source no longer moves to its add-on page";
    });

    await check(
      "B329",
      "downloads: preview, watch, season, subtitle, switching, friendly names",
      async () => {
        const manager = await source("js/core/downloads/downloadManager.js");
        for (const needle of ["trySwitch(", "checkFileStart(", "namedDownloadFile("])
          if (!manager.includes(needle)) return `downloadManager.js lost ${needle}`;
        const file = await source("js/core/downloads/downloadFile.js");
        if (!file.includes("friendlyName(item)")) return "downloads no longer use friendly titles";
        const panel = await source("js/ui/components/downloadsPanel.js");
        for (const needle of ["startPreview(", "watchDownload(", "pickSeason(", "saveAll("])
          if (!panel.includes(needle)) return `the downloads panel lost ${needle}`;
        const service = await source("js/core/downloads/downloadsService.js");
        for (const needle of ["fetchCaptions(", "sweepWatched("])
          if (!service.includes(needle)) return `the downloads service lost ${needle}`;
      }
    );

    await check(
      "B398",
      "downloads: blocked source, closed file, tablet filters, tidy list",
      async () => {
        const manager = await source("js/core/downloads/downloadManager.js");
        for (const needle of ["avoidAddon: blocked", "MAX_REOPENS", "setHidden("])
          if (!manager.includes(needle)) return `downloadManager.js lost ${needle}`;
        const sink = await source("js/core/downloads/opfsSink.js");
        if (!sink.includes("try { stale?.close(); }"))
          return "a file the device closed can never be opened again";
        const service = await source("js/core/downloads/downloadsService.js");
        if (!service.includes('"Download falhou"')) return "download failures are not logged";
        const css = await source("css/zz-downloads.css");
        if (!css.includes(".dl-chip-row") || !css.includes(".dl-filter-group"))
          return "the filters share one stretched row again";
        const panel = await source("js/ui/components/downloadsPanel.js");
        if (!panel.includes('"hide-all"')) return "finished downloads cannot leave the list";
      }
    );

    await check("B399", "downloaded videos can be deleted, after a confirmation", async () => {
      const panel = await source("js/ui/components/downloadsPanel.js");
      if (!panel.includes('"delete-all"') || !panel.includes("deleteVideos([item])"))
        return "the delete buttons are gone";
      if (!/function deleteVideos[\s\S]*?confirm\([\s\S]*?removeCopy/.test(panel))
        return "videos are deleted without asking";
      const offline = await source("offline-downloads.js");
      if (!offline.includes("forgetRecord(")) return "the offline page cannot delete a video";
    });

    await check("B400", "iPad: saving a video uses the share sheet or Safari", async () => {
      const save = await source("js/core/downloads/saveToDevice.js");
      if (!save.includes("file.size > SHARE_LIMIT")) return "a whole film goes to the share sheet";
      const panel = await source("js/ui/components/downloadsPanel.js");
      if (!panel.includes("if (!canShareFile(file)) return showSaveHelp(item)"))
        return "saving on the iPad only blinks again";
      const worker = await source("pwa-sw.js");
      if (!worker.includes("saveToDevice.js")) return "the offline page misses a module";
    });

    await check(
      "B401",
      "iPad: big films leave through Safari, and a full device says so",
      async () => {
        const panel = await source("js/ui/components/downloadsPanel.js");
        if (
          !/otherWays\(\s*option\.url/.test(panel) ||
          !/otherWays\(\s*item\.nativeUrl/.test(panel)
        )
          return "B403: a source that opens the player has no other way to download";
        if (!panel.includes("safariAddress(url)") || !panel.includes("vlcAddress(url, name)"))
          return "the film opens in the app's inner browser again";
        if (!panel.includes('safariAddress(item.nativeUrl || "#")'))
          return "a source that only Safari can download opens in the inner browser";
        const manager = await source("js/core/downloads/downloadManager.js");
        if (!manager.includes("MESSAGES.refused")) return "a full device is not explained";
      }
    );

    await check("B402", "a saved download never sends an old ElfHosted link", async () => {
      const service = await source("js/core/downloads/downloadsService.js");
      if (!service.includes("boundLink(saved, item, { renew: true })"))
        return "Safari and VLC receive the notice video instead of the film";
      if (!service.includes("prepareUrl: (link, item, signal) => boundLink"))
        return "the app can keep the notice video as the film";
    });

    await check("DRIVE", "Mandar pro Drive sends one file and hides until set up", async () => {
      const api = await source("js/data/remote/api/debridApi.js");
      if (!/torboxSendToDrive[\s\S]{0,500}zip: false/.test(api))
        return "the whole torrent would go to the Drive";
      const server = await source("scripts/serve.mjs");
      const auth = server.indexOf("await handleAuth(");
      if (auth < 0 || server.indexOf("await handleDriveRequest(") < auth)
        return "the Google login is open to people without the site password";
      const panel = await source("js/ui/components/downloadsPanel.js");
      if (!panel.includes("!drive.enabled || !canSendToDrive(option.source)"))
        return "the button shows where it cannot work";
    });

    await check("B328", "downloads keep going with the site minimized", async () => {
      const service = await source("js/core/downloads/downloadsService.js");
      if (!service.includes("followKeepAlive(downloads)"))
        return "the silent keep-alive sound is not started";
      const panel = await source("js/ui/components/downloadsPanel.js");
      if (!panel.includes("getKeepAlive().ensure()"))
        return "a tap on Baixar no longer starts the keep-alive sound";
      const css = await source("css/zz-downloads.css");
      if (!/\.dl-header \{[^}]*flex: none/.test(css))
        return "the sheet header can be squeezed over the filters again";
    });

    await check("B327", "saved downloads get a real video ending", async () => {
      const kind = await source("js/core/downloads/fileKind.js");
      if (!kind.includes("export function sniffContainer"))
        return "the file type is not read any more";
      const file = await source("js/core/downloads/downloadFile.js");
      if (!file.includes("nameWithExtension(") || !file.includes("sniffContainer(head)"))
        return "downloads can be saved with the wrong ending again";
    });

    await check("B326", "downloads go through the resumable queue", async () => {
      const phone = await source("js/ui/screens/detail/detailPhone.js");
      if (!phone.includes("startDownloadChooser()"))
        return "Baixar on the title page opens the player again";
      const panel = await source("js/ui/components/downloadsPanel.js");
      if (!panel.includes("manager.enqueue(")) return "the sheet no longer adds to the queue";
      const app = await source("js/app.js");
      if (!app.includes("startDownloadsService()")) return "the downloads service is not started";
      const engine = await source("js/core/downloads/downloadEngine.js");
      if (!engine.includes("Range: `bytes=")) return "the engine no longer asks for byte ranges";
    });
    await check("B337", "a TV's browser runs without the extras that crash its tab", async () => {
      const preview = await source("js/ui/screens/player/seekFramePreview.js");
      if (!preview.includes("if (isLite()) return;"))
        return "the seek thumbnail opens a second video on TVs again";
      const race = await source("js/ui/screens/player/sourceRace.js");
      if (!race.includes("if (isLiteMode()) return false;")) return "sources race on TVs again";
    });

    await check("B338", "every device sends its own log to the server", async () => {
      const app = await source("js/app.js");
      if (!app.includes("installRemoteLog({")) return "the log is not installed";
      const server = await source("scripts/serve.mjs");
      if (!server.includes("handleLogRequest(")) return "the server does not receive logs";
      if (server.indexOf("handleAuth(request") > server.indexOf("handleLogRequest(request"))
        return "logs can be read without the site password";
    });

    await check(
      "B340",
      "a TV's browser gets the zoomed layout and has replaceChildren",
      async () => {
        const scale = await source("assets/runtime/browser-viewport-scale.js");
        if (!scale.includes("var isTvApp = !isTvBrowser &&"))
          return "the TV browser is treated as the packaged app again";
        const legacy = await source("assets/runtime/legacy-features.js");
        if (!legacy.includes("type.prototype.replaceChildren = function"))
          return "old TV browsers crash on replaceChildren again";
      }
    );

    await check("B342", "a TV that refuses fullscreen in silence shows the OK button", async () => {
      const fullscreen = await source("js/core/cast/castFullscreen.js");
      if (
        !fullscreen.includes(
          "return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);"
        )
      )
        return "a refused fullscreen is reported as done again";
    });

    await check(
      "B343",
      "a TV's browser goes fullscreen on the first key pressed on it",
      async () => {
        const app = await source("js/app.js");
        if (!app.includes("armTvBrowserFullscreen();"))
          return "the first TV key no longer enters fullscreen";
      }
    );

    await check("B341", "an episode sent from the phone still finds the next one", async () => {
      const cast = await source("js/core/cast/castManager.js");
      if (!cast.includes("nextEpisodeMetadataResolved: false"))
        return "the TV trusts the phone's partial episode list again";
      if (cast.includes("params.episodes.slice(0, 60)"))
        return "only the first 60 episodes are sent again";
    });

    await check("B344", "a clock frozen near the end still moves to the next episode", async () => {
      const tick = await source("js/ui/screens/player/playerScreenMethods-32-update-ui-tick.js");
      if (!tick.includes("this.checkFrozenEnding(current, duration);"))
        return "the frozen ending is not checked";
    });

    await check("B345", "a video that does not start is retried once", async () => {
      const guard = await source(
        "js/ui/screens/player/playerScreenMethods-38-schedule-playback-stall-guard.js"
      );
      if (!guard.includes("this.startupStallRetryUrl !== this.activePlaybackUrl"))
        return "the silent retry is gone";
    });

    await check("B346", "a failing catalog is answered with the saved copy", async () => {
      const server = await source("scripts/serve.mjs");
      if (!server.includes("sendSavedCatalog(upstream.status)"))
        return "the saved catalog is not used";
    });

    await check("B347", "TV player keeps its layout without display: contents", async () => {
      const html = await source("index.html");
      const detect = await source("assets/runtime/legacy-features.js");
      const css = await source("css/zz-tv-old-player.css");
      if (
        !html.includes("no-display-contents") ||
        !detect.includes('removeClass("no-display-contents")')
      )
        return "the old-browser class is gone";
      if (!css.includes("html.no-display-contents")) return "the fallback layout is gone";
    });

    await check("B348", "phone remote recovers from a dead or forgotten link", async () => {
      const app = await source("js/core/cast/castManager.js");
      const server = await source("scripts/serve.mjs");
      const cast = await source("scripts/castServer.mjs");
      if (!app.includes("STREAM_SILENCE_MS") || !cast.includes("event: ping"))
        return "the silence watchdog is gone";
      if (!app.includes("error?.status === 404")) return "the lost-TV retry is gone";
      if (!server.includes("closeCastStreams()")) return "streams stay on the old server";
    });

    await check("B349", "quality window styles work without :has() and :is()", async () => {
      const css = await source("css/player-quality-menu.css");
      if (/:(has|is|where)\(/.test(css)) return "a selector the TV browser drops is back";
    });

    await check("B350", "the phone remote offers what the TV player does", async () => {
      const phone = await source("js/ui/components/castOverlay.js");
      for (const hook of ['data-extra="dub"', 'data-extra="dubAlways"', 'data-opt="episodes"'])
        if (!phone.includes(hook)) return `missing on the phone: ${hook}`;
      // B356: the subtitle adjustments moved inside "Legendas".
      if (!phone.includes('optKind === "subs" ? "tune"'))
        return "missing on the phone: subtitle adjust";
      for (const kind of ["image", "chapters"])
        if (!phone.includes(`data-opt="${kind}"`)) return `missing on the phone: ${kind}`;
    });

    await check(
      "B351",
      "old TV browsers have AbortController, and aborting ends the wait",
      async () => {
        const code = await source("assets/runtime/legacy-features.js");
        const window = {
          Promise,
          DOMException,
          fetch: () => new Promise(() => {}),
          CSS: { supports: () => true }
        };
        const element = () => ({
          style: {},
          appendChild() {},
          cloneNode: element,
          scrollHeight: 3
        });
        const document = {
          documentElement: { ...element(), className: "", removeChild() {} },
          createElement: element
        };
        new Function("window", "document", code)(window, document);
        if (typeof window.AbortController !== "function") return "no AbortController";
        const controller = new window.AbortController();
        const wait = window.fetch("/x", { signal: controller.signal }).then(
          () => "resolved",
          (error) => error.name
        );
        controller.abort();
        if ((await wait) !== "AbortError") return "aborting does not end the request";
      }
    );

    await check(
      "B352",
      "a TV does not open a second video to prepare the next episode",
      async () => {
        const preload = await source("js/ui/screens/player/nextEpisodePreload.js");
        if (!preload.includes('typeof document === "undefined" || isTv()'))
          return "the hidden video pauses the episode on a TV again";
      }
    );

    await check(
      "B353",
      "Downloads sits in the navigation bar, not floating over pages",
      async () => {
        const panel = await source("js/ui/components/downloadsPanel.js");
        if (!panel.includes("home-nav-item nv-nav-dl")) return "the downloads button floats again";
      }
    );

    await check(
      "B354",
      "Phone bar: the remote is centred, the rest is in the profile menu",
      async () => {
        const menu = await source("js/ui/components/profileMenu.js");
        const css = await source("css/components-68.css");
        if (!menu.includes('id: "settings"') || menu.includes('id: "downloads"'))
          return "the profile menu lost settings, or downloads left the bar again";
        const mount = await source("js/ui/screens/home/homeScreenMethods-20-mount.js");
        if (!mount.includes("isPhoneHome()"))
          return "the bar hides buttons with no menu to replace them";
      }
    );

    await check("B355", "An automatic dub that does not get in says so", async () => {
      const dub = await source("js/ui/screens/player/movieAutoDub.js");
      if (!dub.includes("notice.fail(failure")) return "the failure is silent again";
    });

    await check(
      "B356",
      "Remote: subtitle adjustments sit inside Legendas; the dub switch always shows",
      async () => {
        const remote = await source("js/ui/components/castOverlay.js");
        if (remote.includes('data-opt="tune"')) return "the separate adjust button is back";
        if (!remote.includes("barRefs.dub.hidden = !pb;")) return "the dub switch can vanish again";
      }
    );

    await check("B357", "The middle remote button stays put after being tapped", async () => {
      const css = await source("css/components-68.css");
      if (!css.includes(".home-sidebar .home-nav-list .home-nav-item.nv-nav-cast {"))
        return "a tapped remote button slides off the bar again";
    });

    await check("B359", "The remote's Converter key asks TorBox, only when tapped", async () => {
      const options = await source("js/ui/screens/player/playerRemoteOptions.js");
      if (
        !options.includes("DirectDebridResolver.adoptTorboxStream") ||
        !options.includes("convertedFrom")
      )
        return "the Converter key does nothing again";
    });

    await check("B360", "By itself the phone only takes a TV on the same Wi-Fi", async () => {
      const cast = await source("js/core/cast/castManager.js");
      if (!cast.includes("state.devices.filter((d) => d.sameLan)"))
        return "a TV elsewhere can be grabbed";
    });
    await check("B361", "Subtitles start in Brazilian Portuguese", async () => {
      const store = await source("js/data/local/playerSettingsStore.js");
      if (!store.includes('subtitleLanguage: "pt-br"')) return "English is the start again";
    });
    await check("B362", "The site obeys the autoplay setting", async () => {
      const play = await source("js/core/streams/oneClickPlay.js");
      if (!play.includes("autoplayNextEpisodeChosen")) return "autoplay ignores the setting again";
    });

    await check("B363", "A connected TV can be renamed from the phone", async () => {
      const cast = await source("js/core/cast/castManager.js");
      if (!cast.includes("async renameTv(") || !cast.includes('type === "rename"'))
        return "renaming is gone";
    });

    await check("B364", "The remote shows the time while dragging and the volume", async () => {
      const overlay = await source("js/ui/components/castOverlay.js");
      if (!overlay.includes("nv-rm-bubble") || !overlay.includes("nv-rm-volpct"))
        return "dragging is blind again";
    });

    await check("B365", "Library and settings never show in the phone bar", async () => {
      const css = await source("css/components-68.css");
      if (css.includes("[data-nv-profile-menu]")) return "hiding waits for the Home again";
    });

    await check(
      "B366",
      "Dolby is converted where the browser cannot play it, except on a TV",
      async () => {
        const resolver = await source("js/core/debrid/directDebridResolver.js");
        if (
          !resolver.includes("!hasUnplayableAudio(audios[0])) ||") ||
          !resolver.includes("if (isTv) return false;")
        )
          return "Dolby is mute in Chrome again, or the TV lost its direct sound";
      }
    );

    await check("B367", "A slider stays where the finger left it", async () => {
      const overlay = await source("js/ui/components/castOverlay.js");
      if (!overlay.includes("heldSeek = {")) return "the knob jumps back again";
    });
    await check("B368", "Dub and convert are square keys on the remote", async () => {
      const overlay = await source("js/ui/components/castOverlay.js");
      if (!overlay.includes('nv-rm-toggle" data-extra="dub"')) return "the dub key is gone";
    });

    await check("B369", "The remote keeps its keys minimal", async () => {
      const overlay = await source("js/ui/components/castOverlay.js");
      if (overlay.includes('id="nv-cb-stop"') || overlay.includes("<span>Minimizar</span>"))
        return "the old wide buttons are back";
    });

    await check("B370", "A renamed TV shows the new name on the phone at once", async () => {
      const cast = await source("js/core/cast/castManager.js");
      if (!cast.includes("function withAliases")) return "the old name is back";
    });

    await check("B372", "The movie's end screen waits for the last minute", async () => {
      const rules = await source("js/core/player/skipIntervalRules.js");
      if (!rules.includes("MOVIE_POST_PLAY_MAX_LEAD_SECONDS = 60"))
        return "the recommendation covers the film early again";
    });

    await check("B373", "The phone goes back to its TV after leaving the app", async () => {
      const cast = await source("js/core/cast/castManager.js");
      const server = await source("scripts/castServer.mjs");
      if (!cast.includes("recentTv(state.devices, last)") || !server.includes("lanKey(clientIp)"))
        return "the phone asks to connect again";
    });
    {
      const ambient = await readFile("js/ui/ambient/ambientMode.js", "utf8");
      const tick = ambient.slice(
        ambient.indexOf("  tick() {"),
        ambient.indexOf("  async refresh()")
      );
      await check("B374", "idle banner never shows on the phone", () => {
        if (!/data-layout"\) === "mobile"/.test(tick))
          return "the idle banner runs on the phone again";
      });
    }
    {
      const css = await readFile("css/components-68.css", "utf8");
      await check("B375", "remote bars fill the progress in red", () => {
        if (/@property --pct\s*\{[^}]*inherits: false/.test(css))
          return "the bar track no longer receives the progress value";
      });
    }
    {
      const level = await readFile("js/ui/screens/player/playerSoundLevel.js", "utf8");
      const remote = await readFile("js/ui/components/castOverlay.js", "utf8");
      await check("B376", "leveling never stays on 'Ligando' and active keys are red", () => {
        if (!level.includes('screen?.soundLevelBusy) return "Ligando'))
          return "Ligando shows while nothing is running";
        if (!remote.includes('classList.toggle("is-lit"')) return "active keys are not marked";
      });
    }
    {
      const cast = await readFile("js/core/cast/castManager.js", "utf8");
      const css = await readFile("css/components-68.css", "utf8");
      await check("B377", "phone subtitle sheet is short and does not overlap", () => {
        if (!cast.includes("shortSubtitleList(screen)"))
          return "the phone gets every subtitle again";
        if (!/\.nv-au-list > \*\s*\{\s*flex-shrink: 0/.test(css))
          return "the adjustments are squeezed again";
      });
    }
    {
      const remote = await readFile("js/ui/components/castOverlay.js", "utf8");
      const open = remote.slice(remote.indexOf("export function openCastModal"));
      await check("B378", "mirror window does not scroll itself down on the phone", () => {
        if (!open.slice(0, 700).includes('!== "mobile"'))
          return "it focuses the bottom button again";
      });
    }
    {
      const remote = await readFile("js/ui/components/castOverlay.js", "utf8");
      await check("B379", "mirror sheet keeps its controls", () => {
        const ids = ["nv-cast-refresh", "nv-cast-codein", "nv-cast-connect", "nv-cast-tvon"];
        for (const id of [...ids, "nv-cast-selfname", "nv-cast-close"])
          if (!remote.includes(`id="${id}"`)) return `${id} is gone from the mirror sheet`;
        if (!remote.includes("paintCodeBoxes(ev.target)"))
          return "the code boxes do not follow typing";
      });
    }
    {
      const router = await readFile(
        "js/ui/navigation/routerMethods-02-complete-route-return-back-guard.js",
        "utf8"
      );
      await check("B380", "the remote comes back after changing source", () => {
        if (!router.includes("if (sent) openRemote();"))
          return "the remote stays minimized on Home";
      });
    }
    {
      const scale = await readFile("assets/runtime/browser-viewport-scale.js", "utf8");
      const cast = await readFile("js/core/cast/castManager.js", "utf8");
      const flow = await readFile(
        "js/ui/screens/home/homeScreenMethods-14-activate-focused-poster-flow.js",
        "utf8"
      );
      await check("B381", "the TV browser draws everything larger", () => {
        if (!scale.includes("isTvBrowser ? 1600 : 1920")) return "the TV is tiny again";
        if (!flow.includes('("data-tv-browser") ? 2 : 4')) return "the text is cut";
      });
      await check("B382", "a TV only receives", () => {
        if (!cast.includes("if (isTvBrowser()) return false;")) return "a TV can become a remote";
      });
    }
    {
      const level = await readFile("js/ui/screens/player/playerSoundLevel.js", "utf8");
      const transcoder = await readFile("transcoder/server.mjs", "utf8");
      await check("B383", "leveling falls back to the server's audio", () => {
        if (!level.includes("levelThroughServer(screen)")) return "only TorBox can level again";
        if (!transcoder.includes("if (!range.ok)")) return "add-on hosts are refused again";
      });
    }
    {
      const remote = await readFile("css/components-68.css", "utf8");
      await check("B384", "the remote keeps the drawn layout", () => {
        if (!remote.includes("B384: the remote as in the user's drawing"))
          return "the drawn remote styles are gone";
      });
    }
    {
      const remote = await readFile("css/components-68.css", "utf8");
      const overlay = await readFile("js/ui/components/castOverlay.js", "utf8");
      await check("B385", "the remote keys move", () => {
        if (!remote.includes("@keyframes nv-rm-bounce") || !overlay.includes('add("nv-tap")'))
          return "the remote lost its movement";
      });
    }
    {
      const overlay = await readFile("js/ui/components/castOverlay.js", "utf8");
      await check("B386", "the remote shows the TV's resolution", () => {
        if (
          !overlay.includes("st.playback?.resolution") ||
          overlay.includes("Transmitindo para TV")
        )
          return "the resolution line is gone";
      });
    }
    {
      const hero = await readFile(
        "js/ui/screens/detail/metaDetailsScreenMethods-07-merge-stream-items.js",
        "utf8"
      );
      const trailer = await readFile(
        "js/ui/screens/detail/metaDetailsScreenMethods-17-capture-detail-focus.js",
        "utf8"
      );
      await check("B387", "title page: no watched key, no trailer by itself", () => {
        if (hero.includes('data-action="toggleWatched"')) return "the watched key is back";
        if (trailer.includes("trailerAutoplay)")) return "the trailer starts by itself again";
      });
    }
    {
      const cast = await readFile("js/core/cast/castManager.js", "utf8");
      const overlay = await readFile("js/ui/components/castOverlay.js", "utf8");
      await check("B388", "the phone goes back to its TV and lists it first", () => {
        if (!cast.includes("attempt === 0 && (await backToLastTv())"))
          return "the phone no longer goes straight back to the last TV";
        if (!overlay.includes("const devHtml = deviceList(st);"))
          return "every device is open in the list again";
      });
    }
    {
      const remote = await readFile("css/components-68.css", "utf8");
      await check("B389", "the remote keeps the film's picture behind it", () => {
        if (/#nv-cast-bar \.nv-rm-bg[^{]*\{[^}]*filter: none/.test(remote))
          return "the film's picture is covered again";
      });
    }
    {
      const dub = await readFile("js/ui/screens/player/dubAudioSync.js", "utf8");
      const player = await readFile("js/ui/screens/player/playerDubAudio.js", "utf8");
      await check("B390", "a TV frozen by the dub gets its movie back", () => {
        const body = dub.slice(
          dub.indexOf("export const PICTURE_STUCK_MS"),
          dub.indexOf("export class DubAudioSync")
        );
        const stuck = new Function(`${body.replace(/export /g, "")} return pictureStuck;`)();
        const memo = {};
        const playing = { currentTime: 62, paused: false };
        stuck(memo, playing, 1000);
        if (!stuck(memo, playing, 10000)) return "a frozen movie is not noticed";
        const paused = {};
        stuck(paused, { currentTime: 5, paused: true }, 1000);
        if (stuck(paused, { currentTime: 5, paused: true }, 60000))
          return "a pause by the person counts as frozen";
        paused.playAskedAt = 61000;
        if (!stuck(paused, { currentTime: 5, paused: true }, 70000))
          return "play that does nothing is not noticed";
        if (!player.includes('state === "stuck"')) return "nothing answers a frozen movie";
      });
    }
    {
      const files = await Promise.all(
        ["dubPrepared", "dubAudioSync", "playerDubAudio"].map((name) =>
          readFile(`js/ui/screens/player/${name}.js`, "utf8")
        )
      );
      await check("B391", "on a TV the dubbed voice is not a second video", () => {
        if (!files[0].includes('return isTvBrowser(win) ? "audio" : "video"'))
          return "the TV does not get an audio element";
        if (files.some((text) => !text.includes("createElement(dubElementTag())")))
          return "one of the three places still makes a video for the voice";
      });
    }
    {
      const player = await readFile("js/ui/screens/player/playerDubAudio.js", "utf8");
      const level = await readFile("js/ui/screens/player/playerServerLevel.js", "utf8");
      const sync = await readFile("js/ui/screens/player/dubAudioSync.js", "utf8");
      await check("B392", "a TV never plays a second sound beside the film", () => {
        if (!player.includes("await switchToDubbedSource(screen, versions"))
          return "the TV dub does not switch to the dubbed version";
        if (!level.includes("if (isTvBrowser()) return false;"))
          return "the TV still levels through a second element";
        if (!sync.includes("if (this.stuckMemo) this.stuckMemo.playAskedAt"))
          return "play after the watchdog crashes";
      });
    }
    {
      const { isPhoneBrowser } = await import("../js/core/cast/castManager.js");
      const overlay = await readFile("js/ui/components/castOverlay.js", "utf8");
      const device = (userAgent, maxTouchPoints, width) => ({
        navigator: { userAgent, maxTouchPoints },
        screen: { width, height: 1000 }
      });
      await check("B393", "a phone only controls, tablets and computers may play", () => {
        if (
          !isPhoneBrowser(device("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Mobile/15E148", 5, 390))
        )
          return "an iPhone can still be the screen";
        if (!isPhoneBrowser(device("Mozilla/5.0 (Linux; Android 14) Mobile Safari", 5, 412)))
          return "an Android phone can still be the screen";
        if (isPhoneBrowser(device("Mozilla/5.0 (iPad; CPU OS 18_0) Mobile/15E148", 5, 820)))
          return "an iPad was treated as a phone";
        if (isPhoneBrowser(device("Mozilla/5.0 (Windows NT 10.0; Win64; x64)", 0, 1920)))
          return "a computer was treated as a phone";
        if (!overlay.includes("isPhoneBrowser()")) return "the phone still sees the TV mode button";
      });
    }
    {
      const player = await readFile("js/ui/screens/player/playerDubAudio.js", "utf8");
      const cleanup = await readFile(
        "js/ui/screens/player/playerScreenMethods-73-cleanup.js",
        "utf8"
      );
      await check("B394", "the TV first asks the server for one joined file", () => {
        if (!player.includes("await joinDubForTv(screen, sources)"))
          return "the TV does not try the joined stream";
        if (player.includes("res-1080")) return "the TV dub lowers the picture to 1080p";
        if (!player.includes("Não deu para dublar em 4K"))
          return "a 4K film can fall to a smaller dubbed version";
        if (!player.includes("await switchToDubbedSource(screen, versions"))
          return "no fallback when the server fails";
        if (!cleanup.includes("void endRemuxDub(this)"))
          return "the joined stream outlives the player";
      });
    }
    {
      const { fetchWithBrowserCorsFallback } = await import("../js/core/network/browserProxy.js");
      const before = { fetch: globalThis.fetch, proxy: globalThis.__NUVIO_WEB_PROXY__ };
      let failDirect = true;
      globalThis.__NUVIO_WEB_PROXY__ = "/__nuvio_proxy";
      globalThis.fetch = async (url) => {
        if (String(url).startsWith("/__nuvio_proxy"))
          return new Response("blocked", { status: 403 });
        if (failDirect) throw new TypeError("Failed to fetch");
        return new Response("{}", { status: 200 });
      };
      await fetchWithBrowserCorsFallback("https://addon.invalid/a.json");
      failDirect = false;
      const next = await fetchWithBrowserCorsFallback("https://addon.invalid/b.json");
      globalThis.fetch = before.fetch;
      globalThis.__NUVIO_WEB_PROXY__ = before.proxy;
      await check("B396", "one failed request does not cut an addon off", () => {
        if (next.status !== 200) return "the addon stays on a proxy it blocks";
      });
    }
    {
      const { shouldSendNuvioUserAgentHeader } =
        await import("../js/core/network/nuvioClientHeaders.js");
      const before = globalThis.__NUVIO_WEB_PROXY__;
      globalThis.__NUVIO_WEB_PROXY__ = "/__nuvio_proxy";
      const sends = shouldSendNuvioUserAgentHeader("https://addon.invalid/stream/series/tt1.json");
      globalThis.__NUVIO_WEB_PROXY__ = before;
      await check("B397", "the website asks addons without the extra header", () => {
        if (sends) return "the header triggers a preflight that addons refuse";
      });
    }
  } finally {
    app?.child.kill();
    echo.server.close();
    fakeSupabase.server.close();
  }
}

main()
  .catch((error) => record("RUN", "check script crashed", false, String(error?.stack || error)))
  .finally(() => {
    const failed = results.filter((entry) => !entry.ok);
    console.log(`\n${results.length - failed.length}/${results.length} checks passed.`);
    if (failed.length) {
      console.log("See docs/BUGS.md for the failing entries.");
      process.exitCode = 1;
    }
  });
