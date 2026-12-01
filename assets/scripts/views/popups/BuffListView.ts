import { _decorator, Node, Label } from 'cc';
import { PopupView } from './PopupView';
const { ccclass, property } = _decorator;

/**
 * prefabs/popups/BuffList: every active buff (views/BuffListWindow.ts). Count badge, role line, column heads
 * (heads: Name, Research, Heroes, Total), listArea (scroll list made in code) and the inactive templates GroupHead
 * (Title, Count), Card (Bg, y = top edge) and BuffRow (Name, Research, Heroes, Total, Divider). buttonBar: Close.
 */
@ccclass('BuffListView')
export class BuffListView extends PopupView {
    @property(Node) veil: Node | null = null;
    @property(Node) countBadge: Node | null = null;
    @property(Label) countText: Label | null = null;
    @property(Label) role: Label | null = null;
    @property(Node) heads: Node | null = null;
    @property(Node) listArea: Node | null = null;
    @property(Node) templates: Node | null = null;
    @property(Node) buttonBar: Node | null = null;
}
