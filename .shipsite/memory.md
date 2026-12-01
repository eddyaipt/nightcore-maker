# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
- 2026-11-29 · Never state monthly song quotas (30 / 60 / 200): the pricing contract has none. The free lane is one song at a time, no saved setups, no treble lift; payment starts only for a saved setup, a treble lift or a second song. — why: Tester/QA found /pricing/ and /checkout/ inventing "Songs a month 30 60 200", which contradicts mon-accept-3 and D23 (D06 facts). (from run_c57743c1-05b-infra-qa)
- 2026-11-29 · Never keep the platform's sign-in/checkout marker attributes (the Google-login and checkout data-shipsite-* attributes) in the tree during a free-first launch, not even in a component no page renders: the gate greps the  — why: Build check found the attributes in dist/_next/static/chunks even though no built HTML contained them; removing the literals from SignInControl.tsx and PricingTables.tsx cleared it. Restore the markers with the build that turns accounts and payments on. (from run_c57743c1-05b)

## Product decisions
- 2026-11-30 · Maker chose build: Two fixes on the built site, nothing else re-architected. (1) /login/ must carry no path into sign-in or payment while the site launches free first. Remove ever — why: Both blockers are defects in the built pages, not plan or design faults. (a) The free-first launch is already the decided plan (memory m109rc, m1r95k): while lib/launch-state.ts says sign-in is off, no page may link into /api/auth/google/st (from run_8356aa98-56a-infra-qa)
- 2026-11-30 · The tool ships one real example song: a public-domain/CC0/CC BY recording bundled under public/, clickable control marked data-shipsite-example with a visible licence credit marked data-shipsite-example-credit, loading l — why: Frozen done criterion D16 and teardown T6 ("one real CC-licensed song with a clear vocal, credited, as Try a demo") require it, the PRD's deferral only waited for a verified licence, and QA blocked the launch on the missing markers; the example also answers pr (from run_8356aa98-56a-infra-qa)
- 2026-11-29 · /login/ cannot carry a Google sign-in control until the owner adds GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, and the free-first launch forbids the sign-in/checkout marker attributes in the tree meanwhile; /account/ is n — why: QA D04/D02 findings: the /login/ blocker is the owner's key (step S1) and no stage can clear it, while the /account/ prose page was a build defect that only needs the existing plan route. (from run_c57743c1-05b-infra-qa)
- 2026-11-29 · Studio's "Process up to 20 songs in one batch" is a real entitlement the tool must implement (multi-file input, per-song render and download, Studio-only, second song opens the Studio upgrade); never delete it from prici — why: QA D12 blocked: the pricing contract's value metric is "songs in one batch" and PRD P6/T7 sell it, but the build shipped a single-file input, so the plan is right and the build was short. (from run_c57743c1-05b-infra-qa)
- 2026-11-29 · lib/launch-state.ts decides sign-in and sales availability from lib/site-config.json (publicSalesAllowed, freeFirstLaunch.deferred, runtimeCapabilityTruth); while it says no, the header has no sign-in, pricing CTAs say " — why: Free-first launch: the owner's Google client and payment platform are not connected, so nothing can be signed into or bought; the maker itself stays free and accountless. (from run_c57743c1-05b)
- 2026-11-29 · Nightcore Maker is a maker, not a reverse tool: speed and pitch rise together by default, the first whole-song download stays free, and no demo song ships until a commercially usable vocal URL is verified. — why: Owner switched the product to nightcore maker; T6 forbids an invented demo file. (from run_e57148f8-31b-design)

## Open issues
- 2026-11-30 · The refund document has two live routes, /refund/ and /refunds/, over one approved copy (lib/site-config.json), because the plan's SEO contract names a refunds trust page while the copy contract lists "/refund/"; that is — why: Verified: copy-freeze.md carries "path":"/refund/", site-config.json maps both routes to contentKey "refund" with the same title, and /refunds/ answers 200 with canonical /refunds/ on the dev Worker. Only a route-table change (approved copy) or a plan correcti (from run_9f529149-325)
- 2026-11-29 · The Content-Security-Policy must allow the brand fonts (fonts.googleapis.com in style-src, fonts.gstatic.com in font-src); a policy that blocks them makes every page render in fallback system fonts. — why: The tester logged blocked font requests and ERR_FAILED for Outfit and Figtree on all nine pages opened. (from run_c57743c1-05b-infra-qa)

## Lessons
- 2026-11-29 · free_first_entry_points is read from lib/site-config.json's chrome data (footerGroups/navGroups links), not only from rendered HTML: a "Checkout" or "Log in" link entry in that config keeps the finding alive even when ga — why: Four build-check rounds reported it identically while dist HTML and the hydrated DOM carried no data-shipsite-google-login, data-shipsite-checkout, /login/, /checkout/ or /api links; footerGroups still declared label "Checkout" → /checkout/ and "Log in" → /log (from run_c57743c1-05b)
