#!/usr/bin/env node
/**
 * DECLAUDE policy enforcement — detects Anthropic/Claude attribution.
 *
 * Two modes:
 *   --message <file>   commit-msg hook: read a commit message file, exit 1 on a hit.
 *   --ci               CI guard: read "field:value" lines from stdin, write `hit` /
 *                      `evidence` to GITHUB_OUTPUT, always exit 0 so the workflow can
 *                      decide whether to close the PR.
 *
 * The rules deliberately target attribution (co-author trailers, generated-with footers,
 * account logins, and anthropic.com email domains) rather than arbitrary prose, so a PR
 * that merely discusses the DECLAUDE policy is not flagged.
 *
 * See DECLAUDE.md for the policy this enforces.
 */

import { readFileSync, appendFileSync } from "node:fs";

/** Logins that belong to Anthropic or its Claude products. Exact match, case-insensitive. */
const BANNED_LOGINS = new Set([
  "claude",
  "claude[bot]",
  "claude-code",
  "claude-code[bot]",
  "anthropic",
  "anthropic[bot]",
  "anthropics",
  "anthropics[bot]",
]);

/** Email domains used by Claude Code's auto-generated Co-authored-by trailer. */
const BANNED_EMAIL = /@anthropic\.(com|ai|org)\s*>?\s*$/i;

/** Attribution lines: trailers (with colon) and generated-with footers (no colon needed). */
const ATTRIBUTION_LINE =
  /^\s*(?:(?:co-authored-by|co-author|authored-by|generated-by)\s*:.*|generated with .*)$/gim;

/** Tokens that identify the prohibited vendor inside an attribution line. */
const VENDOR_TOKEN = /\bclaude\b|\banthropic\b|\bclaude\.ai\b/i;

/**
 * Return the attribution lines that mention Claude or Anthropic.
 * @param {string} text
 * @returns {string[]}
 */
export function detectAttribution(text) {
  if (typeof text !== "string" || text.length === 0) return [];
  const lines = text.match(ATTRIBUTION_LINE) ?? [];
  return lines.filter((line) => VENDOR_TOKEN.test(line)).map((line) => line.trim());
}

/**
 * Whether a GitHub login belongs to the prohibited vendor.
 * @param {string} login
 * @returns {boolean}
 */
export function isBannedLogin(login) {
  return typeof login === "string" && BANNED_LOGINS.has(login.trim().toLowerCase());
}

/**
 * Whether an email address uses a prohibited vendor domain.
 * @param {string} email
 * @returns {boolean}
 */
export function isBannedEmail(email) {
  return typeof email === "string" && BANNED_EMAIL.test(email.trim());
}

/**
 * Scan a commit message for prohibited attribution.
 * @param {string} message
 * @returns {string[]} evidence lines
 */
export function scanCommitMessage(message) {
  const evidence = detectAttribution(message);
  // The default trailer may appear without the "Co-authored-by" label in pasted text.
  for (const line of message.split(/\r?\n/)) {
    if (
      VENDOR_TOKEN.test(line) &&
      /<[^>]*@anthropic\.[^>]*>/i.test(line) &&
      !evidence.includes(line.trim())
    ) {
      evidence.push(line.trim());
    }
  }
  return evidence;
}

function fail(message) {
  process.stderr.write(`[DECLAUDE] ${message}\n`);
  process.stderr.write("[DECLAUDE] See DECLAUDE.md. Remove the attribution and retry.\n");
  process.exitCode = 1;
}

function hookMode(file) {
  let message;
  try {
    message = readFileSync(file, "utf8");
  } catch {
    fail(`Cannot read commit message file: ${file}`);
    return;
  }
  const evidence = scanCommitMessage(message);
  if (evidence.length > 0) {
    fail(`Commit blocked — prohibited attribution detected:\n  ${evidence.join("\n  ")}`);
  }
}

function ciMode() {
  const input = readFileSync(0, "utf8");
  const evidence = [];

  for (const raw of input.split(/\r?\n/)) {
    if (!raw) continue;
    const sep = raw.indexOf(":");
    if (sep < 0) continue;
    const field = raw.slice(0, sep).trim().toLowerCase();
    const value = raw.slice(sep + 1).trim();
    if (!value) continue;

    if (field === "login") {
      if (isBannedLogin(value)) evidence.push(`login: ${value}`);
    } else if (field === "email") {
      if (isBannedEmail(value)) evidence.push(`email: ${value}`);
    } else if (field === "name") {
      if (VENDOR_TOKEN.test(value)) evidence.push(`name: ${value}`);
    } else if (field === "message" || field === "body") {
      for (const line of scanCommitMessage(value)) evidence.push(`${field}: ${line}`);
    }
  }

  const output = process.env.GITHUB_OUTPUT;
  if (output) {
    appendFileSync(output, `hit=${evidence.length > 0}\n`);
    appendFileSync(output, `evidence<<EOF\n${evidence.join("\n")}\nEOF\n`);
  }
  if (evidence.length > 0) {
    process.stdout.write(`[DECLAUDE] PR flagged:\n  ${evidence.join("\n  ")}\n`);
  } else {
    process.stdout.write("[DECLAUDE] No prohibited attribution found.\n");
  }
}

function main() {
  const [mode, ...rest] = process.argv.slice(2);
  if (mode === "--message" && rest[0]) {
    hookMode(rest[0]);
  } else if (mode === "--ci") {
    ciMode();
  } else {
    process.stderr.write("Usage: check-declaude.mjs --message <file> | --ci\n");
    process.exitCode = 2;
  }
}

main();
