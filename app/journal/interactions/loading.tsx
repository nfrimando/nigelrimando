// Instant skeleton while the interactions page renders on the server.
export default function Loading() {
  const block = "bg-[var(--surface-alt)] animate-pulse";
  return (
    <div className="min-h-screen bg-[var(--bg)] px-4 py-8 sm:py-12">
      <div className="max-w-[760px] mx-auto flex flex-col gap-8">
        <div>
          <div className={`${block} h-4 w-16 rounded`} />
          <div className={`${block} h-8 w-40 rounded-lg mt-3`} />
          <div className={`${block} h-4 w-72 max-w-full rounded mt-3`} />
          <div className={`${block} h-9 w-44 rounded-[12px] mt-4`} />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className={`${block} h-[104px] rounded-[20px]`} />
          ))}
        </div>
        <div className={`${block} h-[340px] rounded-[20px]`} />
        <div className={`${block} h-[420px] rounded-[20px]`} />
      </div>
    </div>
  );
}
