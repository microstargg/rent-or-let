/** Shown while staff preview unpublished changes from the platform. */
export function PreviewBanner() {
  return (
    <div
      role="status"
      className="relative z-[60] flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-amber-300 px-4 py-2 text-center text-sm font-medium text-amber-950"
    >
      <span>Preview: you are seeing unpublished changes. Visitors still see the live site.</span>
      {/* Route handler, so a full page load rather than client navigation. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/api/draft/exit" className="underline underline-offset-2">
        Leave preview
      </a>
    </div>
  );
}
