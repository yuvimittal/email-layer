# tone-reply-agent

A small email agent. It uses **Playwright** to drive a real Chromium logged into
Gmail, scrapes the latest email, and asks **Gemini** (`gemini-2.5-flash`, free
tier) to draft a reply that **matches the tone** of the email — then drops that
draft into the Gmail reply box for you to review.

The tone-matching behavior lives in a **skill file**:
[`skills/tone-match-reply/SKILL.md`](skills/tone-match-reply/SKILL.md). Edit that
file to change how replies are written — no code changes needed.

## How it works

```
Gmail (Playwright)  →  scrape latest email  →  Gemini + SKILL.md  →  draft reply  →  back into Gmail
```

- `src/gmail.js` — Playwright: persistent login, open latest email, fill the reply box.
- `src/ai.js` — Google GenAI SDK: loads the skill as the system instruction, drafts the reply.
- `src/index.js` — ties it together.

## Setup

```bash
cd ~/tone-reply-agent
npm install
npx playwright install chromium   # one-time browser download
cp .env.example .env              # then paste your free GEMINI_API_KEY
```

Get a **free** Gemini API key at https://aistudio.google.com/apikey (sign in
with a Google account → "Create API key"). No billing required.

## Run

```bash
npm run reply          # newest UNREAD email → draft a tone-matched reply (does NOT send)
npm run reply:all      # newest email even if already read
npm run reply:send     # actually send the reply (use with care)
npm run watch          # keep running; check for new mail every 60s and auto-DRAFT replies
```

### Watch mode (`npm run watch`)

Runs continuously and polls your inbox every 60 seconds. For each new unread
email it drafts a tone-matched reply and **saves it to your Gmail Drafts folder
— it never sends.** Your Drafts folder becomes the approval queue: open Gmail,
review each draft on your own time, and hit Send when you're happy.

Opening an email marks it read, so each email is handled exactly once. Keep the
terminal (and your Mac) running; press `Ctrl+C` to stop.

**First run:** a Chromium window opens — sign in to Gmail once. Your session is
saved to `~/.tone-reply-agent/chrome-profile`, so later runs skip the login.

By default the agent **only drafts** — it never sends. The draft is placed in
Gmail's reply box and the window stays open ~30s for you to review, edit, and send.

## Notes & limitations

- This is a basic demo. Gmail's web DOM changes often; the CSS selectors in
  `src/gmail.js` (`tr.zA`, `div.a3s`, `h2.hP`, …) may need updating if Gmail
  shifts its markup.
- Gemini won't invent facts — if it needs info it doesn't have, it leaves a
  `[bracketed placeholder]` for you to fill in.
- The free Gemini tier has rate limits (plenty for personal use). If you hit
  them, wait a minute or switch `MODEL` in `src/ai.js` to `gemini-2.0-flash`.

## Customize the tone

Open `skills/tone-match-reply/SKILL.md` and adjust the rules — e.g. "always sign
off as Yuvi", "never use emoji", "keep replies under 3 sentences". The change
takes effect on the next run.
