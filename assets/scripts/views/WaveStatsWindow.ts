import { Node, Label, Sprite, SpriteFrame, BlockInputEvents, instantiate } from 'cc';
import { L } from '../core/Loc';
import { Cost } from '../core/GameTypes';
import { WaveStats } from '../combat/WaveStats';
import { PrefabUi } from './common/PrefabUi';
import { templateButton } from './common/ButtonTemplate';
import { ScrollList, hex, resIcon } from './common/UIKit';
import { WaveStatsView } from './popups/WaveStatsView';

/** Tower order of the tables. */
const ORDER = ['crossbow', 'crystal', 'catapult', 'halo', 'ballista', 'skill', 'other'];
/** Resource order of the production line. */
const RESOURCES = ['food', 'material', 'gold', 'core', 'crystal'];
const DIM = '#9aa0b8';
/** Top 3 damage sources: gold, silver, bronze. */
const RANK_COLORS = ['#f2c14e', '#cfd6e6', '#d98a4e'];
/** Share bar color of each tower type. */
const BAR_COLORS: { [id: string]: string } = { crossbow: '#e8b64c', crystal: '#62c8f5', catapult: '#e0874a', halo: '#f0e68c', ballista: '#b07ae0', skill: '#e070c8' };
/** Resisted share above which the Resisted cell is red. */
const RESIST_WARN = 0.3;

/** 1234 -> "1,234", 12345 -> "12.3K", 1234567 -> "1.23M". */
export function fmtNumber(n: number): string {
    n = Math.round(n);
    const a = Math.abs(n);
    if (a < 10000) return n.toLocaleString('en-US');
    if (a < 1e6) return (n / 1e3).toFixed(1) + 'K';
    if (a < 1e9) return (n / 1e6).toFixed(a < 1e8 ? 2 : 1) + 'M';
    return (n / 1e9).toFixed(2) + 'B';
}

const pct = (part: number, whole: number) => whole > 0 ? (part / whole * 100).toFixed(1) + '%' : '-';

/** Rough width of a bold label (the layouts below place items one after another). */
const textW = (s: string, size: number) => s.length * size * 0.56;

/** Small picture of a tower type (prefab node TowerIcons: sprites/ui/tower_icon_<id>, skill = skill book). */
function towerIcon(v: WaveStatsView, id: string): SpriteFrame | null {
    const n = v.towerIcons ? v.towerIcons.getChildByName(id) : null;
    const s = n ? n.getComponent(Sprite) : null;
    return s ? s.spriteFrame : null;
}

function setIcon(n: Node | null, frame: SpriteFrame | null) {
    if (!n) return;
    const s = n.getComponent(Sprite);
    if (s) s.spriteFrame = frame;
    n.active = !!frame;
}

function set(parent: Node, name: string, s: string, color?: string, size?: number) {
    const l = PrefabUi.child(parent, name, Label);
    if (!l) return null;
    l.string = s;
    if (color) l.color = hex(color);
    if (size) l.fontSize = size;
    return l;
}

/** Smaller font when a text is wider than `room` px. */
function fit(l: Label | null, room: number, min: number, ratio = 0.56) {
    if (!l) return;
    const w = l.string.length * l.fontSize * ratio;
    if (w > room) l.fontSize = Math.max(min, Math.floor(l.fontSize * room / w));
}

/**
 * "Wave N cleared!" window (prefabs/popups/WaveStats): Battle Summary (rewards of the wave), production, autosave,
 * time / kills / damage dealt, the Towers table (damage per tower type, shots that hit) and the Effects table
 * (effects triggered and the damage of each effect; it scrolls when the list is long).
 */
export function waveStatsWindow(parent: Node, title: string, rewards: Array<{ label: string; cost: Cost }>, production: Cost | null, st: WaveStats): WaveStatsView {
    const v = PrefabUi.view('popups/WaveStats', parent, WaveStatsView);
    v.setTitle(title);
    if (v.backing) v.backing.addComponent(BlockInputEvents);
    if (v.buttonBar) templateButton(v.buttonBar, L('STR_CLOSE'), { width: 170, onClick: () => v.close() });
    const tpl = v.templates!;
    const head = (n: Node | null, id: string) => { if (n) set(n, 'Title', L(id).toUpperCase()); };
    head(v.summaryHead, 'STR_WS_SUMMARY');
    head(v.towersHead, 'STR_TOWERS');
    head(v.effectsHead, 'STR_EFFECTS');
    if (v.note) v.note.string = L('STR_STATS_NOTE');

    // Battle Summary: one row per reward, centred in the card.
    if (v.rewards) {
        const rowT = tpl.getChildByName('RewardRow')!;
        const gap = 26, y0 = (rewards.length - 1) * gap / 2;
        rewards.forEach((r, i) => {
            const row = instantiate(rowT);
            v.rewards!.addChild(row);
            row.active = true;
            row.setPosition(0, y0 - i * gap, 0);
            const key = RESOURCES.find(k => !!r.cost[k]) || 'gold';
            const icon = row.getChildByName('Icon');
            const ix = icon ? icon.position.x : 0;
            if (icon) icon.destroy();
            resIcon(row, key, 24, ix, 0);
            set(row, 'Amount', Math.round(r.cost[key] || 0).toLocaleString('en-US'));
            fit(set(row, 'Label', r.label), ix + PrefabUi.size(row).width / 2 - 18, 11);
        });
    }

    // Production: icon + amount of each resource, after the label.
    if (v.prodLabel && v.prodCost) {
        const keys = production ? RESOURCES.filter(k => (production as any)[k]) : [];
        v.prodLabel.string = keys.length ? L('STR_PRODUCTION') : L('STR_PRODUCTION_NONE');
        const amountT = tpl.getChildByName('RewardRow')!.getChildByName('Amount')!;
        v.prodCost.setPosition(v.prodLabel.node.position.x + textW(v.prodLabel.string, v.prodLabel.fontSize) + 14, v.prodCost.position.y, 0);
        let x = 0;
        for (const k of keys) {
            resIcon(v.prodCost, k, 22, x + 11, 0);
            const n = instantiate(amountT);
            v.prodCost.addChild(n);
            n.setPosition(x + 25, 0, 0);
            const l = n.getComponent(Label)!;
            l.string = String(Math.round((production as any)[k]));
            l.fontSize = 16;
            x += 25 + textW(l.string, 16) + 16;
        }
    }
    if (v.savedText) v.savedText.string = L('STR_AUTOSAVED');
    if (v.statLine) {
        const items: Array<[string, string]> = [
            ['Time', L('STR_WS_TIME', { t: Math.round(st.time) })],
            ['Kills', L('STR_WS_KILLS', { k: st.kills })],
            ['Damage', L('STR_WS_DAMAGE', { d: fmtNumber(st.totalDamage) })],
        ];
        const room = PrefabUi.size(v.statLine).width;
        // One font size for the three items, smaller only when they do not fit side by side.
        const need = items.reduce((a, [, s]) => a + textW(s, 15), 0);
        const size = Math.max(11, Math.min(15, Math.floor(15 * (room - 22 * 3 - 12) / need)));
        const widths = items.map(([, s]) => 22 + textW(s, size));
        const spare = Math.max(0, (room - widths.reduce((a, b) => a + b, 0)) / 2);
        let x = -room / 2;
        items.forEach(([n, s], i) => {
            const it = v.statLine!.getChildByName(n);
            if (!it) return;
            it.setPosition(x, 0, 0);
            set(it, 'Label', s, undefined, size);
            x += widths[i] + spare;
        });
    }

    // Towers table: the card grows with the rows.
    const total = st.totalDamage;
    const towers = st.towerList(ORDER);
    let bottom = 0;
    if (v.towersCard && v.towerHeads) {
        const card = v.towersCard;
        const heads: Array<[string, string]> = [['Count', 'STR_COL_COUNT'], ['Damage', 'STR_COL_DAMAGE'], ['Share', 'STR_COL_SHARE'], ['Shots', 'STR_COL_SHOTS'], ['Hit', 'STR_COL_HIT_RATE']];
        for (const [n, id] of heads) {
            const c = v.towerHeads.getChildByName(n);
            if (!c) continue;
            const l = set(c, 'Label', L(id).toUpperCase());
            const icon = c.getChildByName('Icon');
            if (l && icon) icon.setPosition(l.node.position.x - l.string.length * l.fontSize * 0.33 - 14, 0, 0);
        }
        set(v.towerHeads, 'Tower', L('STR_COL_TOWER').toUpperCase());
        const rowT = tpl.getChildByName('TowerRow')!;
        const rh = PrefabUi.size(rowT).height, top = 30;
        towers.forEach((t, i) => {
            const row = instantiate(rowT);
            card.addChild(row);
            row.active = true;
            row.setPosition(0, -top - rh / 2 - i * rh, 0);
            const sh = row.getChildByName('Shade');
            if (sh) sh.active = i % 2 === 0;
            setIcon(row.getChildByName('Icon'), towerIcon(v, t.id));
            const dash = (s: string, color?: string) => s === '-' ? DIM : color;
            const count = t.towers > 0 ? String(t.towers) : '-';
            const shots = t.shots > 0 ? fmtNumber(t.shots) : '-';
            const hit = t.shots > 0 ? pct(t.hits, t.shots) : '-';
            fit(set(row, 'Name', t.name), 190, 11);
            set(row, 'Count', count, dash(count));
            set(row, 'Damage', fmtNumber(t.damage));
            set(row, 'Share', pct(t.damage, total));
            set(row, 'Shots', shots, dash(shots));
            set(row, 'Hit', hit, dash(hit, '#8ff07e'));
        });
        const h = top + Math.max(1, towers.length) * rh + 6;
        const bg = card.getChildByName('Bg');
        if (bg) { PrefabUi.setSize(bg, PrefabUi.size(bg).width, h); bg.setPosition(0, -h / 2, 0); }
        bottom = card.position.y - h;
    }

    // Effects section: under the Towers card, every row shown (the whole window scrolls).
    let end = bottom;
    if (v.effectsCard && v.effectsHead) {
        const card = v.effectsCard;
        v.effectsHead.setPosition(0, bottom - 18, 0);
        card.setPosition(0, bottom - 34, 0);
        const hh = card.getChildByName('EffectHeads');
        if (hh) {
            set(hh, 'Name', L('STR_COL_EFFECT').toUpperCase());
            set(hh, 'Tower', L('STR_COL_TOWER').toUpperCase());
            set(hh, 'Triggered', L('STR_COL_TRIGGERED').toUpperCase());
            set(hh, 'Resisted', L('STR_COL_RESISTED').toUpperCase());
            set(hh, 'Damage', L('STR_COL_DAMAGE').toUpperCase());
            set(hh, 'Share', L('STR_COL_SHARE').toUpperCase());
            for (const c of hh.children) { const l = c.getComponent(Label); if (l && c.name !== 'Name') fit(l, 92, 10, 0.68); }
        }
        const effects = st.effectList(ORDER);
        const rowT = tpl.getChildByName('EffectRow')!;
        const rh = PrefabUi.size(rowT).height, top = 30;
        // Top 3: the biggest damage sources (mark bonus rows are part of the normal hits: not ranked).
        const ranked = effects.filter(e => e.dealsDamage && !e.partOfHit && e.damage > 0).sort((a, b) => b.damage - a.damage).slice(0, 3);
        const maxShare = effects.reduce((m, e) => e.dealsDamage ? Math.max(m, e.damage) : m, 0);
        effects.forEach((e, r) => {
            const row = instantiate(rowT);
            card.addChild(row);
            row.active = true;
            row.setPosition(0, -top - rh / 2 - r * rh, 0);
            const rank = ranked.indexOf(e);
            const sh = row.getChildByName('Shade');
            if (sh) {
                sh.active = rank >= 0 || r % 2 === 0;
                if (rank >= 0) { const sp = sh.getComponent(Sprite); if (sp) sp.color = hex(RANK_COLORS[rank], 70); }
            }
            const badge = row.getChildByName('Rank');
            if (badge) {
                badge.active = rank >= 0;
                if (rank >= 0) {
                    const bg = badge.getChildByName('Bg'); const sp = bg ? bg.getComponent(Sprite) : null;
                    if (sp) sp.color = hex(RANK_COLORS[rank]);
                    set(badge, 'Label', String(rank + 1));
                }
            }
            setIcon(row.getChildByName('Icon'), towerIcon(v, e.towerId));
            const trig = e.triggers > 0 ? fmtNumber(e.triggers) : '-';
            const dmg = e.dealsDamage ? fmtNumber(e.damage) : '-';
            const share = !e.dealsDamage ? '-' : e.partOfHit ? '(' + pct(e.damage, total) + ')' : pct(e.damage, total);
            fit(set(row, 'Name', e.name), 300, 11);
            set(row, 'Triggered', trig, trig === '-' ? DIM : undefined);
            // Resisted: count and share of the tries (red when more than 30% are resisted).
            if (e.resisted > 0) {
                const tries = Math.max(0, e.triggers) + e.resisted;
                const rate = e.resisted / tries;
                set(row, 'Resisted', fmtNumber(e.resisted) + ' (' + Math.round(rate * 100) + '%)', rate > RESIST_WARN ? '#ff6b6b' : '#ffd0a0');
            } else set(row, 'Resisted', '-', DIM);
            set(row, 'Damage', dmg, dmg === '-' ? DIM : undefined);
            set(row, 'Share', share, share === '-' ? DIM : e.partOfHit ? '#c9b98a' : undefined);
            // Share bar: compared with the biggest source, in the color of the tower.
            const bar = row.getChildByName('Bar');
            if (bar) {
                bar.active = e.dealsDamage && e.damage > 0;
                const fill = bar.getChildByName('Fill');
                if (fill && bar.active) {
                    const bw = PrefabUi.size(bar).width;
                    PrefabUi.setSize(fill, Math.max(2, bw * e.damage / Math.max(1, maxShare)), PrefabUi.size(fill).height);
                    const sp = fill.getComponent(Sprite);
                    if (sp) sp.color = hex(BAR_COLORS[e.towerId] || '#a0a6b8', e.partOfHit ? 110 : 255);
                }
            }
        });
        if (!effects.length) {
            const row = instantiate(rowT);
            card.addChild(row);
            row.active = true;
            row.setPosition(0, -top - rh / 2, 0);
            for (const c of row.children) c.active = c.name === 'Name';
            set(row, 'Name', L('STR_NONE'), DIM);
        }
        const h = top + Math.max(1, effects.length) * rh + 8;
        const bg = card.getChildByName('Bg');
        if (bg) { PrefabUi.setSize(bg, PrefabUi.size(bg).width, h); bg.setPosition(0, -h / 2, 0); }
        end = card.position.y - h;
    }

    // The whole content scrolls: the sections go into one list, at the same place.
    if (v.scrollArea) {
        const size = PrefabUi.size(v.scrollArea);
        const list = new ScrollList(v.scrollArea, 0, 0, size.width, size.height, false);
        const top = v.scrollArea.position.y + size.height / 2 - 3;
        for (const n of [v.summaryHead, v.rewards, v.info, v.towersHead, v.towersCard, v.effectsHead, v.effectsCard]) {
            if (!n) continue;
            const p = n.position;
            list.content.addChild(n);   // addChild moves the node out of its old parent
            n.setPosition(p.x, p.y - top, 0);
        }
        list.setContentHeight(top - end + 6);
    }
    return v;
}
