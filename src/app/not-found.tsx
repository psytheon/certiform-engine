import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center px-4 py-16 text-center">
      <div className="w-full rounded-2xl border border-[#0B1F4B]/10 bg-white p-8 shadow-sm">
        <p className="text-sm font-bold tracking-widest text-[#E8692E] uppercase">404</p>
        <h1 className="mt-2 font-serif text-2xl font-bold text-[#0B1F4B] sm:text-3xl">
          Sayfa bulunamadı
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[#0B1F4B]/70">
          Aradığın sayfa mevcut değil veya bağlantının süresi dolmuş olabilir.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex min-h-[48px] items-center justify-center rounded-xl bg-[#0B1F4B] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#0B1F4B]/90"
        >
          Ana sayfaya dön
        </Link>
      </div>
    </main>
  );
}
