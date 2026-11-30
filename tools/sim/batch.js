// Runs many bot games at once (one process per game, several in parallel) and sums them up.
// Build first: node tools/sim/build.js   (again after every change of the game scripts)
//
// Usage: node tools/sim/batch.js [--waves 140] [--variant full] [--seeds 1-8 | --seeds 1,3,5] [--jobs 4]
//                                [--env NAME=value ...] [--tag name]
//   --variant  good | full | lazy | slow | heroes   (see bot.js; "full" buys every technology and promotes heroes)
//   --env      environment variables of bot.js, e.g. --env STATS=1 (damage tables), --env LOAD=<save.json>
//   Results: one line per game here, and <project>/sim_out/<tag or time>.csv + .log (the full bot output).
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : def; };
const waves = +opt('waves', 140), variant = opt('variant', 'full');
const jobs = Math.max(1, +opt('jobs', Math.max(1, os.cpus().length - 1)));
const seedsArg = opt('seeds', '1-4');
const seeds = [];
for (const part of seedsArg.split(',')) {
    const m = part.split('-').map(Number);
    for (let s = m[0]; s <= (m[1] || m[0]); s++) seeds.push(s);
}
const env = Object.assign({}, process.env);
args.forEach((a, i) => { if (a === '--env') { const [k, ...v] = args[i + 1].split('='); env[k] = v.join('='); } });
const root = path.resolve(__dirname, '../..');
if (!fs.existsSync(path.join(root, 'sim_build/assets/scripts/Main.js'))) { console.error('Run "node tools/sim/build.js" first.'); process.exit(1); }
const tag = opt('tag', new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19));
const outDir = path.join(root, 'sim_out');
fs.mkdirSync(outDir, { recursive: true });
const log = fs.createWriteStream(path.join(outDir, tag + '.log'));

const results = [];
let next = 0, running = 0;
const t0 = Date.now();
console.log(`${seeds.length} games, ${waves} waves, variant ${variant}, ${jobs} at once`);

function parse(seed, text, ms) {
    const line = (k) => { const l = text.split('\n').find(x => x.startsWith(k + ' ')); try { return l ? JSON.parse(l.slice(k.length + 1)) : null; } catch (e) { return null; } };
    const res = line('RESULT') || {}, ms2 = line('MILESTONES') || {};
    const r = { seed, dead: !!res.dead, lastWave: res.lastWave || ms2.lastWave || 0, seconds: Math.round(ms / 1000) };
    for (const k of Object.keys(ms2)) if (k !== 'dead' && k !== 'lastWave' && typeof ms2[k] !== 'object') r['m_' + k] = ms2[k];
    return r;
}

function run() {
    while (running < jobs && next < seeds.length) {
        const seed = seeds[next++];
        running++;
        const start = Date.now();
        let text = '';
        const p = spawn(process.execPath, [path.join(__dirname, 'bot.js'), String(waves), variant, String(seed)], { env });
        p.stdout.on('data', d => { text += d; });
        p.stderr.on('data', d => { text += d; });
        p.on('close', () => {
            running--;
            log.write(`\n===== seed ${seed} =====\n` + text);
            const r = parse(seed, text, Date.now() - start);
            results.push(r);
            console.log(`seed ${seed}: ${r.dead ? 'fell at wave ' + r.lastWave : 'alive after wave ' + r.lastWave} (${r.seconds} s)`);
            if (next < seeds.length) run();
            else if (running === 0) done();
        });
    }
}

function done() {
    results.sort((a, b) => a.seed - b.seed);
    const cols = Array.from(new Set(results.reduce((a, r) => a.concat(Object.keys(r)), [])));
    fs.writeFileSync(path.join(outDir, tag + '.csv'), [cols.join(',')].concat(results.map(r => cols.map(c => r[c] === undefined ? '' : r[c]).join(','))).join('\n') + '\n');
    const w = results.map(r => r.lastWave).sort((a, b) => a - b);
    const avg = w.reduce((a, b) => a + b, 0) / w.length;
    console.log(`\nLast wave: min ${w[0]}, median ${w[Math.floor(w.length / 2)]}, average ${avg.toFixed(1)}, max ${w[w.length - 1]}`);
    for (const c of cols.filter(c => c.startsWith('m_'))) {
        const v = results.map(r => r[c]).filter(x => typeof x === 'number');
        if (v.length) console.log(`${c.slice(2)}: average wave ${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(1)} (${v.length}/${results.length} games)`);
    }
    console.log(`\n${((Date.now() - t0) / 1000).toFixed(0)} s. Table: sim_out/${tag}.csv, bot output: sim_out/${tag}.log`);
    log.end();
}

run();
