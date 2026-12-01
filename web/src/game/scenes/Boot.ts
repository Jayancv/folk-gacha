import { Scene } from 'phaser';

export class Boot extends Scene
{
    constructor ()
    {
        super('Boot');
    }

    create ()
    {
        //  Nothing to load first: card faces are drawn at runtime (game/cards/drawCard.ts), creature art
        //  loads with the cards that need it (spiritImages.ts) and sounds are synthesized (src/audio).
        //  Start on the table scene React asked for (see router.ts).
        this.scene.start(this.registry.get('startScene') ?? 'PackOpen');
    }
}
