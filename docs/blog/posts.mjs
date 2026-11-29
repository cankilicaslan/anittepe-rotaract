// Blog yazıları (TR + EN). Sayfalar docs/blog/build.mjs ile üretilir: node docs/blog/build.mjs
// Kaynak bilgileri yazıldıkları tarihte (Kasım 2026) kaynak sayfalarından okunmuştur; her yazının altında kaynak bağlantısı vardır.
export const SOURCES = {
  ri: { tr: "Rotary International", en: "Rotary International", short: "rotary.org", color: "#17458F" },
  mr: { tr: "My Rotary", en: "My Rotary", short: "my.rotary.org", color: "#0067C8" },
  aa: { tr: "Ankara Anıttepe Rotaract", en: "Ankara Anıttepe Rotaract", short: "anitteperotaract.org", color: "#D41367" },
};

import { SEO_POSTS } from "./posts-seo.mjs";
import { ROTARY_POSTS } from "./posts-rotary.mjs";

export const POSTS = [
  ...ROTARY_POSTS,
  ...SEO_POSTS,
  {
    slug: "rotary-nin-hikayesi", source: "ri", date: "2026-11-29", minutes: 3,
    link: "https://www.rotary.org/en/about-rotary/history",
    tr: {
      title: "Bir avukatın fikri, dünyaya yayılan bir ağ: Rotary’nin hikâyesi",
      excerpt: "Chicago’da 1905’te bir avukatın fikriyle başlayan buluşma, bugün 1,4 milyon üyesi olan küresel bir hizmet ağına dönüştü.",
      body: [
        ["p", "Rotary, tek bir kişinin hayaliyle başladı. Chicagolu avukat Paul Harris, farklı mesleklerden insanların fikir alışverişi yapabileceği ve ömür boyu sürecek dostluklar kurabileceği bir ortam istiyordu. Bu fikirle 23 Şubat 1905’te Chicago Rotary Kulübünü kurdu."],
        ["p", "Zamanla Rotary’nin bakışı meslektaşlar arası bir buluşmanın ötesine geçti ve insani hizmete yöneldi. Rotary üyeleri, hem kendi topluluklarında hem de dünyanın dört bir yanında sorunlara çözüm üretme konusunda uzun bir geçmişe sahip."],
        ["h2", "On altı yılda altı kıta"],
        ["p", "Rotary, kuruluşunun yalnızca 16. yılında altı kıtada kulübe sahipti. Bugün 1,4 milyon üye; topluluk liderleri, dostlar ve iş birlikçilerle birlikte dünyanın en zor sorunlarına çözüm arayan küresel bir ağın parçası."],
        ["quote", "Rotary bizim için ne anlama gelirse gelsin, dünya onu elde ettiği sonuçlarla tanıyacaktır.", "Paul Harris, Rotary’nin kurucusu"],
        ["h2", "Büyük hedeflerden korkmamak"],
        ["p", "Rotary’nin en bilinen hedeflerinden biri çocuk felcini dünyadan silmek. Bu mücadele 1979’da Filipinler’de 6 milyon çocuğu aşılama projesiyle başladı. 1988’de çocuk felcinin görüldüğü 125 ülke varken bugün hastalık yalnızca iki ülkede endemik olarak sürüyor."],
        ["p", "Ankara Anıttepe Rotaract Kulübü olarak biz de bu ağın genç kuşağıyız. Rotary’nin “hizmet yoluyla dostluk” anlayışını 1996’dan beri Ankara’da yaşatıyoruz."],
      ],
    },
    en: {
      title: "One man’s idea, a worldwide network: the story of Rotary",
      excerpt: "A gathering that began in Chicago in 1905 has grown into a global service network of 1.4 million members.",
      body: [
        ["p", "Rotary started with the vision of one man, Paul Harris. The Chicago attorney wanted professionals with diverse backgrounds to exchange ideas and form meaningful, lifelong friendships. With that idea he formed the Rotary Club of Chicago on 23 February 1905."],
        ["p", "Over time, Rotary’s reach and vision extended to humanitarian service. Members have a long track record of addressing challenges in their communities and around the world."],
        ["h2", "Six continents in sixteen years"],
        ["p", "Only 16 years after being founded, Rotary had clubs on six continents. Today its 1.4 million members join community leaders, friends and partners in a global network addressing challenges around the world."],
        ["quote", "Whatever Rotary may mean to us, to the world it will be known by the results it achieves.", "Paul Harris, Rotary founder"],
        ["h2", "Not afraid to dream big"],
        ["p", "One of Rotary’s best-known goals is ending polio. The fight began in 1979 with a project to immunize 6 million children in the Philippines. Polio was endemic in 125 countries in 1988; today it remains endemic in only two."],
        ["p", "As Ankara Anıttepe Rotaract Club, we are the young generation of this network, carrying Rotary’s spirit of fellowship through service in Ankara since 1996."],
      ],
    },
  },
  {
    slug: "cocuk-felcine-son", source: "ri", date: "2026-11-28", minutes: 3,
    link: "https://www.rotary.org/en/our-causes/ending-polio",
    tr: {
      title: "Çocuk felcine karşı 45 yılı aşan mücadele",
      excerpt: "Rotary, 1979’dan bu yana çocuk felcini dünyadan silmek için çalışıyor. Vakalar yüzde 99,9 azaldı; hedef her zamankinden yakın.",
      body: [
        ["p", "Çocuk felci (poliomiyelit), en çok beş yaş altındaki çocukları etkileyen, felç bırakabilen ve ölümcül olabilen bulaşıcı bir hastalık. Virüs kişiden kişiye, genellikle kirli su yoluyla yayılıyor ve sinir sistemine saldırabiliyor."],
        ["h2", "Filipinler’den küresel bir girişime"],
        ["p", "Rotary’nin ilk çocuk felci projesi 1979’da Filipinler’de çocukları aşılamaktı. Bu başarılı kampanyadan aldığı ilhamla Rotary, 1988’de Küresel Çocuk Felcini Eradike Etme Girişimi’nin (GPEI) kurucu ortağı oldu. Girişim, dünyadaki çocuk felci vakalarını yüzde 99,9 azalttı."],
        ["h2", "Rakamlarla"],
        ["list", [
          "Rotary, PolioPlus hibeleriyle 2,9 milyar ABD dolarından fazla katkı sağladı; 122 ülkede 3 milyardan fazla çocuğun korunmasına destek oldu.",
          "Rotary’nin savunuculuk çalışmaları, hükümetlerin bu mücadeleye 11 milyar dolardan fazla katkı vermesinde rol oynadı.",
          "2024’te 1 milyar doz ağızdan çocuk felci aşısı uygulandı, 270 milyon çocuk aşılandı.",
          "Ağızdan alınan aşının tek dozu ortalama 0,15 ABD doları.",
        ]],
        ["p", "Bugün çocuk felci yalnızca Afganistan ve Pakistan’da endemik. Ama mücadeleyi sürdürmek hayati: Tüm çalışmalar bugün dursa, 10 yıl içinde her yıl 200.000’e kadar çocuk felç kalabilir."],
        ["h2", "24 Ekim: Dünya Çocuk Felci Günü"],
        ["p", "Her yıl 24 Ekim’de dünyanın dört bir yanındaki Rotary ve Rotaract kulüpleri bu hedef için seslerini yükseltiyor. Ankara Anıttepe Rotaract olarak biz de Dünya Çocuk Felci Günü’nde aşının önemine dikkat çekiyor, Rotary’nin küresel kampanyasına destek veriyoruz."],
      ],
    },
    en: {
      title: "More than 45 years in the fight against polio",
      excerpt: "Rotary has worked to eradicate polio since 1979. Cases have fallen by 99.9 percent and the goal is closer than ever.",
      body: [
        ["p", "Polio (poliomyelitis) is a paralyzing and potentially deadly infectious disease that most commonly affects children under the age of five. The virus spreads from person to person, typically through contaminated water, and can attack the nervous system."],
        ["h2", "From the Philippines to a global initiative"],
        ["p", "Rotary’s first polio project was to vaccinate children in the Philippines in 1979. Inspired by that campaign, Rotary became a founding partner of the Global Polio Eradication Initiative in 1988, which has reduced polio cases around the world by 99.9 percent."],
        ["h2", "By the numbers"],
        ["list", [
          "Rotary has contributed more than US$2.9 billion in PolioPlus grants, helping protect more than 3 billion children in 122 countries.",
          "Rotary’s advocacy has helped secure more than $11 billion in government contributions.",
          "In 2024, 1 billion doses of oral polio vaccine were delivered and 270 million children vaccinated.",
          "A single dose of the oral polio vaccine costs US$0.15 on average.",
        ]],
        ["p", "Today polio remains endemic only in Afghanistan and Pakistan. Continuing the work is crucial: if all eradication efforts stopped today, within 10 years polio could paralyze as many as 200,000 children each year."],
        ["h2", "24 October: World Polio Day"],
        ["p", "Every 24 October, Rotary and Rotaract clubs around the world raise their voices for this goal. As Ankara Anıttepe Rotaract, we mark World Polio Day by highlighting the importance of vaccination and supporting Rotary’s global campaign."],
      ],
    },
  },
  {
    slug: "rotary-nin-calisma-alanlari", source: "ri", date: "2026-11-27", minutes: 3,
    link: "https://www.rotary.org/en/our-causes",
    tr: {
      title: "Barıştan temiz suya: Rotary hangi alanlarda çalışıyor?",
      excerpt: "Rotary ve Rotaract üyeleri, çocuk felcinden çevreye dokuz başlıkta dünyanın en zor sorunlarına çözüm arıyor.",
      body: [
        ["p", "Rotary üyeleri aynı hedefte buluşuyor: dünyanın dört bir yanındaki topluluklarda anlamlı bir değişim yaratmak. Bunun için herkesin iyiliğine olacak şekilde dünyanın en zor sorunlarını ele alıyorlar. Rotary’nin çalışmaları şu başlıklarda toplanıyor:"],
        ["list", [
          "<b>Çocuk felcine son:</b> 45 yılı aşkın süredir süren ve hedefe hiç olmadığı kadar yakın bir mücadele.",
          "<b>Barışı geliştirmek:</b> Farklı kültürlerden insanlar arasında anlayışı artırmak, mültecilere destek olmak, çatışmayı önleme ve arabuluculuk için eğitim vermek.",
          "<b>Hastalıkla mücadele:</b> Sağlık hizmetlerine erişimi iyileştirmek ve sıtma gibi hastalıkların yayılmasını önlemek.",
          "<b>Temiz su:</b> Su, sanitasyon ve hijyen hizmetlerini, özellikle okullara ve sağlık kuruluşlarına ulaştırmak.",
          "<b>Eğitimi desteklemek:</b> Temel eğitimi ve okuryazarlığı güçlendirmek, öğretmen yetiştirmek.",
          "<b>Anne ve çocuk sağlığı:</b> Anneleri ve küçük çocukları beslenme, sağlık ve hijyen hizmetleriyle buluşturmak.",
          "<b>Yerel ekonomileri büyütmek:</b> Üyelerin iş ve meslek deneyimiyle, özellikle gençler ve kadınlar için ekonomik kalkınmayı desteklemek.",
          "<b>Çevreyi korumak:</b> Yerel liderlerle birlikte çevre sorunlarına yenilikçi çözümler bulmak.",
          "<b>Afet müdahalesi:</b> Afet anında yardım eli, fon ve malzeme sağlamak; toparlanma projeleri yürütmek.",
        ]],
        ["h2", "Rotaract’ın yeri"],
        ["p", "Rotaract kulüpleri 18 yaş ve üzerindeki insanları bir araya getiriyor. Rotaract üyeleri kulüplerini nasıl yöneteceklerine kendileri karar veriyor, kendi bütçelerini yönetiyor, etkinlik ve hizmet projelerini kendileri planlıyor. Sponsor Rotary kulüpleri ise hizmette ortak olarak rehberlik ve destek sunuyor."],
        ["p", "Bizim sponsor kulübümüz Ankara Anıttepe Rotary Kulübü. Kulübümüzün Hizmet Projeleri, Meslek Hizmetleri ve Afet komiteleri de bu alanlarda Ankara’da projeler yürütüyor."],
      ],
    },
    en: {
      title: "From peace to clean water: where does Rotary work?",
      excerpt: "Rotary and Rotaract members take on the world’s toughest problems across nine areas, from ending polio to protecting the environment.",
      body: [
        ["p", "Rotary members share the same goal: to make meaningful change in communities around the world, taking on some of the world’s most difficult challenges for the good of all. Rotary’s work is organized around these causes:"],
        ["list", [
          "<b>Ending polio:</b> a fight of more than 45 years whose goal is within reach.",
          "<b>Promoting peace:</b> fostering understanding between cultures, supporting refugees, and training people to prevent and mediate conflict.",
          "<b>Fighting disease:</b> improving access to health care and preventing the spread of diseases like malaria.",
          "<b>Providing clean water:</b> bringing water, sanitation and hygiene, prioritizing schools and health facilities.",
          "<b>Supporting education:</b> strengthening basic education and literacy, and training teachers.",
          "<b>Improving maternal and child health:</b> connecting mothers and young children to nutrition, health care and sanitation.",
          "<b>Growing local economies:</b> using members’ professional expertise to expand economic development, especially for young people and women.",
          "<b>Protecting the environment:</b> finding innovative solutions to environmental challenges with local leaders.",
          "<b>Disaster response:</b> offering helping hands, funds and supplies when disasters occur, and helping communities recover.",
        ]],
        ["h2", "Where Rotaract fits"],
        ["p", "Rotaract clubs bring together people ages 18 and older. Rotaract members decide how to organize and run their clubs, manage their own funds, and plan and carry out activities and service projects. Sponsor Rotary clubs offer guidance and support as partners in service."],
        ["p", "Our sponsor club is the Ankara Anıttepe Rotary Club, and our service, vocational and disaster committees run projects in these areas in Ankara."],
      ],
    },
  },
  {
    slug: "dort-yonlu-ozdenetim", source: "mr", date: "2026-11-26", minutes: 2,
    link: "https://my.rotary.org/en/who-we-are/about-rotary/guiding-principles",
    tr: {
      title: "Dört Yönlü Özdenetim: dört soruluk bir etik pusula",
      excerpt: "Yüzden fazla dile çevrilen ve kulüp toplantılarında hep birlikte okunan dört soru: Doğru mu? Adil mi?",
      body: [
        ["p", "Dört Yönlü Özdenetim (The Four-Way Test), Rotary üyelerinin kişisel ve mesleki ilişkilerinde kullandığı, hiçbir siyasi görüşe ya da inanca bağlı olmayan bir etik rehber. Yüzden fazla dile çevrildi ve Rotary kulüplerinde toplantılarda hep birlikte okunuyor."],
        ["test", "Düşündüğümüz, söylediğimiz ya da yaptığımız şeylerde:", ["DOĞRU mu?", "İlgili herkes için ADİL mi?", "İYİ NİYET ve DAHA İYİ DOSTLUKLAR oluşturacak mı?", "İlgili herkesin YARARINA mı?"]],
        ["h2", "Neden bu kadar güçlü?"],
        ["p", "Dört soru kısa ama her kararda işe yarıyor: bir projenin bütçesini planlarken, bir anlaşmazlığı çözerken ya da sosyal medyada bir paylaşım yapmadan önce. Sorular, yalnızca kendimize değil, işin içindeki herkese bakmamızı istiyor."],
        ["p", "Rotaract’ta da bu soruları kulüp kararlarımızda ve projelerimizde aklımızda tutuyoruz. Bir sonraki toplantımızda sen de bu dört soruyu bizimle birlikte okuyabilirsin."],
      ],
    },
    en: {
      title: "The Four-Way Test: an ethical compass in four questions",
      excerpt: "Translated into more than 100 languages and recited at club meetings: Is it the truth? Is it fair?",
      body: [
        ["p", "The Four-Way Test is a nonpartisan and nonsectarian ethical guide for Rotarians to use in their personal and professional relationships. It has been translated into more than 100 languages, and Rotarians recite it at club meetings."],
        ["test", "Of the things we think, say or do:", ["Is it the TRUTH?", "Is it FAIR to all concerned?", "Will it build GOODWILL and BETTER FRIENDSHIPS?", "Will it be BENEFICIAL to all concerned?"]],
        ["h2", "Why it works"],
        ["p", "The questions are short but useful for every decision: planning a project budget, resolving a disagreement, or posting on social media. They ask us to look not only at ourselves but at everyone involved."],
        ["p", "In Rotaract we keep these questions in mind in our club decisions and projects. Join one of our meetings and read them with us."],
      ],
    },
  },
  {
    slug: "rotary-nin-amaci-ve-hizmet-yollari", source: "mr", date: "2026-11-25", minutes: 3,
    link: "https://my.rotary.org/en/who-we-are/about-rotary/guiding-principles",
    tr: {
      title: "Rotary’nin amacı, temel değerleri ve beş hizmet yolu",
      excerpt: "Hizmet, dostluk, çeşitlilik, dürüstlük ve liderlik: Rotary’yi bir arada tutan ilkeler ve kulüp çalışmalarının beş temeli.",
      body: [
        ["p", "Rotary’nin yol gösteren ilkeleri, yıllar içinde üyelere ortak bir amaç ve yön vermek için geliştirildi. Bu ilkeler hem birbirimizle ilişkilerimizin hem de dünyada attığımız adımların temelini oluşturuyor."],
        ["h2", "Beş temel değer"],
        ["chips", ["Hizmet", "Dostluk", "Çeşitlilik", "Dürüstlük", "Liderlik"]],
        ["h2", "Rotary’nin amacı"],
        ["p", "Rotary’nin amacı, hizmet idealini değerli her girişimin temeli olarak teşvik etmek ve geliştirmektir. Özellikle:"],
        ["list", [
          "Tanışmayı ve yeni bağlantıları bir hizmet fırsatı olarak geliştirmek,",
          "İş hayatında ve mesleklerde yüksek etik standartları, her yararlı mesleğin değerini ve her üyenin mesleğini topluma hizmet fırsatı olarak onurlandırmak,",
          "Hizmet idealini kişisel, iş ve toplum hayatında uygulamak,",
          "Hizmet idealinde birleşen iş ve meslek insanlarının dünya çapındaki dostluğuyla uluslararası anlayışı, iyi niyeti ve barışı ilerletmek.",
        ]],
        ["h2", "Beş hizmet yolu"],
        ["list", [
          "<b>Kulüp Hizmeti:</b> Güçlü ilişkiler ve aktif bir üyelik planıyla kulübü güçlü kılmak.",
          "<b>Meslek Hizmeti:</b> Dürüstlükle çalışmak ve mesleki birikimi toplumun ihtiyaçlarına sunmak.",
          "<b>Toplum Hizmeti:</b> Toplumdaki insanların yaşam kalitesini iyileştirmenin yollarını bulmak.",
          "<b>Uluslararası Hizmet:</b> Uluslararası projelerle ve yurt dışındaki ortaklarla barışı ve anlayışı yaymak.",
          "<b>Gençlik Hizmeti:</b> Gençleri ve genç profesyonelleri liderlik programlarıyla güçlendirmek.",
        ]],
        ["p", "Kulübümüzün komiteleri de bu yolları izliyor: Kulüp Hizmetleri, Meslek Hizmetleri, Hizmet Projeleri ve Uluslararası Hizmetler komitelerimiz her dönem bu başlıklarda çalışıyor."],
      ],
    },
    en: {
      title: "The Object of Rotary, its core values and five Avenues of Service",
      excerpt: "Service, fellowship, diversity, integrity and leadership: the principles that hold Rotary together and the five foundations of club work.",
      body: [
        ["p", "Rotary’s guiding principles were developed over the years to give members a strong, common purpose and direction. They are the foundation of our relationships with each other and of the action we take in the world."],
        ["h2", "Five core values"],
        ["chips", ["Service", "Fellowship", "Diversity", "Integrity", "Leadership"]],
        ["h2", "The Object of Rotary"],
        ["p", "The Object of Rotary is to encourage and foster the ideal of service as a basis of worthy enterprise and, in particular, to encourage and foster:"],
        ["list", [
          "The development of acquaintance as an opportunity for service;",
          "High ethical standards in business and professions; the recognition of the worthiness of all useful occupations; and the dignifying of each Rotarian’s occupation as an opportunity to serve society;",
          "The application of the ideal of service in each Rotarian’s personal, business, and community life;",
          "The advancement of international understanding, goodwill, and peace through a world fellowship of business and professional persons united in the ideal of service.",
        ]],
        ["h2", "Five Avenues of Service"],
        ["list", [
          "<b>Club Service:</b> making clubs strong through good relationships and active membership development.",
          "<b>Vocational Service:</b> working with integrity and contributing expertise to the needs of society.",
          "<b>Community Service:</b> improving quality of life for people in our communities.",
          "<b>International Service:</b> promoting peace and understanding through international projects and partners.",
          "<b>Youth Service:</b> empowering youth and young professionals through leadership programs.",
        ]],
        ["p", "Our committees follow these avenues too: club service, vocational service, service projects and international service committees work on them every term."],
      ],
    },
  },
  {
    slug: "anittepe-rotaract-ta-30-yil", source: "aa", date: "2026-11-24", minutes: 3,
    link: "https://anitteperotaract.org/#hikaye",
    tr: {
      title: "Anıttepe Rotaract’ta 30 yıl, 611 toplantı",
      excerpt: "Kasım 1996’dan bugüne: kuruluşumuz, geleneklerimiz ve 30. yaşımızı kutladığımız 611. toplantımız.",
      body: [
        ["p", "Ankara Anıttepe Rotaract Kulübü, Kasım 1996’da Ankara Anıttepe Rotary Kulübünün sponsorluğunda yola çıktı. O günden bu yana Rotaract Bölge 2430’un bir parçası olarak Ankara’da gönüllülük, liderlik ve dostluk için bir araya geliyoruz."],
        ["h2", "Elden ele büyüyen gelenekler"],
        ["p", "2007’de ilk Döneme Merhaba Partimizi düzenledik; 2026’da bu geleneğin 20. yılını kutladık. Yer Gök Kırmızı Beyaz, Balon Perileri ve Bordo ise üye kuşaklarımızın elden ele yaşattığı geleneksel projelerimiz arasında."],
        ["list", [
          "<b>Yer Gök Kırmızı Beyaz:</b> Cumhuriyet Bayramı haftasında öğrencilerle Birinci Meclis binasını ve Cumhuriyet Müzesini ziyaret edip Ankara sokaklarını bayraklarla kırmızı beyaza büründürüyoruz.",
          "<b>Balon Perileri:</b> Çocukların dilek listelerinden yola çıkarak hediyelerini hazırlıyor, 23 Nisan haftasında okullarını ziyaret ediyoruz.",
          "<b>Bordo:</b> Rotaractörler ve Rotaryenler bir araya geliyor; gecenin geliri projelerimize aktarılıyor.",
        ]],
        ["h2", "30. yaş, 611. toplantı"],
        ["p", "1 Temmuz 2026’da Simay Oğuzkurt başkanlığındaki kurulumuz “Kalıcı Etki Yarat” temasıyla görevi devraldı. Kasım 2026’da kulübümüzün 30. kuruluş yıl dönümünü kutladık; 19 Kasım’da kulüp tarihimizin 611. toplantısını gerçekleştirdik ve aynı toplantıda yeni üyelerimizi aramızda karşıladık."],
        ["p", "Otuz yılın sırrı basit: her yıl yeni bir kuşak bayrağı devralıyor. Sıradaki sen olabilirsin."],
      ],
    },
    en: {
      title: "30 years and 611 meetings at Anıttepe Rotaract",
      excerpt: "From November 1996 to today: our founding, our traditions and the 611th meeting where we celebrated our 30th year.",
      body: [
        ["p", "Ankara Anıttepe Rotaract Club was founded in November 1996, sponsored by the Ankara Anıttepe Rotary Club. Since then, as part of Rotaract District 2430, we have been coming together in Ankara for volunteering, leadership and fellowship."],
        ["h2", "Traditions passed hand to hand"],
        ["p", "In 2007 we held our first Hello New Term Party; in 2026 we celebrated its 20th year. Red and White Everywhere, Balloon Fairies and Bordo are among the traditional projects that generations of members have kept alive."],
        ["list", [
          "<b>Red and White Everywhere:</b> during Republic Day week we visit the First Parliament building and the Republic Museum with students, then fill the streets of Ankara with flags.",
          "<b>Balloon Fairies:</b> we prepare gifts from children’s wish lists and visit their schools during the 23 April week.",
          "<b>Bordo:</b> Rotaractors and Rotarians come together, and the night’s proceeds go to our projects.",
        ]],
        ["h2", "Our 30th year, our 611th meeting"],
        ["p", "On 1 July 2026 our board, led by President Simay Oğuzkurt, took office with the theme “Create Lasting Impact”. In November 2026 we celebrated our club’s 30th anniversary, held the 611th meeting in our history on 19 November, and welcomed new members at the same meeting."],
        ["p", "The secret of thirty years is simple: every year a new generation takes up the flag. The next could be you."],
      ],
    },
  },
  {
    slug: "rotaract-nedir-nasil-katilirim", source: "aa", date: "2026-11-23", updated: "2026-11-29", minutes: 3,
    related: ["rotaract-nedir", "rotaract-uyelik-sartlari-ve-yas-siniri", "rotaract-in-faydalari"],
    link: "https://anitteperotaract.org/#uyelik",
    tr: {
      title: "Ankara’da Rotaract: Anıttepe Rotaract’a nasıl katılırsın?",
      seoTitle: "Ankara Rotaract Kulübü: Anıttepe Rotaract’a Nasıl Katılırım?",
      desc: "Ankara’da Rotaract kulübü mü arıyorsun? 1996’dan beri Bölge 2430’da çalışan Anıttepe Rotaract’a beş adımda nasıl üye olunur, toplantılar ne zaman?",
      excerpt: "Ankara’da bir Rotaract kulübüne katılmak isteyenler için: toplantılarımız, dönemimiz ve beş adımda Anıttepe Rotaract üyeliği.",
      keywords: ["rotaract ankara", "ankara rotaract kulübü", "anıttepe rotaract", "rotaract nasıl üye olunur"],
      tldr: "Ankara Anıttepe Rotaract Kulübü, Kasım 1996’dan beri Ankara’da çalışan, Rotary Bölge 2430’a bağlı topluluk tabanlı bir Rotaract kulübüdür. İki haftada bir perşembe akşamı 19.30’da toplanırız. Üyelik beş adımdan oluşur: misafir ol, Rotary’yi tanı, 5 toplantıya katıl, başvur ve rozet töreniyle üye ol.",
      body: [
        ["p", "Rotary International, genç yetişkinlere topluma hizmet etme ve liderlik becerilerini geliştirme fırsatı sunmak için Ocak 1968’de Rotaract programını onayladı. İlk Rotaract kulübü 13 Mart 1968’de ABD’nin Charlotte kentinde resmen tanındı. Bugün dünyanın her yerinde 18 yaş ve üzerindeki gençler Rotaract kulüplerinde topluluk liderleriyle fikir alışverişi yapıyor, liderlik ve mesleki becerilerini geliştiriyor ve hizmet ederken eğleniyor."],
        ["h2", "Bizde bir Rotaract dönemi"],
        ["p", "İki haftada bir perşembe akşamı 19.30’da toplanıyoruz. Toplantılarda projelerimizi planlıyor, konuklarımızı dinliyor ve kulübün gündemini birlikte belirliyoruz. Dönem boyunca hizmet projeleri, farkındalık çalışmaları ve Ocakbaşı adını verdiğimiz samimi sohbet buluşmaları yapıyoruz."],
        ["h2", "Beş adımda üyelik"],
        ["steps", ["Misafir ol", "Rotary’yi tanı", "5 toplantıya katıl", "Başvurunu yap", "Rozet töreni"]],
        ["p", "İlk adım tanışmak: Anasayfamızdaki kısa formu doldurup katılmak istediğin toplantıyı seçmen yeterli. Seni toplantımızda konuk edelim."],
        ["h2", "Katılmadan önce bilmen gerekenler"],
        ["p", "Rotaract’ı hiç bilmiyorsan önce <a href=\"/blog/rotaract-nedir.html\">Rotaract nedir?</a> rehberimize göz at. Yaş ve aidat gibi sorular için <a href=\"/blog/rotaract-uyelik-sartlari-ve-yas-siniri.html\">Rotaract üyelik şartları ve yaş sınırı</a>, bir dönemde neler yaptığımızı görmek için <a href=\"/blog/rotaract-ne-is-yapar-proje-ornekleri.html\">proje örneklerimiz</a> yazılarını okuyabilirsin. Kulübümüzün 30 yıllık hikâyesi ise <a href=\"/blog/anittepe-rotaract-ta-30-yil.html\">Anıttepe Rotaract’ta 30 yıl</a> yazısında."],
      ],
      faq: [
        ["Ankara’da Rotaract kulübü var mı?", "Evet. Ankara’da Rotary Bölge 2430’a bağlı birçok Rotaract kulübü var. Ankara Anıttepe Rotaract Kulübü bunlardan biri ve 1996’dan beri çalışıyor."],
        ["Anıttepe Rotaract ne zaman toplanıyor?", "İki haftada bir perşembe akşamı 19.30’da. Sıradaki toplantının tarihi anasayfamızda yazar."],
        ["Üye olmak için kaç toplantıya katılmam gerekir?", "Başvurudan önce misafir olarak 5 toplantıya katılmanı bekliyoruz; böylece kulübü ve projeleri tanımış olursun."],
        ["Kimler üye olabilir?", "Kulübümüz ağırlıklı olarak 18–30 yaş arası öğrenci ve çalışan gençlerden oluşur."],
      ],
      cta: ["Misafir olarak katıl", "/#basvuru"],
    },
    en: {
      title: "Rotaract in Ankara: how to join Anıttepe Rotaract",
      desc: "Looking for a Rotaract club in Ankara? How to join Ankara Anıttepe Rotaract Club, active in Rotary District 2430 since 1996, in five steps.",
      seoTitle: "Rotaract Club in Ankara: How to Join Anıttepe Rotaract",
      excerpt: "For anyone looking to join a Rotaract club in Ankara: our meetings, our year and membership in five steps.",
      tldr: "Ankara Anıttepe Rotaract Club is a community-based Rotaract club in Rotary District 2430, active in Ankara since November 1996. We meet every other Thursday at 19:30. Membership takes five steps: be our guest, get to know Rotary, attend 5 meetings, apply and receive your pin.",
      body: [
        ["p", "Rotary International approved the Rotaract program in January 1968 to give young adults the chance to serve their communities and develop leadership skills. The first Rotaract club was officially recognized on 13 March 1968 in Charlotte, USA. Today, people ages 18 and older around the world exchange ideas with community leaders, develop leadership and professional skills, and have fun through service in Rotaract clubs."],
        ["h2", "A Rotaract term with us"],
        ["p", "We meet every other Thursday at 19:30. At our meetings we plan projects, listen to guests and set the club’s agenda together. During the term we run service projects, awareness campaigns and the friendly gatherings we call Ocakbaşı."],
        ["h2", "Membership in five steps"],
        ["steps", ["Be our guest", "Get to know Rotary", "Attend 5 meetings", "Apply", "Pin ceremony"]],
        ["p", "The first step is getting to know each other: fill in the short form on our homepage and choose the meeting you would like to attend. We will host you."],
        ["p", "New to Rotaract? Read <a href=\"/en/blog/rotaract-nedir.html\">What is Rotaract?</a> and <a href=\"/en/blog/rotaract-uyelik-sartlari-ve-yas-siniri.html\">membership requirements and age limit</a>."],
      ],
      faq: [
        ["Is there a Rotaract club in Ankara?", "Yes. Several Rotaract clubs in Rotary District 2430 are based in Ankara. Ankara Anıttepe Rotaract Club is one of them and has been active since 1996."],
        ["When does Anıttepe Rotaract meet?", "Every other Thursday at 19:30. The next meeting date is on our homepage."],
        ["How many meetings before I can join?", "We ask guests to attend 5 meetings before applying, so you get to know the club and its projects."],
      ],
      cta: ["Join as a guest", "/en/#basvuru"],
    },
  },
];

// Seriler: yazının alt kısmında seri listesi ve önceki/sonraki bağlantıları gösterilir
const SERIES = {
  rotary: { "rotary-nin-hikayesi": 3, "rotary-nin-amaci-ve-hizmet-yollari": 6, "rotary-nin-calisma-alanlari": 7, "dort-yonlu-ozdenetim": 8, "cocuk-felcine-son": 9 },
  rotaract: { "rotaract-nedir": 1, "rotary-ve-rotaract-farki": 2, "rotaract-uyelik-sartlari-ve-yas-siniri": 3, "interact-nedir": 4, "rotaract-ne-is-yapar-proje-ornekleri": 5, "rotaract-in-faydalari": 6, "dunya-rotaract-haftasi": 7, "rotaract-nedir-nasil-katilirim": 8, "anittepe-rotaract-ta-30-yil": 9 },
};
for (const [series, map] of Object.entries(SERIES)) for (const [slug, order] of Object.entries(map)) { const p = POSTS.find(x => x.slug === slug); if (p && !p.series) Object.assign(p, { series, order }); }
