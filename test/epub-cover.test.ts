// @vitest-environment happy-dom
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from "fflate";
import { EPUB } from "foliate-js/epub.js";
import { describe, expect, it } from "vitest";
import { guideCover, type OpenEpub } from "../src/renderer/src/lib/epub-cover";

/*
 * Which picture is a book's cover, read by foliate-js as Shelfed reads it,
 * from EPUBs made the way publishers make them (#9).
 */

// happy-dom's XML documents can't say their namespaces, which foliate-js asks; a browser's can.
const sample = new DOMParser().parseFromString("<a/>", "application/xml") as unknown as Record<string, unknown>;
if (typeof sample.lookupNamespaceURI !== "function") {
  const proto = Object.getPrototypeOf(sample) as {
    lookupNamespaceURI: (this: Document, prefix: string | null) => string | null;
    lookupPrefix: (this: Document, ns: string) => string | null;
  };
  proto.lookupNamespaceURI = function (prefix) {
    const root = this.documentElement;
    return prefix === null ? (root?.namespaceURI ?? null) : (root?.getAttribute(`xmlns:${prefix}`) ?? null);
  };
  proto.lookupPrefix = function (ns) {
    const root = this.documentElement;
    const found = root ? [...root.attributes].find((a) => a.name.startsWith("xmlns:") && a.value === ns) : undefined;
    return found ? found.name.slice(6) : null;
  };
}

const REAL = new Uint8Array([0xff, 0xd8, 0xff, 1, 1, 1]);
const AD = new Uint8Array([0xff, 0xd8, 0xff, 2, 2, 2]);

type Options = { marked?: "property" | "meta"; guide?: string; coverPage?: string };

/** Red Rising, as one publisher made it: an ad for the next book first in the manifest, the real cover second. */
function redRising({ marked, guide = "Text/cover.xhtml", coverPage }: Options = {}) {
  const page = coverPage ?? `<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Cover</title></head><body><div><img src="../Images/cover.jpg" alt="Cover"/></div></body></html>`;
  const opf = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="id">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">rr</dc:identifier><dc:title>Red Rising</dc:title><dc:creator>Pierce Brown</dc:creator>${marked === "meta" ? '<meta name="cover" content="real"/>' : ""}</metadata>
  <manifest>
    <item id="ad" href="Images/bkcover.jpg" media-type="image/jpeg"/>
    <item id="real" href="Images/cover.jpg" media-type="image/jpeg"${marked === "property" ? ' properties="cover-image"' : ""}/>
    <item id="coverpage" href="Text/cover.xhtml" media-type="application/xhtml+xml"/>
    <item id="one" href="Text/one.xhtml" media-type="application/xhtml+xml"/>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
  </manifest>
  <spine toc="ncx"><itemref idref="coverpage"/><itemref idref="one"/></spine>
  ${guide ? `<guide><reference type="cover" title="Cover" href="${guide}"/></guide>` : ""}
</package>`;
  const files: Zippable = {
    mimetype: [strToU8("application/epub+zip"), { level: 0 }],
    "META-INF/container.xml": strToU8(`<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`),
    "OEBPS/content.opf": strToU8(opf),
    "OEBPS/Images/bkcover.jpg": AD,
    "OEBPS/Images/cover.jpg": REAL,
    "OEBPS/Text/cover.xhtml": strToU8(page),
    "OEBPS/Text/one.xhtml": strToU8(`<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>1</title></head><body><p>I live for the dream that my children will be born free.</p></body></html>`),
    "OEBPS/toc.ncx": strToU8(`<?xml version="1.0"?><ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><navMap/></ncx>`),
  };
  return unzipSync(zipSync(files));
}

async function open(files: Record<string, Uint8Array>) {
  const book = await new EPUB({
    loadText: async (name: string) => (files[name] ? strFromU8(files[name]) : null),
    loadBlob: async (name: string) => new Blob([files[name] as BlobPart]),
    getSize: (name: string) => files[name]?.length ?? 0,
  }).init();
  return book as unknown as OpenEpub & { getCover: () => Promise<Blob | null> };
}

const bytes = async (blob: Blob | null) => (blob ? [...new Uint8Array(await blob.arrayBuffer())] : null);
/** What Shelfed takes as the cover: the guide's first, then foliate-js's own pick. */
const coverOf = async (book: Awaited<ReturnType<typeof open>>) => bytes((await guideCover(book)) ?? (await book.getCover()));

describe("an EPUB's cover", () => {
  it("is the picture on the guide's cover page, not an ad at the back named like a cover", async () => {
    const book = await open(redRising());
    // What foliate-js alone would take: the ad.
    expect(await bytes(await book.getCover())).toEqual([...AD]);
    expect(await coverOf(book)).toEqual([...REAL]);
  });

  it("is still the one the book marks, when it marks one", async () => {
    expect(await guideCover(await open(redRising({ marked: "property" })))).toBeNull();
    expect(await coverOf(await open(redRising({ marked: "property" })))).toEqual([...REAL]);
    expect(await guideCover(await open(redRising({ marked: "meta" })))).toBeNull();
    expect(await coverOf(await open(redRising({ marked: "meta" })))).toEqual([...REAL]);
  });

  it("is found on a cover page drawn as SVG, or one that isn't quite XML", async () => {
    const svg = `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><body><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 600 800"><image width="600" height="800" xlink:href="../Images/cover.jpg"/></svg></body></html>`;
    expect(await coverOf(await open(redRising({ coverPage: svg })))).toEqual([...REAL]);
    const sloppy = `<html><body><p>Cover<br><img src="../Images/cover.jpg"></body></html>`;
    expect(await coverOf(await open(redRising({ coverPage: sloppy })))).toEqual([...REAL]);
  });

  it("is left to foliate-js when there's no guide, or its cover page shows no picture", async () => {
    expect(await guideCover(await open(redRising({ guide: "" })))).toBeNull();
    expect(await guideCover(await open(redRising({ coverPage: `<html xmlns="http://www.w3.org/1999/xhtml"><body><p>Cover</p></body></html>` })))).toBeNull();
  });
});
