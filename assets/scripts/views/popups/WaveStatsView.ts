import { _decorator, Node, Label } from 'cc';
import { PopupView } from './PopupView';
const { ccclass, property } = _decorator;

/**
 * prefabs/popups/WaveStats: "Wave N cleared!" window (views/WaveStatsWindow.ts).
 * summaryHead / towersHead / effectsHead: section titles (Icon, Title, Line). rewards: Battle Summary card (Bg);
 * info: production (prodLabel, prodCost holder), savedText, statLine (Time, Kills, Damage: Icon + Label).
 * towersCard (Bg, y = top edge) with towerHeads; effectsCard (Bg, y = top edge) with EffectHeads; scrollArea:
 * the scroll list of the whole content (made in code). EffectRow also has Rank (Bg, Label) and Bar (Fill). Templates (inactive): RewardRow (Label, Icon,
 * Amount), TowerRow (Shade, Icon, Name, Count, Damage, Share, Shots, Hit), EffectRow (Shade, Name, Icon, Triggered,
 * Resisted, Damage, Share). note: footnote; buttonBar: Close.
 */
@ccclass('WaveStatsView')
export class WaveStatsView extends PopupView {
    @property(Node) veil: Node | null = null;
    @property(Node) summaryHead: Node | null = null;
    @property(Node) rewards: Node | null = null;
    @property(Node) info: Node | null = null;
    @property(Label) prodLabel: Label | null = null;
    @property(Node) prodCost: Node | null = null;
    @property(Label) savedText: Label | null = null;
    @property(Node) statLine: Node | null = null;
    @property(Node) towersHead: Node | null = null;
    @property(Node) towersCard: Node | null = null;
    @property(Node) towerHeads: Node | null = null;
    @property(Node) effectsHead: Node | null = null;
    @property(Node) effectsCard: Node | null = null;
    /** The whole content scrolls: code moves the sections into a ScrollList made here. */
    @property(Node) scrollArea: Node | null = null;
    @property(Node) templates: Node | null = null;
    /** Inactive: one sprite per tower id (+ skill), the pictures of the table rows. */
    @property(Node) towerIcons: Node | null = null;
    @property(Label) note: Label | null = null;
    @property(Node) buttonBar: Node | null = null;
}
