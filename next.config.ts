import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Loaded from node_modules at runtime, never bundled.
  serverExternalPackages: ['@sparticuz/chromium', 'puppeteer-core'],
  // Files read through fs at runtime, which static tracing cannot discover.
  outputFileTracingIncludes: {
    '/api/convert': [
      './node_modules/@sparticuz/chromium/bin/**',
      './node_modules/@fontsource/inter/*.css',
      './node_modules/@fontsource/inter/files/*-{400,500,600,700}-{normal,italic}.woff2',
      './node_modules/@fontsource/jetbrains-mono/*.css',
      './node_modules/@fontsource/jetbrains-mono/files/*-{400,700}-normal.woff2',
      './node_modules/twemoji-colr-font/twemoji.woff2',
    ],
  },
};

export default nextConfig;
