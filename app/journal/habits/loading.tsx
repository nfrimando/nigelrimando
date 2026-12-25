// Instant skeleton while the habits page renders on the server.
export default function Loading() {
  const block = "bg-[var(--surface-alt)] animate-pulse";
  return (
    <div className="min-h-screen bg-[var(--bg)] px-4 py-8 sm:py-12">
      <div className="max-w-[760px] mx-auto flex flex-col gap-6">
        <div className={`${block} h-4 w-16 rounded`} />
        <div>
          <div className={`${block} h-9 w-40 rounded-lg mt-3`} />
          <div className={`${block} h-4 w-72 max-w-full rounded mt-3`} />
        </div>
        <div className="flex gap-3 overflow-hidden sm:grid sm:grid-cols-5">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className={`${block} h-[108px] w-[128px] sm:w-auto shrink-0 rounded-[16px]`} />
          ))}
        </div>
        <div className={`${block} h-[300px] rounded-[20px]`} />
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className={`${block} h-[96px] rounded-[16px]`} />
          ))}
        </div>
        <div className={`${block} h-[420px] rounded-[20px]`} />
      </div>
    </div>
  );
}
