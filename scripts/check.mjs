import { readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
for (const dir of ['src', 'public', 'api', 'lib', 'scripts'])
  for (const file of readdirSync(dir))
    if (/\.m?js$/.test(file))
      execFileSync(process.execPath, ['--check', dir + '/' + file], {
        stdio: 'inherit',
      });
