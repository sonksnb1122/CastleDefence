import { _decorator, Node, Label } from 'cc';
import { PopupView } from './PopupView';
const { ccclass, property } = _decorator;

/**
 * prefabs/popups/HeroEquip: hero equipment (views/HeroEquipWindow.ts). heroTitle + heroList (scroll list of HeroRow
 * copies, made in code); heroName, art (card), slots (SlotBox copies), statsCard (statsTitle, statsLeft,
 * statsRight); right panel: setTitle2, setName, setCount, miniSlots (MiniSlot copies), bonusTitle, bonus,
 * otherSets, detailTitle, details (DetailRow copies). Templates: HeroRow, SlotBox, MiniSlot, DetailRow.
 */
@ccclass('HeroEquipView')
export class HeroEquipView extends PopupView {
    @property(Node) veil: Node | null = null;
    @property(Label) heroTitle: Label | null = null;
    @property(Node) heroList: Node | null = null;
    @property(Label) heroName: Label | null = null;
    @property(Node) art: Node | null = null;
    @property(Node) slots: Node | null = null;
    @property(Node) statsCard: Node | null = null;
    @property(Label) statsTitle: Label | null = null;
    @property(Label) statsLeft: Label | null = null;
    @property(Label) statsRight: Label | null = null;
    @property(Label) setTitle2: Label | null = null;
    @property(Label) setName: Label | null = null;
    @property(Label) setCount: Label | null = null;
    @property(Node) miniSlots: Node | null = null;
    @property(Label) bonusTitle: Label | null = null;
    @property(Label) bonus: Label | null = null;
    @property(Label) otherSets: Label | null = null;
    @property(Label) detailTitle: Label | null = null;
    @property(Node) details: Node | null = null;
    @property(Node) templates: Node | null = null;
    @property(Node) buttonBar: Node | null = null;
}
