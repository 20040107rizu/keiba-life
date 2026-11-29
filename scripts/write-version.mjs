// ビルドごとの版番号を public/version.json に書く（next.config.ts がこれを NEXT_PUBLIC_BUILD_ID として埋め込む）。
// 起動時にアプリが /version.json を no-store で読み、自分の版と違えば新しい版に切り替える（セーブは消さない）
import { writeFileSync } from 'node:fs';
const sha = (process.env.GITHUB_SHA || '').slice(0, 12);
const build = (sha || 'local') + '-' + Date.now().toString(36);
writeFileSync(new URL('../public/version.json', import.meta.url), JSON.stringify({ build }) + '\n');
console.log('build id', build);
