import { ConfigMgr } from '../core/ConfigMgr';

/**
 * Numbers of the equipment stats in combat (equipment.json "combat"). Where each item stat works (v205):
 *  - TowerUnit.computeStats: attackSpeedMul (also the Halo pulse speed), splashRadius;
 *  - TowerUnit.equipEffect: markPower, arcaneStacks, slowPower, stunTime, pierceTargets, pierceHpMul,
 *    chainBounces, chainRange, chainDamage, heavyMul, heavyHits, effectDamageMul;
 *  - TowerUnit.makeShot / onKill: bossHpPct, killReload;
 *  - DamagePipeline: critRate; EffectService: focusMul, knockback / knockbackPx, centerHpPct, stunImmuneHpPct, bossShieldCut,
 *    bossArmorBreak, pathHits, pathResistCut, slowPower / firstResist (resistance), effectDamageMul (Storm);
 *  - CombatManager: hemoRadius, hemoMul, effectDamageMul (Rupture), shield, shieldRebuild, mendFewer, healMul,
 *    haloDefIgnore, timedMend / timedMendEvery;
 *  - EquipmentService: towerHp, towerDamageTaken, rangedTaken, meleeTaken (wall), prodMul, endlessCut,
 *    craftCostCut, soulChance (castle buildings).
 */
export class EquipCombat {
    static cfg(): any { return (ConfigMgr.equipment && ConfigMgr.equipment.combat) || {}; }
}
