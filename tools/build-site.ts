/** `npm run build:site`: makes the folder that goes on the web, only with settings that may be public. */
import { fileURLToPath } from 'node:url';
import { build, loadEnv } from 'vite';
import { siteEnvProblem } from './site-env.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const problem = siteEnvProblem(loadEnv('production', root, 'VITE_'));
if (problem) {
  console.error(`\nไม่ได้สร้างเว็บ: ${problem}\n`);
  process.exit(1);
}
await build({ root });
console.log(`\nสร้างเสร็จแล้ว โฟลเดอร์ที่ต้องลากไปวาง:\n${root}dist\n`);
