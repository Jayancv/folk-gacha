// Painted creature art for spirits (src/assets/spirits/<spirit-id>.webp, added with
// `npm run art:import`). Cards draw it where the placeholder silhouette was; spirits
// without art keep their silhouette (spiritArt.ts). No Phaser here: the table and the
// React screens share it. Art is loaded for the cards about to be shown (loadSpiritArt).
//
// A spirit can grow up as it levels: <spirit-id>.baby.webp for level 1,
// <spirit-id>.young.webp for levels 2–3, and the plain <spirit-id>.webp (adult) for 4–5.
// A missing stage falls back to the nearest one that exists.

import { ArtLoader } from './artLoader';

export type ArtStage = 'baby' | 'young' | 'adult';
export const ART_STAGES: readonly ArtStage[] = ['baby', 'young', 'adult'];

// Every file in the folder, found at build time (fingerprinted URLs, cached by the offline shell).
const FILES = import.meta.glob('../../assets/spirits/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

/** Art key ("hansa", "hansa.baby") → art URL. */
export const SPIRIT_ART: Record<string, string> = Object.fromEntries(
    Object.entries(FILES).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1, -'.webp'.length), url])
);

/** Splits an art key into its spirit id and stage ("hansa.baby" → hansa, baby; "hansa" → hansa, adult). */
export function parseArtKey (key: string): { spirit: string; stage: string }
{
    const dot = key.indexOf('.');
    return dot < 0 ? { spirit: key, stage: 'adult' } : { spirit: key.slice(0, dot), stage: key.slice(dot + 1) };
}

/** The growth stage a card of this level shows. */
export function stageForLevel (level: number): ArtStage
{
    return level <= 1 ? 'baby' : level <= 3 ? 'young' : 'adult';
}

const artKey = (spirit: string, stage: ArtStage) => (stage === 'adult' ? spirit : `${spirit}.${stage}`);

/** Art keys to try for a card, best first: its own stage, then the nearest other stages. */
export function artKeysFor (templateId: string, level: number): string[]
{
    const order: Record<ArtStage, ArtStage[]> = {
        baby: ['baby', 'young', 'adult'],
        young: ['young', 'adult', 'baby'],
        adult: ['adult', 'young', 'baby']
    };
    return order[stageForLevel(level)].map(s => artKey(templateId, s));
}

/** What decides a card's art. */
export interface ArtCard
{
    templateId: string;
    level: number;
}

const art = new ArtLoader<ArtCard, HTMLImageElement>(
    card => artKeysFor(card.templateId, card.level).filter(key => SPIRIT_ART[key] !== undefined),
    async key =>
    {
        const img = new Image();
        img.src = SPIRIT_ART[key];
        await img.decode();
        return img;
    }
);

/**
 * Loads and decodes the art of these cards (each file once). Draw them after it resolves.
 * Art that failed leaves the silhouette; so does art that takes too long, until it
 * arrives (`lateSpiritArt`).
 */
export const loadSpiritArt = (cards: readonly ArtCard[], maxWaitMs?: number): Promise<void> => art.load(cards, maxWaitMs);

/** Loads art these cards may need soon, quietly in the background. */
export const preloadSpiritArt = (cards: readonly ArtCard[]): Promise<void> => art.preload(cards);

/** If a card's art is still downloading, settles when that ends (draw the card again then); else null. */
export const lateSpiritArt = (card: ArtCard): Promise<void> | null => art.late(card);

/** Every spirit at level 1: all that packs, gifts and recipes give. Preloaded so reveals don't wait for art. */
export const NEW_CARD_ART: readonly ArtCard[] = [...new Set(Object.keys(SPIRIT_ART).map(key => parseArtKey(key).spirit))]
    .map(templateId => ({ templateId, level: 1 }));

/** The loaded art for a card's spirit at its level, or undefined (not loaded yet, or no art: use the silhouette). */
export function spiritImage (templateId: string, level: number): HTMLImageElement | undefined
{
    return art.image({ templateId, level });
}
