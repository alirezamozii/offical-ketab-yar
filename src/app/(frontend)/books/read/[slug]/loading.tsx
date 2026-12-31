const BAR = 'motion-safe:animate-pulse rounded-lg bg-[#66482f]/12 dark:bg-[#cdb89a]/12'
const BAR_SOFT = 'motion-safe:animate-pulse rounded-lg bg-[#66482f]/8 dark:bg-[#cdb89a]/8'

export default function ReaderLoading() {
  return (
    <div
      data-fullscreen-route="reader"
      role="status"
      aria-busy="true"
      aria-label="در حال بارگذاری کتاب"
      className="fixed inset-0 z-[9999] isolate flex h-screen w-screen flex-col justify-between overflow-hidden bg-[#f4ecd8] text-[#3d2e1d] dark:bg-[#1a1814] dark:text-[#e8e4dc]"
    >
      {/* Minimal Top Bar */}
      <header className="flex h-14 items-center justify-between border-b border-[#d9c8a6]/60 px-4 pt-safe dark:border-[#3d3830]/60 sm:h-16 sm:px-6">
        <div className="flex items-center gap-3">
          <div className={`${BAR} h-6 w-6 rounded-full`} />
          <div className={`${BAR} h-4 w-32 sm:w-48`} />
        </div>
        <div className="flex items-center gap-2">
          <div className={`${BAR_SOFT} h-8 w-16 rounded-full`} />
          <div className={`${BAR_SOFT} hidden h-8 w-24 rounded-full sm:block`} />
        </div>
      </header>

      {/* Calm Centered Reading Area */}
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-8 px-6 py-10">
        <div className={`${BAR} h-7 w-2/3 sm:w-1/2`} />
        <div className="space-y-3">
          <div className={`${BAR} h-4 w-full`} />
          <div className={`${BAR} h-4 w-[92%]`} />
          <div className={`${BAR} h-4 w-[78%]`} />
        </div>
        <div className="space-y-3">
          <div className={`${BAR_SOFT} h-4 w-[96%]`} />
          <div className={`${BAR_SOFT} h-4 w-[86%]`} />
          <div className={`${BAR_SOFT} h-4 w-[62%]`} />
        </div>
      </main>

      {/* Minimal Bottom Bar */}
      <footer className="border-t border-[#d9c8a6]/60 px-4 py-3 pb-safe dark:border-[#3d3830]/60 sm:px-6">
        <div className="mx-auto flex max-w-2xl flex-col items-center gap-2">
          <div className="h-2 w-full rounded-full bg-[#d9c8a6]/50 dark:bg-[#3d3830]/60">
            <div className={`${BAR} h-full w-1/4 rounded-full`} />
          </div>
          <div className={`${BAR_SOFT} h-3 w-20 rounded-full`} />
        </div>
      </footer>
    </div>
  )
}
