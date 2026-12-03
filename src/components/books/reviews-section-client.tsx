'use client'

import { QueryProvider } from '@/components/providers/query-provider'
import { ReviewsSection, type ReviewWithVote } from '@/components/books/reviews-list'

export function ReviewsSectionClient({ reviews }: { reviews: ReviewWithVote[] }) {
  return (
    <QueryProvider>
      <ReviewsSection reviews={reviews} />
    </QueryProvider>
  )
}
