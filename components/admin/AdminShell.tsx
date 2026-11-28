'use client'
import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import AdminSidebar from './AdminSidebar'
import AdminHeader from './AdminHeader'

type AdminShellProps = {
  user: { name: string; email: string; role: string; profileImageUrl?: string | null }
  children: ReactNode
}

export default function AdminShell({ user, children }: AdminShellProps) {
  const pathname = usePathname()
  const [collapsed, setCollapsed] = useState(false)
  const [unread, setUnread] = useState(0)

  useEffect(() => {
    if (pathname !== '/admin/materials-requests') return
    const narrow = window.matchMedia('(max-width: 639px)')
    function collapseOnNarrowScreen() {
      if (narrow.matches) setCollapsed(true)
    }
    collapseOnNarrowScreen()
    narrow.addEventListener('change', collapseOnNarrowScreen)
    return () => narrow.removeEventListener('change', collapseOnNarrowScreen)
  }, [pathname])

  const refreshUnread = useCallback(async () => {
    try {
      const res = await fetch('/api/notifications')
      if (res.ok) {
        const data = await res.json()
        setUnread(data.unread || 0)
      }
    } catch (e) {
      // ignore
    }
  }, [])

  useEffect(() => {
    refreshUnread()
  }, [refreshUnread])

  return (
    <div className="min-h-screen bg-slate-100">
      <AdminSidebar collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} />
      <div
        className={`ml-[68px] flex min-h-screen min-w-0 flex-col transition-all duration-300 ${collapsed ? '' : 'md:ml-[260px]'}`}
      >
        <AdminHeader user={user} unreadCount={unread} onRefreshNotifications={refreshUnread} />
        <main className="min-w-0 flex-1 px-3 py-6 sm:px-6 lg:px-8">{children}</main>
        <footer className="border-t border-slate-200 py-4 px-6 text-center text-[11px] font-medium text-slate-400">
          © {new Date().getFullYear()} ELETTRO Engineering Enterprises — Admin Panel
        </footer>
      </div>
    </div>
  )
}
