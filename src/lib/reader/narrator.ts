/**
 * Stage directions / narrator lines in play texts.
 *
 * The stored blocks usually have no explicit `role: 'narrator'` mark, so we
 * detect whole-line stage directions heuristically. This is intentionally
 * conservative: only lines that are entirely a stage direction qualify.
 * Continued dialogue lines (e.g. "And I am sick at heart.") must stay speech.
 */

const SPEECH_MARKERS =
  /(?:[?!]|\b(?:I|I’m|I’ll|I’ve|I’d|me|my|mine|you|your|yours|thou|thee|thy|thine|we|us|our|ours|let|welcome|this|that|these|those|what|how|why|where|when|who|whom|whose)\b)/i;

const START_RE =
  /^(?:enter|exit|exeunt|re-?enter|flourish|alarum|alarums|hautboys|trumpets?|a march|a flourish|march\b|sound\b|the cock crows\b|it spreads his arms\b|giving them a paper\b|solus\b)/i;

const END_RE = /\b(?:exit|exits|exeunt|enter|enters)\.?\s*(?:with\b[^.!?]*)?\.?$/i;

const SUBJECT =
  '(?:He|She|They|It|All|The|First\\s+[A-Z][a-z]+|Second\\s+[A-Z][a-z]+|Third\\s+[A-Z][a-z]+|King|Queen|Ghost|Hamlet|Laertes|Claudius|Gertrude|Ophelia|Polonius|Horatio|Marcellus|Barnardo|Francisco|Fortinbras|Osric|Rosencrantz|Rosenkrantz|Guildenstern|Voltemand|Cornelius|Lucianus|Prologue|Players?|Gravedigger|Messenger|Sailors?|Reynaldo|Lord|Lords|Attendants|Guard|Guards|Servant|Doctor|Priest|Captain|Ambassadors?|Followers|English|Other)';

const VERB =
  '(?:falls?|dies?|rises?|sleeps?|reads?|sings?|digs?|takes?|wounds?|stabs?|drinks?|kneels?|weeps?|draws?|strikes?|turns?|comes?|goes?|leaves?|withdraws?|retires?|stands?|sits?|walks?|exits?|enters?|separated)';

const ACTION_RE = new RegExp(
  `^${SUBJECT}\\b(?:[\\s,]+(?:[A-Z][a-z]+|and|the|a|an|of|to|with|his|her|their|its|are|then))*?\\s+${VERB}\\b`,
);

const EXACT_RE =
  /^(?:Sleeps|Reads|Dies|Sings|Weeps|Kneels|Falls|Exits?|Enters?|Exeunt)\.$/;

const SPECIAL_RE =
  /^(?:Within the center|Here in the lobby|Sound a flourish|with some Attendants)\.?$/i;

export function isStageDirectionBlock(
  english: string | undefined,
  _farsi?: string | undefined,
): boolean {
  const en = (english || '').trim();
  if (!en) return false;
  if (EXACT_RE.test(en) || SPECIAL_RE.test(en)) return true;
  const starts = START_RE.test(en);
  const ends = END_RE.test(en);
  const action = ACTION_RE.test(en);
  if (!starts && !ends && !action) return false;
  if (SPEECH_MARKERS.test(en)) return false;
  if (starts && en.length > 700) return false;
  return true;
}

export interface InlineStageSpan {
  start: number;
  end: number;
}

const INLINE_CUE_RE = /^(?:Enter|Exit|Exeunt|Re-enter|Flourish|Alarum)\b/i;
const INLINE_ACTION_RE = new RegExp(
  `^${SUBJECT}\\b(?:[\\s,]+(?:[A-Z][a-z]+|and|the|a|an|of|to|with|his|her|their|its|are|then))*?\\s+${VERB}\\b`,
);
const INLINE_SPECIAL_RE = /^A table prepared\.$/;

function isInlineEnStageSentence(sentence: string): boolean {
  const s = sentence.trim();
  if (!s) return false;
  // Inline stage directions are complete sentences; a bare unpunctuated verse
  // line such as "It then draws near the season" is continued dialogue.
  if (!/[.!?]["'”’)]*$/.test(s)) return false;
  if (/\bsings?\b/i.test(s)) return false;
  if (INLINE_SPECIAL_RE.test(s)) return true;
  if (!INLINE_CUE_RE.test(s) && !INLINE_ACTION_RE.test(s)) return false;
  if (SPEECH_MARKERS.test(s)) return false;
  return s.length <= 320;
}

/**
 * Locate stage-direction sentences embedded inside dialogue paragraphs so they
 * can be styled as narrator text instead of being attributed to the speaker.
 */
export function findInlineStageDirectionSpans(
  text: string,
  lang: 'en' | 'fa',
): InlineStageSpan[] {
  if (!text) return [];
  const spans: InlineStageSpan[] = [];
  if (lang === 'en') {
    const re = /[^.!?]+(?:[.!?]+|$)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const raw = m[0];
      const lead = raw.length - raw.trimStart().length;
      const trimmed = raw.trim();
      if (!trimmed || !isInlineEnStageSentence(trimmed)) continue;
      const start = m.index + lead;
      spans.push({ start, end: start + trimmed.length });
    }
    return spans;
  }
  // Persian: enter/exit stage sentences ("... وارد/خارج می‌شود(ند).") and
  // reading cues ("... می‌خواند:").
  const ENTER_EXIT_PREFIX =
    /^(?:در\s*حالی|وقتی|چون|که|تا|اگر|همان|همچنان|زیرا|اما|و\s|پس\s|هرگاه|هر\s?که|هرچه|هر\s?چه)/;
  const enterExit = /(^|[.!؟?]\s+)([\u0600-\u06FF\u200c][\u0600-\u06FF\u200c\s،ـ\-]{0,75}?(?:وارد|خارج)\s+می[\u200c]?شو(?:د|ند)\s*[.!]?)/g;
  let em: RegExpExecArray | null;
  while ((em = enterExit.exec(text))) {
    const prefix = em[1] || '';
    const sentence = (em[2] || '').trim();
    if (!sentence || ENTER_EXIT_PREFIX.test(sentence)) continue;
    const start = em.index + prefix.length;
    spans.push({ start, end: start + sentence.length });
  }
  const reads = /(^|[.!؟?]\s+)((?:[\u0600-\u06FF\u200c]+\s+){0,3}می[\u200c]?خواند[:.])/g;
  let rm: RegExpExecArray | null;
  while ((rm = reads.exec(text))) {
    const prefix = rm[1] || '';
    const sentence = (rm[2] || '').trim();
    if (!sentence) continue;
    const start = rm.index + prefix.length;
    spans.push({ start, end: start + sentence.length });
  }
  spans.sort((a, b) => a.start - b.start);
  return spans;
}
