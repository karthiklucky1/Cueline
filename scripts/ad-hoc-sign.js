// electron-builder runs this after it has packed the app. There is no Apple developer
// certificate, so the Mac app gets an ad-hoc signature: Apple chips refuse unsigned code.
const { execFileSync } = require('child_process');
const path = require('path');

exports.default = async ({ appOutDir, packager }) => {
    if (packager.platform.name !== 'mac') return;
    const app = path.join(appOutDir, `${packager.appInfo.productFilename}.app`);
    const rights = path.join(packager.info.projectDir, 'assets', 'entitlements.mac.plist');
    execFileSync('codesign', ['--force', '--deep', '--sign', '-', '--entitlements', rights, app], { stdio: 'inherit' });
};
