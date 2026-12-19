// AVPlay uses a native rectangle in addition to the CSS video rectangle.
export function syncSidePanelNativeRect(screen, controller, open) {
  if (!controller.isUsingAvPlay?.()) {
    screen.sidePanelNativeRect = null;
    return;
  }
  if (open && !screen.sidePanelNativeRect) {
    const viewport = controller.getAvPlayViewportSize();
    const width = screen.container?.clientWidth;
    const panel = screen.sourcesPanelVisible
      ? screen.uiRefs?.sourcesPanel
      : screen.uiRefs?.subtitleDialog;
    if (!width || !panel?.offsetWidth) return;
    screen.sidePanelNativeRect = {
      rect: { ...(controller.avplayDisplayRect || { x: 0, y: 0, ...viewport }) },
      method: controller.avplayDisplayMethod
    };
    const available = Math.max(1, width - panel.offsetWidth - 24);
    controller.setAvPlayDisplayRect(
      {
        x: 0,
        y: 0,
        width: Math.round((viewport.width * available) / width),
        height: viewport.height
      },
      "PLAYER_DISPLAY_MODE_LETTER_BOX",
      { honorRect: true }
    );
  } else if (!open && screen.sidePanelNativeRect) {
    const { rect, method } = screen.sidePanelNativeRect;
    screen.sidePanelNativeRect = null;
    controller.setAvPlayDisplayRect(rect, method || "PLAYER_DISPLAY_MODE_FULL_SCREEN", {
      honorRect: true
    });
  }
}
