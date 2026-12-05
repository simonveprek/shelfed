/*
 * What changed in each version, the newest first, as the site's changelog page
 * shows it. Add a release here when bumping the version: a test holds the two together.
 */

export type Release = {
  version: string;
  /** When it came out, as a date. */
  date: string;
  summary: string;
  changes: string[];
};

export const RELEASES_MADE: Release[] = [
  {
    version: "0.4.1",
    date: "2026-12-05",
    summary: "Fixes for four things people found in 0.4.0.",
    changes: [
      "A Mac now asks whether Shelfed may use the local network, so CrossPoint readers are found. When none is, Settings says where to look.",
      "Hardcover's progress comes back to Shelfed too, as from a reader that syncs there, and a book matched for the first time takes whichever side is further on.",
      "A locked Kindle book is never sent as an EPUB Shelfed 0.2.0 made from it, whose words are scrambled. Shelfed finds those files and offers to take them out.",
      "A book whose cover isn't marked gets the cover its own cover page shows, not an ad for another book at the back.",
    ],
  },
  {
    version: "0.4.0",
    date: "2026-11-28",
    summary: "Newer Kindles by cable, Kobo, PocketBook and CrossPoint readers, Hardcover kept in step, and words looked up.",
    changes: [
      "Kindles from 2024 on, like the Paperwhite and the Colorsoft, take books by cable too, with nothing else to install. They connect the way phones do, and Shelfed talks to them itself.",
      "Kobo and PocketBook e-readers are recognised when plugged in. Shelfed shows what's on them, copies books across as EPUBs, brings theirs into your library, and takes the finished ones off.",
      "Xteink readers running CrossPoint take books over Wi-Fi, found while their File Transfer screen is open, and show what's on them like any other e-reader.",
      "Connect your own Hardcover account, and what you're reading, what you've finished, your ratings and how far in you are stay in step both ways.",
      "Add any OPDS catalogue next to the free classics, such as a Calibre content server or a library's. Browse it, search it, and add a book in one click.",
      "Select a word while reading to look it up: what it means, from Wiktionary, and who or what a name is, from Wikipedia in the book's language.",
    ],
  },
  {
    version: "0.2.2",
    date: "2026-11-23",
    summary: "Signed and notarized on Mac, so it opens straight away.",
    changes: [
      "The Mac app is signed with a Developer ID and notarized by Apple, so a Mac opens it like any other app from the internet: no Open Anyway in Privacy & Security, and no Terminal for a \"damaged\" app.",
    ],
  },
  {
    version: "0.2.1",
    date: "2026-11-23",
    summary: "Fixes for three things people found in 0.2.0.",
    changes: [
      "The book panel's More menu, and the Collection and Mark menus for several books, show in full instead of being cut off by the panel. Every menu now opens above the page beside its button.",
      "A Kindle book with DRM is no longer made into a scrambled EPUB. Shelfed says it's locked when it's added, when you open it and when you try to convert it, and doesn't offer to convert it.",
      "EPUBs, Word and FB2 files Shelfed makes leave out characters XML doesn't allow, so strict readers like CrossPoint open them. A PDF's bookmark titles are cleaned like its text.",
    ],
  },
  {
    version: "0.2.0",
    date: "2026-11-05",
    summary: "A commonplace book, PDFs made into real EPUBs, and a bookcase that knows what you're reading.",
    changes: [
      "A PDF can become an EPUB that reads like a book: chapters from its bookmarks or headings, paragraphs joined back up, words broken over lines made whole, two columns read in order, pictures kept, and the running heads and page numbers left out. You look it over first, name the chapters and choose what to keep.",
      "Drag a box over the covers or down the list to select books, as on the desktop, with Cmd or Ctrl to add to what's selected.",
      "A commonplace book gathers every line you've marked, in every book. Search it, copy it out as Markdown, or open a book right where the line is.",
      "Finishing a book is a moment: Shelfed asks how you liked it, shows how long it took, and offers what's next, the next in its series first.",
      "What you're reading lies in a pile on top of the bookcase, a series stands together as a box set, and a shelf can run through its spines' colours.",
      "The 3D bookcase draws only what you can see, so a big library stays smooth.",
      "The reader's page follows the app's light or dark, unless you choose a paper yourself.",
      "Every screen got a polish: readable titles at any width, covers that keep one size, and books without a cover in their spine's colour.",
      "Settings links here, to what's new.",
    ],
  },
  {
    version: "0.1.3",
    date: "2026-10-30",
    summary: "See what a free book is before adding it.",
    changes: [
      "Click a book under You may also like, or on the Classics page, and a window shows its whole title, what it's about and where it comes from. You can add it from there.",
      "A suggestion that couldn't be found gets another try. If a free book shows up without its cover or Free button, opening it looks again.",
    ],
  },
  {
    version: "0.1.2",
    date: "2026-10-30",
    summary: "Bring books over from your Kindle.",
    changes: [
      "Plug in a Kindle and Shelfed shows the books on it that aren't in your library yet, and brings them over in one click. They're copied, so they stay on the Kindle too.",
      "Clearer email setup. Settings now says which services want an app password rather than the one you sign in with, and links to where you make one.",
      "The numbers in the side panel are for the shelf you're on, so On your Kindle counts the books on it, not your whole library.",
      "Library warnings are logged from the start, not only after the library is moved.",
    ],
  },
  {
    version: "0.1.1",
    date: "2026-10-29",
    summary: "The first release.",
    changes: [
      "Your library as plain files, one folder per author, readable with or without Shelfed.",
      "A reader for every common format, with highlights, notes, bookmarks and search, and reading aloud in your system's voices.",
      "Your Kindle, by name: recognised over USB, shown in 3D, and sent books by cable or email.",
      "Converting built in, with nothing else to install.",
      "Thousands of free classics, suggestions worked out on your computer, and details from Open Library and Google Books.",
      "Coming from Calibre: every book once, with its formats, cover, series and tags.",
      "In English and Czech, in light and dark, with no account and no tracking.",
    ],
  },
];
