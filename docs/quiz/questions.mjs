// Canlı quiz soru havuzu. Kategoriler: aa (Anıttepe Rotaract), rotary, rotaract. Zorluk: 1 kolay, 2 orta, 3 zor.
// Bilgiler blog yazılarında kullanılan rotary.org sayfalarından ve kulübün kendi sitesinden alınmıştır.
// Kurallar: soru kısa, tek cümle; ince ayrıntı yok; dört şık. SQL'e çevirmek için: node docs/quiz/gen-sql.mjs
const out = [];
const seen = new Set();
// q: soru, ok: doğru şık, wrong: 3 yanlış şık
function Q(cat, level, q, ok, wrong, link = null) {
  if (seen.has(q)) return;
  if (wrong.length !== 3 || wrong.includes(ok) || new Set(wrong).size !== 3) throw new Error("şık hatası: " + q);
  seen.add(q);
  out.push({ cat, level, q, ok: String(ok), wrong: wrong.map(String), link });
}
// Sabit tohumlu rastgele (her üretimde aynı sonuç)
let seed = 20261129;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const pick = (arr, n, not = []) => { const pool = arr.filter(x => !not.includes(x)); const r = []; while (r.length < n && pool.length) r.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]); return r; };
const yearsNear = y => { const c = [-11, -7, -5, -3, -2, 2, 3, 5, 7, 10].map(d => y + d).filter(v => v <= 2026 && v !== y); return pick(c, 3); };

// ───────── A. Tarihli olaylar: "… hangi yıl?" ve "… yılında ne oldu?" ─────────
// [kategori, zorluk, yıl, olay (cümle içi), ters soruda kullanılsın mı, blog]
const EVENTS = [
  ["rotary", 1, 1905, "Paul Harris ilk Rotary toplantısını düzenledi", 1, "rotary-nin-kuruculari"],
  ["rotary", 3, 1907, "Chicago Rotary Kulübü ilk hizmet projesini yaptı", 1, "rotary-nin-kuruculari"],
  ["rotary", 2, 1908, "San Francisco, Rotary kulübü olan ikinci şehir oldu", 1, "rotary-nin-kuruculari"],
  ["rotary", 2, 1910, "ilk Rotary Konvansiyonu Chicago’da toplandı", 1, "rotary-nin-kuruculari"],
  ["rotary", 3, 1911, "The Rotarian dergisinin ilk sayısı yayımlandı", 1, "rotary-nin-kuruculari"],
  ["rotary", 2, 1912, "Winnipeg kulübüyle Rotary uluslararası oldu", 1, "rotary-nin-hikayesi"],
  ["rotary", 2, 1917, "Arch Klumph, Rotary Vakfı’na dönüşecek fonu önerdi", 1, "rotary-vakfi"],
  ["rotary", 3, 1919, "ilk Uluslararası Asamble yapıldı", 1, "rotary-nasil-calisir"],
  ["rotary", 3, 1921, "ABD dışındaki ilk Rotary konvansiyonu Edinburgh’da yapıldı", 1, "rotary-nin-hikayesi"],
  ["rotary", 2, 1922, "“Rotary International” adı benimsendi", 1, "rotary-nin-kuruculari"],
  ["rotary", 3, 1928, "Rotary Vakfı resmen bu adı aldı", 1, "rotary-vakfi"],
  ["rotary", 2, 1943, "Rotary, Dört Yönlü Özdenetim’i benimsedi", 1, "dort-yonlu-ozdenetim"],
  ["rotary", 2, 1945, "Rotary, Birleşmiş Milletler’in kuruluş konferansında danışmanlık yaptı", 1, "rotary-nin-hikayesi"],
  ["rotary", 2, 1947, "Paul Harris hayatını kaybetti", 1, "rotary-nin-kuruculari"],
  ["rotary", 3, 1950, "Rotary’nin iki mottosu resmen kabul edildi", 1, "rotary-mottolari-ve-degerleri"],
  ["rotary", 2, 1955, "Türkiye’nin ilk Rotary kulübü olan Ankara Rotary Kulübü charter aldı", 1, "turkiyede-rotary"],
  ["rotary", 3, 1957, "Paul Harris Fellow unvanı oluşturuldu", 1, "rotary-vakfi"],
  ["rotaract", 1, 1962, "ilk Interact kulübü kuruldu", 1, "interact-nedir"],
  ["rotary", 3, 1965, "Rotary Vakfı kulüp projeleri için eşleştirme hibelerine başladı", 1, "rotary-vakfi"],
  ["rotaract", 1, 1968, "ilk Rotaract kulübü kuruldu", 1, "rotaract-nedir"],
  ["rotary", 3, 1971, "Rotary Gençlik Liderlik Ödülleri (RYLA) benimsendi", 1, "rotary-sozlugu"],
  ["rotary", 3, 1975, "Rotary Gençlik Değişimi resmî program oldu", 1, "rotary-sozlugu"],
  ["rotary", 2, 1979, "Rotary, Filipinler’de çocuk felci aşı projesiyle bu mücadeleye başladı", 1, "cocuk-felcine-son"],
  ["rotary", 2, 1985, "PolioPlus programı başladı", 1, "cocuk-felcine-son"],
  ["rotary", 2, 1988, "Rotary, Küresel Çocuk Felcini Eradike Etme Girişimi’nin kurucu ortağı oldu", 1, "cocuk-felcine-son"],
  ["rotary", 2, 1989, "kadınlar dünyanın her yerinde Rotary kulüplerine üye olabildi", 1, "rotary-mottolari-ve-degerleri"],
  ["rotaract", 3, 1992, "Dünya Rotaract Haftası belirlendi", 1, "dunya-rotaract-haftasi"],
  ["rotary", 3, 2002, "Rotary Barış Merkezlerinin ilk bursiyerleri eğitime başladı", 1, "rotary-vakfi"],
  ["rotary", 3, 2004, "Arch Klumph Society kuruldu", 1, "rotary-vakfi"],
  ["rotary", 3, 2009, "Rotary ile USAID arasındaki su ve hijyen ortaklığı başladı", 1, "rotary-vakfi"],
  ["rotary", 3, 2013, "Rotary Vakfı bölge ve global hibelerden oluşan yeni modele geçti", 1, "rotary-vakfi"],
  ["rotaract", 2, 2019, "Rotaract, Rotary International’ın bir üyelik türü oldu", 1, "rotary-ve-rotaract-farki"],
  ["rotaract", 2, 2020, "Rotaract’ta zorunlu üst yaş sınırı kalktı", 1, "rotaract-uyelik-sartlari-ve-yas-siniri"],
  ["rotary", 2, 2021, "çevrenin korunması Rotary’nin odak alanlarına eklendi", 1, "rotary-nin-calisma-alanlari"],
  ["rotaract", 3, 2022, "Rotaract kulüpleri Rotary International’a kişi başı aidat ödemeye başladı", 1, "rotaract-uyelik-sartlari-ve-yas-siniri"],
  ["aa", 1, 1996, "Ankara Anıttepe Rotaract Kulübü kuruldu", 1, "anittepe-rotaract-ta-30-yil"],
  ["aa", 2, 2007, "Anıttepe Rotaract ilk Döneme Merhaba Partisi’ni düzenledi", 1, "anittepe-rotaract-ta-30-yil"],
  ["aa", 2, 2026, "Anıttepe Rotaract 30. kuruluş yıl dönümünü kutladı", 0, "anittepe-rotaract-ta-30-yil"],
];
const cap = s => s.charAt(0).toLocaleUpperCase("tr") + s.slice(1);
// (Kullanıcı isteğiyle yıl kalıplı sorular üretilmez.)

// ───────── B. Sözlük: terim → anlam ve anlam → terim ─────────
const TERMS = [
  ["rotary", 1, "Rotaryen", "Rotary kulübü üyesi"],
  ["rotaract", 1, "Rotaractör", "Rotaract kulübü üyesi"],
  ["rotaract", 1, "Interactör", "Interact kulübü üyesi"],
  ["rotary", 2, "GDB", "Geçmiş dönem başkanı"],
  ["rotary", 2, "Asbaşkan", "Bir sonraki dönemin başkanı"],
  ["rotary", 1, "Guvernör", "Rotary bölgesini bir yıl yöneten lider"],
  ["rotary", 1, "Mutat toplantı", "Kulübün düzenli, olağan toplantısı"],
  ["rotary", 2, "Charter", "Kulübün Rotary International’dan aldığı kuruluş belgesi"],
  ["rotaract", 1, "Sponsor kulüp", "Rotaract ya da Interact kulübüne rehberlik eden Rotary kulübü"],
  ["rotary", 1, "Flama", "Kulübün adını ve logosunu taşıyan bayrak"],
  ["rotary", 2, "YK", "Kulübün yönetim kurulu"],
  ["rotary", 2, "Konvansiyon", "Rotary’nin yıllık uluslararası kongresi"],
  ["rotary", 3, "Uluslararası Asamble", "Yeni guvernörlerin yıllık eğitim toplantısı"],
  ["rotary", 3, "Yasama Konseyi", "Rotary’nin kurallarını değiştiren, üç yılda bir toplanan konsey"],
  ["rotary", 2, "TRF", "Rotary Vakfı (The Rotary Foundation)"],
  ["rotary", 2, "PHF", "Vakfa 1.000 dolar katkı için verilen Paul Harris Fellow unvanı"],
  ["rotary", 2, "RYLA", "Rotary’nin gençlik liderliği programı"],
  ["rotary", 2, "Global hibe", "Rotary Vakfı’nın büyük uluslararası projelere verdiği destek"],
  ["rotary", 2, "Bölge hibesi", "Rotary Vakfı’nın küçük ölçekli kulüp projelerine verdiği destek"],
  ["rotary", 1, "End Polio Now", "Rotary’nin çocuk felcine son verme kampanyası"],
  ["rotary", 2, "Bölge konferansı", "Bölgedeki kulüplerin yıllık buluşması"],
  ["rotary", 1, "Dönem", "1 Temmuz’da başlayıp 30 Haziran’da biten Rotary yılı"],
  ["rotary", 2, "Rozet töreni", "Yeni üyenin kulüp rozetini taktığı tören"],
  ["rotary", 3, "Gençlik Değişimi", "Rotary’nin liselilere yönelik öğrenci değişim programı"],
  ["rotary", 2, "Sekreter", "Kulübün yazışmalarını ve yoklamasını tutan yönetici"],
  ["rotary", 1, "Sayman", "Kulübün aidat ve bütçesini yöneten yönetici"],
  ["rotary", 2, "Komite", "Belirli bir alanda çalışan üye grubu"],
  ["rotary", 3, "Arch Klumph Society", "Vakfa 250.000 dolar ve üzeri bağış yapanların onurlandırıldığı topluluk"],
];
for (const [cat, level, t, d] of TERMS) {
  Q(cat, level, `“${t}” ne anlama gelir?`, d, pick(TERMS.map(x => x[3]), 3, [d]), "rotary-sozlugu");
  Q(cat, Math.min(3, level + 1), `“${d}” için hangi terim kullanılır?`, t, pick(TERMS.map(x => x[2]), 3, [t]), "rotary-sozlugu");
}

// ───────── C. Odak alanları, değerler, hizmet yolları, Dört Yönlü Özdenetim ─────────
const FOCUS = ["Barış ve çatışmaların önlenmesi", "Hastalıkların önlenmesi ve tedavisi", "Su, sanitasyon ve hijyen", "Anne ve çocuk sağlığı", "Temel eğitim ve okuryazarlık", "Toplumsal ekonomik kalkınma", "Çevrenin korunması"];
const NOT_FOCUS = ["Uzay araştırmaları", "Profesyonel spor", "Moda tasarımı", "Otomotiv sanayi", "Bilgisayar oyunları", "Gayrimenkul yatırımı", "Siyasi kampanyalar"];
FOCUS.forEach((f, i) => {
  Q("rotary", 1, i % 2 ? "Hangisi Rotary’nin odak alanlarından biridir?" + " ".repeat(i) : "Rotary’nin yedi odak alanından biri hangisidir?" + " ".repeat(i), f, pick(NOT_FOCUS, 3), "rotary-nin-calisma-alanlari");
  Q("rotary", 2, "Hangisi Rotary’nin odak alanlarından biri DEĞİLDİR?" + " ".repeat(i), NOT_FOCUS[i], pick(FOCUS, 3), "rotary-nin-calisma-alanlari");
});
const VALUES = ["Dostluk", "Dürüstlük", "Çeşitlilik", "Hizmet", "Liderlik"];
const NOT_VALUES = ["Rekabet", "Gösteriş", "Kazanç", "Şöhret", "Güç"];
VALUES.forEach((v, i) => {
  Q("rotary", 1, "Hangisi Rotary’nin beş temel değerinden biridir?" + " ".repeat(i), v, pick(NOT_VALUES, 3), "rotary-mottolari-ve-degerleri");
  Q("rotary", 2, "Hangisi Rotary’nin temel değerlerinden biri DEĞİLDİR?" + " ".repeat(i), NOT_VALUES[i], pick(VALUES, 3), "rotary-mottolari-ve-degerleri");
});
const AVENUES = ["Kulüp hizmeti", "Meslek hizmeti", "Toplum hizmeti", "Uluslararası hizmet", "Gençlik hizmeti"];
const NOT_AV = ["Ticari hizmet", "Askerî hizmet", "Kamu ihalesi", "Satış hizmeti", "Reklam hizmeti"];
AVENUES.forEach((v, i) => {
  Q("rotary", 2, "Hangisi Rotary’nin beş hizmet yolundan biridir?" + " ".repeat(i), v, pick(NOT_AV, 3), "rotary-nin-amaci-ve-hizmet-yollari");
  Q("rotary", 3, "Hangisi Rotary’nin hizmet yollarından biri DEĞİLDİR?" + " ".repeat(i), NOT_AV[i], pick(AVENUES, 3), "rotary-nin-amaci-ve-hizmet-yollari");
});
const FWT = ["Doğru mu?", "İlgili herkes için adil mi?", "İyi niyet ve daha iyi dostluklar oluşturacak mı?", "İlgili herkesin yararına mı?"];
const NOT_FWT = ["Kârlı mı?", "Popüler mi?", "Hızlı mı?", "Kolay mı?", "Herkes beğenecek mi?", "Bana faydalı mı?"];
FWT.forEach((s, i) => {
  Q("rotary", 3, `Dört Yönlü Özdenetim’in ${["birinci", "ikinci", "üçüncü", "dördüncü"][i]} sorusu hangisidir?`, s, FWT.filter(x => x !== s), "dort-yonlu-ozdenetim");
  Q("rotary", 1, "Hangisi Dört Yönlü Özdenetim’in sorularından biridir?" + " ".repeat(i), s, pick(NOT_FWT, 3), "dort-yonlu-ozdenetim");
});

// ───────── D. Kişiler ─────────
const FOUNDERS = [["Paul Harris", "Avukat"], ["Gustavus Loehr", "Maden mühendisi"], ["Silvester Schiele", "Kömür tüccarı"], ["Hiram Shorey", "Terzi"]];
for (const [n, j] of FOUNDERS) {
  Q("rotary", n === "Paul Harris" ? 1 : 3, `İlk dört Rotaryen’den ${n}’in mesleği neydi?`, j, FOUNDERS.map(x => x[1]).filter(x => x !== j), "rotary-nin-kuruculari");
  Q("rotary", 3, `İlk dört Rotaryen’den hangisi ${j.toLocaleLowerCase("tr")} idi?`, n, FOUNDERS.map(x => x[0]).filter(x => x !== n), "rotary-nin-kuruculari");
}
const PEOPLE = ["Paul Harris", "Arch Klumph", "Chesley R. Perry", "Herbert J. Taylor", "Silvester Schiele", "Gustavus Loehr"];
[
  [1, "Rotary’nin kurucusu kimdir?", "Paul Harris"],
  [2, "Rotary Vakfı’na dönüşen fonu 1917’de kim önerdi?", "Arch Klumph"],
  [2, "Dört Yönlü Özdenetim’i kim yazdı?", "Herbert J. Taylor"],
  [3, "1910–1942 arasında Rotary’nin genel sekreteri kimdi?", "Chesley R. Perry"],
  [3, "Chicago Rotary Kulübü’nün ilk başkanı kimdi?", "Silvester Schiele"],
  [2, "İlk Rotary toplantısı kimin ofisinde yapıldı?", "Gustavus Loehr"],
  [2, "Paul Harris Fellow unvanı adını kimden alır?", "Paul Harris"],
  [3, "Vakfın büyük bağışçılarını onurlandıran topluluk adını kimden alır?", "Arch Klumph"],
].forEach(([l, q, ok]) => Q("rotary", l, q, ok, pick(PEOPLE, 3, [ok]), "rotary-nin-kuruculari"));

// ───────── E. İlk kulüpler: şehir ve kıta ─────────
const FIRSTS = [
  [2, "Rotary kulübü olan ikinci şehir hangisidir?", "San Francisco", ["Londra", "Winnipeg", "Dublin"]],
  [2, "ABD dışındaki ilk Rotary kulübü hangi şehirde kuruldu?", "Winnipeg", ["Londra", "Toronto", "Paris"]],
  [3, "Avrupa’da charter alan ilk Rotary kulübü hangi şehirdedir?", "Londra", ["Paris", "Berlin", "Madrid"]],
  [3, "Güney Amerika’nın ilk Rotary kulübü hangi şehirde kuruldu?", "Montevideo", ["Buenos Aires", "Rio de Janeiro", "Lima"]],
  [3, "Asya’da charter alan ilk Rotary kulübü hangi şehirdedir?", "Manila", ["Tokyo", "Pekin", "Bombay"]],
  [3, "Afrika’nın ilk Rotary kulübü hangi şehirde kuruldu?", "Johannesburg", ["Kahire", "Lagos", "Nairobi"]],
  [3, "Avustralya’da charter alan ilk Rotary kulübü hangi şehirdedir?", "Melbourne", ["Sidney", "Perth", "Brisbane"]],
  [3, "Hindistan’ın ilk Rotary kulübü hangi şehirde kuruldu?", "Kalküta", ["Yeni Delhi", "Bombay", "Madras"]],
  [2, "Türkiye’nin ilk Rotary kulübü hangi şehirde kuruldu?", "Ankara", ["İstanbul", "İzmir", "Bursa"]],
  [1, "İlk Rotary toplantısı hangi şehirde yapıldı?", "Chicago", ["New York", "Boston", "Londra"]],
  [2, "İlk Rotaract kulübü hangi şehirde kuruldu?", "Charlotte", ["Chicago", "New York", "Atlanta"], "rotaract"],
  [3, "İlk Interact kulübü hangi eyalette kuruldu?", "Florida", ["Kaliforniya", "Teksas", "Illinois"], "rotaract"],
  [2, "Rotary International’ın genel merkezi hangi şehirdedir?", "Evanston", ["Chicago", "New York", "Cenevre"]],
  [3, "Hangisi Rotary’nin uluslararası ofislerinden birinin bulunduğu şehirdir?", "Zürih", ["İstanbul", "Paris", "Madrid"]],
  [3, "Rotary’nin hangi ofisi Asya’dadır?", "Tokyo", ["Dubai", "Bangkok", "Singapur"]],
  [2, "ABD dışındaki ilk Rotary konvansiyonu hangi şehirde yapıldı?", "Edinburgh", ["Londra", "Paris", "Toronto"]],
];
for (const [l, q, ok, w, cat] of FIRSTS) Q(cat || "rotary", l, q, ok, w, "rotary-nin-hikayesi");

// ───────── F. Sayılar ve temel bilgiler (Rotary) ─────────
const R = (l, q, ok, w, link = "rotary-nedir") => Q("rotary", l, q, ok, w, link);
R(1, "Rotary’nin ana mottosu hangisidir?", "Service Above Self", ["Think Globally", "Together We Can", "Make a Difference"], "rotary-mottolari-ve-degerleri");
R(1, "“Service Above Self” mottosunun Türkçesi nedir?", "Kendinden önce hizmet", ["Hizmet yoluyla dostluk", "Birlikte daha güçlü", "Önce kulüp"], "rotary-mottolari-ve-degerleri");
R(2, "Rotary’nin ikinci mottosu hangisidir?", "One Profits Most Who Serves Best", ["Service Above Self", "Fellowship Through Service", "People of Action"], "rotary-mottolari-ve-degerleri");
R(3, "Rotary’nin mottolarının ilk hâlleri hangi yıl benimsendi?", "1911", ["1905", "1920", "1945"], "rotary-mottolari-ve-degerleri");
R(1, "“Rotary” adı nereden gelir?", "Toplantıların üyelerin iş yerlerinde sırayla yapılmasından", ["Kurucunun soyadından", "Bir çark fabrikasından", "Latince “dostluk” kelimesinden"], "rotary-nin-kuruculari");
R(2, "İlk Rotary toplantısı hangi numaralı odada yapıldı?", "711", ["101", "305", "1905"], "rotary-nin-kuruculari");
R(3, "Oda 711 bugün nerede yeniden kurulmuş olarak görülebilir?", "Rotary’nin Evanston’daki genel merkezinde", ["Beyaz Saray’da", "Chicago Belediyesi’nde", "Bir Londra müzesinde"], "rotary-nin-kuruculari");
R(1, "İlk Rotary toplantısına kaç kişi katıldı?", "4", ["2", "10", "25"], "rotary-nin-kuruculari");
R(2, "Rotary’nin kuruluş günü hangisidir?", "23 Şubat", ["1 Temmuz", "24 Ekim", "13 Mart"], "rotary-nin-kuruculari");
R(1, "Rotary yılı hangi tarihte başlar?", "1 Temmuz", ["1 Ocak", "23 Şubat", "1 Eylül"], "rotary-nasil-calisir");
R(1, "Rotary yılı hangi tarihte biter?", "30 Haziran", ["31 Aralık", "31 Ağustos", "31 Mayıs"], "rotary-nasil-calisir");
R(1, "Rotary International başkanının görev süresi ne kadardır?", "1 yıl", ["2 yıl", "3 yıl", "4 yıl"], "rotary-nasil-calisir");
R(2, "Rotary International direktörleri kaç yıllığına görev yapar?", "2 yıl", ["1 yıl", "3 yıl", "5 yıl"], "rotary-nasil-calisir");
R(3, "Rotary Vakfı mütevellileri kaç yıllığına görev yapar?", "4 yıl", ["1 yıl", "2 yıl", "10 yıl"], "rotary-nasil-calisir");
R(1, "Bir Rotary bölge guvernörünün görev süresi ne kadardır?", "1 yıl", ["6 ay", "3 yıl", "5 yıl"], "rotary-nasil-calisir");
R(2, "Rotary’nin Yasama Konseyi kaç yılda bir toplanır?", "3 yılda bir", ["Her yıl", "5 yılda bir", "10 yılda bir"], "rotary-nasil-calisir");
R(2, "Rotary Konvansiyonu ne sıklıkla yapılır?", "Her yıl", ["İki yılda bir", "Beş yılda bir", "On yılda bir"], "rotary-nasil-calisir");
R(3, "Uluslararası Asamble genellikle hangi ayda yapılır?", "Ocak", ["Temmuz", "Ekim", "Nisan"], "rotary-nasil-calisir");
R(2, "Rotary kulüplerini destekleyen küresel çatı kuruluşun adı nedir?", "Rotary International", ["Rotary Vakfı", "Rotary Bölgesi", "Rotary Konseyi"], "rotary-nasil-calisir");
R(1, "Rotary’nin projeleri finanse eden hayır kolu hangisidir?", "Rotary Vakfı", ["Rotary Bankası", "Rotary Fonu A.Ş.", "Rotary Konvansiyonu"], "rotary-vakfi");
R(2, "Rotary kulüpleri yönetim açısından nasıldır?", "Özerk; kendi kararlarını verir", ["Tamamen genel merkeze bağlı", "Devlet tarafından yönetilir", "Guvernör tarafından atanır"], "rotary-nasil-calisir");
R(2, "Rotary’de kulüpler coğrafi olarak hangi birimlerde gruplanır?", "Bölgelerde", ["Eyaletlerde", "Şubelerde", "Federasyonlarda"], "rotary-nasil-calisir");
R(2, "Dünyada yaklaşık kaç Rotary kulübü vardır?", "45.000’i aşkın", ["500 kadar", "5.000 kadar", "1 milyonu aşkın"], "rotary-nedir");
R(2, "Rotary’nin üye sayısı yaklaşık kaçtır?", "1 milyonu aşkın", ["10.000 kadar", "100.000 kadar", "50 milyon"], "rotary-nedir");
R(3, "Rotary’nin genel merkezinde ve ofislerinde yaklaşık kaç kişi çalışır?", "800’ü aşkın", ["50 kadar", "10.000’i aşkın", "100.000 kadar"], "rotary-nasil-calisir");
R(2, "Rotary Vakfı’na yapılan ilk bağış ne kadardı?", "26,50 dolar", ["1 dolar", "100 dolar", "1.000 dolar"], "rotary-vakfi");
R(3, "Rotary Vakfı’na ilk bağışı hangi kulüp yaptı?", "Kansas City Rotary Kulübü", ["Chicago Rotary Kulübü", "Londra Rotary Kulübü", "Ankara Rotary Kulübü"], "rotary-vakfi");
R(2, "Rotary Vakfı bugüne kadar projelere yaklaşık ne kadar harcadı?", "6,5 milyar dolar", ["65 milyon dolar", "650 milyon dolar", "65 milyar dolar"], "rotary-vakfi");
R(2, "Paul Harris Fellow unvanı için Vakfa ne kadar katkı yapılır?", "1.000 dolar", ["100 dolar", "500 dolar", "10.000 dolar"], "rotary-vakfi");
R(3, "Arch Klumph Society için gereken bağış ne kadardır?", "250.000 dolar ve üzeri", ["1.000 dolar", "10.000 dolar", "1 milyon dolar"], "rotary-vakfi");
R(3, "Rotary Vakfı’nın ilk programı neydi?", "Yurt dışında lisansüstü eğitim bursları", ["Çocuk felci aşısı", "Deprem yardımı", "Su kuyuları"], "rotary-vakfi");
R(3, "Programs of Scale ödülünü ilk alan program hangisidir?", "Zambiya’da sıtmayla mücadele programı", ["Hindistan’da okuma programı", "Brezilya’da su programı", "Türkiye’de deprem programı"], "rotary-vakfi");
R(2, "Rotary, kuruluşunun kaçıncı yılında altı kıtada kulübe sahipti?", "16.", ["5.", "50.", "100."], "rotary-nin-hikayesi");
R(2, "Rotary 1921’de anayasasına hangi hedefi ekledi?", "Barışı ve uluslararası iyi niyeti", ["Spor turnuvalarını", "Siyasi temsil", "Ticari reklamı"], "rotary-nin-hikayesi");
R(3, "The Rotarian dergisinin adı 2020’de neye dönüştü?", "Rotary", ["Rotary Today", "Service", "The Wheel"], "rotary-nin-kuruculari");
R(2, "Rotary’nin genel sekreteri aynı zamanda hangi görevi üstlenir?", "CEO (genel müdür)", ["Başkan", "Guvernör", "Sayman"], "rotary-nasil-calisir");
R(3, "Türkiye’de kaç Rotary bölgesi vardır?", "3", ["1", "5", "7"], "turkiyede-rotary");
R(2, "Ankara’daki Rotary kulüpleri hangi bölgededir?", "2430", ["2420", "2440", "2450"], "turkiyede-rotary");
R(3, "Rotary’nin 2025 raporuna göre Türkiye’de yaklaşık kaç Rotary kulübü var?", "250 civarı", ["25 civarı", "1.000 civarı", "5.000 civarı"], "turkiyede-rotary");
R(3, "Hangisi Türkiye’deki Rotary bölgelerinden biri DEĞİLDİR?", "2450", ["2420", "2430", "2440"], "turkiyede-rotary");
R(3, "Türkiye’nin ilk Rotary kulübünün adı nedir?", "Ankara Rotary Kulübü", ["İstanbul Rotary Kulübü", "İzmir Rotary Kulübü", "Anıttepe Rotary Kulübü"], "turkiyede-rotary");
R(2, "Rotary, 2023 depremlerinin ardından hangi ülkede yardım çalışmaları yürüttü?", "Türkiye", ["Japonya", "Şili", "İtalya"], "turkiyede-rotary");
// Çocuk felci
const P = (l, q, ok, w) => Q("rotary", l, q, ok, w, "cocuk-felcine-son");
P(1, "Rotary’nin en bilinen küresel kampanyası hangi hastalığa karşıdır?", "Çocuk felci", ["Grip", "Sıtma", "Kızamık"]);
P(1, "Dünya Çocuk Felci Günü ne zamandır?", "24 Ekim", ["23 Şubat", "13 Mart", "1 Temmuz"]);
P(2, "Çocuk felci bugün kaç ülkede endemik olarak sürüyor?", "2", ["1", "5", "10"]);
P(2, "Hangisi çocuk felcinin hâlâ endemik olduğu ülkelerden biridir?", "Pakistan", ["Hindistan", "Türkiye", "Brezilya"]);
P(2, "Hangisi çocuk felcinin hâlâ endemik olduğu ülkelerden biridir? ", "Afganistan", ["Nijerya", "Mısır", "Endonezya"]);
P(2, "Çocuk felci vakaları 1988’den bu yana yüzde kaç azaldı?", "Yüzde 99,9", ["Yüzde 50", "Yüzde 75", "Yüzde 90"]);
P(3, "1988’de çocuk felci kaç ülkede endemikti?", "125", ["12", "50", "200"]);
P(2, "Çocuk felci en çok hangi yaş grubunu etkiler?", "Beş yaş altındaki çocukları", ["Gençleri", "Yetişkinleri", "Yaşlıları"]);
P(2, "Çocuk felci virüsü genellikle nasıl yayılır?", "Kirli su yoluyla", ["Böcek ısırığıyla", "Güneş ışığıyla", "Yalnızca hayvanlardan"]);
P(3, "Ağızdan alınan çocuk felci aşısının tek dozu ortalama ne kadardır?", "0,15 dolar", ["1,50 dolar", "15 dolar", "150 dolar"]);
P(2, "Rotary’ye göre bir çocuğu çocuk felcine karşı tam korumanın ortalama maliyeti nedir?", "3 dolar", ["30 dolar", "300 dolar", "3.000 dolar"]);
P(3, "Rotary, PolioPlus ile çocuk felcine karşı ne kadardan fazla katkı sağladı?", "2,9 milyar dolar", ["29 milyon dolar", "290 milyon dolar", "29 milyar dolar"]);
P(3, "2024’te kaç doz ağızdan çocuk felci aşısı uygulandı?", "1 milyar", ["1 milyon", "10 milyon", "100 milyar"]);
P(2, "Rotary’nin çocuk felcine karşı ilk projesi hangi ülkede yapıldı?", "Filipinler", ["Hindistan", "Nijerya", "Brezilya"]);
P(3, "Çocuk felci mücadelesini yürüten küresel girişimin kısaltması nedir?", "GPEI", ["NATO", "OPEC", "UEFA"]);
P(2, "Rotary’nin çocuk felcine son verme programının adı nedir?", "PolioPlus", ["Vaccine Now", "Polio Free", "Health Plus"]);

// ───────── G. Rotaract ve Interact ─────────
const T = (l, q, ok, w, link = "rotaract-nedir") => Q("rotaract", l, q, ok, w, link);
T(1, "Rotaract’a katılmak için alt yaş sınırı kaçtır?", "18", ["16", "17", "21"], "rotaract-uyelik-sartlari-ve-yas-siniri");
T(2, "Rotaract’ta bugün zorunlu bir üst yaş sınırı var mı?", "Hayır, kulüpler isterse koyabilir", ["Evet, 25", "Evet, 30", "Evet, 35"], "rotaract-uyelik-sartlari-ve-yas-siniri");
T(3, "Rotaract 1968’de kurulduğunda yaş aralığı neydi?", "17–25", ["12–18", "18–30", "21–40"], "rotaract-uyelik-sartlari-ve-yas-siniri");
T(1, "“Rotaract” adı hangi kelimelerin birleşimidir?", "Rotary + action", ["Rota + tract", "Rotary + actor", "Rotation + contract"]);
T(1, "Rotaract kimler için kurulmuş bir Rotary kulübüdür?", "18 yaş ve üzeri gençler", ["Lise öğrencileri", "Emekliler", "Yalnızca doktorlar"]);
T(1, "Rotaract’ın resmî olmayan mottosu hangisidir?", "Hizmet yoluyla dostluk", ["Kendinden önce hizmet", "Birlikte güçlüyüz", "Önce eğlence"], "rotary-mottolari-ve-degerleri");
T(2, "Rotaract kulüplerini kim yönetir?", "Gençlerin kendisi", ["Sponsor kulübün başkanı", "Bölge guvernörü", "Üniversite rektörü"]);
T(2, "Rotaract kulüplerinin iki türü hangileridir?", "Üniversite tabanlı ve topluluk tabanlı", ["Kadın ve erkek", "Ulusal ve yerel", "Ücretli ve ücretsiz"], "rotaract-uyelik-sartlari-ve-yas-siniri");
T(3, "Üniversite tabanlı Rotaract kulüpleri RI’ye kişi başı yıllık kaç dolar öder?", "5", ["1", "8", "20"], "rotaract-uyelik-sartlari-ve-yas-siniri");
T(3, "Topluluk tabanlı Rotaract kulüpleri RI’ye kişi başı yıllık kaç dolar öder?", "8", ["2", "5", "25"], "rotaract-uyelik-sartlari-ve-yas-siniri");
T(2, "2020’den beri bir Rotaract kulübü sponsor olmadan kurulabilir mi?", "Evet", ["Hayır, asla", "Yalnızca ABD’de", "Yalnızca üniversitelerde"], "rotary-ve-rotaract-farki");
T(3, "2020’den beri bir Rotaract kulübüne kimler sponsor olabilir?", "Rotary ve Rotaract kulüpleri", ["Yalnızca belediyeler", "Yalnızca şirketler", "Yalnızca guvernörler"], "rotary-ve-rotaract-farki");
T(2, "Bir kişi aynı anda hem Rotary hem Rotaract üyesi olabilir mi?", "Evet", ["Hayır", "Yalnızca 25 yaşına kadar", "Yalnızca başkanlar"], "rotary-ve-rotaract-farki");
T(1, "İlk Rotaract kulübü hangi ülkede kuruldu?", "ABD", ["Kanada", "İngiltere", "Türkiye"]);
T(2, "İlk Rotaract kulübü hangi üniversitede kuruldu?", "Kuzey Karolina Üniversitesi Charlotte", ["Harvard", "Oxford", "ODTÜ"]);
T(2, "Rotaract’ın doğum günü olarak kabul edilen tarih hangisidir?", "13 Mart", ["23 Şubat", "24 Ekim", "1 Temmuz"], "dunya-rotaract-haftasi");
T(2, "Rotaract fikri hangi programın başarısından doğdu?", "Interact", ["RYLA", "Gençlik Değişimi", "PolioPlus"]);
T(1, "Interact kulüpleri hangi yaştaki gençler içindir?", "12–18", ["8–12", "18–30", "16–25"], "interact-nedir");
T(2, "Interact kulüpleri her yıl en az kaç proje düzenler?", "2", ["1", "4", "10"], "interact-nedir");
T(2, "“Interact” adı hangi kelimelerin birleşimidir?", "International + action", ["Internet + act", "Interest + action", "Internal + tact"], "interact-nedir");
T(3, "İlk Interact kulübü hangi okulda kuruldu?", "Melbourne Lisesi", ["Chicago Lisesi", "Ankara Fen Lisesi", "Eton Koleji"], "interact-nedir");
T(3, "Dünyada yaklaşık kaç Interact kulübü vardır?", "15.000 civarı", ["150 civarı", "1.500 civarı", "150.000 civarı"], "interact-nedir");
T(3, "Interact kulüpleri yaklaşık kaç ülkede bulunur?", "145", ["14", "45", "245"], "interact-nedir");
T(2, "Rotary neden Interact kulüplerinin listesini yayımlamaz?", "Üyeler reşit olmadığı için", ["Kulüpler gizli olduğu için", "Liste çok uzun olduğu için", "Kulüpler ücretli olduğu için"], "interact-nedir");
T(1, "Rotary ailesinde yaşa göre doğru sıra hangisidir?", "Interact → Rotaract → Rotary", ["Rotary → Interact → Rotaract", "Rotaract → Rotary → Interact", "Interact → Rotary → Rotaract"], "rotary-ve-rotaract-farki");
T(1, "Dünya Rotaract Haftası hangi günü içeren haftada kutlanır?", "13 Mart", ["24 Ekim", "23 Şubat", "1 Temmuz"], "dunya-rotaract-haftasi");
T(2, "Rotaract kulüplerinin bütçesini kim yönetir?", "Rotaract kulübünün kendisi", ["Sponsor Rotary kulübü", "Rotary International", "Bölge guvernörü"]);
T(2, "Rotaract 2018’de kaçıncı yılını kutladı?", "50.", ["25.", "75.", "100."]);
T(1, "Rotaract üyelerine ne denir?", "Rotaractör", ["Rotaryen", "Interactör", "Rotasyoner"]);
T(2, "Rotaract kulüplerinde dönem kaç ay sürer?", "12 ay", ["3 ay", "6 ay", "24 ay"]);
T(2, "Hangisi Rotaract üyeliğinin faydalarından biri sayılır?", "Liderlik deneyimi", ["Vergi muafiyeti", "Ücretsiz seyahat", "Askerlik muafiyeti"], "rotaract-in-faydalari");
T(2, "Rotaract kulüpleri projelerini genellikle neye göre planlar?", "Rotary’nin odak alanlarına", ["Borsa endekslerine", "Spor takvimine", "Seçim takvimine"], "rotaract-ne-is-yapar-proje-ornekleri");
T(3, "Rotaract ile ilgili 2019 kararını hangi kurul aldı?", "Yasama Konseyi", ["Uluslararası Asamble", "Bölge konferansı", "Vakıf mütevellileri"], "rotary-ve-rotaract-farki");
T(3, "RYLA etkinlikleri kimlere yöneliktir?", "Liselilerden genç profesyonellere", ["Yalnızca emeklilere", "Yalnızca guvernörlere", "Yalnızca çocuklara"], "rotary-sozlugu");

// ───────── H. Ankara Anıttepe Rotaract ─────────
const A = (l, q, ok, w, link = "anittepe-rotaract-ta-30-yil") => Q("aa", l, q, ok, w, link);
A(1, "Ankara Anıttepe Rotaract Kulübü hangi yıl kuruldu?", "1996", ["1986", "2006", "2016"]);
A(2, "Anıttepe Rotaract hangi ayda kuruldu?", "Kasım", ["Ocak", "Mayıs", "Temmuz"]);
A(1, "Anıttepe Rotaract’ın sponsor kulübü hangisidir?", "Ankara Anıttepe Rotary Kulübü", ["Ankara Rotary Kulübü", "İstanbul Rotary Kulübü", "Çankaya Rotary Kulübü"]);
A(1, "Anıttepe Rotaract hangi Rotary bölgesindedir?", "2430", ["2420", "2440", "2450"]);
A(1, "Anıttepe Rotaract 2026’da kaçıncı yaşını kutladı?", "30", ["10", "20", "50"]);
A(2, "Anıttepe Rotaract 19 Kasım 2026’da kaçıncı toplantısını yaptı?", "611.", ["111.", "311.", "911."]);
A(1, "Anıttepe Rotaract hangi tür bir Rotaract kulübüdür?", "Topluluk tabanlı", ["Üniversite tabanlı", "Lise kulübü", "Çevrim içi kulüp"], "rotaract-uyelik-sartlari-ve-yas-siniri");
A(2, "Anıttepe Rotaract ne sıklıkla toplanır?", "İki haftada bir", ["Her gün", "Ayda bir", "Yılda bir"], "rotaract-nedir-nasil-katilirim");
A(2, "Anıttepe Rotaract toplantıları hangi gün yapılır?", "Perşembe", ["Pazartesi", "Cumartesi", "Pazar"], "rotaract-nedir-nasil-katilirim");
A(3, "Anıttepe Rotaract toplantıları saat kaçta başlar?", "19.30", ["09.00", "12.30", "23.00"], "rotaract-nedir-nasil-katilirim");
A(2, "Anıttepe Rotaract’a üye olmadan önce kaç toplantıya misafir olarak katılmak gerekir?", "5", ["1", "10", "20"], "rotaract-nedir-nasil-katilirim");
A(1, "Anıttepe Rotaract’a katılmanın ilk adımı nedir?", "Bir toplantıya misafir olmak", ["Sınava girmek", "Mülakat ücreti ödemek", "Referans mektubu almak"], "rotaract-nedir-nasil-katilirim");
A(2, "Anıttepe Rotaract’ta üyelik hangi törenle tamamlanır?", "Rozet töreni", ["Mezuniyet töreni", "Kurdele kesimi", "Yemin töreni"], "rotaract-nedir-nasil-katilirim");
A(3, "Anıttepe Rotaract’ın samimi sohbet buluşmalarının adı nedir?", "Ocakbaşı", ["Çay Saati", "Kahve Molası", "Akşam Sefası"], "rotaract-nedir-nasil-katilirim");
A(2, "Anıttepe Rotaract’ın 2026–27 dönem teması nedir?", "Kalıcı Etki Yarat", ["Birlikte Büyü", "Geleceği Kur", "Hizmetle Parla"]);
A(2, "Anıttepe Rotaract’ın 2026–27 dönem başkanı kimdir?", "Simay Oğuzkurt", ["Can Kılıçaslan", "Selva Tuluy", "Begüm Gözüpek"]);
A(2, "Anıttepe Rotaract’ın 2025–26 dönem başkanı kimdir?", "Can Kılıçaslan", ["Simay Oğuzkurt", "Metehan Can Çırak", "Oğulcan Görgülü"]);
A(3, "2026–27 döneminde Anıttepe Rotaract’ın asbaşkanı kimdir?", "Selva Tuluy", ["Umut Ekin Akkuş", "Oğulcan Görgülü", "Can Kılıçaslan"]);
A(3, "2026–27 döneminde Anıttepe Rotaract’ın sekreteri kimdir?", "Oğulcan Görgülü", ["Selva Tuluy", "Umut Ekin Akkuş", "Simay Oğuzkurt"]);
A(3, "2026–27 döneminde Anıttepe Rotaract’ın saymanı kimdir?", "Umut Ekin Akkuş", ["Oğulcan Görgülü", "Selva Tuluy", "Metehan Can Çırak"]);
A(3, "2025–26 döneminde Anıttepe Rotaract’ın sekreteri kimdi?", "Selva Tuluy", ["Simay Oğuzkurt", "Metehan Can Çırak", "Begüm Gözüpek"]);
A(3, "2025–26 döneminde Anıttepe Rotaract’ın saymanı kimdi?", "Simay Oğuzkurt", ["Selva Tuluy", "Can Kılıçaslan", "Oğulcan Görgülü"]);
A(3, "2025–26 döneminde Anıttepe Rotaract’ın asbaşkanı kimdi?", "Metehan Can Çırak", ["Selva Tuluy", "Umut Ekin Akkuş", "Begüm Gözüpek"]);
A(1, "Anıttepe Rotaract’ın her dönemi açan geleneksel partisinin adı nedir?", "Döneme Merhaba Partisi", ["Yaz Sonu Partisi", "Kış Balosu", "Mezuniyet Gecesi"]);
A(2, "Döneme Merhaba Partisi hangi ayda yapılır?", "Eylül", ["Ocak", "Nisan", "Haziran"]);
A(2, "Döneme Merhaba Partisi 2026’da kaçıncı yılını kutladı?", "20.", ["5.", "10.", "30."]);
A(2, "2026 Döneme Merhaba Partisi’nin teması neydi?", "Vogue", ["Matrix", "Sunset Soirée", "G.O.R.A."]);
["Matrix", "G.O.R.A.", "Sunset Soirée"].forEach((t, i) => A(3, "Hangisi bir Döneme Merhaba Partisi teması olmuştur?" + " ".repeat(i), t, pick(["Titanik", "Uzay Yolu", "Vahşi Batı", "Kayıp Şehir", "Buz Devri"], 3)));
A(1, "Yer Gök Kırmızı Beyaz projesi hangi bayram haftasında yapılır?", "Cumhuriyet Bayramı", ["Ramazan Bayramı", "19 Mayıs", "30 Ağustos"], "rotaract-ne-is-yapar-proje-ornekleri");
A(2, "Yer Gök Kırmızı Beyaz’da 2026’da kaç Türk bayrağı taşındı?", "103", ["29", "100", "1923"], "rotaract-ne-is-yapar-proje-ornekleri");
A(3, "Yer Gök Kırmızı Beyaz’da öğrencilerle hangi müze ziyaret edilir?", "Cumhuriyet Müzesi", ["Anadolu Medeniyetleri Müzesi", "Etnografya Müzesi", "Resim ve Heykel Müzesi"], "rotaract-ne-is-yapar-proje-ornekleri");
A(1, "Balon Perileri projesi hangi bayram haftasında yapılır?", "23 Nisan", ["29 Ekim", "19 Mayıs", "1 Mayıs"], "rotaract-ne-is-yapar-proje-ornekleri");
A(2, "Balon Perileri projesinde çocuklar için ne yapılır?", "Dilek listelerindeki hediyeler okullarına götürülür", ["Balon yarışması düzenlenir", "Kitap yazılır", "Spor turnuvası yapılır"], "rotaract-ne-is-yapar-proje-ornekleri");
A(1, "Yeşili Fark Et! hangi konuda farkındalık yaratır?", "Serebral palsi", ["Çevre kirliliği", "Diyabet", "Göz sağlığı"], "rotaract-ne-is-yapar-proje-ornekleri");
A(1, "Yeşili Fark Et! hangi gün yapılır?", "6 Ekim", ["24 Ekim", "23 Nisan", "13 Mart"], "rotaract-ne-is-yapar-proje-ornekleri");
A(2, "Yeşili Fark Et!’te katılımcılar ne yapar?", "Yeşil giyinir ve fotoğraf paylaşır", ["Ağaç diker", "Yeşil yemek pişirir", "Bisiklet sürer"], "rotaract-ne-is-yapar-proje-ornekleri");
A(2, "Bordo etkinliği hangi ayda yapılır?", "Şubat", ["Ağustos", "Ekim", "Aralık"], "rotaract-ne-is-yapar-proje-ornekleri");
A(2, "Bordo etkinliğinde kimler bir araya gelir?", "Rotaractörler ve Rotaryenler", ["Yalnızca Interactörler", "Yalnızca öğretmenler", "Yalnızca sporcular"], "rotaract-ne-is-yapar-proje-ornekleri");
A(3, "Bordo gecesinde hangi etkinlikler yapılır?", "Paint&Drink ve ödüllü trivia", ["Karaoke ve dans yarışması", "Satranç turnuvası", "Yemek yarışması"], "rotaract-ne-is-yapar-proje-ornekleri");
A(2, "Bordo etkinliğinin geliri nereye aktarılır?", "Kulübün hizmet projelerine", ["Bir spor kulübüne", "Üyelerin tatiline", "Bir şirkete"], "rotaract-ne-is-yapar-proje-ornekleri");
A(1, "Anıttepe Rotaract her yıl 24 Ekim’de hangi günü destekler?", "Dünya Çocuk Felci Günü", ["Dünya Kitap Günü", "Dünya Su Günü", "Öğretmenler Günü"], "rotaract-ne-is-yapar-proje-ornekleri");
A(2, "Anıttepe Rotaract’ta yönetim kurulu her yıl hangi tarihte değişir?", "1 Temmuz", ["1 Ocak", "1 Eylül", "19 Mayıs"], "rotary-nasil-calisir");
A(2, "Anıttepe Rotaract’ın kuruluş yıl dönümü hangi ayda kutlanır?", "Kasım", ["Şubat", "Haziran", "Eylül"]);
A(2, "Kulüp başkanının dönemi anlattığı yayının adı nedir?", "Başkan Mektubu", ["Kulüp Gazetesi", "Rotary Postası", "Ayın Haberi"]);
A(1, "Anıttepe Rotaract’ın Instagram hesabı hangisidir?", "@anitteperotaract", ["@ankararotaract", "@rotaractanittepe", "@anittepe1996"]);
A(1, "Anıttepe Rotaract hangi şehirdedir?", "Ankara", ["İstanbul", "İzmir", "Eskişehir"]);
A(2, "Hangisi Anıttepe Rotaract’ın geleneksel projelerinden biridir?", "Balon Perileri", ["Kar Kardeşliği", "Deniz Feneri", "Mavi Kapak"], "rotaract-ne-is-yapar-proje-ornekleri");
A(2, "Hangisi Anıttepe Rotaract’ın geleneksel projelerinden biridir? ", "Yer Gök Kırmızı Beyaz", ["Mavi Bisiklet", "Yeşil Yol", "Turuncu Gece"], "rotaract-ne-is-yapar-proje-ornekleri");
A(2, "Hangisi Anıttepe Rotaract’ın geleneksel projelerinden biridir?  ", "Bordo", ["Lacivert", "Mor Gece", "Gümüş Balo"], "rotaract-ne-is-yapar-proje-ornekleri");
A(3, "Anıttepe Rotaract kaç yılında 20. Döneme Merhaba Partisi’ni düzenledi?", "2026", ["2016", "2020", "2030"]);
A(2, "Anıttepe Rotaract üyeleri ağırlıklı olarak hangi yaş aralığındadır?", "18–30", ["12–18", "40–60", "60 ve üzeri"], "rotaract-nedir-nasil-katilirim");
A(3, "Anıttepe Rotaract’ın kulüp e-posta adresi hangi yıl ile biter?", "1996", ["2006", "2016", "2026"]);
A(2, "Anıttepe Rotaract’ın misafir başvuru formu nerededir?", "Kulübün internet sitesinde", ["Bir gazete ilanında", "Belediye binasında", "Bir radyo programında"], "rotaract-nedir-nasil-katilirim");

// ───────── I. Ankara Anıttepe Rotaract (ek) ─────────
A(1, "Anıttepe Rotaract toplantıları nerede yapılır?", "HybridHub", ["Atakule", "Kızılay Meydanı", "ODTÜ Kültür Merkezi"], "rotaract-nedir-nasil-katilirim");
A(1, "Anıttepe Rotaract’ın sloganı hangisidir?", "30 yıldır hizmet yoluyla dostluk", ["Birlikte daha güçlüyüz", "Önce eğlence, sonra iş", "Gençlik geleceğimizdir"]);
A(2, "Anıttepe Rotaract hukuken hangi yapıda çalışır?", "Dernek", ["Şirket", "Vakıf üniversitesi", "Kamu kurumu"]);
A(1, "Anıttepe Rotaract’ta üye olmak için öğrenci olmak şart mı?", "Hayır", ["Evet, yalnızca öğrenciler", "Yalnızca lisans öğrencileri", "Yalnızca ODTÜ öğrencileri"], "rotaract-nedir-nasil-katilirim");
A(2, "Anıttepe Rotaract’a misafir olarak gelmek üyelik taahhüdü doğurur mu?", "Hayır", ["Evet, hemen üye olunur", "Evet, aidat ödenir", "Evet, bir yıl bağlanılır"], "rotaract-nedir-nasil-katilirim");
A(2, "Misafir başvurusuna kim yanıt verir?", "Üyelik komitesi", ["Bölge guvernörü", "Sponsor Rotary kulübü", "Rotary International"], "rotaract-nedir-nasil-katilirim");
A(2, "Anıttepe Rotaract toplantısına ilk kez gelen misafiri kim karşılar?", "Kulüp üyelerinden biri", ["Bölge guvernörü", "Bir güvenlik görevlisi", "Kimse karşılamaz"], "rotaract-nedir-nasil-katilirim");
A(2, "Anıttepe Rotaract’ta üyelik sürecinin ikinci adımı nedir?", "Rotary’yi tanımak", ["Rozet töreni", "Aidat ödemek", "Sınava girmek"], "rotaract-nedir-nasil-katilirim");
A(2, "Anıttepe Rotaract’ta üyelik sürecinin son adımı nedir?", "Rozet töreni", ["Misafir olmak", "Başvuru formu", "Mülakat"], "rotaract-nedir-nasil-katilirim");
A(2, "Anıttepe Rotaract’ta üyelik süreci kaç adımdan oluşur?", "5", ["2", "8", "10"], "rotaract-nedir-nasil-katilirim");
A(1, "Hangisi Anıttepe Rotaract’ın komitelerinden biridir?", "Afet Komitesi", ["Spor Komitesi", "Finans Komitesi", "Turizm Komitesi"]);
A(1, "Hangisi Anıttepe Rotaract’ın komitelerinden biridir? ", "Hobi Komitesi", ["Reklam Komitesi", "Satış Komitesi", "Moda Komitesi"]);
A(2, "Hangisi Anıttepe Rotaract’ın komitelerinden biridir?  ", "Meslek Hizmetleri Komitesi", ["Borsa Komitesi", "Seyahat Komitesi", "Müzik Komitesi"]);
A(2, "Hangisi Anıttepe Rotaract’ın komitelerinden biri DEĞİLDİR?", "Spor Komitesi", ["Uluslararası Hizmetler Komitesi", "Kulüp Hizmetleri Komitesi", "Hizmet Projeleri Komitesi"]);
A(2, "Kulübün tanıtımından ve sosyal medyasından hangi komite sorumludur?", "Halkla İlişkiler ve Tanıtım Komitesi", ["Afet Komitesi", "Hobi Komitesi", "Meslek Hizmetleri Komitesi"]);
A(2, "Yeni üye kazanmak hangi komitenin görevidir?", "Üyelik ve Üyeliği Geliştirme Komitesi", ["Afet Komitesi", "Uluslararası Hizmetler Komitesi", "Hobi Komitesi"]);
A(2, "Başka ülkelerden kulüplerle ortak projeler hangi komitenin alanıdır?", "Uluslararası Hizmetler Komitesi", ["Kulüp Hizmetleri Komitesi", "Afet Komitesi", "Meslek Hizmetleri Komitesi"]);
A(2, "Kariyer ve meslek odaklı etkinlikler hangi komitenin alanıdır?", "Meslek Hizmetleri Komitesi", ["Hobi Komitesi", "Afet Komitesi", "Halkla İlişkiler ve Tanıtım Komitesi"]);
A(2, "HİTK kısaltması hangi komiteyi ifade eder?", "Halkla İlişkiler ve Tanıtım Komitesi", ["Hizmet ve İletişim Komitesi", "Hobi ve İlgi Komitesi", "Haber ve İnternet Komitesi"]);
A(1, "Anıttepe Rotaract yönetim kurulunda hangisi bir görev DEĞİLDİR?", "Genel müdür", ["Başkan", "Sekreter", "Sayman"]);
A(2, "Anıttepe Rotaract’ta yoklamayı tutmak kimin görevidir?", "Sekreter", ["Sayman", "Asbaşkan", "Hobi Komitesi Başkanı"]);
A(2, "Anıttepe Rotaract’ta aidatları kim takip eder?", "Sayman", ["Sekreter", "Asbaşkan", "Afet Komitesi Başkanı"]);
A(3, "2025–26 döneminde Anıttepe Rotaract’ın geçmiş dönem başkanı kimdi?", "Begüm Gözüpek", ["Selva Tuluy", "Simay Oğuzkurt", "Metehan Can Çırak"]);
A(3, "2026–27 döneminde Anıttepe Rotaract’ın yönetim kurulu üyesi kimdir?", "Can Kılıçaslan", ["Selva Tuluy", "Begüm Gözüpek", "Metehan Can Çırak"]);
A(1, "Döneme Merhaba Partisi kimleri bir araya getirir?", "Farklı kulüplerden Rotaractörleri", ["Yalnızca Rotaryenleri", "Yalnızca Interactörleri", "Yalnızca sponsorları"], "anittepe-rotaract-ta-30-yil");
A(3, "18. Döneme Merhaba Partisi’nin teması neydi?", "Sunset Soirée", ["Vogue", "Matrix", "G.O.R.A."], "rotaract-ne-is-yapar-proje-ornekleri");
A(2, "Bordo hangi tür bir projedir?", "Kaynak geliştirme", ["Farkındalık", "Toplum hizmeti", "Uluslararası hizmet"], "rotaract-ne-is-yapar-proje-ornekleri");
A(2, "Yeşili Fark Et! hangi tür bir projedir?", "Farkındalık", ["Kaynak geliştirme", "Kulüp hayatı", "Meslek hizmeti"], "rotaract-ne-is-yapar-proje-ornekleri");
A(2, "Balon Perileri hangi tür bir projedir?", "Toplum hizmeti", ["Kaynak geliştirme", "Kulüp hayatı", "Farkındalık"], "rotaract-ne-is-yapar-proje-ornekleri");
A(2, "Döneme Merhaba Partisi hangi tür bir etkinliktir?", "Kulüp hayatı", ["Toplum hizmeti", "Farkındalık", "Afet yardımı"], "rotaract-ne-is-yapar-proje-ornekleri");
A(2, "Yer Gök Kırmızı Beyaz hangi tür bir projedir?", "Toplum hizmeti", ["Kaynak geliştirme", "Kulüp hayatı", "Meslek hizmeti"], "rotaract-ne-is-yapar-proje-ornekleri");
A(2, "Yer Gök Kırmızı Beyaz’da öğrencilerle hangi tarihî bina ziyaret edilir?", "Birinci Meclis binası", ["Anıtkabir Kulesi", "Topkapı Sarayı", "Dolmabahçe Sarayı"], "rotaract-ne-is-yapar-proje-ornekleri");
A(2, "Yer Gök Kırmızı Beyaz’da Türk bayraklarının yanında hangi bayraklar taşındı?", "Atatürk bayrakları", ["Rotary bayrakları", "Okul bayrakları", "Spor kulübü bayrakları"], "rotaract-ne-is-yapar-proje-ornekleri");
A(3, "Yer Gök Kırmızı Beyaz’da 2026’da kaç Atatürk bayrağı taşındı?", "103", ["29", "81", "1919"], "rotaract-ne-is-yapar-proje-ornekleri");
A(2, "Balon Perileri’nde hediyeler neye göre hazırlanır?", "Çocukların dilek listelerine", ["Bütçeye göre rastgele", "Üyelerin zevkine", "Mağaza kampanyalarına"], "rotaract-ne-is-yapar-proje-ornekleri");
A(3, "Balon Perileri afişinde adı geçen okul hangisidir?", "Dostlar Tepecik İlkokulu", ["Anıttepe Ortaokulu", "Kızılay İlkokulu", "Çankaya Lisesi"], "rotaract-ne-is-yapar-proje-ornekleri");
A(3, "Yeşili Fark Et! afişindeki slogan hangisidir?", "Farkındalığa yeşil ışık yak", ["Yeşil düşün, yeşil yaşa", "Doğaya saygı", "Yeşil bir gelecek"], "rotaract-ne-is-yapar-proje-ornekleri");
A(2, "Bordo gecesi hangi iki grubu buluşturur?", "Rotaractörleri ve Rotaryenleri", ["Öğrencileri ve öğretmenleri", "Sporcuları ve hakemleri", "Sanatçıları ve galericileri"], "rotaract-ne-is-yapar-proje-ornekleri");
A(2, "Anıttepe Rotaract’ın Dünya Çocuk Felci Günü’ndeki amacı nedir?", "Aşının önemine dikkat çekmek", ["Spor turnuvası düzenlemek", "Kitap toplamak", "Ağaç dikmek"], "rotaract-ne-is-yapar-proje-ornekleri");
A(2, "Başkan Mektubu’nun ilk sayısı hangi ayda yayımlandı?", "Eylül", ["Ocak", "Nisan", "Haziran"]);
A(3, "Başkan Mektubu’nun ilk sayısı hangi ayları kapsar?", "Temmuz–Ağustos", ["Ocak–Şubat", "Mart–Nisan", "Kasım–Aralık"]);
A(2, "Anıttepe Rotaract’ın 611. toplantısı dönemin kaçıncı toplantısıydı?", "12.", ["1.", "6.", "24."]);
A(3, "Eylül 2026’da kulübü ziyaret eden Bölge Rotaract Temsilcisi Yardımcısı kimdir?", "Mert Toktaş", ["Alper Abacıgil", "Can Kılıçaslan", "Selva Tuluy"]);
A(3, "2026–27 döneminde Rotaract Bölge 2430’un Bölge Rotaract Temsilcisi kimdir?", "Alper Abacıgil", ["Mert Toktaş", "Simay Oğuzkurt", "Begüm Gözüpek"]);
A(2, "Anıttepe Rotaract’ın e-posta adresi hangisidir?", "anitteperotaract1996@gmail.com", ["anittepe@rotary.org", "info@rotaract.com", "rotaract2430@gmail.com"]);
A(2, "Anıttepe Rotaract’ın internet sitesi hangisidir?", "anitteperotaract.org", ["rotaract.com.tr", "anittepe.org", "ankararotary.org"]);
A(2, "Kulübün internet sitesinde hangi bölüm yoktur?", "Online mağaza", ["Blog", "Misafir başvurusu", "Üye paneli"]);
A(2, "Anıttepe Rotaract üyeleri panelde neyi takip edebilir?", "Yoklama ve aidat durumunu", ["Borsa fiyatlarını", "Uçuş saatlerini", "Hava durumunu"]);
A(1, "Anıttepe Rotaract hangi Rotary ailesinin parçasıdır?", "Rotary International", ["Lions Club", "Kiwanis", "Red Cross"]);
A(2, "Anıttepe Rotaract’ın kurulduğu ay hangi gelenekle kutlanır?", "Kuruluş yıl dönümü", ["Döneme Merhaba", "Bordo", "Balon Perileri"]);
A(1, "Anıttepe Rotaract’ın toplantıları hangi şehirde yapılır?", "Ankara", ["İstanbul", "Konya", "Antalya"]);
A(2, "Anıttepe Rotaract’ın 2026–27 dönemine adını veren tema hangisidir?", "Kalıcı Etki Yarat", ["Hizmetle Büyü", "Birlikte Değiştir", "Işığını Paylaş"]);

// ───────── J. Rotaract (ek) ─────────
T(1, "Rotaract kulüplerinin bağlı olduğu uluslararası kuruluş hangisidir?", "Rotary International", ["UNICEF", "Kızılay", "AIESEC"]);
T(1, "Rotaract’a katılmak için öğrenci olmak şart mı?", "Hayır", ["Evet", "Yalnızca lisansüstü", "Yalnızca üniversite birinci sınıf"], "rotaract-uyelik-sartlari-ve-yas-siniri");
T(2, "Rotaract kulüplerinde başkan ne kadar süreyle görev yapar?", "1 yıl", ["6 ay", "3 yıl", "Ömür boyu"], "rotaract-in-faydalari");
T(2, "Rotaract kulüplerinde yönetim kurulu nasıl belirlenir?", "Üyeler arasından seçilir", ["Rotary atar", "Kurayla belirlenir", "En yaşlı üyeler olur"], "rotaract-in-faydalari");
T(2, "Rotaract’ta Rotary dönemi hangi tarihte başlar?", "1 Temmuz", ["1 Ocak", "13 Mart", "1 Eylül"], "rotary-nasil-calisir");
T(2, "Rotaract kulüpleri için 2022’de hangi ücret kaldırıldı?", "50 dolarlık kuruluş ücreti", ["Aylık aidat", "Konvansiyon ücreti", "Rozet ücreti"], "rotaract-uyelik-sartlari-ve-yas-siniri");
T(2, "Bir bölgedeki Rotaract kulüplerini temsil eden kişiye ne denir?", "Bölge Rotaract Temsilcisi", ["Guvernör", "Rotary başkanı", "Mütevelli"], "rotary-sozlugu");
T(2, "Rotaract Bölge 2430’un kulüpleri hangi ülkelerdedir?", "Türkiye ve Azerbaycan", ["Yalnızca Türkiye", "Türkiye ve Yunanistan", "Türkiye ve Gürcistan"]);
T(3, "Rotaract Bölge 2430’da yaklaşık kaç Rotaract kulübü vardır?", "50 civarı", ["10 civarı", "150 civarı", "500 civarı"]);
T(2, "Rotaract Bölge 2430’un internet sitesi hangisidir?", "2430rotaract.org", ["rotaract.com", "rotaract2430.gov.tr", "my.rotaract.org"]);
T(2, "Rotary International’ın Rotaract’ı tanımladığı üç amaç hangileridir?", "Fikir alışverişi, liderlik gelişimi ve hizmet ederken eğlenmek", ["Para kazanmak, seyahat ve spor", "Siyaset, ticaret ve reklam", "Sınav, diploma ve iş"]);
T(1, "Hangisi bir Rotaract kulübünün yaptığı işlerden biri DEĞİLDİR?", "Siyasi kampanya yürütmek", ["Toplum hizmeti projesi", "Farkındalık kampanyası", "Bağış etkinliği"], "rotaract-ne-is-yapar-proje-ornekleri");
T(2, "Hangisi Rotaract’ın kazandırdığı becerilerden biridir?", "Proje yönetimi", ["Pilotluk ehliyeti", "Doktorluk diploması", "Avukatlık ruhsatı"], "rotaract-in-faydalari");
T(2, "Hangisi Rotaract’ın kazandırdığı becerilerden biridir? ", "Topluluk önünde konuşma", ["Cerrahi beceri", "Gemi kaptanlığı", "Noterlik"], "rotaract-in-faydalari");
T(1, "Rotaract’ta yeni üye olunca ne takılır?", "Kulüp rozeti", ["Madalya", "Diploma", "Kol bandı"], "rotary-sozlugu");
T(1, "Rotaract kulübünün düzenli toplantısına ne denir?", "Mutat toplantı", ["Genel kurul", "Konvansiyon", "Asamble"], "rotary-sozlugu");
T(2, "Rotaract kulüpleri Rotary Vakfı’na bağış yapabilir mi?", "Evet", ["Hayır", "Yalnızca ABD’de", "Yalnızca 30 yaş üstü üyeler"], "rotary-vakfi");
T(2, "Rotaract’ta “sponsor kulüp” ne yapar?", "Rehberlik eder ve hizmette ortak olur", ["Kulübü yönetir", "Aidatları belirler", "Üyeleri seçer"], "rotaract-nedir");
T(2, "Dünya Rotaract Haftası’nı kim belirledi?", "Rotary International Yönetim Kurulu", ["Birleşmiş Milletler", "UNESCO", "Bir Rotaract kulübü"], "dunya-rotaract-haftasi");
T(2, "Dünya Rotaract Haftası’nda kulüpler genellikle ne yapar?", "Hizmet projeleri ve tanıtım etkinlikleri", ["Seçim kampanyası", "Spor ligi", "Kapanış töreni"], "dunya-rotaract-haftasi");
T(2, "İlk Rotaract kulübü ilk kurulduğunda kimler içindi?", "Üniversite çağındaki gençler ve genç profesyoneller", ["Emekliler", "İlkokul öğrencileri", "Yalnızca öğretmenler"], "rotaract-nedir");
T(2, "Interact kulüplerine kim mentorluk yapar?", "Sponsor Rotary kulübü", ["Belediye", "Okul müdürü", "Bir Rotaract kulübü"], "interact-nedir");
T(2, "Interact kulüplerinin yıllık iki projesinden biri neyi amaçlar?", "Uluslararası anlayışı geliştirmeyi", ["Para kazanmayı", "Sınav başarısını", "Spor turnuvasını"], "interact-nedir");
T(2, "Hangisi Interact’la ilgili bir Rotary etkinliğidir?", "Dünya Interact Haftası", ["Dünya Kitap Fuarı", "Olimpiyat Oyunları", "Avrupa Müzik Yarışması"], "interact-nedir");
T(2, "Hangisi Rotary’nin gençlik programlarından biri DEĞİLDİR?", "Erasmus", ["Interact", "RYLA", "Rotary Gençlik Değişimi"], "rotary-sozlugu");
T(1, "18 yaşını dolduran bir Interactör hangi kulübe geçebilir?", "Rotaract", ["Interact’ta kalmak zorundadır", "Lions", "Kiwanis"], "interact-nedir");
T(2, "Rotaract kulüpleri projelerini kimlerle birlikte yapabilir?", "Rotary kulüpleri ve diğer Rotaract kulüpleri", ["Yalnızca kendi üyeleri", "Yalnızca devlet", "Hiç kimseyle"], "rotaract-ne-is-yapar-proje-ornekleri");
T(2, "Rotaract’ta yönetim kurulu görevleri ne sıklıkla değişir?", "Her yıl", ["Her ay", "Beş yılda bir", "Hiç değişmez"], "rotaract-in-faydalari");
T(2, "Hangisi Rotaract’ta sık görülen bir proje fikridir?", "Kan bağışı günü", ["Reklam ajansı kurmak", "Borsa yatırımı", "Siyasi miting"], "rotaract-ne-is-yapar-proje-ornekleri");
T(2, "Hangisi Rotaract’ta sık görülen bir proje fikridir? ", "Ağaç dikimi ve atık toplama", ["Kumarhane gecesi", "Emlak satışı", "Seçim anketi"], "rotaract-ne-is-yapar-proje-ornekleri");
T(1, "Rotaract kulüpleri kâr amacı güder mi?", "Hayır, gönüllü hizmet kulübüdür", ["Evet, şirket gibi çalışır", "Yalnızca yaz aylarında", "Yalnızca üyeler için"], "rotaract-nedir");
T(2, "Rotaract kulüpleri hangi kurallara göre çalışır?", "Kendi tüzüklerine ve Rotary kurallarına", ["Yalnızca sponsorun isteğine", "Hiçbir kurala", "Yalnızca okul kurallarına"], "rotaract-uyelik-sartlari-ve-yas-siniri");
T(3, "Rotaract’ın ilk kulübüne hangi Rotary kulübü sponsor oldu?", "Charlotte North Rotary Kulübü", ["Chicago Rotary Kulübü", "Londra Rotary Kulübü", "Ankara Rotary Kulübü"], "rotaract-nedir");
T(2, "Rotaractörler genellikle hangi büyük bölgesel etkinliklerde buluşur?", "Bölge toplantıları ve konferanslarında", ["Olimpiyatlarda", "Seçim sandıklarında", "Futbol maçlarında"], "rotaract-in-faydalari");
T(2, "Rotaract üyeliği özgeçmişte hangi deneyim olarak yer alabilir?", "Gönüllülük ve liderlik deneyimi", ["Askerlik", "Yüksek lisans", "Tam zamanlı iş"], "rotaract-in-faydalari");

// ───────── K. Rotaract Bölge 2430 (2430rotaract.org, 2026–27) ─────────
const D = (l, q, ok, w) => Q("rotaract", l, q, ok, w, null);
D(1, "Rotary Bölge 2430’un merkezi hangi şehirdir?", "Ankara", ["İstanbul", "İzmir", "Antalya"]);
D(2, "2026–27 döneminde Rotaract Bölge 2430’da kaç kulüp var?", "53", ["23", "83", "153"]);
D(2, "Rotaract Bölge 2430’un kulüpleri Türkiye’de kaç şehirde bulunur?", "11", ["3", "25", "81"]);
D(1, "Rotaract Bölge 2430’da en çok kulübün bulunduğu şehir hangisidir?", "Ankara", ["Antalya", "Adana", "Eskişehir"]);
D(2, "Ankara’da kaç Rotaract kulübü var?", "19", ["5", "9", "39"]);
D(3, "Ankara’dan sonra en çok Rotaract kulübünün bulunduğu il hangisidir?", "Antalya", ["Konya", "Kayseri", "Hatay"]);
D(2, "Rotaract Bölge 2430’un Türkiye dışındaki kulübü hangi şehirdedir?", "Bakü", ["Tiflis", "Lefkoşa", "Atina"]);
D(3, "Bakü’deki Rotaract kulübünün adı nedir?", "Baku Khazar", ["Baku Flame", "Baku Caspian", "Baku Old City"]);
D(1, "Bakü hangi ülkenin başkentidir?", "Azerbaycan", ["Gürcistan", "Kazakistan", "Türkmenistan"]);
D(2, "Rotaract Bölge 2430’daki kulüpler kaç gruba ayrılır?", "11", ["3", "7", "20"]);
D(2, "Bölge 2430’da kulüpler hangi ölçüte göre gruplara ayrılır?", "Coğrafi yakınlık", ["Kuruluş yılı", "Üye sayısı", "Kura"]);
D(2, "Bölgede her grubun sorumlusu kimdir?", "Bir BRT yardımcısı", ["Bir Rotary guvernörü", "En eski kulübün başkanı", "Bölge saymanı"]);
D(2, "Bölge Rotaract Temsilcisini (BRT) kim seçer?", "Kulüpler", ["Rotary International", "Bölge guvernörü", "Sponsor Rotary kulübü"]);
D(1, "BRT kısaltmasının açılımı nedir?", "Bölge Rotaract Temsilcisi", ["Başkan Rotaract Temsilcisi", "Bölge Rotary Toplantısı", "Birlik Rotaract Takımı"]);
D(2, "Ankara Anıttepe Rotaract bölgede hangi gruptadır?", "1. grup", ["3. grup", "7. grup", "11. grup"]);
D(3, "Baku Khazar Rotaract Kulübü bölgede hangi gruptadır?", "8. grup", ["1. grup", "4. grup", "11. grup"]);
D(3, "Eskişehir’deki Rotaract kulüpleri hangi gruptadır?", "11. grup", ["1. grup", "2. grup", "7. grup"]);
D(3, "Antalya’daki Rotaract kulüpleri hangi gruptadır?", "7. grup", ["1. grup", "4. grup", "10. grup"]);
D(3, "Mersin’deki Rotaract kulüpleri hangi gruptadır?", "4. grup", ["2. grup", "7. grup", "9. grup"]);
D(3, "Gaziantep’teki Rotaract kulüpleri hangi gruptadır?", "9. grup", ["3. grup", "5-6. grup", "10. grup"]);
D(2, "Bölge 2430’da kulüplerin en çok toplandığı gün hangisidir?", "Perşembe", ["Pazartesi", "Cumartesi", "Pazar"]);
D(2, "Hangi Rotaract kulübü toplantılarını çevrim içi (Zoom) yapar?", "Anadolu Evrensel", ["Ankara Anıttepe", "Ankara Ulus", "Gazi"]);
D(2, "“Toros” Rotaract Kulübü hangi şehirdedir?", "Mersin", ["Adana", "Antalya", "Konya"]);
D(2, "“Kızkalesi” Rotaract Kulübü hangi ildedir?", "Mersin", ["Antalya", "Samsun", "Hatay"]);
D(2, "“İlkadım 1919” Rotaract Kulübü hangi şehirdedir?", "Samsun", ["Amasya", "Ankara", "Eskişehir"]);
D(2, "“Yesemek” Rotaract Kulübü hangi şehirdedir?", "Gaziantep", ["Adana", "Mersin", "Kayseri"]);
D(2, "“Aspendos” Rotaract Kulübü hangi şehirdedir?", "Antalya", ["Mersin", "Adana", "Konya"]);
D(2, "“Yazılıkaya” Rotaract Kulübü hangi şehirdedir?", "Eskişehir", ["Ankara", "Kayseri", "Samsun"]);
D(2, "“Yeşilırmak” Rotaract Kulübü hangi ildedir?", "Amasya", ["Samsun", "Eskişehir", "Konya"]);
D(2, "“Çukurova” Rotaract Kulübü hangi şehirdedir?", "Adana", ["Gaziantep", "Hatay", "Mersin"]);
D(2, "“Meram” Rotaract Kulübü hangi şehirdedir?", "Konya", ["Kayseri", "Eskişehir", "Ankara"]);
D(2, "Hatay’daki Rotaract kulübünün adı nedir?", "Antakya", ["İskenderun", "Defne", "Samandağ"]);
D(2, "Hangisi Gaziantep’teki Rotaract kulüplerinden biridir?", "İpekyolu", ["Kaleiçi", "Atakum", "Yazılıkaya"]);
D(2, "Hangisi Antalya’daki Rotaract kulüplerinden biridir?", "Perge", ["Canik", "Gordion", "Alleben"]);
D(2, "Hangisi Samsun’daki Rotaract kulüplerinden biridir?", "Atakum", ["Falez", "Kavaklık", "Tarsus"]);
D(2, "Hangisi Eskişehir’deki Rotaract kulüplerinden biridir?", "Gordion", ["Kocatepe", "Seyhan", "Kaleiçi"]);
D(2, "Hangisi Ankara’daki Rotaract kulüplerinden biridir?", "Kavaklıdere", ["Kaleiçi", "Atakum", "Gordion"]);
D(2, "Hangisi Ankara’daki Rotaract kulüplerinden biridir? ", "Ulus", ["Perge", "Toros", "Alleben"]);
D(2, "Hangisi Mersin’deki Rotaract kulüplerinden biridir?", "Tarsus", ["Alanya", "Canik", "Yesemek"]);
D(1, "Rotaract Bölge Asamblesi’nin amacı nedir?", "Yeni döneme hazırlanmak", ["Dönemi kapatmak", "Yeni kulüp kurmak", "Bağış toplamak"]);
D(2, "Rotaract Bölge Asamblesi genellikle hangi ayda yapılır?", "Mart", ["Temmuz", "Ekim", "Aralık"]);
D(1, "Rotaract Bölge Konferansı dönemin hangi buluşmasıdır?", "Kapanış buluşması", ["Açılış partisi", "Kuruluş toplantısı", "Seçim günü"]);
D(2, "Rotaract Bölge Konferansı genellikle hangi ayda yapılır?", "Mayıs", ["Ağustos", "Kasım", "Ocak"]);
D(2, "Asamble kimlere görevleri için hazırlık sağlar?", "Başkan, sekreter, sayman ve komite başkanlarına", ["Yalnızca yeni üyelere", "Yalnızca Rotaryenlere", "Yalnızca misafirlere"]);
D(3, "39. Rotaract Asamblesi’nin adı nedir?", "Asamble Infinity", ["Asamble Phoenix", "Asamble Horizon", "Asamble Legacy"]);
D(3, "Asamble Infinity’nin teması nedir?", "Geçmişten geleceğe sınırsız etki", ["Birlikte daha güçlü", "Kalıcı etki yarat", "Geleceği bugün kur"]);
D(3, "Asamble Infinity hangi şehirde yapılacak?", "Antalya", ["Ankara", "Mersin", "Eskişehir"]);
D(3, "Asamble Infinity’yi hangi kulüp düzenliyor?", "Ankara Rotaract Kulübü", ["Ankara Anıttepe Rotaract Kulübü", "Mersin Rotaract Kulübü", "Antalya Rotaract Kulübü"]);
D(3, "38. Rotaract Konferansı’na hangi kulüp ev sahipliği yapıyor?", "Mersin Rotaract Kulübü", ["Ankara Rotaract Kulübü", "Adana Rotaract Kulübü", "Samsun Rotaract Kulübü"]);
D(2, "Bölge Konferansı’nda öne çıkan projelere ne olur?", "Tanınır ve ödüllendirilir", ["Kapatılır", "Başka bölgeye devredilir", "Hiçbir şey olmaz"]);
D(2, "Rotary Bölge 2420 hangi bölgeyi kapsar?", "İstanbul, Trakya, Kocaeli ve Yalova", ["Ege ve Güney Marmara", "İç Anadolu", "Karadeniz"]);
D(2, "Rotary Bölge 2440 hangi bölgeyi kapsar?", "Ege ve Güney Marmara", ["İstanbul ve Trakya", "Doğu Anadolu", "Akdeniz"]);
D(2, "Rotaract Bölge 2430’un Instagram hesabı hangisidir?", "@2430rotaract", ["@rotaract2430tr", "@rotaractturkiye", "@bolge2430"]);
D(2, "Rotary Bölge 2430’un internet sitesi hangisidir?", "rotary2430.org.tr", ["rotary.com.tr", "2430rotary.com", "rotaryturkiye.org"]);
D(2, "Bölge 2430’da Rotary kulüplerinin Rotaract ve Interact kulüplerine karşı rolü nedir?", "Sponsor ve mentor", ["Rakip", "Denetçi şirket", "Hiçbir rolü yok"]);
D(2, "Bölge sitesindeki “bu haftaki toplantılar” listesi nereden oluşturulur?", "Kulüplerin My Rotary’deki kayıtlarından", ["Instagram paylaşımlarından", "Gazete ilanlarından", "Rastgele"]);
D(1, "Şehrinde Rotaract kulübü olmayan biri ne yapabilir?", "Bölge ekibine yazıp yeni kulüp kurabilir", ["Hiçbir şey yapamaz", "Interact’a katılmak zorundadır", "Başka bölgeye taşınmalıdır"]);
D(3, "2026–27 döneminde Bölge 2430’da Halkla İlişkiler ve Tanıtım’dan sorumlu BRT yardımcısı kimdir?", "Can Kılıçaslan", ["Mert Toktaş", "Alper Abacıgil", "Batuhan Sönmez"]);
D(3, "2026–27 döneminde Bölge 2430’un saymanı kimdir?", "Emre Kaan Kocaman", ["Ekin Çoşkun", "Neslihan Doğan", "Mithat Şakar"]);
D(3, "Bölge 2430’un 1. grubundan sorumlu BRT yardımcısı kimdir?", "Mert Toktaş", ["Mert Üstek", "Asya Büyükerk", "Serenay Karakoç"]);
D(3, "2027–28 döneminde Rotaract Bölge 2430’un Bölge Rotaract Temsilcisi kim olacak?", "Mert Keleş", ["Alper Abacıgil", "Mert Toktaş", "Mert Üstek"]);
D(3, "2026–27 döneminin BRT’si Alper Abacıgil’den sonra görevi kim devralacak?", "Mert Keleş", ["Mert Toktaş", "Batuhan Sönmez", "Emre Kaan Kocaman"]);
D(3, "Asamble Infinity hangi dönemin BRT’sinin dönemine hazırlık asamblesidir?", "Mert Keleş (2027–28)", ["Alper Abacıgil (2026–27)", "Mert Toktaş (2027–28)", "Can Kılıçaslan (2026–27)"]);
D(2, "Bölge takviminde hangisi bir organizasyon türü DEĞİLDİR?", "Seçim", ["Parti", "Etkinlik", "Proje"]);

// Yıl cevaplı sorular yalnızca temel kuruluş yılları için kalır
const KEEP_YEAR = new Set(["Rotary hangi yıl kuruldu?", "İlk Rotaract kulübü hangi yıl kuruldu?", "Ankara Anıttepe Rotaract Kulübü hangi yıl kuruldu?", "İlk Interact kulübü hangi yıl kuruldu?"]);
export const QUESTIONS = out.filter(q => !/^\d{4}$/.test(q.ok) || KEEP_YEAR.has(q.q));
