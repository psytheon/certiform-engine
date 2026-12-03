# certiform — Etkinlik Operatör El Kitabı (Runbook)

Bu kılavuz, etkinlik gününde **Certiform** sistemini yöneten görevli için hazırlanmıştır. Tüm komutlar Windows **PowerShell** üzerinden `certiform` klasörünün içinden çalıştırılır:

```powershell
cd certiform   # projenin klasörü
```

> **Güvenlik notu:** Değişiklik yapan komutlar (`ops:issue`, `ops:fix-name`, `ops:revoke`, toplu `ops:resend`) `--yes` eklenmeden çalıştırıldığında **deneme modu (dry-run)** olarak ne yapacağını gösterir, veritabanına dokunmaz. Emin olduktan sonra sonuna `--yes` ekleyip tekrar çalıştırın.
> Varsayılan etkinlik, `events/site.ts` içindeki `DEFAULT_EVENT_SLUG`'dır. Başka bir etkinlik için komutların sonuna `--event <slug>` ekleyebilirsiniz.
>
> **En kolay yol — çift tıklama:** `certiform\KONTROL-PANELI\` klasöründeki dosyalar bu komutların hazır halidir (terminal açmana gerek yok): `1-KONTROL`, `2-QR-BASLAT`, `3-CANLI-SAYAC`, `4-SUREYI-UZAT`, `5-FORMU-KAPAT`, `6-NORMALE-DON`, `7-DURUM-GOSTER`, `ACIL-*`, `MAIL-TEKRAR-GONDER`, `EXCEL-LISTE-AL`. Kısa liste: `KONTROL-PANELI\BENI-OKU.txt`.
>
> **Süreyi uzatmak:** `npm run ops:override -- extend --minutes 30` (ya da `4-SUREYI-UZAT.cmd`). Kapanış saatine (form kapandıysa şu ana) 30 dk ekler, üst üste çalıştırılabilir, ~5 saniyede geçerli olur. `reset` ile normal saate döner.

---

## 1. Etkinlikten Önce (Sabah)

### 1.1 Demo provası yapmak isterseniz (opsiyonel, 2–3 kişiyle)
`demo` etkinliği **yalnızca** `CERTIFORM_DEMO=1` ortam değişkeni tanımlıysa görünür.

1. Vercel Dashboard → Proje → **Settings → Environment Variables** bölümünde `CERTIFORM_DEMO=1` tanımlıysa (veya prova için eklediyseniz) Redeploy edin.
2. Projeksiyon ekranını demo etkinliği ile açın:
   ```powershell
   npm run ops:present -- --event demo
   ```
3. 2–3 kişiyle telefon kamerasından QR okutun, formu doldurun, ekrandan PDF indirmeyi ve gelen e-postayı (Spam klasörü dahil) kontrol edin.
4. Prova bitince **mutlaka** aşağıdaki 1.2 adımını uygulayın.

### 1.2 Canlıya geçiş: `CERTIFORM_DEMO`'yu sil + Redeploy
1. Vercel Dashboard → Proje → **Settings → Environment Variables** sayfasına girin.
2. `CERTIFORM_DEMO` değişkeni varsa **silin** (canlı sitede demo etkinliği kesinlikle görünmemeli).
3. Vercel → **Deployments** → en son deploy'un yanındaki `⋯` menüsünden **Redeploy** yapın ve tamamlanmasını bekleyin.

### 1.3 Sistem sağlık kontrolü
PowerShell'de çalıştırın:

```powershell
npm run ops:check
```

- En altta **`✅ HER ŞEY HAZIR`** yazısını görmelisiniz.
- Herhangi bir **`❌`** varsa (site erişimi, Supabase, Gmail SMTP, eksik ortam değişkeni) etkinliğe başlamadan önce giderin.
- **`⚠️`** uyarısı (ör. aktif override veya `ADMIN_KEY` uyumsuzluğu) varsa hemen kontrol edin. Aktif override kalmışsa sıfırlayın:
  ```powershell
  npm run ops:override -- reset
  ```

---

## 2. Etkinlik Sırasında

### 2.1 Projeksiyon ekranını ne zaman açmalı?
- Etkinliğin **son 15–20 dakikasında** (veya yoklama / sertifika oturumu açıldığında) projeksiyon bilgisayarına bağlanın ve şu komutu çalıştırın:
  ```powershell
  npm run ops:present
  ```
- Tarayıcıda dönen QR ekranı otomatik açılır (**F11** ile tam ekran yapın).
- Terminalde **Sözlü Etkinlik Kodu** yazdırılır — bu kodu **projeksiyon ekranına veya WhatsApp/Telegram grubuna yazmayın**, yalnızca salondakilere sesli olarak söyleyin.

### 2.2 Kısa Anons Metni (Salona Okunacak)
> "Arkadaşlar, katılım sertifikanızı almak için telefonunuzla ekrandaki QR kodu okutun. Açılan formda adınızı-soyadınızı Türkçe karakterlere dikkat ederek yazın; sertifikanızda aynen o şekilde görünecek. Formdaki **sözlü etkinlik kodu** alanına şimdi söyleyeceğim kodu girin: **[SÖZLÜ KODU İKİ KEZ TEKRARLA]**. Formu gönderdikten sonra **sertifikanızı açılan ekrandan hemen PDF olarak indirin**; ayrıca e-posta adresinize de gönderilecek, gelmezse **Spam / Gereksiz** klasörünüzü kontrol edin."

### 2.3 İkinci ekranda canlı takip
Operatör bilgisayarında ikinci bir PowerShell penceresi açıp canlı sayacı izleyin (10 saniyede bir otomatik yenilenir, çıkmak için `Ctrl+C`):

```powershell
npm run ops:status -- --watch
```

- **Başarısız e-posta** sayısı artarsa etkinlik bitmeden veya hemen bitiminde `npm run ops:resend -- --yes` ile tekrar gönderebilirsiniz.

---

## 3. ACİL DURUMLAR

Acil durum `ops:override` komutları **redeploy gerektirmez** ve canlı sitede **~5 saniye içinde** devreye girer.

| Belirti | Ne Yap | PowerShell Komutu |
|---|---|---|
| **Projeksiyon / QR açılmıyor** | QR kapısını geçici kapat, düz linki (`<PUBLIC_BASE_URL>/e/<slug>`) paylaş. İş bitince QR kapısını geri aç. | `npm run ops:override -- no-qr --note "Projeksiyon acilmadi"`<br>*(sonra geri aç:)*<br>`npm run ops:override -- qr` |
| **"Oturum süren doldu" diyenler** | Kişi ekrandaki QR'ı telefonuyla yeniden okutsun (her okutma 15 dk yeni oturum verir). | *(Komut gerekmez — QR'ı tekrar okut)* |
| **Sözlü kodu herkes yanlış giriyor** | Sözlü kod kapısını geçici olarak devre dışı bırak. Gerekirse sonra tekrar aç. | `npm run ops:override -- no-code --note "Sozlu kod kapatildi"`<br>*(geri açmak için:)*<br>`npm run ops:override -- code` |
| **Turnstile "doğrulama başarısız" hatası** | Bot doğrulamasını (Turnstile) geçici olarak kapat. | `npm run ops:override -- no-turnstile --note "Turnstile hatasi"`<br>*(geri açmak için:)*<br>`npm run ops:override -- turnstile` |
| **Form erken kapandı / etkinlik uzadı** | Zaman penceresini zorla aç; etkinlik bitince otomatiğe (`auto`) döndür. | `npm run ops:override -- open --note "Etkinlik uzadi"`<br>*(bitince:)*<br>`npm run ops:override -- auto` |
| **Form hemen kapanmalı** | Zaman penceresini zorla kapat (yeni başvuru alımını durdurur). | `npm run ops:override -- closed --note "Form kapatildi"` |
| **Mail gelmedi** | 1) Önce Spam/Gereksiz klasörüne baktır.<br>2) Onay ekranından PDF indirsin.<br>3) Başarısız mailleri toplu veya tekil yeniden gönder. | *(Toplu deneme:)* `npm run ops:resend`<br>*(Toplu gönder:)* `npm run ops:resend -- --yes`<br>*(Tekil kod:)* `npm run ops:resend -- --code K7QX2M9PLA` |
| **Yanlış isim yazıldı** | Sertifika kodunu al, önce dry-run kontrol et, sonra `--resend --yes` ile ismi düzeltip yeni PDF'i mail at. | `npm run ops:fix-name -- --code K7QX2M9PLA --name "Doğru Ad Soyad" --resend --yes` |
| **Telefonu olmayan / formu dolduramayan** | Manuel sertifika kes; çıkan indirme linkini veya sertifika kodunu kişiye ver (e-postasına da gider). | `npm run ops:issue -- --name "Ad Soyad" --email kisi@ornek.com --yes` |
| **Gelmeyen biri sertifika almış** | Sertifika koduyla kaydı gör, doğrula ve kalıcı olarak iptal et (başvuru + sertifika silinir). | *(Önce gör:)* `npm run ops:revoke -- --code K7QX2M9PLA`<br>*(Sil:)* `npm run ops:revoke -- --code K7QX2M9PLA --yes` |
| **Site tamamen çöktü** | 1) **Vercel → Deployments →** önceki çalışan deploy → **"Promote to Production" / "Instant Rollback"** yap.<br>2) Hâlâ açılmıyorsa **yedek Google Form** linkini salona dağıt; etkinlik sonrası toplanan kayıtlar **Claude ile Certiform'a içe aktarılacak**. | *(Vercel paneli / Yedek Google Form)* |

Mevcut acil durum ayarlarını görmek için istediğiniz zaman:

```powershell
npm run ops:override -- show
```

---

## 4. Etkinlikten Sonra

Etkinlik tamamlandığında sırayla şu 4 adımı uygulayın:

1. **Acil durum ayarlarını sıfırla** (aktif override kalmasın):
   ```powershell
   npm run ops:override -- reset
   ```
2. **Son durumu kontrol et** (başarısız veya bekleyen mail kalmış mı bak):
   ```powershell
   npm run ops:status
   ```
   Başarısız mail varsa yeniden gönderin:
   ```powershell
   npm run ops:resend -- --yes
   ```
   *(Bekleyen (`pending`) mailleri de dahil etmek isterseniz: `npm run ops:resend -- --all-pending --yes`)*
3. **Katılımcı ve üye listelerini CSV olarak dışa aktar** (`out/` klasörüne Türkçe Excel uyumlu UTF-8 BOM + `;` ayraçlı dosyalar yazılır):
   ```powershell
   npm run ops:export
   ```
   Oluşan dosyalar:
   - `out/<slug>-katilimcilar-<tarih>.csv`
   - `out/<slug>-uyeler-<tarih>.csv`
4. **KVKK Hatırlatması:**
   - Bu CSV dosyaları ad soyad, e-posta, öğrenci numarası ve telefon numarası gibi **kişisel veriler** içerir.
   - Dosyaları **yalnızca yetkili topluluk yönetimiyle** güvenli biçimde paylaşın; herkese açık gruplara veya Drive klasörlerine yüklemeyin.
   - Raporlama ve üyelik aktarımı tamamlandıktan sonra bilgisayarınızdaki `out/` klasöründen bu CSV dosyalarını **kalıcı olarak silin**.

---

## 5. Komut Özeti

| Komut | Ne Yapar | Örnek (PowerShell) | `--yes` Gerekir mi? |
|---|---|---|---|
| `ops:check` | Etkinlik öncesi tam sistem kontrolü | `npm run ops:check` | Hayır |
| `ops:present` | Projeksiyon QR ekranını açar + sözlü kodu gösterir | `npm run ops:present` | Hayır |
| `ops:status` | Katılımcı, sertifika, mail ve üye istatistikleri | `npm run ops:status -- --watch` | Hayır |
| `ops:override` | Pencere/QR/sözlü kod/Turnstile canlı ayarları (~5 sn) | `npm run ops:override -- no-qr` | Hayır |
| `ops:export` | Katılımcılar ve üyeler için Türkçe Excel CSV üretir | `npm run ops:export` | Hayır |
| `ops:resend` | Başarısız (veya tekil `--code`) sertifika mailini yollar | `npm run ops:resend -- --yes`<br>`npm run ops:resend -- --code KOD` | Toplu: **Evet**<br>Tekil `--code`: Hayır |
| `ops:issue` | Form dolduramayan kişi için manuel sertifika keser | `npm run ops:issue -- --name "Ad Soyad" --email a@b.com --yes` | **Evet** |
| `ops:fix-name` | Sertifika ve başvurudaki ismi düzeltir (+ opsiyonel mail) | `npm run ops:fix-name -- --code KOD --name "Yeni Ad" --resend --yes` | **Evet** |
| `ops:revoke` | Başvuru ve sertifikayı kalıcı olarak siler | `npm run ops:revoke -- --code KOD --yes` | **Evet** |

> Farklı bir etkinlik slug'ı için destekleyen komutlara `--event <slug>` ekleyebilirsiniz (örn. `npm run ops:status -- --event demo`).
