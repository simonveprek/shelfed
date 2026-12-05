import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { looksScrambled } from "../src/shared/locked";
import { xmlSafe } from "../src/shared/xml-safe";

/*
 * Telling the words of a book from what a locked Kindle file turns into when
 * read without its key, as Shelfed 0.2.0 made EPUBs of before it checked (#7).
 */

const repeat = (text: string) => Array.from({ length: 12 }, () => text).join(" ");

const REAL: Record<string, string> = {
  English: repeat("The tide came in slowly over the flats, and the gulls rose and settled again as if the whole shore were breathing. \"Who's there?\" she asked — nobody answered (not yet)."),
  Czech: repeat("Příliš žluťoučký kůň úpěl ďábelské ódy. Vítr foukal přes pole a v dálce štěkal pes; nikdo však nepřišel."),
  Russian: repeat("Все счастливые семьи похожи друг на друга, каждая несчастливая семья несчастлива по-своему."),
  Japanese: repeat("吾輩は猫である。名前はまだ無い。どこで生れたかとんと見当がつかぬ。何でも薄暗いじめじめした所でニャーニャー泣いていた事だけは記憶している。"),
  Chinese: repeat("天下皆知美之为美，斯恶已。皆知善之为善，斯不善已。故有无相生，难易相成，长短相形，高下相倾。"),
  Thai: repeat("ภาษาไทยเป็นภาษาที่มีระดับเสียงของคำแน่นอนหรือวรรณยุกต์เช่นเดียวกับภาษาจีน"),
  Numbers: repeat("Chapter 12, page 340: in 1987 the price was $4.50 (about £3), and 25% of 2,000 people agreed."),
};

describe("a book's text", () => {
  for (const [language, text] of Object.entries(REAL)) {
    it(`in ${language} is taken as words`, () => expect(looksScrambled(text)).toBe(false));
  }

  it("too short to tell is never called scrambled", () => {
    expect(looksScrambled("�\u0001\u0002 ¤¥§")).toBe(false);
  });
});

describe("a locked file read without its key", () => {
  const noise = randomBytes(20_000);
  for (const encoding of ["utf-8", "windows-1252", "latin1"]) {
    it(`is scrambled, read as ${encoding}`, () => {
      expect(looksScrambled(new TextDecoder(encoding).decode(noise))).toBe(true);
    });
    it(`is still scrambled, read as ${encoding}, with the characters XML forbids taken out`, () => {
      expect(looksScrambled(xmlSafe(new TextDecoder(encoding).decode(noise)))).toBe(true);
    });
  }
});
