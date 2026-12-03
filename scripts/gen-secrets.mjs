#!/usr/bin/env node
import { createHash, randomBytes } from "node:crypto";

function randomSecret() {
  return randomBytes(32).toString("base64url");
}

function hashVerbalCode(code) {
  const normalized = code.normalize("NFKC").trim().toUpperCase();
  return createHash("sha256").update(normalized, "utf8").digest("hex");
}

function verbalEnvKey(slug) {
  return `VERBAL_CODE_HASH_${slug.toUpperCase().replace(/-/g, "_")}`;
}

const args = process.argv.slice(2);
const verbalEntries = [];

for (let i = 0; i < args.length; i += 1) {
  if (args[i] === "--verbal") {
    const slug = args[i + 1];
    const code = args[i + 2];
    if (!slug || !code || slug.startsWith("--")) {
      console.error("Usage: node scripts/gen-secrets.mjs [--verbal <slug> <code>]");
      process.exit(1);
    }
    verbalEntries.push({ slug, code });
    i += 2;
  } else {
    console.error(`Unknown argument: ${args[i]}`);
    console.error("Usage: node scripts/gen-secrets.mjs [--verbal <slug> <code>]");
    process.exit(1);
  }
}

console.log(`QR_SECRET=${randomSecret()}`);
console.log(`SESSION_SECRET=${randomSecret()}`);
console.log(`ADMIN_KEY=${randomSecret()}`);

for (const { slug, code } of verbalEntries) {
  console.log(`${verbalEnvKey(slug)}=${hashVerbalCode(code)}`);
}
