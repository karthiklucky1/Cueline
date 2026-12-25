// Loads the Rust module that was built for this computer.
const file = {
    'darwin-arm64': 'index.darwin-arm64.node',
    'darwin-x64': 'index.darwin-x64.node',
    'win32-x64': 'index.win32-x64-msvc.node',
    'win32-ia32': 'index.win32-ia32-msvc.node',
    'linux-x64': 'index.linux-x64-gnu.node',
}[`${process.platform}-${process.arch}`];

if (!file) throw new Error(`Eagle has no audio module for ${process.platform} ${process.arch}`);
module.exports = require(`./${file}`);
