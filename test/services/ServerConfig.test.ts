import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadServerConfigAsync, SERVER_CONFIG_KEYS } from '@/app/_services/ServerConfig';

const CONFIG_ID = 'test-config';
const MARKER = 'marker-that-must-never-be-logged';

// a bundle with every allowlisted key, plus keys the loader must leave alone
function fullBundle(extra: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        ...Object.fromEntries(SERVER_CONFIG_KEYS.map((key) => [key, `${MARKER}-${key}`])),
        AWS_ACCESS_KEY_ID: `${MARKER}-aws-key`,
        BACKEND_ONLY_VALUE: `${MARKER}-backend`,
        ...extra,
    };
}

describe('loadServerConfigAsync', () => {
    const originalEnv = process.env;
    let output: string[];

    beforeEach(() => {
        process.env = { ...originalEnv, SECRETS_STORAGE_ID: CONFIG_ID };
        for (const key of [...SERVER_CONFIG_KEYS, 'AWS_ACCESS_KEY_ID', 'BACKEND_ONLY_VALUE']) {
            delete process.env[key];
        }

        output = [];
        const record = (...args: unknown[]) => {
            output.push(args.map(String).join(' '));
        };
        vi.spyOn(console, 'log').mockImplementation(record);
        vi.spyOn(console, 'warn').mockImplementation(record);
        vi.spyOn(console, 'error').mockImplementation(record);
    });

    afterEach(() => {
        process.env = originalEnv;

        // whatever happened, nothing from the bundle may reach the logs
        expect(output.join('\n')).not.toContain(MARKER);
    });

    const fetching = (bundle: unknown) => vi.fn(() => Promise.resolve(JSON.stringify(bundle)));

    it('does nothing when SECRETS_STORAGE_ID is not set', async () => {
        delete process.env.SECRETS_STORAGE_ID;
        process.env.NEXTAUTH_SECRET = 'from-env';
        const fetchConfig = fetching(fullBundle());

        await loadServerConfigAsync(fetchConfig);

        expect(fetchConfig).not.toHaveBeenCalled();
        expect(process.env.NEXTAUTH_SECRET).toBe('from-env');
    });

    it('copies only the allowlisted keys', async () => {
        const fetchConfig = fetching(fullBundle());

        await loadServerConfigAsync(fetchConfig);

        expect(fetchConfig).toHaveBeenCalledWith(CONFIG_ID);
        for (const key of SERVER_CONFIG_KEYS) {
            expect(process.env[key]).toBe(`${MARKER}-${key}`);
        }
        expect(process.env.AWS_ACCESS_KEY_ID).toBeUndefined();
        expect(process.env.BACKEND_ONLY_VALUE).toBeUndefined();
        expect(output).toContain(`[ServerConfig] Loaded ${SERVER_CONFIG_KEYS.length} of ${SERVER_CONFIG_KEYS.length} keys from ${CONFIG_ID}`);
    });

    it('replaces environment variables and names the ones whose values differ', async () => {
        process.env.NEXTAUTH_SECRET = `${MARKER}-NEXTAUTH_SECRET`;
        process.env.GOOGLE_CLIENT_ID = 'an-older-value';

        await loadServerConfigAsync(fetching(fullBundle()));

        expect(process.env.GOOGLE_CLIENT_ID).toBe(`${MARKER}-GOOGLE_CLIENT_ID`);
        expect(output).toContain('[ServerConfig] Replaced environment variables: NEXTAUTH_SECRET, GOOGLE_CLIENT_ID');
        expect(output).toContain('[ServerConfig] Values that differ from the environment variables they replaced: GOOGLE_CLIENT_ID');
    });

    it('keeps the environment variable for a key the bundle lacks', async () => {
        process.env.INTRASERVICE_SECRET = 'from-env';

        await loadServerConfigAsync(fetching(fullBundle({ INTRASERVICE_SECRET: undefined, SWUBASE_CLIENT_ID: '' })));

        expect(process.env.INTRASERVICE_SECRET).toBe('from-env');
        expect(process.env.SWUBASE_CLIENT_ID).toBeUndefined();
        expect(output).toContain(`[ServerConfig] Missing from ${CONFIG_ID}, environment variables kept: INTRASERVICE_SECRET, SWUBASE_CLIENT_ID`);
    });

    it('keeps the environment when fetching fails', async () => {
        process.env.NEXTAUTH_SECRET = 'from-env';
        const failure = new Error(`denied ${MARKER}`);
        failure.name = 'AccessDeniedException';

        await expect(loadServerConfigAsync(() => Promise.reject(failure))).resolves.toBeUndefined();

        expect(process.env.NEXTAUTH_SECRET).toBe('from-env');
        expect(output).toContain(`[ServerConfig] Failed to load ${CONFIG_ID}, using environment variables only: AccessDeniedException`);
    });

    it.each([
        ['invalid JSON', `{"NEXTAUTH_SECRET": "${MARKER}`],
        ['a JSON array', `["${MARKER}"]`],
        ['an empty value', undefined],
    ])('keeps the environment when the bundle is %s', async (_, stored) => {
        process.env.NEXTAUTH_SECRET = 'from-env';

        await loadServerConfigAsync(() => Promise.resolve(stored));

        expect(process.env.NEXTAUTH_SECRET).toBe('from-env');
        expect(output.some((line) => line.startsWith(`[ServerConfig] Failed to load ${CONFIG_ID}`))).toBe(true);
    });
});
