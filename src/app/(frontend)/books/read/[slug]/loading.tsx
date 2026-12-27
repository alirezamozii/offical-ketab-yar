const BAR =
  'motion-safe:animate-pulse rounded-md bg-[#66482f]/15 dark:bg-[#cdb89a]/15'
const BAR_SOFT =
  'motion-safe:animate-pulse rounded-md bg-[#66482f]/10 dark:bg-[#cdb89a]/10'

const PARAGRAPH_LINES = [
  { en: ['w-full', 'w-[96%]', 'w-[92%]', 'w-[74%]'], fa: ['w-[94%]', 'w-[86%]', 'w-[60%]'] },
  { en: ['w-full', 'w-[94%]', 'w-[88%]', 'w-[58%]'], fa: ['w-[92%]', 'w-[80%]'] },
  { en: ['w-full', 'w-[97%]', 'w-[85%]'], fa: ['w-[90%]', 'w-[72%]'] },
]

export default function ReaderLoading() {
  return (
    <div
      data-fullscreen-route="reader"
      role="status"
      aria-busy="true"
      aria-label="در حال بارگذاری کتاب"
      className="fixed inset-0 z-[9999] isolate flex h-screen w-screen flex-col overflow-hidden bg-[#f4ecd8] text-[#3d2e1d] dark:bg-[#1a1814] dark:text-[#e8e4dc]"
    >
      {/* Top Reading Progress Bar */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 z-50 h-1 bg-[#d9c8a6]/50 dark:bg-[#3d3830]/60"
      />

      {/* Reader Top Toolbar Skeleton (matches ReaderToolbar h-16, max-w-7xl, clustered actions) */}
      <header className="fixed inset-x-0 top-0 z-40 flex h-16 items-center border-b border-[#d9c8a6] bg-[#f4ecd8]/88 shadow-sm backdrop-blur-md pt-safe dark:border-[#3d3830] dark:bg-[#1a1814]/88">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-2 px-3 sm:px-4">
          {/* Start side: back chevron + title/author + progress % + timer + chapters + search */}
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <div className={`${BAR} h-5 w-5 shrink-0`} />
              <div className="flex min-w-0 flex-col gap-1.5 ms-1">
                <div className={`${BAR} h-3.5 w-28 sm:w-44`} />
                <div className={`${BAR_SOFT} h-2.5 w-20 sm:w-28`} />
              </div>
              <div className={`${BAR_SOFT} hidden h-5 w-10 rounded-full sm:inline-block`} />
              <div className={`${BAR_SOFT} hidden h-5 w-14 rounded-full lg:inline-flex`} />
            </div>

            <div className={`${BAR_SOFT} h-9 w-9 rounded-lg xl:w-20`} />
            <div className={`${BAR_SOFT} h-9 w-9 rounded-lg xl:w-20`} />
          </div>

          {/* End side: clustered reader toolbar controls */}
          <div className="flex items-center gap-1 sm:gap-1.5">
            {/* Cluster 1: Language & Translation */}
            <div className="flex items-center gap-0.5">
              <div className={`${BAR_SOFT} h-9 w-14 rounded-lg`} />
              <div className={`${BAR_SOFT} h-9 w-9 rounded-lg lg:w-[72px]`} />
            </div>

            <div className="mx-0.5 hidden h-4 w-px bg-[#3d2e1d]/20 sm:block dark:bg-[#e8e4dc]/20" />

            {/* Cluster 2: Highlights, Dictionary, AI */}
            <div className="hidden items-center gap-0.5 md:flex">
              <div className={`${BAR_SOFT} h-9 w-9 rounded-lg`} />
              <div className={`${BAR_SOFT} h-9 w-9 rounded-lg`} />
              <div className={`${BAR_SOFT} h-9 w-9 rounded-lg`} />
            </div>

            <div className="mx-0.5 hidden h-4 w-px bg-[#3d2e1d]/20 md:block dark:bg-[#e8e4dc]/20" />

            {/* Cluster 3: Font Stepper [A-|A+], Theme, Settings */}
            <div className="hidden items-center gap-1 sm:flex">
              <div className="flex h-9 w-16 items-center justify-around rounded-lg border border-[#d9c8a6] dark:border-[#3d3830]">
                <div className={`${BAR_SOFT} h-3.5 w-4`} />
                <div className="h-4 w-px bg-[#3d2e1d]/15 dark:bg-[#e8e4dc]/15" />
                <div className={`${BAR_SOFT} h-3.5 w-4`} />
              </div>
              <div className={`${BAR_SOFT} h-9 w-9 rounded-lg`} />
              <div className={`${BAR_SOFT} h-9 w-9 rounded-lg`} />
            </div>

            <div className="mx-0.5 hidden h-4 w-px bg-[#3d2e1d]/20 md:block dark:bg-[#e8e4dc]/20" />

            {/* Cluster 4: Share, Focus, Mobile More */}
            <div className="flex items-center gap-0.5">
              <div className={`${BAR_SOFT} hidden h-9 w-9 rounded-lg md:inline-flex`} />
              <div className={`${BAR_SOFT} hidden h-9 w-9 rounded-lg sm:inline-flex`} />
              <div className={`${BAR_SOFT} h-9 w-9 rounded-lg md:hidden`} />
            </div>
          </div>
        </div>
      </header>

      {/* Main Single-Column Reading Skeleton (matches ReaderContent max-w-3xl + ParagraphBlock stacked EN/FA) */}
      <main className="relative h-full w-full overflow-hidden">
        <div className="h-full w-full overflow-hidden px-3 pb-40 pt-20 sm:px-4">
          <div className="mx-auto max-w-3xl px-6">
            {/* Chapter Heading + Bilingual Subtitle */}
            <div className="mb-8 space-y-3" dir="ltr">
              <div className={`${BAR} h-7 w-2/3 sm:w-1/2`} />
              <div
                className="border-s-[3px] border-[#66482f]/40 ps-3.5 dark:border-[#cdb89a]/40"
                dir="rtl"
              >
                <div className={`${BAR_SOFT} h-4 w-3/5 sm:w-2/5`} />
              </div>
            </div>

            {/* Vertical Bilingual Paragraphs (primary EN paragraph + accented FA subtitle below) */}
            <div className="space-y-8">
              {PARAGRAPH_LINES.map((block, idx) => (
                <div key={idx} className="space-y-3">
                  {/* Primary text lines (LTR English default) */}
                  <div className="space-y-2.5" dir="ltr">
                    {block.en.map((widthClass, lineIdx) => (
                      <div key={lineIdx} className={`${BAR} h-4 ${widthClass}`} />
                    ))}
                  </div>

                  {/* Secondary subtitle lines with start accent border (RTL Persian default) */}
                  <div
                    className="space-y-2 border-s-[3px] border-[#66482f]/35 ps-3.5 py-0.5 dark:border-[#cdb89a]/35"
                    dir="rtl"
                  >
                    {block.fa.map((widthClass, lineIdx) => (
                      <div key={lineIdx} className={`${BAR_SOFT} h-3.5 ${widthClass}`} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </main>

      {/* Reader Bottom Navigation Bar Skeleton (matches ReaderBottomBar max-w-3xl, meta row + slider row) */}
      <footer className="no-select fixed inset-x-0 bottom-0 z-40 border-t border-[#d9c8a6] bg-[#f4ecd8]/88 shadow-lg backdrop-blur-md pb-safe dark:border-[#3d3830] dark:bg-[#1a1814]/88">
        <div className="mx-auto max-w-3xl space-y-1.5 px-3 py-2.5 sm:px-5 sm:py-3">
          {/* Meta row */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 max-w-[44%] flex-col gap-1 sm:max-w-[50%]">
              <div className={`${BAR} h-3.5 w-28 sm:w-44`} />
              <div className={`${BAR_SOFT} h-2.5 w-20 sm:w-32`} />
            </div>
            <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
              <div className={`${BAR} h-4 w-24`} />
              <div className={`${BAR_SOFT} hidden h-3.5 w-14 md:inline-flex`} />
              <div className={`${BAR_SOFT} hidden h-3.5 w-24 lg:inline-flex`} />
              <div className={`${BAR} h-3.5 w-8`} />
            </div>
          </div>

          {/* Nav & Progress Slider Row */}
          <div className="flex items-center gap-1.5 sm:gap-2" dir="ltr">
            <div className={`${BAR_SOFT} size-11 shrink-0 rounded-lg`} />
            <div className="flex h-10 min-w-0 flex-1 items-center px-1">
              <div className="h-2 w-full rounded-full bg-[#d9c8a6]/70 dark:bg-[#3d3830]">
                <div className={`${BAR} h-full w-1/5 rounded-full`} />
              </div>
            </div>
            <div className={`${BAR_SOFT} size-11 shrink-0 rounded-lg`} />
            <div className={`${BAR_SOFT} size-11 shrink-0 rounded-lg`} />
          </div>
        </div>
      </footer>
    </div>
  )
}
