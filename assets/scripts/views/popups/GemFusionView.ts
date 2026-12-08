import { _decorator, Node, Label } from 'cc';
import { PopupView } from './PopupView';
const { ccclass, property } = _decorator;

/**
 * prefabs/popups/GemFusion: Gemstone Fusion (views/GemFusionWindow.ts). filters (FilterRow / GroupHeader copies);
 * banner; slotA, slotB, slotR (Bg / Icon / Frame / Empty / TagBg / Tag); colNow, colAfter (Title / Rarity / Lines);
 * costLabel, fuseBar (button made in code); result: resultTitle, resultGem, resultRarity, resultAttrTitle,
 * resultLines, resultDesc.
 */
@ccclass('GemFusionView')
export class GemFusionView extends PopupView {
    @property(Node) veil: Node | null = null;
    @property(Node) filters: Node | null = null;
    @property(Label) banner: Label | null = null;
    @property(Node) slotA: Node | null = null;
    @property(Node) slotB: Node | null = null;
    @property(Node) slotR: Node | null = null;
    @property(Node) colNow: Node | null = null;
    @property(Node) colAfter: Node | null = null;
    @property(Label) costLabel: Label | null = null;
    @property(Node) fuseBar: Node | null = null;
    @property(Node) result: Node | null = null;
    @property(Label) resultTitle: Label | null = null;
    @property(Node) resultGem: Node | null = null;
    @property(Label) resultRarity: Label | null = null;
    @property(Label) resultAttrTitle: Label | null = null;
    @property(Label) resultLines: Label | null = null;
    @property(Label) resultDesc: Label | null = null;
    @property(Node) templates: Node | null = null;
    @property(Node) buttonBar: Node | null = null;
}
