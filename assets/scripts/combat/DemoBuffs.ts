import { ResearchService } from '../core/services/ResearchService';
import { ConfigMgr } from '../core/ConfigMgr';

/**
 * Research buffs of the menu background battle (views/MainMenuScreen, DEMO). The demo never reads the player's
 * data: CombatManager / TowerUnit / SkillManager take their buffs from here when `demo` is set.
 */
export class DemoBuffs {
    private static values: { [key: string]: number } = {};
    /** Goes up when the values change (towers cache their stats until it changes). */
    static revision = 0;

    static buff(key: string, towerId?: string): number {
        let v = DemoBuffs.values[key] || 0;
        if (towerId) v += DemoBuffs.values[key + '@' + towerId] || 0;
        return v;
    }

    /**
     * Every technology of research.json whose buff key passes `keep` at its max level (endless ones skipped),
     * like BuffService does for a player, plus the "lvl:effect:<id>" levels; `extra` is added on top.
     */
    static setFromResearch(keep: (key: string) => boolean, extra: { [key: string]: number } = {}) {
        const out: { [key: string]: number } = {};
        for (const t of ConfigMgr.research.techs as any[]) {
            // The Crystal of Life tier stays out: the menu battle is tuned without it.
            if (typeof t.buffKey !== 'string' || !(t.maxLevel > 0) || !keep(t.buffKey) || ResearchService.outsideAwakening(t)) continue;
            const k = t.towerId ? t.buffKey + '@' + t.towerId : t.buffKey;
            out[k] = (out[k] || 0) + (t.valuePerLevel || 0) * t.maxLevel;
            if (t.buffKey.indexOf('effect:') === 0) out['lvl:' + t.buffKey] = (out['lvl:' + t.buffKey] || 0) + t.maxLevel;
        }
        for (const k in extra) out[k] = (out[k] || 0) + extra[k];
        DemoBuffs.values = out;
        DemoBuffs.revision++;
    }

    static clear() { DemoBuffs.values = {}; DemoBuffs.revision++; }
}
