import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { getSessionUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'

export async function requireServicePortalUser(role: 'ADMIN' | 'CLIENT') {
  const user = await getSessionUser((await cookies()).get('token')?.value)
  if (user?.role !== role || user.status !== 'ACTIVE') redirect(role === 'ADMIN' ? '/admin/login' : '/client/login')
  if (role === 'CLIENT' && !await prisma.user.findFirst({ where: { id: user.id, emailVerifiedAt: { not: null } }, select: { id: true } })) {
    redirect('/client/login')
  }
  return user
}
