// Loads art files when cards need them, each once. No browser code here (spiritImages.ts
// plugs in the image loading), so the rules are testable.

/**
 * How long cards wait for an art file, counted from the start of its download. After that
 * they are drawn with their silhouette until it arrives, so a stalled download can't
 * block the game, and it holds things up only once.
 */
export const ART_WAIT_MS = 8000;

interface Loading
{
    /** Settles when the art (or its fallback) is loaded, or nothing could be. Never rejects. */
    done: Promise<void>;
    since: number;
}

export class ArtLoader<Card, Img>
{
    private readonly images = new Map<string, Img>();
    /** Downloads under way, by the card's best art key. */
    private readonly loading = new Map<string, Loading>();

    /** `keysFor`: the art files that exist for a card, best first (the rest are fallbacks). */
    constructor (
        private readonly keysFor: (card: Card) => string[],
        private readonly loadFile: (key: string) => Promise<Img>,
        private readonly now: () => number = () => performance.now()
    )
    {
    }

    /** The best art loaded so far for a card, or undefined (none yet, or it has no art). */
    image (card: Card): Img | undefined
    {
        for (const key of this.keysFor(card))
        {
            const img = this.images.get(key);
            if (img)
            {
                return img;
            }
        }
        return undefined;
    }

    /** Loads the art of these cards. Resolves when they can be drawn: loaded, failed, or waited long enough. */
    async load (cards: readonly Card[], maxWaitMs = ART_WAIT_MS): Promise<void>
    {
        const downloads = new Set<Loading>();
        for (const card of cards)
        {
            const download = this.start(card);
            if (download)
            {
                downloads.add(download);
            }
        }
        await Promise.all([...downloads].map(d => this.settled(d, maxWaitMs)));
    }

    /** Loads art that may be needed soon, one file at a time so it doesn't slow down what's needed now. */
    async preload (cards: readonly Card[]): Promise<void>
    {
        for (const card of cards)
        {
            await this.load([card]);
        }
    }

    /** If a card's best art is still downloading, settles when that ends (draw the card again then); else null. */
    late (card: Card): Promise<void> | null
    {
        const keys = this.keysFor(card);
        return keys.length > 0 ? this.loading.get(keys[0])?.done ?? null : null;
    }

    private start (card: Card): Loading | null
    {
        const keys = this.keysFor(card);
        if (keys.length === 0 || this.images.has(keys[0]))
        {
            return null;
        }
        const best = keys[0];
        let download = this.loading.get(best);
        if (!download)
        {
            // Forgotten when it ends, so art that failed is tried again the next time it's needed.
            const done = this.loadFirst(keys).finally(() => this.loading.delete(best));
            download = { done, since: this.now() };
            this.loading.set(best, download);
        }
        return download;
    }

    /** Loads the first of these files that works. */
    private async loadFirst (keys: string[]): Promise<void>
    {
        for (const key of keys)
        {
            if (this.images.has(key))
            {
                return;
            }
            try
            {
                this.images.set(key, await this.loadFile(key));
                return;
            }
            catch (err)
            {
                console.warn(`spirit art ${key}: could not load`, err);
            }
        }
    }

    private settled ({ done, since }: Loading, maxWaitMs: number): Promise<void>
    {
        const left = Math.min(maxWaitMs, ART_WAIT_MS - (this.now() - since));
        if (left <= 0)
        {
            return Promise.resolve();
        }
        return new Promise(resolve =>
        {
            const timer = setTimeout(resolve, left);
            void done.then(() =>
            {
                clearTimeout(timer);
                resolve();
            });
        });
    }
}
