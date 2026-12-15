// Vip's Club para Windows: abre o site publicado numa janela própria.
// Tudo fica vinculado ao site: mesma conta, mesmos perfis, e qualquer
// atualização do site aparece aqui sozinha, sem reinstalar.
const { app, BrowserWindow, shell, Menu } = require("electron");
const path = require("path");

const SITE_URL = "https://nuvio-web-lll8.onrender.com/";
const SITE_HOST = new URL(SITE_URL).host;

if (!app.requestSingleInstanceLock()) {
  app.quit();
}

let win = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1366,
    height: 800,
    minWidth: 900,
    minHeight: 560,
    backgroundColor: "#000000",
    title: "Vip's Club",
    icon: path.join(__dirname, "icon.png"),
    autoHideMenuBar: true,
    show: false,
    webPreferences: { contextIsolation: true, sandbox: true }
  });
  Menu.setApplicationMenu(null);
  win.once("ready-to-show", () => win.show());

  // Links que saem do site abrem no navegador, não aqui.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (new URL(url).host === SITE_HOST) return { action: "allow" };
    shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("did-fail-load", (_e, code, _d, _u, isMain) => {
    if (isMain && code !== -3) win.loadFile(path.join(__dirname, "offline.html"));
  });
  win.webContents.on("before-input-event", (event, input) => {
    if (input.type !== "keyDown") return;
    if (input.key === "F11") win.setFullScreen(!win.isFullScreen());
    if (input.key === "F5") win.webContents.reload();
    if (input.key === "Escape" && win.isFullScreen()) win.setFullScreen(false);
  });
  win.loadURL(SITE_URL);
}

app.on("second-instance", () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});
app.whenReady().then(createWindow);
app.on("window-all-closed", () => app.quit());
