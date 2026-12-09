// Next.js runs register() once when a server instance starts, and waits for it before handling any request
export async function register() {
    // the edge runtime can't use the AWS SDK, and nothing in this app runs there
    if (process.env.NEXT_RUNTIME !== 'nodejs') {
        return;
    }

    // a throw from register() stops the server from starting, so a failure here only leaves the environment as it is
    try {
        const { loadServerConfigAsync } = await import('@/app/_services/ServerConfig');
        await loadServerConfigAsync();
    } catch (error) {
        const name = error instanceof Error ? error.name : 'UnknownError';
        console.error(`[ServerConfig] Could not run the config loader, using environment variables only: ${name}`);
    }
}
