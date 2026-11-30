// Compiles the game scripts for the headless simulator: <project>/sim_build (not copied to git).
// Usage: node tools/sim/build.js        (needs Node.js 18+; TypeScript from npm, downloaded by npx the first time)
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const here = __dirname;
const out = path.resolve(here, '../../sim_build');
let tsc;
try { tsc = 'node "' + require.resolve('typescript/bin/tsc') + '"'; } catch (e) { tsc = 'npx --yes -p typescript@5.4 tsc'; }
console.log('Compiling the game scripts -> ' + out);
try {
    execSync(`${tsc} -p "${path.join(here, 'tsconfig.json')}"`, { stdio: 'inherit' });
} catch (e) {
    console.error('TypeScript errors: fix them first (the simulator runs the real game code).');
    process.exit(1);
}
// The fake engine module ('cc'): enough of Cocos Creator to run the game logic and the UI code without a window.
const cc = path.join(out, 'node_modules/cc');
fs.mkdirSync(cc, { recursive: true });
fs.copyFileSync(path.join(here, 'fakecc.js'), path.join(cc, 'index.js'));
console.log('Done. Run: node tools/sim/batch.js --waves 140 --variant full --seeds 1-8');
