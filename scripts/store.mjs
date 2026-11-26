// Makes the Chrome Web Store package, then builds the everyday copy again.
// The store build leaves out the fixed key (the store gives its own), so if it
// stayed in .output/chrome-mv3, reloading the unpacked extension would give it
// a new ID and its stored archive would no longer show.
import { execSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs';

const run = (command, env = {}) => execSync(command, { stdio: 'inherit', env: { ...process.env, ...env } });

run('pnpm exec wxt zip', { RAF_STORE: '1' });
mkdirSync('store', { recursive: true });
for (const name of readdirSync('.output').filter((n) => n.endsWith('-chrome.zip'))) {
  copyFileSync(`.output/${name}`, `store/${name}`);
  console.log(`Store package: store/${name}`);
}
run('pnpm exec wxt build');
console.log('The unpacked copy in .output/chrome-mv3 is the everyday one again.');
