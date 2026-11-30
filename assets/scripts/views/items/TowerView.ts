import { _decorator, Component, Node, Sprite } from 'cc';
const { ccclass, property } = _decorator;

/**
 * prefabs/items/Tower: a defense tower on the battlefield (combat/TowerUnit fills it from tower.json).
 * Range: circle drawn in code (unscaled). Body: scaled tower (battlefield.towerScale x baseScale) holding the
 * Base sprite (bottom center = foot of the tower) and the rotating Weapon sprite.
 */
@ccclass('TowerView')
export class TowerView extends Component {
    @property(Node) range: Node | null = null;
    @property(Node) body: Node | null = null;
    @property(Sprite) base: Sprite | null = null;
    @property(Sprite) weapon: Sprite | null = null;
}
