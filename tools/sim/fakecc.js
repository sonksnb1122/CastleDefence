// Minimal fake of the Cocos Creator 'cc' module: enough to run game logic and UI code headless.
const fs = require('fs');
const path = require('path');
// Installed by tools/sim/build.js as <project>/sim_build/node_modules/cc/index.js: the project is 3 folders up.
const PROJECT = path.resolve(__dirname, '../../..');
const RES = path.join(PROJECT, 'assets/resources') + '/';
class Vec2 { constructor(x = 0, y = 0) { this.x = x; this.y = y; } set(x, y) { if (typeof x === 'object') { this.x = x.x; this.y = x.y; } else { this.x = x; this.y = y; } return this; } }
class Vec3 { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } set(x, y, z) { this.x = x; this.y = y; this.z = z || 0; return this; } }
class Rect { constructor(x, y, w, h) { Object.assign(this, { x, y, width: w, height: h }); } }
class Size { constructor(w, h) { this.width = w; this.height = h; } }
class Color { constructor(r = 0, g = 0, b = 0, a = 255) { for (const v of [r, g, b, a]) if (typeof v !== 'number' || isNaN(v)) throw new Error('bad color'); Object.assign(this, { r, g, b, a }); } set(r, g, b, a) { Object.assign(this, { r, g, b, a }); return this; } }
Color.WHITE = new Color(255, 255, 255, 255); Color.RED = new Color(255, 0, 0, 255);
const stats = { nodes: 0, created: 0, destroyedUse: 0 };
class Component { constructor() { this.enabled = true; this._timers = []; } scheduleOnce(fn, d = 0) { this._timers.push({ t: d, fn }); } getComponent(c) { return this.node.getComponent(c); } }
class Node {
  constructor(name = '') { this.name = name; this.layer = 0; this._active = true; this.angle = 0; this.parent = null; this.children = []; this._comps = []; this._pos = new Vec3(); this._scale = new Vec3(1, 1, 1); this._l = {}; this._destroyed = false; stats.nodes++; stats.created++; }
  get position() { return this._pos; }
  get scale() { return this._scale; }
  get active() { return this._active; }
  set active(v) { if (this._active === v) return; this._active = v; const fire = n => { for (const l of (n._l['active-in-hierarchy-changed'] || [])) l.cb.call(l.target); n.children.forEach(fire); }; fire(this); }
  _chk() { if (this._destroyed) { stats.destroyedUse++; throw new Error('use of destroyed node ' + this.name); } }
  addChild(n) { this._chk(); n._chk(); if (n.parent) n.parent.children.splice(n.parent.children.indexOf(n), 1); n.parent = this; this.children.push(n); }
  addComponent(C) { this._chk(); if (typeof C !== 'function') throw new Error('addComponent: not a class'); const c = new C(); c.node = this; this._comps.push(c); return c; }
  getComponent(C) { for (const c of this._comps) if (c instanceof C) return c; return null; }
  getChildByName(n) { for (const c of this.children) if (c.name === n) return c; return null; }
  setPosition(x, y, z = 0) { this._chk(); if (isNaN(x) || isNaN(y)) throw new Error('NaN position on ' + this.name); this._pos.set(x, y, z); }
  setScale(x, y, z = 1) { this._scale.set(x, y, z); }
  setSiblingIndex(i) { this._chk(); const a = this.parent.children; a.splice(a.indexOf(this), 1); a.splice(i, 0, this); }
  destroy() { if (this._destroyed) return false; for (const c of this.children.slice()) c.destroy(); this._destroyed = true; if (this.parent) { this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; } stats.nodes--; return true; }
  destroyAllChildren() { for (const c of this.children.slice()) c.destroy(); }
  on(type, cb, target) { (this._l[type] = this._l[type] || []).push({ cb, target }); }
  off(type) { delete this._l[type]; }
  get worldScale() { let s = 1, n = this; while (n) { s *= n._scale.x; n = n.parent; } return s; }
  get worldPosition() { return new Vec3(this.worldX, this.worldY, 0); }
  get worldX() { return this.parent ? this.parent.worldX + this._pos.x * this.parent.worldScale : this._pos.x; }
  get worldY() { return this.parent ? this.parent.worldY + this._pos.y * this.parent.worldScale : this._pos.y; }
  get activeInHierarchy() { let n = this; while (n) { if (!n.active || n._destroyed) return false; n = n.parent; } return true; }
}
Node.EventType = { TOUCH_START: 'touch-start', TOUCH_MOVE: 'touch-move', TOUCH_END: 'touch-end', TOUCH_CANCEL: 'touch-cancel', MOUSE_MOVE: 'mouse-move', MOUSE_WHEEL: 'mouse-wheel', ACTIVE_IN_HIERARCHY_CHANGED: 'active-in-hierarchy-changed' };
class UITransform extends Component { constructor() { super(); this.width = 0; this.height = 0; this.ax = .5; this.ay = .5; } setContentSize(w, h) { this.width = w; this.height = h; } setAnchorPoint(x, y) { this.ax = x; this.ay = y; }
  convertToNodeSpaceAR(p, out) { out = out || new Vec3(); const s = this.node.worldScale; out.set((p.x - this.node.worldX) / s, (p.y - this.node.worldY) / s, 0); return out; } }
class SpriteFrame { destroy() { this.dead = true; } reset(i) { if (!i.texture) throw new Error('SpriteFrame without texture'); this.info = i; } }
class Sprite extends Component { constructor() { super(); this._sf = null; this._color = new Color(255, 255, 255, 255); } set color(c) { this._color = new Color(c.r, c.g, c.b, c.a); } get color() { return this._color; } set spriteFrame(v) { if (v !== null && !(v instanceof SpriteFrame)) throw new Error('bad spriteFrame: ' + v); if (v && (v.dead || v.info.texture.released)) throw new Error('sprite uses a released frame'); this._sf = v; } get spriteFrame() { return this._sf; } }
Sprite.Type = { SIMPLE: 0, SLICED: 1 };
Sprite.SizeMode = { CUSTOM: 0 };
class Label extends Component { constructor() { super(); this._s = ''; } set string(v) { if (typeof v !== 'string') throw new Error('label string not a string: ' + v); if (/undefined|NaN|\[object/.test(v)) throw new Error('suspicious label text: ' + v); this._s = v; } get string() { return this._s; } }
Label.CacheMode = { NONE: 0, BITMAP: 1, CHAR: 2 };
Label.HorizontalAlign = { LEFT: 0, CENTER: 1, RIGHT: 2 }; Label.Overflow = { NONE: 0, RESIZE_HEIGHT: 3 };
class Graphics extends Component { constructor() { super(); this.ops = []; this.lineWidth = 1; }
  clear() { this.ops = []; } rect(x, y, w, h) { for (const v of [x, y, w, h]) if (isNaN(v)) throw new Error('NaN rect'); this.ops.push(['rect', x, y, w, h]); }
  circle(x, y, r) { if (isNaN(r)) throw new Error('NaN circle'); this.ops.push(['circle', x, y, r]); } moveTo(x, y) { this.ops.push(['moveTo', x, y]); } lineTo(x, y) { this.ops.push(['lineTo', x, y]); }
  fill() { const c = this.fillColor; this.ops.push(['fill', `rgba(${c.r},${c.g},${c.b},${c.a / 255})`]); } stroke() { const c = this.strokeColor; this.ops.push(['stroke', `rgba(${c.r},${c.g},${c.b},${c.a / 255})`, this.lineWidth]); } }
class Mask extends Component { } class UIOpacity extends Component { }
class AudioClip { }
// Audio: records what is played (module.exports.__audio) so tests can check music and sounds.
const audioLog = { music: [], sfx: [] };
class AudioSource extends Component {
  play() { if (this.clip) audioLog.music.push(this.clip.name); this.playing = true; }
  stop() { this.playing = false; }
  playOneShot(c) { audioLog.sfx.push(c.name); }
}
class Texture2D { setFilters() { } setMipFilter() { } reset(i) { this.width = i.width; this.height = i.height; } uploadData() { } } Texture2D.Filter = { NEAREST: 1, LINEAR: 2, NONE: 0 }; Texture2D.PixelFormat = { RGBA8888: 35 };
class JsonAsset { }
class TextAsset { }
const store = {};
// Asset bundles: "resources" is assets/resources, other bundles live in assets/bundles/<name>.
const ROOT = path.join(PROJECT, 'assets') + '/';
// Image file for a texture path: .png first, then .jpg / .jpeg (like the engine, the extension is not part of the path).
function imgFile(dir, p) { const b = dir + p.replace(/\/texture$/, ''); for (const e of ['.png', '.jpg', '.jpeg']) if (fs.existsSync(b + e)) return b + e; return null; }
function imgSize(b) {
  if (b[0] === 0x89) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  let i = 2; while (i < b.length) { const m = b[i + 1], len = b.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + len; }
  return [0, 0];
}
function makeBundle(name, dir) {
  return {
    name,
    getInfoWithPath(p) { return imgFile(dir, p) ? {} : null; },
    load(p, type, cb) {
      if (type === Prefab) { const f = dir + p + '.prefab'; if (!fs.existsSync(f)) return cb(new Error('missing ' + p), null); const a = new Prefab(); a.json = JSON.parse(fs.readFileSync(f, 'utf8')); return cb(null, a); }
      if (type === TextAsset) { const f = [dir + p + '.csv', dir + p + '.txt'].find(x => fs.existsSync(x)); if (!f) return cb(new Error('missing ' + p), null); const a = new TextAsset(); a.text = fs.readFileSync(f, 'utf8'); return cb(null, a); }
      if (type === JsonAsset) { const f = dir + p + '.json'; if (!fs.existsSync(f)) return cb(new Error('missing ' + p), null); const a = new JsonAsset(); a.json = JSON.parse(fs.readFileSync(f, 'utf8')); return cb(null, a); }
      const f = imgFile(dir, p); if (!f) return cb(new Error('missing ' + p), null);
      const am0 = module.exports.assetManager; if (am0.cache[f] && !am0.cache[f].released) return cb(null, am0.cache[f]); /* like the engine: one shared object per asset */
      const b = fs.readFileSync(f); const t = new Texture2D(); t.file = f; if (name === 'heroes') { const am = module.exports.assetManager; am.cache[f] = t; am.live++; am.peak = Math.max(am.peak, am.live); } [t.width, t.height] = imgSize(b); cb(null, t);
    },
    loadDir(p, type, cb) {
      const dir = RES + p;
      if (p !== 'audio' || !fs.existsSync(dir)) { cb(null, []); return; }
      const out = fs.readdirSync(dir).filter(f => /\.(mp3|ogg|wav)$/.test(f)).map(f => { const c = new AudioClip(); c.name = f.replace(/\.[^.]+$/, ''); return c; });
      cb(null, out);
    },
  };
}
const resources = makeBundle('resources', RES);
const bundles = { resources };
// ------------------------------------------------------------------ prefabs (enough of the engine to instantiate the generated .prefab files)
class Prefab { }
class Button extends Component { constructor() { super(); this.interactable = true; } }
Button.EventType = { CLICK: 'click' };
class BlockInputEvents extends Component { }
// Widget: same rules as the engine (offsets from the parent's edges, stretching when both edges are set).
class Widget extends Component {
  constructor() { super(); Object.assign(this, { alignFlags: 0, left: 0, right: 0, top: 0, bottom: 0, horizontalCenter: 0, verticalCenter: 0, abs: { l: true, r: true, t: true, b: true, h: true, v: true } }); }
  updateAlignment() {
    const p = this.node.parent; const pu = p && p.getComponent(UITransform), u = this.node.getComponent(UITransform); if (!pu || !u) return;
    const f = this.alignFlags, sx = this.node._scale.x, sy = this.node._scale.y, a = this.abs;
    const pl = -pu.width * pu.ax, pr = pu.width * (1 - pu.ax), pb = -pu.height * pu.ay, pt = pu.height * (1 - pu.ay);
    const vx = (v, abs) => abs ? v : v * pu.width, vy = (v, abs) => abs ? v : v * pu.height;
    let x = this.node._pos.x, y = this.node._pos.y;
    if ((f & 8) && (f & 32)) { const l = pl + vx(this.left, a.l), r = pr - vx(this.right, a.r); u.width = (r - l) / sx; x = l + u.ax * (r - l); }
    else if (f & 8) x = pl + vx(this.left, a.l) + u.ax * u.width * sx;
    else if (f & 32) x = pr - vx(this.right, a.r) - (1 - u.ax) * u.width * sx;
    else if (f & 16) x = (pl + pr) / 2 + vx(this.horizontalCenter, a.h) + (u.ax - 0.5) * u.width * sx;
    if ((f & 1) && (f & 4)) { const t = pt - vy(this.top, a.t), b = pb + vy(this.bottom, a.b); u.height = (t - b) / sy; y = b + u.ay * (t - b); }
    else if (f & 1) y = pt - vy(this.top, a.t) - (1 - u.ay) * u.height * sy;
    else if (f & 4) y = pb + vy(this.bottom, a.b) + u.ay * u.height * sy;
    else if (f & 2) y = (pb + pt) / 2 + vy(this.verticalCenter, a.v) + (u.ay - 0.5) * u.height * sy;
    if (isNaN(x) || isNaN(y)) throw new Error('NaN widget on ' + this.node.name);
    this.node._pos.x = x; this.node._pos.y = y;
  }
}
const classes = {}; // ccclass name -> class
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function compressUuid(u) { const h = u.replace(/-/g, ''); let o = h.slice(0, 5); for (let i = 5; i < 32; i += 3) { const v = parseInt(h.slice(i, i + 3), 16); o += B64[v >> 6] + B64[v & 63]; } return o; }
let uuidIndex = null; // sprite frame uuid -> { file, w, h, border }, script class id -> class name
function buildUuidIndex() {
  uuidIndex = { frames: {}, scripts: {} };
  const walkDir = d => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); const st = fs.statSync(p);
    if (st.isDirectory()) walkDir(p);
    else if (f.endsWith('.png.meta')) { const m = JSON.parse(fs.readFileSync(p, 'utf8')); const sf = m.subMetas && m.subMetas.f9941; if (sf) { const u = sf.userData; uuidIndex.frames[sf.uuid] = { file: p.slice(0, -5), w: u.width, h: u.height, border: [u.borderLeft, u.borderRight, u.borderTop, u.borderBottom] }; } }
    else if (f.endsWith('.ts.meta')) { const m = JSON.parse(fs.readFileSync(p, 'utf8')); uuidIndex.scripts[compressUuid(m.uuid)] = f.slice(0, -8); } } };
  walkDir(ROOT);
}
let splashTex = null;
function frameFromUuid(uuid) {
  if (!uuidIndex) buildUuidIndex();
  const sf = new SpriteFrame();
  if (uuid === '7d8f9b89-4fd1-4c9f-a3ab-38ec7cded7ca@f9941') { if (!splashTex) { splashTex = new Texture2D(); splashTex.file = '__white__'; splashTex.width = splashTex.height = 2; } sf.reset({ texture: splashTex, rect: new Rect(0, 0, 2, 2) }); return sf; }
  const f = uuidIndex.frames[uuid]; if (!f) throw new Error('prefab uses unknown sprite frame ' + uuid);
  const t = new Texture2D(); t.file = f.file; t.width = f.w; t.height = f.h;
  sf.reset({ texture: t, rect: new Rect(0, 0, f.w, f.h) }); [sf.insetLeft, sf.insetRight, sf.insetTop, sf.insetBottom] = f.border; return sf;
}
function cloneNode(src) {
  const n = new Node(src.name); n.layer = src.layer; n._active = src._active; n.angle = src.angle;
  n._pos.set(src._pos.x, src._pos.y, src._pos.z); n._scale.set(src._scale.x, src._scale.y, src._scale.z);
  for (const c of src._comps) { const k = Object.create(Object.getPrototypeOf(c)); for (const key of Object.keys(c)) k[key] = c[key]; k.node = n; k._timers = []; if (c._color) k._color = new Color(c._color.r, c._color.g, c._color.b, c._color.a); n._comps.push(k); }
  for (const ch of src.children) n.addChild(cloneNode(ch));
  const btn = n._comps.find(c => c instanceof Button);
  if (btn) { n.on('touch-start', e => { e.propagationStopped = true; }); n.on('touch-end', e => { e.propagationStopped = true; if (btn.interactable) for (const l of (n._l.click || []).slice()) l.cb.call(l.target, btn); }); }
  return n;
}
function instantiate(prefab) {
  if (prefab instanceof Node) return cloneNode(prefab);
  if (!uuidIndex) buildUuidIndex();
  const objs = prefab.json, made = {};
  const col = c => new Color(c.r, c.g, c.b, c.a);
  // nodes first
  objs.forEach((o, i) => { if (o.__type__ !== 'cc.Node') return; const n = new Node(o._name); n.layer = o._layer; n._active = o._active !== false;
    n.setPosition(o._lpos.x, o._lpos.y, 0); n.setScale(o._lscale.x, o._lscale.y, 1); n.angle = o._euler ? o._euler.z : 0; made[i] = n; });
  objs.forEach((o, i) => { if (o.__type__ === 'cc.Node' && o._parent) made[o._parent.__id__].addChild(made[i]); });
  // then components, in the order of each node's _components
  const pending = [];
  objs.forEach((o, i) => { if (o.__type__ !== 'cc.Node') return; for (const r of o._components) { const c = objs[r.__id__]; const n = made[i]; let comp;
    switch (c.__type__) {
      case 'cc.UITransform': comp = n.addComponent(UITransform); comp.setContentSize(c._contentSize.width, c._contentSize.height); comp.setAnchorPoint(c._anchorPoint.x, c._anchorPoint.y); break;
      case 'cc.Sprite': comp = n.addComponent(Sprite); comp.type = c._type; comp.sizeMode = c._sizeMode; comp.color = col(c._color); comp.spriteFrame = c._spriteFrame ? frameFromUuid(c._spriteFrame.__uuid__) : null; break;
      case 'cc.Label': comp = n.addComponent(Label); comp.fontSize = c._fontSize; comp.lineHeight = c._lineHeight; comp.color = col(c._color); comp.isBold = c._isBold; comp.horizontalAlign = c._horizontalAlign; comp.overflow = c._overflow; comp.enableWrapText = c._enableWrapText; comp.cacheMode = c._cacheMode; comp.enableOutline = !!c._enableOutline; comp.outlineWidth = c._outlineWidth || 0; if (c._outlineColor) comp.outlineColor = col(c._outlineColor); comp.string = c._string; break;
      case 'cc.Button': comp = n.addComponent(Button); comp.interactable = c._interactable;
        n.on('touch-start', e => { e.propagationStopped = true; }); n.on('touch-end', e => { e.propagationStopped = true; if (comp.interactable) for (const l of (n._l.click || []).slice()) l.cb.call(l.target, comp); }); break;
      case 'cc.Widget': comp = n.addComponent(Widget); Object.assign(comp, { alignFlags: c._alignFlags, left: c._left, right: c._right, top: c._top, bottom: c._bottom, horizontalCenter: c._horizontalCenter, verticalCenter: c._verticalCenter,
        abs: { l: c._isAbsLeft, r: c._isAbsRight, t: c._isAbsTop, b: c._isAbsBottom, h: c._isAbsHorizontalCenter, v: c._isAbsVerticalCenter } }); comp.enabled = c._enabled !== false; break;
      case 'cc.BlockInputEvents': comp = n.addComponent(BlockInputEvents); for (const t of ['touch-start', 'touch-move', 'touch-end']) n.on(t, e => { e.propagationStopped = true; }); break;
      default: {
        const name = uuidIndex.scripts[c.__type__]; const C = name && classes[name]; if (!C) throw new Error('prefab uses unknown component ' + c.__type__);
        comp = n.addComponent(C); pending.push([comp, c]);
      }
    }
    made['c' + r.__id__] = comp; } });
  // custom component fields: references to nodes / components
  for (const [comp, c] of pending) for (const k in c) { if (k.startsWith('_') || k === 'node' || k === '__prefab' || k === '__type__' || k === '__editorExtras__') continue;
    const v = c[k]; comp[k] = v && typeof v === 'object' && '__id__' in v ? (made[v.__id__] || made['c' + v.__id__] || null) : v; }
  for (const [comp] of pending) if (typeof comp.onLoad === 'function') comp.onLoad();
  return made[1];
}

module.exports = {
  __audio: audioLog, __clock: 0,
  _decorator: { ccclass: (name) => (c) => { if (name) classes[name] = c; return c; }, property: () => () => { } },
  Prefab, Button, BlockInputEvents, Widget, instantiate,
  Vec2, Vec3, Rect, Size, Color, Component, Node, UITransform, SpriteFrame, Sprite, Label, Graphics, Mask, UIOpacity, AudioClip, AudioSource, Texture2D, JsonAsset, TextAsset,
  EventTouch: class { }, EventMouse: class { },
  Layers: { Enum: { UI_2D: 1 << 25 } },
  view: { _l: [], _size: new Size(1024, 576), on(t, cb, target) { this._l.push({ cb, target }); }, off() { }, emitResize(w, h) { this._size = new Size(w, h); for (const l of this._l) l.cb.call(l.target); }, setDesignResolutionSize() { }, getVisibleSize() { return this._size; }, setOrientation() { } },
  ResolutionPolicy: { FIXED_HEIGHT: 1, SHOW_ALL: 2 },
  sys: { isMobile: false, localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } } },
  game: { end() { module.exports.__ended = true; }, on() { }, off() { }, get totalTime() { return module.exports.__clock; } }, Game: { EVENT_HIDE: 'hide' }, macro: { ORIENTATION_LANDSCAPE: 2 },
  assetManager: { cache: {}, live: 0, peak: 0, releaseAsset(a) { if (a.released) throw new Error('double release'); a.released = true; this.live--; },
    getBundle(n) { return bundles[n] || null; },
    loadBundle(n, cb) { const dir = n === 'prefabs' ? ROOT + 'prefabs/' : ROOT + 'bundles/' + n + '/'; if (!fs.existsSync(dir)) return cb(new Error('no bundle ' + n), null); bundles[n] = makeBundle(n, dir); cb(null, bundles[n]); } },
  resources, isValid: (o) => !!o && !o._destroyed,
  __stats: stats, __store: store,
  __dump(n) {
    const ui = n.getComponent(UITransform), g = n.getComponent(Graphics), l = n.getComponent(Label), sp = n.getComponent(Sprite), op = n.getComponent(UIOpacity);
    const o = { name: n.name, x: n._pos.x, y: n._pos.y, sx: n._scale.x, sy: n._scale.y, angle: n.angle, active: n.active };
    if (ui) o.ui = { w: ui.width, h: ui.height, ax: ui.ax, ay: ui.ay };
    if (g) o.g = g.ops;
    if (op && op.opacity !== undefined) o.opacity = op.opacity / 255;
    if (n.getComponent(Mask)) o.mask = true;
    if (l) o.label = { cache: l.cacheMode || 0, s: l.string, size: l.fontSize, lh: l.lineHeight, bold: !!l.isBold, color: `rgba(${l.color.r},${l.color.g},${l.color.b},1)`, align: l.horizontalAlign, wrap: l.overflow === 3, ow: l.enableOutline ? l.outlineWidth : 0, oc: l.outlineColor ? `rgba(${l.outlineColor.r},${l.outlineColor.g},${l.outlineColor.b},${l.outlineColor.a / 255})` : '#000' };
    if (sp && sp.spriteFrame) { const i = sp.spriteFrame.info; o.sprite = { sliced: sp.type === 1 ? [sp.spriteFrame.insetLeft, sp.spriteFrame.insetRight, sp.spriteFrame.insetTop, sp.spriteFrame.insetBottom] : null, tintColor: [sp.color.r, sp.color.g, sp.color.b], alpha: sp.color.a, file: i.texture.file, rx: i.rect.x, ry: i.rect.y, rw: i.rect.width, rh: i.rect.height, tint: sp.color.g < 200 }; }
    o.children = n.children.map(c => module.exports.__dump(c));
    return o;
  },
};
