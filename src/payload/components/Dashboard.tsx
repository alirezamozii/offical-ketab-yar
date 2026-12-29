import { DashboardClient } from './DashboardClient'
import { fetchStats, searchUsers, getCurrentAdminRole } from './actions'
import {
  listAuthorsAdminAction,
  listBlogPostsAdminAction,
  listBooksAdminAction,
  listQuotesAdminAction,
} from './cms-crud-actions'

export const Dashboard = async () => {
  const [
    initialStats,
    initialUsers,
    currentAdminRole,
    initialBooks,
    initialAuthors,
    initialQuotes,
    initialBlogPosts,
  ] = await Promise.all([
    fetchStats().catch(() => ({
      totalUsers: 0,
      activeUsers: 0,
      totalReadingSessions: 0,
      totalPagesRead: 0,
      totalMinutesRead: 0,
      totalDownloads: 0,
      openTickets: 0,
      averagePagesPerUser: 0,
    })),
    searchUsers('').catch(() => []),
    getCurrentAdminRole().catch(() => 'editor' as const),
    listBooksAdminAction().catch(() => []),
    listAuthorsAdminAction().catch(() => []),
    listQuotesAdminAction().catch(() => []),
    listBlogPostsAdminAction().catch(() => []),
  ])

  return (
    <div dir="rtl" className="min-h-screen w-full">
      <DashboardClient
        initialStats={initialStats}
        initialUsers={initialUsers}
        initialBooks={initialBooks}
        initialAuthors={initialAuthors}
        initialQuotes={initialQuotes}
        initialBlogPosts={initialBlogPosts}
        currentAdminRole={currentAdminRole}
      />
    </div>
  )
}
