import "dotenv/config";
import { openGmail, openLatestEmail, putReplyInComposer } from "./gmail.js";
import { draftReply } from "./ai.js";

const args = new Set(process.argv.slice(2));
const SEND = args.has("--send"); // default: draft only, never auto-send
const ALL = args.has("--all"); // include read emails, not just unread
const HEADLESS = args.has("--headless");

async function main() {
  if (!process.env.GEMINI_API_KEY) {
    console.error("❌ GEMINI_API_KEY is not set. Copy .env.example to .env and add your free key from https://aistudio.google.com/apikey");
    process.exit(1);
  }

  console.log("🌐 Opening Gmail…");
  const { context, page } = await openGmail({ headless: HEADLESS });

  try {
    console.log("📥 Finding the latest email…");
    const email = await openLatestEmail(page, { unreadOnly: !ALL });
    if (!email) {
      console.log("Inbox is empty. Nothing to reply to.");
      return;
    }

    console.log(`\n  From:    ${email.from}`);
    console.log(`  Subject: ${email.subject}`);
    console.log(`  Preview: ${email.body.slice(0, 120).replace(/\s+/g, " ")}…\n`);

    console.log("🤖 Asking Claude to match the tone and draft a reply…");
    const { tone, reply } = await draftReply(email);

    console.log(`\n🎯 Detected tone: ${tone}`);
    console.log("\n--- DRAFTED REPLY ---\n");
    console.log(reply);
    console.log("\n---------------------\n");

    console.log("✍️  Placing the reply into Gmail…");
    await putReplyInComposer(page, reply, { send: SEND });

    if (!SEND) {
      // Keep the window open a moment so you can see the draft.
      console.log("\nLeaving the browser open for 30s so you can review/edit/send.");
      await page.waitForTimeout(30000);
    }
  } finally {
    await context.close();
  }
}

main().catch((err) => {
  console.error("\n💥 Error:", err.message);
  process.exit(1);
});
