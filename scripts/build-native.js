// Builds the Rust audio module. On a Mac it builds for both Apple and Intel chips.
const { execSync } = require('child_process');
const path = require('path');

const cwd = path.join(__dirname, '..', 'native-module');
const run = command => { console.log(`> ${command}`); execSync(command, { cwd, stdio: 'inherit' }); };

// index.js and index.d.ts are written by hand, so the build must not replace them
const build = 'npx napi build --platform --release --js false --dts target/unused.d.ts';

if (process.platform === 'darwin') {
    for (const target of ['aarch64-apple-darwin', 'x86_64-apple-darwin']) {
        try { run(`rustup target add ${target}`); } catch { console.warn('rustup is not available; using what is installed.'); }
        run(`${build} --target ${target}`);
    }
} else {
    run(build);
}
