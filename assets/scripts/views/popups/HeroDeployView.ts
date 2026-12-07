import { _decorator, Node, Label } from 'cc';
import { PopupView } from './PopupView';
const { ccclass, property } = _decorator;

/**
 * prefabs/popups/HeroDeploy: deploy a 6-star hero in a tower / building (views/HeroDeploy.ts). subtitle, listArea
 * (scroll list made in code), empty (no 6-star hero), templates/HeroRow (Bg, HereFrame, Art, Name, Stars, Where,
 * ActiveTitle, Active, OtherTitle, Other, Equipment, ButtonSlot), buttonBar (Close).
 */
@ccclass('HeroDeployView')
export class HeroDeployView extends PopupView {
    @property(Node) veil: Node | null = null;
    @property(Label) subtitle: Label | null = null;
    @property(Node) listArea: Node | null = null;
    @property(Label) empty: Label | null = null;
    @property(Node) templates: Node | null = null;
    @property(Node) buttonBar: Node | null = null;
}
