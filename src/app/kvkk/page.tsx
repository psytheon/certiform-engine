import type { Metadata } from "next";
import Link from "next/link";
import { siteConfig } from "@/site.config";

export const metadata: Metadata = {
  title: "KVKK Aydınlatma Metni",
  robots: {
    index: false,
    follow: false,
  },
};

export default function KvkkPage() {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 sm:py-14">
      <article className="rounded-2xl border border-[#0B1F4B]/10 bg-white p-6 shadow-sm sm:p-10">
        <div className="mb-6 border-b border-[#0B1F4B]/10 pb-5">
          <span className="inline-flex items-center rounded-full bg-[#0B1F4B] px-3 py-1 text-xs font-bold tracking-wider text-[#FBFAF7]">
            {siteConfig.shortName}
          </span>
          <h1 className="mt-3 font-serif text-2xl font-bold text-[#0B1F4B] sm:text-3xl">
            Kişisel Verilerin Korunması (KVKK) Aydınlatma Metni
          </h1>
          <p className="mt-2 text-sm text-[#0B1F4B]/70">{siteConfig.orgName}</p>
        </div>

        <div className="space-y-6 text-sm leading-relaxed text-[#0B1F4B]/85">
          <section className="space-y-2">
            <h2 className="font-serif text-lg font-bold text-[#0B1F4B]">
              1. Veri Sorumlusu
            </h2>
            <p>
              6698 sayılı Kişisel Verilerin Korunması Kanunu (&ldquo;KVKK&rdquo;) uyarınca,
              etkinlik katılım ve üyelik formları aracılığıyla paylaştığınız kişisel
              veriler, veri sorumlusu sıfatıyla{" "}
              <strong>{siteConfig.orgName}</strong> ({siteConfig.shortName}) tarafından
              aşağıda açıklanan kapsamda işlenmektedir.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-serif text-lg font-bold text-[#0B1F4B]">
              2. İşlenen Kişisel Veri Kategorileri
            </h2>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                <strong>Kimlik Bilgileri:</strong> Ad, soyad, (üyelik başvurusunda)
                öğrenci numarası.
              </li>
              <li>
                <strong>İletişim Bilgileri:</strong> E-posta adresi, (üyelik başvurusunda)
                telefon numarası.
              </li>
              <li>
                <strong>Eğitim ve Topluluk Bilgileri:</strong> Bölüm, sınıf, ilgilenilen
                topluluk birimleri.
              </li>
              <li>
                <strong>Etkinlik ve Geri Bildirim Verileri:</strong> Etkinlik memnuniyet
                puanları, görüş ve konu önerileri, katılım sertifikası doğrulama kodu.
              </li>
              <li>
                <strong>İşlem Güvenliği Verileri:</strong> Kötüye kullanımın önlenmesi
                amacıyla tek yönlü kriptografik özetlenmiş (hash) IP bilgisi ve tarayıcı
                bilgisi.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="font-serif text-lg font-bold text-[#0B1F4B]">
              3. Kişisel Verilerin İşlenme Amaçları
            </h2>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                Etkinlik katılım belgesi (sertifika) düzenlenmesi, e-posta ile iletilmesi
                ve doğrulama sayfası üzerinden geçerliliğinin teyit edilmesi,
              </li>
              <li>
                Talebiniz hâlinde topluluk üyelik işlemlerinin ve birim yönlendirmelerinin
                yürütülmesi,
              </li>
              <li>
                Etkinlik değerlendirmelerinin analiz edilerek gelecek eğitim ve
                etkinliklerin iyileştirilmesi,
              </li>
              <li>
                Mükerrer başvuruların ve yetkisiz erişimlerin önlenmesi suretiyle form
                güvenliğinin sağlanması.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="font-serif text-lg font-bold text-[#0B1F4B]">
              4. Hukuki Sebep
            </h2>
            <p>
              Kişisel verileriniz; KVKK&rsquo;nın 5. maddesinin 1. fıkrası uyarınca ilgili
              form üzerinde verdiğiniz <strong>açık rıza</strong> ile ve KVKK&rsquo;nın 5.
              maddesinin 2. fıkrası kapsamında veri sorumlusunun meşru menfaatlerinin
              korunması (işlem güvenliği ve mükerrer kayıt kontrolü) hukuki sebeplerine
              dayanılarak elektronik ortamda işlenmektedir.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-serif text-lg font-bold text-[#0B1F4B]">
              5. Verilerin Saklanması ve Aktarımı
            </h2>
            <p>
              Toplanan kişisel veriler, Avrupa Birliği (Frankfurt, Almanya) bölgesinde
              konumlandırılmış <strong>Supabase</strong> veritabanı altyapısında güvenli
              ve erişim kontrollü biçimde saklanmaktadır. Kişisel verileriniz hiçbir
              koşulda ticari amaçla üçüncü kişilerle paylaşılmaz. Sertifika doğrulama
              sayfasında yalnızca ad soyad, etkinlik adı ve düzenlenme tarihi gösterilir;
              e-posta veya diğer kişisel iletişim verileri kamuya açık olarak paylaşılmaz.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-serif text-lg font-bold text-[#0B1F4B]">
              6. Saklama Süreleri
            </h2>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                <strong>Etkinlik Katılım ve Sertifika Kayıtları:</strong> Etkinlik
                tarihinden itibaren <strong>2 yıl</strong> süreyle saklanır; süre sonunda
                silinir veya anonimleştirilir.
              </li>
              <li>
                <strong>Topluluk Üyelik Kayıtları:</strong> Üyelikten ayrılma veya açık
                rızanın geri alınması talebine kadar saklanır.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="font-serif text-lg font-bold text-[#0B1F4B]">
              7. KVKK Madde 11 Kapsamındaki Haklarınız
            </h2>
            <p>KVKK&rsquo;nın 11. maddesi uyarınca veri sorumlusuna başvurarak;</p>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>Kişisel verilerinizin işlenip işlenmediğini öğrenme,</li>
              <li>İşlenmişse buna ilişkin bilgi talep etme,</li>
              <li>
                İşlenme amacını ve amacına uygun kullanılıp kullanılmadığını öğrenme,
              </li>
              <li>
                Yurt içinde veya yurt dışında aktarıldığı üçüncü kişileri bilme,
              </li>
              <li>Eksik veya yanlış işlenmişse düzeltilmesini isteme,</li>
              <li>
                KVKK&rsquo;nın 7. maddesi şartları çerçevesinde silinmesini veya yok
                edilmesini isteme,
              </li>
              <li>
                Düzeltme, silme veya yok etme işlemlerinin verilerin aktarıldığı üçüncü
                kişilere bildirilmesini isteme,
              </li>
              <li>
                İşlenen verilerin münhasıran otomatik sistemler vasıtasıyla analiz edilmesi
                suretiyle aleyhinize bir sonucun ortaya çıkmasına itiraz etme,
              </li>
              <li>
                Kanuna aykırı işleme sebebiyle zarara uğramanız hâlinde zararın
                giderilmesini talep etme
              </li>
            </ul>
            <p>haklarına sahipsiniz.</p>
          </section>

          <section className="space-y-2">
            <h2 className="font-serif text-lg font-bold text-[#0B1F4B]">
              8. İletişim ve Başvuru
            </h2>
            <p>
              KVKK kapsamındaki talepleriniz ve verilerinizin düzeltilmesi veya silinmesi
              için <strong>topluluğun e-posta adresi</strong> üzerinden veya resmi
              Instagram hesabımız{" "}
              <a
                href={`https://instagram.com/${siteConfig.instagram}`}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#E8692E] underline underline-offset-2"
              >
                @{siteConfig.instagram}
              </a>{" "}
              aracılığıyla bizimle iletişime geçebilirsiniz.
            </p>
          </section>
        </div>

        <div className="mt-8 border-t border-[#0B1F4B]/10 pt-5">
          <Link
            href="/"
            className="text-sm font-semibold text-[#0B1F4B] underline decoration-[#E8692E]/60 underline-offset-4 hover:text-[#E8692E]"
          >
            ← Ana sayfaya dön
          </Link>
        </div>
      </article>
    </main>
  );
}
