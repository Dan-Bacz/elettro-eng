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

export async function getReportPreparerDetails(fallbackName: string, fallbackRole: string) {
  try {
    const response = await fetch('/api/auth/me', { cache: 'no-store' })
    if (response.ok) {
      const { user } = await response.json()
      return {
        name: typeof user?.name === 'string' && user.name.trim() ? user.name.trim() : fallbackName,
        role: typeof user?.role === 'string' && user.role.trim() ? user.role.trim() : fallbackRole,
      }
    }
  } catch {
    // Printing can still proceed with the department identity.
  }
  return { name: fallbackName, role: fallbackRole }
}
