import { AuthOptions, Profile } from 'next-auth';
import GoogleProvider from 'next-auth/providers/google';
import DiscordProvider from 'next-auth/providers/discord';
import CredentialsProvider from 'next-auth/providers/credentials';
import type { JWT } from 'next-auth/jwt';
import jwt from 'jsonwebtoken';
import { emailNotVerifiedRedirectUrl } from './SignInRefusal';
import { ensureStoredSecretsAsync } from '@/app/_services/SecretsStorage';


const TwoMonthsInSeconds = 60 * 24 * 60 * 60; // 60 days

/**
 * Whether the provider has verified the email address this sign-in gives. The game node finds and links accounts by
 * email, so it only accepts a session whose token records that the email is verified (the `emailVerified` claim).
 * A sign-in with no email, or from a provider this does not know, counts as unverified.
 */
function hasVerifiedEmail(provider: string, profile: Profile | undefined): boolean {
    const raw = profile as Record<string, unknown> | undefined;
    if (typeof raw?.email !== 'string' || raw.email.length === 0) {
        return false;
    }

    switch (provider) {
        case 'discord':
            return raw.verified === true;
        case 'google':
            return raw.email_verified === true;
        default:
            return false;
    }
}
const developmentUsers = {
    Order66: {
        id: 'order66',
        name: 'Order66',
        email: 'order66@local.karabast',
        provider: 'dev-user',
    },
    ThisIsTheWay: {
        id: 'this-is-the-way',
        name: 'ThisIsTheWay',
        email: 'this-is-the-way@local.karabast',
        provider: 'dev-user',
    },
} as const;

/** The NextAuth options. They hold secrets that can only be loaded while handling a request, so build them there. */
export async function getAuthOptionsAsync(): Promise<AuthOptions> {
    await ensureStoredSecretsAsync();

    return {
        secret: process.env.NEXTAUTH_SECRET,
        providers: [
            GoogleProvider({
                clientId: process.env.GOOGLE_CLIENT_ID!,
                clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
            }),
            DiscordProvider({
                clientId: process.env.DISCORD_CLIENT_ID!,
                clientSecret: process.env.DISCORD_CLIENT_SECRET!,
                // Discord includes an `iss` param in its OAuth callback, which openid-client
                // can only validate if the provider declares the expected issuer
                issuer: 'https://discord.com',
            }),
            ...(process.env.NODE_ENV === 'development'
                ? [CredentialsProvider({
                    id: 'dev-user',
                    name: 'Development user',
                    credentials: {
                        user: { label: 'User', type: 'text' },
                    },
                    async authorize(credentials) {
                        const userKey = credentials?.user as keyof typeof developmentUsers;
                        return userKey === 'Order66' || userKey === 'ThisIsTheWay' ? developmentUsers[userKey] : null;
                    },
                })]
                : []),
        ],
        session: {
            strategy: 'jwt',
            maxAge: TwoMonthsInSeconds
        },
        cookies: {
            sessionToken: {
                name: 'next-auth.session-token',
                options: {
                    ...(process.env.NODE_ENV === 'development' ? {} : { domain: '.karabast.net' }),
                    httpOnly: true,
                    sameSite: 'lax',
                    path: '/',
                    secure: process.env.NODE_ENV === 'production'
                }
            },
            callbackUrl: {
                name: 'next-auth.callback-url',
                options: {
                    ...(process.env.NODE_ENV === 'development' ? {} : { domain: '.karabast.net' }),
                    httpOnly: true,
                    sameSite: 'lax',
                    path: '/',
                    secure: process.env.NODE_ENV === 'production'
                }
            },
            csrfToken: {
                name: 'next-auth.csrf-token',
                options: {
                    ...(process.env.NODE_ENV === 'development' ? {} : { domain: '.karabast.net' }),
                    httpOnly: true,
                    sameSite: 'lax',
                    path: '/',
                    secure: process.env.NODE_ENV === 'production'
                }
            }
        },
        jwt: {
            // Provide your own encode/decode so NextAuth doesn't encrypt
            async encode({ secret, token }) {
                // token will be the object returned from `jwt` callback
                const tokenWithExpiry = {
                    ...token,
                    exp: Math.floor(Date.now() / 1000) + TwoMonthsInSeconds,
                    iat: Math.floor(Date.now() / 1000),
                };
                return jwt.sign(tokenWithExpiry as object, secret, { algorithm: 'HS256' });
            },
            async decode({ secret, token }) {
                try {
                    const decoded = jwt.verify(token!, secret, {
                        clockTolerance: 60 // Allow 60 seconds clock skew
                    }) as JWT;
                    return decoded;
                } catch (error) {
                    // Token expired or invalid
                    console.error('JWT decode error:', error);
                    return null;
                }
            },
        },
        callbacks: {
            async signIn({ account, profile }) {
                // refused before a session exists; the home page explains why
                if (account && account.type !== 'credentials' && !hasVerifiedEmail(account.provider, profile)) {
                    return emailNotVerifiedRedirectUrl(account.provider);
                }
                return true;
            },
            async jwt({ token, account, user, profile }) {
                if (account) {
                    token.id = `${account.provider}_${user?.id}`;  // Add the properly formatted ID
                    token.provider = account.provider;
                    token.providerId = user?.id;  // Keep the original provider ID
                    token.sub = user?.id || token.sub;
                    token.name = user?.name || token.name;
                    token.email = user?.email || token.email;
                    token.picture = user?.image || token.picture;
                    // the development test users have no provider to verify an email; the game node exempts them
                    token.emailVerified = account.type === 'credentials' || hasVerifiedEmail(account.provider, profile);
                }

                // On every JWT callback (including updates) extend expiration
                token.exp = Math.floor(Date.now() / 1000) + TwoMonthsInSeconds;
                return token;
            },
            async session({ session, token }) {
                const rawToken = jwt.sign(token as object, process.env.NEXTAUTH_SECRET!, { algorithm: 'HS256' });
                session.jwtToken = rawToken
                session.user = {
                    id: token.id as string,
                    name: token.name || session.user?.name,
                    email: token.email || session.user?.email,
                    image: token.picture || session.user?.image,
                    provider: token.provider as string || 'unknown',
                };
                return session;
            },
        },
        pages: {
            signIn: '/auth',
        },
    };
}
