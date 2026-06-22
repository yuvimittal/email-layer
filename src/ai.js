import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// The skill file IS the system instruction — the rules for how replies are written.
const SKILL_PATH = path.join(__dirname, "..", "skills", "tone-match-reply", "SKILL.md");
const SYSTEM_PROMPT = fs.readFileSync(SKILL_PATH, "utf8");

// gemini-2.5-flash is free-tier and good at this. (gemini-2.0-flash also works.)
const MODEL = "gemini-2.5-flash";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

/**
 * Ask Gemini to detect the tone of an incoming email and draft a matching reply.
 * @param {{from?: string, subject?: string, body: string}} email
 * @returns {Promise<{tone: string, reply: string, raw: string}>}
 */
export async function draftReply(email) {
  const userMessage = [
    "Draft a reply to this email, matching its tone per your instructions.",
    "",
    `From: ${email.from || "(unknown)"}`,
    `Subject: ${email.subject || "(none)"}`,
    "",
    "--- EMAIL BODY ---",
    email.body.trim(),
    "--- END EMAIL BODY ---",
  ].join("\n");

  const response = await ai.models.generateContent({
    model: MODEL,
    contents: userMessage,
    config: {
      systemInstruction: SYSTEM_PROMPT,
    },
  });

  const text = (response.text || "").trim();
  return { ...parseOutput(text), raw: text };
}

/** Pull TONE and REPLY out of the model's structured output. */
function parseOutput(text) {
  const toneMatch = text.match(/TONE:\s*(.+)/i);
  const replyMatch = text.match(/REPLY:\s*([\s\S]*)/i);
  return {
    tone: toneMatch ? toneMatch[1].trim() : "(not detected)",
    reply: replyMatch ? replyMatch[1].trim() : text,
  };
}
