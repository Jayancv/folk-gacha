/** A small stopwatch. */
export function TimerIcon ()
{
    return (
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9.5 2h5M12 14l3-3" />
            <circle cx="12" cy="14" r="8" />
        </svg>
    );
}

/**
 * A small timer mark on a resting card (the card's label says why). It sits in the art's
 * top-left corner, clear of the name, the stamp and the pick number.
 */
export function TimerMark ()
{
    return (
        <span
            aria-hidden="true"
            className="pointer-events-none absolute top-[17%] left-[8%] grid h-6 w-6 place-items-center rounded-full border border-[#e7b54a]/60 bg-[#170e10] text-[#e7b54a] shadow"
        >
            <TimerIcon />
        </span>
    );
}
