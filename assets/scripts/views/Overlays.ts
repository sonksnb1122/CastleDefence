import { Node, Label } from 'cc';
import { Display, DisplayKey } from '../core/Display';
import { G } from '../core/Globals';
import { ResourceMgr } from '../core/ResourceMgr';
import { SaveSlotView } from './items/SaveSlotView';
import { PauseView } from './popups/PauseView';
import { SaveLoadView } from './popups/SaveLoadView';
import { SettingsView } from './popups/SettingsView';
import { slotButton } from './common/ButtonTemplate';
import { FillBar, PrefabButton, PrefabUi } from './common/PrefabUi';
import { confirm, toast } from './common/Popups';
import { COLORS, ScrollList, text } from './common/UIKit';
import { L, Loc } from '../core/Loc';
import { instantiate } from 'cc';

/** Overlays are small windows drawn above the current screen. They pause the game while open. */
export interface IOverlay { root: Node; destroy(): void; }

/** Pause menu (prefabs/popups/Pause): Resume, Save Game, Load Game, Setting, Go To Main Menu, Quit Game. */
export class PauseOverlay implements IOverlay {
    root: Node;
    constructor(parent: Node) {
        const canSave = ResourceMgr.inst.isPreparation;
        const v = PrefabUi.view('popups/Pause', parent, PauseView);
        this.root = v.node;
        new PrefabButton(v.resumeButton, () => G.main.closeOverlay());
        new PrefabButton(v.saveButton, () => G.main.openOverlay('save')).setEnabled(canSave);
        new PrefabButton(v.loadButton, () => G.main.openOverlay('load'));
        new PrefabButton(v.settingsButton, () => G.main.openOverlay('settings'));
        // Setting and Tutorials share the Setting row (two half-width buttons).
        if (v.settingsButton) {
            const p = v.settingsButton.position, w = PrefabUi.size(v.settingsButton).width, half = (w - 8) / 2;
            const t = PrefabUi.cloneButton(v.settingsButton, p.x + (w - half) / 2, p.y, half);
            PrefabUi.setButtonWidth(v.settingsButton, half);
            v.settingsButton.setPosition(p.x - (w - half) / 2, p.y, 0);
            new PrefabButton(t, () => G.main.openOverlay('tutorials')).setText(L('STR_TUTORIALS'));
        }
        new PrefabButton(v.menuButton, () => confirm(this.root, L('STR_MAIN_MENU'), L('STR_MAIN_MENU_ASK'), () => G.main.goto('menu')));
        new PrefabButton(v.quitButton, () => confirm(this.root, L('STR_QUIT_GAME'), L('STR_QUIT_ASK'), () => G.main.quitGame()));
        if (v.saveHint) v.saveHint.node.active = !canSave;
    }
    destroy() { this.root.destroy(); }
}

/** Settings (prefabs/popups/Settings): music and sound effect volume, battle display options. */
export class SettingsOverlay implements IOverlay {
    root: Node;
    constructor(parent: Node) {
        const v = PrefabUi.view('popups/Settings', parent, SettingsView);
        this.root = v.node;
        const row = (barNode: Node | null, value: Label | null, minus: Node | null, plus: Node | null, get: () => number, set: (x: number) => void) => {
            const bar = new FillBar(barNode, COLORS.accent);
            const refresh = () => { bar.set(get()); if (value) value.string = Math.round(get() * 100) + '%'; };
            new PrefabButton(minus, () => { set(Math.max(0, Math.round((get() - 0.1) * 10) / 10)); refresh(); });
            new PrefabButton(plus, () => { set(Math.min(1, Math.round((get() + 0.1) * 10) / 10)); refresh(); });
            refresh();
        };
        row(v.musicBar, v.musicValue, v.musicMinus, v.musicPlus, () => G.main.musicVolume, x => G.main.setVolumes(x, G.main.sfxVolume));
        row(v.sfxBar, v.sfxValue, v.sfxMinus, v.sfxPlus, () => G.main.sfxVolume, x => { G.main.setVolumes(G.main.musicVolume, x); G.main.playSfx('click'); });
        // Battle display: damage numbers, health bars, effects (On / Off).
        const toggle = (node: Node | null, key: DisplayKey) => {
            const b = new PrefabButton(node, () => { G.main.setDisplay(key, !Display[key]); G.main.playSfx('click'); refresh(); });
            const refresh = () => { b.setText(Display[key] ? L('STR_ON') : L('STR_OFF')); b.setColor(Display[key] ? COLORS.buttonOk : COLORS.buttonDanger); };
            refresh();
        };
        // Language: a copy of the Effects row under it; the button goes through the Text.csv columns.
        if (v.effectsToggle && v.effectsToggle.parent) {
            const src = v.effectsToggle.parent, row = instantiate(src);
            src.parent!.addChild(row);
            row.setPosition(src.position.x, src.position.y - 46, 0);
            const name = row.getChildByName('Name'), btn = row.getChildByName('Toggle');
            if (name && name.getComponent(Label)) name.getComponent(Label)!.string = L('STR_LANGUAGE');
            const b = new PrefabButton(btn, () => {
                const all = Loc.langs, next = all[(all.indexOf(Loc.lang) + 1) % all.length];
                G.main.setLanguage(next); G.main.playSfx('click');
                b.setText(Loc.languageName(Loc.lang));
            });
            if (b.label) { b.label.fontSize = Math.min(b.label.fontSize, 13); b.label.lineHeight = b.label.fontSize + 2; }   // "Tiếng Việt" is wider than On/Off
            b.setText(Loc.languageName(Loc.lang)); b.setColor(COLORS.button);
        }
        toggle(v.damageToggle, 'damageNumbers');
        toggle(v.hpBarToggle, 'hpBars');
        toggle(v.effectsToggle, 'effects');
        new PrefabButton(v.closeButton, () => G.main.closeOverlay());
    }
    destroy() { this.root.destroy(); }
}

/** Slot list used both for loading and for saving (prefabs/popups/SaveLoad). Slot 0 is the autosave. */
export class SaveLoadOverlay implements IOverlay {
    root: Node;
    private view: SaveLoadView;
    constructor(parent: Node, private mode: 'load' | 'save') {
        this.view = PrefabUi.view('popups/SaveLoad', parent, SaveLoadView);
        this.root = this.view.node;
        this.view.setTitle(mode === 'load' ? L('STR_LOAD_GAME') : L('STR_SAVE_GAME'));
        new PrefabButton(this.view.backButton, () => G.main.closeOverlay());
        this.rebuild();
    }

    private rebuild() {
        const rows = this.view.rows!;
        rows.destroyAllChildren();
        const tests = this.mode === 'load' ? G.main.testSaves : [];
        // Load Game also lists the bot test saves, so the slots go into a scroll list.
        let host = rows, top = 115 + 34, list: ScrollList | null = null;
        if (tests.length > 0) {
            list = new ScrollList(rows, 0, 0, 540, 296, false);
            host = list.content; top = 0;
        }
        const first = this.mode === 'load' ? 0 : 1;
        let y = top - (this.mode === 'save' ? 30 : 0);
        for (let slot = first; slot <= 3; slot++) {
            y -= 34;
            const info = G.main.slotInfo(slot);
            const r = PrefabUi.view('items/SaveSlot', host, SaveSlotView);
            r.node.setPosition(0, y, 0);
            y -= 34;
            const name = slot === 0 ? L('STR_AUTOSAVE') : L('STR_SLOT_N', { n: slot });
            let desc = L('STR_EMPTY');
            if (info.exists) desc = info.valid ? L('STR_SLOT_DESC', { wave: info.wave, date: new Date(info.savedAt).toLocaleString() }) : L('STR_CORRUPTED_SAVE');
            r.slotName!.string = name;
            r.desc!.string = desc;
            const action = slotButton(r.actionButton, L('STR_LOAD'), { color: COLORS.buttonOk, fontSize: 16 });
            if (this.mode === 'load') {
                action.setText(L('STR_LOAD'));
                action.onClick(() => this.load(slot));
                action.setEnabled(info.exists && info.valid);
            } else {
                action.setText(info.exists ? L('STR_OVERWRITE') : L('STR_SAVE'));
                action.onClick(() => this.save(slot, info.exists));
            }
            const del = slotButton(r.deleteButton, 'X', { color: COLORS.buttonDanger, fontSize: 16, onClick: () => confirm(this.root, L('STR_DELETE_SAVE'), L('STR_DELETE_ASK', { name }), () => { G.main.deleteSlot(slot); this.rebuild(); }) });
            del.setVisible(slot > 0 && info.exists);
        }
        if (!list) return;
        // Test saves: read-only (no delete button).
        y -= 22;
        text(host, L('STR_TEST_SAVES'), 16, -250, y, { ax: 0, color: COLORS.textDim });
        y -= 16;
        tests.forEach((t, i) => {
            y -= 34;
            const r = PrefabUi.view('items/SaveSlot', host, SaveSlotView);
            r.node.setPosition(0, y, 0);
            y -= 34;
            r.slotName!.string = L('STR_TEST_SAVE_NAME', { wave: t.wave, label: t.label });
            r.desc!.string = L('STR_TEST_SAVE_DESC', { seed: t.seed, wave: t.wave, falls: t.fallsAt });
            slotButton(r.actionButton, L('STR_LOAD'), { color: COLORS.buttonOk, fontSize: 16, onClick: () => this.loadTest(i) });
        });
        list.setContentHeight(-y + 4);
    }

    private loadTest(index: number) {
        const err = G.main.loadTestSave(index);
        if (err) toast(this.root, err);
    }

    private load(slot: number) {
        const err = G.main.loadFromSlot(slot);
        if (err) toast(this.root, err);
    }

    private save(slot: number, exists: boolean) {
        const run = () => {
            if (G.main.saveToSlot(slot)) { toast(this.root, L('STR_GAME_SAVED'), true); this.rebuild(); }
            else toast(this.root, L('STR_SAVE_FAILED'));
        };
        if (exists) confirm(this.root, L('STR_OVERWRITE'), L('STR_OVERWRITE_ASK', { n: slot }), run);
        else run();
    }
    destroy() { this.root.destroy(); }
}

