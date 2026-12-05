Shelfed is a quiet home for your books, on Mac and Windows. Free and open source.

## New in 0.4.1

- **CrossPoint readers found on a Mac.** macOS now asks whether Shelfed may use your local network, the first time it looks. Allow it, and your reader shows up. If none is found, Settings says where to look and opens the Local Network page.
- **Hardcover's progress comes back.** How far you are in a book, read on a reader that syncs to Hardcover, now shows in Shelfed too. A book matched for the first time takes whichever side is further on, so Hardcover never gets page 0 over a book you're halfway through.
- **No more scrambled EPUBs of locked books.** Shelfed 0.2.0 made EPUBs from Kindle books with DRM before it checked, and their words are scrambled. Shelfed now finds them, never sends or opens them, and offers to take them out.
- **The right cover.** A book that doesn't mark its cover gets the one its own cover page shows, not an ad for the next book at the back.

## In 0.4.0

- **Newer Kindles by cable.** The 2024 Paperwhite, the Colorsoft and the 2024 Kindle connect the way phones do, not as a drive. Shelfed now talks to them itself, with nothing else to install: drag a book onto one to copy it, see what's on it, bring its books over, and take the finished ones off. Tried on a real Paperwhite on a Mac; on Windows it's new, so please open an issue if yours doesn't connect.
- **Look up a word while reading.** Select a word and choose Look up: what it means, from Wiktionary, and for a name or a place, what Wikipedia says, in the book's language. Only the word goes online, and only when you ask.
- **Kobo and PocketBook.** Plug one in and Shelfed knows it: it shows in the side panel with what's on it, and the books of yours on it get a badge and a place of their own. Drag a book onto it to copy it across as an EPUB, bring its books into your library, and take the finished ones off.
- **Your own catalogues.** Add any OPDS catalogue next to the free classics: a Calibre content server at home, a library's, or one a reading app told you about. Browse its shelves, search it, and add a book in one click. Shelfed only ever follows the catalogue's own links.
- **CrossPoint readers over Wi-Fi.** Turn on looking for them in Settings, open File Transfer on your Xteink, and it shows up like any other e-reader: drop a book on it to send it as an EPUB, see which of yours are on it, bring its books and highlights over, and take finished ones off.
- **Hardcover, kept in step.** Connect your own Hardcover account in Settings and what you're reading, what you've finished, your ratings and how far in you are stay the same in both places. It goes through Hardcover's own page, so Shelfed never sees your password, and it's off until you connect.

## Since 0.2.0

- **Signed and notarized on Mac.** A Mac opens Shelfed like any other app from the internet: no Open Anyway in Privacy & Security, and no Terminal.
- **Menus show in full.** The book panel's More menu, and the Collection and Mark menus for several books, are no longer cut off by the panel.
- **Kindle books with DRM say they're locked**, instead of being made into a scrambled EPUB.
- **EPUBs strict readers open.** Files Shelfed makes leave out characters XML doesn't allow.

## What's in it

- **Your library as plain files.** One folder per author in `Documents/Shelf Library`, readable with or without Shelfed. Covers, a list, shelves, or a 3D bookcase in paper, oak, walnut or slate.
- **A reader for every format.** EPUB, MOBI, AZW3, FB2, comics, PDF, Word, Markdown, HTML and text, with highlights, notes, bookmarks and search. It opens every book where you stopped, reads aloud in your system's voices, and gathers what you mark into a commonplace book.
- **Your Kindle, by name.** Plug one in and Shelfed recognises the model, from the Kindle 2 to the Colorsoft and Scribe, and shows it in 3D. Drag a book onto it to copy it across by cable, even to the newest ones, or send it by email from your own mail account. Books already on it get a badge, and a list of their own, and the ones you've finished can come off it in one go.
- **Kobo and PocketBook too.** Recognised when plugged in, sent books by dragging, as EPUBs they read as they are.
- **Converting, built in.** EPUB, AZW3 for Kindle, PDF, Word, FB2, plain text and web pages, with nothing else to install. A PDF becomes a real EPUB, with its chapters, headings and pictures, and you can look it over first.
- **Finding books.** An empty library starts with eight classics in one click. Thousands more free classics from Standard Ebooks and Project Gutenberg, any OPDS catalogue you add, such as your Calibre server, suggestions worked out from what you own, and details from Open Library and Google Books.
- **Coming from Calibre.** Shelfed finds your Calibre library by itself and offers to bring it over: every book once, with its formats, cover, series and tags.
- **Books you download come in by themselves.** A new EPUB, MOBI, AZW3, FB2 or comic in your Downloads folder joins the library while Shelfed is open.
- **In English and Czech.** Shelfed speaks your system's language, or the one you choose in Settings.
- **Yours.** Light and dark, eight app icons, a spine colour and a ribbon for every book. No account and no tracking.

## Download

| | |
| --- | --- |
| Mac with Apple silicon (M1 and later) | `Shelfed-0.4.1-mac-arm64.dmg` |
| Mac with Intel | `Shelfed-0.4.1-mac-x64.dmg` |
| Windows, ARM PCs too | `Shelfed-0.4.1-win-x64.exe` |

## Opening it the first time

- **Mac:** Shelfed is signed and notarized by Apple, so it opens like any other app from the internet: no trip to Privacy & Security, no Terminal.
- **Windows:** it isn't signed yet, so if SmartScreen appears, choose **More info**, then **Run anyway**.

## Good to know

What's coming next is in the [roadmap](https://github.com/simonveprek/shelfed/blob/main/ROADMAP.md).

- **Kindles from 2024 on** (the 2024 Paperwhite, Colorsoft and Kindle) connect the way phones do, not as a drive. Shelfed reaches them by cable by itself. Only one app can have one open at a time, so quit Calibre, OpenMTP or Amazon's USB File Manager first.
- **CrossPoint readers** are found while their File Transfer screen is open, on the same network as your computer. If yours doesn't show up, type the address its screen shows in Settings, Kindle.
- **Hardcover** keeps pages read, not your place in a book, so a book still opens where you stopped in Shelfed.
- **Books with DRM**, as most bought from Amazon are, won't open. Shelfed doesn't remove DRM.
- **Coming from Calibre:** drop its library folder on Shelfed. Each book comes in once, with all its formats, its cover, and the title, authors, series, tags and rating you gave it in Calibre, even one Calibre kept twice in two formats. A series written into a title, like “The King of the West (Path of the Ranger Book 7)”, becomes the book's series. Calibre's custom columns don't come across.
- **Kindle files made by Shelfed** (AZW3): if one doesn't look right on your Kindle, please open an issue.
- **Updates:** on Windows, new versions download and install on restart. On a Mac, Shelfed tells you when one is out and links to it.
