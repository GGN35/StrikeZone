# StrikeZone

Yerel ağda (LAN) arkadaşlarınla tarayıcıda oynanan, takım tabanlı taktik FPS. Kurulum yok: tek gereken Node.js.

![StrikeZone oyun içi görüntü](docs/ekran-goruntusu.webp)

## İndir ve oyna

1. [Son sürümü](https://github.com/GGN35/StrikeZone/releases/latest) indir (`StrikeZone_vX.zip`) ve bir klasöre çıkar.
2. [Node.js](https://nodejs.org) yüklü değilse yükle (18 ya da üstü).
3. `start.bat` dosyasını çalıştır. Windows Güvenlik Duvarı sorarsa **Özel ağlar** için izin ver.
4. Pencerede yazan **Yerel ağ** adresini (ör. `http://192.168.1.110:3000`) aynı ağdaki herkes Chrome ya da Edge'e yazsın.

## Neler var?

- **İki mod:**
  - **Spike:** Saldırı ve savunma. Saldıranlar Spike'ı A ya da B alanına kurar, savunanlar imha eder.
  - **Kaos:** Sürekli yeniden doğulan ölüm maçı; herkes tek ya da takımlı.
- **Üç harita:** Çarşı, Çöl ve kapalı Otopark.
- **Botlar:** Kolay, Normal ve Zor. Tek başına da oynanabilir, odalara bot da eklenebilir.
- **Envanter:** Para ve satın alma yok; tüm silahlar baştan hazır. Taarruz tüfeği, hafif makineli, pompalı, keskin nişancı, iki tabanca ve bıçak var. Yanında bomba, sis bombası ve sağlık kiti.
- **Oda ayarları:** Raunt ve süre, maksimum sağlık, dost ateşi, rastgele Spike alanları, oyuncu hızı, **bıçak modu** ve **gündüz / gece**. Gece sokak lambaları yanar.
- **Grafik:** Düşük, Orta ve Yüksek seçenekleri. FPS düşerse çözünürlük kendiliğinden ayarlanır; zayıf bilgisayarlarda da oynanır.

## Kontroller

| Tuş | İşlev |
|---|---|
| WASD · Shift · Boşluk | Hareket · koşma · zıplama |
| Ctrl ya da C | Eğil / kalk |
| Sol tık · Sağ tık | Ateş · nişan al (keskin nişancıda dürbün) |
| R · 1–7 ya da tekerlek | Şarjör · silah seç |
| Q · G · E | Bomba · sis bombası · sağlık kiti |
| F (basılı) · X | Spike kur, imha et ya da al · Spike'ı bırak |
| Tab · M · T · Esc | Skor tablosu · takım · sohbet · menü |

Sohbette `/` yazınca komut önerileri çıkar: özel mesaj, takım değiştirme, oda yöneticiliğini devretme gibi.

## Sunucuyu yönetmek

Oyun açıkken sunucu penceresine komut yazılabilir. `help` tüm komutları listeler. En çok kullanılanlar:

- `list`: bağlı oyuncular
- `ban` / `unban`: oyuncu yasaklama
- `lockteams`: takım değiştirmeyi kilitleme
- `bots`: botları açma ya da kapatma
- `reset`: sunucuyu yeniden başlatma
- `stop`: sunucuyu kapatma
