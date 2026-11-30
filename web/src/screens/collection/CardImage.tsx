import { useEffect, useRef, useState } from 'react';
import { CARD_W, drawCardFace, drawCardGlint } from '../../game/cards/drawCard';
import type { CardData } from '../../game/cards/model';
import { prefersReducedMotion } from '../../game/cards/revealFx';
import { lateSpiritArt, loadSpiritArt } from '../../game/cards/spiritImages';
import { CardShineOverlay } from './CardShineOverlay';

/**
 * A card face drawn with the same renderer as the game table, as an <img>.
 * Drawn only when it scrolls near the screen (unless `eager`), and kept as an
 * encoded image (not a live canvas) so a long collection doesn't hold hundreds of canvases.
 * Cards with season art shine now and then like on the table (not with reduced motion).
 */
export function CardImage ({ card, eager = false, className = '' }: { card: CardData; eager?: boolean; className?: string })
{
    const box = useRef<HTMLDivElement>(null);
    const [src, setSrc] = useState<string | null>(null);
    const [glint, setGlint] = useState<string | null>(null);

    useEffect(() =>
    {
        const el = box.current;
        if (!el)
        {
            return;
        }
        const urls: string[] = [];
        let drawn = 0;
        let cancelled = false;

        const draw = async () =>
        {
            await loadSpiritArt([card]); // the painted creature, before the face is drawn
            render();
            void lateSpiritArt(card)?.then(render); // it took too long: draw it once it arrives
        };
        const render = () =>
        {
            if (cancelled)
            {
                return;
            }
            const pass = ++drawn; // only the newest drawing is shown
            const show = (blob: Blob | null, set: (url: string) => void) =>
            {
                if (blob && !cancelled && pass === drawn)
                {
                    const url = URL.createObjectURL(blob);
                    urls.push(url);
                    set(url);
                }
            };
            // Device pixels across the card, capped: thumbnails don't need print quality.
            const scale = Math.min(3, Math.max(0.5, (el.clientWidth * window.devicePixelRatio) / CARD_W));
            drawCardFace(card, scale).toBlob(blob => show(blob, setSrc), 'image/webp', 0.9);
            if (!prefersReducedMotion())
            {
                // The shine mask only shapes a soft band: low resolution is enough.
                drawCardGlint(card, Math.min(1, scale))?.toBlob(blob => show(blob, setGlint), 'image/webp', 0.8);
            }
        };
        const release = () =>
        {
            cancelled = true;
            urls.forEach(url => URL.revokeObjectURL(url));
        };

        if (eager)
        {
            void draw();
            return release;
        }

        // The margin only works against the element that scrolls (it clips the viewport's view).
        const seen = new IntersectionObserver(entries =>
        {
            if (entries.some(e => e.isIntersecting))
            {
                seen.disconnect();
                void draw();
            }
        }, { root: el.closest('[data-scroll-root]'), rootMargin: '600px 0px' });
        seen.observe(el);

        return () =>
        {
            seen.disconnect();
            release();
        };
    }, [card, eager]);

    return (
        <div ref={box} className={`relative aspect-[5/7] w-full ${className}`}>
            {src
                ? <img src={src} alt={card.name} className="h-full w-full" draggable={false} />
                : <div className="h-full w-full animate-pulse rounded-[6%] bg-white/5" />}
            {src && glint && <CardShineOverlay card={card} glint={glint} />}
        </div>
    );
}
