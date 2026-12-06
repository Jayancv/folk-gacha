import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { cardsChanged } from '../../app/cardsChanged';
import { claimDailyPack, openGifts, type ClaimError, type GiftError } from '../../api/game';
import { ME_KEY } from '../../auth/useAuth';
import { EventBus } from '../../bridge/EventBus';
import { PackOpenEvents } from '../../bridge/events';
import { useBridgeEvent } from '../../bridge/useBridgeEvent';
import { SHOWCASE, useShowcase } from '../../dev/useShowcase';
import type { CardData } from '../../game/cards/model';
import { loadSpiritArt } from '../../game/cards/spiritImages';
import { CARDS_KEY } from '../collection/useCollection';
import { LEADERBOARD_KEY } from '../leaderboard/useLeaderboard';
import { PROFILE_KEY } from '../profile/useProfile';
import { allFlipped, giftTitle } from './dailyPack';

/** Today's opened pack, kept for this session so the Pack tab can show it again. */
interface OpenedPack
{
    cards: CardData[];
    /** When it stops being today's pack (the next 00:00 UTC). */
    expiresAt: number;
    /** Cards flipped so far: they stay face up when the table is dealt again. */
    revealed: number[];
}

/** Trade gifts just opened: on the table until they're all flipped and the player leaves the Pack tab. */
interface OpenedGift
{
    cards: CardData[];
    title: string;
    revealed: number[];
}

/**
 * Drives the PackOpen scene: claims today's pack (POST /packs/daily/claim) when the
 * player asks, deals it, re-deals it (flipped cards stay face up) when the player comes
 * back to the tab, and forgets it at the next 00:00 UTC. Trade gifts (POST /gifts/open)
 * are dealt over the pack until the player leaves the tab (`active` false); then the
 * pack is back. Cards not yet flipped are never taken off the table. With ?showcase it
 * deals local dev packs instead.
 */
export function usePackTable (active: boolean)
{
    const qc = useQueryClient();
    const [pack, setPack] = useState<OpenedPack | null>(null);
    const [revealed, setRevealed] = useState(false);
    const [claiming, setClaiming] = useState(false);
    const [claimError, setClaimError] = useState<ClaimError | null>(null);
    const [gift, setGift] = useState<OpenedGift | null>(null);
    const [openingGift, setOpeningGift] = useState(false);
    const [giftError, setGiftError] = useState<GiftError | null>(null);
    const showcase = useShowcase();

    const refreshMe = useCallback(() => void qc.invalidateQueries({ queryKey: ME_KEY }), [qc]);

    const deal = (cards: CardData[], title?: string, faceUp?: number[]) =>
    {
        setRevealed(false);
        EventBus.emit(PackOpenEvents.Show, { cards, title, faceUp });
    };

    const openGift = async () =>
    {
        setOpeningGift(true);
        setGiftError(null);
        const outcome = await openGifts();
        if (outcome.ok)
        {
            await loadSpiritArt(outcome.cards); // usually preloaded (Game.tsx)
        }
        setOpeningGift(false);
        if (outcome.ok)
        {
            const opened = { cards: outcome.cards, title: giftTitle(outcome.from), revealed: [] };
            setGift(opened);
            deal(opened.cards, opened.title);
            void qc.invalidateQueries({ queryKey: CARDS_KEY });
            cardsChanged();
            void qc.invalidateQueries({ queryKey: PROFILE_KEY });
        }
        else
        {
            setGiftError(outcome.error);
        }
        refreshMe(); // gifts waiting changed
    };

    // Leaving the Pack tab puts the gift away once it's all flipped: today's pack (as flipped)
    // or the empty table and its panel are there on return. (Under the Board the scene is shut
    // down and re-deals on Ready; under Cards or Trades it only sleeps, so deal now.)
    useEffect(() =>
    {
        if (active || !gift || !allFlipped(gift.cards, gift.revealed))
        {
            return;
        }
        setGift(null);
        if (pack)
        {
            deal(pack.cards, undefined, pack.revealed);
        }
        else
        {
            deal([]);
        }
    }, [active, gift, pack]);

    const claim = async () =>
    {
        setClaiming(true);
        setClaimError(null);
        const outcome = await claimDailyPack();
        if (outcome.ok)
        {
            await loadSpiritArt(outcome.cards); // usually preloaded (Game.tsx)
        }
        setClaiming(false);
        if (outcome.ok)
        {
            setGift(null); // opened from under flipped gifts: the pack takes the table
            setPack({ cards: outcome.cards, expiresAt: Date.parse(outcome.nextResetAt), revealed: [] });
            deal(outcome.cards);
            void qc.invalidateQueries({ queryKey: CARDS_KEY });
            void qc.invalidateQueries({ queryKey: LEADERBOARD_KEY }); // the pack earned season points
            void qc.invalidateQueries({ queryKey: PROFILE_KEY }); // new cards: stats and best cards
        }
        else
        {
            setClaimError(outcome.error);
        }
        // Today's status changed (or we learned it was already claimed, or the session ended).
        refreshMe();
    };

    const dealShowcase = async () =>
    {
        if (showcase)
        {
            const cards = showcase();
            await loadSpiritArt(cards);
            setPack({ cards, expiresAt: Infinity, revealed: [] });
            deal(cards);
        }
    };

    // At the next 00:00 UTC today's pack is yesterday's: offer the new one. A pack with cards
    // still face down stays; once it's flipped, "Open next pack" under it offers the new one.
    const expiresAt = pack?.expiresAt;
    useEffect(() =>
    {
        if (expiresAt === undefined || expiresAt === Infinity)
        {
            return;
        }
        const timer = setTimeout(() =>
        {
            setPack(p => (p && p.expiresAt === expiresAt && allFlipped(p.cards, p.revealed) ? null : p));
            refreshMe();
        }, Math.max(0, expiresAt - Date.now()));
        return () => clearTimeout(timer);
    }, [expiresAt, refreshMe]);

    // Coming back to the Pack tab re-deals what was on the table (if anything).
    useBridgeEvent(PackOpenEvents.Ready, () =>
    {
        if (gift)
        {
            deal(gift.cards, gift.title, gift.revealed);
        }
        else if (pack)
        {
            deal(pack.cards, undefined, pack.revealed);
        }
    });
    // Remember flips on whatever is on the table, so a re-deal keeps them face up.
    useBridgeEvent(PackOpenEvents.CardRevealed, ({ index }) =>
    {
        const add = <T extends { revealed: number[] }>(t: T | null): T | null =>
            (t && !t.revealed.includes(index) ? { ...t, revealed: [...t.revealed, index] } : t);
        if (gift)
        {
            setGift(add);
        }
        else
        {
            setPack(add);
        }
    });
    useBridgeEvent(PackOpenEvents.Complete, () => setRevealed(true));

    return {
        /** Whether a pack or gift is on the table (otherwise the claim panel shows). */
        opened: pack !== null || gift !== null,
        /** Today's pack is on the table (not a gift). */
        packOnTable: pack !== null && gift === null,
        /** Trade gifts are on the table. */
        giftOnTable: gift !== null,
        openingGift,
        giftError,
        openGift: () => void openGift(),
        /** Every card of the pack on the table is face up. */
        revealed,
        claiming,
        claimError,
        claim: () => void claim(),
        refreshMe,
        /** Dev ?showcase controls; null in the normal game. */
        showcase: SHOWCASE ? { ready: showcase !== null, deal: () => void dealShowcase() } : null
    };
}
