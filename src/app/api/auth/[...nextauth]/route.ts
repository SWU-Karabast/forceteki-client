import NextAuth from 'next-auth';
import { NextRequest } from 'next/server';
import { getAuthOptionsAsync } from '@/app/_utils/auth';

async function handler(req: NextRequest, context: { params: { nextauth: string[] } }) {
    return NextAuth(req, context, await getAuthOptionsAsync());
}

export { handler as GET, handler as POST };
