import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import AdminSettings from '../../../../components/admin/AdminSettings'
import { getSessionUser } from '../../../../lib/auth'

export const metadata = { title: 'Settings | Elettro Admin' }

export default async function AdminSettingsPage() {
  const user = await getSessionUser((await cookies()).get('token')?.value)
  if (!user || user.role !== 'ADMIN' || user.status !== 'ACTIVE') redirect('/admin/login')

  return <AdminSettings profile={{
    name: user.name,
    email: user.email,
    phone: user.phone,
    address: user.address,
    profileImageUrl: user.profileImageUrl,
  }} />
}