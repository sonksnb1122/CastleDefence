import { _decorator, Node, Label } from 'cc';
import { PopupView } from './PopupView';
const { ccclass, property } = _decorator;

/**
 * prefabs/popups/Forge: equipment crafting (views/ForgeWindow.ts). Left: slotTitle + slotTabs (SlotTab copies).
 * Middle: chooseTitle, chips (Chip + GroupLabel copies), setHeader (Title = setName, Prev, Next), items (ItemRow
 * copies). Right: detail with IconBox, itemName, itemTag, itemSet, owned, effectTitle / effect, bonusTitle / bonus,
 * matTitle, gems (GemTile copies), resRow (material + gold), craftBar. Templates: SlotTab, Chip, GroupLabel,
 * ItemRow, GemTile. buttonBar: Close.
 */
@ccclass('ForgeView')
export class ForgeView extends PopupView {
    @property(Node) veil: Node | null = null;
    @property(Label) slotTitle: Label | null = null;
    @property(Node) slotTabs: Node | null = null;
    @property(Label) chooseTitle: Label | null = null;
    @property(Node) chips: Node | null = null;
    @property(Node) setHeader: Node | null = null;
    @property(Label) setName: Label | null = null;
    @property(Node) prevSet: Node | null = null;
    @property(Node) nextSet: Node | null = null;
    @property(Node) items: Node | null = null;
    @property(Node) detail: Node | null = null;
    @property(Label) itemName: Label | null = null;
    @property(Label) itemTag: Label | null = null;
    @property(Label) itemSet: Label | null = null;
    @property(Label) owned: Label | null = null;
    @property(Label) effectTitle: Label | null = null;
    @property(Label) effect: Label | null = null;
    @property(Label) bonusTitle: Label | null = null;
    @property(Label) bonus: Label | null = null;
    @property(Label) matTitle: Label | null = null;
    @property(Node) gems: Node | null = null;
    @property(Node) resRow: Node | null = null;
    @property(Node) craftBar: Node | null = null;
    @property(Node) templates: Node | null = null;
    @property(Node) buttonBar: Node | null = null;
}
