import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useCardsVersion } from '../../app/cardsChanged';
import { loadBoard, mergeCards } from '../../api/game';
import { ME_KEY } from '../../auth/useAuth';
import { EventBus } from '../../bridge/EventBus';
import { MergeBoardEvents } from '../../bridge/events';
import { useBridgeEvent } from '../../bridge/useBridgeEvent';
import type { CardData } from '../../game/cards/model';
import { loadSpiritArt, preloadSpiritArt } from '../../game/cards/spiritImages';
import { BOARD_LIMIT, levelUpArt, RESULT_TIMEOUT_MS, type BoardFocus } from '../../game/merge/boardModel';
import { CARDS_KEY } from '../collection/useCollection';
import { LEADERBOARD_KEY } from '../leaderboard/useLeaderboard';
import { PROFILE_KEY } from '../profile/useProfile';

/** How long to wait before reloading a board that may be out of date: after the failure animation. */
const RESYNC_DELAY_MS = 1200;

/** The most a merge result waits for its card's art (usually preloaded) while the cards charge. */
const RESULT_ART_WAIT_MS = 1500;
/** That wait ends at least this long before the board gives up on the answer (RESULT_TIMEOUT_MS). */
const RESULT_MARGIN_MS = 500;

/**
 * Drives the MergeBoard scene: lays out the newest cards (GET /cards) when the scene is
 * ready and sends merges to the server (POST /merges). When the board may no longer
 * match the server (an answer came too late, never came, or a card was used elsewhere)
 * it reloads the board. Cards changed elsewhere (trades, gifts: `cardsChanged`) reload
 * it while it's on screen and no merge is waiting, or as soon as it's back on screen.
 * `focusOn(card)` ("Merge" on a card's sheet) lays out that card and its matches first;
 * `focusOn(null)` goes back to the newest cards.
 */
export function useBoardTable (visible: boolean)
{
    const qc = useQueryClient();
    const [loadError, setLoadError] = useState(false);
    // The cards the board last laid out (the tutorial looks for a pair in them).
    const [cards, setCards] = useState<CardData[] | null>(null);
    // The card "Merge" was tapped on (kept for later reloads: its matches stay on the board).
    const [focusCard, setFocusCard] = useState<CardData | null>(null);
    const focusRef = useRef<BoardFocus | null>(null);
    // Only the newest board load may lay out cards (an older, slower one is dropped).
    const latestLoad = useRef(0);
    // Cards changed elsewhere since the board was laid out; merges waiting for an answer.
    const stale = useRef(false);
    const merging = useRef(0);
    const shown = useRef(visible);
    const version = useCardsVersion();
    const seenVersion = useRef(version);

    // Merges change the cards (and so profiles) and earn season points.
    const refreshCollection = () =>
    {
        void qc.invalidateQueries({ queryKey: CARDS_KEY });
        void qc.invalidateQueries({ queryKey: LEADERBOARD_KEY });
        void qc.invalidateQueries({ queryKey: PROFILE_KEY });
    };

    const reload = async () =>
    {
        const id = ++latestLoad.current;
        try
        {
            const board = await loadBoard(BOARD_LIMIT, focusRef.current);
            await loadSpiritArt(board.cards);
            if (id === latestLoad.current)
            {
                setLoadError(false);
                setCards(board.cards);
                EventBus.emit(MergeBoardEvents.Show, board);
                void preloadSpiritArt(levelUpArt(board.cards));
            }
        }
        catch (err)
        {
            console.warn('board: could not load cards', err);
            if (id === latestLoad.current)
            {
                setLoadError(true);
            }
        }
    };

    // Reload a stale board once it's on screen and no merge answer is pending
    // (a reload clears the table, which would drop the merge animation).
    const reloadIfStale = () =>
    {
        if (stale.current && shown.current && merging.current === 0)
        {
            stale.current = false;
            void reload();
        }
    };
    useEffect(() =>
    {
        shown.current = visible;
        if (version !== seenVersion.current)
        {
            seenVersion.current = version;
            stale.current = true;
        }
        reloadIfStale();
    });

    useBridgeEvent(MergeBoardEvents.Ready, () =>
    {
        stale.current = false;
        void reload();
    });
    useBridgeEvent(MergeBoardEvents.MergeRequested, async ({ requestId, cardIds }) =>
    {
        const started = performance.now();
        merging.current++;
        const { result, status } = await mergeCards(requestId, cardIds);
        if (result.ok)
        {
            const left = RESULT_TIMEOUT_MS - RESULT_MARGIN_MS - (performance.now() - started);
            await loadSpiritArt([result.card], Math.min(RESULT_ART_WAIT_MS, left));
        }
        merging.current--;
        EventBus.emit(MergeBoardEvents.MergeResult, result);
        // Wait for the result animation before laying out a fresh board.
        setTimeout(reloadIfStale, RESYNC_DELAY_MS);

        if (status === 401)
        {
            void qc.invalidateQueries({ queryKey: ME_KEY }); // session ended: back to sign-in
            return;
        }
        const late = performance.now() - started >= RESULT_TIMEOUT_MS;
        const unsure = !result.ok && (result.error === 'network' || result.error === 'not_owned');
        if (result.ok || late || unsure)
        {
            refreshCollection();
        }
        if (late || unsure)
        {
            setTimeout(() => void reload(), RESYNC_DELAY_MS);
        }
    });

    const focusOn = (card: CardData | null) =>
    {
        const next = card ? { id: card.id, templateId: card.templateId, level: card.level } : null;
        if (next?.id === focusRef.current?.id)
        {
            return;
        }
        focusRef.current = next;
        setFocusCard(card);
        // Lay it out now if the scene is already running; a scene that is starting asks
        // for cards itself (Ready) and gets the new focus then.
        stale.current = false;
        void reload();
    };

    return { loadError, cards, focusCard, focusOn, retry: () => void reload() };
}
