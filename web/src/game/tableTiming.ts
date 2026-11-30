// How long the table took to appear, counted from the page opening. Shown by ?debug (so it can
// be read on a phone) and in the browser's performance tools. No Phaser here.

const TABLE_READY = 'fg:table-ready';

/** Called when a table scene is up; only the first one counts. */
export function markTableReady (): void
{
    if (tableReadyMs() === null)
    {
        performance.mark(TABLE_READY);
    }
}

/** Milliseconds from the page opening to the first table scene, or null before it's up. */
export function tableReadyMs (): number | null
{
    const mark = performance.getEntriesByName(TABLE_READY)[0];
    return mark ? Math.round(mark.startTime) : null;
}
