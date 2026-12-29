import { Gutter } from '@payloadcms/ui/elements/Gutter'
import { DashboardClient } from './DashboardClient'
import { fetchStats, searchUsers, getCurrentAdminRole } from './actions'
import { getBookListForEditingAction } from './content-actions'

export const Dashboard = async () => {
  const [initialStats, initialUsers, currentAdminRole, initialBooks] = await Promise.all([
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
    getBookListForEditingAction().catch(() => []),
  ])

  return (
    <div dir="rtl" className="py-5">
      <Gutter>
        <DashboardClient
          initialStats={initialStats}
          initialUsers={initialUsers}
          initialBooks={initialBooks}
          currentAdminRole={currentAdminRole}
        />
      </Gutter>
    </div>
  )
}
