import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";
import { canSendToDrive, createDriveSender, describeSend } from "./driveSend.js";
import { locateOnTorbox } from "../debrid/directDebridResolver.js";
import { handleDriveRequest, seal, unseal } from "../../../scripts/driveServer.mjs";

const HASH = "a".repeat(40);
const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });

function setup({ token = reply(200, { token: "g-token" }), jobs = [], send, found } = {}) {
  const calls = [];
  const ticks = [];
  const store = new Map();
  const sender = createDriveSender({
    apiKey: () => "tb-key",
    locate: async () => found || { torrentId: 7, fileId: 3 },
    api: {
      torboxSendToDrive: async (key, body) => {
        calls.push(body);
        return send || { ok: true, status: 200, data: { success: true, data: { job_id: 55 } } };
      },
      torboxGetJob: async () => jobs.shift()
    },
    fetchImpl: async () => token,
    storage: { getItem: (key) => store.get(key) ?? null, setItem: (k, v) => store.set(k, v) },
    later: (fn) => ticks.push(fn),
    onProblem: () => {}
  });
  const tick = async () => {
    ticks.shift()();
    await new Promise((resolve) => setImmediate(resolve));
  };
  return { sender, calls, ticks, tick, store };
}

test("sends only the chosen file and follows it to the end", async () => {
  const job = (data) => ({ ok: true, status: 200, data: { data } });
  const { sender, calls, ticks, tick, store } = setup({
    jobs: [
      job({ status: "uploading", progress: 0.42 }),
      job({ status: "completed", progress: 1, download_url: "https://drive.google.com/file/d/1" })
    ]
  });
  await sender.send({ key: "k", source: {}, title: "Filme" });
  assert.deepEqual(calls, [{ torrentId: 7, fileId: 3, googleToken: "g-token" }]);
  await sender.send({ key: "k", source: {}, title: "Filme" });
  assert.equal(calls.length, 1, "a second tap does not send twice");
  await tick();
  assert.match(describeSend(sender.find("k")), /42%/);
  await tick();
  assert.equal(sender.find("k").url, "https://drive.google.com/file/d/1");
  assert.equal(ticks.length, 0, "stops asking when done");
  assert.ok(![...store.values()].join().includes("g-token"), "the Google key is never kept");
});

test("asks to connect again, and tells why a source cannot go", async () => {
  await assert.rejects(setup({ token: reply(401, {}) }).sender.send({ key: "k" }), {
    code: "connect"
  });
  await assert.rejects(setup({ found: { status: "not_cached" } }).sender.send({ key: "k" }), {
    code: "not_cached"
  });
  const refused = setup({ send: { ok: true, status: 200, data: { success: false } } });
  await assert.rejects(refused.sender.send({ key: "k" }), { code: "error" });
  assert.equal(refused.sender.list().length, 0);
});

test("only sources TorBox can have get the button", () => {
  assert.equal(canSendToDrive({ infoHash: HASH }), true);
  assert.equal(canSendToDrive({ name: "[TB+] Torrentio", url: "https://x.test/a.mkv" }), true);
  assert.equal(canSendToDrive({ name: "FrostStream", url: "https://cdn.test/f.mp4" }), false);
  assert.equal(canSendToDrive({ name: "FenixFlix", url: "https://fenix.test/a" }), false);
});

test("finds the file in TorBox and does not guess when TorBox is down", async () => {
  const files = [
    { id: 1, short_name: "Outro.mkv" },
    { id: 2, short_name: "Filme.mkv" }
  ];
  const api = {
    torboxListCloudItems: async () => ({ ok: true, data: { data: [{ id: 9, files }] } })
  };
  const source = { url: "https://x.test/Filme.mkv" };
  assert.deepEqual(await locateOnTorbox(source, {}, { api, apiKey: "k" }), {
    torrentId: 9,
    fileId: 2
  });
  const down = { torboxListCloudItems: async () => ({ ok: false }) };
  assert.equal((await locateOnTorbox(source, {}, { api: down, apiKey: "k" })).status, "error");
});

test("the saved Google key is unreadable without the secret", () => {
  const sealed = seal("refresh", "s1");
  assert.equal(unseal(sealed, "s1"), "refresh");
  assert.equal(unseal(sealed, "s2"), "");
  assert.equal(unseal("lixo", "s1"), "");
});

test("connects to Google and hands out a short-lived key", async (t) => {
  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, "http://site.test");
    if (!(await handleDriveRequest(request, response, url))) response.end("app");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const site = `http://127.0.0.1:${server.address().port}`;
  const realFetch = globalThis.fetch;
  let refreshAnswer = [200, { access_token: "short" }];
  t.after(() => {
    globalThis.fetch = realFetch;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    server.close();
  });
  const get = (path, options = {}) => realFetch(site + path, { redirect: "manual", ...options });

  assert.deepEqual(await (await get("/api/drive/status")).json(), {
    enabled: false,
    connected: false
  });
  process.env.GOOGLE_CLIENT_ID = "id";
  process.env.GOOGLE_CLIENT_SECRET = "secret";
  globalThis.fetch = async (url, options) => {
    const grant = options.body.get("grant_type");
    const [status, body] =
      grant === "refresh_token"
        ? refreshAnswer
        : [200, { refresh_token: "forever", scope: "https://www.googleapis.com/auth/drive.file" }];
    return new Response(JSON.stringify(body), { status });
  };

  const start = await get("/api/drive/connect");
  const google = new URL(start.headers.get("location"));
  assert.equal(google.searchParams.get("redirect_uri"), `${site}/api/drive/callback`);
  const stateCookie = start.headers.get("set-cookie").split(";")[0];
  const state = google.searchParams.get("state");
  const forged = await get("/api/drive/callback?code=c&state=outro", {
    headers: { cookie: stateCookie }
  });
  assert.equal(forged.status, 400);
  const back = await get(`/api/drive/callback?code=c&state=${state}`, {
    headers: { cookie: stateCookie }
  });
  assert.equal(back.status, 200);
  const saved = back.headers.getSetCookie().find((value) => value.startsWith("vip_drive="));
  assert.match(saved, /HttpOnly/);
  assert.ok(!saved.includes("forever"));
  const headers = { cookie: saved.split(";")[0], origin: site };
  assert.equal((await (await get("/api/drive/status", { headers })).json()).connected, true);

  const token = await get("/api/drive/token", { method: "POST", headers });
  assert.deepEqual(await token.json(), { token: "short" });
  const foreign = await get("/api/drive/token", {
    method: "POST",
    headers: { ...headers, origin: "https://mau.test" }
  });
  assert.equal(foreign.status, 403);
  refreshAnswer = [400, { error: "invalid_grant" }];
  const revoked = await get("/api/drive/token", { method: "POST", headers });
  assert.equal(revoked.status, 401);
  assert.match(revoked.headers.get("set-cookie"), /vip_drive=;.*Max-Age=0/);
});
