import { Node, Graphics, Label, BlockInputEvents, instantiate, isValid } from 'cc';
import { L } from '../core/Loc';
import { ConfigMgr } from '../core/ConfigMgr';
import { G } from '../core/Globals';
import { ResourceMgr } from '../core/ResourceMgr';
import { EquipmentService } from '../core/services/EquipmentService';
import { BuffEntry } from '../core/GameTypes';
import { PrefabUi } from './common/PrefabUi';
import { HeroDeployView } from './popups/HeroDeployView';
import { CardArt } from './HeroRecruitScreen';
import { towerName } from './SkillCards';
import { templateButton } from './common/ButtonTemplate';
import { toast } from './common/Popups';
import { COLORS, ScrollList, hex, mk, text } from './common/UIKit';

/** "Crossbow Tower Lv 3" / "Farm Lv 2": a tower or building a hero is deployed in. */
export function deployTargetName(kind: 'tower' | 'building', uid: number): string {
    const rm = ResourceMgr.inst;
    if (kind === 'tower') { const t = rm.tower(uid); return t ? ConfigMgr.towerDef(t.id).name + ' ' + L('STR_LV_N', { n: t.level }) : '?'; }
    const b = rm.building(uid);
    return b ? ConfigMgr.buildingDef(b.id).name + ' ' + L('STR_LV_N', { n: b.level }) : '?';
}

function buffLine(b: BuffEntry): string {
    const i = ConfigMgr.buffInfo(b.key);
    return i.name + (b.towerId ? ' (' + towerName(b.towerId) + ')' : '') + ' +' + b.value + i.unit;
}

/**
 * Deploy a 6-star hero in a tower or building (prefabs/popups/HeroDeploy, "Hero" in the arc menus): one card per
 * 6-star hero with its animated card, where it is now, what works at this place (only the stats of the hero's
 * equipment pieces that suit it: EquipmentService.suits) and the hero's buffs (they always work for the whole kingdom, wherever
 * the hero is); Deploy puts it here (a hero already here goes back, a hero deployed elsewhere moves), Recall takes
 * the hero that is here out. At most one hero per tower / building.
 */
export function openDeployPicker(root: Node, kind: 'tower' | 'building', uid: number, onChange: () => void) {
    const rm = ResourceMgr.inst, hs = rm.heroes;
    const v = PrefabUi.view('popups/HeroDeploy', root, HeroDeployView);
    v.setTitle(L('STR_DEPLOY_TITLE'));
    if (v.backing) v.backing.addComponent(BlockInputEvents);
    const arts: CardArt[] = [];
    const close = () => { for (const a of arts) a.free(); arts.length = 0; v.close(); };
    if (v.veil) v.veil.on(Node.EventType.TOUCH_END, close);
    if (v.buttonBar) templateButton(v.buttonBar, L('STR_CLOSE'), { width: 170, onClick: close });
    if (v.subtitle) v.subtitle.string = L('STR_DEPLOY_BODY', { target: deployTargetName(kind, uid) });
    const heroes = hs.sixStarHeroes();
    const here = hs.heroAt(kind, uid);
    // The hero that is here first.
    heroes.sort((a, b) => (a === here ? -1 : 0) - (b === here ? -1 : 0));
    if (v.empty) v.empty.node.active = heroes.length === 0;
    const rowT = v.templates ? v.templates.getChildByName('HeroRow') : null;
    if (!v.listArea || !rowT) return;
    const size = PrefabUi.size(v.listArea), rh = PrefabUi.size(rowT).height;
    const list = new ScrollList(v.listArea, 0, 0, size.width, size.height, false);
    heroes.forEach((id, i) => {
        const def = ConfigMgr.heroDef(id), dep = hs.deployment(id), isHere = here === id;
        const row = instantiate(rowT);
        list.content.addChild(row);
        row.active = true;
        row.setPosition(0, -rh / 2 - i * rh, 0);
        const frame = row.getChildByName('HereFrame');
        if (frame) frame.active = isHere;
        const art = row.getChildByName('Art');
        if (art) {
            const s = PrefabUi.size(art);
            const ca = new CardArt(art, def, s.width, s.height);
            ca.stars = 6;
            ca.setWanted(true);
            arts.push(ca);
        }
        const set = (n: string, str: string) => { const l = PrefabUi.child(row, n, Label); if (l) l.string = str; return l; };
        set('Name', def.name);
        set('Where', isHere ? L('STR_DEPLOY_HERE') : dep ? L('STR_DEPLOY_AT', { where: deployTargetName(dep.kind, dep.uid) }) : L('STR_DEPLOY_FREE'));
        const buffs: BuffEntry[] = (rm.data.heroRolls[id] || []).concat(def.passive ? def.passive.buffs : []);
        // Only the equipment works at this place (the pieces that suit it); the hero's buffs are kingdom-wide.
        const worn = rm.equipment.worn(id), owned = Object.keys(worn).map(k => worn[k]!).filter(x => !!x);
        const fitItems = owned.filter(x => rm.equipment.suits(ConfigMgr.equipItem(x.id).target, kind, uid));
        const fit = fitItems.map(x => ConfigMgr.equipItem(x.id));
        const items = owned.length;
        set('ActiveTitle', L('STR_DEPLOY_WORKS').toUpperCase());
        // + the set bonuses reached with those pieces (3/5, 5/5; rule H: their rarities decide the levels).
        const sets: { [id: string]: number[] } = {};
        for (const x of fitItems) { const d = ConfigMgr.equipItem(x.id); (sets[d.set] = sets[d.set] || []).push(Math.max(0, rm.equipment.rarities.indexOf(rm.equipment.itemRarity(x)))); }
        const bonus: string[] = [];
        for (const sid in sets) {
            const sd = ConfigMgr.equipSet(sid), lv = EquipmentService.setLevels(sets[sid]);
            if (lv.b3) bonus.push('✔ 3/5 ' + sd.bonus3.name + ' (' + L('STR_SET_LEVEL', { n: lv.b3 }) + ')');
            if (lv.b5) bonus.push('✔ 5/5 ' + sd.bonus5.name + ' (' + L('STR_SET_LEVEL', { n: lv.b5 }) + ')');
        }
        // Pieces on one wrapped paragraph, the bonuses after it; smaller text when it is long (5 lines fit).
        const text = fit.length ? fitItems.map(x => '• ' + rm.equipment.itemText(x).replace(/\.$/, '')).join('  ') + (bonus.length ? '\n' + bonus.join('   ') : '') : L('STR_DEPLOY_NO_WORK');
        const act = set('Active', text);
        if (act && fit.length) { const long = text.length > 110; act.fontSize = long ? 11 : 13; act.lineHeight = long ? 13 : 16; }
        if (act) act.color = hex(fit.length ? '#8ff07e' : '#c9cfe6');
        set('OtherTitle', L('STR_DEPLOY_KINGDOM').toUpperCase());
        set('Other', buffs.map(buffLine).join('\n') || '-');
        set('Equipment', L('STR_DEPLOY_EQUIPMENT', { n: items, fit: fit.length }));
        const slot = row.getChildByName('ButtonSlot');
        if (slot) {
            const s = PrefabUi.size(slot);
            templateButton(slot, isHere ? L('STR_HI_RECALL') : L('STR_DEPLOY_BTN'), {
                width: s.width, height: s.height, fontSize: 17, color: isHere ? COLORS.button : COLORS.buttonOk, name: 'Deploy_' + id,
                onClick: () => {
                    if (isHere) {
                        hs.undeploy(id);
                        toast(root, L('STR_RECALLED', { name: def.name }), true);
                    } else {
                        const err = hs.deploy(id, kind, uid);
                        if (err) { toast(root, err); return; }
                        G.main.playSfx('upgrade');
                        toast(root, L('STR_DEPLOYED_TOAST', { name: def.name, where: deployTargetName(kind, uid) }), true);
                    }
                    close();
                    onChange();
                },
            });
        }
    });
    list.setContentHeight(Math.max(1, heroes.length) * rh + 4);
    // Animate the cards while the window is open.
    const tick = () => {
        if (!isValid(v.node)) return;
        for (const a of arts) a.update(0.05);
        G.main.after(0.05, tick);
    };
    tick();
}

/**
 * Small badge over a tower / building with a deployed hero: a purple circle with a star (+ the hero's name).
 * (x, y) in the parent's space; returns the node (destroyed with the parent's rebuild).
 */
export function heroBadge(parent: Node, heroId: string, x: number, y: number, scale = 1, showName = true): Node {
    const n = mk('HeroBadge', parent, x, y, 26, 26);
    const g = n.addComponent(Graphics);
    g.fillColor = hex('#131549', 230); g.circle(0, 0, 13); g.fill();
    g.fillColor = hex('#9a4fd0'); g.circle(0, 0, 11); g.fill();
    g.lineWidth = 2; g.strokeColor = hex('#f2c14e'); g.circle(0, 0, 12); g.stroke();
    text(n, '★', 15, 0, 1, { bold: true, color: '#ffe08a' });
    const def = ConfigMgr.heroDef(heroId);
    if (def && showName) text(n, def.name, 12, 0, -21, { bold: true, color: '#f4e1ff' });
    n.setScale(scale, scale, 1);
    return n;
}
