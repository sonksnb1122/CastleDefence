import { _decorator, Node, Label } from 'cc';
import { PopupView } from './PopupView';
const { ccclass, property } = _decorator;

/**
 * prefabs/popups/SharpEye: Sharp Eye window (views/SharpEye.ts). Status badge, role, wave title, summary card
 * (Cell0..4: Caption, Value), roster title, sort tags (Sort0..3: Bg, Label), rosterArea (scroll list made in code)
 * and the inactive templates: EnemyCard (y = top edge: Bg, IconFrame/Icon, Name, Sub, Hp, Gold, Tag, Arrow,
 * Details/Line + Stat0..3) and Section (Head, Body). buttonBar: Close.
 */
@ccclass('SharpEyeView')
export class SharpEyeView extends PopupView {
    @property(Node) veil: Node | null = null;
    @property(Node) statusBadge: Node | null = null;
    @property(Label) statusText: Label | null = null;
    @property(Label) role: Label | null = null;
    @property(Label) waveTitle: Label | null = null;
    @property(Node) summary: Node | null = null;
    @property(Label) rosterTitle: Label | null = null;
    @property(Node) sort: Node | null = null;
    @property(Node) rosterArea: Node | null = null;
    @property(Node) templates: Node | null = null;
    @property(Node) buttonBar: Node | null = null;
}
