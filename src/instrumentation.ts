// Next.js runs register() once when a server instance starts, and waits for it before handling any request
export async function register() {
    // the edge runtime can't use the AWS SDK, and nothing in this app runs there
    if (process.env.NEXT_RUNTIME !== 'nodejs') {
        return;
    }

    // a throw from register() stops the server from starting, so a failure here only leaves the environment as it is
    try {
        const { loadStoredSecretsAsync } = await import('@/app/_services/SecretsStorage');
        await loadStoredSecretsAsync();
    } catch (error) {
        const name = error instanceof Error ? error.name : 'UnknownError';
        console.error(`[SecretsStorage] Could not run the secrets loader, using environment variables only: ${name}`);
    }
}
