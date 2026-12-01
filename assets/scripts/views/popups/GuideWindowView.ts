import { _decorator, Node, Label } from 'cc';
import { PopupView } from './PopupView';
const { ccclass, property } = _decorator;

/**
 * prefabs/popups/GuideWindow: the Guide (views/Guide.ts GuideOverlay). Overall progress (label, text, bar with a
 * left-anchored "Fill"), listArea (scroll list made in code) and the inactive templates node: StageHead (Arrow,
 * Title, Note, Count/Bg + Label), Card (Bg, y = top edge), GoalRow (Check/Tick, Title, Detail, Stars/Label, Dot,
 * Divider) and Tooltip (Border, Fill, Label). buttonBar: Close.
 */
@ccclass('GuideWindowView')
export class GuideWindowView extends PopupView {
    @property(Label) progressLabel: Label | null = null;
    @property(Label) progressText: Label | null = null;
    @property(Node) progressBar: Node | null = null;
    @property(Node) listArea: Node | null = null;
    @property(Node) templates: Node | null = null;
    @property(Node) buttonBar: Node | null = null;
}
