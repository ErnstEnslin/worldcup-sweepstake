"use client";

export default function ArchiveError({ reset }: { reset: () => void }) {
  return (
    <section className="panel p-8 text-center" role="alert">
      <p>We couldn’t load the tournament data.</p>
      <button className="underline mt-3" onClick={reset}>Try again</button>
    </section>
  );
}
