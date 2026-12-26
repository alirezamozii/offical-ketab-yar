'use client';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Gamepad2, Volume2 } from 'lucide-react';
import { useEffect } from 'react';
import { cn } from '@/lib/utils';
import { toPersianDigits } from '@/lib/typography';
import { useVocabGame } from '@/hooks/reader/use-vocab-game';
import { useTTSOrStandalone } from '@/hooks/tts-provider';
import { GameEmpty, GameLoading } from '@/components/vocabulary/game-states';
import { GameHud } from '@/components/vocabulary/game-hud';
import { GameIntro } from '@/components/vocabulary/game-intro';
import { GameResult } from '@/components/vocabulary/game-result';
import { shuffle, type VocabWord } from '@/components/vocabulary/game-utils';

interface Question {
  word: VocabWord;
  options: string[]; // 4 translations, 1 correct
  correct: string;
}

const QUESTIONS_PER_GAME = 10;
const SECONDS_PER_QUESTION = 10;
const XP_PER_CORRECT = 3;
const XP_TIME_BONUS = 0.2; // subtle speed bonus per remaining second

function buildQuestions(words: VocabWord[]): Question[] {
  const withTranslation = words.filter((w) => w.translation && w.translation.trim());
  if (withTranslation.length < 4) return [];
  const pool = shuffle(withTranslation);
  const count = Math.min(QUESTIONS_PER_GAME, pool.length);
  const questions: Question[] = [];
  for (let i = 0; i < count; i++) {
    const word = pool[i];
    const distractors = shuffle(withTranslation.filter((w) => w.id !== word.id))
      .slice(0, 3)
      .map((w) => w.translation);
    const options = shuffle([word.translation, ...distractors]);
    questions.push({ word, options, correct: word.translation });
  }
  return questions;
}

export function VocabGameClient() {
  const reduceMotion = useReducedMotion();
  const tts = useTTSOrStandalone();
  const game = useVocabGame<Question>({
    questionsPerGame: QUESTIONS_PER_GAME,
    secondsPerQuestion: SECONDS_PER_QUESTION,
    xpPerCorrect: XP_PER_CORRECT,
    xpTimeBonus: XP_TIME_BONUS,
    timeoutDelayMs: 1600,
    wrongDelayMs: 1800,
    correctDelayMs: 1200,
    emptyMessage: 'حداقل ۴ واژه با ترجمه لازم است',
    wordFilter: (w) => !!w.translation,
    buildQuestions,
    checkCorrect: (q, value) => value === q.correct,
    getWordId: (q) => q.word.id,
    gameMode: 'quiz',
  });

  const q = game.currentQuestion;
  const showState = game.feedback !== 'none';

  // Keyboard shortcuts 1–4 for fast arcade gameplay on desktop
  useEffect(() => {
    if (game.state !== 'playing' || showState || !q) return;
    const onKey = (e: KeyboardEvent) => {
      const idx = ['1', '2', '3', '4'].indexOf(e.key);
      if (idx >= 0 && q.options[idx]) {
        e.preventDefault();
        game.answer(q.options[idx]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [game, showState, q]);

  if (game.loading) {
    return <GameLoading />;
  }

  if (!game.hasEnoughWords) {
    return (
      <GameEmpty
        icon={<Gamepad2 className="h-7 w-7" />}
        message={
          'برای بازی حداقل ۴ واژه با ترجمه لازم است. هنگام مطالعه کلمات را ذخیره کنید یا دستی اضافه کنید (معنی خودکار گرفته می‌شود).'
        }
      />
    );
  }

  if (game.state === 'finished') {
    const accuracy =
      game.questions.length > 0 ? Math.round((game.score / game.questions.length) * 100) : 0;
    return (
      <GameResult
        title="بازی تمام شد!"
        subtitle={`${toPersianDigits(game.questions.length)} سوال پاسخ داده شد`}
        stats={[
          {
            label: 'امتیاز',
            value: `${toPersianDigits(game.score)}/${toPersianDigits(game.questions.length)}`,
          },
          { label: 'دقت', value: `${toPersianDigits(accuracy)}٪` },
          {
            label: 'XP',
            value: `+${toPersianDigits(game.totalXP)}`,
            highlight: 'gold',
          },
          { label: 'بهترین زنجیره', value: toPersianDigits(game.bestStreak) },
        ]}
        bestMultiplier={game.bestMultiplier}
        learnedContent={
          game.learnedCount > 0 ? (
            <>{toPersianDigits(game.learnedCount)} واژه به سطح «یاد گرفته شد» رسید!</>
          ) : undefined
        }
        onPlayAgain={game.startGame}
        playAgainLabel="دوباره بازی"
      />
    );
  }

  if (game.state === 'idle') {
    return (
      <GameIntro
        icon={<Gamepad2 className="h-8 w-8" />}
        title="کوئیز سریع واژگان"
        description="معنی دقیق هر کلمه را سریع انتخاب کن — با زنجیره پاسخ‌های درست ضریب امتیاز بالا می‌رود و کلیدهای ۱ تا ۴ روی کیبورد هم کار می‌کنند!"
        stats={[
          { value: toPersianDigits(QUESTIONS_PER_GAME), label: 'سوال', color: 'gold' },
          { value: '۳', label: 'جان', color: 'red' },
          {
            value: `+${toPersianDigits(XP_PER_CORRECT)}`,
            label: 'XP هر درست',
            color: 'emerald',
          },
        ]}
        difficulty={game.difficulty}
        onDifficultyChange={game.setDifficulty}
        soundEnabled={game.sound.enabled}
        onToggleSound={game.sound.toggle}
        onStart={game.startGame}
      />
    );
  }

  if (!q) return null;

  return (
    <div className="mx-auto max-w-2xl px-4 py-6 sm:px-6">
      <GameHud
        lives={game.lives}
        totalXP={game.totalXP}
        streak={game.streak}
        qIndex={game.qIndex}
        totalQuestions={game.questions.length}
        timeLeft={game.timeLeft}
        showClock
        multiplier={game.multiplier}
        maxTime={SECONDS_PER_QUESTION}
        onTickLow={() => game.sound.play('tick')}
      />

      <AnimatePresence mode="wait">
        <motion.div
          key={game.qIndex}
          initial={reduceMotion ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduceMotion ? undefined : { opacity: 0, y: -14 }}
          transition={{ duration: reduceMotion ? 0 : 0.2 }}
        >
          {/* Word card with instant natural pronunciation */}
          <div className="mb-5 rounded-3xl border border-gold-400/35 bg-gradient-to-br from-gold-500/[0.08] via-card to-card p-6 text-center shadow-sm sm:p-8">
            <p className="text-xs font-bold text-muted-foreground">معنی دقیق این کلمه چیست؟</p>
            <div className="mt-3 flex items-center justify-center gap-3" dir="ltr">
              <h2 className="text-3xl font-black tracking-tight sm:text-4xl">{q.word.word}</h2>
              <button
                type="button"
                onClick={() => void tts.speak(q.word.word, 'en')}
                aria-label={`شنیدن تلفظ ${q.word.word}`}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gold-500/15 text-gold-700 transition-transform hover:scale-105 hover:bg-gold-500/25 dark:text-gold-300"
              >
                <Volume2 className="h-5 w-5" />
              </button>
            </div>
            {q.word.context && (
              <p
                className="mx-auto mt-3 max-w-md truncate text-xs italic text-muted-foreground"
                dir="ltr"
              >
                “{q.word.context}”
              </p>
            )}
          </div>

          {/* Options with keycap badges (1..4) */}
          <div className="grid gap-2.5 sm:grid-cols-2 sm:gap-3">
            {q.options.map((opt, i) => {
              const isCorrect = opt === q.correct;
              const isPicked = opt === game.picked;
              return (
                <motion.button
                  key={i}
                  type="button"
                  whileHover={!showState && !reduceMotion ? { scale: 1.015 } : undefined}
                  whileTap={!showState && !reduceMotion ? { scale: 0.985 } : undefined}
                  onClick={() => game.answer(opt)}
                  disabled={showState}
                  className={cn(
                    'flex min-h-[54px] items-center gap-3 rounded-2xl border-2 px-4 py-3 text-start text-sm font-bold transition-[transform,opacity,colors,border-color,background-color] sm:text-[15px]',
                    !showState &&
                      'border-border bg-card hover:border-gold-500/60 hover:bg-gold-500/5',
                    showState &&
                      isCorrect &&
                      'border-emerald-500 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
                    showState &&
                      isPicked &&
                      !isCorrect &&
                      'border-red-500 bg-red-500/12 text-red-700 dark:text-red-300',
                    showState && !isCorrect && !isPicked && 'border-border/50 bg-card opacity-45',
                  )}
                >
                  <span
                    className={cn(
                      'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold tabular-nums',
                      !showState && 'bg-muted text-muted-foreground',
                      showState &&
                        isCorrect &&
                        'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300',
                      showState &&
                        isPicked &&
                        !isCorrect &&
                        'bg-red-500/20 text-red-700 dark:text-red-300',
                    )}
                  >
                    {toPersianDigits(i + 1)}
                  </span>
                  <span className="min-w-0 flex-1">{opt}</span>
                </motion.button>
              );
            })}
          </div>
        </motion.div>
      </AnimatePresence>

      {/* Teaching Feedback Banner */}
      <AnimatePresence>
        {game.feedback !== 'none' && (
          <motion.div
            initial={reduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? undefined : { opacity: 0 }}
            className={cn(
              'mt-5 rounded-2xl border p-3.5 text-center',
              game.feedback === 'correct'
                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-red-500/35 bg-red-500/10 text-red-700 dark:text-red-300',
            )}
          >
            <p className="text-sm font-extrabold">
              {game.feedback === 'correct'
                ? `✓ عالی! +${toPersianDigits(
                    Math.round((XP_PER_CORRECT + game.timeLeft * XP_TIME_BONUS) * game.multiplier),
                  )} XP${game.multiplier > 1 ? ` (×${toPersianDigits(game.multiplier)})` : ''}`
                : '✗ پاسخ درست:'}
            </p>
            {game.feedback !== 'correct' && (
              <p className="mt-1 text-xs font-bold text-foreground">
                <span dir="ltr">{q.word.word}</span> ← {q.correct}
              </p>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
