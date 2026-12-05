import { randomBytes } from "node:crypto";
import { mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { strToU8, zipSync } from "fflate";
import { epubToAzw3 } from "../src/main/azw3";
import { card, epub, expect, openSettings, test, type Shelf } from "./shelf";

/*
 * What people found in 0.4.0: CrossPoint readers hidden by macOS with no word
 * why (#6), a scrambled EPUB of a locked book sent anyway (#7), and an ad at
 * the back of a book taken for its cover (#9).
 */

async function hand(shelf: Shelf, path: string) {
  await shelf.app.evaluate(({ BrowserWindow }, file) => BrowserWindow.getAllWindows()[0].webContents.send("open-files", [file]), path);
}

const books = (shelf: Shelf) =>
  shelf.page.evaluate(async () => (await window.shelf.call("boot")) as { books: Array<{ id: string; title: string; tint?: string; locked?: string[]; scrambled?: string[]; formats: Array<{ ext: string }> }> });

/** A Kindle book as Amazon sells it: an AZW3 whose first record says it's encrypted. */
async function lockedAzw3(title: string, author: string) {
  const dir = mkdtempSync(join(tmpdir(), "shelf-drm-"));
  const source = join(dir, "in.epub");
  writeFileSync(source, epub({ title, author }));
  const data = Buffer.from(await epubToAzw3(resolve(import.meta.dirname, "../resources/azw3.wasm"), source, title, author));
  data.writeUInt16BE(2, data.readUInt32BE(78) + 12);
  const path = join(dir, `${title}.azw3`);
  writeFileSync(path, data);
  return path;
}

/** An EPUB as Shelfed 0.2.0 made one from a locked book: its words are bytes read without their key. */
function scrambledEpub(title: string) {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
  const noise = esc(new TextDecoder("windows-1252").decode(randomBytes(12_000)));
  const page = `<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>${title}</title></head><body><p>${noise}</p></body></html>`;
  return zipSync({
    mimetype: [strToU8("application/epub+zip"), { level: 0 }],
    "META-INF/container.xml": strToU8(`<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`),
    "OEBPS/content.opf": strToU8(`<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">x</dc:identifier><dc:title>${title}</dc:title><dc:language>en</dc:language></metadata><manifest><item id="c" href="c.xhtml" media-type="application/xhtml+xml"/><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/></manifest><spine><itemref idref="c"/></spine></package>`),
    "OEBPS/nav.xhtml": strToU8(`<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol><li><a href="c.xhtml">1</a></li></ol></nav></body></html>`),
    "OEBPS/c.xhtml": strToU8(page),
  });
}

test.describe("a locked Kindle book with an EPUB Shelfed 0.2.0 made from it (#7)", () => {
  test.skip(Boolean(process.env.SHELF_APP), "An installed app never pretends an e-reader is plugged in");
  test.use({ kindle: "kobo" });

  test("isn't sent anywhere, and the scrambled EPUB is offered to be taken out", async ({ shelf }) => {
    const { page } = shelf;
    await hand(shelf, await lockedAzw3("Leaders Eat Last", "Simon Sinek"));
    await page.getByRole("button", { name: "Back to the library" }).click({ timeout: 20_000 });
    const id = (await books(shelf)).books.find((b) => b.title === "Leaders Eat Last")!.id;
    // The EPUB 0.2.0 made, there before 0.4.1 looked.
    await page.evaluate(async ({ id, data }) => window.shelf.call("addFormat", id, "epub", new Uint8Array(data)), { id, data: [...scrambledEpub("Leaders Eat Last")] });
    await page.reload();
    await card(page, "Leaders Eat Last").click({ button: "right" });
    await page.getByRole("menuitem", { name: "Copy to Kobo" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Copy to Kobo" }).click();
    await expect(page.getByText("locked with DRM to the Kindle it was bought for", { exact: false }).first()).toBeVisible({ timeout: 20_000 });
    expect(readdirSync(shelf.kindle).filter((name) => name.includes("Leaders"))).toEqual([]);
    expect((await books(shelf)).books.find((b) => b.id === id)?.scrambled).toEqual(["epub"]);

    // Started again, Shelfed offers to take it out.
    await page.evaluate(async (id) => {
      // As a library 0.4.0 left: nothing known about scrambled files.
      await window.shelf.call("addFormat", id, "fb2", new TextEncoder().encode("<FictionBook/>"));
    }, id);
    await shelf.restart();
    const offer = shelf.page.getByText("1 file made from a locked Kindle book is scrambled", { exact: false });
    await expect(offer).toBeVisible({ timeout: 30_000 });
    await shelf.page.getByRole("button", { name: "Take them out" }).click();
    await expect.poll(async () => (await books(shelf)).books.find((b) => b.id === id)?.formats.map((f) => f.ext).sort()).toEqual(["azw3", "fb2"]);
  });
});

/** A PNG all of one colour, a cover's shape. */
function png([r, g, b]: [number, number, number], width = 60, height = 90) {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), 8 + data.length);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: width }, () => [r, g, b]).flat())]);
  const pixels = deflateSync(Buffer.concat(Array.from({ length: height }, () => row)));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", header), chunk("IDAT", pixels), chunk("IEND", Buffer.alloc(0))]);
}

test("a book whose cover isn't marked comes in with the cover its guide shows, not an ad at the back (#9)", async ({ shelf }) => {
  const opf = `<?xml version="1.0" encoding="utf-8"?><package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">rr</dc:identifier><dc:title>Red Rising</dc:title><dc:creator>Pierce Brown</dc:creator><dc:language>en</dc:language></metadata><manifest><item id="ad" href="Images/bkcover.png" media-type="image/png"/><item id="real" href="Images/cover.png" media-type="image/png"/><item id="cp" href="Text/cover.xhtml" media-type="application/xhtml+xml"/><item id="one" href="Text/one.xhtml" media-type="application/xhtml+xml"/><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/></manifest><spine toc="ncx"><itemref idref="cp"/><itemref idref="one"/></spine><guide><reference type="cover" title="Cover" href="Text/cover.xhtml"/></guide></package>`;
  const file = zipSync({
    mimetype: [strToU8("application/epub+zip"), { level: 0 }],
    "META-INF/container.xml": strToU8(`<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`),
    "OEBPS/content.opf": strToU8(opf),
    "OEBPS/Images/bkcover.png": png([20, 40, 220]),
    "OEBPS/Images/cover.png": png([210, 30, 30]),
    "OEBPS/Text/cover.xhtml": strToU8(`<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Cover</title></head><body><img src="../Images/cover.png" alt=""/></body></html>`),
    "OEBPS/Text/one.xhtml": strToU8(`<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>1</title></head><body><p>I live for the dream that my children will be born free.</p></body></html>`),
    "OEBPS/toc.ncx": strToU8(`<?xml version="1.0"?><ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head/><docTitle><text>Red Rising</text></docTitle><navMap><navPoint id="n1" playOrder="1"><navLabel><text>1</text></navLabel><content src="Text/one.xhtml"/></navPoint></navMap></ncx>`),
  });
  const path = join(mkdtempSync(join(tmpdir(), "shelf-cover-")), "Red Rising.epub");
  writeFileSync(path, file);
  await hand(shelf, path);
  await shelf.page.getByRole("button", { name: "Back to the library" }).click({ timeout: 20_000 });
  // The cover's colour, taken from the picture Shelfed kept: the red one, not the blue ad.
  await expect.poll(async () => (await books(shelf)).books.find((b) => b.title === "Red Rising")?.tint ?? "", { timeout: 20_000 }).toMatch(/^#|^rgb|^hsl/);
  const tint = (await books(shelf)).books.find((b) => b.title === "Red Rising")!.tint!;
  const rgb = await shelf.page.evaluate((colour) => {
    const el = document.createElement("div");
    el.style.color = colour;
    document.body.append(el);
    const [r, g, b] = getComputedStyle(el).color.match(/\d+(\.\d+)?/g)!.map(Number);
    el.remove();
    return { r, g, b };
  }, tint);
  expect(rgb.r).toBeGreaterThan(rgb.b);
});

test("looking for CrossPoint readers and finding none says where to look (#6)", async ({ shelf }) => {
  const { page } = shelf;
  await openSettings(page);
  const settings = page.getByRole("dialog");
  await settings.getByRole("button", { name: "Kindle", exact: true }).click();
  await settings.getByRole("switch", { name: "Look for CrossPoint readers" }).click();
  await expect(settings.getByText("Not found yet", { exact: true })).toBeVisible({ timeout: 25_000 });
  if (process.platform === "darwin") await expect(settings.getByRole("button", { name: "Open Local Network settings" })).toBeVisible();
  else await expect(settings.getByText("on the same Wi-Fi as this computer", { exact: false })).toBeVisible();
});
