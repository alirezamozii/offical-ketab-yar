import { NextRequest, NextResponse } from 'next/server'
import {
  CHALLENGE_POOL,
  pickDailyChallenges,
  dateKey,
  type ChallengeDef,
} from '@/lib/gamification'

interface DailyChallengeResponse {
  date: string
  level: number
  challenges: ChallengeDef[]
  pool: ChallengeDef[]
}

/**
 * GET /api/challenges — returns today's rotating daily challenges tailored to
 * the reader's current level (`?level=N`, default 1) and count (`?count=5`, max 6).
 */
export async function GET(req: NextRequest) {
  const url = new URL(req.url)
  const level = Math.max(1, Number(url.searchParams.get('level')) || 1)
  const count = Math.max(3, Math.min(6, Number(url.searchParams.get('count')) || 5))
  const today = new Date()
  const challenges = pickDailyChallenges(today, level, count)
  const payload: DailyChallengeResponse = {
    date: dateKey(today),
    level,
    challenges,
    pool: CHALLENGE_POOL,
  }
  return NextResponse.json(payload)
}
