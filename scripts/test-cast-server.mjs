import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { handleCastRequest } from "./castServer.mjs";

test("castServer registers TV, discovers devices, streams SSE play/cmd, and unregisters", async () => {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    if (await handleCastRequest(req, res, url)) return;
    res.writeHead(404);
    res.end();
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const reg = await fetch(`${base}/api/cast/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId: "tv-1", name: "TV da Sala", accountId: "acc-1" })
    }).then((r) => r.json());
    assert.equal(reg.ok, true);
    assert.equal(reg.code.length, 4);

    const devs = await fetch(
      `${base}/api/cast/devices?accountId=acc-1&excludeDeviceId=phone-1`
    ).then((r) => r.json());
    assert.equal(devs.ok, true);
    assert.equal(devs.devices.length, 1);
    assert.equal(devs.devices[0].code, reg.code);
    assert.equal(devs.devices[0].name, "TV da Sala");

    const ac = new AbortController();
    const sseRes = await fetch(`${base}/api/cast/events?code=${reg.code}&role=tv&deviceId=tv-1`, {
      signal: ac.signal
    });
    const reader = sseRes.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    const readUntil = async (needle) => {
      while (!buf.includes(needle)) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
      }
    };

    await readUntil("event: connected");

    const sendPlay = await fetch(`${base}/api/cast/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: reg.code,
        fromDeviceId: "phone-1",
        type: "play",
        payload: { streamUrl: "https://example.com/movie.mp4", playerTitle: "Matrix" }
      })
    }).then((r) => r.json());
    assert.equal(sendPlay.ok, true);
    assert.equal(sendPlay.delivered, 1);

    await readUntil("Matrix");
    assert.ok(buf.includes("event: cast"));

    const publishState = async (device, now) =>
      fetch(`${base}/api/cast/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: reg.code,
          fromDeviceId: device,
          type: "state",
          payload: { now, currentTime: 32 }
        })
      });
    const getDevices = () =>
      fetch(`${base}/api/cast/devices?accountId=acc-1`).then((r) => r.json());
    await publishState("tv-1", { itemId: "tt123", videoId: "tt123", playerTitle: "Filme atual" });
    assert.equal((await getDevices()).devices[0].title, "Filme atual");
    await publishState("phone-1", { playerTitle: "Não é a TV" });
    assert.equal((await getDevices()).devices[0].title, "Filme atual");
    const resumed = await fetch(
      `${base}/api/cast/events?code=${reg.code}&role=ctrl&deviceId=phone-2`
    );
    const resumedReader = resumed.body.getReader();
    const resumedChunk = new TextDecoder().decode((await resumedReader.read()).value);
    assert.match(resumedChunk, /Filme atual/);
    assert.doesNotMatch(resumedChunk, /movie.mp4|Não é a TV/);
    await resumedReader.cancel();
    await publishState("tv-1", null);
    assert.equal((await getDevices()).devices[0].playing, false);

    const sendCmd = await fetch(`${base}/api/cast/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: reg.code,
        fromDeviceId: "phone-1",
        type: "cmd",
        payload: { cmd: "toggle" }
      })
    }).then((r) => r.json());
    assert.equal(sendCmd.ok, true);
    assert.equal(sendCmd.delivered, 1);
    await readUntil("toggle");

    await fetch(`${base}/api/cast/unregister`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: reg.code, deviceId: "tv-1" })
    });

    ac.abort();
  } finally {
    server.close();
  }
});
