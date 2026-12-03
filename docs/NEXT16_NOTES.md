# Next.js 16.4.6 Notes (`cacheComponents: true`)

`next.config.ts` enables `cacheComponents: true` and `partialPrefetching: true`.
Synchronous access to `params`, `searchParams`, `cookies()`, `headers()`, and `draftMode()` is **removed** in Next.js 16 — all are async.

## 1. Dynamic Page: Async `params` & `searchParams`

Pass `params`/`searchParams` promises into a `<Suspense>` child and `await` there so the static shell prerenders (awaiting at top-level causes a blocking-route insight). `PageProps<'/...'>` is global after `next typegen`/`next dev`/`next build`. In Client Components, unwrap with React `use(...)` (wrap `useSearchParams()` in `<Suspense>`).

```tsx
import { Suspense } from "react";

export default function Page({ params, searchParams }: PageProps<"/e/[slug]">) {
  return (
    <Suspense fallback={<p>Loading...</p>}>
      <EventView params={params} searchParams={searchParams} />
    </Suspense>
  );
}
async function EventView({ params, searchParams }: Pick<PageProps<"/e/[slug]">, "params" | "searchParams">) {
  const { slug } = await params;
  const { token } = await searchParams;
  return <div>{slug}: {String(token ?? "")}</div>;
}
```

## 2. Cookies & Headers (Server Actions & Route Handlers)

`cookies()` and `headers()` from `next/headers` are async; `headers()` is read-only. Calling `set`/`delete` on cookies is **only** allowed in Server Actions (`"use server"`) or Route Handlers — never during Server Component rendering.

```ts
// Server Action
"use server";
import { cookies } from "next/headers";

export async function saveGateCookie(token: string) {
  const cookieStore = await cookies();
  const prev = cookieStore.get("gate")?.value;
  cookieStore.set("gate", token, { httpOnly: true, secure: true, sameSite: "lax", path: "/" });
  return prev;
}
```
```ts
// Route Handler
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";

export async function POST(request: NextRequest) {
  const cookieStore = await cookies();
  const existing = request.cookies.get("gate")?.value ?? cookieStore.get("gate")?.value;
  cookieStore.set("gate", "ok", { httpOnly: true, path: "/" });
  return Response.json({ existing });
}
```

## 3. Binary PDF Route Handler (Node.js Runtime)

With `cacheComponents: true`, **do NOT export `runtime = "nodejs"`** (or `dynamic`, `revalidate`, `fetchCache`, `dynamicParams`, `experimental_ppr`). Cache Components uses the Node.js runtime by default and rejects any `runtime` export. `GET` handlers run dynamically when reading `request` properties, `cookies()`/`headers()`/`connection()`, async I/O, or non-deterministic ops.

```ts
// app/api/cert/[id]/route.ts
import type { NextRequest } from "next/server";

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/cert/[id]">) {
  const { id } = await ctx.params;
  const pdfBytes: Uint8Array = await generatePdf(id);
  return new Response(Buffer.from(pdfBytes), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${id}.pdf"`, "Cache-Control": "no-store" },
  });
}
```

## 4. Redirect from a Server Action

`redirect()` throws `NEXT_REDIRECT` (`never`). Call it **outside** `try/catch`, and call `revalidatePath` / `updateTag` / `revalidateTag(tag, "max")` **before** `redirect()`. In Server Actions it defaults to `push` (HTTP `303` on non-JS form POSTs).

```ts
"use server";
import { redirect } from "next/navigation";

export async function submitForm(formData: FormData) {
  let certId: string;
  try { certId = await processSubmission(formData); } catch { return { error: "Failed" }; }
  redirect(`/c/${certId}`);
}
```

## 5. Dynamic Rendering Under `cacheComponents: true`

- Data is dynamic by default; opt into caching with `"use cache"` + `cacheLife(...)` / `cacheTag(...)`.
- Wrap runtime APIs (`cookies()`, `headers()`, `params`, `searchParams`) and uncached async reads in `<Suspense>`.
- Before sync per-request values (`new Date()`, `Date.now()`, `Math.random()`, `crypto.randomUUID()`), call `await connection()` from `"next/server"` (or `await io()` from `"next/cache"`, which also works in `"use cache"`) inside `<Suspense>`:

```tsx
import { Suspense } from "react";
import { connection } from "next/server";

async function Now() { await connection(); return <time>{new Date().toISOString()}</time>; }
export default function Page() { return <Suspense fallback={<span>...</span>}><Now /></Suspense>; }
```

## 6. `proxy.ts` (Replaces `middleware.ts`) & Security `headers()`

- Use `src/proxy.ts` (next to `app/`), exporting `export function proxy(request: NextRequest)`. Runs on Node.js runtime; exporting `runtime` throws.
- Add global security headers in `next.config.ts` (`headers()` can be sync or `async`):

```ts
const nextConfig: NextConfig = {
  cacheComponents: true, partialPrefetching: true,
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "Referrer-Policy", value: "origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    }];
  },
};
```
