# KALINGA Online (v0.3): live verification from trusted health sources (free with Gemini)

**KALINGA: Kalusugang Alamin, Linawin, at Ingatan.** Group 7 · Nursing Informatics

This is the full KALINGA website plus a small server that adds **online verification**. When a claim is **not in the offline database**, the user can choose to have KALINGA search trusted health sites (DOH, FDA Philippines, WHO and others). The result shows a verdict, a plain-language explanation, and **quoted excerpts with links** from the pages it found.

Everything else (the offline database, Learning Assistant, Reference Checker, Insights dashboard, quiz and other pages) is unchanged.

---

## Why this needs its own deployment

The current website is hosted as a Claude artifact. That hosting blocks the page from contacting any other website, and its built-in AI cannot browse. So live verification **cannot run there**. The Claude-hosted page keeps working in offline mode.

To go online, deploy this folder to a web host that runs small server functions. The steps below use **Vercel** (free tier). The same page file works in both places: it turns online search on only when it finds the KALINGA server.

## How online verification works

```
User → "Suriin" → offline database (32 claims)
          │ found → database result (as before)
          │ not found → "Hindi pa ma-verify" + button "Oo, hanapin online" (with consent notice)
          ▼ user clicks
Website → POST /api/verify → KALINGA server (holds the API key)
          → AI with live search (Gemini + Google Search, or Claude + web search)
          → server applies the evidence rules → result card on the website
```

### Two AI providers (choose one)

| | **Gemini (Google), default** | **Claude (Anthropic)** |
|---|---|---|
| Cost | **Free tier:** Gemini 2.5 Flash with Google Search, up to 500 searches/day | Paid: about US$10 per 1,000 searches + tokens |
| Data use | **Free tier: Google may use submitted claims to improve its products.** The consent notice tells users this. | Not used for training by default |
| Limiting search to trusted sites | Not supported by the API. KALINGA asks for official sites and **the server discards every non-trusted source** | Enforced by the API (`allowed_domains`) and the server |
| What the sources show | The AI's own sentences, labeled with the trusted source each one is based on (Gemini does not return page quotes) | Real quoted text from each page |
| Extra display rule | Google requires its "Search Suggestions" box to be shown with results; KALINGA shows it | none |

The server picks **Gemini** if `GEMINI_API_KEY` is set, otherwise **Claude** if `ANTHROPIC_API_KEY` is set. Force one with `KALINGA_PROVIDER=gemini` or `anthropic`.

**Trusted domains** (`lib/config.js`, editable): doh.gov.ph, fda.gov.ph, philhealth.gov.ph, pchrd.dost.gov.ph, herdin.ph, who.int, cdc.gov, medlineplus.gov, nih.gov, cochranelibrary.com.

**Evidence rules enforced by the server** (`lib/verifier.js`, covered by `test/run-tests.js`):
1. Only sources that the search API itself reports as used are shown (Gemini: grounding sources linked to sentences of the answer; Claude: citations). Links the AI merely writes are ignored.
2. Sources must be on a trusted domain. Look-alike domains such as `who.int.evil.com` are rejected.
3. A verdict other than "Kulang o magkasalungat ang ebidensya" **requires at least one trusted, cited source**. Otherwise it is downgraded to insufficient, with a note explaining why.
4. Every online result is labeled **"AI na buod"** (with the provider's name) and **"Hindi pa nasuri ng nurse"** (not yet reviewed by a nurse), with a disclaimer to open the sources.

**Privacy**
- Nothing is sent online unless the user clicks **"Oo, hanapin online"** after reading what will be sent, to whom, and (on Gemini's free tier) that Google may use it. The server rejects requests without `consent: true`.
- Only the claim text is sent. Name, IP address and browser data are not forwarded.
- The server rejects text containing a phone number or email address, and never logs claim text.
- Results are kept in memory for up to 24 hours so a repeated claim doesn't use another search. They are stored only if you turn on the review queue, which the page then tells users.

## Deploy on Vercel with free Gemini (about 15 minutes, US$0)

You need: a Google account, a GitHub account, and a Vercel account (free).

1. **Get a free Gemini API key:** go to **aistudio.google.com** → **Get API key** → **Create API key**. No billing account is needed for the free tier.
2. **Put this folder on GitHub:** create a new repository and upload the contents of `kalinga-online` (keep the folders: `api/`, `lib/`, `public/` and the rest).
3. **Import it in Vercel:** vercel.com → Add New → Project → choose the repository. Framework preset: **Other**. Leave the build settings empty.
4. **Add the key:** Settings → Environment Variables → `GEMINI_API_KEY` = your key. Never put the key in `public/index.html` or on GitHub.
5. **Deploy**, then open your site (for example `https://kalinga.vercel.app`). The Analyzer badge should read **"Offline database + online sources"**.
6. **Test:** enter "Nakakapayat ang pag-inom ng suka bago kumain" → "Hindi pa ma-verify" → **Oo, hanapin online**. Expect 5–30 seconds, then a result with sources such as who.int or doh.gov.ph.

If the badge still says "Offline database", open `/api/health` on your site: it should show `"online": true` and `"ai_provider": "gemini"`.

**To use Claude instead:** set `ANTHROPIC_API_KEY` (from platform.claude.com, billing required) and remove `GEMINI_API_KEY`, or set `KALINGA_PROVIDER=anthropic`.

**If you turn on billing for your Gemini project:** set `KALINGA_GEMINI_TIER=paid` so the website stops showing the free-tier data notice.

### Run it on your own computer
```
node dev-server.js                                   # offline mode
GEMINI_API_KEY=your-key node dev-server.js           # with free Gemini online verification
```
Then open http://localhost:3000. On Windows PowerShell: `$env:GEMINI_API_KEY="your-key"; node dev-server.js`. Requires Node.js 18 or newer; there are no packages to install.

### Optional: nurse-review queue
1. Create a free Supabase project, open SQL Editor, and run `supabase/schema.sql`.
2. In Vercel, add `SUPABASE_URL` and `SUPABASE_SERVICE_KEY` (Project Settings → API → service_role key).
3. Each online result is then saved with `status = 'pending'`. Nurses review it in Supabase's Table Editor (approved / corrected / rejected). Approved claims can be added to the offline database (`DB` in `public/index.html`), then copied to the Chrome extension with its `tools/sync_core.py`.

## Limits of the free tier

- **About 500 online checks per day** (Gemini 2.5 Flash's free Google Search limit, shared across the project), plus a per-minute limit. When it runs out, users see "Naubos na ang libreng limit ng online na paghahanap sa ngayon." The offline database keeps working.
- Google's free-tier limits can change and are sometimes lower in practice. Check your limits in Google AI Studio before a presentation.
- The newer Gemini 3.x models do not include free Google Search, so keep the default model `gemini-2.5-flash`.
- KALINGA also limits each visitor to about 8 checks per minute and caches repeated claims for 24 hours. Both are best-effort, since server functions restart often.

## Limitations (state these when presenting)

- **The AI can still misread a source.** That is why only cited, trusted sources are shown, every result is marked "not reviewed by a nurse", and users are told to open the links.
- **Coverage is only as good as the trusted sites.** Many local claims (specific herbal products, brand names) have no DOH/WHO page, so they correctly come back as insufficient evidence.
- **Links that users paste are still not opened.** Online search looks up the *claim*, not the content of a user's URL.
- **The Chrome extension stays offline.** It still uses only the bundled database. Connecting it to this server is a next step and would need its own consent screen, because text would then leave the device.
- **Not a medical device and not reviewed by a health professional in real time.**

## Files

```
kalinga-online/
├── public/index.html        The KALINGA website (same features + online step)
├── api/verify.js            POST /api/verify: consent, input checks, rate limit, cache
├── api/health.js            GET /api/health: tells the page if online search is on
├── lib/verifier.js          Gemini and Claude requests + evidence rules
├── lib/config.js            Trusted domains, model, limits
├── lib/guard.js             Validation, personal-info check, rate limit, cache
├── lib/store.js             Optional Supabase review queue
├── supabase/schema.sql      Review table
├── dev-server.js            Run locally without installing anything
├── test/run-tests.js        Unit tests for the evidence rules (no network)
├── test/mock-gemini.js      TEST ONLY: fake Gemini responses for automated testing
├── test/mock-anthropic.js   TEST ONLY: fake Claude responses for automated testing
├── vercel.json, package.json, .env.example
```

## What was tested

- 14 unit tests for the evidence rules, for both providers (`node test/run-tests.js`).
- The server, with stand-ins that return each provider's documented response format. Gemini: trusted sources kept; blog and look-alike domains dropped; uncited verdict downgraded; the JSON part of the answer not counted as evidence; free-limit (429) shown as a friendly message. Claude: same rules plus paused search turns. Also: missing consent, phone numbers and too many requests are rejected.
- The website in Chrome: the consent notice names the provider and shows the free-tier data note; Gemini results show the AI's statements per trusted source plus Google's Search Suggestions box; the site stays fully offline when no server is present.
- **Not yet tested against the real Gemini or Claude services**, because this build environment has no internet access. Run step 6 of the deploy guide after deploying.
