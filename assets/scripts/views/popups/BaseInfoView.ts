import { _decorator, Node, Label, Sprite } from 'cc';
import { PopupView } from './PopupView';
const { ccclass, property } = _decorator;

/**
 * prefabs/popups/BaseInfo: Base window (Info of the Base), filled by views/BaseInfoWindow.ts. Left: portrait (icon),
 * level, description, production (Prod0 / Prod1: Bg, Icon, Caption, Value), capacity card, cost. Right: hero buff
 * group cards under "groups" (Group0 / Group1 side by side, Group2 under them: Bg, Title, Names, Values; y = top edge),
 * the effect count tag and noBuffs when there is no hero. buttonBar: View all buffs + Close.
 */
@ccclass('BaseInfoView')
export class BaseInfoView extends PopupView {
    @property(Node) veil: Node | null = null;
    @property(Node) levelBadge: Node | null = null;
    @property(Label) levelBadgeText: Label | null = null;
    @property(Label) role: Label | null = null;
    @property(Node) portrait: Node | null = null;
    @property(Sprite) icon: Sprite | null = null;
    @property(Label) levelText: Label | null = null;
    @property(Label) description: Label | null = null;
    @property(Label) prodTitle: Label | null = null;
    @property(Node) production: Node | null = null;
    @property(Label) capTitle: Label | null = null;
    @property(Node) capacity: Node | null = null;
    @property(Label) capNames: Label | null = null;
    @property(Label) capValues: Label | null = null;
    @property(Node) cost: Node | null = null;
    @property(Label) buffsTitle: Label | null = null;
    @property(Node) countTag: Node | null = null;
    @property(Label) countText: Label | null = null;
    @property(Node) groups: Node | null = null;
    @property(Label) noBuffs: Label | null = null;
    @property(Node) buttonBar: Node | null = null;
}
