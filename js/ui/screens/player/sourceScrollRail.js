/** Keep a native scroll viewport, with a small track outside its content. */
export function bindSourceScrollRail(panel) {
  const list = panel.querySelector(".player-sound-sources");
  const rail = panel.querySelector(".player-source-scroll-rail");
  const thumb = rail?.querySelector(".player-source-scroll-thumb");
  if (!list || !rail || !thumb) return;

  const update = () => {
    const maximum = Math.max(0, list.scrollHeight - list.clientHeight);
    const height = rail.clientHeight;
    const visible = maximum > 1 && height > 0;
    rail.classList.toggle("is-scrollable", visible);
    if (!visible) return;
    const thumbHeight = Math.min(
      height,
      Math.max(22, (height * list.clientHeight) / list.scrollHeight)
    );
    const travel = height - thumbHeight;
    thumb.style.height = `${thumbHeight}px`;
    thumb.style.transform = `translateY(${(Math.max(0, list.scrollTop) / maximum) * travel}px)`;
  };

  let grabOffset = null;
  const scrollTo = (clientY) => {
    const bounds = rail.getBoundingClientRect();
    const travel = bounds.height - thumb.offsetHeight;
    if (travel <= 0) return;
    const position = Math.max(0, Math.min(travel, clientY - bounds.top - grabOffset));
    list.scrollTop = (position / travel) * (list.scrollHeight - list.clientHeight);
  };

  list.onscroll = update;
  rail.onpointerdown = (event) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    const thumbRect = thumb.getBoundingClientRect();
    grabOffset = event.target === thumb ? event.clientY - thumbRect.top : thumbRect.height / 2;
    rail.setPointerCapture?.(event.pointerId);
    rail.classList.add("is-dragging");
    scrollTo(event.clientY);
  };
  rail.onpointermove = (event) => {
    if (grabOffset !== null) scrollTo(event.clientY);
  };
  rail.onpointerup =
    rail.onpointercancel =
    rail.onlostpointercapture =
      () => {
        grabOffset = null;
        rail.classList.remove("is-dragging");
      };
  rail.onclick = (event) => event.stopPropagation();
  list.querySelectorAll("details").forEach((details) => {
    details.ontoggle = update;
  });
  update();
}
