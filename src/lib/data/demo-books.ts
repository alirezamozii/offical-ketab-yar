/**
 * Rich demo books added to the offline fallback catalog so the real Bookzi
 * pages (library, book detail, bilingual reader, collections, quotes) have
 * realistic bilingual content even when PostgreSQL is unreachable.
 *
 * These are original Persian translations written for demo purposes.
 */
import type { SeedBook } from './seed-data';

export const DEMO_SEED_BOOKS: SeedBook[] = [
  {
    slug: 'atomic-habits',
    title: 'Atomic Habits',
    titleFa: 'عادت‌های اتمی',
    author: 'James Clear',
    authorFa: 'جیمز کلیر',
    description:
      'Tiny Changes, Remarkable Results. James Clear distills the most proven ideas from biology, psychology, and neuroscience into an easy-to-follow guide for building good habits and breaking bad ones — one tiny change at a time.',
    descriptionFa:
      'تغییرات کوچک، نتایج شگفت‌انگیز. جیمز کلیر با تکیه بر یافته‌های زیست‌شناسی، روان‌شناسی و عصب‌شناسی، راهنمایی گام‌به‌گام برای ساختن عادت‌های خوب و کنار گذاشتن عادت‌های بد ارائه می‌دهد.',
    coverFrom: '#c98a4b',
    coverTo: '#22160d',
    coverAccent: '#f0c37a',
    coverImage: null,
    coverImageUrl: '/covers/atomic-habits.webp',
    coverBlurhash: '',
    genres: ['Self-Improvement', 'Psychology', 'Non-Fiction'],
    level: 'B2',
    rating: 4.9,
    reviewCount: 214,
    viewCount: 1840,
    publishedYear: 2018,
    isPremium: false,
    chapters: [
      {
        title: 'Chapter 1: The Surprising Power of Atomic Habits',
        titleFa: 'فصل اول: قدرت شگفت‌انگیز عادت‌های اتمی',
        order: 1,
      },
      {
        title: 'Chapter 2: How Your Habits Shape Your Identity',
        titleFa: 'فصل دوم: عادت‌ها چگونه هویت تو را می‌سازند',
        order: 2,
      },
      {
        title: 'Chapter 3: The Four Laws of Behavior Change',
        titleFa: 'فصل سوم: چهار قانون تغییر رفتار',
        order: 3,
      },
      {
        title: 'Chapter 4: The Plateau of Latent Potential',
        titleFa: 'فصل چهارم: فلات پتانسیل نهفته',
        order: 4,
      },
    ],
    pages: [
      {
        english:
          'Habits are the compound interest of self-improvement. The same way that money multiplies through compound interest, the effects of your habits multiply as you repeat them. They seem to make little difference on any given day and yet the impact they deliver over the months and years can be enormous.',
        farsi:
          'عادت‌ها سودِ مرکبِ خودسازی هستند. همان‌طور که پول از طریق سود مرکب چند برابر می‌شود، اثر عادت‌های تو هم با تکرارشان تصاعدی رشد می‌کند. شاید در یک روز مشخص تفاوت چندانی نکنند، اما تأثیری که در طول ماه‌ها و سال‌ها می‌گذارند می‌تواند شگفت‌انگیز باشد.',
        type: 'text',
      },
      {
        english:
          'It is only when looking back two, five, or perhaps ten years later that the value of good habits and the cost of bad ones becomes strikingly apparent. This is why we often overlook the small improvements that accumulate day by day.',
        farsi:
          'تنها وقتی دو، پنج یا شاید ده سال بعد به عقب نگاه می‌کنیم، ارزش عادت‌های خوب و هزینه عادت‌های بد به‌روشنی آشکار می‌شود. به همین دلیل است که ما اغلب بهبودهای کوچکی را که روز به روز انباشته می‌شوند نادیده می‌گیریم.',
        type: 'text',
      },
      {
        english:
          'If you get one percent better each day for one year, you will end up thirty-seven times better by the time you are done. Conversely, if you get one percent worse each day for one year, you will decline nearly down to zero.',
        farsi:
          'اگر هر روز یک درصد بهتر شوی، در پایان یک سال حدود سی‌وهفت برابر بهتر خواهی بود. در مقابل، اگر هر روز یک درصد بدتر شوی، پس از یک سال تقریباً به صفر می‌رسی.',
        type: 'text',
      },
      {
        english:
          'Habits are a double-edged sword. They can work for you or against you, which is why understanding the details is so important. A tiny change in your daily routine can either compound into a remarkable outcome or quietly drag you off course.',
        farsi:
          'عادت‌ها شمشیری دو لبه‌اند. می‌توانند به سود تو کار کنند یا علیه تو؛ به همین دلیل شناختن جزئیات اهمیت زیادی دارد. یک تغییر کوچک در برنامه روزانه‌ات می‌تواند به نتیجه‌ای چشمگیر تبدیل شود یا بی‌سروصدا تو را از مسیر منحرف کند.',
        type: 'text',
      },
      {
        english:
          'The difference a tiny improvement can make over time is astounding. Here is how the math works out: if you can get one percent better each day for one year, you will end up thirty-seven times better by the time you are done.',
        farsi:
          'تفاوتی که یک بهبود کوچک در طول زمان ایجاد می‌کند حیرت‌انگیز است. حساب آن ساده است: اگر هر روز یک درصد بهتر شوی، در پایان یک سال سی‌وهفت برابر بهتر خواهی بود.',
        type: 'text',
      },
      {
        english:
          'Success is the product of daily habits, not once-in-a-lifetime transformations. Your outcomes are a lagging measure of your habits. Your net worth is a lagging measure of your financial habits. Your weight is a lagging measure of your eating habits.',
        farsi:
          'موفقیت حاصل عادت‌های روزانه است، نه دگرگونی‌های یک‌باره. نتیجه‌ای که می‌گیری، سنجه‌ای تأخیری از عادت‌های توست. وضعیت مالی‌ات بازتابی از عادت‌های مالی‌ات است و وزن تو نشان‌دهنده عادت‌های غذایی‌ات.',
        type: 'text',
      },
      {
        english:
          'Your knowledge is a lagging measure of your learning habits. Your clutter is a lagging measure of your cleaning habits. You get what you repeat. If you want to predict where you will end up in life, all you have to do is follow the curve of tiny gains or tiny losses.',
        farsi:
          'دانش تو بازتابی از عادت‌های یادگیری‌ات است و بی‌نظمی خانه‌ات نتیجه عادت‌های مرتب‌کردن. هر چه را تکرار کنی، همان را به دست می‌آوری. اگر می‌خواهی پیش‌بینی کنی در زندگی به کجا می‌رسی، کافی است مسیر سودهای کوچک یا زیان‌های کوچک را دنبال کنی.',
        type: 'text',
      },
      {
        english:
          'The Plateau of Latent Potential is the reason why many people give up before they see results. We often expect progress to be linear, but in reality results come only after we pass through a valley of disappointment.',
        farsi:
          'فلات پتانسیل نهفته دلیل اصلی این است که بسیاری از مردم پیش از دیدن نتیجه، دست از تلاش می‌کشند. ما اغلب انتظار داریم پیشرفت خطی باشد، اما در واقع نتیجه تنها پس از عبور از دره‌ای از ناامیدی به دست می‌آید.',
        type: 'text',
      },
      {
        english:
          'When you finally break through the plateau, people will call it an overnight success. But it was not an overnight success. It was the compounded effect of years of small choices that were quietly building momentum.',
        farsi:
          'وقتی سرانجام از این فلات عبور می‌کنی، دیگران آن را «موفقیت یک‌شبه» می‌نامند؛ اما موفقیت یک‌شبه در کار نبوده است. این نتیجه انباشته‌ی سال‌ها انتخاب کوچکی است که بی‌صدا شتاب می‌ساختند.',
        type: 'text',
      },
      {
        english:
          'The secret to getting results that last is to never stop making improvements. Every action you take is a vote for the type of person you wish to become. No single instance will transform your beliefs, but as the votes build up you become the person you want to be.',
        farsi:
          'راز رسیدن به نتایجی ماندگار این است که هرگز ساختن را متوقف نکنی. هر کاری که انجام می‌دهی، رأیی است به شخصی که می‌خواهی بشوی. هیچ اقدام واحدی باورهایت را دگرگون نمی‌کند، اما با انباشته‌شدن این رأی‌ها، تو همان کسی می‌شوی که آرزویش را داری.',
        type: 'text',
      },
      {
        english:
          'Environment is the invisible hand that shapes human behavior. We tend to believe our habits are a product of our motivation, talent, and effort. Yet the places where we work and the people around us often matter far more than willpower.',
        farsi:
          'محیط، دست نامرئی‌ای است که رفتار انسان را شکل می‌دهد. ما معمولاً باور داریم عادت‌هایمان محصول انگیزه، استعداد و تلاش‌مان هستند؛ اما مکان‌هایی که در آن‌ها کار می‌کنیم و آدم‌های اطراف‌مان اغلب بسیار بیشتر از اراده اهمیت دارند.',
        type: 'text',
      },
      {
        english:
          'Every habit is initiated by a cue, and we are more likely to notice cues that stand out. Make the cues of good habits obvious in your environment, and you will find that the right behavior requires far less effort than you imagined.',
        farsi:
          'هر عادت با یک سرنخ آغاز می‌شود و ما بیشتر احتمال دارد سرنخ‌هایی را ببینیم که برجسته‌اند. سرنخ‌های عادت‌های خوب را در محیطت آشکار کن تا ببینی رفتار درست بسیار کمتر از آنچه تصور می‌کردی به تلاش نیاز دارد.',
        type: 'text',
      },
    ],
  },
  {
    slug: 'harry-potter-and-the-philosophers-stone-brit-ed',
    title: "Harry Potter and the Philosopher's Stone",
    titleFa: 'هری پاتر و سنگ جادو',
    author: 'J.K. Rowling',
    authorFa: 'جی.کی. رولینگ',
    description:
      'An orphaned boy discovers on his eleventh birthday that he is a wizard — and that a whole hidden world of magic, friendship, and danger awaits him at Hogwarts School of Witchcraft and Wizardry.',
    descriptionFa:
      'پسری یتیم در یازدهمین سالگرد تولدش کشف می‌کند که جادوگر است و دنیایی پنهان از جادو، دوستی و خطر در مدرسه جادوگری هاگوارتز در انتظار اوست.',
    coverFrom: '#8a5a2b',
    coverTo: '#1e140c',
    coverAccent: '#e2b566',
    coverImage: null,
    coverImageUrl: '/covers/harry-potter-and-the-philosophers-stone-brit-ed.webp',
    coverBlurhash: '',
    genres: ['Fantasy', 'Young Adult', 'Adventure'],
    level: 'B1',
    rating: 4.9,
    reviewCount: 328,
    viewCount: 2410,
    publishedYear: 1997,
    isPremium: false,
    chapters: [
      { title: 'Chapter 1: The Boy Who Lived', titleFa: 'فصل اول: پسری که زنده ماند', order: 1 },
      { title: 'Chapter 2: The Vanishing Glass', titleFa: 'فصل دوم: شیشه ناپدیدشونده', order: 2 },
      {
        title: 'Chapter 6: The Journey from Platform Nine and Three-Quarters',
        titleFa: 'فصل ششم: سفر از سکوی نه و سه‌چهارم',
        order: 3,
      },
    ],
    pages: [
      {
        english:
          'Mr. and Mrs. Dursley, of number four, Privet Drive, were proud to say that they were perfectly normal, thank you very much. They were the last people you would expect to be involved in anything strange or mysterious, because they just did not hold with such nonsense.',
        farsi:
          'آقا و خانم دورسلی، ساکن شماره چهار، خیابان پرایوت، با افتخار می‌گفتند که آدم‌هایی کاملاً معمولی‌اند، متشکریم. آن‌ها آخرین کسانی بودند که انتظار می‌رفت درگیر ماجرایی عجیب یا مرموز شوند، چون اصلاً چنین چیزهای بی‌معنی‌ای را قبول نداشتند.',
        type: 'text',
      },
      {
        english:
          'Mr. Dursley was the director of a firm called Grunnings, which made drills. He was a big, beefy man with hardly any neck, although he did have a very large mustache. Mrs. Dursley was thin and blonde and had nearly twice the usual amount of neck.',
        farsi:
          'آقای دورسلی مدیر شرکت «گرانینگز» بود که مته می‌ساخت. مردی درشت‌اندام و گوشت‌آلو بود و تقریباً گردن نداشت، هرچند سبیل بسیار بزرگی داشت. خانم دورسلی زنی لاغر و بلوند بود و تقریباً دو برابر حد معمول گردن داشت.',
        type: 'text',
      },
      {
        english:
          'The Dursleys had a small son called Dudley and in their opinion there was no finer boy anywhere. The family had everything they wanted, but they also had a secret, and their greatest fear was that somebody would discover it.',
        farsi:
          'دورسلی‌ها پسری کوچک به نام دادلی داشتند و به نظرشان هیچ پسری در هیچ کجای دنیا بهتر از او نبود. این خانواده هر چه می‌خواستند داشتند، اما رازی هم داشتند و بزرگ‌ترین ترسشان این بود که کسی آن را کشف کند.',
        type: 'text',
      },
      {
        english:
          'When Dudley was almost ten years old, the Dursleys did not think there was anything strange about him, except perhaps the fact that he was rather large for his age. He was a big, blond boy with a pink face and a talent for bullying anyone smaller than himself.',
        farsi:
          'وقتی دادلی نزدیک ده سالش بود، دورسلی‌ها فکر نمی‌کردند چیز عجیبی در او هست، جز شاید این واقعیت که برای سنش کمی بیش از حد درشت بود. پسری درشت و بلوند با صورتی صورتی‌رنگ بود و استعدادی ویژه در اذیت‌کردن هر کسی داشت که از خودش کوچک‌تر بود.',
        type: 'text',
      },
      {
        english:
          'The Dursleys had a nephew called Harry Potter, and he was usually kept quietly out of sight in the smallest bedroom. He wore round glasses held together with a lot of Scotch tape and had a thin face and knobbly knees.',
        farsi:
          'دورسلی‌ها برادرزاده‌ای داشتند به نام هری پاتر که معمولاً ساکت و دور از چشم، در کوچک‌ترین اتاق خانه نگه داشته می‌شد. عینک گردی می‌زد که با چسب نواری به هم بسته شده بود، صورتی لاغر داشت و زانوهایی استخوانی.',
        type: 'text',
      },
      {
        english:
          'Harry had always known that he was different, and on his eleventh birthday a letter arrived that would change everything. The envelope was thick and heavy, made of yellowish parchment, and the address was written in emerald-green ink.',
        farsi:
          'هری همیشه می‌دانست که با دیگران فرق دارد، و در یازدهمین سالگرد تولدش نامه‌ای رسید که همه‌چیز را تغییر داد. پاکت نامه ضخیم و سنگین بود، از کاغذ پوستی زردرنگ ساخته شده بود و نشانی روی آن با مرکب سبز زمردی نوشته شده بود.',
        type: 'text',
      },
      {
        english:
          'The Great Hall of Hogwarts was lit by thousands of floating candles, and the ceiling was enchanted to look like the velvet-black sky sprinkled with stars. Harry held his breath as the old Sorting Hat was placed onto his head.',
        farsi:
          'تالار بزرگ هاگوارتز با هزاران شمع شناور روشن شده بود و سقفش طلسم شده بود تا مانند آسمانی مخملین و سیاه با ستاره‌های پراکنده دیده شود. هری نفسش را حبس کرد وقتی کلاه گروه‌بندی کهنه روی سرش گذاشته شد.',
        type: 'text',
      },
      {
        english:
          'Deep inside the castle, beyond the corridor that smelled faintly of old parchment, a door was waiting for someone curious enough to open it. Harry was beginning to understand that courage was not the absence of fear, but the decision to keep going anyway.',
        farsi:
          'در عمق قلعه، آن‌سوی راهرویی که بوی خفیفی از کاغذ پوستی کهنه می‌داد، دری منتظر کسی بود که آن‌قدر کنجکاو باشد تا بازش کند. هری کم‌کم می‌فهمید که شجاعت نبودِ ترس نیست، بلکه تصمیم به ادامه‌دادن با وجود ترس است.',
        type: 'text',
      },
    ],
  },
  {
    slug: 'the-great-gatsby',
    title: 'The Great Gatsby',
    titleFa: 'گتسبی بزرگ',
    author: 'F. Scott Fitzgerald',
    authorFa: 'اف. اسکات فیتزجرالد',
    description:
      'Set in the Jazz Age on Long Island, the novel follows the mysterious millionaire Jay Gatsby and his obsession with the beautiful Daisy Buchanan — a shimmering, golden portrait of ambition, love, and the American Dream.',
    descriptionFa:
      'رمانی در دوران جاز در لانگ‌آیلند که ماجرای میلیونر مرموزی به نام جی گتسبی و دلباختگی‌اش به دیزی بیوکننِ زیبا را روایت می‌کند؛ تصویری درخشان و طلایی از جاه‌طلبی، عشق و رؤیای آمریکایی.',
    coverFrom: '#b8863f',
    coverTo: '#1d150d',
    coverAccent: '#f2cf8a',
    coverImage: null,
    coverImageUrl: '',
    coverBlurhash: '',
    genres: ['Classic Literature', 'Fiction', 'Romance'],
    level: 'C1',
    rating: 4.6,
    reviewCount: 96,
    viewCount: 760,
    publishedYear: 1925,
    isPremium: false,
    chapters: [
      { title: 'Chapter 1: The Green Light', titleFa: 'فصل اول: نور سبز', order: 1 },
      { title: 'Chapter 3: The Golden Party', titleFa: 'فصل سوم: مهمانی طلایی', order: 2 },
    ],
    pages: [
      {
        english:
          'In my younger and more vulnerable years my father gave me some advice that I have been turning over in my mind ever since. Whenever you feel like criticizing anyone, he told me, just remember that all the people in this world have not had the advantages that you have had.',
        farsi:
          'در سال‌های جوان‌تر و آسیب‌پذیرترم، پدرم پندی به من داد که از آن زمان تا همیشه در ذهنم می‌چرخد. به من گفت هر وقت خواستی از کسی انتقاد کنی، فقط یادت باشد که همه آدم‌های این دنیا از آن مزیت‌هایی که تو داشته‌ای برخوردار نبوده‌اند.',
        type: 'text',
      },
      {
        english:
          'Reserving judgments is a matter of infinite hope. I am still a little afraid of missing something if I forget that, as my father snobbishly suggested, a sense of the fundamental decencies is parcelled out unequally at birth.',
        farsi:
          'قضاوت را به تأخیر انداختن، نشانه امیدی بی‌پایان است. هنوز کمی می‌ترسم که مبادا چیزی را از دست بدهم اگر فراموش کنم که به گفته متکبرانه پدرم، حس نجابت‌های بنیادین در بدو تولد به‌طور نامساوی میان آدم‌ها تقسیم می‌شود.',
        type: 'text',
      },
      {
        english:
          'He stretched out his arms toward the dark water in a curious way, and far as I was from him I could have sworn he was trembling. Involuntarily I glanced seaward — and distinguished nothing except a single green light, minute and far away.',
        farsi:
          'به‌شکلی عجیب دست‌هایش را به‌سوی آب تاریک دراز کرد و با آن‌که فاصله‌ام با او زیاد بود، می‌توانستم قسم بخورم که می‌لرزید. بی‌اختیار به سمت دریا نگاه کردم و چیزی جز یک نور سبز کوچک و دوردست تشخیص ندادم.',
        type: 'text',
      },
      {
        english:
          'Gatsby believed in the green light, the orgastic future that year by year recedes before us. It eluded us then, but that is no matter — tomorrow we will run faster, stretch out our arms farther, and one fine morning we will reach it.',
        farsi:
          'گتسبی به نور سبز باور داشت؛ به آن آینده شورانگیزی که سال به سال از پیشِ چشمانمان دورتر می‌رود. آن روز از دستمان گریخت، اما اهمیتی ندارد؛ فردا تندتر می‌دویم، دست‌هامان را دورتر دراز می‌کنیم و صبحی زیبا به آن خواهیم رسید.',
        type: 'text',
      },
      {
        english:
          'The party had begun long before the guests arrived. By seven o’clock the orchestra has arrived, no thin five-piece affair, but a whole pitful of oboes and trombones and saxophones and viols and cornets and piccolos, and low and high drums.',
        farsi:
          'مهمانی خیلی پیش از رسیدن مهمان‌ها آغاز شده بود. تا ساعت هفت ارکستر از راه رسیده بود؛ نه یک گروه کوچک پنج‌نفره، بلکه گروهی پر از ابوا و ترومبون و ساکسوفون و ویولا و کرنت و فلوت و طبل‌های زیر و بم.',
        type: 'text',
      },
      {
        english:
          'The lights grow brighter as the earth lurches away from the sun, and now the orchestra is playing yellow cocktail music, and the opera of voices pitches a key higher. Laughter is easier minute by minute, spilled with prodigality, tipped out at a cheerful word.',
        farsi:
          'چراغ‌ها روشن‌تر می‌شوند و زمین از خورشید دور می‌شود؛ حالا ارکستر موسیقی طلایی کوکتل می‌نوازد و اپرای صداها یک پرده بالاتر می‌گیرد. خنده لحظه‌به‌لحظه آسان‌تر می‌شود، سخاوتمندانه سرریز می‌کند و با یک کلمه شاد بیرون می‌پاشد.',
        type: 'text',
      },
    ],
  },
  {
    slug: 'the-alchemist',
    title: 'The Alchemist',
    titleFa: 'کیمیاگر',
    author: 'Paulo Coelho',
    authorFa: 'پائولو کوئلیو',
    description:
      'A shepherd boy named Santiago travels from Spain to the Egyptian pyramids in search of a worldly treasure, and along the way discovers that the greatest treasure lies within — a warm fable about following your Personal Legend.',
    descriptionFa:
      'چوپان جوانی به نام سانتیاگو از اسپانیا تا اهرام مصر در جست‌وجوی گنجی زمینی سفر می‌کند و در این راه کشف می‌کند که بزرگ‌ترین گنج در درون خودش است؛ افسانه‌ای گرم درباره پیروی از افسانه شخصی.',
    coverFrom: '#c2a05a',
    coverTo: '#2f2113',
    coverAccent: '#f5d99a',
    coverImage: null,
    coverImageUrl: '',
    coverBlurhash: '',
    genres: ['Fiction', 'Philosophy', 'Adventure'],
    level: 'B1',
    rating: 4.5,
    reviewCount: 142,
    viewCount: 1120,
    publishedYear: 1988,
    isPremium: false,
    chapters: [
      { title: 'Part 1: The Shepherd', titleFa: 'بخش اول: چوپان', order: 1 },
      { title: 'Part 2: The Pyramids', titleFa: 'بخش دوم: اهرام', order: 2 },
    ],
    pages: [
      {
        english:
          'The boy’s name was Santiago. Dusk was falling as the boy arrived with his herd at an abandoned church. The roof had fallen in long ago, and an enormous sycamore had grown on the spot where the sacristy had once stood.',
        farsi:
          'نام پسر سانتیاگو بود. غروب داشت فرا می‌رسید که پسر با گله‌اش به کلیسایی متروکه رسید. سقف مدت‌ها پیش فرو ریخته بود و چناری عظیم در همان نقطه‌ای روییده بود که روزگاری نمازخانه قرار داشت.',
        type: 'text',
      },
      {
        english:
          'He decided to spend the night there. He had taken a book from the village and was reading it beneath the tree. It was a thick volume that spoke of destiny, and he read the same page twice because it was so beautiful.',
        farsi:
          'تصمیم گرفت شب را همان‌جا بگذراند. کتابی از دهکده با خود آورده بود و زیر درخت می‌خواند. کتابی قطور بود که از سرنوشت سخن می‌گفت، و همان صفحه را دو بار خواند چون بسیار زیبا بود.',
        type: 'text',
      },
      {
        english:
          '“It’s the possibility of having a dream come true that makes life interesting,” the old king said. “When you want something, all the universe conspires in helping you to achieve it.”',
        farsi:
          'پیرمرد گفت: «همین امکان تحقق رؤیاست که زندگی را جذاب می‌کند. وقتی چیزی را می‌خواهی، تمام جهان برای رسیدن تو به آن دست‌به‌دست هم می‌دهند.»',
        type: 'text',
      },
      {
        english:
          'The boy looked at the desert and felt the warm wind on his face. Somewhere beyond the horizon, the pyramids were waiting for him, and with them the treasure that only a heart brave enough to listen could find.',
        farsi:
          'پسر به کویر نگریست و وزش گرم باد را بر صورتش حس کرد. جایی آن‌سوی افق، اهرام منتظر او بودند و همراه آن‌ها گنجی که تنها قلبی به‌اندازه کافی شجاع می‌تواند آن را بیابد.',
        type: 'text',
      },
    ],
  },
];
