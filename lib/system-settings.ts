export const systemFields = [
  { key: 'orgName', label: 'Organization name', max: 150, type: 'text' },
  { key: 'supportEmail', label: 'Support email', max: 254, type: 'email' },
  { key: 'supportPhone', label: 'Support phone', max: 40, type: 'tel' },
  { key: 'address', label: 'Company address', max: 300, type: 'text' },
  { key: 'adminEmail', label: 'Administrative contact email', max: 254, type: 'email' },
  { key: 'lowStockThreshold', label: 'Dashboard low-stock threshold', max: 7, type: 'number' },
] as const

export const maintenanceKey = 'maintenanceMode'
export const settingsBackupFormat = 'elettro-system-settings-v1'

export function dashboardStockThreshold(value?: string | null) {
  return value && /^\d{1,7}$/.test(value) ? Number(value) : 10
}
