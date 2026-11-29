/** 语法自检：node scripts/check.js */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const files = [];
function walk(dir) {
  for (const name of fs.readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist' || name === 'vendor') continue;
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) walk(p);
    else if (name.endsWith('.js')) files.push(p);
  }
}
walk(ROOT);
let failed = 0;
for (const f of files) {
  try {
    execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
    console.log('✓', path.relative(ROOT, f));
  } catch (err) {
    failed++;
    console.error('✗', path.relative(ROOT, f));
    console.error(String(err.stderr || err.message).slice(0, 500));
  }
}
console.log(`\n检查 ${files.length} 个 JS 文件，失败 ${failed} 个`);
process.exit(failed ? 1 : 0);
