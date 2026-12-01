import { Node, Label, BlockInputEvents, instantiate } from 'cc';
import { ConfigMgr } from '../core/ConfigMgr';
import { G } from '../core/Globals';
import { L } from '../core/Loc';
import { ResourceMgr } from '../core/ResourceMgr';
import { BuffListView } from './popups/BuffListView';
import { PrefabUi } from './common/PrefabUi';
import { templateButton } from './common/ButtonTemplate';
import { ScrollList, hex } from './common/UIKit';

/** Buff groups of the window, in order; a key goes to the first group whose test matches. */
const GROUPS: Array<{ id: string; test: (k: string) => boolean }> = [
    { id: 'UNLOCKED', test: k => /^(towerUnlock|effectUnlock):/.test(k) || ['smartTarget', 'focusFire', 'haloMend', 'towerAwakening', 'heroSkillUnlock', 'heroStarUnlock', 'wallGuardian'].indexOf(k) >= 0 },
    { id: 'OFFENSE', test: k => /^(damage|attackSpeed|attackRange|explosionRange|crit|projectileSpeed|skillDamage)/.test(k) },
    { id: 'ECONOMY', test: k => /Production|^killGold|^researchCost/.test(k) },
    { id: 'ENEMY', test: k => /^enemy/.test(k) },
    { id: 'WALL', test: k => /^wall/.test(k) },
    { id: 'EFFECTS', test: k => /^(effect|slow|stun|bleed|burn)/.test(k) },
    { id: 'HEROES', test: k => /^(skill|hero)/.test(k) },
    { id: 'OTHER', test: () => true },
];

/**
 * All buffs window (prefabs/popups/BuffList, Base window "View all buffs"): every active buff grouped by kind, with
 * what the research gives, what the heroes give and the total. Unlocks (on / off technologies) have their own group.
 */
export function buffListPopup(parent: Node): BuffListView {
    const rm = ResourceMgr.inst;
    const v = PrefabUi.view('popups/BuffList', parent, BuffListView);
    const size = PrefabUi.size(v.node);
    const W = Math.min(size.width, G.main.W - 20), H = Math.min(size.height, G.main.H - 20);
    if (W !== size.width || H !== size.height) v.resize(W, H);
    v.setTitle(L('STR_BL_TITLE'));
    if (v.backing) v.backing.addComponent(BlockInputEvents);
    if (v.veil) v.veil.on(Node.EventType.TOUCH_END, () => v.close(), v);
    if (v.buttonBar) templateButton(v.buttonBar, L('STR_CLOSE'), { width: 160, onClick: () => v.close() });
    if (v.role) v.role.string = L('STR_BL_ROLE').toUpperCase();
    if (v.heads) {
        const set = (n: string, id: string) => { const l = PrefabUi.child(v.heads!, n, Label); if (l) l.string = L(id); };
        set('Name', 'STR_BL_H_NAME'); set('Research', 'STR_BL_H_RESEARCH'); set('Heroes', 'STR_BL_H_HEROES'); set('Total', 'STR_BL_H_TOTAL');
    }

    const all = rm.buffBreakdown().filter(b => b.research !== 0 || b.heroes !== 0);
    if (v.countText) v.countText.string = L('STR_BL_COUNT', { n: all.length });
    const r2 = (x: number) => Math.round(x * 100) / 100;
    const groups = GROUPS.map(g => ({ id: g.id, rows: [] as Array<{ name: string; research: string; heroes: string; total: string }> }));
    for (const b of all) {
        const gi = GROUPS.findIndex(g => g.test(b.key));
        const info = ConfigMgr.buffInfo(b.key);
        const tower = b.towerId ? ConfigMgr.towerDef(b.towerId) : null;
        const name = info.name + (b.towerId ? ' (' + (tower ? tower.name : b.towerId) + ')' : '');
        const fmt = (x: number) => (x === 0 ? '-' : (x > 0 ? '+' : '') + r2(x) + info.unit);
        const on = GROUPS[gi].id === 'UNLOCKED';
        groups[gi].rows.push(on
            ? { name, research: b.research ? '✓' : '-', heroes: b.heroes ? '✓' : '-', total: L('STR_RI_ON') }
            : { name, research: fmt(b.research), heroes: fmt(b.heroes), total: fmt(b.research + b.heroes) });
    }
    // Unlocks last: the numbers first.
    groups.push(groups.shift()!);

    const area = PrefabUi.size(v.listArea!);
    const list = new ScrollList(v.listArea!, 0, 0, area.width, area.height, false);
    const tpl = v.templates!;
    const headT = tpl.getChildByName('GroupHead')!, cardT = tpl.getChildByName('Card')!, rowT = tpl.getChildByName('BuffRow')!;
    const rowH = PrefabUi.size(rowT).height, pad = 8;
    let y = -2;
    for (const g of groups) {
        if (!g.rows.length) continue;
        g.rows.sort((a, b) => a.name.localeCompare(b.name));
        const head = instantiate(headT);
        list.content.addChild(head);
        head.active = true;
        const hh = PrefabUi.size(head).height;
        head.setPosition(0, y - hh / 2, 0);
        y -= hh;
        const t = PrefabUi.child(head, 'Title', Label), c = PrefabUi.child(head, 'Count', Label);
        if (t) t.string = L('STR_BL_G_' + g.id);
        if (c) c.string = String(g.rows.length);
        const card = instantiate(cardT);
        list.content.addChild(card);
        card.active = true;
        card.setPosition(0, y, 0);
        const ch = g.rows.length * rowH + pad * 2;
        const bg = card.getChildByName('Bg');
        if (bg) { PrefabUi.setSize(bg, PrefabUi.size(card).width / (bg.scale.x || 1), ch / (bg.scale.y || 1)); bg.setPosition(0, -ch / 2, 0); }
        g.rows.forEach((r, i) => {
            const row = instantiate(rowT);
            card.addChild(row);
            row.active = true;
            row.setPosition(0, -pad - rowH / 2 - i * rowH, 0);
            const set = (n: string, s: string, color?: string) => { const l = PrefabUi.child(row, n, Label); if (l) { l.string = s; if (color) l.color = hex(color); } };
            set('Name', r.name); set('Research', r.research, r.research === '-' ? '#9aa0b8' : undefined);
            set('Heroes', r.heroes, r.heroes === '-' ? '#9aa0b8' : undefined); set('Total', r.total);
            // Long names get a smaller font so they stay left of the number columns.
            const nl = PrefabUi.child(row, 'Name', Label);
            if (nl) {
                const room = 360, fit = Math.floor(room / (r.name.length * 0.55));
                if (fit < nl.fontSize) nl.fontSize = Math.max(11, fit);
            }
            const div = row.getChildByName('Divider');
            if (div) div.active = i < g.rows.length - 1;
        });
        y -= ch + 10;
    }
    if (!all.length) {
        const n = new Node('Empty');
        list.content.addChild(n);
        const l = n.addComponent(Label);
        l.string = L('STR_NO_HERO_YET'); l.fontSize = 16; l.isBold = true; l.color = hex('#c9cfe6');
        n.setPosition(0, -30, 0);
        y = -60;
    }
    list.setContentHeight(-y + 4);
    return v;
}
