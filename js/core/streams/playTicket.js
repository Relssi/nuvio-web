// What the movie's page got ready (B212): the picture whose dubbed voice is
// loaded and in sync. Play opens that picture and borrows that voice, instead
// of choosing again and loading everything a second time.
import { brokenStreamKey } from "./brokenStreamStore.js";

const TTL_MS = 15 * 60 * 1000;
let ticket = null;

export function setPlayTicket(id, { picture, voice, link = "" }, now = Date.now()) {
  const pictureKey = brokenStreamKey(picture || {});
  if (!id || !pictureKey || !voice) return;
  ticket = {
    id: String(id),
    pictureKey,
    voice,
    voiceKey: brokenStreamKey(voice),
    voiceUrl: String(voice.url || ""),
    link: String(link || ""),
    at: now
  };
}

export function clearPlayTicket() {
  ticket = null;
}

export function playTicketFor(id, now = Date.now()) {
  return ticket && ticket.id === String(id || "") && now - ticket.at < TTL_MS ? ticket : null;
}

export function isTicketPicture(id, stream) {
  const found = playTicketFor(id);
  return Boolean(found && stream && brokenStreamKey(stream) === found.pictureKey);
}

// The link the prepared voice is already open at. An addon can answer the same
// source with another link, and asking for that one loads it all again.
export function ticketVoiceLink(stream, now = Date.now()) {
  return ticketVoiceScore(stream, now) ? ticket.link : "";
}

// How strongly this dubbed source is the prepared one: 16 the same link, 8 the same file.
export function ticketVoiceScore(stream, now = Date.now()) {
  if (!ticket || !stream || now - ticket.at >= TTL_MS) return 0;
  if (ticket.voiceUrl && stream.url === ticket.voiceUrl) return 16;
  const key = brokenStreamKey(stream);
  return key && key === ticket.voiceKey ? 8 : 0;
}
