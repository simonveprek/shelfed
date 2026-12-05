import { Component, useEffect, type ReactNode } from "react";
import { motion } from "framer-motion";
import { useTheme } from "next-themes";
import { Button, EASE, ThemeProvider, Toaster, toast } from "@/components/ui";
import { findOldScrambled, importPaths } from "@/lib/actions";
import type { Book, Settings, UpdateState } from "../../shared/types";
import { api, isMac, isWin, on } from "@/lib/api";
import { runCommand } from "@/lib/commands";
import { hydrate, persist, setSetting, useStore } from "@/lib/store";
import { findCalibre } from "@/lib/findcalibre";
import { fromLocale, setLanguage, t, type Language } from "../../shared/i18n";
import "../../shared/locales";
import { AppSidebar, Header } from "@/components/Shell";
import { LibraryView } from "@/components/Library";
import { Inspector } from "@/components/Inspector";
import { CalibreDialog, ConvertDialog, EditDialog, RemoveConfirm, RenameCollection, SendDialog, TidyConfirm } from "@/components/Dialogs";
import { Finished } from "@/components/Finished";
import { MetadataDialog } from "@/components/Metadata";
import { SettingsDialog } from "@/components/Settings";
import { DropZone, Jobs, Palette } from "@/components/Overlays";
import { Reader, saveProgress } from "@/reader/Reader";
import { Onboarding } from "@/components/Onboarding";
import { ClippingsDialog } from "@/components/Clippings";
import { KindleArrival } from "@/components/KindleArrival";
import { useKindleWatch } from "@/lib/kindle";
import { AddCatalogue } from "./components/Catalogue";
import { PdfToEpub } from "./components/PdfToEpub";

/** Keeps the window's own colour in step with light and dark. */
function Appearance() {
  const { resolvedTheme } = useTheme();
  useEffect(() => {
    if (!useStore.getState().reading) api.appearance(resolvedTheme === "dark");
  }, [resolvedTheme]);
  useEffect(() => {
    document.documentElement.classList.toggle("mac", isMac);
    document.documentElement.classList.toggle("win", isWin);
  }, []);
  return null;
}

function Dialogs() {
  const dialog = useStore((s) => s.dialog);
  if (!dialog) return null;
  switch (dialog.kind) {
    case "send":
      return <SendDialog ids={dialog.ids} />;
    case "convert":
      return <ConvertDialog ids={dialog.ids} />;
    case "metadata":
      return <MetadataDialog key={dialog.ids[0]} id={dialog.ids[0]} />;
    case "edit":
      return <EditDialog key={dialog.ids[0]} id={dialog.ids[0]} />;
    case "settings":
      return <SettingsDialog tab={dialog.tab} />;
    case "rename-collection":
      return <RenameCollection key={dialog.id} id={dialog.id} />;
    case "clippings":
      return <ClippingsDialog text={dialog.text} from={dialog.from} />;
    case "add-catalogue":
      return <AddCatalogue />;
    case "pdf-epub":
      return <PdfToEpub key={dialog.id} id={dialog.id} />;
    case "calibre":
      return <CalibreDialog path={dialog.path} books={dialog.books} working={dialog.working} done={dialog.done} />;
  }
}

/**
 * Once, after the welcome: if there's a Calibre library on this computer,
 * Shelfed offers to bring it over. Never again after that; it stays in
 * Settings → Library.
 */
function CalibreOffer() {
  const ready = useStore((s) => s.ready && !s.onboarding && s.settings.onboarded && !s.settings.calibreOffered);
  useEffect(() => {
    if (!ready) return;
    findCalibre().then((all) => {
      const library = all[0];
      if (!library) return;
      setSetting({ calibreOffered: true });
      // Not over something else already open.
      if (!useStore.getState().dialog) useStore.setState({ dialog: { kind: "calibre", path: library.path, books: library.books } });
    });
  }, [ready]);
  return null;
}

/** Looks out for Kindles for the whole app, once it has its settings. */
function KindleWatch() {
  useKindleWatch();
  return null;
}

/** A new version, said once when it's ready or out. */
function announce(update: UpdateState) {
  const before = useStore.getState().update;
  useStore.setState({ update });
  if (before.state === update.state) return;
  if (update.state === "ready")
    toast(t("Shelfed {version} is ready", { version: update.version }), {
      description: t("It goes in when Shelfed next starts."),
      duration: 15_000,
      action: { label: t("Restart now"), onClick: () => api.installUpdate() },
    });
  if (update.state === "available")
    toast(t("Shelfed {version} is out", { version: update.version }), {
      description: t("Download it from GitHub."),
      duration: 15_000,
      action: { label: t("Download"), onClick: () => api.installUpdate() },
    });
}

/** If a screen breaks, say so and offer a way back, rather than leave the window empty. */
class Mend extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    console.error("Shelfed hit an error:", error);
  }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="flex h-full flex-col items-center justify-center p-8 text-center">
        <p className="text-heading">{t("Something went wrong")}</p>
        <p className="mt-2 max-w-[440px] text-label text-muted">{t("Your books are safe. Shelfed hit an error drawing this screen.")}</p>
        <pre className="selectable mt-4 max-w-[560px] rounded-[10px] bg-well px-3 py-2 text-left text-caption whitespace-pre-wrap text-muted">{error.message}</pre>
        <div className="mt-5 flex gap-2">
          <Button variant="primary" onClick={() => this.setState({ error: null })}>{t("Try again")}</Button>
          <Button onClick={() => location.reload()}>{t("Reload")}</Button>
          <Button
            onClick={() => {
              const { version, platform } = useStore.getState();
              navigator.clipboard.writeText(`Shelfed ${version} on ${platform}\n\n${error.stack ?? error.message}`);
              toast.success(t("Copied, ready to paste into a bug report"));
            }}
          >
            {t("Copy details")}
          </Button>
        </div>
      </div>
    );
  }
}

function Library() {
  const inspector = useStore((s) => s.settings.inspector);
  // Nothing to say about an empty library, or beside the free books unless one is selected.
  const showPanel = useStore((s) => s.books.length > 0 && ((s.section.kind !== "discover" && s.section.kind !== "commonplace" && s.section.kind !== "catalogue") || s.selection.length > 0));
  // The library steps back while a Kindle that was just plugged in says hello.
  const welcoming = useStore((s) => Boolean(s.kindleArrived && !s.reading && !s.onboarding && !s.dialog));
  return (
    <motion.div
      className="flex h-full"
      style={{ transformOrigin: "50% 65%" }}
      initial={false}
      animate={
        welcoming
          ? { scale: 0.94, filter: "blur(6px) brightness(0.72)", borderRadius: 18 }
          : // Back to no filter at all after, which would otherwise pin fixed things inside to this box.
            { scale: 1, filter: "blur(0px) brightness(1)", borderRadius: 0, transitionEnd: { filter: "none" } }
      }
      transition={{ duration: 0.7, ease: EASE }}
    >
      <AppSidebar />
      <main className="flex min-w-0 flex-1 flex-col">
        <Header />
        <div className="flex min-h-0 flex-1">
          <div className="relative min-w-0 flex-1">
            <LibraryView />
          </div>
          {inspector && showPanel && <Inspector />}
        </div>
      </main>
    </motion.div>
  );
}

/** The language Shelfed speaks: the one chosen in Settings, or the system's. */
const chosenLanguage = (setting?: string): Language => (setting === "en" || setting === "cs" ? setting : fromLocale(navigator.language));

export function App() {
  const ready = useStore((s) => s.ready);
  // Set before anything below draws, and everything draws afresh when it changes.
  const speaks = chosenLanguage(useStore((s) => s.settings?.language));
  setLanguage(speaks);

  useEffect(() => {
    api
      .boot()
      .then((state) => {
        hydrate(state);
        api.ready();
        // Once the library is up: files Shelfed 0.2.0 made from locked books, to offer taking out.
        setTimeout(() => findOldScrambled().catch(() => undefined), 4000);
      })
      .catch((error) => toast.error(String(error.message)));
    const offs = [
      on("command", runCommand),
      on("open-files", (paths: string[]) => importPaths(paths, paths.length === 1)),
      on("downloaded", (paths: string[]) => importPaths(paths, false, t("your Downloads"))),
      on("save-failed", () => toast.error(t("Shelfed could not save your library"), { description: t("Your changes are kept and it will try again. Check the disk has room.") })),
      on("update", announce),
      // Hardcover brought books into step: those books as they are now, and how it stands.
      on("hardcover", (books: Book[], hardcover: Settings["hardcover"]) => {
        const changed = new Map(books.map((b) => [b.id, b]));
        useStore.setState((s) => ({ books: s.books.map((b) => changed.get(b.id) ?? b), settings: { ...s.settings, hardcover } }));
      }),
    ];
    api.updateState().then((update) => useStore.setState({ update }));
    const key = (e: KeyboardEvent) => {
      const s = useStore.getState();
      const tag = (e.target as HTMLElement).tagName;
      if (s.onboarding) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && !s.reading) {
        e.preventDefault();
        useStore.setState({ palette: !s.palette });
        return;
      }
      if (s.reading || s.dialog || s.palette || tag === "INPUT" || tag === "TEXTAREA") return;
      if ((e.key === "Delete" || (e.key === "Backspace" && (e.metaKey || e.ctrlKey))) && s.selection.length) {
        e.preventDefault();
        useStore.setState({ confirmRemove: s.selection });
      }
    };
    window.addEventListener("keydown", key);
    const flush = () => {
      saveProgress.flush();
      persist.flush();
    };
    window.addEventListener("beforeunload", flush);
    return () => {
      window.removeEventListener("beforeunload", flush);
      offs.forEach((off) => off());
      window.removeEventListener("keydown", key);
    };
  }, []);

  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <Appearance />
      {ready && (
        <Mend key={speaks}>
          <KindleWatch />
          <CalibreOffer />
          <Library />
          <KindleArrival />
          <Reader />
          <Dialogs />
          <Palette />
          <RemoveConfirm />
          <TidyConfirm />
          <Finished />
          <Jobs />
          <DropZone />
          <Onboarding />
        </Mend>
      )}
      <Toaster />
    </ThemeProvider>
  );
}
