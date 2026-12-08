// Generates every prefab of the game (screens, popups, list items) and the .meta files of
// the prefabs and of their view scripts. The layouts match the old code-built UI.
// Usage: node build_prefabs.js <project dir> <ui_frames.json from ui_metas.py> [--only=fn1,fn2]
//
// The prefabs can be edited in the editor afterwards; running this again overwrites them,
// so once the layouts are tuned in the editor, edit them there and stop using this script.
const fs = require('fs');
const path = require('path');
const { PrefabWriter, compressUuid, newUuid, hex, prefabMeta, scriptMeta, bundleFolderMeta } = require('./PrefabWriter');

const [proj, framesFile] = process.argv.slice(2);
const frames = JSON.parse(fs.readFileSync(framesFile, 'utf8'));
const cfgDir = path.join(proj, 'assets/resources/config');
const heroesCfg = JSON.parse(fs.readFileSync(path.join(cfgDir, 'heroes.json'), 'utf8'));
const buildingCfg = JSON.parse(fs.readFileSync(path.join(cfgDir, 'building.json'), 'utf8'));
const researchCfg = JSON.parse(fs.readFileSync(path.join(cfgDir, 'research.json'), 'utf8'));
const UI = heroesCfg.ui;

// Stable uuids: generated once, then reused so the editor keeps its references.
const uuidFile = path.join(__dirname, 'uuids.json');
const uuids = fs.existsSync(uuidFile) ? JSON.parse(fs.readFileSync(uuidFile, 'utf8')) : {};
const uuid = key => (uuids[key] = uuids[key] || newUuid());

const SPLASH = '7d8f9b89-4fd1-4c9f-a3ab-38ec7cded7ca@f9941'; // built-in white sprite of the engine
const C = {
  panel: '#2a2438', panelLight: '#3a3350', border: '#11101a', accent: '#f2c14e',
  text: '#f4efe6', textDim: '#b5adc4', good: '#7bd66a', bad: '#ff6b6b',
  button: '#4a6fa5', buttonAlt: '#6a4c93', buttonDanger: '#b0413e', buttonOk: '#3f8f5b',
};
const frameUuid = p => { const f = frames[p]; if (!f) throw new Error('no sprite frame for ' + p); return f.uuid + '@f9941'; };
const SCREEN_W = 1024, SCREEN_H = 576;

// ------------------------------------------------------------------ building blocks

/** 9-slice frame like the old UIKit.sliced(): node of size w/k x h/k scaled by k. */
function sliced(w, parent, name, cfg, x, y, width, height, color) {
  const k = cfg.scale || 1;
  const n = w.node(name, parent, { x, y, w: width / k, h: height / k, sx: k });
  w.sprite(n, frameUuid(cfg.path), { type: 1, color });
  return n;
}

/** Flat colored box (white engine sprite tinted). */
function box(w, parent, name, x, y, width, height, rgba, o = {}) {
  const n = w.node(name, parent, Object.assign({ x, y, w: width, h: height }, o));
  w.sprite(n, SPLASH, { color: rgba });
  return n;
}

/**
 * Panel like the old drawBox(): fill, light top edge, dark bottom edge and a dark border.
 * The node itself is the border; "Fill" (with "Shine" / "Shade") follows its size through Widgets,
 * so code can resize a panel and call PrefabUi.align().
 */
function panel(w, parent, name, x, y, width, height, fill, stroke = C.border, alpha = 255, o = {}) {
  if (!stroke) return box(w, parent, name, x, y, width, height, hex(fill, alpha), o);
  const n = box(w, parent, name, x, y, width, height, hex(stroke, alpha), o);
  const f = box(w, n, 'Fill', 0, 0, width - 4, height - 4, hex(fill, alpha));
  w.widget(f, { left: 2, right: 2, top: 2, bottom: 2 });
  const shine = box(w, f, 'Shine', 0, (height - 4) / 2 - 2, width - 4, 4, [255, 255, 255, Math.min(alpha, 40)]);
  w.widget(shine, { left: 0, right: 0, top: 0 });
  const shade = box(w, f, 'Shade', 0, -(height - 4) / 2 + 2, width - 4, 4, [0, 0, 0, Math.min(alpha, 60)]);
  w.widget(shade, { left: 0, right: 0, bottom: 0 });
  return n;
}

/** Bar: dark background with a "Fill" anchored on the left edge (see FillBar). */
function fillBar(w, parent, name, x, y, width, height, color) {
  const n = box(w, parent, name, x, y, width + 2, height + 2, hex(C.border));
  box(w, n, 'Fill', -width / 2, 0, width, height, hex(color), { ax: 0 });
  return n;
}

/** Label. o: color, bold, ax, ay, width (wrapped, grows downwards), align, lineHeight, active. */
function label(w, parent, name, str, x, y, size, o = {}) {
  const ax = o.ax == null ? 0.5 : o.ax, ay = o.ay == null ? 0.5 : o.ay;
  const lh = o.lineHeight || Math.round(size * 1.25);
  const n = w.node(name, parent, { x, y, w: o.width || 0, h: lh, ax, ay, active: o.active });
  const align = o.align != null ? o.align : (ax === 0 ? 0 : ax === 1 ? 2 : 1);
  w.label(n, str, { size, bold: o.bold, color: hex(o.color || C.text), align, lineHeight: lh, overflow: o.width ? 3 : 0, wrap: !!o.width, outline: o.outline });
  return n;
}
const lab = (w, n) => w.compOf(n, 'cc.Label');
const spr = (w, n) => w.compOf(n, 'cc.Sprite');

/** Button: Fill (tinted) + Frame + Label, like the old UIKit.UIButton. style 'game' or 'menu'. */
function button(w, parent, name, text, x, y, width, height, color, fontSize, style = 'game', o = {}) {
  const st = buildingCfg.uiStyle.buttons[style];
  const ins = st.insets;
  const k = Math.min(height / st.height, width / (ins.left + ins.right + 6));
  const n = w.node(name, parent, { x, y, w: width, h: height, active: o.active });
  w.button(n);
  const base = { width: st.width, height: st.height, insets: ins, scale: k };
  sliced(w, n, 'Fill', Object.assign({ path: st.fill }, base), 0, 0, width, height, hex(color));
  sliced(w, n, 'Frame', Object.assign({ path: st.frame }, base), 0, 0, width, height);
  const l = w.node('Label', n, { x: o.labelX || 0, y: o.labelY || 0, w: 0, h: Math.round(fontSize * 1.25) });
  w.label(l, text, { size: fontSize, bold: true, color: hex(C.text) });
  if (o.widget) w.widget(n, o.widget);
  return n;
}

/** Picture button (pause). */
function iconButton(w, parent, name, framePath, x, y, size, o = {}) {
  const n = w.node(name, parent, { x, y, w: size, h: size });
  w.sprite(n, frameUuid(framePath));
  w.button(n, { zoomScale: 0.9 });
  if (o.widget) w.widget(n, o.widget);
  return n;
}

/** Empty node; `stretch` makes it fill its parent (screen roots, slots). */
function holder(w, parent, name, o = {}) {
  const n = w.node(name, parent, Object.assign({ w: SCREEN_W, h: SCREEN_H }, o));
  if (o.stretch !== false) w.widget(n, { left: 0, right: 0, top: 0, bottom: 0 });
  return n;
}

/**
 * Ornate popup like the old UIKit.fancyModal(): veil, solid backing, popupBg frame and the
 * popupHeader scroll with the title. Returns the "Box" node (content) and the PopupView refs.
 */
function popup(w, name, title, width, height) {
  const root = w.node(name, null, { w: width, h: height });
  const veil = box(w, root, 'Veil', 0, 0, 4096, 4096, [0, 0, 0, 170]);
  w.blockInput(veil); // swallow every tap behind the popup
  const backing = box(w, root, 'Backing', 0, 0, width - 28, height - 36, hex('#101230'));
  const frame = sliced(w, root, 'Frame', UI.popupBg, 0, 0, width, height);
  const b = w.node('Box', root, { w: width, h: height });
  const head = UI.popupHeader;
  const hk = head.scale || 1, hh = head.height * hk, hy = height / 2 - 8;
  const hw = Math.max(220, Math.min(width - 60, title.length * 16 + 120));
  const header = sliced(w, b, 'Header', head, 0, hy, hw, hh);
  const t = label(w, b, 'Title', title, 0, hy, 22, { bold: true, color: '#5a2a1a' });
  return { root, box: b, refs: { backing, frame, box: b, header, title: lab(w, t) } };
}

/** Screen root: fills the screen layer. */
function screen(w, name) {
  const root = w.node(name, null, { w: SCREEN_W, h: SCREEN_H });
  w.widget(root, { left: 0, right: 0, top: 0, bottom: 0 });
  return root;
}

// ------------------------------------------------------------------ output

const written = [];
function write(rel, content) {
  const f = path.join(proj, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, content);
  written.push(rel);
}

/** View script of a prefab: assets/scripts/views/<dir>/<Class>.ts (its .meta gives the class id). */
const VIEW_DIRS = {};
function viewScript(cls, dir) {
  VIEW_DIRS[cls] = dir;
  return compressUuid(uuid('script:' + cls));
}

function save(w, rel, root, cls, dir, refs) {
  if (cls) w.script(root, viewScript(cls, dir), refs);
  write(`assets/prefabs/${rel}.prefab`, w.toJSON());
  write(`assets/prefabs/${rel}.prefab.meta`, prefabMeta(uuid('prefab:' + rel), path.basename(rel)));
}

// ------------------------------------------------------------------ popups

function pausePopup() {
  const w = new PrefabWriter('Pause');
  const p = popup(w, 'Pause', 'Paused', 360, 470);
  const items = [
    ['Resume', 'resumeButton', C.buttonOk], ['Save Game', 'saveButton', C.button], ['Load Game', 'loadButton', C.button],
    ['Setting', 'settingsButton', C.button], ['Go To Main Menu', 'menuButton', C.buttonAlt], ['Quit Game', 'quitButton', C.buttonDanger],
  ];
  const refs = p.refs;
  items.forEach(([text, field, color], i) => { refs[field] = button(w, p.box, field.replace('Button', '') + 'Button', text, 0, 132 - i * 58, 260, 46, color, 19, 'menu'); });
  refs.saveHint = lab(w, label(w, p.box, 'SaveHint', 'Saving is disabled during combat', 0, -206, 12, { color: C.textDim }));
  save(w, 'popups/Pause', p.root, 'PauseView', 'popups', refs);
}

function settingsPopup() {
  const w = new PrefabWriter('Settings');
  const p = popup(w, 'Settings', 'Setting', 480, 470);
  const refs = p.refs;
  [['Music', 'music', 145], ['Sound FX', 'sfx', 95]].forEach(([name, key, y]) => {
    const row = w.node(name.replace(' ', '') + 'Row', p.box, { y, w: 440, h: 36 });
    label(w, row, 'Name', name, -200, 0, 18, { ax: 0 });
    refs[key + 'Bar'] = fillBar(w, row, 'Bar', 40, 0, 150, 14, C.accent);
    refs[key + 'Value'] = lab(w, label(w, row, 'Value', '100%', 175, 0, 16, { ax: 0 }));
    refs[key + 'Minus'] = button(w, row, 'Minus', '-', -70, 0, 36, 34, C.button, 22, 'menu');
    refs[key + 'Plus'] = button(w, row, 'Plus', '+', 150, 0, 36, 34, C.button, 22, 'menu');
  });
  // Battle display options: On / Off toggles (SettingsOverlay sets the text and color).
  label(w, p.box, 'DisplayTitle', 'Battle display', -200, 50, 16, { ax: 0, color: C.textDim });
  [['Damage Numbers', 'damageToggle', 12], ['Health Bars', 'hpBarToggle', -36], ['Effects', 'effectsToggle', -84]].forEach(([name, key, y]) => {
    const row = w.node(name.replace(' ', '') + 'Row', p.box, { y, w: 440, h: 36 });
    label(w, row, 'Name', name, -200, 0, 18, { ax: 0 });
    refs[key] = button(w, row, 'Toggle', 'On', 150, 0, 90, 34, C.buttonOk, 18, 'menu');
  });
  refs.closeButton = button(w, p.box, 'CloseButton', 'Close', 0, -172, 160, 44, C.button, 18, 'menu');
  save(w, 'popups/Settings', p.root, 'SettingsView', 'popups', refs);
}

function saveLoadPopup() {
  const w = new PrefabWriter('SaveLoad');
  const p = popup(w, 'SaveLoad', 'Load Game', 580, 440);
  const refs = p.refs;
  refs.rows = w.node('Rows', p.box, { w: 580, h: 440 });
  refs.backButton = button(w, p.box, 'BackButton', 'Back', 0, -176, 160, 44, C.button, 18, 'menu');
  save(w, 'popups/SaveLoad', p.root, 'SaveLoadView', 'popups', refs);
}

/**
 * Research tree window (views/ResearchTree.ts draws the tree in TreeArea): one button per branch
 * (research.json "branches") to jump to it, zoom buttons and Close.
 */
function researchTreePopup() {
  const W = SCREEN_W - 24, H = SCREEN_H - 46;
  const w = new PrefabWriter('ResearchTree');
  const p = popup(w, 'ResearchTree', 'Research Tree', W, H);
  const refs = p.refs;
  const cap = label(w, p.box, 'CapLabel', 'Research Lab Lv 1: tier 1 open.', -W / 2 + 36, H / 2 - 64, 14, { ax: 0, color: C.textDim });
  w.widget(cap, { left: 36, top: 55 });
  refs.capLabel = lab(w, cap);
  // Branch buttons, right-aligned on the line of the Lab text.
  const TW = 104, TG = 6, branches = researchCfg.branches || [];
  const tabs = w.node('Tabs', p.box, { x: W / 2 - 34 - (branches.length * (TW + TG) - TG) / 2, y: H / 2 - 64, w: branches.length * (TW + TG) - TG, h: 30 });
  w.widget(tabs, { right: 34, top: 49 });
  branches.forEach((b, i) => {
    const x = -tabs_w(branches.length, TW, TG) / 2 + TW / 2 + i * (TW + TG);
    button(w, tabs, 'Tab_' + b.id, b.name, x, 0, TW, 30, b.color, 13);
  });
  refs.tabs = tabs;
  refs.treeArea = w.node('TreeArea', p.box, { y: -12, w: W - 56, h: H - 160 });
  w.widget(refs.treeArea, { left: 28, right: 28, top: 86, bottom: 66 });
  refs.closeButton = button(w, p.box, 'CloseButton', 'Close', 0, -H / 2 + 40, 160, 42, C.button, 18, 'game', { widget: { bottom: 19 } });
  refs.zoomOutButton = button(w, p.box, 'ZoomOutButton', '-', W / 2 - 120, -H / 2 + 40, 50, 42, C.buttonAlt, 22, 'game', { widget: { right: 95, bottom: 19 } });
  refs.zoomInButton = button(w, p.box, 'ZoomInButton', '+', W / 2 - 64, -H / 2 + 40, 50, 42, C.buttonAlt, 22, 'game', { widget: { right: 39, bottom: 19 } });
  save(w, 'popups/ResearchTree', p.root, 'ResearchTreeView', 'popups', refs);
}
const tabs_w = (n, tw, tg) => n * (tw + tg) - tg;

/**
 * Hero window (tap a hero card): animated card on the left, texts in InfoArea (code stacks them in a
 * scroll list), icon buttons Learn skill / Promote under the texts. No Close button: a tap on the
 * veil closes it.
 */
function heroInfoPopup() {
  const W = 680, H = 500;
  const w = new PrefabWriter('HeroInfo');
  const p = popup(w, 'HeroInfo', 'Hero', W, H);
  const refs = p.refs;
  const c = heroesCfg.card, imgH = 320, imgW = Math.round(imgH * c.cellW / c.cellH);
  refs.art = panel(w, p.box, 'Art', -W / 2 + 34 + imgW / 2, 4, imgW - 8, imgH - 8, '#1c1826');
  const x0 = -W / 2 + 34 + imgW + 24, colW = W / 2 - 30 - x0, top = 62, bottom = 118;
  refs.infoArea = w.node('InfoArea', p.box, { x: x0 + colW / 2, y: (bottom - top) / 2, w: colW, h: H - top - bottom });
  w.widget(refs.infoArea, { left: x0 + W / 2, right: 30, top, bottom });
  const iconBtn = (name, caption, x) => {
    const n = w.node(name, p.box, { x, y: -H / 2 + 78, w: 60, h: 60 });
    w.sprite(w.node('Icon', n, { w: 56, h: 56 }), null);
    refs[name.charAt(0).toLowerCase() + name.slice(1) + 'Caption'] = lab(w, label(w, n, 'Caption', caption, 0, -38, 12, { bold: true }));
    return n;
  };
  refs.learnButton = iconBtn('LearnButton', 'Learn skill', x0 + colW / 2 - 60);
  refs.promoteButton = iconBtn('PromoteButton', 'Promote', x0 + colW / 2 + 60);
  save(w, 'popups/HeroInfo', p.root, 'HeroInfoView', 'popups', refs);
}

/**
 * Template of the simple popups (popups/PopupTemplate): title, a text (Body), a free area for content made in code
 * (Content, the whole box) and the button bar at the bottom (buttons are items/ButtonTemplate, added in code).
 * Used by the confirm / message / info windows, the build menus, the tutorial notes and the Guide (common/PopupTemplate.ts).
 */
function popupTemplate() {
  const W = 460, H = 300;
  const w = new PrefabWriter('PopupTemplate');
  const p = popup(w, 'PopupTemplate', 'Title', W, H);
  const refs = p.refs;
  refs.veil = w.objs[p.root]._children.map(r => r.__id__).find(i => w.objs[i]._name === 'Veil');
  const body = label(w, p.box, 'Body', 'Text', 0, H / 2 - 62, 17, { width: W - 70, ay: 1, align: 0 });
  w.widget(body, { left: 35, right: 35, top: 62 });
  refs.body = lab(w, body);
  refs.content = w.node('Content', p.box, { w: W, h: H });
  w.widget(refs.content, { left: 0, right: 0, top: 0, bottom: 0 });
  refs.buttonBar = w.node('ButtonBar', p.box, { y: -H / 2 + 36, w: W - 40, h: 44 });
  w.widget(refs.buttonBar, { left: 20, right: 20, bottom: 14 });
  save(w, 'popups/PopupTemplate', p.root, 'PopupTemplateView', 'popups', refs);
}

/**
 * The one text button of the game's items (items/ButtonTemplate): popup buttons, save slot and build row buttons,
 * the Build Tower button, the skill book price buttons, the Tutorials topics. Text, color, size are set in code
 * (common/ButtonTemplate.ts); the item prefabs only keep an empty slot node where the button goes.
 */
function buttonTemplate() {
  const w = new PrefabWriter('ButtonTemplate');
  const root = button(w, null, 'ButtonTemplate', 'Button', 0, 0, 150, 42, C.button, 18);
  save(w, 'items/ButtonTemplate', root);
}

/** Empty node where a ButtonTemplate is put in code (same size as the button). */
function buttonSlot(w, parent, name, x, y, width, height) {
  return w.node(name, parent, { x, y, w: width, h: height });
}

function newHeroPopup() {
  const w = new PrefabWriter('NewHero');
  const p = popup(w, 'NewHero', 'New Hero!', 560, 440);
  const refs = p.refs;
  const c = heroesCfg.card, imgH = 320, imgW = Math.round(imgH * c.cellW / c.cellH);
  refs.art = panel(w, p.box, 'Art', -150, -24, imgW - 8, imgH - 8, '#1c1826');
  refs.heroName = lab(w, label(w, p.box, 'HeroName', 'Hero Name', 0, 126, 20, { ax: 0, bold: true }));
  refs.passive = lab(w, label(w, p.box, 'Passive', '[Passive]', 0, 102, 13, { ax: 0, color: C.accent }));
  refs.buffs = lab(w, label(w, p.box, 'Buffs', 'Buff 1\nBuff 2', 0, 87, 14, { ax: 0, ay: 1, color: '#bfe8b0', lineHeight: 22 }));
  refs.closeButton = button(w, p.box, 'CloseButton', 'Close', 130, -162, 150, 42, C.button, 18);
  save(w, 'popups/NewHero', p.root, 'NewHeroView', 'popups', refs);
}


/**
 * Tower window (Info button of a tower, popups/TowerInfo): portrait, subtitle, tags and description on the left,
 * the combat stat tiles and the special effect list on the right (rows cloned in code from EffectRow), the
 * Halo Spire bonus box and the upgrade cost at the bottom left. Pictures: Dragon Regalia GUI (CC0) recolored
 * (info_tile / info_tag / info_badge) and the stat_* icons (kept in the inactive "Icons" node, copied by code).
 */
function towerInfoPopup() {
  const W = 800, H = 540;
  const w = new PrefabWriter('TowerInfo');
  const p = popup(w, 'TowerInfo', 'Tower', W, H);
  const refs = p.refs, b = p.box;
  refs.veil = w.objs[p.root]._children.map(r => r.__id__).find(i => w.objs[i]._name === 'Veil');
  const tile = { path: 'sprites/ui/info_tile', scale: 1 };
  const tag = { path: 'sprites/ui/info_tag', scale: 1 };
  const GOLD = '#f2c14e', SOFT = '#e6e9f5';
  const OUT = { color: hex('#131549'), width: 2 };          // dark outline: text on the light tiles
  // Level badge (top right): "Lv 2/3" or "MAX LEVEL".
  refs.levelBadge = sliced(w, b, 'LevelBadge', { path: 'sprites/ui/info_badge', scale: 1.5 }, W / 2 - 100, H / 2 - 34, 150, 32, hex('#9fc3d6'));
  refs.levelText = lab(w, label(w, b, 'LevelText', 'MAX LEVEL', W / 2 - 100, H / 2 - 34, 15, { bold: true, color: '#131549' }));
  // Left column: portrait, subtitle, tags, description.
  const L0 = -W / 2 + 34, LW = 296;
  refs.portrait = w.node('Portrait', b, { x: L0 + 48, y: 166, w: 96, h: 108 });
  sliced(w, refs.portrait, 'Bg', { path: 'sprites/ui/hero_list_bg', scale: 2 }, 0, 0, 96, 108);
  const icon = w.node('Icon', refs.portrait, { w: 36, h: 72 });
  refs.icon = w.sprite(icon, null);
  refs.subtitle = lab(w, label(w, b, 'Subtitle', 'Physical tower', L0 + 110, 204, 19, { ax: 0, bold: true, color: GOLD }));
  refs.tags = w.node('Tags', b, { x: L0 + 110, y: 172, w: LW - 110, h: 24, ax: 0 });
  refs.tagTemplate = w.node('Tag', refs.tags, { x: 40, w: 80, h: 24 });
  sliced(w, refs.tagTemplate, 'Bg', tag, 0, 0, 80, 24, hex('#4a6fa5'));
  label(w, refs.tagTemplate, 'Label', 'Physical', 0, 0, 13, { bold: true });
  refs.mode = lab(w, label(w, b, 'Mode', 'Target: Nearest\nBase damage: 200', L0 + 110, 134, 14, { ax: 0, bold: true, color: '#c9cfe6', lineHeight: 18 }));
  const desc = label(w, b, 'Description', 'Description of the tower.', L0, 96, 15, { ax: 0, ay: 1, width: LW, align: 0, color: SOFT, lineHeight: 20, bold: true });
  refs.description = lab(w, desc);
  // Halo Spire bonus (hidden when the tower has none).
  refs.bonus = w.node('Bonus', b, { x: L0 + LW / 2, y: -122, w: LW, h: 92 });
  sliced(w, refs.bonus, 'Bg', tile, 0, 0, LW, 92);
  refs.bonusTitle = lab(w, label(w, refs.bonus, 'Title', 'HALO SPIRE BONUS', -LW / 2 + 20, 26, 14, { ax: 0, bold: true, color: GOLD, outline: OUT }));
  refs.bonusNames = lab(w, label(w, refs.bonus, 'Names', 'Base damage\nBase attack speed', -LW / 2 + 20, 13, 15, { ax: 0, ay: 1, align: 0, lineHeight: 21, bold: true, outline: OUT }));
  refs.bonusValues = lab(w, label(w, refs.bonus, 'Values', '+30%\n+20%', LW / 2 - 20, 13, 16, { ax: 1, ay: 1, align: 2, bold: true, color: '#8ff07e', lineHeight: 21, outline: OUT }));
  // Upgrade cost line (code draws the cost with icons in it).
  refs.cost = w.node('Cost', b, { x: L0, y: -192, w: LW, h: 28, ax: 0 });
  // Right column: stat tiles, then the special effects.
  const R0 = -W / 2 + 350, RW = W / 2 - 30 - R0;
  const section = (name, text, y) => {
    const t = label(w, b, name, text, R0, y, 17, { ax: 0, bold: true, color: GOLD });
    box(w, b, name + 'Line', R0 + RW / 2, y - 14, RW, 2, hex(GOLD, 110));
    return lab(w, t);
  };
  refs.statsTitle = section('StatsTitle', 'COMBAT STATS', 212);
  const TW = Math.floor((RW - 16) / 3), TH = 66;
  refs.stats = w.node('Stats', b, { x: R0 + RW / 2, y: 128, w: RW, h: TH * 2 + 8 });
  for (let i = 0; i < 6; i++) {
    const x = -RW / 2 + TW / 2 + (i % 3) * (TW + 8), y = i < 3 ? (TH + 8) / 2 : -(TH + 8) / 2;
    const t = w.node('Tile' + i, refs.stats, { x, y, w: TW, h: TH });
    sliced(w, t, 'Bg', tile, 0, 0, TW, TH);
    const ic = w.node('Icon', t, { x: -TW / 2 + 25, y: 0, w: 16, h: 16, sx: 1.75 });
    w.sprite(ic, frameUuid('sprites/ui/stat_damage'));
    label(w, t, 'Name', 'Damage', -TW / 2 + 42, 12, 13, { ax: 0, bold: true, color: '#e8ecff', outline: OUT });
    label(w, t, 'Value', '1450.8', -TW / 2 + 42, -10, 21, { ax: 0, bold: true, outline: OUT });
  }
  refs.effectsTitle = section('EffectsTitle', 'SPECIAL EFFECTS', 40);
  refs.effectsArea = w.node('EffectsArea', b, { x: R0 + RW / 2, y: -86, w: RW, h: 220 });
  // Effect card: children placed from the top edge of a 70 px row (code grows Bg downwards).
  const RWW = RW - 10, top = 35, pad = 18;
  const row = w.node('EffectRow', refs.effectsArea, { y: 80, w: RWW, h: 70, active: false });
  refs.effectRow = row;
  sliced(w, row, 'Bg', tile, 0, 0, RWW, 70);
  const tg = w.node('Tag', row, { x: -RWW / 2 + pad + 32, y: top - 24, w: 64, h: 22 });
  sliced(w, tg, 'Bg', tag, 0, 0, 64, 22, hex('#b0413e'));
  label(w, tg, 'Label', 'MARK', 0, 0, 12, { bold: true });
  label(w, row, 'Name', "Hunter's Mark", -RWW / 2 + pad + 72, top - 24, 17, { ax: 0, bold: true, outline: OUT });
  label(w, row, 'Chance', '20%', RWW / 2 - pad, top - 24, 16, { ax: 1, bold: true, color: GOLD, outline: OUT });
  label(w, row, 'Body', 'Effect text.', -RWW / 2 + pad, top - 42, 14, { ax: 0, ay: 1, width: RWW - pad * 2, align: 0, color: '#f4f6ff', lineHeight: 19, bold: true, outline: OUT });
  // Pictures used by code (stat icons), not shown.
  const icons = w.node('Icons', b, { active: false });
  for (const k of ['damage', 'speed', 'range', 'explosion', 'crit', 'critdmg', 'shield', 'heal', 'aura', 'target']) {
    w.sprite(w.node(k, icons, { w: 16, h: 16 }), frameUuid('sprites/ui/stat_' + k));
  }
  refs.icons = icons;
  refs.buttonBar = w.node('ButtonBar', b, { y: -H / 2 + 36, w: W - 40, h: 44 });
  w.widget(refs.buttonBar, { left: 20, right: 20, bottom: 14 });
  save(w, 'popups/TowerInfo', p.root, 'TowerInfoView', 'popups', refs);
}

/**
 * Technology window (tap a node of the research tree, popups/TechInfo), filled by views/TechInfoWindow.ts:
 * status badge, "where" line and level badge at the top; left: research progression (Segment copies),
 * requirements card (ReqRow copies), lock reason, cost; right: research effect card (icon, name, up to 3 values,
 * note) and the effect details card (scrolling text). Same pictures as popups/TowerInfo.
 */
function techInfoPopup() {
  const W = 800, H = 540;
  const w = new PrefabWriter('TechInfo');
  const p = popup(w, 'TechInfo', 'Technology', W, H);
  const refs = p.refs, b = p.box;
  refs.veil = w.objs[p.root]._children.map(r => r.__id__).find(i => w.objs[i]._name === 'Veil');
  const tile = { path: 'sprites/ui/info_tile', scale: 1 };
  const badge = { path: 'sprites/ui/info_badge', scale: 1.5 };
  const GOLD = '#f2c14e';
  const OUT = { color: hex('#131549'), width: 2 };
  refs.statusBadge = sliced(w, b, 'StatusBadge', badge, -W / 2 + 110, H / 2 - 34, 150, 32, hex('#8fe07e'));
  refs.statusText = lab(w, label(w, b, 'StatusText', 'COMPLETED', -W / 2 + 110, H / 2 - 34, 15, { bold: true, color: '#131549' }));
  refs.levelBadge = sliced(w, b, 'LevelBadge', badge, W / 2 - 100, H / 2 - 34, 150, 32, hex('#9fc3d6'));
  refs.levelText = lab(w, label(w, b, 'LevelText', 'LEVEL 5 / 5', W / 2 - 100, H / 2 - 34, 15, { bold: true, color: '#131549' }));
  refs.where = lab(w, label(w, b, 'Where', 'TOWER EFFECTS - TIER 3 - RESEARCH LAB LV 3', 0, H / 2 - 50, 13, { bold: true, color: '#d9c38a' }));
  const section = (name, text, x, y, width) => {
    const t = label(w, b, name, text, x, y, 17, { ax: 0, bold: true, color: GOLD });
    box(w, b, name + 'Line', x + width / 2, y - 14, width, 2, hex(GOLD, 110));
    return lab(w, t);
  };
  // Left column.
  const L0 = -W / 2 + 34, LW = 330;
  refs.progressTitle = section('ProgressTitle', 'RESEARCH PROGRESSION', L0, 200, LW);
  refs.progressText = lab(w, label(w, b, 'ProgressText', '5 / 5', L0 + LW, 200, 16, { ax: 1, bold: true, color: GOLD }));
  refs.progress = w.node('Progress', b, { x: L0 + LW / 2, y: 166, w: LW, h: 14 });
  refs.segment = box(w, refs.progress, 'Segment', -LW / 2 + 30, 0, 60, 14, hex('#4a5580'));
  box(w, refs.segment, 'Fill', 0, 0, 56, 10, hex('#e3b341'));
  refs.progressNote = lab(w, label(w, b, 'ProgressNote', 'Your Research Lab allows Lv 3 for now', L0, 144, 13, { ax: 0, bold: true, color: '#ff9a8a' }));
  refs.reqTitle = section('ReqTitle', 'REQUIREMENTS', L0, 116, LW);
  // Requirement card: Bg grows with the rows (code), rows from the top edge.
  refs.requirements = w.node('Requirements', b, { x: L0 + LW / 2, y: 94, w: LW, h: 10 });
  sliced(w, refs.requirements, 'Bg', tile, 0, -40, LW, 80);
  refs.reqRow = w.node('ReqRow', refs.requirements, { y: -22, w: LW - 40, h: 26, active: false });
  label(w, refs.reqRow, 'Name', 'Research Lab Lv 3', -(LW - 40) / 2, 0, 15, { ax: 0, bold: true, outline: OUT });
  label(w, refs.reqRow, 'State', '3 / 5', (LW - 40) / 2 - 26, 0, 14, { ax: 1, bold: true, color: '#ffb3a8', outline: OUT });
  const tick = w.node('Tick', refs.reqRow, { x: (LW - 40) / 2 - 9, w: 18, h: 18 });
  w.sprite(tick, frameUuid('sprites/ui/check_tick'));
  refs.block = lab(w, label(w, b, 'Block', 'Needs Research Lab Lv 2', L0, -60, 14, { ax: 0, ay: 1, width: LW, align: 0, bold: true, color: '#ff8a80', lineHeight: 19 }));
  refs.cost = w.node('Cost', b, { x: L0, y: -192, w: LW, h: 28, ax: 0 });
  // Right column.
  const R0 = L0 + LW + 26, RW = W / 2 - 30 - R0;
  refs.effectTitle = section('EffectTitle', 'RESEARCH EFFECT', R0, 200, RW);
  refs.effectCard = w.node('EffectCard', b, { x: R0 + RW / 2, y: 105, w: RW, h: 150 });
  sliced(w, refs.effectCard, 'Bg', tile, 0, 0, RW, 150);
  refs.iconFrame = w.node('IconFrame', refs.effectCard, { x: -RW / 2 + 48, y: 38, w: 56, h: 56 });
  sliced(w, refs.iconFrame, 'Bg', { path: 'sprites/ui/hero_list_bg', scale: 1 }, 0, 0, 56, 56);
  refs.icon = w.sprite(w.node('Icon', refs.iconFrame, { w: 44, h: 44 }), null);
  refs.effectName = lab(w, label(w, refs.effectCard, 'Name', 'Grievous Wound', -RW / 2 + 86, 52, 18, { ax: 0, bold: true, outline: OUT }));
  refs.effectSub = lab(w, label(w, refs.effectCard, 'Sub', 'Crossbow towers', -RW / 2 + 86, 40, 13, { ax: 0, ay: 1, width: RW - 106, align: 0, lineHeight: 16, bold: true, color: '#e8ecff', outline: OUT }));
  const CW = (RW - 40) / 3;
  refs.values = w.node('Values', refs.effectCard, { y: -24, w: RW - 40, h: 44 });
  for (let i = 0; i < 3; i++) {
    const c = w.node('Value' + i, refs.values, { x: -(RW - 40) / 2 + i * CW, w: CW, h: 44, ax: 0 });
    label(w, c, 'Value', '+5%', 0, 8, 22, { ax: 0, bold: true, color: '#8ff07e', outline: OUT });
    label(w, c, 'Caption', 'Per level', 0, -14, 13, { ax: 0, bold: true, color: '#e8ecff', outline: OUT });
  }
  refs.effectNote = lab(w, label(w, refs.effectCard, 'Note', 'Per stack - 3 stacks', -RW / 2 + 20, -56, 13, { ax: 0, bold: true, color: GOLD, outline: OUT }));
  refs.detailsTitle = section('DetailsTitle', 'EFFECT DETAILS', R0, 14, RW);
  refs.detailsArea = w.node('DetailsArea', b, { x: R0 + RW / 2, y: -106, w: RW, h: 200 });
  sliced(w, refs.detailsArea, 'Bg', tile, 0, 0, RW, 200);
  refs.detailsHead = lab(w, label(w, refs.detailsArea, 'Head', 'How it works', -RW / 2 + 18, 0, 16, { ax: 0, bold: true, outline: OUT, active: false }));
  refs.detailsBody = lab(w, label(w, refs.detailsArea, 'Body', 'Effect text.', -RW / 2 + 18, 0, 14, { ax: 0, ay: 1, width: RW - 36, align: 0, bold: true, color: '#f4f6ff', lineHeight: 19, outline: OUT, active: false }));
  refs.buttonBar = w.node('ButtonBar', b, { y: -H / 2 + 36, w: W - 40, h: 44 });
  w.widget(refs.buttonBar, { left: 20, right: 20, bottom: 14 });
  save(w, 'popups/TechInfo', p.root, 'TechInfoView', 'popups', refs);
}

/**
 * Base window (Info of the Base, popups/BaseInfo), filled by views/BaseInfoWindow.ts: role line and level badge at the
 * top; left: portrait, level, description, wave production tiles (Prod0 / Prod1), kingdom capacity card, cost; right:
 * hero buffs in group cards (Group0 / Group1 side by side, Group2 under them) and an effect count tag.
 */
function baseInfoPopup() {
  const W = 800, H = 540;
  const w = new PrefabWriter('BaseInfo');
  const p = popup(w, 'BaseInfo', 'Base', W, H);
  const refs = p.refs, b = p.box;
  refs.veil = w.objs[p.root]._children.map(r => r.__id__).find(i => w.objs[i]._name === 'Veil');
  const tile = { path: 'sprites/ui/info_tile', scale: 1 };
  const GOLD = '#f2c14e';
  const OUT = { color: hex('#131549'), width: 2 };
  refs.levelBadge = sliced(w, b, 'LevelBadge', { path: 'sprites/ui/info_badge', scale: 1.5 }, W / 2 - 100, H / 2 - 34, 150, 32, hex('#8fe07e'));
  refs.levelBadgeText = lab(w, label(w, b, 'LevelBadgeText', 'MAX LEVEL', W / 2 - 100, H / 2 - 34, 15, { bold: true, color: '#131549' }));
  refs.role = lab(w, label(w, b, 'Role', 'KINGDOM HEADQUARTERS', 0, H / 2 - 50, 13, { bold: true, color: '#d9c38a' }));
  const section = (name, text, x, y, width) => {
    const t = label(w, b, name, text, x, y, 17, { ax: 0, bold: true, color: GOLD });
    box(w, b, name + 'Line', x + width / 2, y - 14, width, 2, hex(GOLD, 110));
    return lab(w, t);
  };
  // Left column.
  const L0 = -W / 2 + 34, LW = 296;
  refs.portrait = w.node('Portrait', b, { x: L0 + 50, y: 160, w: 100, h: 100 });
  sliced(w, refs.portrait, 'Bg', { path: 'sprites/ui/hero_list_bg', scale: 2 }, 0, 0, 100, 100);
  refs.icon = w.sprite(w.node('Icon', refs.portrait, { w: 80, h: 80 }), null);
  refs.levelText = lab(w, label(w, b, 'LevelText', 'Level 3 / 3', L0 + 112, 196, 19, { ax: 0, bold: true, color: GOLD }));
  refs.description = lab(w, label(w, b, 'Description', 'Heart of the castle.', L0 + 112, 178, 13, { ax: 0, ay: 1, width: LW - 112, align: 0, bold: true, color: '#e6e9f5', lineHeight: 17 }));
  refs.prodTitle = section('ProdTitle', 'WAVE PRODUCTION', L0, 84, LW);
  const PW = (LW - 10) / 2;
  refs.production = w.node('Production', b, { x: L0 + LW / 2, y: 34, w: LW, h: 66 });
  for (let i = 0; i < 2; i++) {
    const t = w.node('Prod' + i, refs.production, { x: -LW / 2 + PW / 2 + i * (PW + 10), w: PW, h: 66 });
    sliced(w, t, 'Bg', tile, 0, 0, PW, 66);
    w.sprite(w.node('Icon', t, { x: -PW / 2 + 28, w: 32, h: 32 }), null);
    label(w, t, 'Caption', 'Gold / wave', -PW / 2 + 50, 12, 13, { ax: 0, bold: true, color: '#e8ecff', outline: OUT });
    label(w, t, 'Value', '4,110', -PW / 2 + 50, -10, 22, { ax: 0, bold: true, color: '#ffd76a', outline: OUT });
  }
  refs.capTitle = section('CapTitle', 'KINGDOM CAPACITY', L0, -22, LW);
  refs.capacity = w.node('Capacity', b, { x: L0 + LW / 2, y: -82, w: LW, h: 82 });
  sliced(w, refs.capacity, 'Bg', tile, 0, 0, LW, 82);
  refs.capNames = lab(w, label(w, refs.capacity, 'Names', 'Defense towers\nHeroes', -LW / 2 + 20, 20, 15, { ax: 0, ay: 1, align: 0, bold: true, lineHeight: 22, outline: OUT }));
  refs.capValues = lab(w, label(w, refs.capacity, 'Values', '36 / 36\n12 / 12', LW / 2 - 20, 20, 16, { ax: 1, ay: 1, align: 2, bold: true, lineHeight: 22, outline: OUT }));
  refs.cost = w.node('Cost', b, { x: L0, y: -180, w: LW, h: 28, ax: 0 });
  // Right column: hero buffs.
  const R0 = L0 + LW + 26, RW = W / 2 - 30 - R0;
  refs.buffsTitle = section('BuffsTitle', 'HERO BUFFS', R0, 200, RW);
  refs.countTag = w.node('CountTag', b, { x: R0 + RW - 56, y: 202, w: 112, h: 24 });
  sliced(w, refs.countTag, 'Bg', { path: 'sprites/ui/info_tag', scale: 1 }, 0, 0, 112, 24, hex('#3f8f5b'));
  refs.countText = lab(w, label(w, refs.countTag, 'Label', '16 EFFECTS', 0, 0, 13, { bold: true }));
  const GW = (RW - 10) / 2;
  const group = (name, x, y, width) => {
    const g = w.node(name, b, { x, y, w: width, h: 10 });           // y = top edge; Bg grows down (code)
    sliced(w, g, 'Bg', tile, 0, -80, width, 160);
    label(w, g, 'Title', 'OFFENSE', -width / 2 + 18, -22, 15, { ax: 0, bold: true, color: GOLD, outline: OUT });
    label(w, g, 'Names', 'Tower damage', -width / 2 + 18, -36, 13, { ax: 0, ay: 1, align: 0, bold: true, lineHeight: 21, outline: OUT });
    label(w, g, 'Values', '+25%', width / 2 - 18, -36, 15, { ax: 1, ay: 1, align: 2, bold: true, color: '#8ff07e', lineHeight: 21, outline: OUT });
    return g;
  };
  refs.groups = w.node('Groups', b, { w: 0, h: 0 });
  group('Group0', R0 + GW / 2, 182, GW); group('Group1', R0 + GW + 10 + GW / 2, 182, GW); group('Group2', R0 + RW / 2, 0, RW);
  // move the 3 cards under "Groups" (code finds them by name)
  for (const n of ['Group0', 'Group1', 'Group2']) {
    const id = w.objs[b]._children.map(r => r.__id__).find(i => w.objs[i]._name === n);
    w.objs[b]._children = w.objs[b]._children.filter(r => r.__id__ !== id);
    w.objs[id]._parent = w.ref(refs.groups); w.objs[refs.groups]._children.push(w.ref(id));
  }
  refs.noBuffs = lab(w, label(w, b, 'NoBuffs', 'No hero yet: recruit heroes to get buffs.', R0, 160, 15, { ax: 0, ay: 1, width: RW, align: 0, bold: true, color: '#c9cfe6', active: false }));
  refs.buttonBar = w.node('ButtonBar', b, { y: -H / 2 + 36, w: W - 40, h: 44 });
  w.widget(refs.buttonBar, { left: 20, right: 20, bottom: 14 });
  save(w, 'popups/BaseInfo', p.root, 'BaseInfoView', 'popups', refs);
}

/**
 * Guide window (castle "i" button, popups/GuideWindow), filled by views/Guide.ts: overall progress bar, then a scroll
 * list (ListArea) built from the inactive templates: StageHead (arrow, title, note, count tag; tap = collapse /
 * expand), Card (goal card background), GoalRow (check box + tick, title, detail, priority stars, red dot,
 * divider; tap = go to the building / tower / research), Tooltip (priority stars explanation).
 */
function guideWindowPopup() {
  const W = 800, H = 540;
  const w = new PrefabWriter('GuideWindow');
  const p = popup(w, 'GuideWindow', 'Kingdom Guide', W, H);
  const refs = p.refs, b = p.box;
  const tile = { path: 'sprites/ui/info_tile', scale: 1 };
  const GOLD = '#f2c14e';
  const OUT = { color: hex('#131549'), width: 2 };
  const L0 = -W / 2 + 34, LW = W - 68;
  refs.progressLabel = lab(w, label(w, b, 'ProgressLabel', 'OVERALL PROGRESS', L0, 214, 14, { ax: 0, bold: true, color: '#c9cfe6' }));
  refs.progressText = lab(w, label(w, b, 'ProgressText', '14 / 14', L0 + LW, 214, 15, { ax: 1, bold: true, color: GOLD }));
  refs.progressBar = fillBar(w, b, 'ProgressBar', 0, 194, LW, 10, '#7bd66a');
  refs.listArea = w.node('ListArea', b, { y: -8, w: LW + 12, h: 380 });
  const tpl = w.node('Templates', b, { active: false });
  refs.templates = tpl;
  const RW = LW - 12;
  // Stage head.
  const head = w.node('StageHead', tpl, { w: RW, h: 46 });
  label(w, head, 'Arrow', '▼', -RW / 2 + 8, 6, 14, { bold: true, color: GOLD });
  label(w, head, 'Title', 'BEFORE WAVE 30', -RW / 2 + 26, 6, 17, { ax: 0, bold: true, color: GOLD });
  label(w, head, 'Note', 'Build the castle', -RW / 2 + 26, -13, 13, { ax: 0, bold: true, color: '#c9cfe6' });
  const ct = w.node('Count', head, { x: RW / 2 - 40, y: 4, w: 80, h: 22 });
  sliced(w, ct, 'Bg', { path: 'sprites/ui/info_tag', scale: 1 }, 0, 0, 80, 22, hex('#3f8f5b'));
  label(w, ct, 'Label', '10 / 10', 0, 0, 13, { bold: true });
  // Card background (code sizes it; y = top edge).
  const card = w.node('Card', tpl, { w: RW, h: 10 });
  sliced(w, card, 'Bg', tile, 0, -40, RW, 80);
  // Goal row (inside a card, y = row centre).
  const RH = 58, IW = RW - 36;
  const row = w.node('GoalRow', tpl, { w: IW, h: RH });
  const chk = box(w, row, 'Check', -IW / 2 + 12, 0, 22, 22, hex('#e8ecff'));
  box(w, chk, 'Inner', 0, 0, 18, 18, hex('#2b3352'));
  w.sprite(w.node('Tick', chk, { w: 20, h: 20 }), frameUuid('sprites/ui/check_tick'));
  label(w, row, 'Title', 'Enemy armor of wave 143', -IW / 2 + 38, 10, 16, { ax: 0, bold: true, outline: OUT });
  label(w, row, 'Detail', 'Physical 157/100 - Magic 163/100', -IW / 2 + 38, -12, 13, { ax: 0, bold: true, color: '#e0e4f4', outline: OUT });
  const stars = w.node('Stars', row, { x: IW / 2 - 50, w: 100, h: 30 });
  label(w, stars, 'Label', '*****', 0, 0, 17, { bold: true, color: '#ffd35a', outline: OUT });
  w.sprite(w.node('Dot', row, { x: -IW / 2 + 22, y: 10, w: 14, h: 14 }), frameUuid('sprites/ui/red_dot'));
  box(w, row, 'Divider', 0, -RH / 2, IW, 2, hex('#c9d2ec', 90));
  // Tooltip of the priority stars.
  const tip = w.node('Tooltip', tpl, { w: 300, h: 60 });
  box(w, tip, 'Border', 0, 0, 300, 60, hex(GOLD));
  box(w, tip, 'Fill', 0, 0, 296, 56, hex('#1b1f3f'));
  label(w, tip, 'Label', 'Priority 5 / 5: do it first.', -138, 20, 14, { ax: 0, ay: 1, width: 276, align: 0, bold: true, lineHeight: 18 });
  refs.buttonBar = w.node('ButtonBar', b, { y: -H / 2 + 36, w: W - 40, h: 44 });
  w.widget(refs.buttonBar, { left: 20, right: 20, bottom: 14 });
  save(w, 'popups/GuideWindow', p.root, 'GuideWindowView', 'popups', refs);
}

/**
 * Sharp Eye (battlefield button, popups/SharpEye), filled by views/SharpEye.ts: status badge, role line, wave title,
 * summary card (Cell0..4: Caption / Value), roster title with sort tags (Sort0..3), roster list (RosterArea, scroll
 * list made in code) from the inactive templates: EnemyCard (Bg, IconFrame/Icon, Name, Sub, Hp, Gold, Tag, Arrow,
 * Details with Stat0..3) and Section (Head, Body) for the expanded card / the help card.
 */
function sharpEyePopup() {
  const W = 800, H = 540;
  const w = new PrefabWriter('SharpEye');
  const p = popup(w, 'SharpEye', 'Sharp Eye', W, H);
  const refs = p.refs, b = p.box;
  refs.veil = w.objs[p.root]._children.map(r => r.__id__).find(i => w.objs[i]._name === 'Veil');
  const tile = { path: 'sprites/ui/info_tile', scale: 1 };
  const tag = { path: 'sprites/ui/info_tag', scale: 1 };
  const GOLD = '#f2c14e';
  const OUT = { color: hex('#131549'), width: 2 };
  refs.statusBadge = sliced(w, b, 'StatusBadge', { path: 'sprites/ui/info_badge', scale: 1.5 }, W / 2 - 100, H / 2 - 34, 150, 32, hex('#ff9a8a'));
  refs.statusText = lab(w, label(w, b, 'StatusText', 'NEXT WAVE', W / 2 - 100, H / 2 - 34, 15, { bold: true, color: '#131549' }));
  refs.role = lab(w, label(w, b, 'Role', 'BATTLE INTELLIGENCE', 0, H / 2 - 50, 13, { bold: true, color: '#d9c38a' }));
  const L0 = -W / 2 + 34, LW = W - 68;
  refs.waveTitle = lab(w, label(w, b, 'WaveTitle', 'WAVE 143', L0, 200, 19, { ax: 0, bold: true, color: GOLD }));
  // Summary card: 5 cells side by side.
  refs.summary = w.node('Summary', b, { x: 0, y: 150, w: LW, h: 70 });
  sliced(w, refs.summary, 'Bg', tile, 0, 0, LW, 70);
  const CW = (LW - 30) / 5;
  for (let i = 0; i < 5; i++) {
    const c = w.node('Cell' + i, refs.summary, { x: -LW / 2 + 15 + i * CW, w: CW, h: 60, ax: 0 });
    label(w, c, 'Caption', 'Final damage reduction', 6, 13, 12, { ax: 0, bold: true, color: '#e8ecff', outline: OUT });
    label(w, c, 'Value', '70%', 6, -10, 21, { ax: 0, bold: true, outline: OUT });
  }
  refs.rosterTitle = lab(w, label(w, b, 'RosterTitle', 'ENEMY ROSTER', L0, 96, 17, { ax: 0, bold: true, color: GOLD }));
  box(w, b, 'RosterLine', 0, 82, LW, 2, hex(GOLD, 110));
  refs.sort = w.node('Sort', b, { x: L0 + LW - 2 * 92, y: 98, w: 4 * 92, h: 24 });
  for (let i = 0; i < 4; i++) {
    const t = w.node('Sort' + i, refs.sort, { x: -2 * 92 + 44 + i * 92, w: 86, h: 22 });
    sliced(w, t, 'Bg', tag, 0, 0, 86, 22, hex('#4a5580'));
    label(w, t, 'Label', 'COUNT', 0, 0, 12, { bold: true });
    w.button(t);
  }
  refs.rosterArea = w.node('RosterArea', b, { y: -66, w: LW + 12, h: 282 });
  // Templates.
  const tpl = w.node('Templates', b, { active: false });
  refs.templates = tpl;
  const RW = LW - 12;
  const card = w.node('EnemyCard', tpl, { w: RW, h: 76 });            // y = top edge
  sliced(w, card, 'Bg', tile, 0, -38, RW, 76);
  const fr = w.node('IconFrame', card, { x: -RW / 2 + 46, y: -38, w: 58, h: 58 });
  sliced(w, fr, 'Bg', { path: 'sprites/ui/hero_list_bg', scale: 1 }, 0, 0, 58, 58);
  w.sprite(w.node('Icon', fr, { w: 50, h: 50 }), null);
  label(w, card, 'Name', 'Undead Mage', -RW / 2 + 86, -18, 17, { ax: 0, bold: true, outline: OUT });
  label(w, card, 'Sub', '~39 enemies - Walking', -RW / 2 + 86, -38, 13, { ax: 0, bold: true, color: '#e8ecff', outline: OUT });
  label(w, card, 'Hp', 'HP 6.8M', -RW / 2 + 86, -57, 13, { ax: 0, bold: true, color: '#ffb3a8', outline: OUT });
  label(w, card, 'Gold', 'Gold 282', RW / 2 - 50, -57, 13, { ax: 1, bold: true, color: '#ffd76a', outline: OUT });
  const tg = w.node('Tag', card, { x: RW / 2 - 110, y: -20, w: 100, h: 22 });
  sliced(w, tg, 'Bg', tag, 0, 0, 100, 22, hex('#b0413e'));
  label(w, tg, 'Label', 'DANGEROUS', 0, 0, 12, { bold: true });
  label(w, card, 'Arrow', '▼', RW / 2 - 24, -38, 15, { bold: true, color: GOLD, outline: OUT });
  const det = w.node('Details', card, { y: -76, w: RW, h: 10, active: false });   // y = top edge of the expanded part
  box(w, det, 'Line', 0, -2, RW - 36, 2, hex('#c9d2ec', 90));
  const SW = (RW - 36) / 4;
  for (let i = 0; i < 4; i++) {
    const c = w.node('Stat' + i, det, { x: -(RW - 36) / 2 + i * SW, y: -28, w: SW, h: 44, ax: 0 });
    label(w, c, 'Value', '6.8M', 0, 8, 20, { ax: 0, bold: true, outline: OUT });
    label(w, c, 'Caption', 'HP', 0, -13, 12, { ax: 0, bold: true, color: '#e8ecff', outline: OUT });
  }
  const sec = w.node('Section', tpl, { w: RW - 36, h: 20 });          // y = top edge
  label(w, sec, 'Head', 'DEFENSE', -(RW - 36) / 2, -9, 14, { ax: 0, bold: true, color: GOLD, outline: OUT });
  label(w, sec, 'Body', 'Physical 70', -(RW - 36) / 2, -22, 14, { ax: 0, ay: 1, width: RW - 36, align: 0, bold: true, lineHeight: 19, outline: OUT });
  refs.buttonBar = w.node('ButtonBar', b, { y: -H / 2 + 36, w: W - 40, h: 44 });
  w.widget(refs.buttonBar, { left: 20, right: 20, bottom: 14 });
  save(w, 'popups/SharpEye', p.root, 'SharpEyeView', 'popups', refs);
}

/**
 * All buffs window (Base window "View all buffs", popups/BuffList), filled by views/BuffListWindow.ts: role line,
 * count badge, column heads (name / research / heroes / total), a scroll list (ListArea) built from the inactive
 * templates GroupHead (Title, Count), Card (Bg, y = top edge) and BuffRow (Name, Research, Heroes, Total, Divider).
 */
function buffListPopup() {
  const W = 800, H = 540;
  const w = new PrefabWriter('BuffList');
  const p = popup(w, 'BuffList', 'All Buffs', W, H);
  const refs = p.refs, b = p.box;
  refs.veil = w.objs[p.root]._children.map(r => r.__id__).find(i => w.objs[i]._name === 'Veil');
  const tile = { path: 'sprites/ui/info_tile', scale: 1 };
  const GOLD = '#f2c14e';
  const OUT = { color: hex('#131549'), width: 2 };
  refs.countBadge = sliced(w, b, 'CountBadge', { path: 'sprites/ui/info_badge', scale: 1.5 }, W / 2 - 100, H / 2 - 34, 150, 32, hex('#8fe07e'));
  refs.countText = lab(w, label(w, b, 'CountText', '42 BUFFS', W / 2 - 100, H / 2 - 34, 15, { bold: true, color: '#131549' }));
  refs.role = lab(w, label(w, b, 'Role', 'RESEARCH + HEROES', 0, H / 2 - 50, 13, { bold: true, color: '#d9c38a' }));
  const L0 = -W / 2 + 34, LW = W - 68, RW = LW - 12, IW = RW - 36;
  // Column x (centres of the number columns, from the right edge of a row).
  const CX = [IW / 2 - 250, IW / 2 - 150, IW / 2 - 40];
  refs.heads = w.node('Heads', b, { y: 204, w: IW, h: 24 });
  label(w, refs.heads, 'Name', 'BUFF', -IW / 2, 0, 14, { ax: 0, bold: true, color: GOLD });
  label(w, refs.heads, 'Research', 'RESEARCH', CX[0], 0, 14, { bold: true, color: GOLD });
  label(w, refs.heads, 'Heroes', 'HEROES', CX[1], 0, 14, { bold: true, color: GOLD });
  label(w, refs.heads, 'Total', 'TOTAL', CX[2], 0, 14, { bold: true, color: GOLD });
  box(w, b, 'HeadLine', 0, 190, LW, 2, hex(GOLD, 110));
  refs.listArea = w.node('ListArea', b, { y: -8, w: LW + 12, h: 384 });
  const tpl = w.node('Templates', b, { active: false });
  refs.templates = tpl;
  const head = w.node('GroupHead', tpl, { w: RW, h: 34 });
  label(w, head, 'Title', 'OFFENSE', -RW / 2 + 4, 0, 17, { ax: 0, bold: true, color: GOLD });
  label(w, head, 'Count', '6', RW / 2 - 4, 0, 14, { ax: 1, bold: true, color: '#c9cfe6' });
  const card = w.node('Card', tpl, { w: RW, h: 10 });
  sliced(w, card, 'Bg', tile, 0, -40, RW, 80);
  const RH = 32;
  const row = w.node('BuffRow', tpl, { w: IW, h: RH });
  label(w, row, 'Name', 'Tower damage', -IW / 2, 0, 15, { ax: 0, bold: true, outline: OUT });
  label(w, row, 'Research', '+20%', CX[0], 0, 15, { bold: true, color: '#c9e6ff', outline: OUT });
  label(w, row, 'Heroes', '+25%', CX[1], 0, 15, { bold: true, color: '#ffd98a', outline: OUT });
  label(w, row, 'Total', '+45%', CX[2], 0, 16, { bold: true, color: '#8ff07e', outline: OUT });
  box(w, row, 'Divider', 0, -RH / 2, IW, 2, hex('#c9d2ec', 70));
  refs.buttonBar = w.node('ButtonBar', b, { y: -H / 2 + 36, w: W - 40, h: 44 });
  w.widget(refs.buttonBar, { left: 20, right: 20, bottom: 14 });
  save(w, 'popups/BuffList', p.root, 'BuffListView', 'popups', refs);
}

/**
 * "Wave N cleared!" window (popups/WaveStats), filled by views/WaveStatsWindow.ts. Top: Battle Summary card
 * (RewardRow copies: gold from kills, Energy Cores, Crystals of Life) and the info card (production with icons,
 * autosave line, time / kills / damage dealt). Towers table (TowerRow copies, the card grows with the rows) and the
 * Effects table (EffectRow copies: rank badge, share bar; code moves the Effects section under the Towers
 * card, then every section into the ScrollArea list). Same pictures as popups/TowerInfo (info_tile, stat_* icons).
 */
function waveStatsPopup() {
  const W = 980, H = 560;
  const w = new PrefabWriter('WaveStats');
  const p = popup(w, 'WaveStats', 'Wave 160 cleared!', W, H);
  const refs = p.refs, b = p.box;
  refs.veil = w.objs[p.root]._children.map(r => r.__id__).find(i => w.objs[i]._name === 'Veil');
  const tile = { path: 'sprites/ui/info_tile', scale: 1 };
  const GOLD = '#f2c14e';
  const OUT = { color: hex('#131549'), width: 2 };
  const L0 = -W / 2 + 34, IW = W - 68;
  const statIcon = (parent, name, key, x, y, k) => { const n = w.node(name, parent, { x, y, w: 16, h: 16, sx: k }); w.sprite(n, frameUuid('sprites/ui/stat_' + key)); return n; };
  const head = (name, text, key, y) => {
    const n = w.node(name, b, { x: 0, y, w: IW, h: 30 });
    statIcon(n, 'Icon', key, -IW / 2 + 14, 0, 1.75);
    label(w, n, 'Title', text, -IW / 2 + 36, 0, 18, { ax: 0, bold: true, color: GOLD });
    box(w, n, 'Line', 0, -15, IW, 2, hex(GOLD, 110));
    return n;
  };
  // Battle Summary (left) and the info card (right).
  const CW = IW / 2 - 8;
  refs.summaryHead = head('SummaryHead', 'BATTLE SUMMARY', 'damage', 238);
  refs.rewards = w.node('Rewards', b, { x: L0 + CW / 2, y: 176, w: CW, h: 88 });
  sliced(w, refs.rewards, 'Bg', tile, 0, 0, CW, 88);
  const info = refs.info = w.node('Info', b, { x: W / 2 - 34 - CW / 2, y: 176, w: CW, h: 88 });
  sliced(w, info, 'Bg', tile, 0, 0, CW, 88);
  const IL = -CW / 2 + 18;
  refs.prodLabel = lab(w, label(w, info, 'ProdLabel', 'Production:', IL, 28, 15, { ax: 0, bold: true, outline: OUT }));
  refs.prodCost = w.node('ProdCost', info, { x: IL + 110, y: 28, w: CW - 140, h: 26, ax: 0 });
  box(w, info, 'Divider1', 0, 14, CW - 30, 2, hex('#c9d2ec', 70));
  const tick = w.node('SavedIcon', info, { x: IL + 10, y: 0, w: 20, h: 20 });
  w.sprite(tick, frameUuid('sprites/ui/check_tick'));
  refs.savedText = lab(w, label(w, info, 'SavedText', 'Progress saved automatically.', IL + 28, 0, 15, { ax: 0, bold: true, color: '#e6e9f5', outline: OUT }));
  box(w, info, 'Divider2', 0, -14, CW - 30, 2, hex('#c9d2ec', 70));
  refs.statLine = w.node('StatLine', info, { x: 0, y: -28, w: CW - 36, h: 26 });
  [['Time', 'speed', 'Time: 103 s'], ['Kills', 'crit', 'Kills: 980'], ['Damage', 'explosion', 'Damage dealt: 10.96B']].forEach(([n, k, t], i) => {
    const it = w.node(n, refs.statLine, { x: -(CW - 36) / 2 + i * 130, w: 120, h: 26, ax: 0 });
    statIcon(it, 'Icon', k, 9, 0, 1.25);
    label(w, it, 'Label', t, 22, 0, 15, { ax: 0, bold: true, outline: OUT });
  });
  // Towers table.
  refs.towersHead = head('TowersHead', 'TOWERS', 'shield', 114);
  const tc = refs.towersCard = w.node('TowersCard', b, { y: 96, w: IW, h: 10 });
  sliced(w, tc, 'Bg', tile, 0, -80, IW, 160);
  const TX = { icon: -IW / 2 + 30, name: -IW / 2 + 52, count: -150, damage: -10, share: 130, shots: 260, hit: 385 };
  const th = refs.towerHeads = w.node('TowerHeads', tc, { y: -16, w: IW, h: 24 });
  [['Count', 'COUNT', 'shield', TX.count], ['Damage', 'DAMAGE', 'damage', TX.damage], ['Share', 'SHARE', 'aura', TX.share],
   ['Shots', 'SHOTS', 'target', TX.shots], ['Hit', 'HIT RATE', 'crit', TX.hit]].forEach(([n, t, k, x]) => {
    const c = w.node(n, th, { x, w: 100, h: 26 });
    statIcon(c, 'Icon', k, -40, 0, 1.25);
    label(w, c, 'Label', t, 10, 0, 14, { bold: true, color: GOLD, outline: OUT });
  });
  label(w, th, 'Tower', 'TOWER', TX.name, 0, 14, { ax: 0, bold: true, color: GOLD, outline: OUT });
  box(w, th, 'Line', 0, -13, IW - 30, 2, hex(GOLD, 110));
  // Effects table: every row is shown (the whole window scrolls, ScrollArea).
  refs.effectsHead = head('EffectsHead', 'EFFECTS', 'explosion', -86);
  const ec = refs.effectsCard = w.node('EffectsCard', b, { y: -104, w: IW, h: 10 });
  sliced(w, ec, 'Bg', tile, 0, -55, IW, 110);
  const EW = IW - 24;
  const EX = { rank: -EW / 2 + 30, name: -EW / 2 + 46, trig: 0, res: 105, dmg: 205, share: 280, bar: 318, barW: 112 };
  const hh = w.node('EffectHeads', ec, { y: -15, w: EW, h: 22 });
  label(w, hh, 'Name', 'EFFECT', -EW / 2 + 8, 0, 14, { ax: 0, bold: true, color: GOLD, outline: OUT });
  label(w, hh, 'Triggered', 'TRIGGERED', EX.trig, 0, 14, { bold: true, color: GOLD, outline: OUT });
  label(w, hh, 'Resisted', 'RESISTED', EX.res, 0, 14, { bold: true, color: GOLD, outline: OUT });
  label(w, hh, 'Damage', 'DAMAGE', EX.dmg, 0, 14, { bold: true, color: GOLD, outline: OUT });
  label(w, hh, 'Share', 'SHARE', EX.share, 0, 14, { bold: true, color: GOLD, outline: OUT });
  box(w, hh, 'Line', 0, -12, EW - 8, 2, hex(GOLD, 110));
  // Templates (inactive): copied by code.
  const tpl = refs.templates = w.node('Templates', b, { active: false });
  const rr = w.node('RewardRow', tpl, { w: CW - 36, h: 28 });
  label(w, rr, 'Label', 'Gold from kills:', -(CW - 36) / 2, 0, 15, { ax: 0, bold: true, outline: OUT });
  w.sprite(w.node('Icon', rr, { x: (CW - 36) / 2 - 120, w: 24, h: 24 }), frameUuid('sprites/ui/icon_gold'));
  label(w, rr, 'Amount', '441,796', (CW - 36) / 2 - 104, 0, 17, { ax: 0, bold: true, color: '#ffe08a', outline: OUT });
  const RH = 20;
  const tr = w.node('TowerRow', tpl, { w: IW - 24, h: RH });
  box(w, tr, 'Shade', 0, 0, IW - 24, RH, [19, 21, 73, 45]);
  w.sprite(w.node('Icon', tr, { x: TX.icon, w: 24, h: 24 }), null);
  label(w, tr, 'Name', 'Crossbow', TX.name, 0, 14, { ax: 0, bold: true, outline: OUT });
  label(w, tr, 'Count', '10', TX.count + 10, 0, 14, { bold: true, outline: OUT });
  label(w, tr, 'Damage', '3.89B', TX.damage + 10, 0, 14, { bold: true, outline: OUT });
  label(w, tr, 'Share', '35.5%', TX.share + 10, 0, 14, { bold: true, color: '#ffd98a', outline: OUT });
  label(w, tr, 'Shots', '4938', TX.shots + 10, 0, 14, { bold: true, outline: OUT });
  label(w, tr, 'Hit', '88.5%', TX.hit + 10, 0, 14, { bold: true, color: '#8ff07e', outline: OUT });
  const ER = 22;
  const er = w.node('EffectRow', tpl, { w: EW, h: ER });
  box(w, er, 'Shade', 0, 0, EW, ER, [19, 21, 73, 45]);
  label(w, er, 'Name', 'Piercing Bolt (max HP)', EX.name, 0, 14, { ax: 0, bold: true, outline: OUT });
  label(w, er, 'Triggered', '20.7K', EX.trig, 0, 14, { bold: true, outline: OUT });
  label(w, er, 'Resisted', '-', EX.res, 0, 14, { bold: true, outline: OUT });
  label(w, er, 'Damage', '1.66B', EX.dmg, 0, 14, { bold: true, outline: OUT });
  label(w, er, 'Share', '15.2%', EX.share, 0, 14, { bold: true, color: '#ffd98a', outline: OUT });
  // Share bar (fill width = share / biggest share; color of the tower) and the top 3 rank badge.
  const bar = box(w, er, 'Bar', EX.bar, 0, EX.barW, 10, hex('#131549', 120), { ax: 0 });
  box(w, bar, 'Fill', 0, 0, EX.barW * 0.6, 10, hex('#f2c14e'), { ax: 0 });
  const rk = w.node('Rank', er, { x: EX.rank, w: 20, h: 20 });
  sliced(w, rk, 'Bg', { path: 'sprites/ui/info_tag', scale: 0.5 }, 0, 0, 20, 20, hex('#f2c14e'));
  label(w, rk, 'Label', '1', 0, 0, 13, { bold: true, color: '#131549' });
  // Tower group of the Effects table (tap = collapse / expand): arrow, picture, name, totals, share bar.
  const GH = 26;
  const gr = w.node('GroupRow', tpl, { w: EW, h: GH });
  box(w, gr, 'Shade', 0, 0, EW, GH, hex('#1b1f5a', 150));
  label(w, gr, 'Arrow', '\u25BC', -EW / 2 + 12, 0, 12, { bold: true, color: GOLD });
  w.sprite(w.node('Icon', gr, { x: -EW / 2 + 36, w: 24, h: 24 }), null);
  label(w, gr, 'Name', 'Crossbow', -EW / 2 + 54, 0, 16, { ax: 0, bold: true, color: GOLD, outline: OUT });
  label(w, gr, 'Count', '9 effects', -EW / 2 + 200, 0, 12, { ax: 0, bold: true, color: '#c9cfe6', outline: OUT });
  label(w, gr, 'Damage', '2.25B', EX.dmg, 0, 15, { bold: true, color: GOLD, outline: OUT });
  label(w, gr, 'Share', '33.2%', EX.share, 0, 15, { bold: true, color: GOLD, outline: OUT });
  const gbar = box(w, gr, 'Bar', EX.bar, 0, EX.barW, 12, hex('#131549', 140), { ax: 0 });
  box(w, gbar, 'Fill', 0, 0, EX.barW * 0.6, 12, hex('#f2c14e'), { ax: 0 });
  // Tooltip of an effect row (tap the row): title + text, sized by code.
  const tip = w.node('Tooltip', tpl, { w: 440, h: 90 });
  box(w, tip, 'Border', 0, 0, 440, 90, hex(GOLD));
  box(w, tip, 'Fill', 0, 0, 436, 86, hex('#1b1f3f'));
  label(w, tip, 'Title', 'Piercing Bolt (max HP)', -206, 30, 15, { ax: 0, bold: true, color: GOLD });
  label(w, tip, 'Body', 'Description.', -206, 16, 13, { ax: 0, ay: 1, width: 412, align: 0, bold: true, lineHeight: 17 });
  // Tower pictures of the tables (sprites/ui/tower_icon_*, tools/ui/make_tower_icons.py), copied by code.
  refs.towerIcons = w.node('TowerIcons', b, { active: false });
  for (const k of ['crossbow', 'crystal', 'catapult', 'halo', 'ballista', 'skill']) w.sprite(w.node(k, refs.towerIcons, { w: 48, h: 48 }), frameUuid('sprites/ui/tower_icon_' + k));
  // Footnote (bottom left) and the Close button.
  refs.note = lab(w, label(w, b, 'Note', 'Damage = HP removed.', L0, -H / 2 + 50, 11, { ax: 0, ay: 1, width: 330, align: 0, color: '#9aa0b8', lineHeight: 13 }));
  // Scroll area of the whole content (code moves the sections into its list).
  refs.scrollArea = w.node('ScrollArea', b, { y: 18, w: W - 40, h: 476 });
  refs.buttonBar = w.node('ButtonBar', b, { y: -H / 2 + 36, w: 200, h: 44 });
  save(w, 'popups/WaveStats', p.root, 'WaveStatsView', 'popups', refs);
}

/**
 * Promotion 5 -> 6 stars (popups/HeroPromote, views/HeroPromoteWindow.ts), like the user's reference picture:
 * card on the left ("5★ → 6★" above it, a note under it); on the right the title, the 5 Stars / 6 Stars buff
 * boxes (rows made in code), the 6-star unlocks, the required materials (Crystal of Life, Energy Core, Soul
 * Fragment: have / need), the gold cost and the Upgrade button.
 */
function heroPromotePopup() {
  const W = 980, H = 560;
  const w = new PrefabWriter('HeroPromote');
  const p = popup(w, 'HeroPromote', 'Hero Promotion', W, H);
  const refs = p.refs, b = p.box;
  refs.veil = w.objs[p.root]._children.map(r => r.__id__).find(i => w.objs[i]._name === 'Veil');
  const tile = { path: 'sprites/ui/info_tile', scale: 1 };
  const GOLD = '#f2c14e', SOFT = '#e6e9f5';
  const OUT = { color: hex('#131549'), width: 2 };
  const statIcon = (parent, name, key, x, y, k) => { const n = w.node(name, parent, { x, y, w: 16, h: 16, sx: k }); w.sprite(n, frameUuid('sprites/ui/stat_' + key)); return n; };
  // Left: stars line, card, note.
  const CW = 250, CH = Math.round(CW * 408 / 288), CX = -W / 2 + 34 + CW / 2;
  refs.starsLine = lab(w, label(w, b, 'StarsLine', '5★ → 6★', CX, 214, 26, { bold: true, color: GOLD, outline: OUT }));
  refs.art = w.node('Art', b, { x: CX, y: 14, w: CW, h: CH });
  refs.noteCard = w.node('NoteCard', b, { x: CX, y: -228, w: CW + 10, h: 50 });
  sliced(w, refs.noteCard, 'Bg', tile, 0, 0, CW + 10, 50, hex('#9aa3c7'));
  refs.note = lab(w, label(w, refs.noteCard, 'Label', 'Each buff grows by a random 20-30%.', 0, 0, 13, { width: CW - 10, bold: true, outline: OUT }));
  // Right column.
  const RX0 = CX + CW / 2 + 26, RW = W / 2 - 34 - RX0, RC = RX0 + RW / 2;
  refs.heading = lab(w, label(w, b, 'Heading', 'UPGRADE TO 6 STARS', RC, 222, 24, { bold: true, color: GOLD, outline: OUT }));
  refs.subheading = lab(w, label(w, b, 'Subheading', 'The hero will be greatly enhanced!', RC, 194, 15, { bold: true, color: SOFT }));
  const BW = (RW - 44) / 2, BH = 150, BY = 102;
  const boxN = (name, x, title) => {
    const n = w.node(name, b, { x, y: BY, w: BW, h: BH });
    sliced(w, n, 'Bg', tile, 0, 0, BW, BH);
    label(w, n, 'Title', title, 0, BH / 2 - 16, 17, { bold: true, color: GOLD, outline: OUT });
    label(w, n, 'Stars', '★★★★★', 0, BH / 2 - 38, 18, { bold: true, color: '#ffd84a', outline: OUT });
    box(w, n, 'Line', 0, BH / 2 - 52, BW - 24, 2, hex(GOLD, 110));
    w.node('Rows', n, { y: BH / 2 - 60, w: BW - 28, h: 10 });
    return n;
  };
  refs.fromBox = boxN('FromBox', RX0 + BW / 2, '5 Stars');
  refs.toBox = boxN('ToBox', RX0 + RW - BW / 2, '6 Stars');
  label(w, b, 'Arrow', '»', RC, BY, 34, { bold: true, color: GOLD, outline: OUT });
  // 6-star unlocks.
  const uh = w.node('UnlocksHead', b, { x: RC, y: 8, w: RW, h: 26 });
  statIcon(uh, 'Icon', 'aura', -RW / 2 + 12, 0, 1.5);
  refs.unlocksTitle = lab(w, label(w, uh, 'Title', '6-STAR UNLOCKS', -RW / 2 + 30, 0, 17, { ax: 0, bold: true, color: GOLD, outline: OUT }));
  box(w, uh, 'Line', 0, -14, RW, 2, hex(GOLD, 110));
  refs.unlocks = lab(w, label(w, b, 'Unlocks', '• 1 new random buff', RX0 + 8, -10, 14, { ax: 0, ay: 1, width: RW - 16, align: 0, bold: true, color: SOFT, lineHeight: 18 }));
  // Required materials.
  const mh = w.node('MaterialsHead', b, { x: RC, y: -96, w: RW, h: 26 });
  statIcon(mh, 'Icon', 'shield', -RW / 2 + 12, 0, 1.5);
  refs.materialsTitle = lab(w, label(w, mh, 'Title', 'REQUIRED MATERIALS', -RW / 2 + 30, 0, 17, { ax: 0, bold: true, color: GOLD, outline: OUT }));
  box(w, mh, 'Line', 0, -14, RW, 2, hex(GOLD, 110));
  refs.materials = w.node('Materials', b, { x: RC, y: -150, w: RW, h: 80 });
  sliced(w, refs.materials, 'Bg', tile, 0, 0, RW, 80);
  ['Crystal', 'Core', 'Soul'].forEach((n, i) => {
    const m = w.node(n, refs.materials, { x: (i - 1) * RW / 3, w: RW / 3, h: 76 });
    w.node('Icon', m, { x: -RW / 6 + 34, w: 40, h: 40 });
    label(w, m, 'Name', n, -RW / 6 + 62, 12, 14, { ax: 0, bold: true, outline: OUT });
    label(w, m, 'Amount', '120 / 100', -RW / 6 + 62, -12, 16, { ax: 0, bold: true, color: '#8ff07e', outline: OUT });
    if (i > 0) box(w, m, 'Divider', -RW / 6, 0, 2, 56, hex('#c9d2ec', 80));
  });
  // Cost and Upgrade button.
  refs.costCard = w.node('CostCard', b, { x: RX0 + 150, y: -232, w: 300, h: 50 });
  sliced(w, refs.costCard, 'Bg', tile, 0, 0, 300, 50, hex('#9aa3c7'));
  label(w, refs.costCard, 'Label', 'Cost:', -110, 0, 16, { ax: 0, bold: true, color: GOLD, outline: OUT });
  w.node('Icon', refs.costCard, { x: -125, w: 26, h: 26 });
  refs.costAmount = lab(w, label(w, refs.costCard, 'Amount', '500,000', 130, 0, 20, { ax: 1, bold: true, outline: OUT }));
  refs.buttonBar = w.node('ButtonBar', b, { x: RX0 + RW - 120, y: -232, w: 240, h: 52 });
  save(w, 'popups/HeroPromote', p.root, 'HeroPromoteView', 'popups', refs);
}

/**
 * Result of the promotion to 6 stars (popups/HeroUpgraded, views/HeroPromoteWindow.ts): card with "6★", the
 * buffs before → after (rows made in code), the new buff and the other unlocks, Confirm.
 */
function heroUpgradedPopup() {
  const W = 900, H = 540;
  const w = new PrefabWriter('HeroUpgraded');
  const p = popup(w, 'HeroUpgraded', 'Hero Upgrade', W, H);
  const refs = p.refs, b = p.box;
  refs.veil = w.objs[p.root]._children.map(r => r.__id__).find(i => w.objs[i]._name === 'Veil');
  const tile = { path: 'sprites/ui/info_tile', scale: 1 };
  const GOLD = '#f2c14e', SOFT = '#e6e9f5';
  const OUT = { color: hex('#131549'), width: 2 };
  const statIcon = (parent, name, key, x, y, k) => { const n = w.node(name, parent, { x, y, w: 16, h: 16, sx: k }); w.sprite(n, frameUuid('sprites/ui/stat_' + key)); return n; };
  const CW = 240, CH = Math.round(CW * 408 / 288), CX = -W / 2 + 34 + CW / 2;
  refs.starsLine = lab(w, label(w, b, 'StarsLine', '6★', CX, 206, 30, { bold: true, color: GOLD, outline: OUT }));
  refs.art = w.node('Art', b, { x: CX, y: 8, w: CW, h: CH });
  const RX0 = CX + CW / 2 + 30, RW = W / 2 - 34 - RX0, RC = RX0 + RW / 2;
  refs.heading = lab(w, label(w, b, 'Heading', '6-STAR UPGRADE COMPLETE!', RC, 210, 24, { bold: true, color: GOLD, outline: OUT }));
  const ah = w.node('AttrHead', b, { x: RC, y: 170, w: RW, h: 26 });
  statIcon(ah, 'Icon', 'aura', -RW / 2 + 12, 0, 1.5);
  refs.attrTitle = lab(w, label(w, ah, 'Title', 'ATTRIBUTES INCREASED', -RW / 2 + 30, 0, 17, { ax: 0, bold: true, color: GOLD, outline: OUT }));
  box(w, ah, 'Line', 0, -14, RW, 2, hex(GOLD, 110));
  refs.rows = w.node('Rows', b, { x: RC, y: 150, w: RW, h: 10 });
  const tpl = refs.templates = w.node('Templates', b, { active: false });
  const row = w.node('Row', tpl, { w: RW, h: 26 });
  box(w, row, 'Shade', 0, 0, RW, 26, [19, 21, 73, 70]);
  label(w, row, 'Name', 'Gold production', -RW / 2 + 12, 0, 15, { ax: 0, bold: true, outline: OUT });
  label(w, row, 'Old', '+18%', RW / 2 - 150, 0, 15, { ax: 1, bold: true, color: '#c9cfe6', outline: OUT });
  label(w, row, 'Arrow', '→', RW / 2 - 124, 0, 15, { bold: true, color: GOLD, outline: OUT });
  label(w, row, 'New', '+22.5%', RW / 2 - 12, 0, 17, { ax: 1, bold: true, color: '#8ff07e', outline: OUT });
  // New unlocks card (its y is set under the rows by code).
  refs.unlockCard = w.node('UnlockCard', b, { x: RC, y: -110, w: RW, h: 130 });
  sliced(w, refs.unlockCard, 'Bg', tile, 0, 0, RW, 130);
  refs.unlockTitle = lab(w, label(w, refs.unlockCard, 'Title', 'NEW UNLOCK', 0, 48, 18, { bold: true, color: GOLD, outline: OUT }));
  w.sprite(w.node('Icon', refs.unlockCard, { x: -RW / 2 + 50, y: 4, w: 64, h: 64 }), null);
  refs.newBuff = lab(w, label(w, refs.unlockCard, 'NewBuff', 'Tower damage +5%', -RW / 2 + 96, 20, 18, { ax: 0, bold: true, color: '#8ff07e', outline: OUT }));
  refs.unlockText = lab(w, label(w, refs.unlockCard, 'Text', 'Class formation, equipment slots, deploy.', -RW / 2 + 96, 2, 13, { ax: 0, ay: 1, width: RW - 116, align: 0, bold: true, color: SOFT, lineHeight: 17 }));
  refs.buttonBar = w.node('ButtonBar', b, { y: -H / 2 + 38, w: 220, h: 50 });
  save(w, 'popups/HeroUpgraded', p.root, 'HeroUpgradedView', 'popups', refs);
}

/**
 * Deploy a 6-star hero in a tower / building (popups/HeroDeploy, views/HeroDeploy.ts): subtitle (the place and the
 * rule), then one HeroRow per 6-star hero in a scroll list: animated card, name, where it is now, the buffs that work
 * at this place (left) and its other buffs (kingdom-wide, right), the equipment line and the Deploy / Recall button.
 */
function heroDeployPopup() {
  const W = 880, H = 556;
  const w = new PrefabWriter('HeroDeploy');
  const p = popup(w, 'HeroDeploy', 'Deploy a Hero', W, H);
  const refs = p.refs, b = p.box;
  refs.veil = w.objs[p.root]._children.map(r => r.__id__).find(i => w.objs[i]._name === 'Veil');
  const tile = { path: 'sprites/ui/info_tile', scale: 1 };
  const GOLD = '#f2c14e', SOFT = '#e6e9f5';
  const OUT = { color: hex('#131549'), width: 2 };
  const IW = W - 68;
  refs.subtitle = lab(w, label(w, b, 'Subtitle', 'Crossbow Lv 3: one 6-star hero at most.', 0, H / 2 - 62, 15, { width: IW, bold: true, color: SOFT }));
  refs.listArea = w.node('ListArea', b, { y: -14, w: IW + 8, h: H - 170 });
  refs.empty = lab(w, label(w, b, 'Empty', 'No 6-star hero yet.', 0, 0, 16, { bold: true, color: '#b5adc4' }));
  // Row template: card on the left, texts and button on the right.
  const RH = 196, CW = 124, CH = Math.round(CW * 408 / 288);
  const tpl = refs.templates = w.node('Templates', b, { active: false });
  const row = w.node('HeroRow', tpl, { w: IW, h: RH });
  sliced(w, row, 'Bg', tile, 0, 0, IW, RH - 8);
  box(w, row, 'HereFrame', 0, 0, IW, RH - 8, hex(GOLD, 45));
  const X0 = -IW / 2 + 14;
  w.node('Art', row, { x: X0 + CW / 2, y: 0, w: CW, h: CH });
  const TX = X0 + CW + 18, RX = IW / 2 - 16, colW = (RX - TX - 20) / 2;
  label(w, row, 'Name', 'Nia Emberly', TX, RH / 2 - 26, 19, { ax: 0, bold: true, color: GOLD, outline: OUT });
  label(w, row, 'Stars', '★★★★★★', TX, RH / 2 - 50, 15, { ax: 0, bold: true, color: '#e7a8ff', outline: OUT });
  label(w, row, 'Where', 'Not deployed', TX + 112, RH / 2 - 50, 14, { ax: 0, bold: true, color: '#c9cfe6', outline: OUT });
  w.node('ButtonSlot', row, { x: RX - 70, y: RH / 2 - 36, w: 140, h: 40 });
  box(w, row, 'Line', (TX + RX) / 2, RH / 2 - 66, RX - TX, 2, hex(GOLD, 90));
  label(w, row, 'ActiveTitle', 'WORKS HERE', TX, RH / 2 - 80, 13, { ax: 0, bold: true, color: '#8ff07e', outline: OUT });
  label(w, row, 'Active', '✔ Tower damage +6%', TX, RH / 2 - 92, 14, { ax: 0, ay: 1, width: colW, align: 0, bold: true, color: '#c8ffbe', outline: OUT, lineHeight: 18 });
  label(w, row, 'OtherTitle', 'KINGDOM-WIDE', TX + colW + 20, RH / 2 - 80, 13, { ax: 0, bold: true, color: '#e6e9f5', outline: OUT });
  label(w, row, 'Other', 'Gold production +20%', TX + colW + 20, RH / 2 - 92, 12, { ax: 0, ay: 1, width: colW, align: 0, bold: true, color: '#d0d5e8', outline: OUT, lineHeight: 15 });
  label(w, row, 'Equipment', 'Equipment: none yet', TX, -RH / 2 + 20, 12, { ax: 0, bold: true, color: '#c9cfe6', outline: OUT });
  refs.buttonBar = w.node('ButtonBar', b, { y: -H / 2 + 36, w: 200, h: 44 });
  save(w, 'popups/HeroDeploy', p.root, 'HeroDeployView', 'popups', refs);
}

/**
 * Equipment crafting (popups/Forge, views/ForgeWindow.ts), like the user's reference picture: slot tabs on the
 * left (SlotTab copies), set chips grouped by tower + the set header + the 5 items of the set (ItemRow copies) in the
 * middle, the selected item on the right (picture, name, set, effect, set bonuses 3/5 and 5/5, Raw Gemstones
 * (GemTile copies), material + gold, Craft button).
 */
function forgePopup() {
  const W = 980, H = 560;
  const w = new PrefabWriter('Forge');
  const p = popup(w, 'Forge', 'Craft Equipment', W, H);
  const refs = p.refs, b = p.box;
  refs.veil = w.objs[p.root]._children.map(r => r.__id__).find(i => w.objs[i]._name === 'Veil');
  const tile = { path: 'sprites/ui/info_tile', scale: 1 };
  const GOLD = '#f2c14e', SOFT = '#e6e9f5';
  const OUT = { color: hex('#131549'), width: 2 };
  const L0 = -W / 2 + 34, R0 = W / 2 - 34;
  // Left: slot tabs.
  const LW = 172, LC = L0 + LW / 2;
  refs.slotTitle = lab(w, label(w, b, 'SlotTitle', 'EQUIPMENT TYPE', LC, 226, 15, { bold: true, color: GOLD, outline: OUT }));
  refs.slotTabs = w.node('SlotTabs', b, { x: LC, y: 196, w: LW, h: 10 });
  // Middle: set chips, set header, item list.
  const MX0 = L0 + LW + 12, MW = 372, MC = MX0 + MW / 2;
  refs.chooseTitle = lab(w, label(w, b, 'ChooseTitle', 'CHOOSE EQUIPMENT', MX0, 226, 15, { ax: 0, bold: true, color: GOLD, outline: OUT }));
  refs.chips = w.node('Chips', b, { x: MC, y: 182, w: MW, h: 56 });
  refs.setHeader = w.node('SetHeader', b, { x: MC, y: 132, w: MW, h: 34 });
  sliced(w, refs.setHeader, 'Bg', tile, 0, 0, MW, 34, hex('#7d86b5'));
  refs.setName = lab(w, label(w, refs.setHeader, 'Title', 'Crossbow – Precision Hunter', 0, 0, 16, { bold: true, color: GOLD, outline: OUT }));
  refs.prevSet = w.node('Prev', refs.setHeader, { x: -MW / 2 + 22, w: 40, h: 34 });
  label(w, refs.prevSet, 'Label', '◀', 0, 0, 18, { bold: true, color: GOLD, outline: OUT });
  refs.nextSet = w.node('Next', refs.setHeader, { x: MW / 2 - 22, w: 40, h: 34 });
  label(w, refs.nextSet, 'Label', '▶', 0, 0, 18, { bold: true, color: GOLD, outline: OUT });
  refs.items = w.node('Items', b, { x: MC, y: 106, w: MW, h: 10 });
  // Right: details of the selected item.
  const RX0 = MX0 + MW + 14, RW = R0 - RX0, RC = RX0 + RW / 2;
  const det = refs.detail = w.node('Detail', b, { x: RC, y: 0, w: RW, h: H - 80 });
  sliced(w, det, 'Bg', tile, 0, 0, RW, H - 84, hex('#5d6699'));
  const DL = -RW / 2 + 14;
  const ib = w.node('IconBox', det, { x: DL + 40, y: 198, w: 80, h: 80 });
  box(w, ib, 'Frame', 0, 0, 80, 80, hex(GOLD));
  box(w, ib, 'Fill', 0, 0, 76, 76, hex('#1b1f3f'));
  w.sprite(w.node('Icon', ib, { w: 72, h: 72 }), null);
  refs.itemName = lab(w, label(w, det, 'Name', 'Ballista Bow', DL + 92, 222, 18, { ax: 0, bold: true, color: GOLD, outline: OUT }));
  refs.itemTag = lab(w, label(w, det, 'Tag', 'Crossbow · Weapon', DL + 92, 198, 13, { ax: 0, bold: true, color: '#c8ffbe', outline: OUT }));
  refs.itemSet = lab(w, label(w, det, 'Set', 'Set: Precision Hunter', DL + 92, 176, 13, { ax: 0, bold: true, color: SOFT, outline: OUT }));
  refs.owned = lab(w, label(w, det, 'Owned', 'Owned: 0', DL + 92, 156, 12, { ax: 0, bold: true, color: '#c9cfe6', outline: OUT }));
  box(w, det, 'Line1', 0, 140, RW - 24, 2, hex(GOLD, 100));
  refs.effectTitle = lab(w, label(w, det, 'EffectTitle', 'EQUIPMENT EFFECT', DL, 126, 13, { ax: 0, bold: true, color: GOLD, outline: OUT }));
  refs.effect = lab(w, label(w, det, 'Effect', 'Projectile speed +20%.', DL, 114, 13, { ax: 0, ay: 1, width: RW - 28, align: 0, bold: true, color: SOFT, outline: OUT, lineHeight: 16 }));
  refs.bonusTitle = lab(w, label(w, det, 'BonusTitle', 'SET BONUS', DL, 70, 13, { ax: 0, bold: true, color: GOLD, outline: OUT }));
  refs.bonus = lab(w, label(w, det, 'Bonus', '3/5: ...', DL, 58, 11, { ax: 0, ay: 1, width: RW - 28, align: 0, bold: true, color: SOFT, outline: OUT, lineHeight: 14 }));
  box(w, det, 'Line2', 0, -96, RW - 24, 2, hex(GOLD, 100));
  refs.matTitle = lab(w, label(w, det, 'MatTitle', 'MATERIALS', DL, -108, 13, { ax: 0, bold: true, color: GOLD, outline: OUT }));
  refs.gems = w.node('Gems', det, { y: -142, w: RW - 20, h: 52 });
  refs.resRow = w.node('ResRow', det, { y: -184, w: RW - 20, h: 26 });
  refs.craftBar = w.node('CraftBar', det, { y: -224, w: 220, h: 46 });
  // Templates (inactive).
  const tpl = refs.templates = w.node('Templates', b, { active: false });
  const tab = w.node('SlotTab', tpl, { w: LW, h: 58 });
  sliced(w, tab, 'Bg', tile, 0, 0, LW, 54, hex('#7d86b5'));
  box(w, tab, 'Selected', 0, 0, LW, 54, hex('#b06cff', 120));
  w.sprite(w.node('Icon', tab, { x: -LW / 2 + 30, w: 40, h: 40 }), null);
  label(w, tab, 'Label', 'Weapon', -LW / 2 + 58, 0, 15, { ax: 0, bold: true, outline: OUT });
  const chip = w.node('Chip', tpl, { w: 30, h: 30 });
  box(w, chip, 'Frame', 0, 0, 30, 30, hex(GOLD));
  box(w, chip, 'Fill', 0, 0, 26, 26, hex('#1b1f3f'));
  w.sprite(w.node('Icon', chip, { w: 22, h: 22 }), null);
  label(w, chip, 'Letter', 'A', 9, -8, 10, { bold: true, color: '#ffffff', outline: OUT });
  label(w, tpl, 'GroupLabel', 'Crossbow', 0, 0, 10, { bold: true, color: '#e6e9f5', outline: OUT });
  const row = w.node('ItemRow', tpl, { w: MW, h: 58 });
  sliced(w, row, 'Bg', tile, 0, 0, MW, 54, hex('#7d86b5'));
  box(w, row, 'Selected', 0, 0, MW, 54, hex('#b06cff', 120));
  const rib = w.node('IconBox', row, { x: -MW / 2 + 32, w: 46, h: 46 });
  box(w, rib, 'Frame', 0, 0, 46, 46, hex(GOLD, 200));
  box(w, rib, 'Fill', 0, 0, 42, 42, hex('#1b1f3f'));
  w.sprite(w.node('Icon', rib, { w: 40, h: 40 }), null);
  label(w, row, 'Name', 'Ballista Bow', -MW / 2 + 66, 9, 16, { ax: 0, bold: true, color: '#ffffff', outline: OUT });
  label(w, row, 'Sub', 'Weapon – Precision Hunter', -MW / 2 + 66, -12, 12, { ax: 0, bold: true, color: '#c9cfe6', outline: OUT });
  label(w, row, 'Owned', 'x2', MW / 2 - 16, 0, 15, { ax: 1, bold: true, color: '#8ff07e', outline: OUT });
  const gt = w.node('GemTile', tpl, { w: 50, h: 52 });
  box(w, gt, 'Frame', 0, 0, 48, 52, hex('#1b1f3f', 200));
  w.sprite(w.node('Icon', gt, { y: 10, w: 28, h: 28 }), null);
  label(w, gt, 'Name', 'Ruby', 0, -10, 9, { bold: true, color: '#ffffff', outline: OUT });
  label(w, gt, 'Amount', '4/128', 0, -21, 10, { bold: true, color: '#8ff07e', outline: OUT });
  refs.buttonBar = w.node('ButtonBar', b, { x: MC, y: -H / 2 + 36, w: 180, h: 44 });
  save(w, 'popups/Forge', p.root, 'ForgeView', 'popups', refs);
}

/**
 * Gemstone Fusion (popups/GemFusion, views/GemFusionWindow.ts), like the user's reference picture: filters on the
 * left (they choose what the gem picker shows), in the middle the banner, gem A + gem B -> result (tap a slot to
 * choose a gem), the comparison (current rarity -> after the fusion), the cost and the button (made in code);
 * on the right the result (picture, rarity, attributes, description).
 */
function gemFusionPopup() {
  const W = 980, H = 560;
  const w = new PrefabWriter('GemFusion');
  const p = popup(w, 'GemFusion', 'Gem Fusion', W, H);
  const refs = p.refs, b = p.box;
  refs.veil = w.objs[p.root]._children.map(r => r.__id__).find(i => w.objs[i]._name === 'Veil');
  const tile = { path: 'sprites/ui/info_tile', scale: 1 };
  const GOLD = '#f2c14e', SOFT = '#e6e9f5';
  const OUT = { color: hex('#131549'), width: 2 };
  const L0 = -W / 2 + 34, R0 = W / 2 - 34;
  const LW = 170, LC = L0 + LW / 2;
  sliced(w, b, 'FilterBg', tile, LC, -6, LW + 8, 476, hex('#5d6699'));
  refs.filters = w.node('Filters', b, { x: LC, y: 228, w: LW, h: 10 });
  // Middle.
  const MX0 = L0 + LW + 14, RW = 230, MW = R0 - RW - 14 - MX0, MC = MX0 + MW / 2;
  sliced(w, b, 'MidBg', tile, MC, -6, MW, 476, hex('#5d6699'));
  sliced(w, b, 'BannerBg', tile, MC, 200, MW - 30, 56, hex('#3b3f8a'));
  refs.banner = lab(w, label(w, b, 'Banner', 'Fuse 2 gems of the same rarity\nto get the next rarity', MC, 200, 15, { width: MW - 60, bold: true, color: SOFT, outline: OUT, lineHeight: 19 }));
  const slot = (name, x, size) => {
    const n = w.node(name, b, { x: MC + x, y: 86, w: size, h: size });
    w.sprite(w.node('Bg', n, { w: size, h: size }), frameUuid('sprites/ui/gem_bg_common'));
    w.sprite(w.node('Icon', n, { w: size * 0.86, h: size * 0.86 }), null);
    w.sprite(w.node('Frame', n, { w: size, h: size }), frameUuid('sprites/ui/gem_frame_common'));
    label(w, n, 'Empty', '+', 0, 0, 40, { bold: true, color: '#9aa0b8', outline: OUT });
    sliced(w, n, 'TagBg', tile, 0, -size / 2 - 18, size + 20, 26, hex('#2a2d63'));
    label(w, n, 'Tag', 'Epic', 0, -size / 2 - 18, 14, { bold: true, color: SOFT, outline: OUT });
    return n;
  };
  refs.slotA = slot('SlotA', -156, 86);
  label(w, b, 'Plus', '+', MC - 78, 86, 40, { bold: true, color: GOLD, outline: OUT });
  refs.slotB = slot('SlotB', 0, 86);
  label(w, b, 'Arrow', '»', MC + 78, 86, 44, { bold: true, color: GOLD, outline: OUT });
  refs.slotR = slot('SlotR', 156, 100);
  // Comparison.
  const cw = (MW - 80) / 2;
  sliced(w, b, 'CompareBg', tile, MC, -96, MW - 30, 150, hex('#2a2d63'));
  const col = (name, x, color) => {
    const n = w.node(name, b, { x: MC + x, y: -96, w: cw, h: 140 });
    sliced(w, n, 'TitleBg', tile, 0, 52, cw, 26, hex(color));
    label(w, n, 'Title', 'Current', 0, 52, 13, { bold: true, color: '#ffffff', outline: OUT });
    label(w, n, 'Rarity', 'Epic', 0, 26, 16, { bold: true, color: '#d39cff', outline: OUT });
    label(w, n, 'Lines', '+15% Damage', 0, 12, 13, { ay: 1, width: cw - 12, bold: true, color: SOFT, outline: OUT, lineHeight: 17 });
    return n;
  };
  refs.colNow = col('Now', -(cw / 2 + 20), '#6a3fb0');
  label(w, b, 'Arrow2', '»', MC, -96, 40, { bold: true, color: GOLD, outline: OUT });
  refs.colAfter = col('After', cw / 2 + 20, '#b07a1e');
  // Cost and button.
  const cost = w.node('Cost', b, { x: MC - 70, y: -204, w: MW - 170, h: 40 });
  sliced(w, cost, 'Bg', tile, 0, 0, MW - 180, 40, hex('#2a2d63'));
  refs.costLabel = lab(w, label(w, cost, 'Label', 'Cost: 2,000', 0, 0, 15, { width: MW - 200, bold: true, color: SOFT, outline: OUT }));
  refs.fuseBar = w.node('FuseBar', b, { x: MC + MW / 2 - 84, y: -204, w: 150, h: 44 });
  // Right: result.
  const RC = R0 - RW / 2;
  const det = refs.result = w.node('Result', b, { x: RC, y: 0, w: RW, h: 476 });
  sliced(w, det, 'Bg', tile, 0, -6, RW, 476, hex('#5d6699'));
  sliced(w, det, 'HeaderBg', tile, 0, 210, RW - 20, 36, hex('#b07a1e'));
  refs.resultTitle = lab(w, label(w, det, 'Title', 'Result', 0, 210, 17, { bold: true, color: '#ffffff', outline: OUT }));
  const big = w.node('Gem', det, { y: 118, w: 120, h: 120 });
  w.sprite(w.node('Bg', big, { w: 120, h: 120 }), frameUuid('sprites/ui/gem_bg_legendary'));
  w.sprite(w.node('Icon', big, { w: 104, h: 104 }), null);
  w.sprite(w.node('Frame', big, { w: 120, h: 120 }), frameUuid('sprites/ui/gem_frame_legendary'));
  refs.resultGem = big;
  refs.resultRarity = lab(w, label(w, det, 'Rarity', 'Legendary', 0, 40, 18, { bold: true, color: '#ffc76b', outline: OUT }));
  refs.resultAttrTitle = lab(w, label(w, det, 'AttrTitle', '◆ NEW ATTRIBUTES ◆', 0, 12, 13, { bold: true, color: GOLD, outline: OUT }));
  refs.resultLines = lab(w, label(w, det, 'Lines', '+20% Damage', -RW / 2 + 14, -2, 13, { ax: 0, ay: 1, width: RW - 28, align: 0, bold: true, color: SOFT, outline: OUT, lineHeight: 18 }));
  refs.resultDesc = lab(w, label(w, det, 'Desc', 'A gem of legendary power.', 0, -150, 12, { ay: 1, width: RW - 28, bold: true, color: '#c9cfe6', outline: OUT, lineHeight: 15 }));
  // Templates.
  const tpl = refs.templates = w.node('Templates', b, { active: false });
  const fr = w.node('FilterRow', tpl, { w: LW, h: 34 });
  sliced(w, fr, 'Bg', tile, 0, 0, LW - 8, 32, hex('#7d86b5'));
  box(w, fr, 'Selected', 0, 0, LW - 8, 32, hex('#f2a93b', 200));
  w.sprite(w.node('Icon', fr, { x: -LW / 2 + 24, w: 26, h: 26 }), null);
  label(w, fr, 'Label', 'Ruby', -LW / 2 + 42, 0, 14, { ax: 0, bold: true, outline: OUT });
  label(w, fr, 'Count', '12', LW / 2 - 14, 0, 12, { ax: 1, bold: true, color: '#c9cfe6', outline: OUT });
  label(w, tpl, 'GroupHeader', '★ BY RARITY', 0, 0, 14, { bold: true, color: GOLD, outline: OUT });
  refs.buttonBar = w.node('ButtonBar', b, { x: LC + 50, y: -H / 2 + 34, w: 180, h: 44 });
  save(w, 'popups/GemFusion', p.root, 'GemFusionView', 'popups', refs);
}

/**
 * Gemstone Storage (popups/GemStorage, views/GemStorageWindow.ts), like the user's reference picture: filters on the
 * left (All, the 6 kinds, By rarity; FilterRow / GroupHeader copies made in code), the gems in a grid in the middle
 * (one Cell per kind + rarity with the count at the bottom right, background and frame in the rarity's gradient;
 * sort button and total above), the selected gem on the right (kind, type, rarity, description, attributes after
 * Awakening, towers it can be socketed in, quantity) with Use. No capacity.
 */
function gemStoragePopup() {
  const W = 980, H = 560;
  const w = new PrefabWriter('GemStorage');
  const p = popup(w, 'GemStorage', 'Gemstone Storage', W, H);
  const refs = p.refs, b = p.box;
  refs.veil = w.objs[p.root]._children.map(r => r.__id__).find(i => w.objs[i]._name === 'Veil');
  const tile = { path: 'sprites/ui/info_tile', scale: 1 };
  const GOLD = '#f2c14e', SOFT = '#e6e9f5';
  const OUT = { color: hex('#131549'), width: 2 };
  const L0 = -W / 2 + 34, R0 = W / 2 - 34;
  // Left: filters.
  const LW = 170, LC = L0 + LW / 2;
  sliced(w, b, 'FilterBg', tile, LC, -6, LW + 8, 476, hex('#5d6699'));
  refs.filters = w.node('Filters', b, { x: LC, y: 228, w: LW, h: 10 });
  // Middle: sort + total, the grid.
  const MX0 = L0 + LW + 14, MW = 382, MC = MX0 + MW / 2;
  refs.sortBar = w.node('SortBar', b, { x: MX0 + 80, y: 212, w: 160, h: 36 });
  const cnt = w.node('Count', b, { x: MX0 + MW - 70, y: 212, w: 140, h: 36 });
  sliced(w, cnt, 'Bg', tile, 0, 0, 140, 36, hex('#7d86b5'));
  w.sprite(w.node('Icon', cnt, { x: -46, w: 30, h: 30 }), frameUuid('sprites/ui/gem_amethyst'));
  refs.countLabel = lab(w, label(w, cnt, 'Label', '78', 14, 0, 17, { bold: true, color: SOFT, outline: OUT }));
  sliced(w, b, 'GridBg', tile, MC, -12, MW + 8, 412, hex('#5d6699'));
  refs.grid = w.node('Grid', b, { x: MC, y: -12, w: MW, h: 404 });
  refs.emptyHint = lab(w, label(w, b, 'EmptyHint', 'No gemstone yet.', MC, 40, 15, { width: MW - 40, bold: true, color: '#c9cfe6', outline: OUT }));
  // Right: the selected gem.
  const RX0 = MX0 + MW + 14, RW = R0 - RX0, RC = RX0 + RW / 2;
  const det = refs.detail = w.node('Detail', b, { x: RC, y: 0, w: RW, h: H - 80 });
  sliced(w, det, 'Bg', tile, 0, 0, RW, H - 84, hex('#5d6699'));
  const DL = -RW / 2 + 14;
  refs.headerBg = sliced(w, det, 'HeaderBg', tile, 0, 210, RW - 12, 48, hex('#6a3fb0'));
  refs.gemName = lab(w, label(w, det, 'GemName', 'Ruby', 0, 219, 19, { bold: true, color: GOLD, outline: OUT }));
  refs.gemType = lab(w, label(w, det, 'GemType', 'Offensive', 0, 199, 13, { bold: true, color: '#ff8a8a', outline: OUT }));
  const gb = refs.gemBox = w.node('GemBox', det, { x: DL + 54, y: 132, w: 104, h: 104 });
  w.sprite(w.node('Bg', gb, { w: 104, h: 104 }), frameUuid('sprites/ui/gem_bg_legendary'));
  w.sprite(w.node('Icon', gb, { w: 90, h: 90 }), frameUuid('sprites/ui/gem_ruby'));
  w.sprite(w.node('Frame', gb, { w: 104, h: 104 }), frameUuid('sprites/ui/gem_frame_legendary'));
  refs.rarity = lab(w, label(w, det, 'Rarity', 'Legendary', DL + 116, 172, 15, { ax: 0, bold: true, color: '#ffc76b', outline: OUT }));
  refs.description = lab(w, label(w, det, 'Description', 'A gemstone of immense power.', DL + 116, 158, 12, { ax: 0, ay: 1, width: RW - 134, align: 0, bold: true, color: SOFT, outline: OUT, lineHeight: 15 }));
  box(w, det, 'Line1', 0, 72, RW - 24, 2, hex(GOLD, 100));
  refs.attrTitle = lab(w, label(w, det, 'AttrTitle', '◆ ATTRIBUTES ◆', 0, 60, 14, { bold: true, color: GOLD, outline: OUT }));
  refs.attrs = w.node('Attrs', det, { y: 48, w: RW - 28, h: 10 });
  box(w, det, 'Line2', 0, -36, RW - 24, 2, hex(GOLD, 100));
  refs.socketTitle = lab(w, label(w, det, 'SocketTitle', '◆ SOCKETABLE ON ◆', 0, -48, 14, { bold: true, color: GOLD, outline: OUT }));
  refs.sockets = w.node('Sockets', det, { y: -100, w: RW - 20, h: 76 });
  box(w, det, 'Line3', 0, -146, RW - 24, 2, hex(GOLD, 100));
  const q = w.node('Quantity', det, { y: -166, w: RW - 20, h: 30 });
  refs.quantityIcon = w.node('Icon', q, { x: -70, w: 28, h: 28 });
  w.sprite(refs.quantityIcon, frameUuid('sprites/ui/gem_ruby'));
  refs.quantity = lab(w, label(w, q, 'Label', 'Quantity: 24', -50, 0, 16, { ax: 0, bold: true, color: SOFT, outline: OUT }));
  refs.actionBar = w.node('ActionBar', det, { y: -210, w: RW - 20, h: 40 });
  // Templates (inactive).
  const tpl = refs.templates = w.node('Templates', b, { active: false });
  const fr = w.node('FilterRow', tpl, { w: LW, h: 34 });
  sliced(w, fr, 'Bg', tile, 0, 0, LW - 8, 32, hex('#7d86b5'));
  box(w, fr, 'Selected', 0, 0, LW - 8, 32, hex('#f2a93b', 200));
  w.sprite(w.node('Icon', fr, { x: -LW / 2 + 24, w: 26, h: 26 }), null);
  label(w, fr, 'Label', 'Ruby', -LW / 2 + 42, 0, 14, { ax: 0, bold: true, outline: OUT });
  label(w, fr, 'Count', '12', LW / 2 - 14, 0, 12, { ax: 1, bold: true, color: '#c9cfe6', outline: OUT });
  label(w, tpl, 'GroupHeader', '★ BY RARITY', 0, 0, 14, { bold: true, color: GOLD, outline: OUT });
  const cell = w.node('Cell', tpl, { w: 70, h: 70 });
  box(w, cell, 'Selected', 0, 0, 78, 78, hex('#fff1b8', 230));
  w.sprite(w.node('Bg', cell, { w: 68, h: 68 }), frameUuid('sprites/ui/gem_bg_common'));
  w.sprite(w.node('Icon', cell, { w: 56, h: 56 }), null);
  w.sprite(w.node('Frame', cell, { w: 68, h: 68 }), frameUuid('sprites/ui/gem_frame_common'));
  label(w, cell, 'Count', '24', 30, -22, 17, { ax: 1, bold: true, color: '#ffffff', outline: { color: hex('#131549'), width: 3 } });
  const ar = w.node('AttrRow', tpl, { w: RW - 28, h: 20 });
  label(w, ar, 'Label', 'Damage', -(RW - 28) / 2, 0, 13, { ax: 0, bold: true, color: SOFT, outline: OUT });
  label(w, ar, 'Value', '+8%', (RW - 28) / 2, 0, 14, { ax: 1, bold: true, color: '#8ff07e', outline: OUT });
  const so = w.node('SocketIcon', tpl, { w: 58, h: 76 });
  w.sprite(w.node('Icon', so, { y: 10, w: 28, h: 56 }), null);
  label(w, so, 'Label', 'Crossbow', 0, -30, 10, { width: 62, bold: true, color: SOFT, outline: OUT });
  refs.buttonBar = w.node('ButtonBar', b, { x: MC, y: -H / 2 + 34, w: 360, h: 44 });
  save(w, 'popups/GemStorage', p.root, 'GemStorageView', 'popups', refs);
}

/**
 * Equipment Storage (popups/Storage, views/StorageWindow.ts), like the user's reference picture: filters on the left
 * (All, the 5 slots, By set: the tower groups; FilterRow / GroupHeader copies made in code), the pieces in a grid in
 * the middle (Cell copies in a scroll list; sort button and count / capacity above), the selected piece on the right
 * (set, picture, name, status, effect, attributes, set bonus, crafting recipe) with Lock / Sell / Equip.
 */
function storagePopup() {
  const W = 980, H = 560;
  const w = new PrefabWriter('Storage');
  const p = popup(w, 'Storage', 'Equipment Storage', W, H);
  const refs = p.refs, b = p.box;
  refs.veil = w.objs[p.root]._children.map(r => r.__id__).find(i => w.objs[i]._name === 'Veil');
  const tile = { path: 'sprites/ui/info_tile', scale: 1 };
  const GOLD = '#f2c14e', SOFT = '#e6e9f5';
  const OUT = { color: hex('#131549'), width: 2 };
  const L0 = -W / 2 + 34, R0 = W / 2 - 34;
  // Left: filters.
  const LW = 170, LC = L0 + LW / 2;
  sliced(w, b, 'FilterBg', tile, LC, -6, LW + 8, 476, hex('#5d6699'));
  refs.filters = w.node('Filters', b, { x: LC, y: 228, w: LW, h: 10 });
  // Middle: sort + count, the grid.
  const MX0 = L0 + LW + 14, MW = 382, MC = MX0 + MW / 2;
  refs.sortBar = w.node('SortBar', b, { x: MX0 + 80, y: 212, w: 160, h: 36 });
  const cnt = w.node('Count', b, { x: MX0 + MW - 70, y: 212, w: 140, h: 36 });
  sliced(w, cnt, 'Bg', tile, 0, 0, 140, 36, hex('#7d86b5'));
  w.sprite(w.node('Icon', cnt, { x: -46, w: 30, h: 30 }), frameUuid('sprites/ui/equip_chest'));
  refs.countLabel = lab(w, label(w, cnt, 'Label', '78 / 200', 14, 0, 17, { bold: true, color: SOFT, outline: OUT }));
  sliced(w, b, 'GridBg', tile, MC, -12, MW + 8, 412, hex('#5d6699'));
  refs.grid = w.node('Grid', b, { x: MC, y: -12, w: MW, h: 404 });
  refs.emptyHint = lab(w, label(w, b, 'EmptyHint', 'No equipment yet.', MC, 40, 15, { width: MW - 40, bold: true, color: '#c9cfe6', outline: OUT }));
  // Right: the selected piece.
  const RX0 = MX0 + MW + 14, RW = R0 - RX0, RC = RX0 + RW / 2;
  const det = refs.detail = w.node('Detail', b, { x: RC, y: 0, w: RW, h: H - 80 });
  sliced(w, det, 'Bg', tile, 0, 0, RW, H - 84, hex('#5d6699'));
  const DL = -RW / 2 + 14;
  refs.headerBg = sliced(w, det, 'HeaderBg', tile, 0, 210, RW - 12, 48, hex('#6a3fb0'));
  refs.setName = lab(w, label(w, det, 'SetName', 'Precision Hunter', 0, 219, 18, { bold: true, color: GOLD, outline: OUT }));
  refs.setTarget = lab(w, label(w, det, 'SetTarget', 'Crossbow set', 0, 199, 13, { bold: true, color: SOFT, outline: OUT }));
  const ib = refs.itemBox = w.node('ItemBox', det, { x: DL + 42, y: 140, w: 84, h: 84 });
  box(w, ib, 'Frame', 0, 0, 84, 84, hex(GOLD));
  box(w, ib, 'Fill', 0, 0, 78, 78, hex('#1b1f3f'));
  w.sprite(w.node('Icon', ib, { w: 72, h: 72 }), null);
  refs.itemName = lab(w, label(w, det, 'Name', 'Ballista Bow', DL + 94, 170, 17, { ax: 0, bold: true, color: '#ffffff', outline: OUT }));
  refs.itemTag = lab(w, label(w, det, 'Tag', 'Crossbow · Weapon', DL + 94, 150, 13, { ax: 0, bold: true, color: GOLD, outline: OUT }));
  refs.status = lab(w, label(w, det, 'Status', 'Free', DL + 94, 131, 12, { ax: 0, bold: true, color: '#8ff07e', outline: OUT }));
  refs.description = lab(w, label(w, det, 'Description', 'Projectile speed +20%.', DL + 94, 120, 12, { ax: 0, ay: 1, width: RW - 110, align: 0, bold: true, color: SOFT, outline: OUT, lineHeight: 15 }));
  box(w, det, 'Line1', 0, 88, RW - 24, 2, hex(GOLD, 100));
  refs.attrTitle = lab(w, label(w, det, 'AttrTitle', '◆ ATTRIBUTES ◆', 0, 76, 14, { bold: true, color: GOLD, outline: OUT }));
  refs.attrs = w.node('Attrs', det, { y: 64, w: RW - 28, h: 10 });
  box(w, det, 'Line2', 0, 6, RW - 24, 2, hex(GOLD, 100));
  refs.bonusTitle = lab(w, label(w, det, 'BonusTitle', '◆ SET BONUS (3/5) ◆', 0, -6, 14, { bold: true, color: GOLD, outline: OUT }));
  refs.bonus = lab(w, label(w, det, 'Bonus', '3/5 ...', DL, -18, 11, { ax: 0, ay: 1, width: RW - 28, align: 0, bold: true, color: SOFT, outline: OUT, lineHeight: 14 }));
  box(w, det, 'Line3', 0, -134, RW - 24, 2, hex(GOLD, 100));
  refs.recipeTitle = lab(w, label(w, det, 'RecipeTitle', '◆ CRAFTING RECIPE ◆', 0, -146, 14, { bold: true, color: GOLD, outline: OUT }));
  refs.recipe = w.node('Recipe', det, { y: -178, w: RW - 20, h: 44 });
  refs.actionBar = w.node('ActionBar', det, { y: -217, w: RW - 20, h: 36 });
  // Templates (inactive).
  const tpl = refs.templates = w.node('Templates', b, { active: false });
  const fr = w.node('FilterRow', tpl, { w: LW, h: 34 });
  sliced(w, fr, 'Bg', tile, 0, 0, LW - 8, 32, hex('#7d86b5'));
  box(w, fr, 'Selected', 0, 0, LW - 8, 32, hex('#f2a93b', 200));
  w.sprite(w.node('Icon', fr, { x: -LW / 2 + 24, w: 24, h: 24 }), null);
  label(w, fr, 'Label', 'Weapon', -LW / 2 + 42, 0, 14, { ax: 0, bold: true, outline: OUT });
  label(w, fr, 'Count', '12', LW / 2 - 14, 0, 12, { ax: 1, bold: true, color: '#c9cfe6', outline: OUT });
  label(w, tpl, 'GroupHeader', '★ BY SET', 0, 0, 14, { bold: true, color: GOLD, outline: OUT });
  const cell = w.node('Cell', tpl, { w: 70, h: 70 });
  box(w, cell, 'Selected', 0, 0, 76, 76, hex('#fff1b8', 230));
  box(w, cell, 'Frame', 0, 0, 68, 68, hex(GOLD));
  box(w, cell, 'Fill', 0, 0, 62, 62, hex('#1b1f3f'));
  w.sprite(w.node('Icon', cell, { w: 54, h: 54 }), null);
  const wb = w.node('Worn', cell, { x: 24, y: 24, w: 20, h: 20 });
  box(w, wb, 'Bg', 0, 0, 20, 20, hex('#2e8b3e'));
  label(w, wb, 'Label', 'E', 0, 0, 12, { bold: true, color: '#ffffff', outline: OUT });
  w.sprite(w.node('Lock', cell, { x: 23, y: -23, w: 22, h: 22 }), frameUuid('sprites/ui/equip_lock'));
  const ar = w.node('AttrRow', tpl, { w: RW - 28, h: 20 });
  label(w, ar, 'Label', 'Projectile speed', -(RW - 28) / 2, 0, 14, { ax: 0, bold: true, color: SOFT, outline: OUT });
  label(w, ar, 'Value', '+20%', (RW - 28) / 2, 0, 15, { ax: 1, bold: true, color: '#8ff07e', outline: OUT });
  const rt = w.node('RecipeTile', tpl, { w: 36, h: 44 });
  box(w, rt, 'Frame', 0, 0, 34, 44, hex('#1b1f3f', 200));
  w.sprite(w.node('Icon', rt, { y: 8, w: 24, h: 24 }), null);
  label(w, rt, 'Amount', '4/1', 0, -13, 10, { bold: true, color: '#8ff07e', outline: OUT });
  refs.buttonBar = w.node('ButtonBar', b, { x: MC, y: -H / 2 + 34, w: 180, h: 44 });
  save(w, 'popups/Storage', p.root, 'StorageView', 'popups', refs);
}

/**
 * Hero equipment (popups/HeroEquip, views/HeroEquipWindow.ts), like the user's reference picture: the 6-star heroes
 * on the left (HeroRow copies, scroll list made in code), the hero card in the middle with the 5 slots around it
 * (SlotBox copies placed by code) and the stats of the pieces under it, the sets on the right (best set: name,
 * count, 5 MiniSlot copies, its 3/5 and 5/5 bonuses) and the piece of every slot (DetailRow copies).
 */
function heroEquipPopup() {
  const W = 980, H = 560;
  const w = new PrefabWriter('HeroEquip');
  const p = popup(w, 'HeroEquip', 'Hero Equipment', W, H);
  const refs = p.refs, b = p.box;
  refs.veil = w.objs[p.root]._children.map(r => r.__id__).find(i => w.objs[i]._name === 'Veil');
  const tile = { path: 'sprites/ui/info_tile', scale: 1 };
  const GOLD = '#f2c14e', SOFT = '#e6e9f5';
  const OUT = { color: hex('#131549'), width: 2 };
  const L0 = -W / 2 + 34, R0 = W / 2 - 34;
  // Left: heroes.
  const LW = 196, LC = L0 + LW / 2;
  refs.heroTitle = lab(w, label(w, b, 'HeroTitle', 'CHOOSE HERO', LC, 226, 15, { bold: true, color: GOLD, outline: OUT }));
  sliced(w, b, 'HeroListBg', tile, LC, -14, LW + 8, 460, hex('#5d6699'));
  refs.heroList = w.node('HeroList', b, { x: LC, y: -14, w: LW, h: 452 });
  // Middle: card, slots, stats.
  const MX0 = L0 + LW + 14, MW = 404, MC = MX0 + MW / 2;
  refs.heroName = lab(w, label(w, b, 'HeroName', 'Nia Emberly ★★★★★★', MC, 226, 17, { bold: true, color: GOLD, outline: OUT }));
  refs.art = w.node('Art', b, { x: MC, y: 44, w: 196, h: Math.round(196 * 408 / 288) });
  refs.slots = w.node('Slots', b, { x: MC, y: 44, w: MW, h: 300 });
  const st = refs.statsCard = w.node('StatsCard', b, { x: MC, y: -170, w: MW, h: 90 });
  sliced(w, st, 'Bg', tile, 0, 0, MW, 90, hex('#5d6699'));
  refs.statsTitle = lab(w, label(w, st, 'Title', 'STATS WHEN DEPLOYED', 0, 32, 14, { bold: true, color: GOLD, outline: OUT }));
  refs.statsLeft = lab(w, label(w, st, 'Left', '-', -MW / 2 + 14, 18, 12, { ax: 0, ay: 1, width: MW / 2 - 20, align: 0, bold: true, color: SOFT, outline: OUT, lineHeight: 15 }));
  refs.statsRight = lab(w, label(w, st, 'Right', '', 6, 18, 12, { ax: 0, ay: 1, width: MW / 2 - 20, align: 0, bold: true, color: SOFT, outline: OUT, lineHeight: 15 }));
  // Right: active set and details.
  const RX0 = MX0 + MW + 14, RW = R0 - RX0, RC = RX0 + RW / 2;
  const rp = w.node('SetPanel', b, { x: RC, y: -14, w: RW, h: 460 });
  sliced(w, rp, 'Bg', tile, 0, 0, RW, 460, hex('#5d6699'));
  refs.setTitle2 = lab(w, label(w, rp, 'Title', 'ACTIVE SET', 0, 212, 15, { bold: true, color: GOLD, outline: OUT }));
  refs.setName = lab(w, label(w, rp, 'SetName', 'Precision Hunter (Crossbow)', -RW / 2 + 14, 186, 15, { ax: 0, bold: true, color: '#c8ffbe', outline: OUT }));
  refs.setCount = lab(w, label(w, rp, 'SetCount', 'Active: 5/5', RW / 2 - 14, 164, 13, { ax: 1, bold: true, color: '#8ff07e', outline: OUT }));
  refs.miniSlots = w.node('MiniSlots', rp, { y: 134, w: RW - 20, h: 46 });
  refs.bonusTitle = lab(w, label(w, rp, 'BonusTitle', 'SET BONUS', -RW / 2 + 14, 100, 13, { ax: 0, bold: true, color: GOLD, outline: OUT }));
  refs.bonus = lab(w, label(w, rp, 'Bonus', '3/5 ...', -RW / 2 + 14, 88, 11, { ax: 0, ay: 1, width: RW - 28, align: 0, bold: true, color: SOFT, outline: OUT, lineHeight: 14 }));
  refs.otherSets = lab(w, label(w, rp, 'OtherSets', '', -RW / 2 + 14, -46, 11, { ax: 0, bold: true, color: '#c9cfe6', outline: OUT }));
  box(w, rp, 'Line', 0, -62, RW - 24, 2, hex(GOLD, 100));
  refs.detailTitle = lab(w, label(w, rp, 'DetailTitle', 'EQUIPMENT', -RW / 2 + 14, -76, 13, { ax: 0, bold: true, color: GOLD, outline: OUT }));
  refs.details = w.node('Details', rp, { y: -92, w: RW - 20, h: 10 });
  // Templates (inactive).
  const tpl = refs.templates = w.node('Templates', b, { active: false });
  const hr = w.node('HeroRow', tpl, { w: LW - 8, h: 78 });
  sliced(w, hr, 'Bg', tile, 0, 0, LW - 8, 74, hex('#7d86b5'));
  box(w, hr, 'Selected', 0, 0, LW - 8, 74, hex('#b06cff', 120));
  w.node('Art', hr, { x: -(LW - 8) / 2 + 30, w: 48, h: 68 });
  label(w, hr, 'Name', 'Nia Emberly', -(LW - 8) / 2 + 60, 14, 14, { ax: 0, bold: true, outline: OUT });
  label(w, hr, 'Stars', '★★★★★★', -(LW - 8) / 2 + 60, -4, 12, { ax: 0, bold: true, color: '#e7a8ff', outline: OUT });
  label(w, hr, 'Set', '3/5', -(LW - 8) / 2 + 60, -22, 11, { ax: 0, bold: true, color: '#8ff07e', outline: OUT });
  const sb = w.node('SlotBox', tpl, { w: 80, h: 98 });
  label(w, sb, 'Label', 'Weapon', 0, 41, 13, { bold: true, color: GOLD, outline: OUT });
  box(w, sb, 'Frame', 0, -8, 80, 80, hex(GOLD));
  box(w, sb, 'Fill', 0, -8, 76, 76, hex('#1b1f3f'));
  w.sprite(w.node('Icon', sb, { y: -8, w: 66, h: 66 }), null);
  label(w, sb, 'Empty', '+', 0, -8, 30, { bold: true, color: '#7d86b5' });
  const ms = w.node('MiniSlot', tpl, { w: 44, h: 44 });
  box(w, ms, 'Frame', 0, 0, 44, 44, hex(GOLD, 200));
  box(w, ms, 'Fill', 0, 0, 40, 40, hex('#1b1f3f'));
  w.sprite(w.node('Icon', ms, { w: 36, h: 36 }), null);
  label(w, ms, 'Check', '✔', 14, 14, 13, { bold: true, color: '#8ff07e', outline: OUT });
  const dr = w.node('DetailRow', tpl, { w: RW - 20, h: 26 });
  w.sprite(w.node('Icon', dr, { x: -(RW - 20) / 2 + 12, w: 22, h: 22 }), null);
  label(w, dr, 'Slot', 'Weapon', -(RW - 20) / 2 + 30, 0, 12, { ax: 0, bold: true, color: SOFT, outline: OUT });
  label(w, dr, 'Piece', 'Ballista Bow', (RW - 20) / 2, 0, 12, { ax: 1, bold: true, color: '#c8ffbe', outline: OUT });
  refs.buttonBar = w.node('ButtonBar', b, { x: MC, y: -H / 2 + 34, w: 180, h: 42 });
  save(w, 'popups/HeroEquip', p.root, 'HeroEquipView', 'popups', refs);
}

// ------------------------------------------------------------------ items

function topBarItem() {
  const w = new PrefabWriter('TopBar');
  const root = w.node('TopBar', null, { w: SCREEN_W, h: 40 });
  w.widget(root, { left: 0, right: 0, top: 0 });
  const refs = {};
  refs.background = panel(w, root, 'Background', 0, 0, SCREEN_W + 16, 40, C.panel);
  w.widget(refs.background, { left: -8, right: -8 });
  const fr = buildingCfg.uiStyle.topBar;
  refs.frame = sliced(w, root, 'Frame', fr, 0, -6, SCREEN_W, 52);
  const k = fr.scale || 1, c = fr.center;
  const orn = w.node('Ornament', root, { y: -32, w: c.width * k, h: c.height * k, ay: 0 });
  w.sprite(orn, frameUuid(c.path));
  const left = w.node('Left', root, { x: -SCREEN_W / 2, w: 600, h: 40, ax: 0 });
  w.widget(left, { left: 0 });
  [['food', 'Food', '#9be37a'], ['material', 'Material', '#c3cbd6'], ['gold', 'Gold', '#f2c14e']].forEach(([key, name, color], i) => {
    const g = w.node(name, left, { x: 16 + 190 * i, w: 150, h: 40, ax: 0 });
    const icon = w.node('Icon', g, { x: 14, w: 28, h: 28 });
    w.sprite(icon, frameUuid(buildingCfg.resourceIcons[key]));
    refs[key] = lab(w, label(w, g, 'Amount', '0', 34, 0, 18, { ax: 0, color, bold: true }));
  });
  // Energy Core (boss drop). Its icon is set at runtime (TopBar) from building.json "resourceIcons.core".
  {
    const g = w.node('Core', left, { x: 16 + 190 * 3, w: 110, h: 40, ax: 0 });
    refs.coreIcon = w.node('Icon', g, { x: 14, w: 28, h: 28 });
    refs.core = lab(w, label(w, g, 'Amount', '0', 34, 0, 18, { ax: 0, color: '#7fd8ff', bold: true }));
  }
  const right = w.node('Right', root, { x: SCREEN_W / 2, w: 400, h: 40, ax: 1 });
  w.widget(right, { right: 0 });
  refs.towers = lab(w, label(w, right, 'Towers', 'Towers 0/10', -360, 0, 16, { ax: 0, bold: true, color: '#cfe3ff' }));
  refs.wave = lab(w, label(w, right, 'Wave', 'Wave 1', -220, 0, 17, { ax: 0, bold: true }));
  refs.state = lab(w, label(w, right, 'State', 'Preparation', -16, 0, 15, { ax: 1, color: C.good }));
  save(w, 'items/TopBar', root, 'TopBarView', 'items', refs);
}

function defTabItem() {
  const W = 300, H = 74, HS = 24;
  const w = new PrefabWriter('DefTab');
  const root = w.node('DefTab', null, { w: W, h: H });
  const refs = {};
  const big = refs.expanded = panel(w, root, 'Expanded', 0, 0, W, H, '#1b1626', null, 190);
  refs.title = lab(w, label(w, big, 'Title', 'Enemy armor - Wave 1', -W / 2 + 10, H / 2 - 12, 13, { ax: 0, bold: true, color: C.accent }));
  ['Physic', 'Magic'].forEach((name, i) => {
    const y0 = H / 2 - 31 - i * 17;
    label(w, big, name + 'Name', name, -W / 2 + 10, y0, 12, { ax: 0, color: C.textDim });
    refs[name.toLowerCase() + 'Bar'] = fillBar(w, big, name + 'Bar', -W / 2 + 120, y0, 120, 8, C.good);
    refs[name.toLowerCase() + 'Value'] = lab(w, label(w, big, name + 'Value', '0 / 0', W / 2 - 10, y0, 12, { ax: 1, bold: true }));
  });
  refs.footer = lab(w, label(w, big, 'Footer', 'Enemy DEF rises at wave 10', -W / 2 + 10, -H / 2 + 9, 11, { ax: 0, color: C.textDim }));
  const small = refs.collapsed = panel(w, root, 'Collapsed', 0, 0, W, HS, '#1b1626', null, 190, { active: false });
  refs.smallLabel = lab(w, label(w, small, 'Label', 'Armor W1   Phy 0/0   Mag 0/0', -W / 2 + 10, 0, 12, { ax: 0, bold: true }));
  refs.toggle = panel(w, root, 'Toggle', W / 2 - 13, H / 2 - 11, 20, 18, C.panelLight, C.border, 230);
  refs.toggleLabel = lab(w, label(w, refs.toggle, 'Label', '-', 0, 1, 14, { bold: true, color: C.accent }));
  save(w, 'items/DefTab', root, 'DefTabView', 'items', refs);
}

function saveSlotItem() {
  const w = new PrefabWriter('SaveSlot');
  const root = w.node('SaveSlot', null, { w: 510, h: 58 });
  panel(w, root, 'Panel', 0, 0, 510, 58, C.panelLight);
  const refs = {};
  refs.slotName = lab(w, label(w, root, 'SlotName', 'Slot 1', -240, 10, 18, { ax: 0, bold: true }));
  refs.desc = lab(w, label(w, root, 'Desc', 'Empty', -240, -13, 14, { ax: 0, color: C.textDim }));
  refs.actionButton = buttonSlot(w, root, 'ActionButton', 140, 0, 100, 38);
  refs.deleteButton = buttonSlot(w, root, 'DeleteButton', 225, 0, 38, 38);
  save(w, 'items/SaveSlot', root, 'SaveSlotView', 'items', refs);
}

function buildRowItem() {
  const w = new PrefabWriter('BuildRow');
  const root = w.node('BuildRow', null, { w: 480, h: 64 });
  sliced(w, root, 'Frame', Object.assign({}, UI.cardFrame, { scale: 1 }), 0, 0, 480, 64);
  const refs = {};
  refs.icon = spr(w, box(w, root, 'Icon', -198, 0, 50, 50, [255, 255, 255, 255]));
  refs.title = lab(w, label(w, root, 'Title', 'Building  (0/5)', -162, 12, 17, { ax: 0, bold: true }));
  refs.cost = w.node('Cost', root, { x: -162, y: -12 });
  refs.buildButton = buttonSlot(w, root, 'BuildButton', 172, 0, 96, 38);
  save(w, 'items/BuildRow', root, 'BuildRowView', 'items', refs);
}

function heroCardItem() {
  const w = new PrefabWriter('HeroCard');
  const W = 448, H = 182, padX = 34, padY = 18;
  const root = w.node('HeroCard', null, { w: W, h: H });
  const refs = {};
  refs.frame = spr(w, sliced(w, root, 'Frame', UI.cardFrame, 0, 0, W, H));
  const c = heroesCfg.card;
  const imgH = H - padY * 2, imgW = Math.round(imgH * c.cellW / c.cellH);
  // Everything is placed from the left edge, so the card can be made narrower on small screens.
  refs.art = panel(w, root, 'Art', -W / 2 + padX + imgW / 2, 0, imgW - 8, imgH - 8, '#1c1826');
  w.widget(refs.art, { left: padX + 4 });
  refs.placeholder = lab(w, label(w, refs.art, 'Placeholder', 'Hero', 0, 0, 13, { color: C.textDim }));
  const tx = -W / 2 + padX + imgW + 6 + 12, ty = H / 2 - 26;
  const text = (name, str, y, size, o) => { const n = label(w, root, name, str, tx, y, size, Object.assign({ ax: 0 }, o)); w.widget(n, { left: tx + W / 2 }); return lab(w, n); };
  refs.heroName = text('HeroName', 'Hero Name', ty, 16, { bold: true });
  refs.passive = text('Passive', '[Passive]', ty - 18, 12, { color: C.accent });
  refs.buffs = text('Buffs', 'Buff 1\nBuff 2', ty - 36 + 8, 12, { ay: 1, color: '#bfe8b0', lineHeight: 16 });
  // "+" at the top right corner: learn a skill from a skill book (shown by the recruitment screen).
  refs.learnButton = button(w, root, 'LearnButton', '+', W / 2 - 30, H / 2 - 28, 34, 34, C.buttonOk, 20, 'game', { active: false });
  w.widget(refs.learnButton, { right: 13, top: 11 });
  save(w, 'items/HeroCard', root, 'HeroCardView', 'items', refs);
}

function skillCardItem() {
  // Small hero card of the battle HUD (hero skills): hero picture, skill name, recharge overlay, highlight.
  const w = new PrefabWriter('SkillCard');
  const W = 74, H = 104;
  const root = w.node('SkillCard', null, { w: W, h: H });
  const refs = {};
  refs.glow = box(w, root, 'Glow', 0, 0, W + 10, H + 10, hex('#ffe27a', 235), { active: false });
  refs.frame = spr(w, sliced(w, root, 'Frame', UI.cardFrame, 0, 0, W, H));
  refs.art = panel(w, root, 'Art', 0, 8, W - 16, H - 36, '#1c1826');
  refs.placeholder = lab(w, label(w, refs.art, 'Placeholder', 'Hero', 0, 0, 11, { color: C.textDim }));
  // Skill name on one line; a long one scrolls sideways inside NameMask (the Mask is added at runtime, OutCastleScreen).
  const nameMask = w.node('NameMask', root, { y: -H / 2 + 13, w: W - 10, h: 14 });
  refs.nameMask = nameMask;
  refs.skillName = lab(w, label(w, nameMask, 'SkillName', 'Skill', 0, 0, 10, { bold: true }));
  refs.shade = box(w, root, 'Shade', 0, 0, W - 6, H - 6, hex('#000000', 150), { active: false });
  refs.status = lab(w, label(w, root, 'Status', '', 0, 6, 13, { bold: true, width: W - 8, color: '#ffe27a' }));
  save(w, 'items/SkillCard', root, 'SkillCardView', 'items', refs);
}

/**
 * Defense tower on the battlefield (combat/TowerUnit.ts fills it from tower.json): "Range" (circle drawn in code),
 * "Body" (scaled by battlefield.towerScale x the tower's baseScale) with the "Base" sprite (anchored at its
 * bottom center = foot of the tower) and the rotating "Weapon" sprite. Pictures and sizes are set in code.
 */
function towerItem() {
  const w = new PrefabWriter('Tower');
  const root = w.node('Tower', null, { w: 0, h: 0 });
  const refs = {};
  refs.range = w.node('Range', root, { active: false });
  refs.body = w.node('Body', root);
  refs.base = w.sprite(w.node('Base', refs.body, { w: 64, h: 128, ay: 0 }), null);
  refs.weapon = w.sprite(w.node('Weapon', refs.body, { y: 72, w: 96, h: 96 }), null);
  save(w, 'items/Tower', root, 'TowerView', 'items', refs);
}

function levelTagItem() {
  const w = new PrefabWriter('LevelTag');
  const root = w.node('LevelTag', null, { w: 128, h: 30 });
  sliced(w, root, 'Frame', UI.levelTag, 0, 0, 128, 30);
  label(w, root, 'Label', 'Lv 1', 0, 1, 16, { bold: true, color: '#fff6dc' });
  save(w, 'items/LevelTag', root);
}

function arcButtonItem() {
  // Round action button of the building / tower menus: a see-through light blue bubble ("Fill") with
  // the action icon on top. Both pictures are set by arcMenu (building.json "uiIcons").
  const w = new PrefabWriter('ArcButton');
  const root = w.node('ArcButton', null, { w: 40, h: 40 });
  w.button(root, { zoomScale: 0.9 });
  w.sprite(w.node('Fill', root, { w: 40, h: 40 }), null);
  w.sprite(w.node('Icon', root, { w: 28, h: 28 }), null);
  save(w, 'items/ArcButton', root);
}

function toastItem() {
  const w = new PrefabWriter('Toast');
  const root = w.node('Toast', null, { w: 220, h: 36 });
  panel(w, root, 'Bg', 0, 0, 220, 36, '#4a2730');
  label(w, root, 'Label', 'Message', 0, 0, 17, { color: '#ffd0d0' });
  save(w, 'items/Toast', root);
}

// ------------------------------------------------------------------ screens

function loadingScreen() {
  const w = new PrefabWriter('Loading');
  const root = screen(w, 'Loading');
  const refs = {};
  box(w, root, 'Background', 0, 0, 4096, 4096, hex('#1b1626'));
  label(w, root, 'Title', 'CASTLE DEFENSE', 0, 90, 52, { bold: true, color: C.accent });
  refs.bar = fillBar(w, root, 'Bar', 0, -40, 420, 18, C.accent);
  refs.percent = lab(w, label(w, root, 'Percent', '0%', 0, -40, 16, { bold: true }));
  refs.step = lab(w, label(w, root, 'Step', 'Loading...', 0, -76, 16, { color: C.textDim }));
  const err = label(w, root, 'Error', '', 0, 30, 13, { width: SCREEN_W - 80, ay: 1, align: 0, color: '#ff8a8a' });
  w.widget(err, { left: 40, right: 40 });
  refs.error = lab(w, err);
  save(w, 'screens/Loading', root, 'LoadingView', 'screens', refs);
}

function mainMenuScreen() {
  const w = new PrefabWriter('MainMenu');
  const root = screen(w, 'MainMenuUi');
  const refs = {};
  box(w, root, 'Veil', 0, 0, 4096, 4096, hex('#0d0a14', 165));
  label(w, root, 'Title', 'CASTLE DEFENSE', 0, 175, 56, { bold: true, color: C.accent });
  label(w, root, 'Subtitle', 'Hold the wall. Grow the castle.', 0, 128, 18, { color: '#e6dcf2' });
  [['New Game', 'newGameButton', C.buttonOk], ['Load Game', 'loadButton', C.button], ['Setting', 'settingsButton', C.button], ['Quit Game', 'quitButton', C.buttonDanger]]
    .forEach(([text, field, color], i) => { refs[field] = button(w, root, field.replace('Button', '') + 'Button', text, 0, 50 - i * 62, 270, 50, color, 22, 'menu'); });
  const warn = label(w, root, 'Warnings', '', -SCREEN_W / 2 + 10, -SCREEN_H / 2 + 10, 12, { ax: 0, ay: 0, color: '#ffb36b' });
  w.widget(warn, { left: 10, bottom: 10 });
  refs.warnings = lab(w, warn);
  save(w, 'screens/MainMenu', root, 'MainMenuView', 'screens', refs);
}

/** Pause picture button in the bottom left corner. */
const pauseButton = (w, root) => iconButton(w, root, 'PauseButton', buildingCfg.uiIcons.pause, -SCREEN_W / 2 + 34, -SCREEN_H / 2 + 34, 52, { widget: { left: 8, bottom: 8 } });

function inCastleScreen() {
  const w = new PrefabWriter('InCastle');
  const root = screen(w, 'InCastle');
  const refs = {};
  box(w, root, 'Background', 0, 0, 4096, 4096, hex('#3b5d3a'));
  refs.worldHolder = holder(w, root, 'WorldHolder');
  refs.topBarSlot = holder(w, root, 'TopBarSlot');
  refs.defTabSlot = holder(w, root, 'DefTabSlot');
  refs.outsideButton = button(w, root, 'OutsideButton', 'Go Outside >', SCREEN_W / 2 - 86, SCREEN_H / 2 - 66, 156, 40, C.buttonOk, 17, 'game', { widget: { right: 8, top: 46 } });
  refs.pauseButton = pauseButton(w, root);
  refs.baseButton = button(w, root, 'BaseButton', 'Base', -SCREEN_W / 2 + 112, -SCREEN_H / 2 + 30, 76, 40, C.button, 16, 'game', { widget: { left: 74, bottom: 10 } });
  refs.buildButton = button(w, root, 'BuildButton', 'Build', 0, -SCREEN_H / 2 + 30, 140, 40, C.button, 18, 'game', { widget: { bottom: 10 } });
  refs.cancelButton = button(w, root, 'CancelButton', 'Cancel placement', 0, -SCREEN_H / 2 + 30, 200, 40, C.buttonDanger, 16, 'game', { widget: { bottom: 10 }, active: false });
  save(w, 'screens/InCastle', root, 'InCastleView', 'screens', refs);
}

function outCastleScreen() {
  const w = new PrefabWriter('OutCastle');
  const root = screen(w, 'OutCastle');
  const refs = {};
  refs.worldHolder = holder(w, root, 'WorldHolder');
  refs.topBarSlot = holder(w, root, 'TopBarSlot');
  // Wall status, anchored on the top left corner (children are placed from that corner).
  const wall = w.node('WallPanel', root, { x: -SCREEN_W / 2, y: SCREEN_H / 2, w: 560, h: 80, ax: 0, ay: 1 });
  w.widget(wall, { left: 0, top: 0 });
  panel(w, wall, 'Strip', 264, -56, 540, 28, '#1b1626', null, 170);
  label(w, wall, 'WallTitle', 'Wall', 14, -56, 14, { ax: 0, bold: true });
  refs.wallBar = fillBar(w, wall, 'WallBar', 150, -56, 180, 12, '#6ad66a');
  refs.wallLabel = lab(w, label(w, wall, 'WallLabel', '1000 / 1000   DEF 0/0', 250, -56, 13, { ax: 0 }));
  refs.repairButton = button(w, wall, 'RepairButton', 'Repair', 470, -58, 86, 28, C.button, 13);
  refs.defTabSlot = holder(w, root, 'DefTabSlot');
  refs.enterButton = button(w, root, 'EnterButton', '< Enter Castle', SCREEN_W / 2 - 86, SCREEN_H / 2 - 66, 156, 40, C.buttonOk, 17, 'game', { widget: { right: 8, top: 46 } });
  refs.startButton = button(w, root, 'StartButton', 'Start Wave', SCREEN_W / 2 - 96, -SCREEN_H / 2 + 30, 176, 44, C.buttonDanger, 18, 'game', { widget: { right: 8, bottom: 8 } });
  const info = label(w, root, 'WaveInfo', 'Next: 24 enemies', SCREEN_W / 2 - 10, -SCREEN_H / 2 + 66, 14, { ax: 1, color: '#1b1626', bold: true });
  w.widget(info, { right: 10, bottom: 57 });
  refs.waveInfo = lab(w, info);
  refs.pauseButton = pauseButton(w, root);
  refs.speedButton = button(w, root, 'SpeedButton', 'x1', -SCREEN_W / 2 + 102, -SCREEN_H / 2 + 30, 56, 40, C.button, 17, 'game', { widget: { left: 74, bottom: 10 } });
  // Temporary: casts the skills of skills.json one after another (testing); << and >> pick the previous / next one.
  refs.skillBackButton = button(w, root, 'SkillBackButton', '<<', -SCREEN_W / 2 + 32, -SCREEN_H / 2 + 140, 44, 40, C.button, 16, 'game', { widget: { left: 10, bottom: 120 }, active: false });
  refs.skillTestButton = button(w, root, 'SkillTestButton', 'Skill', -SCREEN_W / 2 + 160, -SCREEN_H / 2 + 140, 200, 40, C.buttonOk, 15, 'game', { widget: { left: 60, bottom: 120 }, active: false });
  refs.skillSkipButton = button(w, root, 'SkillSkipButton', '>>', -SCREEN_W / 2 + 288, -SCREEN_H / 2 + 140, 44, 40, C.button, 16, 'game', { widget: { left: 266, bottom: 120 }, active: false });
  refs.cancelButton = button(w, root, 'CancelButton', 'Cancel placement', 0, -SCREEN_H / 2 + 30, 200, 40, C.buttonDanger, 16, 'game', { widget: { bottom: 10 }, active: false });
  refs.buildBar = w.node('BuildBar', root, { x: 20, y: -SCREEN_H / 2 + 30, w: 520, h: 44 });
  w.widget(refs.buildBar, { bottom: 8 });
  // Battle: hero skill cards in place of the build buttons (filled by OutCastleScreen), and the
  // description of the selected card on the right.
  refs.heroSkillBar = w.node('HeroSkillBar', root, { x: 40, y: -SCREEN_H / 2 + 62, w: 560, h: 110, active: false });
  w.widget(refs.heroSkillBar, { bottom: 7 });
  const skillInfo = w.node('SkillInfo', root, { x: SCREEN_W / 2 - 148, y: -40, w: 280, h: 190, active: false });
  w.widget(skillInfo, { right: 8 });
  sliced(w, skillInfo, 'Frame', UI.listBg, 0, 0, 280, 190);
  box(w, skillInfo, 'Backing', 0, 0, 250, 160, hex('#1d1830', 235));
  refs.skillInfo = skillInfo;
  refs.skillInfoTitle = lab(w, label(w, skillInfo, 'Title', 'Skill', 0, 66, 17, { bold: true, color: C.accent, width: 240 }));
  refs.skillInfoType = lab(w, label(w, skillInfo, 'Type', 'Hero', 0, 44, 12, { color: '#9fe8ff', width: 240 }));
  refs.skillInfoText = lab(w, label(w, skillInfo, 'Text', 'Description', 0, 30, 13, { width: 236, ay: 1, align: 1, color: '#e6e0f0' }));
  save(w, 'screens/OutCastle', root, 'OutCastleView', 'screens', refs);
}

function heroRecruitScreen() {
  const w = new PrefabWriter('HeroRecruit');
  const root = screen(w, 'HeroRecruit');
  const refs = {};
  box(w, root, 'Background', 0, 0, 4096, 4096, hex('#241d33'));
  refs.topBarSlot = holder(w, root, 'TopBarSlot');
  const listW = 470, listTop = SCREEN_H / 2 - 126, listBottom = -SCREEN_H / 2 + 72, listH = listTop - listBottom;
  [['Owned', -1], ['Locked', 1]].forEach(([name, side]) => {
    const area = w.node(name + 'Area', root, { x: side * SCREEN_W / 4, y: (listTop + listBottom) / 2, w: listW, h: listH });
    w.widget(area, { top: 126, hc: side * 0.25, hcPct: true });
    sliced(w, area, 'Frame', UI.listBg, 0, 0, listW + 36, listH + 36);
    refs[name.toLowerCase() + 'Area'] = area;
    const head = w.node(name + 'Header', root, { x: side * SCREEN_W / 4, y: SCREEN_H / 2 - 84, w: 280, h: 48 });
    w.widget(head, { top: 60, hc: side * 0.25, hcPct: true });
    sliced(w, head, 'Scroll', Object.assign({}, UI.popupHeader, { scale: 1.5 }), 0, 0, 280, 48);
    refs[name.toLowerCase() + 'Title'] = lab(w, label(w, head, 'Title', name === 'Owned' ? 'Owned heroes (0/3)' : 'Not recruited (27)', 0, 0, 18, { bold: true, color: '#5a2a1a' }));
  });
  refs.backButton = button(w, root, 'BackButton', '< Back', -SCREEN_W / 2 + 70, -SCREEN_H / 2 + 30, 120, 40, C.buttonAlt, 17, 'game', { widget: { left: 10, bottom: 10 } });
  refs.recruitButton = button(w, root, 'RecruitButton', 'Recruit', 0, -SCREEN_H / 2 + 30, 360, 42, C.buttonOk, 17, 'game', { widget: { bottom: 9 }, labelX: -110 });
  refs.recruitCost = w.node('Cost', refs.recruitButton, { x: 50 });
  save(w, 'screens/HeroRecruit', root, 'HeroRecruitView', 'screens', refs);
}

function tradeScreen() {
  // Market of the Base: trade one resource for another (rates and fee: building.json "trade").
  const w = new PrefabWriter('Trade');
  const root = screen(w, 'Trade');
  const refs = {};
  box(w, root, 'Background', 0, 0, 4096, 4096, hex('#241d33'));
  refs.topBarSlot = holder(w, root, 'TopBarSlot');
  const head = w.node('Header', root, { y: SCREEN_H / 2 - 84, w: 280, h: 48 });
  w.widget(head, { top: 60 });
  sliced(w, head, 'Scroll', Object.assign({}, UI.popupHeader, { scale: 1.5 }), 0, 0, 280, 48);
  label(w, head, 'Title', 'Market', 0, 0, 20, { bold: true, color: '#5a2a1a' });
  // Centered panel: "Trade Amount" column, step buttons in the middle, "Receive Amount" column.
  const PW = 760, PH = 330;
  const area = w.node('Panel', root, { y: -14, w: PW, h: PH });
  sliced(w, area, 'Frame', UI.listBg, 0, 0, PW + 36, PH + 36);
  // Dark inner backing over the blue frame center, so white text and icons read well.
  box(w, area, 'Backing', 0, 0, PW + 4, PH + 4, hex('#1d1830', 235));
  const col = (name, x, title) => {
    label(w, area, name + 'Title', title, x, PH / 2 - 30, 19, { bold: true, color: C.accent });
    [['Gold', 'gold'], ['Material', 'material'], ['Food', 'food']].forEach(([n], i) => {
      // One resource: icon + amount, centered as a group by TradeScreen (amounts owned are in the top bar).
      const b = button(w, area, name + n, '', x, PH / 2 - 92 - i * 74, 210, 58, C.panelLight, 17, 'game');
      w.node('Icon', b, { x: -30, w: 36, h: 36 });
      label(w, b, 'Amount', '0', -8, 0, 22, { ax: 0, bold: true });
      refs[name.toLowerCase() + n] = b;
    });
  };
  col('Give', -PW / 2 + 135, 'Trade Amount');
  col('Get', PW / 2 - 135, 'Receive Amount');
  // Middle: arrow, amount step buttons and the rate of this wave.
  const mid = w.node('Middle', area, { w: 300, h: PH });
  label(w, mid, 'Arrow', '>>>', 0, PH / 2 - 30, 26, { bold: true, color: C.accent });
  // Two rows of three step buttons, narrow enough to leave a gap to both columns.
  [['Minus1000', '-1K', C.button], ['Minus100', '-100', C.button], ['Plus100', '+100', C.button],
   ['Plus1000', '+1K', C.button], ['Plus10000', '+10K', C.button], ['Max', 'Max', C.buttonAlt]].forEach(([n, t, color], i) => {
    const field = n === 'Max' ? 'maxButton' : n.charAt(0).toLowerCase() + n.slice(1) + 'Button';
    refs[field] = button(w, mid, n + 'Button', t, -78 + (i % 3) * 78, 84 - Math.floor(i / 3) * 46, 70, 38, color, 15);
  });
  // Rate of this wave (green when better than usual, red when worse), then fee and price changes.
  refs.rateLabel = lab(w, label(w, mid, 'Rate', '1 gold = 0.7 food', 0, -16, 17, { bold: true }));
  // Top-anchored: 2-3 lines growing downwards.
  refs.infoLabel = lab(w, label(w, mid, 'Info', 'Market fee 20%', 0, -32, 14, { width: 290, ay: 1, align: 1, bold: true, color: '#d8d0e6' }));
  refs.header = head;
  refs.marketPanel = area;
  // Skill Books tab (hidden at first): books owned on the left, books for sale this wave on the right,
  // laid out like the hero recruitment.
  const listW = 470, listTop = SCREEN_H / 2 - 126, listBottom = -SCREEN_H / 2 + 72, listH = listTop - listBottom;
  [['OwnedBooks', -1, 'Skill books (0)'], ['Shop', 1, 'For sale this wave']].forEach(([name, side, title]) => {
    const a = w.node(name + 'Area', root, { x: side * SCREEN_W / 4, y: (listTop + listBottom) / 2, w: listW, h: listH, active: false });
    w.widget(a, { top: 126, hc: side * 0.25, hcPct: true });
    sliced(w, a, 'Frame', UI.listBg, 0, 0, listW + 36, listH + 36);
    const key = name.charAt(0).toLowerCase() + name.slice(1);
    refs[key + 'Area'] = a;
    const h = w.node(name + 'Header', root, { x: side * SCREEN_W / 4, y: SCREEN_H / 2 - 84, w: 280, h: 48, active: false });
    w.widget(h, { top: 60, hc: side * 0.25, hcPct: true });
    sliced(w, h, 'Scroll', Object.assign({}, UI.popupHeader, { scale: 1.5 }), 0, 0, 280, 48);
    refs[key + 'Header'] = h;
    refs[key + 'Title'] = lab(w, label(w, h, 'Title', title, 0, 0, 18, { bold: true, color: '#5a2a1a' }));
  });
  refs.backButton = button(w, root, 'BackButton', '< Back', -SCREEN_W / 2 + 70, -SCREEN_H / 2 + 30, 120, 40, C.buttonAlt, 17, 'game', { widget: { left: 10, bottom: 10 } });
  refs.tradeButton = button(w, root, 'TradeButton', 'Trade', 0, -SCREEN_H / 2 + 30, 220, 42, C.buttonOk, 18, 'game', { widget: { bottom: 9 } });
  // Tabs (bottom right): resource Market / Skill Books.
  refs.marketTab = button(w, root, 'MarketTab', 'Market', SCREEN_W / 2 - 215, -SCREEN_H / 2 + 30, 120, 40, C.buttonOk, 16, 'game', { widget: { right: 155, bottom: 10 } });
  refs.booksTab = button(w, root, 'BooksTab', 'Skill Books', SCREEN_W / 2 - 80, -SCREEN_H / 2 + 30, 140, 40, C.button, 16, 'game', { widget: { right: 10, bottom: 10 } });
  save(w, 'screens/Trade', root, 'TradeView', 'screens', refs);
}


// ------------------------------------------------------------------ tutorials and guide (views/Tutorial.ts, views/Guide.ts)

/**
 * Tutorial frame (items/TutorialFrame): the dim around the part a note is about (four dark boxes Top / Bottom /
 * Left / Right) and its red border (BorderTop / BorderBottom / BorderLeft / BorderRight). Tutorial.ts places and
 * sizes them for every step. The root takes every tap (the screen below stays still).
 */
function tutorialFrameItem() {
  const w = new PrefabWriter('TutorialFrame');
  const root = w.node('TutorialFrame', null, { w: SCREEN_W, h: SCREEN_H });
  w.widget(root, { left: 0, right: 0, top: 0, bottom: 0 });
  w.blockInput(root);
  const refs = {};
  for (const k of ['Top', 'Bottom', 'Left', 'Right']) refs['dim' + k] = box(w, root, 'Dim' + k, 0, 0, 100, 100, [0, 0, 0, 165]);
  for (const k of ['Top', 'Bottom', 'Left', 'Right']) refs['border' + k] = box(w, root, 'Border' + k, 0, 0, 100, 3, hex('#ff3b3b'));
  save(w, 'items/TutorialFrame', root, 'TutorialFrameView', 'items', refs);
}

/** Tutorials window (popups/Tutorials): topic list on the left, the notes of the chosen one on the right. */
function tutorialsPopup() {
  const W = 800, H = 536;
  const w = new PrefabWriter('Tutorials');
  const p = popup(w, 'Tutorials', 'Tutorials', W, H);
  const refs = p.refs;
  refs.topicList = w.node('TopicList', p.box, { x: -W / 2 + 30 + 110, y: -4, w: 220, h: H - 150 });
  w.widget(refs.topicList, { left: 30, top: 70, bottom: 80 });
  refs.pageArea = w.node('PageArea', p.box, { x: 125, y: -4, w: W - 310, h: H - 150 });
  w.widget(refs.pageArea, { left: 266, right: 30, top: 70, bottom: 80 });
  refs.resetButton = button(w, p.box, 'ResetButton', 'Show again', -95, -H / 2 + 36, 150, 42, C.buttonOk, 18, 'game', { widget: { bottom: 15 } });
  refs.closeButton = button(w, p.box, 'CloseButton', 'Close', 95, -H / 2 + 36, 150, 42, C.button, 18, 'game', { widget: { bottom: 15 } });
  save(w, 'popups/Tutorials', p.root, 'TutorialsView', 'popups', refs);
}

/** One goal of the Guide (items/GuideRow): check box (tick when reached), title, detail and the red dot. */
function guideRowItem() {
  const RW = 640, RH = 46;
  const w = new PrefabWriter('GuideRow');
  const root = w.node('GuideRow', null, { w: RW, h: RH });
  const refs = {};
  refs.panel = panel(w, root, 'Panel', 0, 0, RW, RH - 4, C.panelLight);
  const cb = box(w, root, 'CheckBox', -RW / 2 + 22, 0, 22, 22, hex(C.textDim));
  box(w, cb, 'Inside', 0, 0, 18, 18, hex('#1c1826'));
  refs.tick = w.node('Tick', cb, { x: 2, y: 2, w: 22, h: 22, active: false });
  w.sprite(refs.tick, frameUuid('sprites/ui/check_tick'));
  refs.title = lab(w, label(w, root, 'Title', 'Goal', -RW / 2 + 44, 9, 16, { ax: 0, bold: true }));
  refs.detail = lab(w, label(w, root, 'Detail', 'Detail', -RW / 2 + 44, -11, 13, { ax: 0, color: C.textDim }));
  refs.stars = lab(w, label(w, root, 'Stars', '\u2605\u2605\u2605', RW / 2 - 36, 0, 15, { ax: 1, color: '#ffd35a' }));
  refs.dot = w.node('Dot', root, { x: RW / 2 - 18, w: 16, h: 16 });
  w.sprite(refs.dot, frameUuid('sprites/ui/red_dot'));
  save(w, 'items/GuideRow', root, 'GuideRowView', 'items', refs);
}

/** Stage title of the Guide list (items/GuideStage): "Before wave 30: ...", the goals reached and a "Now" mark. */
function guideStageItem() {
  const RW = 640, RH = 34;
  const w = new PrefabWriter('GuideStage');
  const root = w.node('GuideStage', null, { w: RW, h: RH });
  const refs = {};
  refs.line = box(w, root, 'Line', 0, -RH / 2 + 3, RW, 2, hex(C.accent));
  refs.title = lab(w, label(w, root, 'Title', 'Before wave 30', -RW / 2 + 6, 0, 17, { ax: 0, bold: true, color: C.accent }));
  refs.count = lab(w, label(w, root, 'Count', '0 / 0', RW / 2 - 6, 0, 14, { ax: 1, color: C.textDim }));
  save(w, 'items/GuideStage', root, 'GuideStageView', 'items', refs);
}

/** Guide button of the castle (items/GuideButton): the "i" picture, bottom right, with a red dot. */
function guideButtonItem() {
  const w = new PrefabWriter('GuideButton');
  const root = iconButton(w, null, 'GuideButton', 'sprites/ui/btn_info', SCREEN_W / 2 - 34, -SCREEN_H / 2 + 34, 52, { widget: { right: 8, bottom: 8 } });
  const refs = {};
  refs.dot = w.node('Dot', root, { x: 20, y: 20, w: 18, h: 18 });
  w.sprite(refs.dot, frameUuid('sprites/ui/red_dot'));
  save(w, 'items/GuideButton', root, 'GuideButtonView', 'items', refs);
}

// ------------------------------------------------------------------ run

const ALL = [pausePopup, settingsPopup, saveLoadPopup, researchTreePopup, heroInfoPopup, popupTemplate, buttonTemplate, newHeroPopup,
  topBarItem, defTabItem, saveSlotItem, buildRowItem, heroCardItem, skillCardItem, towerItem, levelTagItem, arcButtonItem, toastItem,
  loadingScreen, mainMenuScreen, inCastleScreen, outCastleScreen, heroRecruitScreen, tradeScreen,
  tutorialFrameItem, tutorialsPopup, guideButtonItem, towerInfoPopup, techInfoPopup, baseInfoPopup, guideWindowPopup, sharpEyePopup, buffListPopup, waveStatsPopup, heroPromotePopup, heroUpgradedPopup, heroDeployPopup, forgePopup, heroEquipPopup, storagePopup, gemStoragePopup, gemFusionPopup];
// guideStageItem / guideRowItem: the old Guide list items (replaced by popups/GuideWindow in v171), kept for reference.
// "--only=a,b": only these generator functions (e.g. new prefabs), so the prefabs tuned in the editor are not overwritten.
const only = (process.argv.find(a => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
(only.length ? ALL.filter(f => only.indexOf(f.name) >= 0) : ALL).forEach(f => f());
if (!only.length) viewScript('PopupView', 'popups');
for (const cls in VIEW_DIRS) write(`assets/scripts/views/${VIEW_DIRS[cls]}/${cls}.ts.meta`, scriptMeta(uuid('script:' + cls)));
if (!only.length) {
  write('assets/prefabs.meta', bundleFolderMeta(uuid('folder:prefabs'), 'prefabs', 6));
  write('assets/bundles/heroes.meta', bundleFolderMeta(uuid('folder:bundles/heroes'), 'heroes', 5));
}
fs.writeFileSync(uuidFile, JSON.stringify(uuids, null, 2));
console.log('wrote ' + written.length + ' files');
