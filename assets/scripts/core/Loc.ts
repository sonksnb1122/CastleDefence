import { resources, TextAsset } from 'cc';

/**
 * Localization: every text shown in the game comes from assets/resources/i18n/Text.csv.
 *
 *   ID_TEXT,ENGLISH,VN
 *   STR_MAIN_MENU,MAIN MENU,MENU CHÍNH
 *   STR_WAVE_N,Wave {n},Đợt {n}
 *
 * - Column 1 is the id used by the code (`L('STR_MAIN_MENU')`), the next columns are the languages (the header
 *   names them; a new column is a new language, add its display name to LANGUAGE_NAMES).
 * - `{name}` in a text is replaced by `L(id, { name: value })`.
 * - Config text (names / descriptions of config/*.json) has ids made from its place in the file, e.g.
 *   `research.techs.r_smart.name` (ConfigMgr.localize); tools/i18n/sync_text.py adds the missing rows.
 * - An empty cell shows the ENGLISH text; a missing id shows the id itself (and a warning once).
 * - CSV: comma separated, UTF-8, a cell with a comma, a quote or a line break is quoted ("" = one quote).
 */
export const LANGUAGE_NAMES: { [col: string]: string } = { ENGLISH: 'English', VN: 'Tiếng Việt' };

export class Loc {
    /** Current language column (saved with the settings, see Main.loadSettings). */
    static lang = 'ENGLISH';
    /** Language columns of Text.csv, in file order. */
    static langs: string[] = ['ENGLISH'];
    private static rows: { [id: string]: { [lang: string]: string } } = {};
    private static warned = new Set<string>();
    /** Called after the language changes (screens rebuild their texts). */
    static listeners: Array<() => void> = [];

    static load(done: (err: string | null) => void) {
        resources.load('i18n/Text', TextAsset, (err: any, asset: TextAsset) => {
            if (err || !asset) { done('Cannot load "i18n/Text": ' + (err ? err.message : 'not found')); return; }
            Loc.parse(asset.text);
            done(null);
        });
    }

    /** Reads a Text.csv file (see the class comment). */
    static parse(csv: string) {
        const table = Loc.parseCsv(csv.replace(/^﻿/, ''));
        const head = table.shift() || [];
        Loc.langs = head.slice(1).map(h => h.trim()).filter(h => !!h);
        Loc.rows = {};
        Loc.prefabIds = null;
        for (const r of table) {
            const id = (r[0] || '').trim();
            if (!id || id.startsWith('#')) continue;   // "#..." = comment line
            const row: { [lang: string]: string } = {};
            Loc.langs.forEach((l, i) => { if (r[i + 1] !== undefined && r[i + 1] !== '') row[l] = r[i + 1]; });
            Loc.rows[id] = row;
        }
        if (Loc.langs.indexOf(Loc.lang) < 0) Loc.lang = 'ENGLISH';
    }

    /** RFC 4180 CSV: quoted cells may hold commas, quotes ("") and line breaks. */
    static parseCsv(s: string): string[][] {
        const out: string[][] = [];
        let row: string[] = [], cell = '', q = false;
        for (let i = 0; i < s.length; i++) {
            const c = s[i];
            if (q) {
                if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; }
                else cell += c;
            } else if (c === '"') q = true;
            else if (c === ',') { row.push(cell); cell = ''; }
            else if (c === '\n' || c === '\r') {
                if (c === '\r' && s[i + 1] === '\n') i++;
                row.push(cell); cell = '';
                if (row.length > 1 || row[0] !== '') out.push(row);
                row = [];
            } else cell += c;
        }
        if (cell !== '' || row.length) { row.push(cell); out.push(row); }
        return out;
    }

    static has(id: string): boolean { return !!Loc.rows[id]; }

    /** ENGLISH text -> id of the PF_ rows (texts written in the prefabs, see PrefabUi.localize). */
    private static prefabIds: { [en: string]: string } | null = null;

    /** Translation of a text written in a prefab, or null when Text.csv has no PF_ row for it (or it is unchanged). */
    static prefabText(en: string): string | null {
        if (!Loc.prefabIds) {
            Loc.prefabIds = {};
            for (const id in Loc.rows) if (id.startsWith('PF_') && Loc.rows[id].ENGLISH) Loc.prefabIds[Loc.rows[id].ENGLISH] = id;
        }
        const id = Loc.prefabIds[en];
        if (!id) return null;
        const t = Loc.raw(id);
        return t === null || t === en ? null : t;
    }

    /** Text of `id` in the current language (ENGLISH when the cell is empty), or null when the id is unknown. */
    static raw(id: string, lang = Loc.lang): string | null {
        const r = Loc.rows[id];
        if (!r) return null;
        const v = r[lang] !== undefined ? r[lang] : r.ENGLISH;
        return v === undefined ? null : v;
    }

    static text(id: string, params?: { [k: string]: any }): string {
        let s = Loc.raw(id);
        if (s === null) {
            if (!Loc.warned.has(id)) { Loc.warned.add(id); console.warn('[Loc] missing text id ' + id); }
            s = id;
        }
        if (params) s = s.replace(/\{(\w+)\}/g, (m, k) => params[k] !== undefined ? String(params[k]) : m);
        return s;
    }

    static setLanguage(lang: string) {
        if (Loc.langs.indexOf(lang) < 0 || lang === Loc.lang) return;
        Loc.lang = lang;
        for (const f of Loc.listeners.slice()) f();
    }

    static languageName(lang: string): string { return LANGUAGE_NAMES[lang] || lang; }
}

/** Shorthand: the text of `id` in the current language, `{key}` replaced by `params.key`. */
export function L(id: string, params?: { [k: string]: any }): string { return Loc.text(id, params); }
