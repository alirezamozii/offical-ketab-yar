# Bookzi FULL-DB Randomized EN <-> FA Alignment Simulation Report

- **Generated:** 2026-12-31T00:14:40.800Z (seed=`42`)
- **Paragraphs Tested:** **۲٬۹۳۲** (۲٬۹۲۵ real DB across ALL 4 books + 7 synthetic edge cases)
- **Total Selection Cases Executed:** **۱۵۱٬۱۷۱** (randomized, bidirectional `en->fa` & `fa->en`)
- **Critical Flagged Cases:** **۵۳۰** (**0.35%**)
- **Latency:** avg **0.703 ms** | p50 **0.188 ms** | p95 **3.027 ms** | p99 **10.755 ms** | max **48.658 ms** | total runtime **120.83s**

## 1. Breakdown by Book
| Book | Paragraphs | Cases | Critical Flagged | Flag % |
|---|---:|---:|---:|---:|
| `harry-potter-and-the-philosophers-stone` | 2180 | ۱۱۱٬۰۶۷ | ۴۱۴ | 0.37% |
| `of-mice-and-men` | 741 | ۳۹٬۵۷۰ | ۱۱۳ | 0.29% |
| `synthetic` | 7 | ۳۲۷ | ۱ | 0.31% |
| `atomic-habits` | 4 | ۲۰۷ | ۲ | 0.97% |

## 2. Confidence Distribution
| Confidence | Count | Share |
|---|---:|---:|
| `approx` | ۷۰٬۲۷۵ | 46.5% |
| `sentence` | ۴۰٬۲۹۲ | 26.7% |
| `anchor` | ۳۱٬۰۱۶ | 20.5% |
| `phonetic` | ۹٬۵۸۸ | 6.3% |

## 3. Anomaly Flags (All Cases)
| Flag | Count | Share |
|---|---:|---:|
| `SENT_COUNT_MISMATCH` | ۵۹٬۰۴۰ | 39.06% |
| `LOW_CONFIDENCE_APPROX` | ۵۳٬۷۱۲ | 35.53% |
| `ALMOST_FULL_SRC` | ۴٬۹۷۱ | 3.29% |
| `MULTI_SPAN_SPLIT` | ۱٬۸۷۰ | 1.24% |
| `LEN_RATIO_HIGH` | ۳۲۶ | 0.22% |
| `HAS_ABBREV` | ۲۲۸ | 0.15% |
| `LEN_RATIO_LOW` | ۱۷۴ | 0.12% |
| `FLOOD_PARAGRAPH` | ۵۴ | 0.04% |

## 4. Breakdown by Selection Category (All Cases)
| Category | Total | Critical Flagged | Flag % | Avg ms | Confidence Mix |
|---|---:|---:|---:|---:|---|
| `1w_zwnj` | ۲٬۳۷۰ | ۲۴ | 1.01% | 0.773 | approx:1894, anchor:380, phonetic:83, sentence:13 |
| `post_comma` | ۳٬۲۵۷ | ۳۱ | 0.95% | 0.972 | approx:1139, anchor:1370, phonetic:285, sentence:463 |
| `3w` | ۱۰٬۸۷۴ | ۱۰۰ | 0.92% | 0.695 | approx:5062, phonetic:789, anchor:3821, sentence:1202 |
| `2w` | ۱۱٬۰۶۴ | ۸۷ | 0.79% | 0.674 | phonetic:777, approx:6659, anchor:2997, sentence:631 |
| `post_punct` | ۲٬۷۸۰ | ۲۲ | 0.79% | 0.942 | approx:1110, anchor:847, sentence:676, phonetic:147 |
| `sub_word_raw` | ۵٬۵۷۷ | ۳۳ | 0.59% | 0.657 | phonetic:1250, approx:3229, anchor:1062, sentence:36 |
| `4w` | ۵٬۸۳۶ | ۳۰ | 0.51% | 0.644 | anchor:2199, approx:2057, sentence:1161, phonetic:419 |
| `pre_comma` | ۳٬۶۳۴ | ۱۸ | 0.5% | 0.872 | approx:1279, anchor:1561, sentence:594, phonetic:200 |
| `5w` | ۵٬۷۵۳ | ۲۶ | 0.45% | 0.647 | approx:1844, anchor:2256, sentence:1631, phonetic:22 |
| `6w` | ۵٬۵۷۵ | ۲۰ | 0.36% | 0.663 | approx:1444, anchor:2194, sentence:1937 |
| `pre_punct` | ۲٬۸۳۱ | ۱۰ | 0.35% | 0.867 | approx:879, sentence:809, anchor:983, phonetic:160 |
| `pre_period` | ۳٬۹۹۰ | ۱۰ | 0.25% | 0.818 | anchor:1527, sentence:1061, approx:1272, phonetic:130 |
| `last_sentence` | ۳٬۹۹۰ | ۱۰ | 0.25% | 0.774 | anchor:154, sentence:3427, approx:389, phonetic:20 |
| `post_period` | ۳٬۹۹۰ | ۹ | 0.23% | 0.813 | anchor:1539, approx:1280, sentence:1070, phonetic:101 |
| `1_sentence` | ۵٬۸۶۴ | ۱۳ | 0.22% | 0.519 | sentence:5277, approx:343, phonetic:57, anchor:187 |
| `span_comma` | ۳٬۲۵۷ | ۷ | 0.21% | 0.921 | approx:1875, sentence:1114, anchor:262, phonetic:6 |
| `span_period` | ۳٬۹۹۰ | ۸ | 0.2% | 0.916 | approx:310, sentence:3669, anchor:11 |
| `around_punct` | ۲٬۸۴۹ | ۵ | 0.18% | 0.93 | sentence:1302, approx:933, anchor:564, phonetic:50 |
| `1w_last_of_sent` | ۵٬۷۹۷ | ۱۰ | 0.17% | 0.642 | approx:4476, anchor:960, phonetic:352, sentence:9 |
| `3_sentences` | ۲٬۳۸۲ | ۴ | 0.17% | 1.106 | sentence:2380, approx:2 |
| `2_sentences` | ۳٬۹۹۰ | ۶ | 0.15% | 0.723 | sentence:3942, approx:41, anchor:6, phonetic:1 |
| `1_sentence_random` | ۲٬۳۸۲ | ۳ | 0.13% | 1.238 | sentence:1907, approx:366, anchor:90, phonetic:19 |
| `full_paragraph` | ۵٬۸۶۴ | ۷ | 0.12% | 0.001 | sentence:5864 |
| `1w_random` | ۱۷٬۵۰۸ | ۲۰ | 0.11% | 0.672 | approx:13847, anchor:2643, phonetic:995, sentence:23 |
| `1w_mid` | ۵٬۸۶۴ | ۶ | 0.1% | 0.688 | approx:4704, anchor:902, phonetic:254, sentence:4 |
| `1w_end` | ۵٬۸۶۴ | ۵ | 0.09% | 0.659 | approx:4763, anchor:816, phonetic:269, sentence:16 |
| `1w_first_of_sent` | ۵٬۸۶۴ | ۳ | 0.05% | 0.64 | phonetic:828, approx:4283, anchor:725, sentence:28 |
| `1w_proper` | ۲٬۲۷۰ | ۱ | 0.04% | 0.767 | phonetic:1300, approx:737, anchor:225, sentence:8 |
| `1w_start` | ۵٬۸۶۴ | ۲ | 0.03% | 0.654 | phonetic:1074, approx:4054, anchor:698, sentence:38 |
| `1w_digit` | ۴۱ | ۰ | 0% | 2.796 | anchor:37, approx:4 |

## 5. Reservoir-Sampled Real-DB Failures per Critical Flag
### Flag: `LEN_RATIO_LOW` (۱۷۴ total occurrences)
| ID | Source | Dir | Cat | Src Selected | Mapped Dst | Ratio | Conf |
|---|---|---|---|---|---|---:|---|
| C278 | synthetic:multiline | en->fa | `sub_word_raw` | introduces | را | 0.2x | `approx` |
| C408 | atomic-habits:15#1 | fa->en | `1w_zwnj` | دوچرخه‌سواری | OF | 0.167x | `approx` |
| C460 | atomic-habits:15#2 | fa->en | `1w_zwnj` | دوچرخه‌سواران | of | 0.154x | `approx` |
| C845 | harry-potter-and-the-philosophers-stone:3#1 | fa->en | `1w_start` | هیچ‌کدامشان | of | 0.182x | `approx` |
| C851 | harry-potter-and-the-philosophers-stone:3#1 | fa->en | `1w_first_of_sent` | هیچ‌کدامشان | of | 0.182x | `approx` |
| C104226 | harry-potter-and-the-philosophers-stone:261#8 | en->fa | `sub_word_raw` | presenting | را | 0.2x | `approx` |
| C132867 | of-mice-and-men:57#4 | fa->en | `1w_zwnj` | خراب‌شده‌ای | at | 0.182x | `approx` |
| C3046 | harry-potter-and-the-philosophers-stone:10#2 | fa->en | `1w_mid` | غافلگیرکننده‌ای | you | 0.2x | `approx` |
| C3053 | harry-potter-and-the-philosophers-stone:10#2 | fa->en | `sub_word_raw` | غافلگیرکننده‌ای | you | 0.2x | `approx` |
| C3054 | harry-potter-and-the-philosophers-stone:10#2 | fa->en | `1w_zwnj` | غافلگیرکننده‌ای | you | 0.2x | `approx` |
| C5143 | harry-potter-and-the-philosophers-stone:15 | fa->en | `1w_random` | موتورسیکلت | of | 0.2x | `approx` |
| C5346 | harry-potter-and-the-philosophers-stone:16#3 | fa->en | `2w` | قربان؟» هاگرید | sir | 0.214x | `anchor` |
| C90148 | harry-potter-and-the-philosophers-stone:229#10 | en->fa | `1w_random` | unblinkingly | به | 0.167x | `approx` |
| C6148 | harry-potter-and-the-philosophers-stone:18#3 | en->fa | `4w` | the same dream before | کوبید | 0.238x | `approx` |
| C138234 | of-mice-and-men:74#7 | en->fa | `sub_word_raw` | ever'body's | که | 0.182x | `approx` |

### Flag: `LEN_RATIO_HIGH` (۳۲۶ total occurrences)
| ID | Source | Dir | Cat | Src Selected | Mapped Dst | Ratio | Conf |
|---|---|---|---|---|---|---:|---|
| C1002 | harry-potter-and-the-philosophers-stone:4#0 | en->fa | `3w` | on, and a | راه افتاد و چند دقیقه بعد، آقای | 3.444x | `approx` |
| C1736 | harry-potter-and-the-philosophers-stone:7#0 | en->fa | `2w` | day. She | روز خوب و عادی‌ای را گذرانده بود. سر | 4.5x | `sentence` |
| C1743 | harry-potter-and-the-philosophers-stone:7#0 | en->fa | `post_comma` | normal day. She told | روز خوب و عادی‌ای را گذرانده بود. سر شام همه‌چیز را برایش تعریف کرد | 3.35x | `sentence` |
| C84721 | harry-potter-and-the-philosophers-stone:217#6 | fa->en | `4w` | خداحافظ، نربرت! مامانی هیچ‌وقت | Bye-bye, Norbert!’ Hagrid sobbed, as Harry and Hermione covered the crate with the In | 5.233x | `sentence` |
| C2691 | harry-potter-and-the-philosophers-stone:9#0 | fa->en | `3w` | کرد. آخرین فکر | it all over in his mind. His last, comforting thought | 3.786x | `sentence` |
| C2867 | harry-potter-and-the-philosophers-stone:9#4 | en->fa | `pre_comma` | Privet Drive. He was tall | پرایوت درایو ندیده بود. قدبلند، لاغر و خیلی پیر بود، با توجه به نقره‌ای‌بودن موها و ر | 4.36x | `sentence` |
| C3691 | harry-potter-and-the-philosophers-stone:11#10 | en->fa | `2w` | Who has | آن‌که-نامش-را-نباید-برد رفته | 4x | `approx` |
| C107206 | harry-potter-and-the-philosophers-stone:269#6 | fa->en | `2w` | کند. لمس | reason. It was agony to touch | 3.625x | `sentence` |
| C77954 | harry-potter-and-the-philosophers-stone:204#1 | fa->en | `post_punct` | «آفرین. خوشحالم می‌بینم | done,’ said Dumbledore quietly, so that only Harry could hear. ‘Nice to see | 3.261x | `sentence` |
| C3744 | harry-potter-and-the-philosophers-stone:12#0 | en->fa | `3w` | name? All this | اسم صدایش کند؟ این چرندیاتِ «آن‌که-نامش-را-نباید-برد | 3.714x | `sentence` |
| C3982 | harry-potter-and-the-philosophers-stone:12#4 | fa->en | `2w` | است. از | dark. I haven’t blushed so | 3.714x | `sentence` |
| C4576 | harry-potter-and-the-philosophers-stone:13#6 | fa->en | `post_punct` | «هاگرید دیر کرده. گمانم | must have made sense to Dumbledore, though, because he put it back in his pocket and  | 5.043x | `sentence` |
| C55200 | harry-potter-and-the-philosophers-stone:149#8 | en->fa | `2w` | back. ‘I | داد: «تو دیگه از کجا سر در میاری، ویزلی؟ تو که پول نصف دستهٔ جارو رو هم نداری. لابد | 10.375x | `sentence` |
| C62609 | harry-potter-and-the-philosophers-stone:167#10 | fa->en | `2w` | را صاف | and the rest of the team | 4x | `approx` |
| C6175 | harry-potter-and-the-philosophers-stone:18#3 | fa->en | `3w` | پرید. خاله‌اش دوباره | dream he had been having. It had been a good one. There had been a flying | 3.65x | `sentence` |

### Flag: `FLOOD_PARAGRAPH` (۵۴ total occurrences)
| ID | Source | Dir | Cat | Src Selected | Mapped Dst | Ratio | Conf |
|---|---|---|---|---|---|---:|---|
| C4189 | harry-potter-and-the-philosophers-stone:12#8 | en->fa | `3w` | head. Professor McGonagall | سرش را خم کرد. پروفسور مک‌گونگال | 1.231x | `sentence` |
| C5455 | harry-potter-and-the-philosophers-stone:16#5 | fa->en | `3w` | دندان‌ها غرید. «ماگل‌ها | McGonagall. ‘You’ll wake the Muggles | 1.565x | `sentence` |
| C132099 | of-mice-and-men:55#8 | en->fa | `3w` | said Lennie. "You | لنی گفت: «به پیر، به پیغمبر خودم بهشون می‌رسم! به‌خدا | 3.118x | `sentence` |
| C12029 | harry-potter-and-the-philosophers-stone:35#9 | fa->en | `3w` | گفت. «چه کسی | said Harry, the moment Uncle Vernon had squeezed through the door. ‘Who’s | 6.083x | `sentence` |
| C16946 | harry-potter-and-the-philosophers-stone:51#4 | en->fa | `3w` | face. He looked | صورت هاگرید محو شد. ناگهان نگران به نظر | 2.6x | `sentence` |
| C26441 | harry-potter-and-the-philosophers-stone:72#2 | fa->en | `3w` | گفت. هر ثانیه | said Harry. He was liking the boy less and less every second | 4.615x | `sentence` |
| C44647 | harry-potter-and-the-philosophers-stone:124#10 | en->fa | `3w` | again. Potter, where | دوباره امتحان کنیم. پاتر، اگر بگویم برایم یک بزوار پیدا کن، کجا | 3.15x | `sentence` |
| C51931 | harry-potter-and-the-philosophers-stone:141#5 | fa->en | `3w` | نمی‌کرد کسی این‌قدر | couldn’t believe anyone could be | 1.684x | `approx` |
| C53935 | harry-potter-and-the-philosophers-stone:146#7 | fa->en | `3w` | کردن؟ اگه یه | do they think they’re doing, keeping a thing like that locked up in a school?’ said R | 8.333x | `sentence` |
| C54295 | harry-potter-and-the-philosophers-stone:147#6 | en->fa | `3w` | said. ‘You’d think | گفت: «نه، اصلاً هم ناراحت نمی‌شیم. آدم فکر می‌کنه | 2.722x | `sentence` |
| C58071 | harry-potter-and-the-philosophers-stone:156#7 | fa->en | `3w` | کنه. واقعاً کابوسه | her,’ he said to Harry as they pushed their way into the crowded corridor. ‘She’s a n | 5.722x | `sentence` |
| C61818 | harry-potter-and-the-philosophers-stone:166#9 | fa->en | `2w` | گرفتی؟ چی | it?’ Ron asked as Harry joined them. ‘What’s | 4.889x | `sentence` |
| C62241 | harry-potter-and-the-philosophers-stone:167#3 | en->fa | `2w` | want anything | ملتمسانه گفت: «لااقل یه تیکه نون برشته بخور | 3.308x | `approx` |
| C62242 | harry-potter-and-the-philosophers-stone:167#3 | en->fa | `3w` | want anything.’ | ملتمسانه گفت: «لااقل یه تیکه نون برشته بخور | 2.867x | `approx` |
| C65359 | harry-potter-and-the-philosophers-stone:174#6 | fa->en | `3w` | مزخرفه! اسنیپ چرا | Rubbish,’ said Hagrid, who hadn’t heard a word of what had gone on next to him in the | 6.118x | `sentence` |

## 6. Synthetic Edge-Case Snapshot
| ID | Source | Dir | Cat | Src | Dst | Conf | Flags |
|---|---|---|---|---|---|---|---|
| C1 | synthetic:abbrev_decimal | en->fa | `1w_start` | Dr | در | `phonetic` | HAS_ABBREV |
| C2 | synthetic:abbrev_decimal | en->fa | `1w_mid` | Louis | پروفسور لین | `approx` | LOW_CONFIDENCE_APPROX, HAS_ABBREV |
| C3 | synthetic:abbrev_decimal | en->fa | `1w_end` | agree | کرد | `approx` | LOW_CONFIDENCE_APPROX, HAS_ABBREV |
| C4 | synthetic:abbrev_decimal | en->fa | `1w_random` | e.g | اندازه‌گیری | `approx` | LOW_CONFIDENCE_APPROX, HAS_ABBREV |
| C5 | synthetic:abbrev_decimal | en->fa | `1w_random` | in | قبل از | `approx` | LOW_CONFIDENCE_APPROX, HAS_ABBREV |
| C6 | synthetic:abbrev_decimal | en->fa | `1w_random` | did | موافقت کرد | `anchor` | HAS_ABBREV |
| C7 | synthetic:abbrev_decimal | en->fa | `1w_first_of_sent` | Dr | در | `phonetic` | HAS_ABBREV |
| C8 | synthetic:abbrev_decimal | en->fa | `1w_last_of_sent` | agree | کرد | `approx` | LOW_CONFIDENCE_APPROX, HAS_ABBREV |
| C9 | synthetic:abbrev_decimal | en->fa | `sub_word_raw` | Carter | کارتر | `phonetic` | HAS_ABBREV |
| C10 | synthetic:abbrev_decimal | en->fa | `1w_proper` | Carter | کارتر | `phonetic` | HAS_ABBREV |
| C11 | synthetic:abbrev_decimal | en->fa | `1w_digit` | 3.14 | ۳.۱۴ | `anchor` | HAS_ABBREV |
| C12 | synthetic:abbrev_decimal | en->fa | `2w` | 3.14 grams | ۳.۱۴ گرم | `phonetic` | HAS_ABBREV |
| C13 | synthetic:abbrev_decimal | en->fa | `2w` | Louis, e.g | مثلاً درست قبل | `approx` | LOW_CONFIDENCE_APPROX, HAS_ABBREV |
| C14 | synthetic:abbrev_decimal | en->fa | `3w` | at 9:30 | ۹:۳۰ صبح در سنت | `approx` | LOW_CONFIDENCE_APPROX, HAS_ABBREV |
| C15 | synthetic:abbrev_decimal | en->fa | `3w` | e.g., right | اندازه‌گیری | `approx` | LOW_CONFIDENCE_APPROX, HAS_ABBREV |
| C16 | synthetic:abbrev_decimal | en->fa | `4w` | Lin arrived; wait—did | صبر کن ... موافقت کرد | `anchor` | MULTI_SPAN_SPLIT, HAS_ABBREV |
| C17 | synthetic:abbrev_decimal | en->fa | `5w` | a.m. in St. Louis, e.g | سنت لوئیس، مثلاً درست قبل | `approx` | HAS_ABBREV |
| C18 | synthetic:abbrev_decimal | en->fa | `6w` | grams at 9:30 a.m | صبح در سنت لوئیس، مثلاً درست قبل | `approx` | HAS_ABBREV |
| C19 | synthetic:abbrev_decimal | en->fa | `pre_comma` | 9:30 a.m. in St. Louis | مثلاً درست قبل از رسیدن پروفسور لین | `approx` | HAS_ABBREV |
| C20 | synthetic:abbrev_decimal | en->fa | `post_comma` | e.g., right before | اندازه‌گیری | `approx` | HAS_ABBREV |
| C21 | synthetic:abbrev_decimal | en->fa | `span_comma` | 9:30 a.m. in St. Louis, e.g., right before | صبح در سنت لوئیس، مثلاً درست قبل از رسیدن پروفسور | `approx` | HAS_ABBREV |
| C22 | synthetic:abbrev_decimal | en->fa | `pre_punct` | measured 3.14 grams at 9 | ۳.۱۴ گرم را ساعت ۹:۳۰ صبح در سنت لوئیس، مثلا | `approx` | HAS_ABBREV |
| C23 | synthetic:abbrev_decimal | en->fa | `post_punct` | 30 a.m. in St. Louis, | مثلاً درست قبل از رسیدن پروفسور لین | `approx` | HAS_ABBREV |
| C24 | synthetic:abbrev_decimal | en->fa | `around_punct` | measured 3.14 grams at 9:30 a.m. in St. Louis | دکتر کارتر مقدار ۳.۱۴ گرم را ساعت ۹:۳۰ صبح در سنت لوئیس، مثلاً درست قبل از رسیدن پروف | `sentence` | HAS_ABBREV |
| C25 | synthetic:abbrev_decimal | en->fa | `1_sentence` | Dr. Carter measured 3.14 grams at 9:30 a.m. in St. Louis, e.g., right before Prof. Li | دکتر کارتر مقدار ۳.۱۴ گرم را ساعت ۹:۳۰ صبح در سنت لوئیس، مثلاً درست قبل از رسیدن پروف | `sentence` | HAS_ABBREV, ALMOST_FULL_SRC |
| C26 | synthetic:abbrev_decimal | en->fa | `full_paragraph` | Dr. Carter measured 3.14 grams at 9:30 a.m. in St. Louis, e.g., right before Prof. Li | دکتر کارتر مقدار ۳.۱۴ گرم را ساعت ۹:۳۰ صبح در سنت لوئیس، مثلاً درست قبل از رسیدن پروف | `sentence` | HAS_ABBREV |
| C27 | synthetic:abbrev_decimal | fa->en | `1w_start` | دکتر | Dr | `approx` | LOW_CONFIDENCE_APPROX, HAS_ABBREV |
| C28 | synthetic:abbrev_decimal | fa->en | `1w_mid` | درست | in | `approx` | LOW_CONFIDENCE_APPROX, HAS_ABBREV |
| C29 | synthetic:abbrev_decimal | fa->en | `1w_end` | کرد | did | `anchor` | HAS_ABBREV |
| C30 | synthetic:abbrev_decimal | fa->en | `1w_random` | خانم | Mrs | `anchor` | HAS_ABBREV |
| C31 | synthetic:abbrev_decimal | fa->en | `1w_random` | کرد | arrived | `approx` | LOW_CONFIDENCE_APPROX, HAS_ABBREV |
| C32 | synthetic:abbrev_decimal | fa->en | `1w_random` | ۳۰ | 30 | `anchor` | HAS_ABBREV |
| C33 | synthetic:abbrev_decimal | fa->en | `1w_first_of_sent` | دکتر | Dr | `approx` | LOW_CONFIDENCE_APPROX, HAS_ABBREV |
| C34 | synthetic:abbrev_decimal | fa->en | `1w_last_of_sent` | کرد | did | `anchor` | HAS_ABBREV |
| C35 | synthetic:abbrev_decimal | fa->en | `sub_word_raw` | پروفسور | Louis | `approx` | LOW_CONFIDENCE_APPROX, HAS_ABBREV |
| C36 | synthetic:abbrev_decimal | fa->en | `1w_zwnj` | اندازه‌گیری | before | `approx` | LOW_CONFIDENCE_APPROX, HAS_ABBREV |
| C37 | synthetic:abbrev_decimal | fa->en | `1w_digit` | ۳.۱۴ | 3.14 | `anchor` | HAS_ABBREV |
| C38 | synthetic:abbrev_decimal | fa->en | `2w` | مثلاً درست | 9:30 a.m | `approx` | LOW_CONFIDENCE_APPROX, HAS_ABBREV |
| C39 | synthetic:abbrev_decimal | fa->en | `2w` | پروفسور لین | Louis | `approx` | LOW_CONFIDENCE_APPROX, HAS_ABBREV |
| C40 | synthetic:abbrev_decimal | fa->en | `3w` | از رسیدن پروفسور | St. Louis | `approx` | LOW_CONFIDENCE_APPROX, HAS_ABBREV |
| C41 | synthetic:abbrev_decimal | fa->en | `3w` | دکتر کارتر مقدار | Dr. Carter measured | `phonetic` | HAS_ABBREV |
| C42 | synthetic:abbrev_decimal | fa->en | `4w` | سنت لوئیس، مثلاً درست | grams at 9:30 a.m | `approx` | HAS_ABBREV |
| C43 | synthetic:abbrev_decimal | fa->en | `5w` | اندازه‌گیری کرد؛ صبر کن—آیا | Lin arrived; wait—did Mrs | `anchor` | HAS_ABBREV |
| C44 | synthetic:abbrev_decimal | fa->en | `6w` | کارتر مقدار ۳.۱۴ گرم را | Carter measured | `approx` | HAS_ABBREV |
| C45 | synthetic:abbrev_decimal | fa->en | `pre_comma` | ۹:۳۰ صبح در سنت لوئیس | 3.14 grams at | `approx` | HAS_ABBREV |
| C46 | synthetic:abbrev_decimal | fa->en | `post_comma` | مثلاً درست قبل از | 9:30 a.m. in | `approx` | HAS_ABBREV |
| C47 | synthetic:abbrev_decimal | fa->en | `span_comma` | ۹:۳۰ صبح در سنت لوئیس، مثلاً درست قبل از | 3.14 grams at 9:30 a.m. in | `approx` | HAS_ABBREV |
| C48 | synthetic:abbrev_decimal | fa->en | `pre_punct` | مقدار ۳.۱۴ گرم را ساعت ۹ | Carter measured 3 | `approx` | HAS_ABBREV |
| C49 | synthetic:abbrev_decimal | fa->en | `post_punct` | ۳۰ صبح در سنت لوئیس، | 14 grams at | `approx` | HAS_ABBREV |
| C50 | synthetic:abbrev_decimal | fa->en | `around_punct` | ۳.۱۴ گرم را ساعت ۹:۳۰ صبح در سنت لوئیس | measured 3.14 grams at | `approx` | HAS_ABBREV |
| C51 | synthetic:abbrev_decimal | fa->en | `1_sentence` | دکتر کارتر مقدار ۳.۱۴ گرم را ساعت ۹:۳۰ صبح در سنت لوئیس، مثلاً درست قبل از رسیدن پروف | Dr. Carter measured 3.14 grams at 9:30 a.m. in St. Louis, e.g., right before Prof. Li | `sentence` | HAS_ABBREV, ALMOST_FULL_SRC |
| C52 | synthetic:abbrev_decimal | fa->en | `full_paragraph` | دکتر کارتر مقدار ۳.۱۴ گرم را ساعت ۹:۳۰ صبح در سنت لوئیس، مثلاً درست قبل از رسیدن پروف | Dr. Carter measured 3.14 grams at 9:30 a.m. in St. Louis, e.g., right before Prof. Li | `sentence` | HAS_ABBREV |
| C53 | synthetic:quotes_ellipsis | en->fa | `1w_start` | I | هرگز | `approx` | LOW_CONFIDENCE_APPROX, SENT_COUNT_MISMATCH |
| C54 | synthetic:quotes_ellipsis | en->fa | `1w_mid` | clock | پدربزرگش | `approx` | LOW_CONFIDENCE_APPROX, SENT_COUNT_MISMATCH |
| C55 | synthetic:quotes_ellipsis | en->fa | `1w_end` | me | می‌کنی | `approx` | LOW_CONFIDENCE_APPROX, SENT_COUNT_MISMATCH |
| C56 | synthetic:quotes_ellipsis | en->fa | `1w_random` | one | سال | `approx` | LOW_CONFIDENCE_APPROX, SENT_COUNT_MISMATCH |
| C57 | synthetic:quotes_ellipsis | en->fa | `1w_random` | I | هرگز | `approx` | LOW_CONFIDENCE_APPROX, SENT_COUNT_MISMATCH |
| C58 | synthetic:quotes_ellipsis | en->fa | `1w_random` | whispered | زمزمه کرد | `anchor` | SENT_COUNT_MISMATCH |
| C59 | synthetic:quotes_ellipsis | en->fa | `1w_first_of_sent` | I | هرگز | `approx` | LOW_CONFIDENCE_APPROX, SENT_COUNT_MISMATCH |
| C60 | synthetic:quotes_ellipsis | en->fa | `1w_last_of_sent` | 1968 | ۱۹۶۸ | `anchor` | SENT_COUNT_MISMATCH |
| C61 | synthetic:quotes_ellipsis | en->fa | `sub_word_raw` | whispered | زمزمه کرد | `anchor` | SENT_COUNT_MISMATCH |
| C62 | synthetic:quotes_ellipsis | en->fa | `1w_proper` | Sarah | که | `approx` | LOW_CONFIDENCE_APPROX, SENT_COUNT_MISMATCH |
| C63 | synthetic:quotes_ellipsis | en->fa | `1w_digit` | 1968 | ۱۹۶۸ | `anchor` | SENT_COUNT_MISMATCH |
| C64 | synthetic:quotes_ellipsis | en->fa | `2w` | break it | شکستنش را | `anchor` | SENT_COUNT_MISMATCH |
| C65 | synthetic:quotes_ellipsis | en->fa | `2w` | in 1968 | زمزمه کرد | `approx` | LOW_CONFIDENCE_APPROX, SENT_COUNT_MISMATCH |
| C66 | synthetic:quotes_ellipsis | en->fa | `3w` | old clock (the | قدیمی (همان ساعتی | `anchor` | SENT_COUNT_MISMATCH |
| C67 | synthetic:quotes_ellipsis | en->fa | `3w` | I never meant | هرگز قصد شکستنش | `anchor` | SENT_COUNT_MISMATCH |
| C68 | synthetic:quotes_ellipsis | en->fa | `4w` | to break it..." whispered | خیره شده بود، زمزمه کرد | `anchor` | SENT_COUNT_MISMATCH |
| C69 | synthetic:quotes_ellipsis | en->fa | `5w` | grandfather built in 1968). "Do | سال ۱۹۶۸ ساخته بود) خیره | `anchor` | SENT_COUNT_MISMATCH |
| C70 | synthetic:quotes_ellipsis | en->fa | `6w` | at the old clock (the one | به ساعت قدیمی (همان ساعتی که | `anchor` | SENT_COUNT_MISMATCH |
| C71 | synthetic:quotes_ellipsis | en->fa | `pre_comma` | it..." whispered Sarah | بود، زمزمه کرد | `anchor` | SENT_COUNT_MISMATCH |
| C72 | synthetic:quotes_ellipsis | en->fa | `post_comma` | staring at the old | که به ساعت قدیمی | `anchor` | SENT_COUNT_MISMATCH |
| C73 | synthetic:quotes_ellipsis | en->fa | `span_comma` | it..." whispered Sarah, staring at the old | قدیمی (همان ساعتی که پدربزرگش در سال ۱۹۶۸ ساخته بود) خیره | `approx` | SENT_COUNT_MISMATCH |
| C74 | synthetic:quotes_ellipsis | en->fa | `pre_period` | grandfather built in 1968). | سال ۱۹۶۸ ساخته بود) خیره | `anchor` | SENT_COUNT_MISMATCH |
| C75 | synthetic:quotes_ellipsis | en->fa | `post_period` | "Do you believe me?" | و پرسید: «باورم می‌کنی | `anchor` | SENT_COUNT_MISMATCH |
| C76 | synthetic:quotes_ellipsis | en->fa | `span_period` | grandfather built in 1968). "Do you believe me?" | ساخته بود) خیره شده بود، زمزمه کرد | `approx` | SENT_COUNT_MISMATCH |
| C77 | synthetic:quotes_ellipsis | en->fa | `pre_punct` | never meant to break it | هرگز قصد شکستنش را نداشتم | `sentence` | SENT_COUNT_MISMATCH |
| C78 | synthetic:quotes_ellipsis | en->fa | `post_punct` | .." whispered Sarah, | زمزمه کرد | `anchor` | SENT_COUNT_MISMATCH |
| C79 | synthetic:quotes_ellipsis | en->fa | `around_punct` | meant to break it..." whispered Sarah | سارا در حالی که به ساعت قدیمی (همان ساعتی که پدربزرگش در سال ۱۹۶۸ ساخته بود) خیره شده | `sentence` | SENT_COUNT_MISMATCH |
| C80 | synthetic:quotes_ellipsis | en->fa | `1_sentence` | "I never meant to break it..." whispered Sarah, staring at the old clock (the one her | سارا در حالی که به ساعت قدیمی (همان ساعتی که پدربزرگش در سال ۱۹۶۸ ساخته بود) خیره شده | `sentence` | SENT_COUNT_MISMATCH |

## 7. Random Multi-Paragraph Cross-Boundary Results
- **MP1** (`harry-potter-and-the-philosophers-stone:198#7 -> harry-potter-and-the-philosophers-stone:198#8`)
  - EN: `want more trouble,’ he mumbled. ↵ ‘You’ve got to stand up to`
  - FA: `زیر لب گفت: «نمی‌خوام دردسر بیشتری درست کنم ↵ باید جلوش وایسی`
- **MP2** (`of-mice-and-men:104#4 -> of-mice-and-men:104#5`)
  - EN: `than before. ↵ George took off his hat. He said`
  - FA: `از پیش ↵ جورج کلاهش را از سر برداشت. با صدایی لرزان گفت`
- **MP3** (`harry-potter-and-the-philosophers-stone:69#2 -> harry-potter-and-the-philosophers-stone:69#3`)
  - EN: `his knees trembling. ↵ Griphook unlocked the door`
  - FA: `تا زانوهایش نلرزند ↵ گریفوک در را باز کرد`
- **MP4** (`of-mice-and-men:80#4 -> of-mice-and-men:80#5`)
  - EN: `can do to you if you open. your trap?" ↵ Crooks stared hopelessly at her, and then`
  - FA: `خوب می‌دونی اگه دهن‌گشادت رو وا کنی چه بلایی می‌تونم سرت بیارم ↵ کروکس با ناامیدی و بیچارگی به او خیره`
- **MP5** (`harry-potter-and-the-philosophers-stone:138#4 -> harry-potter-and-the-philosophers-stone:138#5`)
  - EN: `Thousand or a Cleansweep Seven, I’d say.’ ↵ ‘I shall speak to Professor Dumbledore`
  - FA: `نیمبوس دو هزار یا یک کلین‌سوییپ هفت ↵ با پروفسور دامبلدور صحبت می‌کنم و`
- **MP6** (`harry-potter-and-the-philosophers-stone:60#2 -> harry-potter-and-the-philosophers-stone:60#3`)
  - EN: `said Hagrid. ↵ ‘Yeah – but we’ll go back in`
  - FA: `هاگرید گفت ↵ آره... اما با این برمی‌گردیم`
- **MP7** (`harry-potter-and-the-philosophers-stone:110 -> harry-potter-and-the-philosophers-stone:111#0`)
  - EN: `plunged it into a bucket of ice-cold water. ↵ He could see the`
  - FA: `را در سطلی پر از آب یخ فرو کرده است ↵ بلند را درست ببیند`
- **MP8** (`harry-potter-and-the-philosophers-stone:236#2 -> harry-potter-and-the-philosophers-stone:236#3`)
  - EN: `me off… Well, I suppose Bane’ll be happy.’ ↵ Hermione looked very frightened`
  - FA: `تموم کنه... خب، لابد بین از این بابت خوشحال می‌شه ↵ هرمیون خیلی ترسیده بود`
- **MP9** (`harry-potter-and-the-philosophers-stone:128#7 -> harry-potter-and-the-philosophers-stone:128#8`)
  - EN: `Ron. ‘I liked him a lot – great with animals.’ ↵ Harry wondered if Hagrid had changed the subject`
  - FA: `ران پرسید. «خیلی دوستش داشتم. با حیوانات عالی بود ↵ هری با خود فکر کرد آیا هاگرید عمداً موضوع را عوض کرده`
- **MP10** (`of-mice-and-men:66#0 -> of-mice-and-men:66#1`)
  - EN: `on his back. ↵ Crooks possessed several`
  - FA: `بار یک کوله‌پشتی بود ↵ کروکس چند جفت کفش داشت`
- **MP11** (`harry-potter-and-the-philosophers-stone:218#5 -> harry-potter-and-the-philosophers-stone:218#6`)
  - EN: `could sing!’ ↵ ‘Don’t,’ Harry advised her`
  - FA: `می‌خواد از خوشحالی آواز بخونم ↵ هری گفت: «این کار رو نکن.»`
- **MP12** (`harry-potter-and-the-philosophers-stone:204#5 -> harry-potter-and-the-philosophers-stone:204#6`)
  - EN: `speaking of Snape… ↵ A hooded figure came swiftly`
  - FA: `حالا که صحبت از اسنیپ شد ↵ شخصی شنل‌پوش و کلاه‌دار با عجله`
- **MP13** (`harry-potter-and-the-philosophers-stone:203#1 -> harry-potter-and-the-philosophers-stone:203#2`)
  - EN: `‘You tell him, Neville.’ ↵ ‘Longbottom`
  - FA: `جوابش رو دادی، نویل ↵ لانگ‌باتم`
- **MP14** (`harry-potter-and-the-philosophers-stone:93#7 -> harry-potter-and-the-philosophers-stone:93#8`)
  - EN: `was the name Albus Dumbledore. ↵ ‘So this is Dumbledore!’ said`
  - FA: `زیر تصویر اسم آلبوس دامبلدور ↵ پس این دامبلدوره!» هری گفت`
- **MP15** (`harry-potter-and-the-philosophers-stone:212#7 -> harry-potter-and-the-philosophers-stone:212#8`)
  - EN: `and excited. ↵ ‘It’s nearly out.’ He`
  - FA: `به استقبالشان آمد ↵ گفت: «دیگه چیزی نمونده.» و`
- **MP16** (`harry-potter-and-the-philosophers-stone:61 -> harry-potter-and-the-philosophers-stone:62#0`)
  - EN: `there of everything yeh need.’ ↵ Harry unfolded a second piece of paper`
  - FA: `هست از همه‌چیزهایی که لازم داری ↵ هری تکهٔ دوم کاغذ را که شب قبل`
- **MP17** (`harry-potter-and-the-philosophers-stone:230#3 -> harry-potter-and-the-philosophers-stone:230#4`)
  - EN: `next to Ronan. He looked skywards. ↵ ‘Mars is bright`
  - FA: `رونان ایستاد. بعد سرش را به طرف آسمان بلند کرد ↵ مریخ خیلی درخشانه`
- **MP18** (`harry-potter-and-the-philosophers-stone:36#3 -> harry-potter-and-the-philosophers-stone:36#4`)
  - EN: `room… make him get out…’ ↵ Harry sighed and stretched out`
  - FA: `زاری می‌کرد ... اتاق ↵ هری آهی کشید و روی تخت دراز`
- **MP19** (`harry-potter-and-the-philosophers-stone:68#6 -> harry-potter-and-the-philosophers-stone:68#7`)
  - EN: `doors leading off the hall. ↵ ‘What’s the You-Know-What`
  - FA: `درهای منشعب از تالار رفتند ↵ آن-که-می‌دانی در گاوصندوق`
- **MP20** (`of-mice-and-men:55#6 -> of-mice-and-men:55#7`)
  - EN: `, George." ↵ "No place for rabbits now`
  - FA: `جورج ↵ الان که جای خرگوش نداره`