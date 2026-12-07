import { _decorator, Node, Label } from 'cc';
import { PopupView } from './PopupView';
const { ccclass, property } = _decorator;

/**
 * prefabs/popups/Storage: Equipment Storage (views/StorageWindow.ts). filters (FilterRow / GroupHeader copies);
 * sortBar (button made in code), countLabel; grid (scroll list of Cell copies), emptyHint; detail: headerBg,
 * setName, setTarget, itemBox, itemName, itemTag, status, description, attrTitle, attrs (AttrRow copies),
 * bonusTitle, bonus, recipeTitle, recipe (RecipeTile copies), actionBar (Lock / Sell / Equip made in code).
 */
@ccclass('StorageView')
export class StorageView extends PopupView {
    @property(Node) veil: Node | null = null;
    @property(Node) filters: Node | null = null;
    @property(Node) sortBar: Node | null = null;
    @property(Label) countLabel: Label | null = null;
    @property(Node) grid: Node | null = null;
    @property(Label) emptyHint: Label | null = null;
    @property(Node) detail: Node | null = null;
    @property(Node) headerBg: Node | null = null;
    @property(Label) setName: Label | null = null;
    @property(Label) setTarget: Label | null = null;
    @property(Node) itemBox: Node | null = null;
    @property(Label) itemName: Label | null = null;
    @property(Label) itemTag: Label | null = null;
    @property(Label) status: Label | null = null;
    @property(Label) description: Label | null = null;
    @property(Label) attrTitle: Label | null = null;
    @property(Node) attrs: Node | null = null;
    @property(Label) bonusTitle: Label | null = null;
    @property(Label) bonus: Label | null = null;
    @property(Label) recipeTitle: Label | null = null;
    @property(Node) recipe: Node | null = null;
    @property(Node) actionBar: Node | null = null;
    @property(Node) templates: Node | null = null;
    @property(Node) buttonBar: Node | null = null;
}
