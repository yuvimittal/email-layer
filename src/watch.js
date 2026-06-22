import "dotenv/config";
import { openGmail, openLatestEmail, putReplyInComposer } from "./gmail.js";
import { draftReply } from "./ai.js";

const INTERVAL_MS = 60_000; // check every 60 seconds
const MAX_PER_CYCLE = 5; // safety cap: most emails handled per check
const INBOX_URL = "https://mail.google.com/mail/u/0/#inbox";

const args = new Set(process.argv.slice(2));
const HEADLESS = args.has("--headless");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function reloadInbox(page) {
  await page.goto(INBOX_URL, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle").catch(() => {});
}

/**
 * Handle every currently-unread email: draft a tone-matched reply and leave it
 * as a Gmail draft. Opening an email marks it read, so each pass naturally moves
 * to the next unread one and never re-processes the same email.
 */
async function handleUnread(page) {
  let handled = 0;
  for (let i = 0; i < MAX_PER_CYCLE; i++) {
    // strict unread-only: no fallback to read emails, or we'd loop forever
    const email = await openLatestEmail(page, { unreadOnly: true, fallbackToRead: false });
    if (!email) break; // nothing (more) unread

    console.log(`\n  ✉️  New: "${email.subject}" from ${email.from}`);
    try {
      const { tone, reply } = await draftReply(email);
      console.log(`     tone: ${tone}`);
      await putReplyInComposer(page, reply, { send: false }); // drafts only
      handled++;
    } catch (err) {
      console.error(`     ⚠️  Skipped (error drafting/placing reply): ${err.message}`);
    }

    await reloadInbox(page); // refresh so the next unread is found cleanly
  }
  return handled;
}

async function main() {
  if (!process.env.GEMINI_API_KEY) {
    console.error("❌ GEMINI_API_KEY is not set. Copy .env.example to .env and add your free key from https://aistudio.google.com/apikey");
    process.exit(1);
  }

  console.log("🌐 Opening Gmail…");
  const { context, page } = await openGmail({ headless: HEADLESS });

  // Auto-accept any "leave page? unsaved changes" prompts so navigation never blocks.
  page.on("dialog", (d) => d.accept().catch(() => {}));

  // Clean shutdown on Ctrl+C.
  let stopping = false;
  process.on("SIGINT", async () => {
    if (stopping) return;
    stopping = true;
    console.log("\n👋 Stopping watch mode…");
    await context.close().catch(() => {});
    process.exit(0);
  });

  console.log(`👀 Watch mode on. Checking for new unread mail every ${INTERVAL_MS / 1000}s.`);
  console.log("   Replies are saved as DRAFTS only — review & send them yourself in Gmail.");
  console.log("   Press Ctrl+C to stop.\n");

  // Loop forever: check, draft, sleep, repeat.
  while (!stopping) {
    try {
      await reloadInbox(page);
      const n = await handleUnread(page);
      const stamp = new Date().toLocaleTimeString();
      console.log(n > 0 ? `[${stamp}] Drafted ${n} repl${n === 1 ? "y" : "ies"}.` : `[${stamp}] No new mail.`);
    } catch (err) {
      console.error(`[${new Date().toLocaleTimeString()}] Cycle error: ${err.message}`);
    }
    await sleep(INTERVAL_MS);
  }
}

main().catch((err) => {
  console.error("\n💥 Error:", err.message);
  process.exit(1);
});
