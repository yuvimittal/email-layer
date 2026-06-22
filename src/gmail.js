import path from "node:path";
import os from "node:os";
import { chromium } from "playwright";

// Persistent profile so you log into Gmail ONCE; the session is reused after that.
const USER_DATA_DIR = path.join(os.homedir(), ".tone-reply-agent", "chrome-profile");

/**
 * Launch a real Chromium logged into Gmail. First run: a window opens and you
 * sign in manually. After that the cookies persist in USER_DATA_DIR.
 */
export async function openGmail({ headless = false } = {}) {
  const context = await chromium.launchPersistentContext(USER_DATA_DIR, {
    headless,
    viewport: { width: 1280, height: 900 },
    args: ["--disable-blink-features=AutomationControlled"],
  });
  const page = context.pages()[0] || (await context.newPage());
  await page.goto("https://mail.google.com/mail/u/0/#inbox", { waitUntil: "domcontentloaded" });

  // Wait for either the inbox or the login screen.
  await page.waitForLoadState("networkidle").catch(() => {});
  const loggedIn = await page.locator('table[role="grid"], tr.zA').first().isVisible().catch(() => false);
  if (!loggedIn) {
    console.log("\n👉 Please sign in to Gmail in the browser window. Waiting for your inbox…");
    await page.waitForSelector("tr.zA", { timeout: 0 }); // wait indefinitely for login
  }
  return { context, page };
}

/**
 * Open the newest inbox email (or the newest unread if `unreadOnly`) and scrape it.
 * @returns {Promise<{from: string, subject: string, body: string} | null>}
 */
export async function openLatestEmail(page, { unreadOnly = true, fallbackToRead = true } = {}) {
  const rowSelector = unreadOnly ? "tr.zA.zE" : "tr.zA"; // .zE = unread
  const row = page.locator(rowSelector).first();
  if ((await row.count()) === 0) {
    // fallbackToRead lets a one-off run reply to the newest READ email when the
    // inbox has nothing unread. Watch mode disables it so it never re-drafts the
    // same already-handled email forever.
    if (unreadOnly && fallbackToRead) {
      console.log("No unread emails — falling back to the newest email in the inbox.");
      return openLatestEmail(page, { unreadOnly: false });
    }
    return null;
  }

  await row.click();
  // Wait for the message body container to render.
  await page.waitForSelector("div.a3s", { timeout: 15000 });

  const subject = (await page.locator("h2.hP").first().textContent().catch(() => "")) || "";
  const from =
    (await page.locator("span.gD").first().getAttribute("email").catch(() => null)) ||
    (await page.locator("span.gD").first().textContent().catch(() => "")) ||
    "";
  // The visible message body (last .a3s = most recent message in the thread).
  const body = (await page.locator("div.a3s").last().innerText().catch(() => "")) || "";

  return { from: from.trim(), subject: subject.trim(), body: body.trim() };
}

/**
 * Open the reply box and type the draft into it. Does NOT send — leaves it as a
 * draft for you to review. Pass { send: true } only if you really want to send.
 */
export async function putReplyInComposer(page, replyText, { send = false } = {}) {
  // Click the "Reply" button at the bottom of the open thread.
  const replyButton = page
    .locator('div[role="button"][aria-label^="Reply"], span.ams.bkH')
    .first();
  await replyButton.click({ timeout: 15000 });

  const composer = page.locator('div[role="textbox"][aria-label^="Message Body"]').first();
  await composer.waitFor({ timeout: 15000 });
  await composer.click();
  await composer.fill(replyText);

  if (send) {
    // Cmd/Ctrl+Enter sends in Gmail.
    const mod = process.platform === "darwin" ? "Meta" : "Control";
    await page.keyboard.press(`${mod}+Enter`);
    console.log("✉️  Reply sent.");
  } else {
    // Gmail auto-saves the compose box to Drafts as you type; give it a moment
    // so the draft is persisted before we navigate away (important in watch mode).
    await page.waitForTimeout(2500);
    console.log("📝 Draft saved to Gmail (Drafts folder) — review it, then send manually.");
  }
}
