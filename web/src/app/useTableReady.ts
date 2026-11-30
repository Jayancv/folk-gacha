import { useState } from 'react';
import { MergeBoardEvents, PackOpenEvents } from '../bridge/events';
import { useBridgeEvent } from '../bridge/useBridgeEvent';

/**
 * Whether the game table is up: false while Phaser still shows its loading bar, true from
 * the first table scene on. Either scene counts, since the player can switch to the Board
 * while it loads and the game then starts there (game/router.ts).
 */
export function useTableReady (): boolean
{
    const [ready, setReady] = useState(false);
    const onReady = () => setReady(true);
    useBridgeEvent(PackOpenEvents.Ready, onReady);
    useBridgeEvent(MergeBoardEvents.Ready, onReady);
    return ready;
}
