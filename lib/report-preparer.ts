export async function getReportPreparer(fallback: string) {
  try {
    const response = await fetch('/api/auth/me', { cache: 'no-store' })
    if (response.ok) {
      const { user } = await response.json()
      if (typeof user?.name === 'string' && user.name.trim()) return user.name.trim()
    }
  } catch {
    // Printing can still proceed with the department label.
  }
  return fallback
}
