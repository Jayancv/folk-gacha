// Creature art for the service worker: saved when it's first shown, then always served from
// the cache. The files have hashed names, so a saved one never goes out of date. Plain
// functions on the cache they're given, so they can be tested outside a worker.

export const ART_CACHE = 'spirit-art';

/** Files kept. Past this the oldest go, which clears out art that has since been replaced. */
export const ART_CACHE_MAX = 200;

type ArtCache = Pick<Cache, 'match' | 'put' | 'keys' | 'delete'>;

/** Built art files: /assets/<name>-<hash>.webp */
export function isArtUrl (url: URL): boolean
{
    return /\/assets\/[^/]+\.webp$/.test(url.pathname);
}

/**
 * Art from the cache, else from the network, saving it for next time. `keepAlive` gets the
 * saving, which goes on after the response (a worker's event.waitUntil).
 */
export async function serveArt (
    request: Request,
    cache: ArtCache,
    load: (request: Request) => Promise<Response>,
    keepAlive: (saved: Promise<void>) => void
): Promise<Response>
{
    const saved = await cache.match(request);
    if (saved)
    {
        return saved;
    }
    const response = await load(request);
    // The host answers unknown paths with index.html and a 200, so check it really is an image.
    if (response.ok && response.headers.get('content-type')?.startsWith('image/'))
    {
        keepAlive(save(request, response.clone(), cache));
    }
    return response;
}

async function save (request: Request, response: Response, cache: ArtCache): Promise<void>
{
    try
    {
        await cache.put(request, response);
        const keys = await cache.keys(); // oldest first
        await Promise.all(keys.slice(0, Math.max(0, keys.length - ART_CACHE_MAX)).map(key => cache.delete(key)));
    }
    catch
    {
        // Storage is full or blocked: the art just isn't saved.
    }
}
