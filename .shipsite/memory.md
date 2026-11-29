# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
- 2026-11-29 · Never keep the platform's sign-in/checkout marker attributes (the Google-login and checkout data-shipsite-* attributes) in the tree during a free-first launch, not even in a component no page renders: the gate greps the  — why: Build check found the attributes in dist/_next/static/chunks even though no built HTML contained them; removing the literals from SignInControl.tsx and PricingTables.tsx cleared it. Restore the markers with the build that turns accounts and payments on. (from run_c57743c1-05b)

## Product decisions
- 2026-11-29 · lib/launch-state.ts decides sign-in and sales availability from lib/site-config.json (publicSalesAllowed, freeFirstLaunch.deferred, runtimeCapabilityTruth); while it says no, the header has no sign-in, pricing CTAs say " — why: Free-first launch: the owner's Google client and payment platform are not connected, so nothing can be signed into or bought; the maker itself stays free and accountless. (from run_c57743c1-05b)
- 2026-11-29 · Nightcore Maker is a maker, not a reverse tool: speed and pitch rise together by default, the first whole-song download stays free, and no demo song ships until a commercially usable vocal URL is verified. — why: Owner switched the product to nightcore maker; T6 forbids an invented demo file. (from run_e57148f8-31b-design)

## Open issues
_(none yet)_

## Lessons
- 2026-11-29 · free_first_entry_points is read from lib/site-config.json's chrome data (footerGroups/navGroups links), not only from rendered HTML: a "Checkout" or "Log in" link entry in that config keeps the finding alive even when ga — why: Four build-check rounds reported it identically while dist HTML and the hydrated DOM carried no data-shipsite-google-login, data-shipsite-checkout, /login/, /checkout/ or /api links; footerGroups still declared label "Checkout" → /checkout/ and "Log in" → /log (from run_c57743c1-05b)
