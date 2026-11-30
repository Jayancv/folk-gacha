import { Core, type Game } from 'phaser';
import { EventBus } from '../bridge/EventBus';
import { GameEvents, MergeBoardEvents, PackOpenEvents, type SetPausedPayload, type SwitchScenePayload } from '../bridge/events';
import { markTableReady } from './tableTiming';
import { createLoopGate, planSceneSwitch, type TableStart } from './routerPlan';

// React picks which table scene is showing (it owns navigation); this swaps them.
// `start` is what it picked before Phaser had loaded (its events then had no listener).
export function attachSceneRouter (game: Game, start: TableStart): void
{
    game.registry.set('startScene', start.scene);

    const onSwitch = ({ scene }: SwitchScenePayload) =>
    {
        const manager = game.scene;
        const plan = planSceneSwitch(scene, key => manager.isActive(key) || manager.isPaused(key));
        if (plan.kind === 'defer')
        {
            // Still in Boot: start there.
            game.registry.set('startScene', plan.scene);
            return;
        }
        plan.stop.forEach(key => manager.stop(key));
        if (plan.start)
        {
            manager.start(plan.start);
        }
    };

    // sleep() stops requestAnimationFrame entirely; tab hide/show (pause/resume) doesn't restart it.
    const gate = createLoopGate(start.paused, {
        sleep: () => game.loop.sleep(),
        wake: () =>
        {
            // Without this the first frame's delta spans the whole sleep and tweens jump.
            game.loop.resetDelta();
            game.loop.wake();
        }
    });
    const onSetPaused = ({ paused }: SetPausedPayload) => gate.setPaused(paused);
    const onTableUp = () =>
    {
        markTableReady();
        gate.tableUp();
    };

    EventBus.on(GameEvents.SwitchScene, onSwitch);
    EventBus.on(GameEvents.SetPaused, onSetPaused);
    EventBus.on(PackOpenEvents.Ready, onTableUp);
    EventBus.on(MergeBoardEvents.Ready, onTableUp);
    game.events.once(Core.Events.DESTROY, () =>
    {
        EventBus.off(GameEvents.SwitchScene, onSwitch);
        EventBus.off(GameEvents.SetPaused, onSetPaused);
        EventBus.off(PackOpenEvents.Ready, onTableUp);
        EventBus.off(MergeBoardEvents.Ready, onTableUp);
    });
}
