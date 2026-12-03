import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vitest/config';

// next.config.mjs turns SVG imports into React components with SVGR; the tests only need something renderable
const svgStub: Plugin = {
    name: 'svg-stub',
    enforce: 'pre',
    load(id) {
        if (id.split('?')[0].endsWith('.svg')) {
            return 'export default function Svg() { return null; }';
        }
    },
};

export default defineConfig({
    plugins: [svgStub, react()],
    resolve: {
        alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    test: {
        globalSetup: ['test/helpers/downloadGameStates.ts'],
        clearMocks: true,
        restoreMocks: true,
        projects: [
            {
                extends: true,
                test: {
                    name: 'gameboard',
                    include: ['test/**/*.test.{ts,tsx}'],
                    environment: 'jsdom',
                    setupFiles: ['test/helpers/setup.ts'],
                },
            },
            {
                // the replay viewer's pure utils and the SWU-PGN conformance suite, read out of the installed SDK
                extends: true,
                test: {
                    name: 'replay',
                    include: ['src/**/__tests__/**/*.test.ts'],
                    environment: 'node',
                },
            },
        ],
    },
});
