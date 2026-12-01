import { Node, Label, Sprite, SpriteFrame, UITransform, instantiate, BlockInputEvents } from 'cc';
import { Cost } from '../core/GameTypes';
import { G } from '../core/Globals';
import { L } from '../core/Loc';
import { TowerInfoView } from './popups/TowerInfoView';
import { PrefabUi } from './common/PrefabUi';
import { templateButton } from './common/ButtonTemplate';
import { ScrollList, costRow, hex, sprite } from './common/UIKit';

/** A stat tile: icon key (child of the prefab "Icons" node), name and value. */
export interface InfoStat { icon: string; name: string; value: string; color?: string; }
/** A row of the effect list: colored tag, name, chance (right side) and text lines. */
export interface InfoRow { tag?: string; tagColor?: string; name: string; chance?: string; chanceColor?: string; lines: string[]; dim?: boolean; }
/** Small colored label under the subtitle. */
export interface InfoTag { text: string; color: string; }

export interface TowerInfoData {
    title: string;
    level: number;
    maxLevel: number;
    /** Picture: layers placed from the bottom center (base, then the weapon), w x h = whole picture. */
    picture: { w: number; h: number; layers: { frame: SpriteFrame | null; x: number; y: number; w: number; h: number }[] };
    subtitle: string;
    tags: InfoTag[];
    /** Line under the tags (target mode). */
    mode?: string;
    description: string;
    stats: InfoStat[];
    /** Title of the right list (default "SPECIAL EFFECTS"). */
    rowsTitle?: string;
    rows: InfoRow[];
    /** Small note at the end of the list. */
    note?: string;
    /** Box at the bottom left (Halo Spire bonus): title, [name, value] pairs. */
    bonus?: { title: string; rows: [string, string][] };
    /** Upgrade cost, null at max level. */
    cost: Cost | null;
}

const TAG_H = 24;
/** Space between the text of a card and its frame. */
const PAD = 18;

/** Width of a tag for its text (no layout pass in the tests: estimated from the length). */
function tagWidth(s: string, size: number): number { return Math.round(s.length * size * 0.62) + 20; }

/** Sets the size of a sliced "Bg" child (its node is scaled, its size is in source pixels). */
function sizeBg(bg: Node | null, w: number, h: number) {
    if (!bg) return;
    const k = bg.scale.x || 1;
    PrefabUi.setSize(bg, w / k, h / k);
}

/**
 * Tower window (prefabs/popups/TowerInfo): portrait, tags, description on the left, stat tiles and an effect list on
 * the right, the Halo Spire bonus and the upgrade cost at the bottom left. A tap on the veil or Close closes it.
 */
export function towerInfoPopup(parent: Node, d: TowerInfoData): TowerInfoView {
    const v = PrefabUi.view('popups/TowerInfo', parent, TowerInfoView);
    const size = PrefabUi.size(v.node);
    const W = Math.min(size.width, G.main.W - 20), H = Math.min(size.height, G.main.H - 20);
    if (W !== size.width || H !== size.height) v.resize(W, H);
    v.setTitle(d.title);
    if (v.backing) v.backing.addComponent(BlockInputEvents);
    if (v.veil) v.veil.on(Node.EventType.TOUCH_END, () => v.close(), v);

    // Level badge.
    const max = d.level >= d.maxLevel;
    if (v.levelText) v.levelText.string = max ? L('STR_TI_MAX') : L('STR_TI_LEVEL', { lv: d.level, max: d.maxLevel });
    const badge = v.levelBadge ? v.levelBadge.getComponent(Sprite) : null;
    if (badge) badge.color = hex(max ? '#8fe07e' : '#9fc3d6');

    // Portrait: the tower picture (base + weapon) scaled to fit inside the frame.
    if (v.icon) {
        v.icon.spriteFrame = null;
        const ps = v.portrait ? PrefabUi.size(v.portrait) : { width: 96, height: 108 };
        const pw = ps.width - 26, ph = ps.height - 26;
        const k = Math.min(pw / d.picture.w, ph / d.picture.h);
        const host = v.icon.node;
        PrefabUi.setSize(host, d.picture.w * k, d.picture.h * k);
        for (const ly of d.picture.layers) {
            if (!ly.frame) continue;
            sprite(host, ly.frame, ly.w * k, ly.h * k, ly.x * k, -d.picture.h * k / 2 + ly.y * k);
        }
    }
    if (v.subtitle) v.subtitle.string = d.subtitle;
    if (v.mode) { v.mode.string = d.mode || ''; v.mode.node.active = !!d.mode; }

    // Tags: copies of the template, side by side.
    if (v.tags && v.tagTemplate) {
        v.tagTemplate.active = false;
        // Side by side; a tag that does not fit goes on the next row (the lines under them move down).
        const room = PrefabUi.size(v.tags).width;
        let x = 0, y = 0;
        for (const t of d.tags) {
            const n = instantiate(v.tagTemplate);
            v.tags.addChild(n);
            n.active = true;
            const l = PrefabUi.child(n, 'Label', Label);
            const tw = tagWidth(t.text, l ? l.fontSize : 13);
            PrefabUi.setSize(n, tw, TAG_H);
            sizeBg(n.getChildByName('Bg'), tw, TAG_H);
            const bg = PrefabUi.child(n, 'Bg', Sprite);
            if (bg) bg.color = hex(t.color);
            if (l) l.string = t.text;
            if (x > 0 && x + tw > room) { x = 0; y -= TAG_H + 4; }
            n.setPosition(x + tw / 2, y, 0);
            x += tw + 6;
        }
        for (const l of [v.mode, v.description]) if (l && y < 0) l.node.setPosition(l.node.position.x, l.node.position.y + y, 0);
    }

    // Halo Spire bonus.
    if (v.bonus) {
        v.bonus.active = !!d.bonus && d.bonus.rows.length > 0;
        if (d.bonus) {
            if (v.bonusTitle) v.bonusTitle.string = d.bonus.title;
            if (v.bonusNames) v.bonusNames.string = d.bonus.rows.map(r => r[0]).join('\n');
            if (v.bonusValues) v.bonusValues.string = d.bonus.rows.map(r => r[1]).join('\n');
        }
    }

    // Cost / max level.
    if (v.cost) {
        if (d.cost) costRow(v.cost, d.cost, 0, 0, { label: L('STR_UPGRADE_COST'), size: 24, fontSize: 16, bold: true });
        else {
            const n = new Node('MaxLevel');
            v.cost.addChild(n);
            n.addComponent(UITransform).setAnchorPoint(0, 0.5);
            const l = n.addComponent(Label);
            l.string = L('STR_MAX_LEVEL'); l.fontSize = 17; l.lineHeight = 21; l.isBold = true; l.color = hex('#8fe07e');
        }
    }

    // Description: scrolls when it is longer than the room above the bonus box / cost line.
    if (v.description) {
        const desc = v.description;
        desc.string = d.description;
        const top = desc.node.position.y;
        const bottom = (v.bonus && v.bonus.active ? v.bonus.position.y + PrefabUi.size(v.bonus).height / 2 : (v.cost ? v.cost.position.y + 18 : -H / 2 + 80)) + 8;
        const room = top - bottom;
        const th = PrefabUi.labelHeight(desc);
        if (th > room) {
            const dw = PrefabUi.size(desc.node).width;
            const list = new ScrollList(desc.node.parent!, desc.node.position.x + dw / 2, top - room / 2, dw + 12, room, false);
            list.content.addChild(desc.node);
            desc.node.setPosition(-dw / 2, -2, 0);
            list.setContentHeight(th + 6);
        }
    }

    // Stat tiles.
    const icons = v.icons;
    const iconOf = (k: string): SpriteFrame | null => {
        const n = icons ? icons.getChildByName(k) : null;
        const s = n ? n.getComponent(Sprite) : null;
        return s ? s.spriteFrame : null;
    };
    if (v.stats) {
        v.stats.children.forEach((tile, i) => {
            const s = d.stats[i];
            tile.active = !!s;
            if (!s) return;
            const ic = PrefabUi.child(tile, 'Icon', Sprite);
            if (ic) ic.spriteFrame = iconOf(s.icon);
            const name = PrefabUi.child(tile, 'Name', Label), value = PrefabUi.child(tile, 'Value', Label);
            if (name) {
                name.string = s.name;
                const room = PrefabUi.size(tile).width - (name.node.position.x + PrefabUi.size(tile).width / 2) - 4;
                const fit = Math.floor(room / (s.name.length * 0.56));
                if (fit < name.fontSize) { name.fontSize = Math.max(10, fit); name.lineHeight = name.fontSize + 3; }
            }
            if (value) {
                value.string = s.value;
                value.color = hex(s.color || '#f4efe6');
                // Long values (words) use a smaller font so they stay inside the tile.
                const room = PrefabUi.size(tile).width - (value.node.position.x + PrefabUi.size(tile).width / 2) - 6;
                const fit = Math.floor(room / (s.value.length * 0.6));
                if (fit < value.fontSize) { value.fontSize = Math.max(14, fit); value.lineHeight = value.fontSize + 4; }
            }
        });
    }
    if (v.statsTitle) v.statsTitle.string = L('STR_TI_STATS');
    if (v.effectsTitle) v.effectsTitle.string = d.rowsTitle || L('STR_TI_EFFECTS');

    // Effect rows in a scroll list.
    if (v.effectsArea && v.effectRow) {
        const tpl = v.effectRow;
        tpl.active = false;
        const area = PrefabUi.size(v.effectsArea);
        const list = new ScrollList(v.effectsArea, 0, 0, area.width, area.height, false);
        const rw = PrefabUi.size(tpl).width;
        let y = 0;
        const rows = d.rows.length ? d.rows : [{ name: L('STR_TI_NO_EFFECTS'), lines: [] } as InfoRow];
        for (const r of rows) {
            const n = instantiate(tpl);
            list.content.addChild(n);
            n.active = true;
            const tag = n.getChildByName('Tag');
            const name = PrefabUi.child(n, 'Name', Label);
            if (tag) {
                tag.active = !!r.tag;
                if (r.tag) {
                    const tl = PrefabUi.child(tag, 'Label', Label);
                    const tw = tagWidth(r.tag, tl ? tl.fontSize : 12);
                    PrefabUi.setSize(tag, tw, 22);
                    sizeBg(tag.getChildByName('Bg'), tw, 22);
                    const bg = PrefabUi.child(tag, 'Bg', Sprite);
                    if (bg) bg.color = hex(r.dim ? '#6b6680' : (r.tagColor || '#4a6fa5'));
                    if (tl) tl.string = r.tag;
                    tag.setPosition(-rw / 2 + PAD + tw / 2, tag.position.y, 0);
                    if (name) name.node.setPosition(-rw / 2 + PAD + tw + 8, name.node.position.y, 0);
                } else if (name) name.node.setPosition(-rw / 2 + PAD, name.node.position.y, 0);
            }
            if (name) { name.string = r.name; name.color = hex(r.dim ? '#c4c0d4' : '#ffffff'); }
            const chance = PrefabUi.child(n, 'Chance', Label);
            if (chance) { chance.string = r.chance || ''; chance.color = hex(r.chanceColor || '#f2c14e'); }
            const body = PrefabUi.child(n, 'Body', Label);
            // Header (tag + name) is 50 px from the top edge; the text starts at its prefab place, PAD under it.
            let h = 50;
            if (body) {
                body.string = r.lines.join('\n');
                body.node.active = r.lines.length > 0;
                if (r.lines.length) h = (35 - body.node.position.y) + PrefabUi.labelHeight(body) + PAD;
            }
            // Row from the top: its children are placed from the top edge of a 70 px row.
            const top0 = 35;
            PrefabUi.setSize(n, rw, h);
            sizeBg(n.getChildByName('Bg'), rw, h);
            const bgNode = n.getChildByName('Bg');
            if (bgNode) bgNode.setPosition(0, top0 - h / 2, 0);
            n.setPosition(0, -y - top0 - 2, 0);
            y += h + 8;
        }
        if (d.note) {
            const n = new Node('Note');
            list.content.addChild(n);
            const ui = n.addComponent(UITransform);
            ui.setAnchorPoint(0, 1);
            ui.setContentSize(rw - 16, 20);
            const l = n.addComponent(Label);
            l.string = d.note; l.fontSize = 13; l.lineHeight = 18; l.isBold = true; l.color = hex('#b8b4c8');
            l.overflow = Label.Overflow.RESIZE_HEIGHT; l.enableWrapText = true;
            l.horizontalAlign = Label.HorizontalAlign.LEFT;
            n.setPosition(-rw / 2 + 8, -y - 2, 0);
            y += PrefabUi.labelHeight(l) + 8;
        }
        list.setContentHeight(y + 4);
    }

    if (v.buttonBar) templateButton(v.buttonBar, L('STR_CLOSE'), { width: 160, onClick: () => v.close() });
    return v;
}

