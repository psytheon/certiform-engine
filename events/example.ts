import { defineEvent } from "@/core/config/schema";

/**
 * Sample event: a complete, working example of an event definition. Copy this
 * file to add your own event, then list it in events/site.ts. The test suite
 * runs against this event, so keep its dates and fields stable.
 */

export default defineEvent({
  slug: "ornek-etkinlik",
  title: "Yapay Zekaya Giriş Atölyesi",
  series: {
    name: "Yapay Zeka Atölyeleri",
    index: 1,
  },
  speaker: "Dr. Ayşe Yılmaz",
  location: "Mühendislik Fakültesi, Konferans Salonu",
  date: "2026-12-02",
  timezone: "Europe/Istanbul",
  window: {
    opensAt: "2026-12-02T12:45:00+03:00",
    closesAt: "2026-12-02T15:45:00+03:00",
  },
  gate: {
    rotatingQr: {
      periodSec: 30,
      sessionMin: 15,
    },
    verbalCode: {
      enabled: false, // katılımcı deneyimi için kapalı: dönen QR yeterli
    },
  },
  sections: [
    {
      id: "attendance",
      title: "Katılım Bilgileri",
      fields: [
        {
          id: "fullName",
          type: "text",
          label: "Ad Soyad",
          help: "Sertifikada aynen bu şekilde görünecek. Türkçe karakterlere dikkat et.",
          required: true,
        },
        {
          id: "email",
          type: "email",
          label: "E-posta Adresi",
          required: true,
        },
        {
          id: "department",
          type: "text",
          label: "Bölüm",
          required: true,
        },
        {
          id: "year",
          type: "select",
          label: "Sınıf",
          options: [
            "Hazırlık",
            "1. Sınıf",
            "2. Sınıf",
            "3. Sınıf",
            "4. Sınıf",
            "Yüksek Lisans",
            "Doktora",
            "Diğer",
          ],
          required: true,
        },
        {
          id: "kvkkConsent",
          type: "consent",
          label: "KVKK Onayı",
          text: "Kişisel verilerimin katılım belgesi düzenlenmesi amacıyla işlenmesini kabul ediyorum.",
          linkHref: "/kvkk",
          required: true,
        },
        {
          id: "wantsMembership",
          type: "select",
          label: "Kulübe üye olmak ister misin?",
          options: ["Evet", "Hayır", "Zaten üyeyim"],
          required: true,
        },
      ],
    },
    {
      id: "membership",
      title: "Kulüp Üyeliği",
      showIf: {
        field: "wantsMembership",
        equals: "Evet",
      },
      fields: [
        {
          id: "studentNo",
          type: "text",
          label: "Öğrenci Numarası",
          maxLength: 20,
          required: true,
        },
        {
          id: "phone",
          type: "text",
          label: "Telefon Numarası",
          maxLength: 20,
          required: true,
        },
        {
          id: "units",
          type: "multiselect",
          label: "İlgilendiğin Birimler",
          options: [
            "ArGe",
            "Eğitim",
            "Organizasyon",
            "Sosyal Medya",
            "Tasarım",
          ],
          required: true,
        },
        {
          id: "membershipConsent",
          type: "consent",
          label: "Üyelik Onayı",
          text: "Üyelik için bilgilerimin topluluk tarafından saklanmasını kabul ediyorum.",
          linkHref: "/kvkk",
          required: true,
        },
      ],
    },
    {
      id: "survey",
      title: "Değerlendirme",
      fields: [
        {
          id: "overall",
          type: "rating",
          label: "Etkinlikten genel memnuniyetin",
          required: true,
        },
        {
          id: "content",
          type: "rating",
          label: "İçerik ve konuşmacı",
          required: true,
        },
        {
          id: "liked",
          type: "textarea",
          label: "En çok neyi beğendin?",
        },
        {
          id: "improve",
          type: "textarea",
          label: "Neler geliştirilebilir?",
        },
        {
          id: "topics",
          type: "text",
          label: "Gelecek etkinlikler için konu önerin",
        },
      ],
    },
  ],
  actions: [
    {
      type: "certificate",
      template: "default",
    },
    {
      type: "email",
      template: "certificate",
    },
    {
      type: "membership",
      whenEquals: "Evet",
    },
  ],
});
