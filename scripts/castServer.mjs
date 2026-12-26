// In-memory Cast / Screen-Mirroring signaling server (SSE + REST) for nuvio-web.
// Works out-of-the-box on Render (single Node process) and local LAN without DB setup.

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const ROOM_TTL_MS = 3 * 60 * 1000;
const HEARTBEAT_MS = 20 * 1000;
const MAX_BODY_BYTES = 4 * 1024 * 1024;

const rooms = new Map();

function normalizeCode(value) {
  return String(value || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 6);
}

function generateCode() {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    let code = "";
    for (let i = 0; i < 4; i += 1) {
      code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return String(Date.now()).slice(-4);
}

function getClientIp(request) {
  const forwarded = String(request.headers["x-forwarded-for"] || "")
    .split(",")[0]
    .trim();
  const raw = forwarded || String(request.socket?.remoteAddress || "").trim();
  return raw.replace(/^::ffff:/, "") || "unknown";
}

// With IPv6 every device in a home has its own address; the first four groups
// are what they share (B373).
function lanKey(ip) {
  if (!ip.includes(":")) return ip;
  const [head, tail = ""] = ip.split("::");
  const a = head ? head.split(":") : [];
  const b = tail ? tail.split(":") : [];
  const zeros = ip.includes("::") ? Array(Math.max(0, 8 - a.length - b.length)).fill("0") : [];
  return [...a, ...zeros, ...b]
    .slice(0, 4)
    .map((part) => parseInt(part || "0", 16).toString(16))
    .join(":");
}

function pruneExpiredRooms() {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    const hasClients = room.clients.size > 0;
    if (!hasClients && now - room.lastSeen > ROOM_TTL_MS) {
      rooms.delete(code);
    }
  }
}

function sendJson(response, statusCode, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*"
  });
  response.end(body);
}

function readJsonBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    request.on("data", (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error("Payload too large"));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      try {
        const text = Buffer.concat(chunks).toString("utf8").trim();
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    request.on("error", reject);
  });
}

function writeSseEvent(res, eventName, data) {
  try {
    res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
    return true;
  } catch {
    return false;
  }
}

function broadcastToRoom(room, eventName, data, excludeDeviceId = "") {
  let delivered = 0;
  for (const [clientId, client] of room.clients.entries()) {
    if (excludeDeviceId && client.deviceId === excludeDeviceId) continue;
    if (writeSseEvent(client.res, eventName, data)) {
      delivered += 1;
    } else {
      clearInterval(client.pingTimer);
      room.clients.delete(clientId);
    }
  }
  return delivered;
}

// B348: on a restart the old server stays alive for a while. Ending the streams
// sends every phone and TV to the new one at once.
export function closeCastStreams() {
  for (const room of rooms.values()) {
    for (const client of room.clients.values()) {
      clearInterval(client.pingTimer);
      try {
        client.res.end();
      } catch {}
    }
    room.clients.clear();
  }
}

export async function handleCastRequest(request, response, requestUrl) {
  const pathname = requestUrl.pathname;
  if (!pathname.startsWith("/api/cast")) {
    return false;
  }

  if (request.method === "OPTIONS") {
    response.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    });
    response.end();
    return true;
  }

  pruneExpiredRooms();
  const clientIp = getClientIp(request);

  if (pathname === "/api/cast/register" && request.method === "POST") {
    try {
      const body = await readJsonBody(request);
      const deviceId = String(body.deviceId || "")
        .trim()
        .slice(0, 64);
      if (!deviceId) {
        sendJson(response, 400, { ok: false, error: "deviceId is required" });
        return true;
      }
      const requestedCode = normalizeCode(body.code);
      let code = requestedCode.length >= 4 ? requestedCode : "";
      if (code && rooms.has(code) && rooms.get(code).tvDeviceId !== deviceId) {
        code = "";
      }
      if (!code) {
        code = generateCode();
      }
      const tvName =
        String(body.name || "TV / Laptop")
          .trim()
          .slice(0, 40) || "TV / Laptop";
      const accountId = String(body.accountId || "")
        .trim()
        .slice(0, 80);
      const existing = rooms.get(code);
      const room = existing || {
        code,
        tvDeviceId: deviceId,
        tvName,
        accountId,
        ip: clientIp,
        createdAt: Date.now(),
        lastSeen: Date.now(),
        lastPlay: null,
        lastState: null,
        clients: new Map()
      };
      room.tvDeviceId = deviceId;
      room.tvName = tvName;
      room.accountId = accountId;
      room.ip = clientIp;
      room.lastSeen = Date.now();
      rooms.set(code, room);

      sendJson(response, 200, {
        ok: true,
        code: room.code,
        name: room.tvName
      });
    } catch (error) {
      sendJson(response, 400, { ok: false, error: error?.message || "Bad request" });
    }
    return true;
  }

  if (pathname === "/api/cast/devices" && request.method === "GET") {
    const accountId = String(requestUrl.searchParams.get("accountId") || "").trim();
    const excludeDeviceId = String(requestUrl.searchParams.get("excludeDeviceId") || "").trim();
    const devices = [];
    for (const room of rooms.values()) {
      if (excludeDeviceId && room.tvDeviceId === excludeDeviceId) continue;
      const sameAccount = Boolean(accountId && room.accountId && room.accountId === accountId);
      const sameLan = Boolean(
        clientIp && clientIp !== "unknown" && lanKey(String(room.ip)) === lanKey(clientIp)
      );
      if (!sameAccount && !sameLan) continue;
      devices.push({
        code: room.code,
        name: room.tvName,
        deviceId: room.tvDeviceId,
        sameAccount,
        sameLan,
        playing: Boolean(room.lastPlay),
        title: room.lastPlay?.playerTitle || "",
        lastSeen: room.lastSeen
      });
    }
    // Most recently seen first: a phone connects to the freshest one.
    devices.sort((a, b) => Number(b.lastSeen || 0) - Number(a.lastSeen || 0));
    sendJson(response, 200, { ok: true, devices });
    return true;
  }

  if (pathname === "/api/cast/events" && request.method === "GET") {
    const code = normalizeCode(requestUrl.searchParams.get("code"));
    const role = requestUrl.searchParams.get("role") === "tv" ? "tv" : "ctrl";
    const deviceId = String(requestUrl.searchParams.get("deviceId") || "")
      .trim()
      .slice(0, 64);
    const room = rooms.get(code);
    if (!room) {
      sendJson(response, 404, { ok: false, error: "Código não encontrado ou TV offline." });
      return true;
    }
    room.lastSeen = Date.now();
    response.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
      "Access-Control-Allow-Origin": "*"
    });
    const clientId = `${role}:${deviceId || "anon"}:${Math.random().toString(36).slice(2, 8)}`;
    const pingTimer = setInterval(() => {
      try {
        // A named event, not a comment: the app can hear it and notice a dead link.
        response.write("event: ping\ndata: {}\n\n");
      } catch {
        clearInterval(pingTimer);
        room.clients.delete(clientId);
      }
    }, HEARTBEAT_MS);
    room.clients.set(clientId, { res: response, role, deviceId, pingTimer });

    writeSseEvent(response, "connected", {
      code: room.code,
      tvName: room.tvName,
      lastPlay: room.lastPlay,
      lastState: room.lastState
    });

    request.on("close", () => {
      clearInterval(pingTimer);
      room.clients.delete(clientId);
    });
    return true;
  }

  if (pathname === "/api/cast/send" && request.method === "POST") {
    try {
      const body = await readJsonBody(request);
      const code = normalizeCode(body.code);
      const room = rooms.get(code);
      if (!room) {
        sendJson(response, 404, { ok: false, error: "TV desconectada ou código inválido." });
        return true;
      }
      const type = String(body.type || "").trim();
      const fromDeviceId = String(body.fromDeviceId || "").trim();
      const payload = body.payload ?? {};
      room.lastSeen = Date.now();

      if (type === "play") {
        room.lastPlay = payload;
        room.lastState = null;
      } else if (type === "state" && fromDeviceId === room.tvDeviceId) {
        room.lastState = payload;
        if (Object.prototype.hasOwnProperty.call(payload || {}, "now")) {
          room.lastPlay = payload.now || null;
        }
      } else if (type === "rename" && payload?.name) {
        room.tvName = String(payload.name).trim().slice(0, 40) || room.tvName;
      } else if (type === "stop") {
        room.lastPlay = null;
        room.lastState = null;
      }

      const delivered = broadcastToRoom(
        room,
        "cast",
        { type, payload, fromDeviceId, ts: Date.now() },
        fromDeviceId
      );
      sendJson(response, 200, { ok: true, delivered });
    } catch (error) {
      sendJson(response, 400, { ok: false, error: error?.message || "Bad request" });
    }
    return true;
  }

  if (pathname === "/api/cast/unregister" && request.method === "POST") {
    try {
      const body = await readJsonBody(request);
      const code = normalizeCode(body.code);
      const deviceId = String(body.deviceId || "").trim();
      const room = rooms.get(code);
      if (room && (!deviceId || room.tvDeviceId === deviceId)) {
        broadcastToRoom(
          room,
          "cast",
          { type: "tv-offline", payload: {}, fromDeviceId: deviceId },
          deviceId
        );
        for (const client of room.clients.values()) {
          clearInterval(client.pingTimer);
          try {
            client.res.end();
          } catch {}
        }
        rooms.delete(code);
      }
      sendJson(response, 200, { ok: true });
    } catch (error) {
      sendJson(response, 400, { ok: false, error: error?.message || "Bad request" });
    }
    return true;
  }

  sendJson(response, 404, { ok: false, error: "Unknown cast endpoint" });
  return true;
}
