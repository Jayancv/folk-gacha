import { describe, expect, it, vi } from 'vitest';
import type { GameScene } from '../bridge/events';
import { createLoopGate, planSceneSwitch } from './routerPlan';

const running = (...scenes: GameScene[]) => (s: GameScene) => scenes.includes(s);

describe('planSceneSwitch', () =>
{
    it('defers while the game is still loading (no table scene running)', () =>
    {
        expect(planSceneSwitch('MergeBoard', running())).toEqual({ kind: 'defer', scene: 'MergeBoard' });
    });

    it('stops the current table scene and starts the requested one', () =>
    {
        expect(planSceneSwitch('MergeBoard', running('PackOpen')))
            .toEqual({ kind: 'switch', stop: ['PackOpen'], start: 'MergeBoard' });
        expect(planSceneSwitch('PackOpen', running('MergeBoard')))
            .toEqual({ kind: 'switch', stop: ['MergeBoard'], start: 'PackOpen' });
    });

    it('does nothing when the requested scene is already showing', () =>
    {
        expect(planSceneSwitch('PackOpen', running('PackOpen')))
            .toEqual({ kind: 'switch', stop: [], start: null });
    });

    it('recovers if both table scenes are somehow running', () =>
    {
        expect(planSceneSwitch('PackOpen', running('PackOpen', 'MergeBoard')))
            .toEqual({ kind: 'switch', stop: ['MergeBoard'], start: null });
    });
});

describe('createLoopGate', () =>
{
    const setup = (paused: boolean) =>
    {
        const loop = { sleep: vi.fn(), wake: vi.fn() };
        return { loop, gate: createLoopGate(paused, loop) };
    };

    it('never sleeps before the table is up, then sleeps if a screen still covers it', () =>
    {
        const { loop, gate } = setup(true);
        gate.setPaused(true);
        expect(loop.sleep).not.toHaveBeenCalled();
        gate.tableUp();
        expect(loop.sleep).toHaveBeenCalledTimes(1);
    });

    it('stays awake if the table was uncovered while it started', () =>
    {
        const { loop, gate } = setup(true);
        gate.setPaused(false);
        gate.tableUp();
        expect(loop.sleep).not.toHaveBeenCalled();
        expect(loop.wake).not.toHaveBeenCalled();
    });

    it('sleeps and wakes once per change, whichever scene comes up', () =>
    {
        const { loop, gate } = setup(false);
        gate.tableUp();
        gate.setPaused(true);
        gate.setPaused(true);
        gate.tableUp();
        expect(loop.sleep).toHaveBeenCalledTimes(1);
        gate.setPaused(false);
        gate.setPaused(false);
        expect(loop.wake).toHaveBeenCalledTimes(1);
    });
});
