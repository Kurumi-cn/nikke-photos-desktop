const fs = require('node:fs');
const path = require('node:path');

if (process.versions.electron) {
  const { app } = require('electron');
  app.setPath('userData', process.argv[2]);
  app.disableHardwareAcceleration();
  app.whenReady().then(() => {
    if (!fs.fstatSync(1).isFile() || !fs.fstatSync(2).isFile()) return app.exit(2);
    console.log('招募界面尺寸已测量');
    process.emitWarning('招募界面验收警告');
    setImmediate(() => app.exit(23));
  });
} else {
  const { test } = require('node:test');
  const assert = require('node:assert/strict');
  const { spawn } = require('node:child_process');
  const { once } = require('node:events');
  const os = require('node:os');

  test('调用端断开输出后，Electron 的消息和警告仍写入日志并保留退出码', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nikke-qa-output-'));
    const log = path.join(dir, 'electron.log');
    const launcher = path.join(__dirname, '../desktop-scripts/run-electron-check.cjs');
    const child = spawn(process.execPath, [launcher, __filename, log, dir], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.destroy();
    child.stderr.destroy();
    const [code] = await once(child, 'close');
    assert.equal(code, 23);
    const output = fs.readFileSync(log, 'utf8');
    assert.match(output, /招募界面尺寸已测量/);
    assert.match(output, /Warning: 招募界面验收警告/);
  });
}
