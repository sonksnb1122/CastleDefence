import { Tutorial } from './Tutorial';
import { L } from '../core/Loc';
import { towerName } from './SkillCards';
import { Node, Texture2D, Sprite, SpriteFrame, Label, Color, isValid, EventTouch, BlockInputEvents } from 'cc';
import { SpriteAnim } from '../combat/SpriteAnim';
import { Assets } from '../core/Assets';
import { ConfigMgr } from '../core/ConfigMgr';
import { G } from '../core/Globals';
import { ResourceMgr } from '../core/ResourceMgr';
import { TopBar } from './common/TopBar';
import { HeroCardView } from './items/HeroCardView';
import { NewHeroView } from './popups/NewHeroView';
import { HeroInfoView } from './popups/HeroInfoView';
import { HeroRecruitView } from './screens/HeroRecruitView';
import { confirm, toast } from './common/Popups';
import { bookCard, skillDescription, skillName, updateSkillArts } from './SkillCards';
import { HeroSkillService } from '../core/services/HeroSkillService';
import { openPopup } from './common/PopupTemplate';
import { PrefabButton, PrefabUi } from './common/PrefabUi';
import { COLORS, ScrollList, costRow, hex, mk, panel, sprite, text } from './common/UIKit';
import { equipmentSlotNames, heroPromoteWindow, heroUpgradedWindow } from './HeroPromoteWindow';
import { forgeWindow, uiFrame } from './ForgeWindow';
import { heroEquipWindow } from './HeroEquipWindow';
import { storageWindow } from './StorageWindow';
import { templateButton } from './common/ButtonTemplate';
import { deployTargetName } from './HeroDeploy';

const CARD_H = 190;


/**
 * Animated hero card: the card background (sprites/cards/bg_*), the hero idle animation (bundle sheet with a
 * transparent background) and the frame of the hero's stars (sprites/cards/frame_<n>star) on top, as heroes.json
 * "card" lays them out. Background and frame are small preloaded pictures, drawn at once; the sheets are very
 * large, so a card only holds its sheet while it is visible and gives the memory back as soon as it is scrolled
 * away or the screen closes.
 */
export class CardArt {
    private tex: Texture2D | null = null;
    private frames: SpriteFrame[] = [];
    private anim: SpriteAnim | null = null;
    private spriteNode: Node | null = null;
    private frameSprite: Sprite | null = null;
    private state: 'idle' | 'loading' | 'ready' = 'idle';
    private wanted = false;
    private starCount = 0;
    /** Display scale: frame pixels -> holder pixels (the card fills the holder like the old card sheets did). */
    private kx: number;
    private ky: number;

    constructor(private holder: Node, private hero: any, private w: number, private h: number) {
        const c = ConfigMgr.heroCard;
        this.kx = w / c.frameW; this.ky = h / c.frameH;
        // Background under the sprite, frame on top (the sprite is inserted between them when it loads).
        const bgPath = ConfigMgr.heroBgPath(hero);
        const bg = bgPath ? Assets.frames(bgPath, c.cellW, c.cellH)[0] : null;
        if (bg) sprite(holder, bg, c.cellW * this.kx, c.cellH * this.ky, c.offsetX * this.kx, c.offsetY * this.ky).node.name = 'CardBg';
        this.frameSprite = sprite(holder, null, w, h);
        this.frameSprite.node.name = 'CardFrame';
        this.drawFrame();
    }

    /** Stars of the card frame (promoted heroes have more than their printed stars); 0 = the hero's own stars. */
    get stars(): number { return this.starCount; }
    set stars(n: number) { this.starCount = n; this.drawFrame(); }

    private drawFrame() {
        if (!this.frameSprite || !isValid(this.frameSprite.node)) return;
        const c = ConfigMgr.heroCard;
        const n = this.starCount || (this.hero && this.hero.stars) || c.minStars;
        const f = Assets.frames(ConfigMgr.heroFramePath(n), c.frameW, c.frameH)[0] || null;
        this.frameSprite.spriteFrame = f;
    }

    /** Ask for the art to be shown (true) or freed (false). Safe to call every frame. */
    setWanted(v: boolean) {
        this.wanted = v;
        if (v && this.state === 'idle') {
            this.state = 'loading';
            Assets.loadTextureOnDemand(this.hero.imagePath, tex => this.onLoaded(tex));
        } else if (!v && this.state === 'ready') {
            this.free();
        }
    }

    private onLoaded(tex: Texture2D | null) {
        if (!tex) { this.state = 'ready'; return; }            // missing art: background and frame only
        if (!this.wanted || !isValid(this.holder)) {            // scrolled away while loading
            Assets.releaseTexture(tex);
            this.state = 'idle';
            return;
        }
        const c = ConfigMgr.heroCard, card = this.hero.card || {};
        this.tex = tex;
        this.frames = Assets.slice(tex, c.cellW, c.cellH, card.frames || c.cols * c.cols);
        const s = sprite(null, null, c.cellW * this.kx, c.cellH * this.ky, c.offsetX * this.kx, c.offsetY * this.ky);
        s.node.name = 'CardHero';
        // Between the background and the frame.
        this.holder.addChild(s.node);
        const fi = this.frameSprite && isValid(this.frameSprite.node) ? this.holder.children.indexOf(this.frameSprite.node) : -1;
        if (fi >= 0) s.node.setSiblingIndex(fi);
        this.spriteNode = s.node;
        this.anim = new SpriteAnim(s);
        const durations = Array.isArray(card.durations) ? card.durations.map((ms: number) => ms / 1000) : undefined;
        this.anim.play(this.frames, card.frameTime || c.frameTime, true, durations);
        this.state = 'ready';
    }

    update(dt: number) { if (this.anim) this.anim.update(dt); }

    /** Drop the animated sprite and release the sheet (background and frame stay). */
    free() {
        if (this.spriteNode && isValid(this.spriteNode)) this.spriteNode.destroy();
        this.spriteNode = null;
        this.anim = null;
        for (const f of this.frames) f.destroy();
        this.frames = [];
        Assets.releaseTexture(this.tex);
        this.tex = null;
        this.wanted = false;
        if (this.state !== 'loading') this.state = 'idle';
    }
}

interface CardEntry { art: CardArt; list: ScrollList; top: number; }

/**
 * Hero recruitment (prefabs/screens/HeroRecruit): owned heroes on the left, heroes
 * not recruited yet on the right. Each hero is a card (prefabs/items/HeroCard):
 * animated card image on the left (the stars are part of the image), buffs listed
 * vertically on the right.
 */
export class HeroRecruitScreen {
    root: Node;
    private rm = ResourceMgr.inst;
    private topBar: TopBar;
    private owned: ScrollList;
    private locked: ScrollList;
    private ownedTitle: Label;
    private lockedTitle: Label;
    private recruitBtn: PrefabButton;
    private costNode: Node;
    private listW: number;
    private cards: CardEntry[] = [];
    private popupArt: CardArt | null = null;
    /** Hero window opened by tapping a card (see openHero). */
    private heroWin: { v: HeroInfoView; art: CardArt; heroId: string } | null = null;
    /** Cards of the 6-star promotion windows (animated by update()). */
    private windowArts: CardArt[] = [];

    constructor(parent: Node) {
        const W = G.main.W;
        const v = PrefabUi.view('screens/HeroRecruit', parent, HeroRecruitView);
        this.root = v.node;
        this.topBar = new TopBar(v.topBarSlot!);
        // The two lists are as wide as the screen allows; their framed areas come from the prefab.
        this.listW = Math.min(470, W / 2 - 42);
        this.owned = this.makeList(v.ownedArea!);
        this.locked = this.makeList(v.lockedArea!);
        this.ownedTitle = v.ownedTitle!;
        this.lockedTitle = v.lockedTitle!;
        new PrefabButton(v.backButton, () => G.main.goto('inCastle'));
        // Equipment: Storage, Forge (crafting) and Equipment (hero equipment) at the bottom right, mirrored from Back,
        // a little narrower than Back so the three stay right of the middle bar.
        if (v.backButton) {
            const bs = PrefabUi.size(v.backButton), bp = v.backButton.position, w = Math.min(bs.width, 106), gap = 2;
            const right = -bp.x + bs.width / 2;
            const add = (i: number, text: string, name: string, onClick: () => void) => {
                const b = templateButton(v.backButton!.parent!, text, { width: w, height: bs.height, fontSize: 15, color: COLORS.buttonAlt, name, onClick });
                b.node.setPosition(right - w / 2 - i * (w + gap), bp.y, 0);
            };
            add(0, L('STR_HE_BTN'), 'HeroEquipButton', () => this.openEquipment());
            add(1, L('STR_FORGE_BTN'), 'ForgeButton', () => forgeWindow(this.root));
            add(2, L('STR_ST_BTN'), 'StorageButton', () => storageWindow(this.root, () => this.rebuild()));
        }
        this.recruitBtn = new PrefabButton(v.recruitButton, () => this.recruit());
        this.costNode = v.recruitCost!;
        this.rebuild();
        Tutorial.show('heroes', { recruit: () => v.recruitButton, owned: () => v.ownedArea, locked: () => v.lockedArea });
    }

    /** Scroll list filling a list area of the prefab (the area keeps its height, its width follows the screen). */
    private makeList(area: Node): ScrollList {
        const h = PrefabUi.size(area).height;
        PrefabUi.setSize(area, this.listW, h);
        const frame = area.getChildByName('Frame');
        if (frame) { const k = frame.scale.x || 1; PrefabUi.setSize(frame, (this.listW + 36) / k, (h + 36) / k); }
        return new ScrollList(area, 0, 0, this.listW, h, false);
    }

    private rebuild() {
        for (const c of this.cards) c.art.free();
        this.cards.length = 0;
        const heroes: any[] = ConfigMgr.heroes.heroes;
        const mine = heroes.filter(h => this.rm.ownsHero(h.id));
        const others = heroes.filter(h => !this.rm.ownsHero(h.id));
        const limit = this.rm.heroLimit;
        this.ownedTitle.string = L('STR_OWNED_HEROES', { n: mine.length, max: limit });
        this.lockedTitle.string = L('STR_NOT_RECRUITED_N', { n: others.length });
        this.fill(this.owned, mine, true);
        this.fill(this.locked, others, false);
        // The price grows with every hero owned; the Base level limits how many heroes can be owned.
        this.costNode.destroyAllChildren();
        const full = mine.length >= limit;
        if (others.length > 0 && !full) costRow(this.costNode, this.rm.recruitCost(), 0, 0, { align: 'center', size: 24, fontSize: 17, bold: true });
        else text(this.costNode, others.length === 0 ? L('STR_ALL_RECRUITED') : L('STR_UPGRADE_THE_BASE'), 15, 0, 0, { bold: true });
        this.recruitBtn.setEnabled(others.length > 0 && !full);
    }

    private fill(list: ScrollList, heroes: any[], owned: boolean) {
        list.clear();
        heroes.forEach((h, i) => this.card(list, h, i, owned));
        list.setContentHeight(heroes.length * CARD_H + 8);
    }

    /** Stars of a hero's card frame (promoted heroes included). */
    private promotedStars(heroId: string): number { return this.rm.heroes.stars(heroId); }

    private buffLines(heroId: string): string[] {
        // Learned skills first, then the buffs (passive skill buffs are part of them).
        const skills = this.rm.skills.learned(heroId).map(id => L('STR_SKILL_LINE', { name: skillName(id), kind: HeroSkillService.isPassive(id) ? L('STR_PASSIVE') : L('STR_ACTIVE') }));
        return skills.concat(this.rm.heroBuffs(heroId).map(b => {
            const info = ConfigMgr.buffInfo(b.key);
            return `${info.name}${b.towerId ? ' (' + towerName(b.towerId) + ')' : ''} +${b.value}${info.unit}`;
        }));
    }

    /** One hero card (prefabs/items/HeroCard): animated image on the left, buffs listed vertically on the right. */
    private card(list: ScrollList, hero: any, index: number, owned: boolean) {
        const top = 4 + index * CARD_H;
        const v = PrefabUi.view('items/HeroCard', list.content, HeroCardView);
        v.node.setPosition(0, -top - CARD_H / 2 + 4, 0);
        // Cards are as wide as the list (narrow screens have narrower lists).
        const cw = this.listW - 22, ch = CARD_H - 8;
        PrefabUi.setSize(v.node, cw, ch);
        if (v.frame) { const k = v.frame.node.scale.x || 1; PrefabUi.setSize(v.frame.node, cw / k, ch / k); }
        PrefabUi.align(v.node);
        // Heroes not recruited yet are dimmed.
        if (!owned && v.frame) v.frame.color = new Color(150, 150, 165, 255);
        const holder = v.art!;
        if (v.placeholder) v.placeholder.string = hero.name.split(' ')[0];
        const art = PrefabUi.size(holder);
        const cardArt = new CardArt(holder, hero, art.width + 8, art.height + 8);
        cardArt.stars = this.promotedStars(String(hero.id));
        this.cards.push({ art: cardArt, list, top });
        v.heroName!.string = hero.name;
        v.heroName!.color = hex(owned ? COLORS.text : COLORS.textDim);
        v.passive!.node.active = !!hero.passive;
        if (hero.passive) v.passive!.string = `[${hero.passive.name}]`;
        // Buffs start right under the passive (or under the name when there is none).
        const b = v.buffs!;
        b.node.setPosition(b.node.position.x, v.heroName!.node.position.y - (hero.passive ? 36 : 22) + 8, 0);
        b.string = this.buffLines(hero.id).slice(0, 8).join('\n');
        b.color = hex(owned ? '#bfe8b0' : COLORS.textDim);
        // No "+" on the card: skills are learned from the hero window (tap the card).
        if (v.learnButton) v.learnButton.active = false;
        // Tap the card (without scrolling the list): the hero window.
        let moved = 0;
        v.node.on(Node.EventType.TOUCH_START, () => { moved = 0; }, this);
        v.node.on(Node.EventType.TOUCH_MOVE, (e: EventTouch) => { const d = e.getUIDelta(); moved += Math.abs(d.x) + Math.abs(d.y); }, this);
        v.node.on(Node.EventType.TOUCH_END, () => { if (moved < 10) this.openHero(String(hero.id)); }, this);
    }

    /**
     * Hero window (prefabs/popups/NewHero without its Close button): animated card, stars, buffs and
     * skills with their description. Icon buttons: learn a skill, promote (straight to 5 stars). A tap outside
     * the window closes it.
     */
    openHero(heroId: string) {
        this.closeHero();
        const hero = ConfigMgr.heroDef(heroId);
        const owned = this.rm.ownsHero(heroId);
        const v = PrefabUi.view('popups/HeroInfo', this.root, HeroInfoView);
        const pw = PrefabUi.size(v.node);
        if (pw.width > G.main.W - 40 || pw.height > G.main.H - 30) {
            v.resize(Math.min(pw.width, G.main.W - 40), Math.min(pw.height, G.main.H - 30));
            PrefabUi.align(v.node);
        }
        v.setTitle(hero.name);
        // The window keeps its taps; a tap on the dark veil around it closes it.
        if (v.backing) v.backing.addComponent(BlockInputEvents);
        const veil = v.node.getChildByName('Veil');
        if (veil) veil.on(Node.EventType.TOUCH_END, () => this.closeHero(), this);

        // Card on the left (the prefab "Art" panel).
        const a = PrefabUi.size(v.art!);
        const ca = new CardArt(v.art!, hero, a.width + 8, a.height + 8);
        ca.stars = this.promotedStars(heroId);
        ca.setWanted(true);

        // Texts in the prefab "InfoArea", stacked from the top in a scroll list (long skill lists scroll).
        const area = PrefabUi.size(v.infoArea!);
        const list = new ScrollList(v.infoArea!, 0, 0, area.width, area.height, false);
        const tw = area.width - 16, left = -tw / 2;
        let y = -4;
        const put = (str: string, size: number, color: string, bold = false, gap = 4) => {
            const l = text(list.content, str, size, left, y, { ax: 0, ay: 1, width: tw, color, bold });
            y -= PrefabUi.labelHeight(l) + gap;
            return l;
        };
        put(owned ? L('STR_RECRUITED') : L('STR_NOT_RECRUITED_YET'), 13, owned ? COLORS.good : COLORS.textDim, false, 8);
        if (hero.passive) put(`[${hero.passive.name}]`, 15, COLORS.accent, true, 4);
        // Rolled buffs (one per star) and the card passive; passive skills are listed with the skills.
        const buffs = (this.rm.data.heroRolls[heroId] || []).concat(hero.passive ? hero.passive.buffs : []);
        put(buffs.map(b => { const i = ConfigMgr.buffInfo(b.key); return `${i.name}${b.towerId ? ' (' + towerName(b.towerId) + ')' : ''} +${b.value}${i.unit}`; }).join('\n') || L('STR_NO_BUFF'), 14, '#bfe8b0', false, 14);
        // 6 stars: class formation (placeholder), equipment slots (empty for now) and where the hero is deployed.
        const six = owned ? this.rm.heroes.sixData(heroId) : null;
        if (six) {
            put(L('STR_HI_FORMATION', { v: six.formation || L('STR_HI_FORMATION_NONE') }), 14, '#e7a8ff', true, 8);
            put(L('STR_HI_EQUIPMENT'), 15, COLORS.text, true, 6);
            const slots: string[] = (ConfigMgr.heroes.sixStar && ConfigMgr.heroes.sixStar.equipmentSlots) || [];
            const names = equipmentSlotNames(), sw = Math.min(64, (tw - (slots.length - 1) * 6) / Math.max(1, slots.length));
            // The pieces worn (picture tinted with the set color); tap a slot or the button: equipment window.
            const worn = this.rm.equipment.worn(heroId);
            slots.forEach((k, i) => {
                const x = left + sw / 2 + i * (sw + 6);
                const box = panel(list.content, x, y - sw / 2, sw, sw, '#1b1f3f', COLORS.accent, 230);
                const it = worn[k];
                if (it) {
                    const f = uiFrame('equip_' + k);
                    const set = ConfigMgr.equipSet(ConfigMgr.equipItem(it.id).set);
                    if (f) { const sp = sprite(list.content, f, sw - 16, sw - 16, x, y - sw / 2 + 5); sp.color = hex(set.color); }
                } else text(list.content, '+', 22, x, y - sw / 2 + 5, { color: COLORS.textDim, bold: true });
                text(list.content, names[i], 10, x, y - sw + 9, { color: '#e6e9f5', bold: true });
                list.tap(box, () => this.openEquipment(heroId));
            });
            y -= sw + 8;
            const eqBtn = templateButton(list.content, L('STR_HE_OPEN'), { width: 150, height: 32, fontSize: 14, color: COLORS.buttonAlt, name: 'EquipButton', onClick: () => this.openEquipment(heroId) });
            eqBtn.node.setPosition(left + 75, y - 16, 0);
            y -= 42;
            const dep = this.rm.heroes.deployment(heroId);
            put(dep ? L('STR_HI_DEPLOYED', { where: deployTargetName(dep.kind, dep.uid) }) : L('STR_HI_NOT_DEPLOYED'), 13, dep ? COLORS.good : COLORS.textDim, true, 6);
            if (dep) {
                const btn = templateButton(list.content, L('STR_HI_RECALL'), { width: 120, height: 32, fontSize: 14, color: COLORS.button, name: 'RecallButton', onClick: () => {
                    this.rm.heroes.undeploy(heroId);
                    toast(this.root, L('STR_RECALLED', { name: hero.name }), true);
                    this.openHero(heroId);
                } });
                btn.node.setPosition(left + 60, y - 16, 0);
                y -= 40;
            }
            y -= 6;
        }
        const learned = this.rm.skills.learned(heroId);
        put(L('STR_SKILLS'), 16, COLORS.text, true, 6);
        if (learned.length === 0) put(L('STR_NO_SKILL_LEARNED'), 13, COLORS.textDim);
        for (const id of learned) {
            put(`${skillName(id)}  (${HeroSkillService.isPassive(id) ? L('STR_PASSIVE') : L('STR_ACTIVE')})`, 14, HeroSkillService.isPassive(id) ? '#9fe8ff' : COLORS.accent, true, 2);
            put(skillDescription(id), 13, '#e6e0f0', false, 10);
        }
        list.setContentHeight(-y + 4);

        // Icon buttons pinned under the texts (prefab "LearnButton" / "PromoteButton").
        const sk = this.rm.skills, hs = this.rm.heroes;
        v.learnButton!.active = v.promoteButton!.active = owned;
        if (owned) {
            const learnWhy = !sk.learnUnlocked ? L('STR_LEARN_NEED_RESEARCH')
                : !sk.canLearnMore(heroId) ? L('STR_NO_FREE_SLOT') : !this.rm.isPreparation ? L('STR_NO_LEARN_IN_COMBAT') : null;
            this.iconButton(v.learnButton!, 'learn_skill', learnWhy, () => this.openLearn(heroId));
            // Below 5 stars: promotion straight to 5 stars; at 5 stars: the 6-star window (it shows what is missing).
            const five = hs.stars(heroId) === 5;
            const promoteWhy = five ? null : hs.promoteBlock(heroId) || (!this.rm.isPreparation ? L('STR_NO_PROMOTE_IN_COMBAT') : null);
            this.iconButton(v.promoteButton!, 'star_up', promoteWhy, () => five ? this.promote6(heroId) : this.promote(heroId));
            if (hs.stars(heroId) >= 6) v.promoteButtonCaption!.string = L('STR_MAX_STARS');
            else if (five) v.promoteButtonCaption!.string = L('STR_PROMOTE_6');
            if (learnWhy) v.learnButtonCaption!.color = hex(COLORS.textDim);
            if (promoteWhy) v.promoteButtonCaption!.color = hex(COLORS.textDim);
        }
        this.heroWin = { v, art: ca, heroId };
        if (owned) Tutorial.show('heroInfo', { art: () => v.art, info: () => v.infoArea, learn: () => v.learnButton, promote: () => v.promoteButton });
    }

    /**
     * Icon button of the hero window: picture from building.json "uiIcons" on the prefab "Icon" sprite.
     * A disabled one is greyed out and tells why when tapped.
     */
    private iconButton(n: Node, icon: string, why: string | null, onTap: () => void) {
        const cfg = ConfigMgr.uiIcon(icon);
        const frames = cfg ? Assets.frames(cfg.path, cfg.size, cfg.size) : [];
        const sp = n.getChildByName('Icon') ? n.getChildByName('Icon')!.getComponent(Sprite) : null;
        if (sp && frames.length) {
            sp.sizeMode = Sprite.SizeMode.CUSTOM;
            sp.spriteFrame = frames[0];
            sp.color = why ? new Color(110, 110, 120, 200) : Color.WHITE;
        }
        n.addComponent(BlockInputEvents);
        n.on(Node.EventType.TOUCH_END, () => {
            if (why) { toast(this.root, why); return; }
            G.main.playSfx('click');
            onTap();
        }, this);
    }

    private promote(heroId: string) {
        const hs = this.rm.heroes;
        const hero = ConfigMgr.heroDef(heroId);
        const s = hs.stars(heroId);
        const gain = 5 - s;
        confirm(this.root, L('STR_PROMOTE_HERO'), L('STR_PROMOTE_ASK', { name: hero.name, s, n: gain }), () => {
            const res = hs.promote(heroId);
            if (res.error) { toast(this.root, res.error); return; }
            const names = res.buffs!.map(b => { const i = ConfigMgr.buffInfo(b.key); return `${i.name} +${b.value}${i.unit}`; });
            G.main.playSfx('upgrade');
            toast(this.root, L('STR_PROMOTED', { name: hero.name, list: names.join(', ') }), true);
            this.rebuild();
            this.openHero(heroId);
        }, L('STR_PROMOTE'), L('STR_CANCEL'), { label: L('STR_COST'), cost: hs.promoteCost(heroId)! });
    }

    /** Hero equipment window (6-star heroes), on this hero. */
    private openEquipment(heroId?: string) {
        this.closeHero();
        heroEquipWindow(this.root, heroId, () => this.rebuild());
    }

    /** Promotion 5 -> 6 stars: its window, then the result window, then the hero window again. */
    private promote6(heroId: string) {
        this.closeHero();
        const w = heroPromoteWindow(this.root, heroId, res => {
            this.rebuild();
            const r = heroUpgradedWindow(this.root, heroId, res.before, res.after, res.added, () => {
                if (r.art) this.windowArts.splice(this.windowArts.indexOf(r.art), 1);
                this.openHero(heroId);
            });
            if (r.art) this.windowArts.push(r.art);
        });
        if (w.art) this.windowArts.push(w.art);
    }

    private closeHero() {
        if (!this.heroWin) return;
        this.heroWin.art.free();
        this.heroWin.v.close();
        this.heroWin = null;
    }

    /** Popup (PopupTemplate) listing the skill books this hero can learn. */
    private openLearn(heroId: string) {
        const hero = ConfigMgr.heroDef(heroId);
        const sk = this.rm.skills;
        const W = Math.min(760, G.main.W - 60), H = G.main.H - 50;
        const v = openPopup(this.root, { title: L('STR_LEARN_SKILL'), width: W, height: H, buttons: [{ text: L('STR_CLOSE') }] });
        const list = new ScrollList(v.content, 0, 4, W - 40, H - 128, false);
        const host = list.content;
        const slots = sk.freeSlots(heroId);
        const rule = this.rm.heroes.stars(heroId) >= 5 ? L('STR_RULE_5STAR') : L('STR_RULE_1SKILL');
        const open = slots.length === 2 ? L('STR_ACTIVE_OR_PASSIVE') : (slots[0] ? L(slots[0] === 'passive' ? 'STR_PASSIVE' : 'STR_ACTIVE') : '-');
        text(host, L('STR_LEARN_HEADER', { name: hero.name, rule, slot: open }), 15, 0, -14, { width: W - 70 });
        costRow(host, sk.learnCost, -(W - 70) / 2, -40, { label: L('STR_LEARN_COST'), size: 18, fontSize: 14 });
        const books = sk.learnableBooks(heroId);
        const cw = W - 70, ch = 162, top = 60;
        books.forEach((id, i) => bookCard(host, id, 0, -top - i * (ch + 8) - ch / 2, cw, ch, {
            count: sk.bookCount(id), price: sk.learnCost,
            onBuy: () => {
                const err = sk.learn(heroId, id);
                if (err) { toast(this.root, err); return; }
                G.main.playSfx('upgrade');
                toast(this.root, L('STR_LEARNED', { name: hero.name, skill: skillName(id) }), true);
                v.close();
                this.rebuild();
                if (this.heroWin && this.heroWin.heroId === heroId) this.openHero(heroId);
            },
        }));
        if (books.length === 0) text(host, L('STR_NO_BOOK_FOR_HERO'), 15, 0, -top - 40, { color: COLORS.textDim });
        list.setContentHeight(top + Math.max(1, books.length) * (ch + 8) + 10);
    }

    private recruit() {
        const res = this.rm.recruitHero();
        if (res.error) { toast(this.root, res.error); return; }
        const hero = ConfigMgr.heroDef(res.heroId!);
        this.rebuild();
        G.main.playSfx('win');
        // Reveal window (prefabs/popups/NewHero) with the animated card.
        const v = PrefabUi.view('popups/NewHero', this.root, NewHeroView);
        const art = PrefabUi.size(v.art!);
        this.popupArt = new CardArt(v.art!, hero, art.width + 8, art.height + 8);
        this.popupArt.setWanted(true);
        v.heroName!.string = hero.name;
        v.passive!.node.active = !!hero.passive;
        if (hero.passive) v.passive!.string = `[${hero.passive.name}]`;
        v.buffs!.string = this.buffLines(hero.id).join('\n');
        new PrefabButton(v.closeButton, () => {
            if (this.popupArt) { this.popupArt.free(); this.popupArt = null; }
            v.close();
        });
    }

    update(dt: number) {
        // Only the cards inside (or just next to) the visible part of a list keep their texture.
        for (const c of this.cards) {
            const from = c.list.scroll - CARD_H * 0.5, to = c.list.scroll + c.list.viewHeight + CARD_H * 0.5;
            c.art.setWanted(c.top + CARD_H > from && c.top < to);
            c.art.update(dt);
        }
        if (this.popupArt) this.popupArt.update(dt);
        if (this.heroWin) this.heroWin.art.update(dt);
        for (const a of this.windowArts) a.update(dt);
        updateSkillArts(dt);
    }

    destroy() {
        for (const c of this.cards) c.art.free();
        this.cards.length = 0;
        if (this.popupArt) { this.popupArt.free(); this.popupArt = null; }
        for (const a of this.windowArts) a.free();
        this.windowArts.length = 0;
        this.closeHero();
        this.topBar.destroy();
        this.root.destroy();
    }
}
