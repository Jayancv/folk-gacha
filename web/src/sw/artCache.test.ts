import { describe, expect, it } from 'vitest';
import { ART_CACHE_MAX, isArtUrl, serveArt } from './artCache';

const ORIGIN = 'https://game.example';

function fakeCache (urls: string[] = [])
{
    const entries = new Map(urls.map(url => [url, new Response('saved')]));
    return {
        entries,
        cache: {
            match: async (r: RequestInfo | URL) => entries.get((r as Request).url),
            put: async (r: RequestInfo | URL, res: Response) => void entries.set((r as Request).url, res),
            keys: async () => [...entries.keys()].map(url => new Request(url)),
            delete: async (r: RequestInfo | URL) => entries.delete((r as Request).url)
        }
    };
}

const image = (status = 200) => new Response('painting', { status, headers: { 'content-type': 'image/webp' } });
const hansa = new Request(`${ORIGIN}/assets/hansa.baby-Ab12.webp`);

async function serve (cache: ReturnType<typeof fakeCache>['cache'], load: () => Promise<Response>, request = hansa)
{
    const saving: Promise<void>[] = [];
    const response = await serveArt(request, cache, load, p => saving.push(p));
    await Promise.all(saving);
    return response.text();
}

describe('art cache', () =>
{
    it('covers built art only, never the API', () =>
    {
        expect(isArtUrl(new URL(`${ORIGIN}/assets/hansa.baby-Ab12.webp`))).toBe(true);
        expect(isArtUrl(new URL(`${ORIGIN}/assets/index-Ab12.js`))).toBe(false);
        expect(isArtUrl(new URL(`${ORIGIN}/icons/icon-192.png`))).toBe(false);
        expect(isArtUrl(new URL(`${ORIGIN}/api/cards`))).toBe(false);
    });

    it('downloads art once, then serves the saved copy (also offline)', async () =>
    {
        const { cache } = fakeCache();
        expect(await serve(cache, async () => image())).toBe('painting');
        expect(await serve(cache, () => Promise.reject(new Error('offline')))).toBe('painting');
    });

    it('never saves errors, or the index.html the host sends for a missing file', async () =>
    {
        const { cache, entries } = fakeCache();
        await serve(cache, async () => image(500));
        await serve(cache, async () => new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } }));
        expect(entries.size).toBe(0);
    });

    it('drops the oldest files past the limit', async () =>
    {
        const old = Array.from({ length: ART_CACHE_MAX }, (_, i) => `${ORIGIN}/assets/old-${i}.webp`);
        const { cache, entries } = fakeCache(old);
        await serve(cache, async () => image());
        expect(entries.size).toBe(ART_CACHE_MAX);
        expect(entries.has(old[0])).toBe(false);
        expect(entries.has(old[1])).toBe(true);
        expect(entries.has(hansa.url)).toBe(true);
    });

    it('still serves the art when it cannot be saved', async () =>
    {
        const { cache } = fakeCache();
        const full = { ...cache, put: () => Promise.reject(new Error('quota')) };
        expect(await serve(full, async () => image())).toBe('painting');
    });
});
