import { SecretsManagerClient, GetSecretValueCommand } from '@aws-sdk/client-secrets-manager';

// The server-side values this app reads from process.env. In production they come from a JSON bundle in AWS
// Secrets Manager, loaded once at startup by src/instrumentation.ts. Only these keys are copied: the bundle is shared
// with the backend and holds values this app must not have, including AWS keys that would replace the compute role.
export const SECRETS_STORAGE_KEYS = [
    'NEXTAUTH_SECRET',
    'GOOGLE_CLIENT_ID',
    'GOOGLE_CLIENT_SECRET',
    'DISCORD_CLIENT_ID',
    'DISCORD_CLIENT_SECRET',
    'INTRASERVICE_SECRET',
    'SWUSTATS_CLIENT_ID',
    'SWUSTATS_CLIENT_SECRET',
    'SWUBASE_CLIENT_ID',
] as const;

const SECRETS_STORAGE_REGION = 'us-east-1';

export type FetchStoredSecrets = (storageId: string) => Promise<string | undefined>;

async function fetchFromSecretsManagerAsync(storageId: string): Promise<string | undefined> {
    const client = new SecretsManagerClient({ region: SECRETS_STORAGE_REGION });
    const result = await client.send(new GetSecretValueCommand({ SecretId: storageId }));
    return result.SecretString;
}

/**
 * Copies the allowlisted keys from the bundle named by SECRETS_STORAGE_ID into process.env, replacing any value already
 * there. Does nothing when SECRETS_STORAGE_ID is not set, as in local development. Never throws: after any failure the
 * server keeps the environment variables it has. Logs key names only, never values.
 */
export async function loadStoredSecretsAsync(fetchSecrets: FetchStoredSecrets = fetchFromSecretsManagerAsync): Promise<void> {
    const storageId = process.env.SECRETS_STORAGE_ID;
    if (!storageId) {
        console.log('[SecretsStorage] SECRETS_STORAGE_ID is not set, using environment variables only');
        return;
    }

    try {
        const bundle: unknown = JSON.parse(await fetchSecrets(storageId) ?? '');
        if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle)) {
            throw new TypeError('The stored secrets are not a JSON object');
        }

        const loaded: string[] = [];
        const missing: string[] = [];
        const replaced: string[] = [];
        const differing: string[] = [];
        for (const key of SECRETS_STORAGE_KEYS) {
            const value = (bundle as Record<string, unknown>)[key];
            if (typeof value !== 'string' || value === '') {
                missing.push(key);
                continue;
            }

            const current = process.env[key];
            if (current !== undefined) {
                replaced.push(key);
                if (current !== value) {
                    differing.push(key);
                }
            }

            process.env[key] = value;
            loaded.push(key);
        }

        console.log(`[SecretsStorage] Loaded ${loaded.length} of ${SECRETS_STORAGE_KEYS.length} keys from ${storageId}`);

        // While the old Amplify environment variables still exist, these show that the bundle took over from them
        // and whether it agrees with them
        if (replaced.length > 0) {
            console.log(`[SecretsStorage] Replaced environment variables: ${replaced.join(', ')}`);
        }
        if (differing.length > 0) {
            console.warn(`[SecretsStorage] Values that differ from the environment variables they replaced: ${differing.join(', ')}`);
        }

        if (missing.length > 0) {
            console.error(`[SecretsStorage] Missing from ${storageId}, environment variables kept: ${missing.join(', ')}`);
        }
    } catch (error) {
        // only the name: a JSON parse error's message can quote part of the bundle
        const name = error instanceof Error ? error.name : 'UnknownError';
        console.error(`[SecretsStorage] Failed to load ${storageId}, using environment variables only: ${name}`);
    }
}
