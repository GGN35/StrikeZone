# StrikeZone v0.13.1

Yerel ağda (LAN) oynanan, takım tabanlı taktik FPS. Tarayıcıda çalışır; tek gereken Node.js.

## Başlatma
1. `start.bat` dosyasını çalıştır (Node.js 18+ gerekli).
2. Konsolda yazan **Yerel ağ** adresini (ör. `http://192.168.1.110:3000`) aynı ağdaki herkes Chrome/Edge'e yazsın.
3. İlk çalıştırmada Windows Güvenlik Duvarı sorarsa **Özel ağlar** için izin ver.

Port değiştirmek için: `set PORT=4000 && node server.js`

## Ana menü
- Sol tarafta karakterini seç: **Erkek** ya da **Kız** (önizlemeyi fareyle döndürebilirsin) ve adını yaz. Karakterler blok (piksel) tarzıdır; ikisi de birebir aynı ölçülerdedir (boy ~2 m, aynı gövde/kol/bacak; vuruş kutuları da bu ölçüde), fark yalnızca görünüştedir. Birinci şahısta da kendi karakterinin blok kolları görünür. Üst giysi takım renginde (ALFA turuncu, BRAVO mavi).
- **Botlarla** — tek başına, sunucuda çalışan botlara karşı (oda gizlidir, kimse göremez).
- **Yerel Ağda** — oda listesi. Bir oda oluştur ya da listeden birine katıl. Odaya bot da eklenebilir; insan oyuncu katıldıkça botların yerini alır.

## Haritalar
Oda kurarken **Harita** bölümünden seçilir; üçü de hem Spike hem Kaos için uygundur (nokta simetrik, iki taraf için adil). Her haritanın kendi dokuları, gökyüzü, ışığı ve sisi vardır. Takımların doğuş alanları perde duvarlarla kapalıdır; doğuştan karşı takım görülmez.
- **Çarşı** (115×115 m): Dar sokaklar, kemerli geçit, evler arası avlular, tenteli pazar, çeşmeli meydan.
- **Çöl** (150×130 m): Geçitli uzun duvarların ayırdığı koridorlar, kumtaşı tapınak harabesi, kerpiç evler, yıkık sütunlar, kum tepeleri, ortada vaha kuyusu. Sıcak, tozlu gökyüzü.
- **Otopark** (105×90 m): Kapalı ve tavanlı. Şeritleri bölen beton duvarlar ve yarım boy tuğla siperler, asfalt zemin, sarı bantlı kolonlar, park etmiş arabalar, park çizgileri, floresan lambalar, yükleme rampası, asansör çekirdeği.

## Maç tipleri
**Spike** (Saldırı / Savunma): Saldırganlardan biri Spike'ı taşır, A veya B alanında **F basılı tutarak** kurar. Savunanlar Spike'ı yanına gidip **F basılı tutarak** imha eder (yarısında ilerleme kaydedilir).
Kazanma: rakip takımı elemek, Spike'ın patlaması (saldırı) ya da süre dolması / imha (savunma). Spike taşıyan ölünce yere düşer; saldırganlar yanına gidip **F** ile alır. "Spike'ı bırakma" açıksa (varsayılan) taşıyan **X** ile Spike'ı yere bırakabilir; aynı kişi ya da bir takım arkadaşı yeniden alabilir.
Ayarlanabilir: kazanmak için raunt, raunt süresi, Spike patlama / kurma / imha süreleri, rastgele alanlar (varsayılan açık; A ve B her maçta haritada rastgele seçilir; bir alan saldıran takımın doğuşuna savunanınkinden daha yakın olamaz), Spike'ı bırakma, dinamik crosshair (varsayılan açık; kapalıyken nişangah ve isabet hareketle değişmez, her silah Ranger'ın duran haldeki isabetini kullanır, saçmalı silahlar kendi saçılımını korur), maksimum sağlık (sürgü, 50–500, varsayılan 100; sağlık kiti bunun yarısını doldurur), yarıda taraf değişimi, dost ateşi, bot sayısı ve zorluğu.

**Kaos** (ölüm maçı): Sürekli yeniden doğma. Üstte iki takımın oyuncuları öldürme/ölüm sayılarıyla, lider ★ ile görünür. **Herkes tek** ya da **Takımlı** seçilir.
Ayarlanabilir: öldürme limiti (0 = sınırsız), süre (0 = süresiz), yeniden doğma süresi, **haritada konumları göster** (açıkken mini haritada herkes takım renginde canlı görünür), maksimum sağlık (50–500, varsayılan 100), bot sayısı ve zorluğu.

Botlar: Kolay / Normal / Zor. Yol bulur, siper alanlarını tutar, Spike kurar ve imha eder, ses duyunca bakar, takım arkadaşlarına haber verir.

## Envanter barı, bomba ve sağlık kiti
Para ve satın alma yok. Ekranın altındaki **envanter barında** tüm silahlar hazır: **fare tekerleği** ya da **1–7** ile seç.

| Yuva | Eşya |
|---|---|
| 1 Ranger AR | Taarruz tüfeği, kafaya tek atış |
| 2 Viper SMG | Hafif makineli, hareket halinde isabetli |
| 3 Breacher Pompalı | 9 saçma, yakın mesafe |
| 4 Longbow Keskin | Sağ tık dürbün, gövdeye tek atış |
| 5 P9 Tabanca / 6 Hammer .50 | Tabancalar |
| 7 Bıçak | Yakın dövüş |
| **Q** Bomba | 2,2 sn sonra patlar (giderek hızlanan bip sesiyle), 10 m etki alanı, duvardan seker. 12 sn bekleme |
| **G** Sis bombası | 1,6 sn sonra açılır, 13 sn boyunca 5,5 m yarıçapta görüşü keser (botlar da göremez). 20 sn bekleme |
| **E** Sağlık kiti | +50 can. 15 sn bekleme |

Herkes 50 zırhla doğar. Doğduktan sonra **2 sn doğuş koruması** vardır (mavi kalkan); ateş eder ya da bomba atarsan anında kalkar.
Kafadan her isabette vurduğun oyuncunun başının üstünde **“Kafadan!”** yazısı çıkar ve bir “tın” sesi çalar.

## İsim etiketleri
Her modda görüşteki herkesin adı başının üstünde görünür (takım renginde). Duvar arkasındakilerin adı görünmez; ad gerçek boyutludur, oyuncu uzaklaştıkça küçülür.

## Ölüm ve izleme
Ölünce kamera birinci şahıstan yumuşakça çıkar ve yere düşen kendi karakterini 3. şahıstan gösterir (fareyle döndürülebilir). Ölüm kartında seni kimin hangi silahla vurduğu ve azalan bir yeniden doğma barı görünür. Spike'ta 3 sn sonra izlemeye geçilir.

İzlemede yumuşak hareket eden bir takip kamerası açılır. Kamera izlediğin oyuncunun hareket yönüne göre kendiliğinden arkasına geçer.
- **Fare:** kamerayı döndürür (1,5 sn dokunmazsan yeniden arkaya döner)
- **Tekerlek:** yakınlaştırır / uzaklaştırır
- **Sol tık:** sonraki oyuncu

Spike'ta ve takımlı Kaos'ta görüş alanındaki rakiplerin çevresinde ince kırmızı bir dış hat görünür (herkes tek modunda yok; duvar arkasından ve 45 m'den uzakta görünmez).

## Grafik kalitesi
Ayarlar → Grafik kalitesi (değişiklik sayfa yenilenince uygulanır). Varsayılan **Orta**. Ayarlar → Çözünürlük: Otomatik (FPS'e göre) ya da sabit %100 / %85 / %75 / %67 / %50.
- **Düşük:** Basit (Lambert) malzemeler, 512 px dokular, gölge ve yumuşatma yok, namlu ışığı ve yansıma haritası kapalı. Zayıf / dahili ekran kartları için.
- **Orta:** Gerçekçi malzemeler ve yüzey detayı (normal map), 1024 px dokular, yumuşatma açık, gölge yok.
- **Yüksek:** Orta + daha yüksek çözünürlük ölçeği (gölge yok).

Her seviyede FPS düşerse çözünürlük otomatik azaltılır. Karakterler koddan üretilen kutulardan oluşur (karakter başına ~130 üçgen, tek parça çizilir); görüş dışındaki karakterler çizilmez ve animasyonları durur. Harita dokuları menüdeyken arka planda hazırlanır.

## Kontroller
WASD hareket · **Shift koş (hızlı)** · **Ctrl / C eğil / kalk (aç-kapa)** · Boşluk zıpla · Sol tık ateş · **Sağ tık basılı: odaklı nişan** (keskin nişancıda dürbün) ·
R şarjör · **1–7 / tekerlek: envanter** · **Q bomba** · **E sağlık kiti** · **F basılı: Spike kur / imha et · F: yerdeki Spike'ı al · X: Spike'ı bırak** · Tab skor tablosu · M takım · T sohbet · Esc menü/ayarlar

Not: Tarayıcıda Ctrl+W sekmeyi kapatır. Eğilip ileri yürürken bu kısayola denk gelirsen oyun "Siteden ayrıl?" diye sorar, **İptal**'e bas. İstersen eğilmek için C tuşunu kullan.

## Sunucu konsolu
Sunucu penceresine (start.bat) oyun çalışırken komut yazılabilir:

| Komut | Ne yapar |
|---|---|
| `help` / `?` | Komut listesi |
| `list` | Bağlı oyuncular |
| `defpreset [low\|med\|hi]` | Varsayılan grafik ayarı |
| `ban <isim>` | Oyuncuyu yasaklar |
| `unban <isim\|ip>` | Yasağı kaldırır |
| `unban-all` | Tüm yasakları kaldırır |
| `banlist` | Yasaklananlar |
| `locknames [on\|off]` | İsim değiştirme kilidi (kilit açıkken ilk kez gelen oyuncu ismini bir kez değiştirebilir) |
| `lockteams [on\|off]` | Takım değiştirme kilidi |
| `allowbots [on\|off]` | Botlara izin (varsayılan on). off: Botlarla oyna kapanır, odalara bot eklenmez, botlu maçlar bitirilip oyuncular ana menüye döner |
| `stat` | Sunucu ayarlarının durumu |
| `defaults` | Ayarları varsayılana döndürür (yasaklar kalır) |
| `saveconf [on\|off]` | Ayarları `server-config.json` dosyasına kaydetme |
| `clear` / `cls` | Konsolu temizler |
| `stop` | Sunucuyu kapatır |

Ayarlı komutlar yalnız yazılırsa şu anki değeri gösterir. Komut çıktıları turuncu, hatalar kırmızı yazılır.

## Geliştirici
- `?debug` adres parametresi `window.sz` iç durumunu açar.
- Kaynak: `server.js` (HTTP + WebSocket + lobi), `server/room.js` (maç kuralları), `server/bots.js` (bot yapay zekâsı), `server/nav.js` (yol bulma), `shared/` (harita, silahlar, fizik, mod ayarları — sunucu ve istemci ortak).
