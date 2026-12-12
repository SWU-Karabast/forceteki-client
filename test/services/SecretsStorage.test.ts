import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ensureStoredSecretsAsync, loadStoredSecretsAsync, SECRETS_STORAGE_KEYS } from '@/app/_services/SecretsStorage';

const STORAGE_ID = 'test-storage';
const MARKER = 'marker-that-must-never-be-logged';

// a bundle with every allowlisted key, plus keys the loader must leave alone
function fullBundle(extra: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        ...Object.fromEntries(SECRETS_STORAGE_KEYS.map((key) => [key, `${MARKER}-${key}`])),
        AWS_ACCESS_KEY_ID: `${MARKER}-aws-key`,
        BACKEND_ONLY_VALUE: `${MARKER}-backend`,
        ...extra,
    };
}

describe('SecretsStorage', () => {
    const originalEnv = process.env;
    let output: string[];

    beforeEach(() => {
        process.env = { ...originalEnv, SECRETS_STORAGE_ID: STORAGE_ID };
        for (const key of [...SECRETS_STORAGE_KEYS, 'AWS_ACCESS_KEY_ID', 'BACKEND_ONLY_VALUE']) {
            delete process.env[key];
        }

        delete (globalThis as { storedSecretsLoad?: unknown }).storedSecretsLoad;

        output = [];
        const record = (...args: unknown[]) => {
            output.push(args.map(String).join(' '));
        };
        vi.spyOn(console, 'log').mockImplementation(record);
        vi.spyOn(console, 'warn').mockImplementation(record);
        vi.spyOn(console, 'error').mockImplementation(record);
    });

    afterEach(() => {
        vi.useRealTimers();
        process.env = originalEnv;

        // whatever happened, nothing from the bundle may reach the logs
        expect(output.join('\n')).not.toContain(MARKER);
    });

    const fetching = (bundle: unknown) => vi.fn(() => Promise.resolve(JSON.stringify(bundle)));

    describe('loadStoredSecretsAsync', () => {
        it('does nothing when SECRETS_STORAGE_ID is not set', async () => {
            delete process.env.SECRETS_STORAGE_ID;
            process.env.NEXTAUTH_SECRET = 'from-env';
            const fetchSecrets = fetching(fullBundle());

            await loadStoredSecretsAsync(fetchSecrets);

            expect(fetchSecrets).not.toHaveBeenCalled();
            expect(process.env.NEXTAUTH_SECRET).toBe('from-env');
        });

        it('copies only the allowlisted keys', async () => {
            const fetchSecrets = fetching(fullBundle());

            await loadStoredSecretsAsync(fetchSecrets);

            expect(fetchSecrets).toHaveBeenCalledWith(STORAGE_ID);
            for (const key of SECRETS_STORAGE_KEYS) {
                expect(process.env[key]).toBe(`${MARKER}-${key}`);
            }
            expect(process.env.AWS_ACCESS_KEY_ID).toBeUndefined();
            expect(process.env.BACKEND_ONLY_VALUE).toBeUndefined();
            expect(output).toContain(`[SecretsStorage] Loaded ${SECRETS_STORAGE_KEYS.length} of ${SECRETS_STORAGE_KEYS.length} keys from ${STORAGE_ID}`);
        });

        it('replaces environment variables and names the ones whose values differ', async () => {
            process.env.NEXTAUTH_SECRET = `${MARKER}-NEXTAUTH_SECRET`;
            process.env.GOOGLE_CLIENT_ID = 'an-older-value';

            await loadStoredSecretsAsync(fetching(fullBundle()));

            expect(process.env.GOOGLE_CLIENT_ID).toBe(`${MARKER}-GOOGLE_CLIENT_ID`);
            expect(output).toContain('[SecretsStorage] Replaced environment variables: NEXTAUTH_SECRET, GOOGLE_CLIENT_ID');
            expect(output).toContain('[SecretsStorage] Values that differ from the environment variables they replaced: GOOGLE_CLIENT_ID');
        });

        it('keeps the environment variable for a key the bundle lacks', async () => {
            process.env.INTRASERVICE_SECRET = 'from-env';

            await loadStoredSecretsAsync(fetching(fullBundle({ INTRASERVICE_SECRET: undefined, SWUBASE_CLIENT_ID: '' })));

            expect(process.env.INTRASERVICE_SECRET).toBe('from-env');
            expect(process.env.SWUBASE_CLIENT_ID).toBeUndefined();
            expect(output).toContain(`[SecretsStorage] Missing from ${STORAGE_ID}, environment variables kept: INTRASERVICE_SECRET, SWUBASE_CLIENT_ID`);
        });

        it('keeps the environment when fetching fails', async () => {
            process.env.NEXTAUTH_SECRET = 'from-env';
            const failure = new Error(`denied ${MARKER}`);
            failure.name = 'AccessDeniedException';

            await expect(loadStoredSecretsAsync(() => Promise.reject(failure))).resolves.toBe(false);

            expect(process.env.NEXTAUTH_SECRET).toBe('from-env');
            expect(output).toContain(`[SecretsStorage] Failed to load ${STORAGE_ID}, using environment variables only: AccessDeniedException`);
        });

        it.each([
            ['invalid JSON', `{"NEXTAUTH_SECRET": "${MARKER}`],
            ['a JSON array', `["${MARKER}"]`],
            ['an empty value', undefined],
        ])('keeps the environment when the bundle is %s', async (_, stored) => {
            process.env.NEXTAUTH_SECRET = 'from-env';

            await loadStoredSecretsAsync(() => Promise.resolve(stored));

            expect(process.env.NEXTAUTH_SECRET).toBe('from-env');
            expect(output.some((line) => line.startsWith(`[SecretsStorage] Failed to load ${STORAGE_ID}`))).toBe(true);
        });
    });

    describe('ensureStoredSecretsAsync', () => {
        it('loads once, however many requests wait for it', async () => {
            let finishFetch = (_: string) => {};
            const fetchSecrets = vi.fn(() => new Promise<string>((resolve) => {
                finishFetch = resolve;
            }));

            const requests = [ensureStoredSecretsAsync(fetchSecrets), ensureStoredSecretsAsync(fetchSecrets)];
            finishFetch(JSON.stringify(fullBundle()));
            await Promise.all(requests);
            await ensureStoredSecretsAsync(fetchSecrets);

            expect(fetchSecrets).toHaveBeenCalledOnce();
            expect(process.env.NEXTAUTH_SECRET).toBe(`${MARKER}-NEXTAUTH_SECRET`);
        });

        it('tries again after a failure, but not for every request', async () => {
            vi.useFakeTimers();
            process.env.NEXTAUTH_SECRET = 'from-env';
            const fetchSecrets = vi.fn<() => Promise<string>>()
                .mockRejectedValueOnce(new Error('no credentials'))
                .mockResolvedValue(JSON.stringify(fullBundle()));

            await ensureStoredSecretsAsync(fetchSecrets);
            await ensureStoredSecretsAsync(fetchSecrets);
            expect(fetchSecrets).toHaveBeenCalledOnce();
            expect(process.env.NEXTAUTH_SECRET).toBe('from-env');

            vi.advanceTimersByTime(60_000);
            await ensureStoredSecretsAsync(fetchSecrets);
            expect(fetchSecrets).toHaveBeenCalledTimes(2);
            expect(process.env.NEXTAUTH_SECRET).toBe(`${MARKER}-NEXTAUTH_SECRET`);
        });
    });
});
