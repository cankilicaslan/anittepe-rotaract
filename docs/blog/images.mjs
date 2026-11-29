// Yazı içi görseller: build.mjs her görseli, adı verilen ara başlığın (h2) bölümünün sonuna yerleştirir.
// Biçim: slug → { tr: [[h2 metni, görsel, alt metin, alt yazı]], en: [...] }
// Bilgi görselleri (info-*) docs/blog/art.mjs ile çizilir; fotoğraflar kulübün kendi paylaşımlarıdır.
const P = {
  toplanti: "/assets/haberler/606-toplanti.webp",
  merhaba: "/assets/haberler/doneme-merhaba-partisi.webp",
  polio: "/assets/haberler/dunya-polio-gunu.jpg",
  yergok: "/assets/haberler/yer-gok-kirmizi-beyaz.jpg",
  bordo: "/assets/projeler/bordo.jpg",
  balon: "/assets/projeler/balon-perileri.jpg",
  yesil: "/assets/projeler/yesili-fark-et.jpg",
  tarihce: "/assets/blog/info-tarihce.webp",
  interact: "/assets/blog/info-interact.webp",
  aidat: "/assets/blog/info-aidat.webp",
  dortSoru: "/assets/blog/info-dort-soru.webp",
};
const tl = {
  tr: ["Rotary ailesinin zaman çizelgesi: 1905 Rotary, 1962 Interact, 1968 Rotaract, 2019 üyelik türü, 2020 yaş sınırının kalkması", "1905 Rotary · 1962 Interact · 1968 Rotaract · 2019 Rotaract, Rotary’nin üyelik türü oldu · 2020 zorunlu üst yaş sınırı kalktı"],
  en: ["Timeline of the Rotary family: 1905 Rotary, 1962 Interact, 1968 Rotaract, 2019 membership type, 2020 upper age limit removed", "1905 Rotary · 1962 Interact · 1968 Rotaract · 2019 Rotaract becomes a Rotary membership type · 2020 mandatory upper age limit removed"],
};
const meet = {
  tr: ["Ankara Anıttepe Rotaract Kulübü üyeleri 606. toplantıda kulüp flamasıyla", "606. toplantımızdan: iki haftada bir perşembe akşamı bir araya geliyoruz."],
  en: ["Ankara Anıttepe Rotaract members with the club banner at the 606th meeting", "From our 606th meeting: we meet every other Thursday evening."],
};
const party = {
  tr: ["20. Döneme Merhaba Partisi’nde farklı kulüplerden Rotaract üyelerinin toplu fotoğrafı", "20. Döneme Merhaba Partisi: farklı kulüplerden Rotaractörler yeni döneme birlikte merhaba dedi."],
  en: ["Group photo of Rotaractors from different clubs at the 20th Hello New Term Party", "The 20th Hello New Term Party: Rotaractors from many clubs welcomed the new year together."],
};

export const IMAGES = {
  "rotaract-nedir": {
    tr: [["Rotaract’ın kısa tarihi", P.tarihce, ...tl.tr], ["Türkiye’de ve Ankara’da Rotaract", P.merhaba, ...party.tr]],
    en: [["A short history of Rotaract", P.tarihce, ...tl.en], ["Rotaract in Turkey and Ankara", P.merhaba, ...party.en]],
  },
  "rotary-ve-rotaract-farki": {
    tr: [["Karşılaştırma tablosu", P.tarihce, ...tl.tr]],
    en: [["Comparison table", P.tarihce, ...tl.en]],
  },
  "rotaract-uyelik-sartlari-ve-yas-siniri": {
    tr: [["Rotaract aidatı ne kadar?", P.aidat, "Rotary International’a kişi başı yıllık aidat: üniversite tabanlı kulüpte 5 dolar, topluluk tabanlı kulüpte 8 dolar", "Rotary International’a kişi başı yıllık aidat: üniversite tabanlı kulüp 5 $, topluluk tabanlı kulüp 8 $ (1 Temmuz 2022’den beri)."], ["Adım adım üyelik süreci", P.toplanti, ...meet.tr]],
    en: [["How much are Rotaract dues?", P.aidat, "Annual per-member dues to Rotary International: US$5 for university-based and US$8 for community-based clubs", "Annual per-member dues to Rotary International: US$5 university-based, US$8 community-based (since 1 July 2022)."], ["Step by step", P.toplanti, ...meet.en]],
  },
  "interact-nedir": {
    tr: [["Rakamlarla Interact", P.interact, "Interact rakamları: 14.911 kulüp, 342.953 Interactör, 145 ülke", "14.911 Interact kulübü, 342.953 Interactör, 145 ülke (Rotary International)."], ["Interact, Rotaract ve Rotary: hizmetin üç basamağı", P.tarihce, ...tl.tr]],
    en: [["Interact in numbers", P.interact, "Interact in numbers: 14,911 clubs, 342,953 Interactors, 145 countries", "14,911 Interact clubs, 342,953 Interactors, 145 countries (Rotary International)."], ["Interact, Rotaract and Rotary", P.tarihce, ...tl.en]],
  },
  "rotaract-ne-is-yapar-proje-ornekleri": {
    tr: [["Örnek 5: Dünya Çocuk Felci Günü (küresel kampanya)", P.polio, "End Polio Now ve Ankara Anıttepe Rotaract logoları", "Dünya Çocuk Felci Günü paylaşımımızdan."]],
    en: [["Example 5: World Polio Day", P.polio, "End Polio Now and Ankara Anıttepe Rotaract logos", "From our World Polio Day post."]],
  },
  "rotaract-in-faydalari": {
    tr: [["1. Gerçek liderlik deneyimi", P.toplanti, ...meet.tr], ["5. Uluslararası dostluk", P.merhaba, ...party.tr]],
    en: [["1. Real leadership", P.toplanti, ...meet.en], ["5. International friendship", P.merhaba, ...party.en]],
  },
  "dunya-rotaract-haftasi": {
    tr: [["Bir gelenek: 1992’den beri", P.tarihce, ...tl.tr], ["Rotaract Haftası için etkinlik fikirleri", P.toplanti, ...meet.tr]],
    en: [["A tradition since 1992", P.tarihce, ...tl.en], ["Event ideas", P.toplanti, ...meet.en]],
  },
  "rotaract-nedir-nasil-katilirim": {
    tr: [["Bizde bir Rotaract dönemi", P.toplanti, ...meet.tr], ["Beş adımda üyelik", P.merhaba, ...party.tr]],
    en: [["A Rotaract term with us", P.toplanti, ...meet.en], ["Membership in five steps", P.merhaba, ...party.en]],
  },
  "anittepe-rotaract-ta-30-yil": {
    tr: [["Elden ele büyüyen gelenekler", P.merhaba, ...party.tr], ["30. yaş, 611. toplantı", P.toplanti, ...meet.tr]],
    en: [["Traditions passed hand to hand", P.merhaba, ...party.en], ["Our 30th year, our 611th meeting", P.toplanti, ...meet.en]],
  },
  "cocuk-felcine-son": {
    tr: [["Filipinler’den küresel bir girişime", P.polio, "End Polio Now ve Ankara Anıttepe Rotaract logoları", "Dünya Çocuk Felci Günü’nde biz de kampanyaya destek verdik."]],
    en: [[0, P.polio, "End Polio Now and Ankara Anıttepe Rotaract logos", "We supported the campaign on World Polio Day too."]],
  },
  "rotary-nin-hikayesi": {
    tr: [[0, P.tarihce, ...tl.tr]],
    en: [[0, P.tarihce, ...tl.en]],
  },
  "rotary-nin-calisma-alanlari": {
    tr: [[-1, P.yesil, "Yeşili Fark Et! afişi: yeşil giyinmiş Rotaract üyelerinin fotoğrafları", "Hastalıkla mücadele alanında bir farkındalık çalışmamız: Yeşili Fark Et!"], [0, P.yergok, "Ellerinde Türk bayraklarıyla çocuklar ve kulüp üyemiz", "Eğitim odaklı projemiz Yer Gök Kırmızı Beyaz’dan."]],
    en: [[-1, P.yesil, "Notice the Green! poster with photos of Rotaract members dressed in green", "An awareness project in disease prevention: Notice the Green!"], [0, P.yergok, "Children holding Turkish flags with one of our members", "From our education project Red and White Everywhere."]],
  },
  "dort-yonlu-ozdenetim": {
    tr: [[-1, P.dortSoru, "Dört Yönlü Özdenetim’in dört sorusunu simgeleyen dört kart: doğruluk, adalet, iyi niyet ve yarar", "Doğru mu? İlgili herkes için adil mi? İyi niyet ve daha iyi dostluklar oluşturacak mı? İlgili herkesin yararına mı?"]],
    en: [[-1, P.dortSoru, "Four cards symbolising the Four-Way Test: truth, fairness, goodwill and benefit", "Is it the truth? Is it fair to all concerned? Will it build goodwill and better friendships? Will it be beneficial to all concerned?"]],
  },
  "rotary-nin-amaci-ve-hizmet-yollari": {
    tr: [[0, P.toplanti, ...meet.tr], [2, P.bordo, "Bordo gecesinde bir araya gelen Rotaractörler ve Rotaryenler", "Kulüp hizmeti ve dostluk: Bordo gecesi."]],
    en: [[0, P.toplanti, ...meet.en], [2, P.bordo, "Rotaractors and Rotarians together at the Bordo night", "Club service and fellowship: the Bordo night."]],
  },
  "rotary-nedir": {
    tr: [["Rotary ailesi: Interact, Rotaract ve Rotary", P.toplanti, ...meet.tr]],
    en: [["The Rotary family", P.toplanti, ...meet.en]],
  },
  "rotary-vakfi": {
    tr: [["Rotaract kulüpleri Vakıfla nasıl çalışır?", P.polio, "End Polio Now ve Ankara Anıttepe Rotaract logoları", "Dünya Çocuk Felci Günü’nde Rotary’nin kampanyasını destekledik."]],
    en: [["Paul Harris Fellow", P.polio, "End Polio Now and Ankara Anıttepe Rotaract logos", "We supported Rotary’s campaign on World Polio Day."]],
  },
  "turkiyede-rotary": {
    tr: [["Ankara’da Rotaract", P.merhaba, ...party.tr]],
    en: [["Rotaract in Ankara", P.merhaba, ...party.en]],
  },
  "rotary-nin-kuruculari": {
    tr: [["İlk yıllar: dostluktan hizmete", P.tarihce, ...tl.tr]],
    en: [["The early years", P.tarihce, ...tl.en]],
  },
};
