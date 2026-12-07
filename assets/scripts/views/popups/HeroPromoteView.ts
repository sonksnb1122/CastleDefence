import { _decorator, Node, Label } from 'cc';
import { PopupView } from './PopupView';
const { ccclass, property } = _decorator;

/**
 * prefabs/popups/HeroPromote: promotion 5 -> 6 stars (views/HeroPromoteWindow.ts). starsLine + art (card holder) +
 * noteCard/note on the left; heading, subheading, fromBox / toBox (Title, Stars, Line, Rows filled in code), unlocks
 * (text), materials (Crystal / Core / Soul: Icon, Name, Amount), costCard (Icon, Amount = costAmount), buttonBar.
 */
@ccclass('HeroPromoteView')
export class HeroPromoteView extends PopupView {
    @property(Node) veil: Node | null = null;
    @property(Label) starsLine: Label | null = null;
    @property(Node) art: Node | null = null;
    @property(Node) noteCard: Node | null = null;
    @property(Label) note: Label | null = null;
    @property(Label) heading: Label | null = null;
    @property(Label) subheading: Label | null = null;
    @property(Node) fromBox: Node | null = null;
    @property(Node) toBox: Node | null = null;
    @property(Label) unlocksTitle: Label | null = null;
    @property(Label) unlocks: Label | null = null;
    @property(Label) materialsTitle: Label | null = null;
    @property(Node) materials: Node | null = null;
    @property(Node) costCard: Node | null = null;
    @property(Label) costAmount: Label | null = null;
    @property(Node) buttonBar: Node | null = null;
}
