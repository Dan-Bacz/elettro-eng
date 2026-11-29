import { NextResponse, type NextRequest } from 'next/server'
import { getSessionUser } from './lib/auth'
import { prisma } from './lib/prisma'
import { maintenanceKey } from './lib/system-settings'

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname
  if (path === '/admin' || path.startsWith('/admin/') || path === '/maintenance' ||
      path === '/payment/webhooks' || ['/api/auth/login', '/api/auth/logout', '/api/auth/me'].includes(path)) {
    return NextResponse.next()
  }

  const setting = await prisma.setting.findUnique({ where: { key: maintenanceKey }, select: { value: true } })
    .catch(() => null)
  if (setting?.value !== 'true') return NextResponse.next()

  const authorization = request.headers.get('authorization')
  const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : request.cookies.get('token')?.value
  const user = await getSessionUser(token)
  if (user?.role === 'ADMIN' && user.status === 'ACTIVE') return NextResponse.next()

  const headers = { 'Cache-Control': 'private, no-store', 'Retry-After': '300' }
  if (path.startsWith('/api/')) {
    return NextResponse.json({ error: 'The system is temporarily closed for maintenance.' }, { status: 503, headers })
  }
  return NextResponse.redirect(new URL('/maintenance', request.url), { status: 303, headers })
}

export const config = {
  matcher: ['/api/:path*', '/((?!_next/|.*\\.[^/]+$).*)'],
}