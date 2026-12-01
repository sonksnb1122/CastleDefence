import { _decorator, Node, Label, Sprite } from 'cc';
import { PopupView } from './PopupView';
const { ccclass, property } = _decorator;

/**
 * prefabs/popups/TechInfo: technology window (tap a node of the research tree), filled by views/TechInfoWindow.ts.
 * Top: status badge, "where" line, level badge. Left: progression (segment copies in progress), requirements card
 * (reqRow copies: Name, State, Tick), lock reason (block), cost. Right: effect card (icon, name, sub, values
 * Value0..2 with Value / Caption, note) and the details card (detailsHead / detailsBody moved into a scroll list).
 */
@ccclass('TechInfoView')
export class TechInfoView extends PopupView {
    @property(Node) veil: Node | null = null;
    @property(Node) statusBadge: Node | null = null;
    @property(Label) statusText: Label | null = null;
    @property(Node) levelBadge: Node | null = null;
    @property(Label) levelText: Label | null = null;
    @property(Label) where: Label | null = null;
    @property(Label) progressTitle: Label | null = null;
    @property(Label) progressText: Label | null = null;
    @property(Node) progress: Node | null = null;
    @property(Node) segment: Node | null = null;
    @property(Label) progressNote: Label | null = null;
    @property(Label) reqTitle: Label | null = null;
    @property(Node) requirements: Node | null = null;
    @property(Node) reqRow: Node | null = null;
    @property(Label) block: Label | null = null;
    @property(Node) cost: Node | null = null;
    @property(Label) effectTitle: Label | null = null;
    @property(Node) effectCard: Node | null = null;
    @property(Node) iconFrame: Node | null = null;
    @property(Sprite) icon: Sprite | null = null;
    @property(Label) effectName: Label | null = null;
    @property(Label) effectSub: Label | null = null;
    @property(Node) values: Node | null = null;
    @property(Label) effectNote: Label | null = null;
    @property(Label) detailsTitle: Label | null = null;
    @property(Node) detailsArea: Node | null = null;
    @property(Label) detailsHead: Label | null = null;
    @property(Label) detailsBody: Label | null = null;
    @property(Node) buttonBar: Node | null = null;
}
