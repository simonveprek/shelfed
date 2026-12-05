/*
 * Which picture is an EPUB's cover when the book doesn't mark one. foliate-js
 * then takes the first picture with "cover" in its name, but publishers put
 * ads for their other books at the back, named like "bkcover.jpg", so a book
 * could come in wearing the next one's cover. Its guide's cover page shows
 * the real one, so that's looked at first.
 */

type Item = { href: string; id?: string; mediaType: string; properties?: string[] };

/** What Shelfed uses of a book foliate-js opened as an EPUB. */
export type OpenEpub = {
  resources?: {
    opf?: Document;
    manifest: Item[];
    guide?: Array<{ type: string[]; href: string | null }>;
    getItemByHref: (href: string) => Item | undefined;
    getItemByID: (id: string) => Item | undefined;
    getItemByProperty: (property: string) => Item | undefined;
  };
  loadText?: (href: string) => Promise<string>;
  loadBlob?: (href: string) => Promise<Blob | ArrayBuffer>;
};

const isImage = (item?: Item): item is Item => Boolean(item?.mediaType?.startsWith("image/"));

/** A path inside the book, from a link on one of its pages. */
function resolve(link: string, page: string) {
  try {
    return decodeURIComponent(new URL(link, `https://book.invalid/${page}`).pathname.slice(1));
  } catch {
    return null;
  }
}

/** The first picture on a page of XHTML: an img, or an SVG image. */
function firstPicture(text: string) {
  let doc = new DOMParser().parseFromString(text, "application/xhtml+xml");
  // Pages that aren't quite XML still show in a browser, so they're read the way it would.
  if (doc.getElementsByTagName("parsererror").length) doc = new DOMParser().parseFromString(text, "text/html");
  const img = doc.getElementsByTagName("img")[0];
  if (img?.getAttribute("src")) return img.getAttribute("src");
  const image = doc.getElementsByTagName("image")[0];
  return image?.getAttributeNS("http://www.w3.org/1999/xlink", "href") || image?.getAttribute("xlink:href") || image?.getAttribute("href") || null;
}

/**
 * The cover the guide points to, when nothing in the book is marked as the
 * cover. Null leaves it to foliate-js: a book that marks its cover, has no
 * guide cover, or whose cover page shows no picture.
 */
export async function guideCover(book: OpenEpub): Promise<Blob | null> {
  const res = book.resources;
  if (!res || !book.loadText || !book.loadBlob) return null;
  if (isImage(res.getItemByProperty("cover-image"))) return null;
  const meta = res.opf ? [...res.opf.getElementsByTagName("meta")].find((m) => m.getAttribute("name") === "cover")?.getAttribute("content") : null;
  if (meta && isImage(res.getItemByID(meta))) return null;

  const ref = res.guide?.find((r) => r.type.includes("cover") && r.href);
  const page = ref?.href?.split("#")[0];
  if (!page) return null;
  let picture = res.getItemByHref(page);
  if (!isImage(picture)) {
    const text = await book.loadText(page).catch(() => null);
    const link = text ? firstPicture(text) : null;
    const path = link ? resolve(link, page) : null;
    picture = path ? res.getItemByHref(path) : undefined;
  }
  if (!isImage(picture)) return null;
  const data = await book.loadBlob(picture.href);
  return data instanceof Blob ? data : new Blob([data], { type: picture.mediaType });
}
