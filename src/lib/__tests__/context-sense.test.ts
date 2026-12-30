import { describe, expect, it } from 'vitest';
import { orderPersianGroupsByContext, pickContextualSense } from '@/lib/dictionary/context-sense';
import type { PersianMeaningGroup } from '@/lib/dictionary/free-lookup';

describe('contextual dictionary sense matcher', () => {
  it('picks "تحمل کردن" (verb) instead of "خرس" (noun) for "bear" in sentence context', () => {
    const groups: PersianMeaningGroup[] = [
      {
        partOfSpeech: 'noun',
        translations: [
          { persian: 'خرس', backTranslations: ['bear'] },
          { persian: 'موجود خشن', backTranslations: ['bear'] },
        ],
      },
      {
        partOfSpeech: 'verb',
        translations: [
          { persian: 'حمل کردن', backTranslations: ['carry', 'bear'] },
          { persian: 'تحمل کردن', backTranslations: ['bear', 'endure'] },
          { persian: 'به دنیا آوردن', backTranslations: ['bear'] },
        ],
      },
    ];

    const sentenceFa =
      'اگر اینطور بود... اگر معلوم شد که آنها با یک جفت فامیل مرتبط هستند - خوب، او فکر نمی کرد که بتواند آن را تحمل کند.';

    const match = pickContextualSense(sentenceFa, groups, 'خرس');
    expect(match).toEqual({ persian: 'تحمل کردن', partOfSpeech: 'verb' });

    const ordered = orderPersianGroupsByContext(groups, match);
    expect(ordered[0].partOfSpeech).toBe('verb');
    expect(ordered[0].translations[0].persian).toBe('تحمل کردن');
    // Keeps other meanings right after it
    expect(ordered[0].translations.map((t) => t.persian)).toContain('حمل کردن');
    expect(ordered[1].partOfSpeech).toBe('noun');
    expect(ordered[1].translations[0].persian).toBe('خرس');
  });

  it('picks "شرکت" for "firm" instead of "محکم" when sentence mentions a company', () => {
    const groups: PersianMeaningGroup[] = [
      {
        partOfSpeech: 'adjective',
        translations: [{ persian: 'محکم' }],
      },
      {
        partOfSpeech: 'noun',
        translations: [{ persian: 'شرکت' }],
      },
    ];
    const match = pickContextualSense('او مدیر شرکتی به نام گرانینگز بود.', groups, 'محکم');
    expect(match).toEqual({ persian: 'شرکت', partOfSpeech: 'noun' });
  });
});
