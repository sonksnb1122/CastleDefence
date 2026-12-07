import { _decorator, Node, Label } from 'cc';
import { PopupView } from './PopupView';
const { ccclass, property } = _decorator;

/**
 * prefabs/popups/HeroUpgraded: result of the promotion to 6 stars (views/HeroPromoteWindow.ts). starsLine + art on
 * the left; heading, attrTitle, rows (copies of templates/Row: Shade, Name, Old, Arrow, New), unlockCard (Icon,
 * Title = unlockTitle, NewBuff, Text = unlockText), buttonBar (Confirm).
 */
@ccclass('HeroUpgradedView')
export class HeroUpgradedView extends PopupView {
    @property(Node) veil: Node | null = null;
    @property(Label) starsLine: Label | null = null;
    @property(Node) art: Node | null = null;
    @property(Label) heading: Label | null = null;
    @property(Label) attrTitle: Label | null = null;
    @property(Node) rows: Node | null = null;
    @property(Node) templates: Node | null = null;
    @property(Node) unlockCard: Node | null = null;
    @property(Label) unlockTitle: Label | null = null;
    @property(Label) newBuff: Label | null = null;
    @property(Label) unlockText: Label | null = null;
    @property(Node) buttonBar: Node | null = null;
}
