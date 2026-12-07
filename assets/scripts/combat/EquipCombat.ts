import { ConfigMgr } from '../core/ConfigMgr';
import type { Enemy } from './Enemy';

/** Small rules of the equipment stats in combat (equipment.json "combat"). */
export class EquipCombat {
    static cfg(): any { return (ConfigMgr.equipment && ConfigMgr.equipment.combat) || {}; }

    /** An armored enemy: physical defense >= combat.armoredDef (15: Juggernaut, Undead Mage, Tank, Lich). */
    static armored(e: Enemy): boolean { return e.physicDef >= (EquipCombat.cfg().armoredDef || 15); }
}
