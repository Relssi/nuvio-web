// Vip's Club para Windows: abre o site publicado numa janela própria.
// Tudo fica vinculado ao site: mesma conta, mesmos perfis, e qualquer
// atualização do site aparece aqui sozinha, sem reinstalar.
const { app, BrowserWindow, shell, Menu } = require("electron");
const path = require("path");
const fs = require("fs");

const SITE_URL = "https://nuvio-web-lll8.onrender.com/";
const SITE_HOST = new URL(SITE_URL).host;

if (!app.requestSingleInstanceLock()) {
  app.quit();
}

let win = null;

// A tela cheia escolhida fica lembrada: na próxima vez o app já abre assim.
const prefsFile = () => path.join(app.getPath("userData"), "janela.json");
function readPrefs() {
  try {
    return JSON.parse(fs.readFileSync(prefsFile(), "utf8")) || {};
  } catch {
    return {};
  }
}
function savePrefs(patch) {
  try {
    fs.writeFileSync(prefsFile(), JSON.stringify({ ...readPrefs(), ...patch }));
  } catch {}
}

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
  win.once("ready-to-show", () => {
    if (readPrefs().fullscreen) win.setFullScreen(true);
    win.show();
  });
  // Tela cheia do botão do player (ou F11) também fica lembrada.
  win.on("enter-full-screen", () => savePrefs({ fullscreen: true }));
  win.on("leave-full-screen", () => savePrefs({ fullscreen: false }));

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
    if (input.key === "F11" || (input.alt && input.key === "Enter"))
      win.setFullScreen(!win.isFullScreen());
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
