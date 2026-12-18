import { SecretsManagerClient, GetSecretValueCommand } from '@aws-sdk/client-secrets-manager';

// The server-side values this app reads from process.env. In production they come from a JSON bundle in AWS
// Secrets Manager, loaded by ensureStoredSecretsAsync. Only these keys are copied: the bundle is shared with the
// backend and holds values this app must not have, including AWS keys that would replace the compute role.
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

// A request waits for the load, so it must not hang, and a failing one must not be repeated for every request
const FETCH_TIMEOUT_MS = 5000;
const RETRY_DELAY_MS = 10000;

export type FetchStoredSecrets = (storageId: string) => Promise<string | undefined>;

async function fetchFromSecretsManagerAsync(storageId: string): Promise<string | undefined> {
    const client = new SecretsManagerClient({ region: SECRETS_STORAGE_REGION });
    const result = await client.send(
        new GetSecretValueCommand({ SecretId: storageId }),
        { abortSignal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }
    );
    return result.SecretString;
}

interface ISecretsLoad {
    finished: Promise<void>;

    /** Set once the load has failed: when the next call may try again */
    retryAt?: number;
}

// Next.js bundles pages, route handlers and server actions separately, each with its own copy of this module, so the
// load they share has to live outside it
const shared = globalThis as typeof globalThis & { storedSecretsLoad?: ISecretsLoad };

/**
 * Makes the stored secrets available in process.env. Await it before reading any of SECRETS_STORAGE_KEYS, and only
 * while handling a request: on Amplify the compute role's credentials are missing at server startup. The bundle is
 * loaded once per server instance, and again only after a failure. Never throws (see loadStoredSecretsAsync).
 */
export function ensureStoredSecretsAsync(fetchSecrets: FetchStoredSecrets = fetchFromSecretsManagerAsync): Promise<void> {
    const previous = shared.storedSecretsLoad;
    if (previous && (previous.retryAt === undefined || Date.now() < previous.retryAt)) {
        return previous.finished;
    }

    const load: ISecretsLoad = {
        finished: loadStoredSecretsAsync(fetchSecrets).then((succeeded) => {
            if (!succeeded) {
                load.retryAt = Date.now() + RETRY_DELAY_MS;
            }
        }),
    };
    shared.storedSecretsLoad = load;
    return load.finished;
}

/**
 * Copies the allowlisted keys from the bundle named by SECRETS_STORAGE_ID into process.env, replacing any value already
 * there. Does nothing when SECRETS_STORAGE_ID is not set, as in local development. Never throws: after any failure the
 * server keeps the environment variables it has. Logs key names only, never values. Returns false if the load failed.
 */
export async function loadStoredSecretsAsync(fetchSecrets: FetchStoredSecrets): Promise<boolean> {
    const storageId = process.env.SECRETS_STORAGE_ID;
    if (!storageId) {
        console.log('[SecretsStorage] SECRETS_STORAGE_ID is not set, using environment variables only');
        return true;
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

        return true;
    } catch (error) {
        // only the name: a JSON parse error's message can quote part of the bundle
        const name = error instanceof Error ? error.name : 'UnknownError';
        console.error(`[SecretsStorage] Failed to load ${storageId}, using environment variables only: ${name}`);
        return false;
    }
}
