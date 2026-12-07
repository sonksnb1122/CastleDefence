import { Node, Label, Sprite, SpriteFrame, BlockInputEvents, instantiate, isValid } from 'cc';
import { L } from '../core/Loc';
import { Cost } from '../core/GameTypes';
import { WaveStats, EffectStat } from '../combat/WaveStats';
import { ConfigMgr } from '../core/ConfigMgr';
import { G } from '../core/Globals';
import { PrefabUi } from './common/PrefabUi';
import { templateButton } from './common/ButtonTemplate';
import { ScrollList, hex, resIcon, sprite } from './common/UIKit';
import { Assets } from '../core/Assets';
import { WaveStatsView } from './popups/WaveStatsView';

/** Tower order of the tables. */
const ORDER = ['crossbow', 'crystal', 'catapult', 'halo', 'ballista', 'skill', 'other'];
/** Resource order of the production line. */
const RESOURCES = ['food', 'material', 'gold', 'core', 'crystal', 'soul'];
const DIM = '#9aa0b8';
/** Top 3 damage sources: gold, silver, bronze. */
const RANK_COLORS = ['#f2c14e', '#cfd6e6', '#d98a4e'];
/** Share bar color of each tower type. */
const BAR_COLORS: { [id: string]: string } = { crossbow: '#e8b64c', crystal: '#62c8f5', catapult: '#e0874a', halo: '#f0e68c', ballista: '#b07ae0', skill: '#e070c8' };
/** Resisted share above which the Resisted cell is red. */
const RESIST_WARN = 0.3;
/** Text of the effect rows that deal no damage (they only count triggers). */
const DIM_ROW = '#b4bad2';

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

/** Tower groups the player closed in the Effects table (kept while the game runs). */
const collapsed: { [towerId: string]: boolean } = {};

/** Status of an "immune_" / "burst_" / "dot_" row -> the tower effect that applies it (its description). */
const STATUS_EFFECT: { [id: string]: string } = { stun: 'shockwave', bleed: 'bleeding_bolt', armor_break: 'armor_break', hunter_mark: 'hunters_mark', arcane_mark: 'arcane_vulnerability', slow: 'frost_explosion' };
/** Rows made by a hero passive -> the passive (its description). */
const PASSIVE_ROWS: { [key: string]: string } = { focus_takedown: 'p_open_season', arcane_storm: 'p_spell_weave', arcane_rupture: 'p_arcane_rupture', hemorrhage: 'p_hemorrhage', bitter_cold: 'p_bitter_cold' };
/** "amp_<x>_<tower>" rows (extra damage taken because of a status) -> the tower effect. */
const AMP_EFFECT: { [x: string]: string } = { hunter: 'hunters_mark', arcane: 'arcane_vulnerability', wound: 'bleeding_bolt' };

/** Config description of the effect, passive, skill or tower behind a row of the Effects table ('' when unknown). */
function rowDescription(e: EffectStat): string {
    const k = e.key;
    const d = (x: any) => (x && x.description) || '';
    if (k.indexOf('hit_') === 0) return d(ConfigMgr.towerDef(k.slice(4)));
    if (k.indexOf('skill_') === 0) return d(ConfigMgr.skillDef(k.slice(6)));
    if (k === 'halo_block') return d(ConfigMgr.towerDef('halo'));
    if (k === 'halo_overload') return d((ConfigMgr.research.techs as any[]).find(t => t.id === 'r_halo_overload'));
    if (PASSIVE_ROWS[k]) return d(ConfigMgr.passiveDef(PASSIVE_ROWS[k]));
    const amp = /^amp_([a-z]+)_/.exec(k);
    if (amp && AMP_EFFECT[amp[1]]) return d(ConfigMgr.towerEffectDef(AMP_EFFECT[amp[1]]));
    const st = /^(dot|immune|burst)_(.+)$/.exec(k);
    if (st) return d(ConfigMgr.towerEffectDef(STATUS_EFFECT[st[2]] || '')) || d(ConfigMgr.statusDef(st[2]));
    const id = k === 'hunter_full' ? 'hunters_mark' : k.replace(/_(hp|flat)$/, '');
    return d(ConfigMgr.towerEffectDef(id));
}

/** What the numbers of a row count. */
function rowNote(e: EffectStat): string {
    const k = e.key;
    if (k.indexOf('hit_') === 0) return L('STR_WST_NORMAL');
    if (e.partOfHit) return L('STR_WST_AMP');
    if (!e.dealsDamage) return L('STR_WST_STATUS');
    if (k.indexOf('dot_') === 0) return L('STR_WST_DOT');
    if (k.indexOf('immune_') === 0) return L('STR_WST_IMMUNE');
    if (k.indexOf('burst_') === 0 || k === 'hemorrhage' || k === 'arcane_rupture') return L('STR_WST_BURST');
    if (/_hp$/.test(k) || k === 'focus_takedown' || k === 'hunter_full' || k === 'arcane_storm') return L('STR_WST_HP');
    return L('STR_WST_DAMAGE');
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
        // Up to 5 rows (gold, Energy Cores, Crystals of Life, Soul Fragments, Raw Gemstones): tighter when > 3.
        const many = rewards.length > 3;
        const gap = many ? Math.min(26, 80 / rewards.length) : 26, y0 = (rewards.length - 1) * gap / 2;
        rewards.forEach((r, i) => {
            const row = instantiate(rowT);
            v.rewards!.addChild(row);
            row.active = true;
            row.setPosition(0, y0 - i * gap, 0);
            const key = RESOURCES.concat(['gem']).find(k => !!r.cost[k]) || 'gold';
            const icon = row.getChildByName('Icon');
            const ix = icon ? icon.position.x : 0;
            if (icon) icon.destroy();
            const isz = many ? 18 : 24;
            if (key === 'gem') {
                // Raw Gemstones: not a resource, the gem picture (building.json uiIcons gem_raw).
                const c = ConfigMgr.uiIcon('gem_raw');
                const f = c ? Assets.frames(c.path, c.size, c.size)[0] : null;
                if (f) { const sp = sprite(row, f, isz, isz, ix, 0); sp.color = hex('#e8a8ff'); }
            } else resIcon(row, key, isz, ix, 0);
            set(row, 'Amount', Math.round(r.cost[key] || 0).toLocaleString('en-US'), undefined, many ? 14 : undefined);
            fit(set(row, 'Label', r.label, undefined, many ? 13 : undefined), ix + PrefabUi.size(row).width / 2 - 18, 10);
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

    // Effects section: under the Towers card, every row shown (the whole window scrolls). One group per tower
    // (tap the group row: collapse / expand); the damage rows first, the rows without damage dimmed at the end of
    // the group; tap an effect row: tooltip with what the effect does and what the row counts.
    let end = bottom;
    let list: ScrollList | null = null;
    let tip: Node | null = null;
    const hideTip = () => { if (tip && isValid(tip)) tip.destroy(); tip = null; };
    const effects = st.effectList(ORDER);
    const effectsTop = bottom - 34;
    const layoutEffects = () => {
        hideTip();
        const card = v.effectsCard!;
        for (const c of card.children.slice()) if (c.name === 'EffectRow' || c.name === 'GroupRow' || c.name === 'Empty') c.destroy();
        const rowT = tpl.getChildByName('EffectRow')!, groupT = tpl.getChildByName('GroupRow')!;
        const rh = PrefabUi.size(rowT).height, gh = PrefabUi.size(groupT).height;
        // Top 3: the biggest damage sources (mark bonus rows are part of the normal hits: not ranked).
        const ranked = effects.filter(e => e.dealsDamage && !e.partOfHit && e.damage > 0).sort((a, b) => b.damage - a.damage).slice(0, 3);
        const maxRow = effects.reduce((m, e) => e.dealsDamage ? Math.max(m, e.damage) : m, 0);
        const groups = ORDER.concat(effects.map(e => e.towerId).filter(id => ORDER.indexOf(id) < 0))
            .filter((id, i, a) => a.indexOf(id) === i)
            .map(id => ({ id, rows: effects.filter(e => e.towerId === id) }))
            .filter(g => g.rows.length > 0);
        const groupDamage = (id: string) => st.towers[id] ? st.towers[id].damage : 0;
        const maxGroup = groups.reduce((m, g) => Math.max(m, groupDamage(g.id)), 0);
        const bar = (row: Node, amount: number, max: number, color: string, alpha = 255) => {
            const b = row.getChildByName('Bar');
            if (!b) return;
            b.active = amount > 0;
            const fill = b.getChildByName('Fill');
            if (!fill || !b.active) return;
            PrefabUi.setSize(fill, Math.max(2, PrefabUi.size(b).width * amount / Math.max(1, max)), PrefabUi.size(fill).height);
            const sp = fill.getComponent(Sprite);
            if (sp) sp.color = hex(color, alpha);
        };
        let y = -30;
        for (const g of groups) {
            const closed = !!collapsed[g.id];
            const gr = instantiate(groupT);
            card.addChild(gr);
            gr.active = true;
            gr.setPosition(0, y - gh / 2 - 2, 0);
            y -= gh + 4;
            set(gr, 'Arrow', closed ? '\u25B6' : '\u25BC');
            setIcon(gr.getChildByName('Icon'), towerIcon(v, g.id));
            const tname = (st.towers[g.id] && st.towers[g.id].name) || g.id;
            const nl = set(gr, 'Name', tname);
            const cl = set(gr, 'Count', g.rows.length === 1 ? L('STR_WST_EFFECT_1') : L('STR_WST_EFFECTS', { n: g.rows.length }));
            if (nl && cl) cl.node.setPosition(nl.node.position.x + textW(tname, nl.fontSize) + 12, 0, 0);
            const gd = groupDamage(g.id);
            set(gr, 'Damage', gd > 0 ? fmtNumber(gd) : '-', gd > 0 ? undefined : DIM);
            set(gr, 'Share', gd > 0 ? pct(gd, total) : '-', gd > 0 ? undefined : DIM);
            bar(gr, gd, maxGroup, BAR_COLORS[g.id] || '#a0a6b8');
            if (list) list.tap(gr, () => { collapsed[g.id] = !collapsed[g.id]; relayout(); });
            if (closed) continue;
            // Damage rows by damage, then the rows that only count triggers (dimmed).
            const rows = g.rows.slice().sort((a, b) => (+b.dealsDamage - +a.dealsDamage) || b.damage - a.damage || b.triggers - a.triggers);
            rows.forEach((e, r) => {
                const row = instantiate(rowT);
                card.addChild(row);
                row.active = true;
                row.setPosition(0, y - rh / 2, 0);
                y -= rh;
                const rank = ranked.indexOf(e);
                const dim = !e.dealsDamage;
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
                const trig = e.triggers > 0 ? fmtNumber(e.triggers) : '-';
                const dmg = e.dealsDamage ? fmtNumber(e.damage) : '-';
                const share = !e.dealsDamage ? '-' : e.partOfHit ? '(' + pct(e.damage, total) + ')' : pct(e.damage, total);
                fit(set(row, 'Name', e.name, dim ? DIM_ROW : undefined, dim ? 13 : undefined), 340, 11);
                set(row, 'Triggered', trig, trig === '-' ? DIM : dim ? DIM_ROW : undefined);
                // Resisted: count and share of the tries (red when more than 30% are resisted).
                if (e.resisted > 0) {
                    const rate = e.resisted / (Math.max(0, e.triggers) + e.resisted);
                    set(row, 'Resisted', fmtNumber(e.resisted) + ' (' + Math.round(rate * 100) + '%)', rate > RESIST_WARN ? '#ff6b6b' : '#ffd0a0');
                } else set(row, 'Resisted', '-', DIM);
                set(row, 'Damage', dmg, dmg === '-' ? DIM : undefined);
                set(row, 'Share', share, share === '-' ? DIM : e.partOfHit ? '#c9b98a' : undefined);
                // Share bar: compared with the biggest source, in the color of the tower.
                bar(row, e.dealsDamage ? e.damage : 0, maxRow, BAR_COLORS[e.towerId] || '#a0a6b8', e.partOfHit ? 110 : 255);
                if (list) list.tap(row, () => showTip(row, e));
            });
            y -= 4;
        }
        if (!groups.length) {
            const row = instantiate(rowT);
            card.addChild(row);
            row.name = 'Empty';
            row.active = true;
            row.setPosition(0, y - rh / 2, 0);
            for (const c of row.children) c.active = c.name === 'Name';
            set(row, 'Name', L('STR_NONE'), DIM);
            y -= rh;
        }
        const h = -y + 6;
        const bg = card.getChildByName('Bg');
        if (bg) { PrefabUi.setSize(bg, PrefabUi.size(bg).width, h); bg.setPosition(0, -h / 2, 0); }
        return effectsTop - h;
    };
    // Tooltip: above the row (below it near the top), inside the window; a tap on it, on the same row or 8 s hide it.
    const showTip = (row: Node, e: EffectStat) => {
        const again = tip && (tip as any).__row === row;
        hideTip();
        if (again) return;
        const t = instantiate(tpl.getChildByName('Tooltip')!);
        v.box!.addChild(t);
        t.active = true;
        (t as any).__row = row;
        const body = [rowDescription(e), rowNote(e)];
        if (e.resisted > 0) {
            const tries = Math.max(0, e.triggers) + e.resisted;
            body.push(L('STR_WST_RESIST', { n: fmtNumber(e.resisted), t: fmtNumber(tries), p: Math.round(e.resisted / tries * 100) }));
        }
        const text = body.filter(x => !!x).join('\n');
        set(t, 'Title', e.name);
        const bl = set(t, 'Body', text);
        const tw = PrefabUi.size(t).width;
        const room = tw - 28, fs = bl ? bl.fontSize : 13, lh = bl ? bl.lineHeight : 17;
        const lines = text.split('\n').reduce((n, p) => n + Math.max(1, Math.ceil(textW(p, fs) * 1.05 / room)), 0);
        const th = 40 + lines * lh;
        PrefabUi.setSize(t, tw, th);
        for (const n of ['Border', 'Fill']) { const c = t.getChildByName(n); if (c) PrefabUi.setSize(c, n === 'Border' ? tw : tw - 4, n === 'Border' ? th : th - 4); }
        const tl = t.getChildByName('Title'), bn = bl ? bl.node : null;
        if (tl) tl.setPosition(tl.position.x, th / 2 - 16, 0);
        if (bn) bn.setPosition(bn.position.x, th / 2 - 30, 0);
        const w = row.worldPosition, b = v.box!.worldPosition;
        const bh = v.height / 2;
        const ry = w.y - b.y;
        let ty = ry + th / 2 + 14;
        if (ty + th / 2 > bh - 30) ty = ry - th / 2 - 14;
        ty = Math.max(-bh + th / 2 + 60, Math.min(bh - th / 2 - 30, ty));
        t.setPosition(-120, ty, 0);
        t.addComponent(BlockInputEvents);
        t.on(Node.EventType.TOUCH_END, () => hideTip());
        tip = t;
        G.main.after(8, () => { if (tip === t) hideTip(); });
    };
    let relayout = () => { };
    if (v.effectsCard && v.effectsHead) {
        v.effectsHead.setPosition(0, bottom - 18, 0);
        v.effectsCard.setPosition(0, effectsTop, 0);
        const hh = v.effectsCard.getChildByName('EffectHeads');
        if (hh) {
            set(hh, 'Name', L('STR_COL_EFFECT').toUpperCase());
            set(hh, 'Triggered', L('STR_COL_TRIGGERED').toUpperCase());
            set(hh, 'Resisted', L('STR_COL_RESISTED').toUpperCase());
            set(hh, 'Damage', L('STR_COL_DAMAGE').toUpperCase());
            set(hh, 'Share', L('STR_COL_SHARE').toUpperCase());
            for (const c of hh.children) { const l = c.getComponent(Label); if (l && c.name !== 'Name') fit(l, 92, 10, 0.68); }
        }
        end = layoutEffects();
    }

    // The whole content scrolls: the sections go into one list, at the same place.
    if (v.scrollArea) {
        const size = PrefabUi.size(v.scrollArea);
        list = new ScrollList(v.scrollArea, 0, 0, size.width, size.height, false);
        const top = v.scrollArea.position.y + size.height / 2 - 3;
        for (const n of [v.summaryHead, v.rewards, v.info, v.towersHead, v.towersCard, v.effectsHead, v.effectsCard]) {
            if (!n) continue;
            const p = n.position;
            list.content.addChild(n);   // addChild moves the node out of its old parent
            n.setPosition(p.x, p.y - top, 0);
        }
        const sl = list;
        // Rows built again with the taps of the list (group collapse, tooltips); content height follows.
        relayout = () => { const e = v.effectsCard ? layoutEffects() : end; sl.setContentHeight(top - e + 6); };
        sl.node.on(Node.EventType.TOUCH_MOVE, () => { if (sl.moved >= ScrollList.TAP_SLOP) hideTip(); });
        relayout();
    }
    return v;
}
