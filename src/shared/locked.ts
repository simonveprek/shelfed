/*
 * Whether a Kindle book is locked to the Kindle it was bought for. KFX and
 * Topaz only a Kindle reads at all; a MOBI or AZW3 says so in the PalmDOC
 * header at the start of its first record. Shelfed doesn't remove DRM, and
 * what a locked book holds is scrambled, so it says the book is locked
 * instead of showing that or making other formats from it.
 */

/** The files that are MOBI underneath, whatever they're called. */
export const MOBI = /\.(azw3?|mobi|prc|kf8)$/i;

/** Bytes from a file: up to length of them, from offset on, or fewer at its end. */
export type ReadAt = (offset: number, length: number) => Promise<Uint8Array>;

export async function isLockedFile(name: string, read: ReadAt): Promise<boolean> {
  if (/\.kfx$/i.test(name)) return true;
  if (!MOBI.test(name)) return false;
  try {
    const head = await read(0, 82);
    if (head.length < 82) return false;
    const text = (from: number, to: number) => String.fromCharCode(...head.subarray(from, to));
    if (text(0, 3) === "TPZ") return true;
    if (text(60, 68) !== "BOOKMOBI") return false;
    // The first record starts with the PalmDOC header; its seventh field is the encryption.
    const first = new DataView(head.buffer, head.byteOffset, head.length).getUint32(78);
    const doc = await read(first, 14);
    if (doc.length < 14) return false;
    return new DataView(doc.buffer, doc.byteOffset, doc.length).getUint16(12) !== 0;
  } catch {
    return false;
  }
}

/**
 * Whether a book's text is what a locked file turns into when it's read
 * without its key: bytes that were never words. Shelfed 0.2.0 made EPUBs like
 * that from locked Kindle books before it checked for DRM. Real text, in any
 * language, has few symbols or control characters, and words with spaces
 * between them, unless it's written in a script that doesn't use spaces.
 */
export function looksScrambled(text: string): boolean {
  const chars = [...text.slice(0, 40_000)];
  const visible = chars.filter((c) => !/\s/.test(c));
  if (visible.length < 300) return false;
  let odd = 0;
  let symbols = 0;
  let unspaced = 0;
  for (const c of visible) {
    if (/[\uFFFD\p{Cc}\p{Co}\p{Cn}\p{Cs}]/u.test(c)) odd++;
    else if (/[\p{P}\p{S}]/u.test(c)) symbols++;
    if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}\p{Script=Tibetan}]/u.test(c)) unspaced++;
  }
  const spaces = (chars.length - visible.length) / chars.length;
  return odd / visible.length > 0.05 || symbols / visible.length > 0.2 || (unspaced / visible.length < 0.3 && spaces < 0.03);
}
