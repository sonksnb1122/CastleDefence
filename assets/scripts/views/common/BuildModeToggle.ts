import { Node } from 'cc';
import { G } from '../../core/Globals';
import { L } from '../../core/Loc';
import { PrefabButton, PrefabUi } from './PrefabUi';
import { templateButton } from './ButtonTemplate';
import { COLORS } from './UIKit';

/**
 * Build mode button, made next to the "Cancel placement" button of a screen (as its child, so it is shown only
 * while placing; the pair is centered at the bottom): free placement or grid placement (towers and buildings snap to rows and columns). The mode is
 * kept with the settings (Main.gridPlacement).
 */
export class BuildModeToggle {
    readonly btn: PrefabButton;

    constructor(cancel: Node, private onChange: (grid: boolean) => void) {
        const s = PrefabUi.size(cancel), w = 210, gap = 12;
        this.btn = templateButton(cancel, '', { width: w, height: s.height, fontSize: 15, name: 'BuildModeButton', onClick: () => this.toggle() });
        this.btn.node.setPosition(s.width / 2 + gap + w / 2, 0, 0);
        // The two buttons together are centered: Cancel moves left by half of the width added on its right.
        const p = cancel.position;
        cancel.setPosition(p.x - (gap + w) / 2, p.y, p.z);
        this.refresh();
    }

    get grid(): boolean { return G.main.gridPlacement; }

    toggle() {
        G.main.setGridPlacement(!G.main.gridPlacement);
        this.refresh();
        this.onChange(this.grid);
    }

    refresh() {
        this.btn.setText(L(this.grid ? 'STR_BUILD_MODE_GRID' : 'STR_BUILD_MODE_FREE'));
        this.btn.setColor(this.grid ? COLORS.buttonOk : COLORS.button);
    }

    /** Toast text after a change. */
    static hint(grid: boolean): string { return L(grid ? 'STR_BUILD_GRID_HINT' : 'STR_BUILD_FREE_HINT'); }
}
