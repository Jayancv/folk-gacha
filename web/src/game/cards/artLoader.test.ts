import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ART_WAIT_MS, ArtLoader } from './artLoader';

/** Cards are lists of art keys here; each file's download is settled by hand. */
function setup ()
{
    const files = new Map<string, { resolve: () => void; reject: () => void }>();
    const requested: string[] = [];
    const loader = new ArtLoader<string[], string>(
        card => card,
        key => new Promise((resolve, reject) =>
        {
            requested.push(key);
            files.set(key, { resolve: () => resolve(`image of ${key}`), reject: () => reject(new Error('404')) });
        }),
        () => Date.now()
    );
    return { loader, requested, file: (key: string) => files.get(key)! };
}

/** Whether a promise has settled by now. */
async function isDone (p: Promise<void>): Promise<boolean>
{
    let done = false;
    void p.then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(0);
    return done;
}

describe('ArtLoader', () =>
{
    beforeEach(() =>
    {
        vi.useFakeTimers();
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    });
    afterEach(() =>
    {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it('loads only the best file of the cards asked for, each once', async () =>
    {
        const { loader, requested, file } = setup();
        const hansa = ['hansa.baby', 'hansa'];
        const loaded = loader.load([hansa, hansa, ['makara']]);
        void loader.load([hansa]);
        expect(requested).toEqual(['hansa.baby', 'makara']);

        file('hansa.baby').resolve();
        expect(await isDone(loaded)).toBe(false);
        file('makara').resolve();
        expect(await isDone(loaded)).toBe(true);
        expect(loader.image(hansa)).toBe('image of hansa.baby');

        expect(await isDone(loader.load([hansa]))).toBe(true);
        expect(requested).toHaveLength(2);
    });

    it('has nothing to wait for when a card has no art', async () =>
    {
        const { loader, requested } = setup();
        expect(await isDone(loader.load([[]]))).toBe(true);
        expect(loader.image([])).toBeUndefined();
        expect(loader.late([])).toBeNull();
        expect(requested).toEqual([]);
    });

    it('falls back to the next file when the best one fails, and tries the best again later', async () =>
    {
        const { loader, requested, file } = setup();
        const card = ['hansa.baby', 'hansa.young'];
        const loaded = loader.load([card]);
        file('hansa.baby').reject();
        await vi.advanceTimersByTimeAsync(0);
        expect(requested).toEqual(['hansa.baby', 'hansa.young']);
        file('hansa.young').resolve();
        expect(await isDone(loaded)).toBe(true);
        expect(loader.image(card)).toBe('image of hansa.young');

        void loader.load([card]);
        expect(requested).toEqual(['hansa.baby', 'hansa.young', 'hansa.baby']);
    });

    it('settles when every file fails (the card keeps its silhouette)', async () =>
    {
        const { loader, file } = setup();
        const loaded = loader.load([['makara']]);
        file('makara').reject();
        expect(await isDone(loaded)).toBe(true);
        expect(loader.image(['makara'])).toBeUndefined();
        expect(loader.late(['makara'])).toBeNull();
    });

    it('stops waiting for a stalled download, which then holds nothing else up', async () =>
    {
        const { loader, requested } = setup();
        const loaded = loader.load([['makara']]);
        await vi.advanceTimersByTimeAsync(ART_WAIT_MS - 1);
        expect(await isDone(loaded)).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        expect(await isDone(loaded)).toBe(true);

        expect(await isDone(loader.load([['makara']]))).toBe(true);
        expect(requested).toEqual(['makara']);
    });

    it('can wait less than the limit', async () =>
    {
        const { loader } = setup();
        const loaded = loader.load([['makara']], 500);
        await vi.advanceTimersByTimeAsync(499);
        expect(await isDone(loaded)).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        expect(await isDone(loaded)).toBe(true);
    });

    it('says when late art arrives, so the card can be drawn again', async () =>
    {
        const { loader, file } = setup();
        const card = ['hansa.young', 'hansa'];
        void loader.load([['hansa']]);
        file('hansa').resolve();
        void loader.load([card]);
        await vi.advanceTimersByTimeAsync(ART_WAIT_MS);
        expect(loader.image(card)).toBe('image of hansa'); // another stage meanwhile

        const late = loader.late(card)!;
        expect(await isDone(late)).toBe(false);
        file('hansa.young').resolve();
        expect(await isDone(late)).toBe(true);
        expect(loader.image(card)).toBe('image of hansa.young');
        expect(loader.late(card)).toBeNull();
    });

    it('preloads one file at a time, moving on from a stalled one', async () =>
    {
        const { loader, requested, file } = setup();
        const all = loader.preload([['a'], ['b'], ['c']]);
        expect(requested).toEqual(['a']);
        file('a').resolve();
        await vi.advanceTimersByTimeAsync(0);
        expect(requested).toEqual(['a', 'b']);
        await vi.advanceTimersByTimeAsync(ART_WAIT_MS);
        expect(requested).toEqual(['a', 'b', 'c']);
        file('c').resolve();
        expect(await isDone(all)).toBe(true);
    });
});
