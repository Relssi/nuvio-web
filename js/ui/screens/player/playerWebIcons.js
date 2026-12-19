// Thin line icons for the website player. TV apps keep their own.
const line = (paths) =>
  `<svg class="player-control-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

const solid = (paths) =>
  `<svg class="player-control-svg" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

const speaker = '<path d="M11 5 6.5 8.8H3v6.4h3.5L11 19z"/>';

const ICONS = {
  play: solid('<path d="M7.5 5.2v13.6L18.5 12z"/>'),
  pause: solid('<path d="M7.5 5.5h2v13h-2zM14.5 5.5h2v13h-2z"/>'),
  playNextEpisode: solid('<path d="M5.5 5.5v13L15 12z"/><path d="M18.5 5.5v13"/>'),
  volume: line(`${speaker}<path d="M15 9a4.2 4.2 0 0 1 0 6M17.8 6.2a8.2 8.2 0 0 1 0 11.6"/>`),
  muted: line(`${speaker}<path d="m15.5 9.5 5 5m0-5-5 5"/>`),
  subtitleDialog: line(
    '<rect x="3" y="5" width="18" height="14" rx="3.5"/><path d="M7 14.5h4M14 14.5h3M7 11h2M12 11h5"/>'
  ),
  audioTrack: line('<path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 10.5v3"/>'),
  chapters: line('<path d="M7 4.5h10a1 1 0 0 1 1 1v14l-6-3.8-6 3.8v-14a1 1 0 0 1 1-1z"/>'),
  episodes: line(
    '<rect x="3" y="8" width="14" height="12" rx="3"/><path d="M7 4h11a3 3 0 0 1 3 3v9"/>'
  ),
  party: line(
    '<circle cx="9" cy="8.5" r="3.2"/><path d="M3 19.5c.5-3.4 2.8-5 6-5s5.500 1.6 6 5M15.5 5.600a3 3 0 0 1 0 5.8M18 14.8c1.8.8 2.800 2.400 3 4.700"/>'
  ),
  download: line('<path d="M12 4v11m-4.500-4.500L12 15l4.500-4.500M5 19.500h14"/>'),
  more: solid('<path d="M5.5 12h.01M12 12h.01M18.5 12h.01" stroke-width="3"/>'),
  closeMore: line('<path d="m6.500 6.500 11 11m0-11-11 11"/>'),
  streamList: line('<path d="m12 4 9 4.500-9 4.500-9-4.500zM3 13l9 4.500 9-4.500"/>'),
  source: line(
    '<path d="M4 7h9m5 0h2M4 17h2m5 0h9"/><circle cx="15.500" cy="7" r="2.500"/><circle cx="8.500" cy="17" r="2.500"/>'
  ),
  pictureInPicture: line(
    '<rect x="3" y="5" width="18" height="14" rx="2.5"/><rect x="12" y="11" width="7" height="6" rx="1" fill="currentColor" stroke="none"/>'
  ),
  fullscreen: line(
    '<path d="M9 4H5.500A1.500 1.500 0 0 0 4 5.500V9m11-5h3.500A1.500 1.500 0 0 1 20 5.500V9M4 15v3.500A1.500 1.500 0 0 0 5.500 20H9m11-5v3.500a1.500 1.500 0 0 1-1.500 1.500H15"/>'
  ),
  aspect: line(
    '<rect x="3" y="5.500" width="18" height="13" rx="3"/><path d="M7 11V9h3m7 4v2h-3"/>'
  ),
  streamInfo: line('<circle cx="12" cy="12" r="8.500"/><path d="M12 11v5M12 8h.01"/>'),
  backFromMore: line('<path d="m14.500 6-6 6 6 6"/>'),
  reload: line('<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4v4h-4"/>'),
  close: line('<path d="m6.5 6.5 11 11m0-11-11 11"/>'),
  back: line('<path d="m14.500 6-6 6 6 6"/>'),
  home: line('<path d="M4 11 12 4.500l8 6.500M6.500 10v9.500h11V10"/>')
};

export function webIcon(name) {
  return ICONS[name] || "";
}

export function webControlIcon(control) {
  if (control.action === "playPause") {
    return String(control.icon || "").includes("pause") ? ICONS.pause : ICONS.play;
  }
  if (control.action === "muteToggle") {
    // The off and on glyphs differ only here, so read the label set with them.
    return String(control.title || "").startsWith("Ativar") ? ICONS.muted : ICONS.volume;
  }
  if (control.action === "more") {
    return String(control.svg || "").includes("M19 6.41") ? ICONS.closeMore : ICONS.more;
  }
  return webIcon(control.action);
}
