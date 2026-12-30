# Allen & Heath Qu-24 Native Protokol Haritası (`TCP 51326` + `UDP 49152/49153`)

Bu belge, gerçek **Allen & Heath Qu-24 (Firmware v1.95)** donanımı üzerinden doğrulanan **Native `TCP 51326` + `UDP 49152/49153`** protokolünün teknik referans haritasıdır. Yeni bir oturumda veya başka bir bilgisayarda `www/modules/drivers/qu24-driver.js` üzerinde çalışırken tek kaynak olarak kullanılır.

---

## 1. Bağlantı & El Sıkışma Sırası (`TCP 51326` + Dinamik `UDP`)

1. İstemci yerel bir UDP soketi açar (`localUdpPort`), ardından miksere **`TCP 51326`** üzerinden bağlanır.
2. İstemci şu el sıkışma + abonelik paketlerini sırayla gönderir (`~45 ms` aralıkla):

| Sıra | Hex Paket | Görevi |
|---:|---|---|
| 1 | `7f 00 02 00 <localUdpPort_LE16>` | Yerel UDP portunu bildirir. Qu-24 aynı formatta kendi UDP portunu döner (`49152 = 00 c0` veya `49153 = 01 c0`). |
| 2 | `7f 04 02 00 00 01` | Model / Firmware sorgusu → yanıt `7f 01 0c 00 ...` (`payload[3].payload[2]` → örn. `v1.95`). |
| 3 | `7f 04 24 00 13 00 00 00 ff ff ff ff ff ff 9f 0f 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 e0 03 c0 ff ff ff 7f` | Giriş & Mix metre akışı aboneliği (`7f 23`). |
| 4 | `7f 04 24 00 15 00 00 00 fa c1 23 06 04 00 00 28 d1 04 1c 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00` | Çıkış metre + **31-Bant Stereo RTA** (`7f 24`) + **16-CH AMM** metre (`7f 28`) aboneliği. |
| 5 | `7f 04 02 00 0d 00` | Sistem durum sorgusu. |
| 6 | `7f 04 02 00 02 00` | **KRİTİK:** Canlı `f7` parametre bildirim aboneliği + `7f 06 20 65` (25.8 KB tam miks bloğu). Gönderilmezse Qu-24 tuş/fader değişikliklerini TCP'den geri yollamaz! |
| 7 | `7f 04 02 00 0f 00` | Sahne/durum özeti sorgusu. |
| 8 | `7f 04 02 00 07 00` | Ek durum sorgusu. |
| 9 | `7f 04 02 00 06 00` | **100 Sahne Adı** listesi sorgusu (`7f 16`). |
| 10 | `7f 04 04 00 1b 64 00 00` | Fabrika Kanal Kütüphanesi listesi (`7f 1b`). |
| 11 | `7f 04 04 00 1a 64 00 00` | Fabrika FX Kütüphanesi listesi (`7f 1a`). |
| 12 | `7f 04 04 00 19 64 00 00` | Kullanıcı Kanal Kütüphanesi listesi (`7f 18`). |

3. **UDP Keep-Alive:** İstemci, aynı bağlı `localUdpPort` üzerinden Qu-24'ün bildirdiği `quUdpPort` portuna her **`1.0 sn`**'de bir **`7f 25 00 00`** gönderir.

---

## 2. Canlı UDP Akış Paketleri (`~276 pkt/sn` · Android Java katmanında 30 Hz sınırlı)

Tüm 16-bit değerler **Little-Endian `uint16`** biçimindedir. Gürültü tabanı `<= 0x1201` (`-110 dB`).

- **Kanal / Çıkış dBFS Ölçeği (`0x8000 = 0 dBu = -18 dBFS`, `+18 dBu = 0 dBFS`):**
  `dBFS = ((raw - 0x8000) / 256.0) - 18.0`
- **31-Bant RTA Ölçeği:**
  `rtaDb = (raw - 0x8000) / 256.0`
- **Kompresör / Gate GR (dB düşüşü):**
  `grDb = raw < 0x8000 ? (0x8000 - raw) / 256.0 : 0`
- **16-CH AMM Kazanç Paylaşımı (`0x8000 = 0.0 dB`):**
  `ammGainDb = (raw - 0x8000) / 256.0`

| Paket Başlığı | Boyut | İçerik |
|---|---:|---|
| `7f 23 c0 03` | `964 B` | **48 Giriş Bloğu × 10 `uint16` (`20 B`/blok, `off = 4 + blk*20`):** `0..23` = Mono `CH1–24`, `24..25` = `ST1 L/R`, `26..27` = `ST2 L/R`, `28..29` = `ST3 L/R`, `30..37` = `FX1–4 Ret L/R`. Kelime `[0/1]` = Pre/Post seviye, `[8]` = Comp GR, `[9]` = Gate GR. |
| `7f 24 bc 02` | `704 B` | **20 Çıkış Bloğu (`vals[0..199]`) + 31-Bant Stereo RTA:** `OUT_BLK[0..3]` = `MIX 1–4`, `[4..9]` = `MIX 5-6 / 7-8 / 9-10` L/R, **`[10..11]` = `MAIN LR L/R`**, `[12..15]` = `GRP 1-2 / 3-4` L/R, `[16..19]` = `MTX 1-2 / 3-4` L/R. **`vals[216..246]` = Sol 31-Bant RTA (`20 Hz – 20 kHz`)**, **`vals[247..277]` = Sağ 31-Bant RTA**. *(Qu-24 28-Bant GEQ `31.5 Hz – 16 kHz` = `rta31[2..29]` birebir!)* |
| `7f 28 20 00` | `36 B` | **16-CH AMM Canlı Kazanç Metresi:** `16 × uint16` (`off = 4 + ch*2`). |
| `7f 26` / `7f 27` / `7f 29` | `22 / 93 / 10 B` | Yardımcı durum paketleri (Java katmanında elenir). |

---

## 3. Şerit ID Haritası (`0x06` & `f7` Komutları Ortak İndeksleri)

| Şerit | Native ID (Hex) | İndeks (Dec) |
|---|---:|---:|
| `CH 1 – CH 24` | `0x00 .. 0x17` | `0 .. 23` |
| `ST 1 – ST 3` | `0x20 .. 0x22` | `32 .. 34` |
| `FX 1 – FX 4 Return` | `0x23 .. 0x26` | `35 .. 38` |
| `MIX 1 – MIX 4` (Mono) | `0x27 .. 0x2A` | `39 .. 42` |
| `MIX 5-6 / 7-8 / 9-10` (Stereo) | `0x2B .. 0x2D` | `43 .. 45` |
| **`MAIN LR`** | **`0x2E`** | **`46`** |
| `GRP 1-2 / 3-4` | `0x2F .. 0x30` | `47 .. 48` |
| `MTX 1-2 / 3-4` | `0x33 .. 0x34` | `51 .. 52` |
| `FX 1 – FX 4 Send` | `0x37 .. 0x3A` | `55 .. 58` |
| `DCA 1 – DCA 4` | `0xCD .. 0xD0` | `205 .. 208` |

---

## 4. `7f` Büyük Veri Blokları (TCP `51326`)

Genel çerçeve: `7F <cmd> <len_lo> <len_hi> <payload[len]>`.

- **`7f 06 20 65` (`25,888 B`) — Tam Canlı Miks Durumu (Açılışta & Her Scene Recall Sonrası):**
  - `off 12..43`: Aktif Sahne Adı (`ASCII`).
  - **Bölüm 1 (`off 48`, `60 şerit × 192 B`):**
    - `+0..23`: 4-Bant PEQ (`[gain_u16, freq_u16, width_u16] × 4`)
    - `+26`: PEQ ON (`0/1`)
    - `+54..109`: **28-Bant GEQ** (`28 × uint16`, `0x8000 = 0 dB`, `±12 dB = 0x7400..0x8C00`)
    - `+118`: HPF Freq (`uint16`), `+120`: HPF ON (`0/1`)
    - `+126`: **Ana Fader** (`uint16`, `0x0000 = -∞`, `0x8000 = 0 dB`, `0x8A00 = +10 dB`)
    - `+128`: **Preamp Gain** (`uint16`, `0x8000 + gainDb × 256`)
    - `+156..167`: **Şerit Adı** (`12 B ASCII`)
  - **Bölüm 2 (`off 11572`, `4 × 74 B`):** FX 1–4 aktif motor (`+0`), alt tip (`+1`), efekt adı (`+2..21`, `20 B ASCII`) ve parametreler.
  - **Bölüm 3 (`off 11872`, `60 × 160 B` = `60 × 20 send × 8 B`):** Her send slotu `[level_u16, pan_u16(37=C), pre_u8, on_u8, pad_u16]`. Slot `0..6` = `MIX 1..10`, slot `16..19` = `FX 1..4`.
- **`7f 07`:** Library / FX recall sonrası canlı tek-blok güncellemesi (`plen=0x4c, sub=0x06` → FX slot; `plen=0xc2, sub=0x05` → 192 B kanal bloğu).
- **`7f 16` (`4,002 B`):** `2 B` başlık + `100 × 40 B` Sahne listesi (`[idx_u16, active_u16, pad4, name[32]]`).
- **`7f 1a` (`1,828 B`):** `2 B` başlık + `22 B`/kayıt Fabrika FX Kütüphanesi (`[idx_u16, eng_u8, name[19]]`).
- **`7f 18` / `7f 1b`:** `2 B` başlık + `20 B`/kayıt User (`0x18`) ve Factory (`0x1b`) Kanal Kütüphaneleri (`[idx_u16, cat_u8, name[17]]`).

---

## 5. Çözülen 9-Byte Canlı Kontrol Çerçeveleri (`f7 <b1> <b2> <b3> <b4> <ch> <sub> <vLo> <vHi>`)

| Özellik | 9-Byte Çerçeve | Değer Ölçeği |
|---|---|---|
| **CH/OUT Fader** | `f7 03 04 07 04 <id> 07 <u16>` | `0x0000 = -∞`, `0x8000 = 0 dB`, `0x8A00 = +10 dB` (`256/dB`) |
| **CH/OUT Mute** | `f7 03 04 06 00 <id> 07 <01\|00> 00` | `1 = MUTE`, `0 = AÇIK` |
| **CH Pan** | `f7 02 04 0c 0c <0x20+ch> 07 <00..4a> 00` | `0x00 = L100`, `0x25 = C`, `0x4A = R100` |
| **CH → MIX Send** | `f7 03 04 0a 0c <ch> <mix0..10> <u16>` | `0x0000 = -∞`, `0x8000 = 0 dB`, `0x8A00 = +10 dB` |
| **DCA 1–4 Fader** | `f7 03 04 18 04 <0xcd+dca0..3> 00 <u16>` | `0x0000 = -∞`, `0x8000 = 0 dB`, `0x8A00 = +10 dB` |
| **Preamp Gain** | `f7 0c 06 08 04 <ch> 07 <u16>` | `0x8000 + gainDb × 256` |
| **+48V Phantom** | `f7 0c 06 0e 04 <ch> 07 <01\|00> 00` | `1 = ON`, `0 = OFF` |
| **Faz (Polarity Ø)** | `f7 0c 06 11 04 <ch> 07 <01\|00> 00` | `1 = INV`, `0 = NORM` |
| **HPF IN/OUT & Hz** | `f7 02 06 0d 04 <ch> 00 <01\|00> 00` / `f7 02 06 0c 04 <ch> 07 <u16>` | `20 Hz – 2 kHz` |
| **Delay IN/OUT & ms** | `f7 0c 06 14 04 <id> 07 <01\|00> 00` / `f7 0c 06 15 04 <id> 07 <u16>` | `~48 sample/ms` (`0..85/170 ms`) |
| **Input Source (USB)** | `f7 35 06 06 04 <ch> 00 <01\|00> 00` | `1 = USB`, `0 = Preamp` |
| **Input Source (dSNAKE)** | `f7 35 06 07 04 <ch> 00 <01\|00> 00` | `1 = dSNAKE`, `0 = Local` |
| **Global USB Source** | `f7 35 06 17 00 <00\|01> 00 00 00` | `0 = Qu-Drive`, `1 = USB-B PC` |
| **PEQ IN/OUT** | `f7 02 05 14 04 <ch> 00 <01\|00> 00` | `1 = IN`, `0 = OUT` |
| **Gate IN/OUT & Param** | `f7 02 07 06` (IN) · `f7 0a 07 07/08/09/0a/0b` | Thr, Depth, Att, Hold, Rel |
| **Comp IN/OUT & 4-Tip** | `f7 02 08 06` (IN) · `f7 0b 08 07 04 <id> 07 <0..3> 00` | `0=PEAK`, `1=RMS`, `2=OPTO`, `3=PUNCH` |
| **Comp Parametreleri** | `f7 0b 08 08/09/0a/0b/0c` | Thr, Ratio, Makeup (`256/dB`), Att, Rel |
| **Ducker IN/OUT** | `f7 0c 47 06 04 <id> 00 <01\|00> 00` | `1 = IN`, `0 = OUT` |
| **Ducker Parametreleri** | `f7 45 44 08/0a/0b/0c/0d/0e 04 <id> 00 <u16>` | `08`=Gang, `0a`=Depth, `0b`=Att, `0c`=Rel, `0d`=Hold, `0e`=Trigger Strip ID |
| **28-Bant GEQ IN/OUT** | `f7 0d 0e 07 04 <outId> 00 <01\|00> 00` | `outId`: `LR=0x2e`, `MIX1..10=0x27..0x2d` |
| **28-Bant GEQ Bant 0..27** | `f7 0d 0e 06 04 <outId> <b0..27> <u16>` | **`0x8000 + dB × 256`** (`-12 dB = 0x7400`, `0 dB = 0x8000`, `+12 dB = 0x8C00`) |
| **FX 1–4 Parametre** | `f7 (1b\|5b) 1a 06 00 <slot0..3> <parIdx> <u16>` + MIDI NRPN `p=0x48` (MSB) / `p=0x49` (LSB) | 5 motor gerçek sayılar: SMR=24 (`P0..23`), Gated=9 (`P0..8`), Tap Delay=10 (`P0..9`), ADT=6 (`P3..8`), Mod=12 (`P0..15`). (`0x5B` harici istemci/yankı baytı) |
| **FX 1–4 Route (Send/Ins)** | `f7 20 1a 08 00 <slot0..3> <mode> <dest> 00` | `mode 1` = Mix→Ret, `mode 2` = Insert (`dest = stripId`) |
| **Scene Recall (1–100)** | `f7 0f 0f 0d 00 00 00 <scn0..99> 00` | Mikser Recall sonrası otomatik `7f 06 20 65` tam dump yollar |
| **16-CH AMM Global** | `f7 4b 4a 06 00 ff ff <01\|00> 00` | `1 = AMM ON`, `0 = AMM OFF` |
| **16-CH AMM CH IN/OUT** | `f7 4b 4a 08 00 <ch0..15> ff <01\|00> 00` | `1 = IN`, `0 = OUT` |
| **16-CH AMM Priority** | `f7 4b 4a 0c 00 <ch0..15> ff <u16>` | **`0x8000 + dB × 164.2`** (`-15 dB = 0x7661`, `0 dB = 0x8000`, `+15 dB = 0x899F`) |
| **dSNAKE IN Patch (1–24)** | `f7 48 06 18 04 <chId> 07 <sock0..23> 00` | `chId`: `0x00..0x17` (CH1–24) / `0x20..0x22` (ST1–3) ← dSNAKE soket `0..23` |
| **dSNAKE OUT Patch (1–12)** | `f7 41 15 24 00 <out0..11> <srcId> 00 00` | `srcId`: `0x00..0x09` MIX 1–10, `0x0A..0x0D` GRP, `0x10..0x13` MTX, `0x16..0x17` MAIN L/R |
| **USB / ME-1 Out Patch** | `f7 1f 15 25 00 <out> <src> 00 00` / `f7 3f 15 23 00 <me> <src> 00 00` | Qu-Drive/USB-B & ME-1 monitör çıkış yönlendirme |
| **Signal Generator** | `f7 17 15 14/15/16/17/18` | `14`: Tip (`0=Sine,1=White,2=Pink`), `15`: Hz (`0x29CB..0xDCDE`), `16`: Seviye (`qu16`), `17`: Çıkış (`00..0d`, `07=LR`), `18`: ON/OFF (`0/1`) |

---

## 6. Sıradaki Mini Hedefler (Opsiyonel)

1. **FX Tip & 88 Preset Uygulama (Tamamlandı — `v173`):** `MIDI NRPN p=0x47` (`Plate=0x0B`, `Hall=0x10`, `EMT=0x15/sub=4`, `Chorus=0x2A`, `ADT/Flanger=0x30`, `Tap Delay=0x35/sub=10`, `Gated=0x4A`, `Phaser=0x55`) + 180 ms sonra tüm gerçek parametrelerin `51325 (0x48/0x49)` + `51326 (f7 5b 1a 06)` üzerinden çift kanallı yazımı aktif. (`eng=1, sub=2/3` Wide/Strings Hall reverb'dir; Delay yalnızca `sub=10`.)
2. **Talkback & SoftKey 1–10 (Opsiyonel):** Fiziksel Qu-24 üzerinden 1'er kez basılarak canlı logdan kesin hex kodları doğrulanıp eklenecek.
