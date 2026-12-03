"use client"
import PortalLoginLayout from '@/components/PortalLoginLayout'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { dashboardPathForRole } from '../../../lib/role-routing'

export default function WarehouseLoginPage(){
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const router = useRouter()

  async function handleSubmit(e){
    e.preventDefault()
    setLoading(true); setError('')
    try{
      const res = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, expectedRole: 'WAREHOUSE' }) })
      if (!res.ok) {
        const j = await res.json().catch(()=>({error: 'Login failed'}))
        setError(j.error || 'Login failed')
        setLoading(false)
        return
      }
      const data = await res.json().catch(() => ({}))
      const destination = dashboardPathForRole(data?.user?.role)
      if (destination) router.push(destination)
      else setError('This account does not have access to the staff portal.')
    }catch(err){
      setError('Network error')
      console.error(err)
    }finally{ setLoading(false) }
  }

  return (
    <PortalLoginLayout>
      <h1 className="text-3xl font-black tracking-tight">Warehouse Login</h1>
      <p className="mt-2 text-sm text-slate-300">Sign in to access your dashboard.</p>

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <div>
          <label className="block text-sm font-semibold text-slate-200 mb-1.5" htmlFor="admin-email">
            Email
          </label>
          <input
            id="admin-email"
            value={email}
            onChange={e=>setEmail(e.target.value)}
            placeholder="admin@elettro.com"
            className="w-full px-4 py-3 rounded-xl bg-white/10 border border-white/20 text-white text-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-yellow-400 focus:border-yellow-400 transition-colors"
            required
          />
        </div>
        <div>
          <label className="block text-sm font-semibold text-slate-200 mb-1.5" htmlFor="admin-password">
            Password
          </label>
          <input
            id="admin-password"
            type="password"
            value={password}
            onChange={e=>setPassword(e.target.value)}
            placeholder="••••••••"
            className="w-full px-4 py-3 rounded-xl bg-white/10 border border-white/20 text-white text-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-yellow-400 focus:border-yellow-400 transition-colors"
            required
          />
        </div>

        {error && (
          <div className="rounded-lg p-3 text-sm font-medium bg-red-500/10 text-red-400 border border-red-500/20">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-lg bg-yellow-400 text-black text-sm font-bold hover:bg-yellow-300 transition-colors shadow-lg shadow-yellow-400/20 disabled:opacity-60"
        >
          {loading ? 'Signing in...' : 'Sign In'}
        </button>

        <Link href="/forgot-password?role=warehouse" className="block text-center text-sm font-semibold text-slate-300 transition-colors hover:text-yellow-400">
          Forgot your password?
        </Link>
      </form>

      <div className="mt-6 text-center">
        <Link href="/warehouse/register" className="inline-flex items-center gap-1.5 text-sm text-slate-300 hover:text-yellow-400 transition-colors">
          Create warehouse account
        </Link>
      </div>

      <div className="mt-4 text-center">
        <Link href="/" className="inline-flex items-center gap-1.5 text-sm text-slate-300 hover:text-yellow-400 transition-colors">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
          </svg>
          Back to Website
        </Link>
      </div>
    </PortalLoginLayout>
  )
}
