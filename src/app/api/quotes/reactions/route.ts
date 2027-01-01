import { NextResponse } from 'next/server'
import { db } from '@/lib/db'

const SETTING_KEY = 'quotes.reactions'

export type QuoteReactionTallies = Record<string, { likes: number; dislikes: number }>

async function readReactionTallies(): Promise<QuoteReactionTallies> {
  const row = await db.settingDef.findUnique({ where: { key: SETTING_KEY } })
  if (!row?.value) return {}
  try {
    const parsed = JSON.parse(row.value)
    return parsed && typeof parsed === 'object' ? (parsed as QuoteReactionTallies) : {}
  } catch {
    return {}
  }
}

export async function GET() {
  try {
    const reactions = await readReactionTallies()
    return NextResponse.json({ reactions }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[GET /api/quotes/reactions] Error:', err)
    return NextResponse.json({ reactions: {} }, { status: 500 })
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as {
      quoteId?: string
      prevVote?: 'like' | 'dislike' | null
      nextVote?: 'like' | 'dislike' | null
    } | null

    const quoteId = body?.quoteId?.trim()
    if (!quoteId || quoteId.length > 160) {
      return NextResponse.json({ error: 'Invalid quoteId' }, { status: 400 })
    }

    const prevVote = body?.prevVote === 'like' || body?.prevVote === 'dislike' ? body.prevVote : null
    const nextVote = body?.nextVote === 'like' || body?.nextVote === 'dislike' ? body.nextVote : null

    const tallies = await readReactionTallies()
    const current = tallies[quoteId] ?? { likes: 0, dislikes: 0 }
    let likes = Math.max(0, Number(current.likes) || 0)
    let dislikes = Math.max(0, Number(current.dislikes) || 0)

    if (prevVote !== nextVote) {
      if (prevVote === 'like') likes = Math.max(0, likes - 1)
      if (prevVote === 'dislike') dislikes = Math.max(0, dislikes - 1)
      if (nextVote === 'like') likes += 1
      if (nextVote === 'dislike') dislikes += 1
    }

    const updatedEntry = { likes, dislikes }
    const nextTallies: QuoteReactionTallies = { ...tallies, [quoteId]: updatedEntry }

    await db.settingDef.upsert({
      where: { key: SETTING_KEY },
      create: {
        key: SETTING_KEY,
        value: JSON.stringify(nextTallies),
        category: 'general',
        description: 'Shared community like/dislike tallies for curated quotes',
      },
      update: {
        value: JSON.stringify(nextTallies),
      },
    })

    return NextResponse.json({ quoteId, ...updatedEntry })
  } catch (err) {
    console.error('[POST /api/quotes/reactions] Error:', err)
    return NextResponse.json({ error: 'Failed to save reaction' }, { status: 500 })
  }
}
