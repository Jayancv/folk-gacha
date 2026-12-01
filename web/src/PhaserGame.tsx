import { useLayoutEffect, useRef } from 'react';
import StartGame from './game/main';
import type { TableStart } from './game/routerPlan';

// Mounts the Phaser game. React talks to it only through the bridge (src/bridge/).
// Loaded on its own, after the menus (Game.tsx), so it takes what the player has chosen
// by then (`scene`, `paused`); after that, changes come over the bridge.
export default function PhaserGame ({ scene, paused }: TableStart)
{
    const game = useRef<Phaser.Game | null>(null);

    useLayoutEffect(() =>
    {
        game.current ??= StartGame('game-container', { scene, paused });

        return () =>
        {
            // Scenes unsubscribe from the bridge on destroy (ResponsiveScene.onBridge).
            game.current?.destroy(true);
            game.current = null;
        };
    }, []);

    return <div id="game-container"></div>;
}
