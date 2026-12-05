import {
  app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, nativeTheme, net, protocol, screen, session, shell,
  type MenuItemConstructorOptions, clipboard } from "electron";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import log from "electron-log/main";
import type { Book, BootState, Collection, KindleDevice, KindleOnUsb, MetadataCandidate, Settings } from "../shared/types";
import { KINDLE_EMAIL, READABLE } from "../shared/types";
import { epubToAzw3 } from "./azw3";
import { docxToHtml, htmlToPdf } from "./convert";
import { closeAll as closeKindles, kindleReport, look as lookAtKindles, readyDevices, setConnector } from "./mtp";
import { asIfPlugged, copyToDevice, deviceFiles, filesFromDevice, findDevices, isPluggedIn, kindlePort, kindlesOnUsb, readClippings, removeFromDevice, SMTP_PRESETS, sendToKindle, verifyMail } from "./kindle";
import { Library } from "./library";
import { fetchBytes, searchGoogle, searchOpenLibrary } from "./metadata";
import { downloadBook, forgetDownload, freeBooks, freeSummary } from "./catalogues";
import { lookUp } from "./lookup";
import { addCatalogue, catalogueImage, cataloguePage, downloadFromCatalogue, removeCatalogue, searchCatalogue } from "./opds";
import { fromLocale, language, setLanguage, t, tc } from "../shared/i18n";
import "../shared/locales";
import { findCalibre } from "./calibre";
import { watchDownloads } from "./downloads";
import { getSettings, setSettings, setSmtpPassword } from "./settings";
import { checkForUpdates, installUpdate, updateState, watchUpdates } from "./updates";
import { networkBlocked } from "./crosspoint";
import { bookChanged, cancelConnecting, connectHardcover, disconnectHardcover, hardcoverState, said, syncNow, watchHardcover } from "./hardcover-app";

const here = fileURLToPath(new URL(".", import.meta.url));
const isMac = process.platform === "darwin";

/**
 * For running the app tests on a computer someone is using: the window can't
 * be seen or clicked and never takes focus, there's no dock icon, and it keeps
 * running as if it were on screen. Never in an installed app.
 */
const quiet = !app.isPackaged && !!process.env.SHELF_QUIET;
if (quiet) {
  app.commandLine.appendSwitch("disable-backgrounding-occluded-windows");
  app.commandLine.appendSwitch("disable-renderer-backgrounding");
  app.dock?.hide();
}
const isWin = process.platform === "win32";

// The kit's background, so the window never flashes another colour.
const PAPER = { light: "#f6f5f1", dark: "#111111", inkLight: "#1d1b18", inkDark: "#ededed" };

protocol.registerSchemesAsPrivileged([
  { scheme: "shelf", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } },
]);

// A separate profile for development and tests, so they never touch a real library.
// Otherwise the folder Shelfed kept its settings in when it was called Shelf, so
// nobody's library, Kindle or icon goes missing with the new name.
if (process.env.SHELF_USERDATA) app.setPath("userData", process.env.SHELF_USERDATA);
else app.setPath("userData", join(app.getPath("appData"), "Shelf"));

// A log of what went wrong, for bug reports. Settings, About Shelfed, Show the log.
log.transports.file.level = "info";
log.transports.console.level = false;
log.errorHandler.startCatching({ showDialog: false });
log.info(`Shelfed ${app.getVersion()} on ${process.platform} ${process.arch}`);

// A second copy hands its files to the first and leaves at once. quit() would
// let it carry on starting up, opening the same library alongside.
const primary = app.requestSingleInstanceLock();
if (!primary) app.exit(0);

// Windows groups the window with a pinned taskbar icon by this id.
if (process.platform === "win32") app.setAppUserModelId("cz.simonveprek.shelf");

let win: BrowserWindow | null = null;
let library: Library;
/** Files the system asked us to open before the window was ready. */
const queued: string[] = [];
/** True once the window's page can take files. */
let listening = false;

/* ------------------------------------------------------------------------ */
/* Window                                                                    */
/* ------------------------------------------------------------------------ */

const stateFile = () => join(app.getPath("userData"), "window.json");

function savedBounds() {
  try {
    const b = JSON.parse(readFileSync(stateFile(), "utf8"));
    const visible = screen.getAllDisplays().some(({ workArea: a }) =>
      b.x < a.x + a.width && b.x + b.width > a.x && b.y < a.y + a.height && b.y + b.height > a.y);
    return visible ? b : null;
  } catch {
    return null;
  }
}

function createWindow() {
  const bounds = savedBounds();
  const dark = nativeTheme.shouldUseDarkColors;
  win = new BrowserWindow({
    width: bounds?.width ?? 1320,
    height: bounds?.height ?? 840,
    x: bounds?.x,
    y: bounds?.y,
    minWidth: 780,
    minHeight: 540,
    show: false,
    title: "Shelfed",
    backgroundColor: dark ? PAPER.dark : PAPER.light,
    ...(isMac
      ? { titleBarStyle: "hiddenInset" as const, trafficLightPosition: { x: 20, y: 22 } }
      : {
          titleBarStyle: "hidden" as const,
          titleBarOverlay: { color: dark ? PAPER.dark : PAPER.light, symbolColor: dark ? PAPER.inkDark : PAPER.inkLight, height: 64 },
        }),
    // While developing, Windows and Linux show this in the title bar and task bar. Built, the app's own icon is used.
    ...(isMac || app.isPackaged ? {} : { icon: join(here, "../../build/icon.png") }),
    webPreferences: {
      preload: join(here, "../preload/index.cjs"),
      sandbox: true,
      contextIsolation: true,
      spellcheck: false,
      // Scripted checks run in a window behind others, which must not be paused.
      backgroundThrottling: !process.env.SHELF_SHOT && !quiet,
    },
  });
  if (bounds?.maximized) win.maximize();
  // Scripted checks open without taking focus, so they never catch someone's typing.
  win.once("ready-to-show", () => {
    if (process.env.SHELF_SHOT) console.log("[startup] window ready", Math.round(process.uptime() * 1000), "ms after launch");
    if (quiet) {
      win?.setOpacity(0);
      win?.setIgnoreMouseEvents(true);
    }
    return process.env.SHELF_SHOT || quiet ? win?.showInactive() : win?.show();
  });
  win.on("close", () => {
    if (!win || win.isMinimized()) return;
    writeFileSync(stateFile(), JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized() }));
  });

  // Links open in the browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  // Only Shelfed itself loads in the window. Any other file, dropped where nothing
  // takes it, would replace the whole app.
  const home = process.env.ELECTRON_RENDERER_URL ?? pathToFileURL(join(here, "../renderer/index.html")).href;
  win.webContents.on("will-navigate", (event, url) => {
    if (url.startsWith(home)) return;
    event.preventDefault();
    if (/^https?:/.test(url)) shell.openExternal(url);
  });
  // If the page's process dies, bring it back rather than leave an empty window.
  win.webContents.on("render-process-gone", (_event, details) => {
    log.error("Page process gone", details);
    if (details.reason !== "clean-exit") win?.webContents.reload();
  });
  // The page's errors go in the log, and in development to the terminal too.
  win.webContents.on("console-message", (event) => {
    if (event.level !== "error") return;
    log.error("[page]", event.message);
    if (!app.isPackaged && !process.env.SHELF_SHOT) console.log("[page error]", event.message);
  });

  if (process.env.SHELF_SHOT) shoot(win);
  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL);
  else win.loadFile(join(here, "../renderer/index.html"));
  win.on("closed", () => (win = null));
}

/**
 * For development. Runs the steps in the SHELF_SHOT file, a JSON list of
 * [javascript, wait in ms, picture path], saving a picture after each, or
 * recording frames for the wait when the path is a folder ending in a slash.
 */
function shoot(target: BrowserWindow) {
  target.webContents.on("console-message", (event) => console.log("[page]", event.message));
  target.webContents.once("did-finish-load", async () => {
    const steps = JSON.parse(readFileSync(process.env.SHELF_SHOT!, "utf8")) as Array<[string, number, string?]>;
    for (const [js, wait, name] of steps) {
      try {
        // Memory across every process the app runs, for benchmarks.
        if (js === "__METRICS__") {
          const metrics = app.getAppMetrics();
          const kb = metrics.reduce((n, m) => n + m.memory.workingSetSize, 0);
          console.log("[metrics]", JSON.stringify({ processes: metrics.length, workingSetMB: Math.round(kb / 1024), byType: metrics.map((m) => [m.type, Math.round(m.memory.workingSetSize / 1024)]) }));
        } else if (js) console.log("[eval]", String(await target.webContents.executeJavaScript(js, true)).slice(0, 2000));
      } catch (error) {
        console.log("[eval failed]", js, error);
      }
      // A path ending in a slash records frames into that folder for the wait, for GIFs.
      if (name?.endsWith("/")) {
        await mkdir(name, { recursive: true });
        const start = Date.now();
        let frame = 0;
        while (Date.now() - start < wait) {
          const image = await target.webContents.capturePage();
          await writeFile(join(name, `f${String(frame++).padStart(4, "0")}.png`), image.resize({ width: Math.round(image.getSize().width / 2) }).toPNG());
        }
        console.log("[recorded]", JSON.stringify({ frames: frame, ms: Date.now() - start }));
        continue;
      }
      await new Promise((r) => setTimeout(r, wait));
      if (name) await writeFile(name, (await target.webContents.capturePage()).toPNG());
    }
    if (process.env.SHELF_QUIT) app.quit();
  });
}

const send = (channel: string, ...args: unknown[]) => win?.webContents.send(channel, ...args);

/** A path the page gave as a Kindle, once it's known to be one. */
async function aKindle(device: string) {
  if (typeof device !== "string") throw new Error(t("That e-reader isn't plugged in any more."));
  const demo = demoKindle();
  const plugged = demo?.drive ? demo.drive.path === device : await isPluggedIn(device);
  if (!plugged) throw new Error(t("That e-reader isn't plugged in any more."));
  return device;
}

let demoMtp = false;

/** The pretend Kindle, a folder that speaks real MTP, for the tests and demos. */
function startDemoMtp(folder: string) {
  if (demoMtp) return;
  demoMtp = true;
  // SHELF_DEMO_QUIRKS makes it one of the awkward ones, for the tests.
  const { held, ...quirks } = JSON.parse(process.env.SHELF_DEMO_QUIRKS ?? "{}") as Record<string, unknown>;
  setConnector(async () => {
    const [{ PretendKindle }, { SessionBackend }, { KindleBusy }] = await Promise.all([import("./mtp/pretend"), import("./mtp/session-backend"), import("./mtp/kindle")]);
    if (held) throw new KindleBusy("Another app has it");
    return SessionBackend.start(new PretendKindle(folder, quirks), async () => {});
  });
}

/**
 * For recording demos and tests: SHELF_DEMO_KINDLE=<folder> pretends a Kindle
 * Paperwhite is plugged in, with that folder as its drive, and
 * SHELF_DEMO_KINDLE=phone a Colorsoft, which connects like a phone and opens
 * as no drive. Either one stands in for the system's look at the USB bus, and
 * neither works in an installed app.
 */
function demoKindle(): { usb?: KindleOnUsb; drive?: KindleDevice; mtp?: boolean } | null {
  const folder = !app.isPackaged && process.env.SHELF_DEMO_KINDLE;
  if (!folder) return null;
  if (folder === "phone") return { usb: { serial: "G000DEMO", model: "colorsoft", link: "failed" } };
  // kobo:<folder> or pocketbook:<folder>: another e-reader, plugged in as that drive.
  const other = folder.match(/^(kobo|pocketbook):(.+)$/);
  if (other) {
    const drive: KindleDevice = { name: other[1] === "kobo" ? "KOBOeReader" : "PocketBook", path: other[2], free: 5_400_000_000, kind: other[1] as "kobo" | "pocketbook" };
    asIfPlugged([drive]);
    return { drive };
  }
  if (folder.startsWith("mtp:")) {
    startDemoMtp(folder.slice(4));
    return { usb: { serial: "G000DEMO", model: "colorsoft" }, mtp: true };
  }
  return {
    usb: { serial: "G000DEMO", model: "pw5" },
    drive: { name: "Kindle", path: folder, free: 6_200_000_000, model: "pw5" },
  };
}

/* ------------------------------------------------------------------------ */
/* The app icon you chose                                                    */
/* ------------------------------------------------------------------------ */

const iconFile = () => join(app.getPath("userData"), "app-icon.png");

/**
 * Puts the chosen icon in the Dock or on the taskbar. It holds while Shelfed
 * runs; closed, the system shows the icon Shelfed was installed with.
 */
function showIcon() {
  if (!existsSync(iconFile())) return;
  const image = nativeImage.createFromPath(iconFile());
  if (image.isEmpty()) return;
  if (isMac) app.dock?.setIcon(image);
  else win?.setIcon(image.resize({ width: 256, height: 256, quality: "best" }));
}

/* ------------------------------------------------------------------------ */
/* Files served to the window                                                */
/* ------------------------------------------------------------------------ */

function serve() {
  // shelf://thumb/<id>, shelf://cover/<id>, shelf://file/<id>/<ext>, and shelf://catalogue/?u=<a catalogue's cover>
  protocol.handle("shelf", async (request) => {
    const url = new URL(request.url);
    if (url.host === "catalogue") return catalogueImage(url.searchParams.get("u"));
    const [id, ext] = url.pathname.slice(1).split("/");
    const book = library.books.get(id);
    if (!book) return new Response("Not found", { status: 404 });
    let path: string;
    if (url.host === "thumb" || url.host === "cover") path = join(library.bookDir(book), `${url.host}.jpg`);
    else {
      try {
        path = library.filePath(book, ext);
      } catch {
        return new Response("Not found", { status: 404 });
      }
    }
    if (!existsSync(path)) return new Response("Not found", { status: 404 });
    const res = await net.fetch(pathToFileURL(path).href);
    const headers = new Headers(res.headers);
    // Covers carry a version in their address, so they can be kept for good.
    if (url.host !== "file") headers.set("Cache-Control", "public, max-age=31536000, immutable");
    return new Response(res.body, { status: res.status, headers });
  });
}

/* ------------------------------------------------------------------------ */
/* What the window can ask for                                               */
/* ------------------------------------------------------------------------ */

const boot = (): BootState => ({
  books: library.list(),
  collections: library.collections,
  settings: getSettings(),
  platform: process.platform,
  version: app.getVersion(),
});

const api = {
  boot,

  async pickFiles() {
    const res = await dialog.showOpenDialog(win!, {
      title: t("Add Books"),
      properties: ["openFile", "multiSelections"],
      filters: [
        { name: t("Books"), extensions: ["epub", "mobi", "azw3", "azw", "pdf", "fb2", "fbz", "cbz", "txt", "md", "html", "htm", "docx", "prc"] },
        { name: t("All Files"), extensions: ["*"] },
      ],
    });
    return res.canceled ? [] : res.filePaths;
  },

  async pickFolder(title = t("Add a Folder of Books")) {
    const res = await dialog.showOpenDialog(win!, { title, properties: ["openDirectory", "createDirectory"] });
    return res.canceled ? [] : res.filePaths;
  },

  async pickImage() {
    const res = await dialog.showOpenDialog(win!, {
      title: t("Choose a Cover"),
      properties: ["openFile"],
      filters: [{ name: t("Images"), extensions: ["jpg", "jpeg", "png", "webp", "gif", "avif"] }],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    return new Uint8Array(readFileSync(res.filePaths[0]));
  },

  /** The books under these paths, each as its files. */
  collect: (paths: string[]) => library.collectBooks(paths),
  importFile: (path: string) => library.importFile(path),
  joinFile: (id: string, path: string) => library.joinFile(id, path),
  sidecar: (path: string) => library.sidecar(path),
  async update(id: string, patch: Partial<Book>, relocate = false) {
    const before = { ...library.get(id) };
    // How it stands with Hardcover is Hardcover's business, never the page's.
    const { hardcover: _, ...rest } = patch ?? {};
    const book = await library.update(id, rest, relocate);
    bookChanged(before, rest);
    return book;
  },
  setCover: (id: string, cover: Uint8Array, thumb: Uint8Array, tint?: string) => library.setCover(id, cover, thumb, tint),
  addFormat: (id: string, ext: string, data: Uint8Array) => library.addFormat(id, ext, data),
  removeFormat: (id: string, ext: string) => library.removeFormat(id, ext),
  merge: (from: string, into: string) => library.merge(from, into),
  remove: (ids: string[]) => library.remove(ids),
  restore: (ids: string[]) => library.restore(ids),
  saveCollections: (collections: Collection[]) => library.saveCollections(collections),

  reveal(id: string, ext?: string) {
    shell.showItemInFolder(library.filePath(library.get(id), ext));
  },

  revealLibrary() {
    shell.openPath(library.root);
  },

  openExternal(url: string) {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
  },

  settings: (patch: Partial<Settings>) => {
    // Catalogues are added and removed only below, once they've answered as one. Of Hardcover, the page only turns keeping in step on and off.
    const { catalogues: _, hardcover, ...rest } = patch ?? {};
    const settings = setSettings(hardcover && getSettings().hardcover ? { ...rest, hardcover: { ...getSettings().hardcover, sync: hardcover.sync !== false } } : rest);
    if ("downloads" in patch) followDownloads();
    if ("language" in patch) {
      speak();
      buildMenu();
    }
    return settings;
  },

  async moveLibrary() {
    const [path] = await api.pickFolder(t("Choose Where Your Library Lives"));
    if (!path) return null;
    await library.settle();
    setSettings({ libraryPath: path });
    library = await openLibrary(path);
    return boot();
  },

  setPassword: (password: string) => setSmtpPassword(password),

  /** How looking for e-readers on Wi-Fi is going: whether the system is keeping Shelfed off the network. */
  wifiReaders: () => ({ blocked: networkBlocked() }),
  /** The Mac's own page for which apps may use the local network. */
  openLocalNetwork() {
    if (isMac) shell.openExternal("x-apple.systempreferences:com.apple.preference.security?Privacy_LocalNetwork");
  },

  hardcover: () => hardcoverState(),
  // Tests stand in for Hardcover, and follow its page themselves rather than open a browser on someone's screen.
  hardcoverConnect: () => connectHardcover((url) => (!app.isPackaged && process.env.SHELF_HARDCOVER_API ? void fetch(url).catch(() => undefined) : shell.openExternal(url))),
  hardcoverCancel: () => cancelConnecting(),
  hardcoverDisconnect: () => disconnectHardcover(),
  async hardcoverSync() {
    const outcome = await syncNow();
    return outcome ? { line: said(outcome), notFound: outcome.notFound } : null;
  },
  verifyMail: () => verifyMail(getSettings().kindle),
  smtpPreset: (email: string) => SMTP_PRESETS[email.split("@")[1]?.toLowerCase() ?? ""] ?? null,

  /** A Kindle AZW3 made from the book's EPUB, which has to be there first. */
  async makeAzw3(id: string) {
    const book = library.get(id);
    // The converter sits beside the app once installed, in resources/ while developing.
    const wasm = app.isPackaged ? join(process.resourcesPath, "azw3.wasm") : join(here, "../../resources/azw3.wasm");
    const data = await epubToAzw3(wasm, library.filePath(book, "epub"), book.title, book.authors.join(" & "));
    return library.addFormat(id, "azw3", data);
  },

  async pdfFormat(id: string, html: string) {
    return library.addFormat(id, "pdf", await htmlToPdf(html, getSettings().pdfPage));
  },

  docxHtml: (id: string) => docxToHtml(library.filePath(library.get(id), "docx")),

  async sendMail(id: string, ext: string) {
    const book = library.get(id);
    if (!KINDLE_EMAIL.includes(ext)) throw new Error(t("Amazon does not take {format} by email.", { format: ext.toUpperCase() }));
    const format = book.formats.find((f) => f.ext === ext)!;
    await sendToKindle(getSettings().kindle, library.filePath(book, ext), format.file, book.title);
  },

  // The pretend Kindle stands in for the system's own look, which on Windows
  // takes PowerShell seconds a test can't wait for.
  devices: async () => {
    const demo = demoKindle();
    if (demo?.mtp) return readyDevices();
    return demo ? (demo.drive ? [demo.drive] : []) : findDevices();
  },
  async kindlePort() {
    const demo = demoKindle();
    if (demo?.mtp) {
      const { usb, devices } = lookAtKindles([demo.usb!]);
      return { usb, drives: devices };
    }
    return demo ? { usb: demo.usb ? [demo.usb] : [], drives: demo.drive ? [demo.drive] : [] } : kindlePort();
  },
  kindles: () => kindlesOnUsb(),

  /** The book files already on a Kindle plugged in. */
  deviceFiles: async (device: string) => deviceFiles(await aKindle(device)),
  /** The Calibre libraries on this computer, to offer bringing one over. */
  findCalibre: () => findCalibre(),
  /** Takes book files off a Kindle plugged in as a drive. */
  removeFromDevice: async (device: string, files: string[]) => removeFromDevice(await aKindle(device), files),

  async copyToDevice(id: string, ext: string, device: string) {
    const book = library.get(id);
    const format = book.formats.find((f) => f.ext === ext)!;
    return copyToDevice(await aKindle(device), library.filePath(book, ext), format.file, (fraction) => send("kindle-copy", id, fraction));
  },

  /** Book files on a Kindle as files on this computer, ready to add to the library. */
  filesFromDevice: async (device: string, files: string[]) => filesFromDevice(await aKindle(device), files),

  /** What Shelfed knows about the Kindle plugged in, copied for sending to someone who can help. */
  copyKindleReport() {
    clipboard.writeText(`Shelfed ${app.getVersion()}, ${process.platform} ${process.arch}\n\n${kindleReport()}`);
  },

  searchMetadata(source: "openlibrary" | "google", q: { title: string; author?: string; isbn?: string }): Promise<MetadataCandidate[]> {
    return source === "google" ? searchGoogle(q) : searchOpenLibrary(q);
  },

  download: (url: string) => {
    // Covers come from the web, never from the disk or anywhere else.
    if (!/^https:\/\//.test(url)) throw new Error(t("Only https addresses can be downloaded."));
    return fetchBytes(url);
  },

  logReading: (id: string, seconds: number) => library.logReading(id, seconds),

  /** My Clippings.txt from every Kindle plugged in. */
  clippings: () => readClippings(),

  async pickClippings() {
    const res = await dialog.showOpenDialog(win!, {
      title: t("Choose My Clippings.txt"),
      properties: ["openFile"],
      filters: [{ name: t("Kindle clippings"), extensions: ["txt"] }],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    return readFileSync(res.filePaths[0], "utf8");
  },

  freeBooks: (source: "standard" | "gutenberg", query: string) => freeBooks(source, query),
  freeSummary: (id: string) => freeSummary(id),

  /** Catalogues you add yourself: a page of one, a search of it, a book from it. */
  addCatalogue: (url: string) => addCatalogue(url),
  removeCatalogue: (id: string) => removeCatalogue(String(id)),
  cataloguePage: (url: string) => cataloguePage(url),
  searchCatalogue: (link: string, query: string) => searchCatalogue(link, query),
  downloadFromCatalogue: (url: string, title: string, ext: string) => downloadFromCatalogue(url, String(title), String(ext)),

  /** What a word in a book means, from Wiktionary, or who or what a name is, from Wikipedia. */
  lookUp: (text: string, bookLanguage?: string) => lookUp(String(text), typeof bookLanguage === "string" ? bookLanguage : undefined, language()),

  downloadBook: (url: string, name: string) => downloadBook(url, name),
  forgetDownload: (path: string) => forgetDownload(path),

  /** The window's light or dark, so the title bar and backdrop follow it. */
  appearance(dark: boolean, color?: string, ink?: string) {
    if (!win) return;
    const bg = color ?? (dark ? PAPER.dark : PAPER.light);
    win.setBackgroundColor(bg);
    if (!isMac) win.setTitleBarOverlay({ color: bg, symbolColor: ink ?? (dark ? PAPER.inkDark : PAPER.inkLight), height: 64 });
  },

  /** A PNG of the chosen icon, drawn by the page, kept for the next start. */
  setAppIcon(png: string) {
    writeFileSync(iconFile(), nativeImage.createFromDataURL(png).toPNG());
    showIcon();
  },

  updateState: () => updateState(),
  checkForUpdates: () => checkForUpdates(),
  /** Restarts into a downloaded update, or opens the page of one to download. */
  installUpdate: () => installUpdate(),
  /** The log file, in Finder or Explorer. */
  showLog: () => shell.showItemInFolder(log.transports.file.getFile().path),

  ready() {
    listening = true;
    const files = queued.splice(0);
    if (files.length) send("open-files", files);
    followDownloads();
  },
};

export type Api = typeof api;

ipcMain.handle("shelf", async (event, method: keyof Api, ...args: unknown[]) => {
  try {
    // Only the app's own page may ask, never a frame inside it, and only for what the api offers.
    if (!win || event.senderFrame !== win.webContents.mainFrame) throw new Error("Not allowed");
    if (!Object.hasOwn(api, method)) throw new Error("Unknown request");
    const fn = api[method] as (...a: unknown[]) => unknown;
    return { ok: true, value: await fn(...args) };
  } catch (error) {
    // Errors cross the bridge as plain words, ready to show.
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
});

/* ------------------------------------------------------------------------ */
/* Menu                                                                      */
/* ------------------------------------------------------------------------ */

/** The language for menus and messages: the one chosen in Settings, or the system's. */
function speak() {
  const chosen = getSettings().language;
  setLanguage(chosen === "en" || chosen === "cs" ? chosen : fromLocale(app.getLocale()));
}

function buildMenu() {
  const cmd = (command: string) => () => send("command", command);
  const template: MenuItemConstructorOptions[] = [
    ...(isMac
      ? [{
          label: "Shelfed",
          submenu: [
            { label: t("About Shelfed"), role: "about" as const },
            { type: "separator" as const },
            { label: t("Settings…"), accelerator: "Cmd+,", click: cmd("settings") },
            { type: "separator" as const },
            { role: "hide" as const, label: t("Hide Shelfed") },
            { role: "hideOthers" as const, label: t("Hide Others") },
            { role: "unhide" as const, label: t("Show All") },
            { type: "separator" as const },
            { role: "quit" as const, label: t("Quit Shelfed") },
          ],
        }]
      : []),
    {
      label: t("File"),
      submenu: [
        { label: t("Add Books…"), accelerator: "CmdOrCtrl+O", click: cmd("import") },
        { label: t("Add Folder…"), accelerator: "CmdOrCtrl+Shift+O", click: cmd("import-folder") },
        { type: "separator" },
        { label: t("New Collection"), accelerator: "CmdOrCtrl+Shift+N", click: cmd("new-collection") },
        { label: t("Import Kindle Highlights…"), click: cmd("clippings") },
        { type: "separator" },
        { label: t("Open Library Folder"), click: () => shell.openPath(library.root) },
        ...(isMac
          ? [{ type: "separator" as const }, { role: "close" as const, label: t("Close Window") }]
          : [{ type: "separator" as const }, { label: t("Settings…"), accelerator: "Ctrl+,", click: cmd("settings") }, { role: "quit" as const, label: t("Quit Shelfed") }]),
      ],
    },
    // Written out rather than Electron's own, so its words follow Shelfed's language.
    {
      label: tc("menu", "Edit"),
      submenu: [
        { role: "undo", label: t("Undo") },
        { role: "redo", label: t("Redo") },
        { type: "separator" },
        { role: "cut", label: t("Cut") },
        { role: "copy", label: t("Copy") },
        { role: "paste", label: t("Paste") },
        { role: "selectAll", label: t("Select All") },
      ],
    },
    {
      label: t("View"),
      submenu: [
        { label: t("Covers"), accelerator: "CmdOrCtrl+1", click: cmd("view:grid") },
        { label: t("List"), accelerator: "CmdOrCtrl+2", click: cmd("view:list") },
        { label: t("Shelves"), accelerator: "CmdOrCtrl+3", click: cmd("view:shelves") },
        { label: t("Bookcase"), accelerator: "CmdOrCtrl+4", click: cmd("view:bookcase") },
        { type: "separator" },
        { label: t("Find"), accelerator: "CmdOrCtrl+F", click: cmd("find") },
        { type: "separator" },
        // Ctrl+Alt is AltGr on Windows, where it types letters like ś and đ.
        { label: t("Toggle Sidebar"), accelerator: isMac ? "Cmd+Alt+S" : "Ctrl+Shift+S", click: cmd("toggle-sidebar") },
        { label: t("Toggle Details"), accelerator: isMac ? "Cmd+Alt+I" : "Ctrl+Shift+I", click: cmd("toggle-inspector") },
        { type: "separator" },
        { label: t("Bigger Covers"), accelerator: "CmdOrCtrl+=", click: cmd("zoom-in") },
        { label: t("Smaller Covers"), accelerator: "CmdOrCtrl+-", click: cmd("zoom-out") },
        { type: "separator" },
        { role: "togglefullscreen", label: t("Full Screen") },
        ...(app.isPackaged ? [] : [{ role: "toggleDevTools" as const }]),
      ],
    },
    {
      label: t("Book"),
      submenu: [
        { label: t("Send to Kindle…"), accelerator: "CmdOrCtrl+Shift+K", click: cmd("send") },
        { label: t("Convert…"), accelerator: "CmdOrCtrl+Shift+C", click: cmd("convert") },
        { label: t("Find Details Online…"), accelerator: "CmdOrCtrl+Shift+M", click: cmd("metadata") },
        { label: t("Edit Details…"), accelerator: "CmdOrCtrl+E", click: cmd("edit") },
        { type: "separator" },
        { label: t("Favorite"), accelerator: "CmdOrCtrl+L", click: cmd("favorite") },
        // Ctrl+Backspace deletes a word in a text field on Windows; Delete does this there.
        { label: t("Remove from Library…"), accelerator: isMac ? "Cmd+Backspace" : "Delete", registerAccelerator: isMac, click: cmd("remove") },
      ],
    },
    {
      label: t("Window"),
      role: "windowMenu",
      submenu: [
        { role: "minimize", label: t("Minimise") },
        { role: "zoom", label: t("Zoom") },
        ...(isMac ? [{ type: "separator" as const }, { role: "front" as const, label: t("Bring All to Front") }] : [{ role: "close" as const, label: t("Close Window") }]),
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/* ------------------------------------------------------------------------ */
/* Life cycle                                                                */
/* ------------------------------------------------------------------------ */

const isBook = (arg: string) => !arg.startsWith("-") && READABLE.includes(extname(arg).slice(1).toLowerCase());

let stopDownloads: (() => void) | null = null;

/**
 * Ebooks arriving in Downloads come in by themselves while Shelfed is open,
 * unless that's turned off. SHELF_DOWNLOADS points the tests at a folder of their own.
 */
function followDownloads() {
  stopDownloads?.();
  stopDownloads = null;
  if (getSettings().downloads === false) return;
  const folder = process.env.SHELF_DOWNLOADS ?? app.getPath("downloads");
  stopDownloads = watchDownloads(folder, (paths) => {
    log.info(`From Downloads: ${paths.length} book${paths.length === 1 ? "" : "s"}`);
    send("downloaded", paths);
  });
}

/** Opens books the system handed over, now or once the window can take them. */
function openFiles(files: string[]) {
  if (!files.length) return;
  if (win && library && listening) send("open-files", files);
  else queued.push(...files);
}

app.on("open-file", (event, path) => {
  event.preventDefault();
  openFiles([path]);
});

app.on("second-instance", (_event, argv, workingDirectory) => {
  // Explorer may pass paths relative to where it started the second copy.
  openFiles(argv.slice(1).filter(isBook).map((file) => resolve(workingDirectory, file)));
  // Its window closed and it never quit: a new window, rather than nothing at all.
  if (!win || win.isDestroyed()) return createWindow();
  if (win.isMinimized()) win.restore();
  win.focus();
});

// Every page the app makes stays put: frames may only show the book pages it
// creates, nothing opens new windows, and no permission is ever granted.
app.on("web-contents-created", (_event, contents) => {
  contents.on("will-frame-navigate", (event) => {
    if (event.isMainFrame) return;
    if (!/^(blob:|about:blank|data:)/.test(event.url)) event.preventDefault();
  });
  contents.on("will-attach-webview", (event) => event.preventDefault());
  contents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
});

/** The library at a path, telling the window when saving fails and the log what it does with folders. */
async function openLibrary(path: string) {
  const opened = new Library(path);
  opened.onSaveError = () => send("save-failed");
  opened.report = (message, error) => (error ? log.warn(message, error) : log.info(message));
  return opened.open();
}

app.whenReady().then(async () => {
  if (!primary) return;
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, done) => done(false));
  queued.push(...process.argv.slice(1).filter(isBook));
  // While developing, the dock shows Shelfed's icon instead of Electron's.
  if (isMac && !app.isPackaged && !quiet) app.dock?.setIcon(join(here, "../../build/icon.png"));
  library = await openLibrary(getSettings().libraryPath);
  serve();
  speak();
  buildMenu();
  createWindow();
  showIcon();
  watchUpdates((state) => send("update", state), () => getSettings().updates !== false);
  watchHardcover(
    () => ({ books: () => library.list(), update: (id, patch) => library.update(id, patch) }),
    (books, settings) => send("hardcover", books, settings),
  );
  if (!isMac) win?.setMenuBarVisibility(false);
  // Windows shuts down and logs off without before-quit, so the library is saved here too.
  win?.on("session-end", () => library?.flushNow());
  app.on("activate", () => {
    if (!BrowserWindow.getAllWindows().length) createWindow();
  });
});

let quitting = false;
app.on("before-quit", async (event) => {
  if (quitting) return;
  event.preventDefault();
  quitting = true;
  // Whatever is still going gets a few seconds; Shelfed never stays running unseen.
  await Promise.race([Promise.all([library?.settle().catch(() => {}), closeKindles()]), new Promise((r) => setTimeout(r, 5000))]);
  app.quit();
});

app.on("window-all-closed", () => {
  if (!isMac) app.quit();
});
