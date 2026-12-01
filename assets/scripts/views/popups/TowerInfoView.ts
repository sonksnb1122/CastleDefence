import { _decorator, Node, Label, Sprite } from 'cc';
import { PopupView } from './PopupView';
const { ccclass, property } = _decorator;

/**
 * prefabs/popups/TowerInfo: tower window (Info button of a tower), filled by views/TowerInfoWindow.ts.
 * Left: portrait (icon), subtitle, tags (Tag template), target mode, description, Halo Spire bonus box, cost.
 * Right: stats (Tile0..Tile5: Bg, Icon, Name, Value) and effectsArea (rows cloned from the inactive effectRow:
 * Bg, Tag/Bg, Tag/Label, Name, Chance, Body). icons: inactive node whose children (damage, speed, range,
 * explosion, crit, critdmg, shield, heal, aura, target) hold the stat icons. buttonBar: Close button.
 */
@ccclass('TowerInfoView')
export class TowerInfoView extends PopupView {
    @property(Node) veil: Node | null = null;
    @property(Node) levelBadge: Node | null = null;
    @property(Label) levelText: Label | null = null;
    @property(Node) portrait: Node | null = null;
    @property(Sprite) icon: Sprite | null = null;
    @property(Label) subtitle: Label | null = null;
    @property(Node) tags: Node | null = null;
    @property(Node) tagTemplate: Node | null = null;
    @property(Label) mode: Label | null = null;
    @property(Label) description: Label | null = null;
    @property(Node) bonus: Node | null = null;
    @property(Label) bonusTitle: Label | null = null;
    @property(Label) bonusNames: Label | null = null;
    @property(Label) bonusValues: Label | null = null;
    @property(Node) cost: Node | null = null;
    @property(Label) statsTitle: Label | null = null;
    @property(Node) stats: Node | null = null;
    @property(Label) effectsTitle: Label | null = null;
    @property(Node) effectsArea: Node | null = null;
    @property(Node) effectRow: Node | null = null;
    @property(Node) icons: Node | null = null;
    @property(Node) buttonBar: Node | null = null;
}
