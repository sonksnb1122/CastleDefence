import { _decorator, Node, Label } from 'cc';
import { PopupView } from './PopupView';
const { ccclass, property } = _decorator;

/**
 * prefabs/popups/GemStorage: Gemstone Storage (views/GemStorageWindow.ts). filters (FilterRow / GroupHeader copies);
 * sortBar (button made in code), countLabel; grid (scroll list of Cell copies), emptyHint; detail: headerBg,
 * gemName, gemType, gemBox (Bg / Icon / Frame), rarity, description, attrTitle, attrs (AttrRow copies), socketTitle,
 * sockets (SocketIcon copies), quantityIcon, quantity, actionBar (Use made in code).
 */
@ccclass('GemStorageView')
export class GemStorageView extends PopupView {
    @property(Node) veil: Node | null = null;
    @property(Node) filters: Node | null = null;
    @property(Node) sortBar: Node | null = null;
    @property(Label) countLabel: Label | null = null;
    @property(Node) grid: Node | null = null;
    @property(Label) emptyHint: Label | null = null;
    @property(Node) detail: Node | null = null;
    @property(Node) headerBg: Node | null = null;
    @property(Label) gemName: Label | null = null;
    @property(Label) gemType: Label | null = null;
    @property(Node) gemBox: Node | null = null;
    @property(Label) rarity: Label | null = null;
    @property(Label) description: Label | null = null;
    @property(Label) attrTitle: Label | null = null;
    @property(Node) attrs: Node | null = null;
    @property(Label) socketTitle: Label | null = null;
    @property(Node) sockets: Node | null = null;
    @property(Node) quantityIcon: Node | null = null;
    @property(Label) quantity: Label | null = null;
    @property(Node) actionBar: Node | null = null;
    @property(Node) templates: Node | null = null;
    @property(Node) buttonBar: Node | null = null;
}
