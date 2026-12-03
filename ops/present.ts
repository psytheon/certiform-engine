import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { presenterKey } from "@/app/_lib/security";
import { DEFAULT_EVENT_SLUG, ensureEnv, requireEvent } from "./_env";
import { c, fatal, heading, ok, warn } from "./_ui";

function readVerbalCodeComment(): string | null {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!existsSync(envPath)) {
    return null;
  }
  try {
    const content = readFileSync(envPath, "utf8");
    const lines = content.split(/\r?\n/).slice(0, 5);
    for (const line of lines) {
      const match = line.match(
        /^#\s*S[oö]zl[uü]\s+etkinlik\s+kodu[^:]*:\s*(.+?)\s*$/i
      );
      if (match && match[1]) {
        return match[1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

function openBrowser(url: string): void {
  if (process.platform === "win32") {
    const child = spawn("cmd", ["/c", "start", "", url], {
      detached: true,
      stdio: "ignore",
    });
    child.unref();
  } else if (process.platform === "darwin") {
    const child = spawn("open", [url], {
      detached: true,
      stdio: "ignore",
    });
    child.unref();
  } else {
    const child = spawn("xdg-open", [url], {
      detached: true,
      stdio: "ignore",
    });
    child.unref();
  }
}

function main(): void {
  let slug = DEFAULT_EVENT_SLUG;
  try {
    const { values } = parseArgs({
      options: {
        event: { type: "string", default: DEFAULT_EVENT_SLUG },
      },
      allowPositionals: false,
    });
    slug = values.event ?? DEFAULT_EVENT_SLUG;
  } catch (err) {
    fatal(`Geçersiz argüman: ${err instanceof Error ? err.message : String(err)}`);
  }

  ensureEnv(["PUBLIC_BASE_URL", "ADMIN_KEY"]);
  const event = requireEvent(slug);

  const baseUrl = (process.env.PUBLIC_BASE_URL ?? "").trim().replace(/\/+$/, "");
  const adminKey = (process.env.ADMIN_KEY ?? "").trim();

  const presentUrl = `${baseUrl}/p/${encodeURIComponent(event.slug)}?key=${encodeURIComponent(presenterKey(adminKey, event.slug))}`;
  const redactedUrl = `${baseUrl}/present/${encodeURIComponent(event.slug)}`;

  console.log(heading(`Projeksiyon Ekranı — ${event.slug}`));
  openBrowser(presentUrl);
  console.log(ok(`Tarayıcıda açıldı: ${redactedUrl}`));
  console.log(
    c.dim(
      "   İpucu: Projeksiyon penceresinde F11 ile tam ekran yapın. Adres çubuğunda anahtar görünmez."
    )
  );

  const verbalCode = readVerbalCodeComment();
  if (verbalCode && event.gate.verbalCode?.enabled) {
    console.log("");
    console.log(
      `📢 ${c.bold("Sözlü Etkinlik Kodu:")} ${c.bold(c.cyan(verbalCode))}`
    );
    console.log(
      warn(
        "Bu kodu salondakilere SESLİ olarak söyleyin — projeksiyon ekranına veya gruba yazmayın!"
      )
    );
  } else if (event.gate.verbalCode?.enabled) {
    console.log("");
    console.log(
      warn(
        ".env.local dosyasının ilk satırında sözlü etkinlik kodu yorumu bulunamadı. Kodu notlarınızdan kontrol edip sesli olarak söyleyin."
      )
    );
  }
}

main();
