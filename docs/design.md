# Design notes

Why ossia works the way it does, for contributors and the curious.

**Variants are files, and the original name is generated.** Imports don't change, both variants are type checked, and finishing a test leaves ordinary code. Generated files are committed, so builds and editors need nothing special. The header has a checksum, so ossia can tell when someone has edited one and won't overwrite their work.

**The proxy decides who someone is, and everything else recomputes the variant.** It passes a hashed ID to the page in a request header, replacing anything the client sent. The variant is a hash of the test, its version and that ID, so nothing has to be looked up or signed. If the browser claims a variant, it is ignored.

**The browser reports what was seen.** Counting on the server would include prefetched pages that nobody opened. The report is sent when the component mounts in a live page.

**Goals are only kept for people in a test.** Anything else would be personal data with no use. Leaving a page is saved with the name of the test on that page, so that one test's result can't leak into another's.

**Tests have a fixed length.** Checking repeatedly and stopping at a good moment produces false winners. A fixed end keeps the statistics simple and honest. The suggestion waits for it.

**Results are plain proportions.** The interval is Newcombe's, which behaves well with small numbers. Odds and expected loss come from Beta distributions with a uniform prior, calculated exactly, so they are the same every time.

**Individual rows are temporary.** `prune` writes daily totals to `ossia_tests.results` and then deletes the rows, a few at a time so that nothing else waits. Totals are saved first, so a crash can't lose them.

**ossia uses your database client, or its own user.** Your client is quickest to set up, and your migrations stay in charge of your schema. With its own user, ossia can't reach your data, and nothing else uses the schema, so it can create the tables itself.

**Anyone can preview a variant.** Half of all visitors see each one, so `?ossia=B` reveals nothing new. It isn't called `?variant`, because shops often use that for products.

**There are no dependencies.** The only third-party code is a parser, bundled into the command line tool and the Next.js plugin. None of it reaches your server bundle or the browser.
