/**
 * src/lib/reader/core-lexicon.ts
 * -----------------------------------------------------------------------------
 * Lightweight (< 0.08ms) offline EN <-> FA bilingual core lexicon, fast stemmer,
 * SVO <-> SOV distortion cost, Persian Light Verb Compound (LVC) expander, and
 * clause-level lexical anchor builder.
 *
 * Designed to rescue the ~78% of offline highlight selections that previously
 * fell through to blind proportional `approx` matching when no `data.a` or
 * live dictionary lookup is available.
 * -----------------------------------------------------------------------------
 */

import type { RangeTuple } from '@/types/alignment';
import { isPersianLightVerb, normalizeDialectToken } from './alignment-smart-layers';

export interface LexToken {
  text: string;
  norm: string;
  stem: string;
  start: number;
  end: number;
  isStop: boolean;
  isVerbLike: boolean;
  isCapitalized: boolean;
}

export interface LexAnchorPair {
  srcStartIdx: number;
  srcEndIdx: number; // inclusive
  dstStartIdx: number;
  dstEndIdx: number; // inclusive
  score: number;
  kind: 'lex' | 'lvc';
}

const EN_STOP_WORDS = new Set([
  'a', 'an', 'the', 'of', 'to', 'in', 'on', 'at', 'by', 'for', 'with', 'from',
  'as', 'is', 'am', 'are', 'was', 'were', 'be', 'been', 'being', 'it', 'its',
  'this', 'that', 'these', 'those', 'and', 'or', 'but', 'if', 'so', 'than',
  'too', 'very', 'just', 'not', 'no', 'he', 'him', 'his', 'she', 'her', 'hers',
  'they', 'them', 'their', 'we', 'us', 'our', 'you', 'your', 'i', 'me', 'my',
]);

const FA_STOP_WORDS = new Set([
  'و', 'در', 'به', 'از', 'که', 'را', 'با', 'تا', 'برای', 'بر', 'یا', 'اما',
  'ولی', 'اگر', 'چون', 'پس', 'این', 'آن', 'او', 'من', 'تو', 'ما', 'شما',
  'آنها', 'آن‌ها', 'یک', 'هم', 'نیز', 'بود', 'است', 'هست', 'نیست', 'شد',
  'می', 'نمی', 'بی', 'نه', 'بله', 'آره', 'هیچ', 'هر', 'چه', 'کی',
]);

const EN_VERB_SUFFIX_RE = /(?:ing|ed|es|ize|ise|ate|ify)$/;
const EN_NON_VERB_ING = new Set([
  'something', 'anything', 'everything', 'nothing', 'morning', 'evening',
  'thing', 'things', 'king', 'ring', 'wing', 'spring', 'string', 'ceiling',
  'building', 'feeling', 'meaning', 'wedding', 'darling', 'sterling', 'pudding',
]);
const FA_PURE_COPULAS = new Set([
  'است', 'بود', 'هست', 'نیست', 'باش', 'باشد', 'باشند', 'بودند', 'بودم', 'بودی',
  'بودیم', 'بودید', 'هستم', 'هستی', 'هستیم', 'هستید', 'هستند', 'نیستم', 'نیستی',
  'نیستیم', 'نیستید', 'نیستند',
]);
const EN_COMMON_VERBS = new Set([
  'open', 'close', 'shut', 'look', 'see', 'watch', 'stare', 'glance', 'hear',
  'listen', 'say', 'tell', 'ask', 'answer', 'reply', 'speak', 'talk', 'shout',
  'yell', 'whisper', 'scream', 'cry', 'laugh', 'smile', 'grin', 'frown', 'nod',
  'shake', 'walk', 'run', 'go', 'come', 'leave', 'stay', 'sit', 'stand', 'turn',
  'stop', 'start', 'begin', 'end', 'finish', 'move', 'pull', 'push', 'hold',
  'keep', 'take', 'give', 'get', 'make', 'do', 'put', 'bring', 'find', 'lose',
  'know', 'think', 'feel', 'believe', 'want', 'need', 'like', 'love', 'hate',
  'fear', 'hope', 'try', 'help', 'work', 'play', 'read', 'write', 'learn',
  'teach', 'remember', 'forget', 'wait', 'follow', 'fall', 'jump', 'fly',
  'break', 'throw', 'catch', 'hit', 'eat', 'drink', 'sleep', 'wake', 'die',
  'live', 'kill', 'save', 'grow', 'seem', 'appear', 'mean', 'hear', 'send',
  'receive', 'show', 'hide', 'cover', 'drop', 'pick', 'carry', 'reach', 'point',
  'explain', 'understand', 'decide', 'choose', 'agree', 'refuse', 'promise',
  'warn', 'allow', 'expect', 'change', 'build', 'buy', 'sell', 'pay', 'cost',
  'use', 'need', 'become', 'remain', 'happen', 'win', 'pass', 'drive', 'ride',
  'step', 'climb', 'enter', 'exit', 'cross', 'return', 'raise', 'lift', 'lower',
  'sigh', 'gasp', 'pant', 'mutter', 'murmur', 'growl', 'snarl', 'snap', 'bark',
  'call', 'cut', 'hurt', 'wear', 'hang', 'lie', 'lay', 'rise', 'touch', 'kiss',
]);

/**
 * Compact high-frequency bilingual dictionary (~280 EN stems -> FA roots/phrases).
 * Covers core fiction dialogue, narration, motion, emotion, time, people, places,
 * and non-fiction/analytical vocabulary.
 */
const EN_TO_FA_ROOTS: Record<string, string[]> = {
  // Verbs — communication & perception
  anger: ['خشم', 'عصبان'],
  amuse: ['سرگرم', 'خنده'],
  bored: ['کسل', 'حوصله'],
  surprise: ['تعجب', 'شگفت'],
  confuse: ['گیج', 'مبهم'],
  yawn: ['خمیازه'],
  creep: ['پاورچین', 'خز'],
  peer: ['سرک', 'دقت', 'نگاه'],
  rummage: ['جستجو', 'گشت', 'زیرورو'],
  chuckle: ['خند'],
  unwelcome: ['ناخوشایند', 'ناخواسته'],
  boot: ['چکمه'],
  sight: ['دیدن', 'منظره', 'دید'],
  reason: ['دلیل', 'منطق'],
  mind: ['ذهن', 'فکر'],
  awake: ['بیدار'],
  asleep: ['خواب'],
  subject: ['موضوع'],
  bathroom: ['حمام', 'دستشویی'],
  bedroom: ['اتاق خواب'],
  garden: ['باغچه', 'باغ'],
  waiting: ['منتظر'],
  wait_: ['منتظر', 'صبر'],
  say: ['گفت', 'گوی', 'میگو', 'بگو'],
  tell: ['گفت', 'خبر', 'تعریف'],
  ask: ['پرس', 'خواست'],
  answer: ['پاسخ', 'جواب'],
  reply: ['پاسخ', 'جواب'],
  speak: ['صحبت', 'حرف', 'سخن'],
  talk: ['صحبت', 'حرف', 'گفتگو'],
  shout: ['فریاد', 'داد'],
  yell: ['فریاد', 'داد'],
  scream: ['جیغ', 'فریاد'],
  whisper: ['زمزمه', 'نجوا'],
  mutter: ['زیرلب', 'غرولند', 'زمزمه'],
  murmur: ['زمزمه', 'نجوا'],
  snarl: ['غری', 'خشم'],
  growl: ['غری', 'غرولند'],
  snap: ['تندی', 'پرخاش', 'تشر'],
  bark: ['تشر', 'توپی'],
  cry: ['گری', 'فریاد', 'جیغ'],
  laugh: ['خند'],
  smile: ['لبخند'],
  grin: ['پوزخند', 'نیشخند', 'لبخند'],
  frown: ['اخم'],
  sigh: ['آه'],
  gasp: ['نفس', 'هین'],
  nod: ['سر تکان', 'تایید'],
  look: ['نگاه', 'نظر', 'چشم'],
  see: ['دید', 'بین'],
  watch: ['تماشا', 'نگاه'],
  stare: ['خیره'],
  glance: ['نگاه', 'چشم'],
  hear: ['شنید', 'شنو'],
  listen: ['گوش'],
  smell: ['بو'],
  touch: ['لمس', 'دست'],
  feel: ['احساس', 'حس'],

  // Verbs — action & motion
  open: ['باز'],
  close: ['بست', 'بند'],
  shut: ['بست', 'بند', 'ساکت'],
  lock: ['قفل'],
  turn: ['چرخ', 'برگشت', 'رو'],
  walk: ['قدم', 'راه', 'رفت'],
  run: ['دوید', 'دو', 'فرار'],
  go: ['رفت', 'رو', 'برو'],
  come: ['آمد', 'آی', 'اومد', 'بیا'],
  leave: ['ترک', 'رفت', 'گذاشت'],
  stay: ['ماند', 'مون', 'اقامت'],
  enter: ['وارد', 'داخل'],
  exit: ['خارج', 'بیرون'],
  return: ['برگشت', 'بازگشت'],
  follow: ['دنبال', 'تعقیب'],
  sit: ['نشست', 'نشین'],
  stand: ['ایستاد', 'بلند'],
  rise: ['بلند', 'برخاست', 'طلوع'],
  fall: ['افتاد', 'سقوط'],
  drop: ['انداخت', 'افتاد', 'قطره'],
  jump: ['پرید', 'جهید', 'پرش'],
  fly: ['پرواز', 'پرید'],
  climb: ['بالا'],
  step: ['قدم', 'گام'],
  stop: ['توقف', 'ایستاد', 'متوقف'],
  wait: ['منتظر', 'صبر'],
  move: ['حرکت', 'تکان', 'جابجا'],
  pull: ['کشید', 'کش'],
  push: ['هل', 'فشار'],
  hold: ['نگه', 'گرفت', 'دست'],
  grab: ['قاپید', 'چنگ', 'گرفت'],
  catch: ['گرفت', 'گیر'],
  throw: ['پرتاب', 'انداخت'],
  hit: ['زد', 'ضربه'],
  knock: ['زد', 'در زد'],
  break: ['شکست', 'شکن'],
  cut: ['برید', 'قطع'],
  carry: ['حمل', 'برد'],
  bring: ['آورد', 'آور'],
  take: ['گرفت', 'برد'],
  give: ['داد', 'ده'],
  put: ['گذاشت', 'قرار'],
  send: ['فرستاد', 'ارسال'],
  pick: ['برداشت', 'چید', 'انتخاب'],
  point: ['اشاره', 'نکته'],
  reach: ['رسید', 'دست'],
  show: ['نشان'],
  hide: ['پنهان', 'قایم'],
  cover: ['پوشاند', 'پوشش'],
  find: ['پیدا', 'یافت'],
  lose: ['گم', 'باخت', 'دست'],
  win: ['برد', 'پیروز'],
  eat: ['خورد', 'خور'],
  drink: ['نوشید', 'خورد'],
  sleep: ['خواب'],
  wake: ['بیدار'],
  die: ['مرد', 'مرگ'],
  live: ['زندگی', 'زیست'],
  kill: ['کشت', 'قتل'],
  save: ['نجات', 'ذخیره'],
  fight: ['جنگ', 'دعوا', 'مبارزه'],
  play: ['بازی', 'نواخت'],
  work: ['کار'],
  read: ['خواند', 'مطالعه'],
  write: ['نوشت', 'نویس'],
  draw: ['کشید', 'نقاشی'],
  buy: ['خرید'],
  sell: ['فروخت'],
  pay: ['پرداخت', 'پول'],
  build: ['ساخت', 'ساز'],
  make: ['ساخت', 'کرد', 'درست'],
  do: ['کرد', 'انجام'],
  try: ['تلاش', 'سعی', 'امتحان'],
  help: ['کمک', 'یاری'],
  start: ['شروع', 'آغاز'],
  begin: ['شروع', 'آغاز'],
  end: ['پایان', 'تمام', 'آخر'],
  finish: ['تمام', 'پایان'],
  continue: ['ادامه'],
  change: ['تغییر', 'عوض'],
  grow: ['رشد', 'بزرگ'],
  happen: ['اتفاق', 'رخ'],
  appear: ['ظاهر', 'پیدا'],
  disappear: ['ناپدید', 'غیب'],
  seem: ['نظر', 'رسید'],
  keep: ['نگه', 'حفظ'],
  shake: ['تکان', 'لرز'],
  tremble: ['لرز'],
  blink: ['پلک'],
  cough: ['سرفه'],
  swell: ['باد', 'ورم'],
  burst: ['ترکی', 'منفجر'],
  hurry: ['عجله', 'شتاب'],

  // Verbs — cognition & emotion
  know: ['دان', 'شناس', 'فهم'],
  think: ['فکر', 'گمان', 'تصور', 'اندیش'],
  believe: ['باور', 'اعتقاد'],
  understand: ['فهم', 'درک'],
  remember: ['یاد', 'خاطر'],
  forget: ['فراموش', 'یاد'],
  learn: ['یاد', 'آموخت'],
  teach: ['آموزش', 'درس', 'یاد'],
  mean: ['معنی', 'منظور'],
  want: ['خواست', 'خواه'],
  need: ['نیاز', 'لازم'],
  wish: ['آرزو', 'کاش'],
  hope: ['امید'],
  expect: ['انتظار', 'توقع'],
  like: ['دوست', 'خوش'],
  love: ['عشق', 'دوست', 'عاشق'],
  hate: ['تنفر', 'متنفر', 'بدش'],
  fear: ['ترس', 'وحشت'],
  worry: ['نگران', 'دلواپس'],
  decide: ['تصمیم'],
  choose: ['انتخاب'],
  agree: ['موافق', 'قبول'],
  refuse: ['امتناع', 'رد', 'نپذیر'],
  promise: ['قول', 'وعده'],
  warn: ['هشدار', 'اخطار'],
  explain: ['توضیح', 'شرح'],
  describe: ['توصیف'],
  suppose: ['فرض', 'گمان'],
  notice: ['متوجه', 'توجه'],
  realize: ['متوجه', 'فهمید', 'دریافت'],
  discover: ['کشف', 'فهمید'],
  imagine: ['تصور', 'خیال'],
  wonder: ['تعجب', 'کنجکاو'],
  ignore: ['نادیده', 'توجه'],
  care: ['اهمیت', 'مراقب'],

  // Core nouns — people & body
  man: ['مرد'],
  woman: ['زن'],
  boy: ['پسر'],
  girl: ['دختر'],
  child: ['بچه', 'کودک'],
  children: ['بچه', 'کودک'],
  baby: ['نوزاد', 'بچه'],
  people: ['مردم', 'آدم', 'کس'],
  person: ['شخص', 'آدم', 'نفر'],
  friend: ['دوست', 'رفیق'],
  enemy: ['دشمن'],
  family: ['خانواده'],
  father: ['پدر', 'بابا'],
  mother: ['مادر', 'مامان'],
  brother: ['برادر', 'داداش'],
  sister: ['خواهر'],
  son: ['پسر'],
  daughter: ['دختر'],
  husband: ['شوهر', 'همسر'],
  wife: ['زن', 'همسر'],
  uncle: ['عمو', 'دایی'],
  aunt: ['خاله', 'عمه'],
  cousin: ['پسرعمو', 'پسرخاله', 'دخترعمو', 'دخترخاله'],
  sir: ['آقا', 'قربان'],
  mr: ['آقا'],
  mrs: ['خانم'],
  miss: ['دوشیزه', 'خانم'],
  prof: ['پروفسور', 'استاد'],
  professor: ['پروفسور', 'استاد'],
  teacher: ['معلم', 'استاد'],
  student: ['دانشآموز', 'شاگرد', 'دانشجو'],
  doctor: ['دکتر', 'پزشک'],
  king: ['پادشاه', 'شاه'],
  queen: ['ملکه'],
  giant: ['غول'],
  wizard: ['جادوگر'],
  witch: ['جادوگر', 'ساحره'],
  head: ['سر'],
  face: ['صورت', 'چهره'],
  eye: ['چشم'],
  ear: ['گوش'],
  nose: ['بینی', 'دماغ'],
  mouth: ['دهان', 'دهن'],
  lip: ['لب'],
  tooth: ['دندان'],
  teeth: ['دندان'],
  hair: ['مو'],
  neck: ['گردن'],
  shoulder: ['شانه', 'دوش'],
  arm: ['بازو', 'دست'],
  hand: ['دست'],
  finger: ['انگشت'],
  leg: ['پا'],
  foot: ['پا'],
  feet: ['پا'],
  heart: ['قلب', 'دل'],
  blood: ['خون'],
  body: ['بدن', 'جسم'],
  voice: ['صدا'],
  smile_: ['لبخند'],

  // Core nouns — places, objects & nature
  house: ['خانه', 'خونه'],
  home: ['خانه', 'خونه'],
  room: ['اتاق'],
  door: ['در'],
  window: ['پنجره'],
  wall: ['دیوار'],
  floor: ['کف', 'طبقه'],
  roof: ['سقف', 'پشتبام'],
  stair: ['پله'],
  street: ['خیابان', 'کوچه'],
  road: ['جاده', 'راه'],
  city: ['شهر'],
  town: ['شهر'],
  country: ['کشور'],
  world: ['دنیا', 'جهان'],
  school: ['مدرسه'],
  office: ['دفتر', 'اداره'],
  table: ['میز'],
  chair: ['صندلی'],
  bed: ['تخت'],
  book: ['کتاب'],
  letter: ['نامه', 'حرف'],
  paper: ['کاغذ'],
  money: ['پول'],
  car: ['ماشین', 'اتومبیل'],
  train: ['قطار'],
  key: ['کلید'],
  box: ['جعبه', 'صندوق'],
  bag: ['کیف', 'کیسه'],
  hat: ['کلاه'],
  cloak: ['ردا', 'شنل'],
  coat: ['کت', 'پالتو'],
  glass: ['عینک', 'لیوان', 'شیشه'],
  glasses: ['عینک'],
  water: ['آب'],
  fire: ['آتش'],
  air: ['هوا'],
  sky: ['آسمان'],
  sun: ['خورشید', 'آفتاب'],
  moon: ['ماه'],
  star: ['ستاره'],
  tree: ['درخت'],
  forest: ['جنگل'],
  cat: ['گربه'],
  dog: ['سگ'],
  owl: ['جغد'],
  bird: ['پرنده'],
  wand: ['چوبدستی', 'عصا'],
  magic: ['جادو', 'سحر'],
  dark: ['تاریک', 'ظلمت'],
  light: ['نور', 'روشن', 'سبک'],
  shadow: ['سایه'],
  sound: ['صدا'],
  noise: ['صدا', 'سروصدا', 'شلوغ'],
  secret: ['راز'],
  name: ['نام', 'اسم'],
  word: ['کلمه', 'واژه', 'حرف'],
  story: ['داستان', 'قصه'],
  question: ['سوال', 'پرسش'],
  problem: ['مشکل', 'مساله'],
  idea: ['فکر', 'ایده'],
  truth: ['حقیقت', 'راست'],
  lie: ['دروغ'],
  life: ['زندگی'],
  death: ['مرگ'],
  time: ['زمان', 'وقت'],
  year: ['سال'],
  month: ['ماه'],
  week: ['هفته'],
  day: ['روز'],
  night: ['شب'],
  morning: ['صبح'],
  afternoon: ['بعدازظهر', 'عصر'],
  evening: ['عصر', 'شب'],
  hour: ['ساعت'],
  minute: ['دقیقه'],
  second: ['ثانیه', 'دوم'],
  moment: ['لحظه'],
  today: ['امروز'],
  tomorrow: ['فردا'],
  yesterday: ['دیروز'],
  now: ['الان', 'حالا'],
  then: ['آنگاه', 'بعد', 'سپس'],
  soon: ['زود', 'بهزودی'],
  always: ['همیشه'],
  never: ['هرگز', 'هیچوقت'],
  sometimes: ['گاهی', 'بعضی'],
  again: ['دوباره', 'باز'],
  still: ['هنوز', 'آرام'],
  already: ['قبلا', 'پیشتر'],
  before: ['قبل', 'پیش'],
  after: ['بعد', 'پس'],

  // Adjectives & adverbs
  good: ['خوب'],
  bad: ['بد'],
  big: ['بزرگ'],
  large: ['بزرگ'],
  small: ['کوچک'],
  little: ['کوچک', 'کمی', 'کم'],
  long: ['بلند', 'طولانی', 'دراز'],
  short: ['کوتاه'],
  tall: ['بلند'],
  old: ['پیر', 'قدیمی', 'کهنه'],
  young: ['جوان'],
  new: ['جدید', 'نو'],
  hot: ['داغ', 'گرم'],
  cold: ['سرد'],
  fast: ['سریع', 'تند'],
  quick: ['سریع', 'تند', 'فوری'],
  slow: ['آهسته', 'کند'],
  loud: ['بلند', 'پرصدا'],
  quiet: ['آرام', 'ساکت'],
  silent: ['ساکت', 'خاموش'],
  happy: ['خوشحال', 'شاد'],
  sad: ['غمگین', 'ناراحت'],
  angry: ['عصبانی', 'خشمگین'],
  afraid: ['ترسید', 'میترس'],
  scared: ['ترسید'],
  sorry: ['متاسف', 'ببخشید'],
  proud: ['مفتخر', 'افتخار'],
  strange: ['عجیب', 'غریب'],
  weird: ['عجیب', 'غریب'],
  mysterious: ['مرموز', 'اسرارآمیز'],
  normal: ['عادی', 'معمولی'],
  nonsense: ['چرند', 'بیهوده', 'مزخرف'],
  special: ['خاص', 'ویژه'],
  important: ['مهم'],
  different: ['متفاوت', 'مختلف'],
  same: ['همان', 'یکسان'],
  right: ['درست', 'راست', 'حق'],
  wrong: ['غلط', 'اشتباه'],
  true: ['درست', 'راست', 'حقیقی'],
  real: ['واقعی'],
  sure: ['مطمئن'],
  ready: ['آماده'],
  alone: ['تنها'],
  empty: ['خالی'],
  full: ['پر'],
  heavy: ['سنگین'],
  hard: ['سخت', 'دشوار'],
  easy: ['آسان', 'راحت'],
  soft: ['نرم', 'آرام'],
  bright: ['روشن', 'درخشان'],
  black: ['سیاه', 'مشکی'],
  white: ['سفید'],
  red: ['سرخ', 'قرمز'],
  green: ['سبز'],
  blue: ['آبی'],
  yellow: ['زرد'],
  grey: ['خاکستری'],
  gray: ['خاکستری'],
  purple: ['بنفش'],
  gold: ['طلایی', 'طلا'],
  silver: ['نقره‌ای', 'نقره'],
  suddenly: ['ناگهان', 'یهو'],
  carefully: ['دقت', 'مراقب'],
  slowly: ['آهسته', 'یواش'],
  quickly: ['سریع', 'فوری'],
  finally: ['بالاخره', 'سرانجام'],
  maybe: ['شاید'],
  perhaps: ['شاید'],
  probably: ['احتمالا'],
  almost: ['تقریبا'],
  enough: ['کافی'],
  together: ['باهم'],
  back: ['عقب', 'پشت', 'برگشت'],
  away: ['دور'],
  here: ['اینجا'],
  there: ['آنجا'],
  where: ['کجا'],
  when: ['کی', 'وقتی'],
  why: ['چرا'],
  how: ['چطور', 'چگونه'],
  number: ['شماره', 'عدد'],
  first: ['اول', 'نخست'],
  last: ['آخر', 'گذشته'],
  next: ['بعدی'],
  every: ['هر'],
  all: ['همه', 'تمام'],
  many: ['زیاد', 'بسیاری'],
  much: ['زیاد', 'خیلی'],
  some: ['بعضی', 'کمی', 'چند'],
  more: ['بیشتر'],
  most: ['بیشتر', 'اکثر'],
  nothing: ['هیچ', 'هیچچیز'],
  something: ['چیزی'],
  everything: ['همهچیز'],
  anything: ['چیزی'],
  someone: ['کسی'],
  everyone: ['همه'],
  nobody: ['هیچکس'],
  housework: ['کارخانه'],
  owl_: ['جغد'],
  professor_: ['پروفسور'],
};

const EN_IRREGULAR_TO_BASE: Record<string, string> = {
  went: 'go', gone: 'go', came: 'come', saw: 'see', seen: 'see',
  said: 'say', told: 'tell', asked: 'ask', made: 'make', took: 'take',
  taken: 'take', gave: 'give', given: 'give', got: 'get', gotten: 'get',
  found: 'find', lost: 'lose', kept: 'keep', held: 'hold', brought: 'bring',
  thought: 'think', knew: 'know', known: 'know', felt: 'feel', left: 'leave',
  ran: 'run', sat: 'sit', stood: 'stand', heard: 'hear', spoke: 'speak',
  spoken: 'speak', broke: 'break', broken: 'break', fell: 'fall', fallen: 'fall',
  ate: 'eat', eaten: 'eat', drank: 'drink', drunk: 'drink', slept: 'sleep',
  woke: 'wake', woken: 'wake', died: 'die', grew: 'grow', grown: 'grow',
  threw: 'throw', thrown: 'throw', caught: 'catch', bought: 'buy', sold: 'sell',
  paid: 'pay', built: 'build', sent: 'send', cut: 'cut', hit: 'hit',
  put: 'put', shut: 'shut', read: 'read', wrote: 'write', written: 'write',
  rose: 'rise', risen: 'rise', flew: 'fly', flown: 'fly', met: 'meet',
  hid: 'hide', hidden: 'hide', began: 'begin', begun: 'begin', won: 'win',
  did: 'do', done: 'do', had: 'have', was: 'be', were: 'be', been: 'be',
  children: 'child', men: 'man', women: 'woman', feet: 'foot', teeth: 'tooth',
  people: 'people', glasses: 'glass',
};

// Build reverse index FA root -> EN stems lazily once on module load
const FA_ROOT_TO_EN: Map<string, string[]> = (() => {
  const map = new Map<string, string[]>();
  for (const [en, faList] of Object.entries(EN_TO_FA_ROOTS)) {
    const cleanEn = en.replace(/_$/, '');
    for (const fa of faList) {
      const normFa = fa.replace(/\u200c/g, '').replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/آ/g, 'ا');
      const existing = map.get(normFa);
      if (existing) existing.push(cleanEn);
      else map.set(normFa, [cleanEn]);
    }
  }
  return map;
})();

export function normalizeForLex(raw: string, lang: 'en' | 'fa'): string {
  if (lang === 'en') {
    return normalizeDialectToken(raw, 'en').replace(/[^a-z0-9'-]/g, '').replace(/'s$/, '');
  }
  return normalizeDialectToken(raw, 'fa')
    .replace(/[\u064B-\u065F\u0670\u200c]/g, '')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ه')
    .replace(/أ|إ|آ/g, 'ا')
    .trim();
}

export function fastStem(raw: string, lang: 'en' | 'fa'): string {
  const norm = normalizeForLex(raw, lang);
  if (!norm) return '';
  if (lang === 'en') {
    if (EN_IRREGULAR_TO_BASE[norm]) return EN_IRREGULAR_TO_BASE[norm];
    if (EN_TO_FA_ROOTS[norm]) return norm;
    let s = norm;
    if (s.length > 4 && s.endsWith('ing')) s = s.slice(0, -3);
    else if (s.length > 4 && s.endsWith('ied')) s = s.slice(0, -3) + 'y';
    else if (s.length > 3 && s.endsWith('ed')) s = s.slice(0, -2);
    else if (s.length > 4 && s.endsWith('ies')) s = s.slice(0, -3) + 'y';
    else if (s.length > 3 && s.endsWith('es') && !/(?:ss|us)$/.test(s)) s = s.slice(0, -2);
    else if (s.length > 3 && s.endsWith('s') && !s.endsWith('ss')) s = s.slice(0, -1);
    else if (s.length > 4 && s.endsWith('ly')) s = s.slice(0, -2);
    // Double consonant fix (`stopped` -> `stop`)
    if (s.length >= 4 && s[s.length - 1] === s[s.length - 2] && /[bdfgklmnprt]/.test(s[s.length - 1])) {
      s = s.slice(0, -1);
    }
    if (EN_TO_FA_ROOTS[s]) return s;
    if (EN_TO_FA_ROOTS[s + 'e']) return s + 'e';
    return s;
  }

  // Persian fast stemmer
  let s = norm.replace(/^(?:ن?می)(?=[\u0600-\u06FF]{2,})/, '');
  if (s.length >= 4 && s.startsWith('ب')) {
    const candidate = s.slice(1);
    if (isPersianLightVerb(candidate) || FA_ROOT_TO_EN.has(candidate)) s = candidate;
  }
  s = s.replace(
    /(?:هایشان|هایمان|هایتان|هایش|هایم|هایت|هایی|های|ها|ترین|تر|اند|یم|ید|ند|شان|مان|تان|ات|ام|اش|ای|ان|ی)$/,
    '',
  );
  return s.length >= 2 ? s : norm;
}

export function tokenizeLex(text: string, range: RangeTuple, lang: 'en' | 'fa'): LexToken[] {
  const slice = text.slice(range[0], range[1]);
  const re = lang === 'fa' ? /[\p{L}\p{N}\u200c]+/gu : /[A-Za-z0-9’']+/g;
  const out: LexToken[] = [];
  for (const m of slice.matchAll(re)) {
    const raw = m[0];
    const start = range[0] + (m.index ?? 0);
    const end = start + raw.length;
    const norm = normalizeForLex(raw, lang);
    const stem = fastStem(raw, lang);
    const isStop = lang === 'en' ? EN_STOP_WORDS.has(norm) : FA_STOP_WORDS.has(norm);
    const isVerbLike =
      lang === 'en'
        ? EN_COMMON_VERBS.has(stem) || (EN_VERB_SUFFIX_RE.test(norm) && !EN_NON_VERB_ING.has(norm))
        : (isPersianLightVerb(norm) && !FA_PURE_COPULAS.has(norm)) || /(?:ید|اد|ود|ست|رد|زد|فت|شت|ند|یم)$/.test(norm);
    const isCapitalized = lang === 'en' && /^[A-Z]/.test(raw);
    out.push({ text: raw, norm, stem, start, end, isStop, isVerbLike, isCapitalized });
  }
  return out;
}

/**
 * SVO <-> SOV aware positional distortion cost:
 * Natural Persian places the verb near the end of the clause (`faPos >= 0.62`),
 * while English places it early/mid (`0.05 <= enPos <= 0.65`).
 */
export function svoDistortionCost(
  srcIdx: number,
  srcLen: number,
  dstIdx: number,
  dstLen: number,
  enTok: LexToken,
  faTok: LexToken,
): number {
  const enPos = (srcIdx + 0.5) / Math.max(1, srcLen);
  const faPos = (dstIdx + 0.5) / Math.max(1, dstLen);
  if (faPos >= 0.62 && enPos >= 0.05 && enPos <= 0.65 && enTok.isVerbLike && faTok.isVerbLike) {
    return 0.08;
  }
  return Math.abs(enPos - faPos) * 0.9;
}

/**
 * Automatically expands a matched Persian token to include its Light Verb Compound
 * partner (e.g. `باز` + `کرد`, `فریاد` + `زد`, `نگاه` + `کرد`).
 */
export function expandPersianCompoundVerb(tokens: LexToken[], idx: number): [number, number] {
  if (idx < 0 || idx >= tokens.length) return [idx, idx];
  const cur = tokens[idx];
  if (FA_PURE_COPULAS.has(cur.norm)) return [idx, idx];
  if (isPersianLightVerb(cur.norm) && idx > 0 && !tokens[idx - 1].isStop) {
    return [idx - 1, idx];
  }
  if (
    idx + 1 < tokens.length &&
    isPersianLightVerb(tokens[idx + 1].norm) &&
    !FA_PURE_COPULAS.has(tokens[idx + 1].norm) &&
    !cur.isStop
  ) {
    return [idx, idx + 1];
  }
  return [idx, idx];
}

/**
 * Scores a direct lexical match between an EN token and a FA token using
 * the compact offline root table. Returns 0 when unrelated.
 */
export function scoreLexPair(enTok: LexToken, faTok: LexToken): number {
  if (enTok.isStop || faTok.isStop) return 0;
  const candidates = EN_TO_FA_ROOTS[enTok.stem] ?? EN_TO_FA_ROOTS[enTok.norm];
  if (!candidates) return 0;

  for (const rawFa of candidates) {
    const root = rawFa.replace(/\s+/g, '').replace(/\u200c/g, '');
    if (faTok.norm === root || faTok.stem === root) return 1.0;
    if (root.length >= 3 && (faTok.norm.startsWith(root) || faTok.stem.startsWith(root))) return 0.92;
    if (root.length >= 2 && faTok.norm.includes(root) && faTok.norm.length <= root.length + 4) {
      return 0.86;
    }
  }
  return 0;
}

/**
 * Builds clause-level lexical anchors between EN and FA token sequences,
 * accounting for SVO <-> SOV verb movement and automatic Persian LVC expansion.
 */
export function buildClauseLexicalAnchors(
  srcTokens: LexToken[],
  dstTokens: LexToken[],
  sourceLang: 'en' | 'fa',
): LexAnchorPair[] {
  const anchors: LexAnchorPair[] = [];
  const usedDst = new Set<number>();

  for (let si = 0; si < srcTokens.length; si++) {
    const st = srcTokens[si];
    if (st.isStop) continue;

    let bestDj = -1;
    let bestScore = 0;

    for (let dj = 0; dj < dstTokens.length; dj++) {
      if (usedDst.has(dj)) continue;
      const dt = dstTokens[dj];
      if (dt.isStop) continue;

      const enTok = sourceLang === 'en' ? st : dt;
      const faTok = sourceLang === 'en' ? dt : st;
      const lexScore = scoreLexPair(enTok, faTok);
      if (lexScore <= 0) continue;

      const enIdx = sourceLang === 'en' ? si : dj;
      const enLen = sourceLang === 'en' ? srcTokens.length : dstTokens.length;
      const faIdx = sourceLang === 'en' ? dj : si;
      const faLen = sourceLang === 'en' ? dstTokens.length : srcTokens.length;

      const distortion = svoDistortionCost(enIdx, enLen, faIdx, faLen, enTok, faTok);
      const totalScore = lexScore - distortion * 0.25;
      if (totalScore > bestScore) {
        bestScore = totalScore;
        bestDj = dj;
      }
    }

    if (bestDj !== -1 && bestScore >= 0.65) {
      let dstStart = bestDj;
      let dstEnd = bestDj;
      let kind: LexAnchorPair['kind'] = 'lex';

      // Expand Persian Light Verb Compound when verb-like token matches
      if (sourceLang === 'en' && srcTokens[si].isVerbLike) {
        const [ls, le] = expandPersianCompoundVerb(dstTokens, bestDj);
        if (le > ls) {
          dstStart = ls;
          dstEnd = le;
          kind = 'lvc';
        }
      }

      for (let k = dstStart; k <= dstEnd; k++) usedDst.add(k);
      anchors.push({
        srcStartIdx: si,
        srcEndIdx: si,
        dstStartIdx: dstStart,
        dstEndIdx: dstEnd,
        score: bestScore,
        kind,
      });
    }
  }

  return anchors;
}
