declare module 'cc' {
  export const _decorator: any;
  export class Vec2 { constructor(x?: number, y?: number); x: number; y: number; set(...a: any[]): Vec2 }
  export class Vec3 { constructor(x?: number, y?: number, z?: number); x: number; y: number; z: number; set(...a: any[]): Vec3 }
  export class Rect { constructor(...a: number[]) }
  export class Size { constructor(...a: number[]); width: number; height: number }
  export class Color { constructor(r?: number, g?: number, b?: number, a?: number); r: number; g: number; b: number; a: number; static WHITE: Color; static RED: Color; set(...a: any[]): Color }
  export class Component { node: Node; enabled: boolean; scheduleOnce(fn: () => void, delay?: number): void; getComponent<T extends Component>(c: new (...a: any[]) => T): T | null; }
  export class Node { readonly worldPosition: Vec3;
    constructor(name?: string);
    static EventType: { TOUCH_START: string; TOUCH_MOVE: string; TOUCH_END: string; TOUCH_CANCEL: string; MOUSE_MOVE: string; MOUSE_WHEEL: string; ACTIVE_IN_HIERARCHY_CHANGED: string };
    readonly activeInHierarchy: boolean;
    readonly scale: Vec3;
    name: string; layer: number; active: boolean; angle: number; parent: Node | null; children: Node[];
    readonly position: Vec3;
    addChild(n: Node): void;
    addComponent<T extends Component>(c: new (...a: any[]) => T): T;
    getComponent<T extends Component>(c: new (...a: any[]) => T): T | null;
    getChildByName(name: string): Node | null;
    setPosition(x: number, y: number, z?: number): void;
    setScale(x: number, y: number, z?: number): void;
    setSiblingIndex(i: number): void;
    destroy(): boolean;
    destroyAllChildren(): void;
    on(type: string, cb: (e: any) => void, target?: any, useCapture?: boolean): void;
    off(type: string, cb?: (e: any) => void, target?: any): void;
  }
  export class UITransform extends Component { setContentSize(w: number, h: number): void; setAnchorPoint(x: number, y: number): void; convertToNodeSpaceAR(p: Vec3, out?: Vec3): Vec3; width: number; height: number }
  export class SpriteFrame { reset(i: any): void; packable: boolean; destroy(): boolean; insetLeft: number; insetRight: number; insetTop: number; insetBottom: number }
  export class Sprite extends Component { static SizeMode: { CUSTOM: number }; static Type: { SIMPLE: number; SLICED: number }; type: number; spriteFrame: SpriteFrame | null; sizeMode: number; trim: boolean; color: Color }
  export class Label extends Component {
    static HorizontalAlign: { LEFT: number; CENTER: number; RIGHT: number }; static Overflow: { NONE: number; RESIZE_HEIGHT: number }; static CacheMode: { NONE: number; BITMAP: number; CHAR: number }; cacheMode: number;
    string: string; fontSize: number; lineHeight: number; color: Color; isBold: boolean; horizontalAlign: number; overflow: number; enableWrapText: boolean; enableOutline: boolean; outlineColor: Color; outlineWidth: number }
  export class Graphics extends Component {
    fillColor: Color; strokeColor: Color; lineWidth: number;
    clear(): void; rect(x: number, y: number, w: number, h: number): void; circle(x: number, y: number, r: number): void;
    moveTo(x: number, y: number): void; lineTo(x: number, y: number): void; fill(): void; stroke(): void }
  export class Mask extends Component {}
  export class BlockInputEvents extends Component { }
  export class UIOpacity extends Component { opacity: number }
  export class AudioClip { name: string }
  export class AudioSource extends Component { clip: AudioClip | null; loop: boolean; volume: number; play(): void; stop(): void; playOneShot(c: AudioClip, v?: number): void }
  export class Texture2D { static Filter: { NEAREST: number; LINEAR: number; NONE: number }; static PixelFormat: { RGBA8888: number }; width: number; height: number; setFilters(a: number, b: number): void; setMipFilter(a: number): void; reset(info: { width: number; height: number; format?: number }): void; uploadData(data: ArrayBufferView): void }
  export class JsonAsset { json: any }
  export class TextAsset { text: string }
  export class Prefab { }
  export function instantiate(p: Prefab): Node;
  export class Widget extends Component { updateAlignment(): void; left: number; right: number; top: number; bottom: number; }
  export class Button extends Component { static EventType: { CLICK: string }; interactable: boolean }
  export class EventTouch { propagationStopped: boolean; target: any; getUILocation(): Vec2; getUIDelta(): Vec2 }
  export class EventMouse { propagationStopped: boolean; getUILocation(): Vec2; getScrollY(): number }
  export const Layers: { Enum: { UI_2D: number } };
  export const view: { on(t: string, cb: () => void, target?: any): void; off(t: string, cb: () => void, target?: any): void; setDesignResolutionSize(w: number, h: number, p: number): void; getVisibleSize(): Size; setOrientation(o: number): void };
  export const ResolutionPolicy: { FIXED_HEIGHT: number; SHOW_ALL: number };
  export const sys: { isMobile: boolean; localStorage: { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void } };
  export const game: { totalTime: number; end(): void; on(t: string, cb: () => void, target?: any): void; off(t: string, cb: () => void, target?: any): void };
  export const Game: { EVENT_HIDE: string };
  export const macro: { ORIENTATION_LANDSCAPE: number };
  export namespace AssetManager {
    class Bundle { name: string; getInfoWithPath(path: string, type?: any): any; load(path: string, type: any, cb: (err: any, asset: any) => void): void; loadDir(path: string, type: any, cb: (err: any, assets: any[]) => void): void }
  }
  export const resources: AssetManager.Bundle;
  export const assetManager: { releaseAsset(a: any): void; getBundle(name: string): AssetManager.Bundle | null; loadBundle(name: string, cb: (err: any, bundle: AssetManager.Bundle) => void): void };
  export function isValid(o: any, strict?: boolean): boolean;
}
