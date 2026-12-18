import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { getAuthOptionsAsync } from '@/app/_utils/auth';
import { ensureStoredSecretsAsync } from '@/app/_services/SecretsStorage';

export const dynamic = 'force-dynamic';

interface ISwuStatsToken {
    accessToken: string;
    refreshToken: string;
    creationDateTime: Date;
    timeToLiveSeconds: number;
}

const CONFIG = {
    swuStats: {
        tokenUrl: 'https://swustats.net/TCGEngine/APIs/OAuth/token.php',
        redirectUri: process.env.NODE_ENV === 'development'
            ? 'http://localhost:3000/api/swustats'
            : 'https://karabast.net/api/swustats',
    },
    redirects: {
        success: '/Preferences?swustats=success',
        error: '/Preferences?swustats=error',
    },
    gameServerUrl: process.env.NEXT_PUBLIC_ROOT_URL!,
    returnUrl: process.env.NEXTAUTH_URL,
};

export async function GET(req: Request) {
    const code = new URL(req.url).searchParams.get('code');
    // we log the request to see
    if (!code) {
        console.error('[SWU Stats] Missing authorization code');
        return NextResponse.redirect(new URL(CONFIG.redirects.error, CONFIG.returnUrl));
    }

    try {
        await ensureStoredSecretsAsync();
        // This is the only way we can get the user session
        const session = await getServerSession(await getAuthOptionsAsync());
        if (!session?.jwtToken) {
            throw new Error('No valid user session');
        }
        const token = await fetchSwuStatsTokens(code);
        await linkUserToSwuStats(session.jwtToken, token);
        return NextResponse.redirect(new URL(CONFIG.redirects.success, CONFIG.returnUrl));
    } catch (error) {
        console.error('[SWU Stats] Callback failed:', error instanceof Error ? error.message : error);
        return NextResponse.redirect(new URL(CONFIG.redirects.error, CONFIG.returnUrl));
    }
}

async function fetchSwuStatsTokens(code: string): Promise<ISwuStatsToken> {
    const clientId = process.env.SWUSTATS_CLIENT_ID;
    const clientSecret = process.env.SWUSTATS_CLIENT_SECRET;
    const redirectUri = process.env.NODE_ENV === 'development' ?
        'http://localhost:3000/api/swustats' :
        'https://karabast.net/api/swustats'
    
    if (!clientId || !clientSecret) {
        throw new Error('SWU Stats client credentials are not configured');
    }
    const response = await fetch(CONFIG.swuStats.tokenUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            grant_type: 'authorization_code',
            code,
            redirect_uri: redirectUri,
            client_id: clientId,
            client_secret: clientSecret,
        }),
    });

    if (!response.ok) {
        throw new Error(`Token exchange failed: ${response.status}`);
    }

    const data = await response.json();
    if (!data?.refresh_token || !data?.access_token || !data?.expires_in) {
        throw new Error('Invalid token response from SWU Stats');
    }

    return {
        creationDateTime: new Date(),
        timeToLiveSeconds: data.expires_in,
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
    };
}

// The game server works out which account to link from the user's session token, which is forwarded as the cookie
async function linkUserToSwuStats(sessionToken: string, token: ISwuStatsToken) {
    const response = await fetch(`${CONFIG.gameServerUrl}/api/link-swustats`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Cookie: `next-auth.session-token=${sessionToken}`,
        },
        body: JSON.stringify({ swuStatsToken: token, internalApiKey: process.env.INTRASERVICE_SECRET }),
    });

    if (!response.ok) {
        throw new Error(`Failed to link account: ${response.status}`);
    }

    const result = await response.json();
    if (!result.success) {
        throw new Error('Account linking was unsuccessful');
    }
}