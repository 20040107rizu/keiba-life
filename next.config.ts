import type { NextConfig } from 'next';
import { existsSync, readFileSync } from 'node:fs';

// scripts/write-version.mjs が書いた版番号（public/version.json と同じ値）をアプリに埋め込む
const versionFile = new URL('./public/version.json', import.meta.url);
const buildId = existsSync(versionFile) ? (JSON.parse(readFileSync(versionFile, 'utf8')).build as string) : 'dev';

const nextConfig: NextConfig = {
 output: 'export',
 images: { unoptimized: true },
 trailingSlash: false,
 experimental: { cpus: 2 },
 env: { NEXT_PUBLIC_BUILD_ID: buildId },
};

export default nextConfig;
