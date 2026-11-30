import type { GameScene } from '../bridge/events';

export const TABLE_SCENES: GameScene[] = ['PackOpen', 'MergeBoard'];

/** What the table opens with: React may have moved on while Phaser was still loading. */
export interface TableStart
{
    scene: GameScene;
    /** A full-screen React screen covers the table. */
    paused: boolean;
}

export type SwitchPlan =
    | { kind: 'defer'; scene: GameScene }
    | { kind: 'switch'; stop: GameScene[]; start: GameScene | null };

/**
 * What to do when React asks for a table scene. Pure so it can be tested without Phaser.
 * Before any table scene is running (Boot), the request is deferred.
 */
export function planSceneSwitch (target: GameScene, isRunning: (scene: GameScene) => boolean): SwitchPlan
{
    if (!TABLE_SCENES.some(isRunning))
    {
        return { kind: 'defer', scene: target };
    }
    return {
        kind: 'switch',
        stop: TABLE_SCENES.filter(s => s !== target && isRunning(s)),
        start: isRunning(target) ? null : target
    };
}

/**
 * When the game loop sleeps: while React covers the table, but not before the first table
 * scene is up (Phaser needs the loop to start it). Only calls sleep/wake on a change.
 */
export function createLoopGate (paused: boolean, loop: { sleep: () => void; wake: () => void })
{
    let up = false;
    let asleep = false;
    const apply = () =>
    {
        if (asleep !== (up && paused))
        {
            asleep = !asleep;
            (asleep ? loop.sleep : loop.wake)();
        }
    };
    return {
        setPaused: (next: boolean) =>
        {
            paused = next;
            apply();
        },
        /** A table scene is up. */
        tableUp: () =>
        {
            up = true;
            apply();
        }
    };
}
