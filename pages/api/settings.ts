import type { NextApiRequest, NextApiResponse } from 'next'
import { requireActiveRole } from '../../lib/department-auth'
import { prisma } from '../../lib/prisma'
import { dashboardStockThreshold, maintenanceKey, settingsBackupFormat, systemFields } from '../../lib/system-settings'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!await requireActiveRole(req, res, ['ADMIN'])) return
  res.setHeader('Cache-Control', 'private, no-store')

  try {
    if (req.method === 'GET') {
      const keys = systemFields.map(field => field.key)
      const rows = await prisma.setting.findMany({ where: { key: { in: [...keys, maintenanceKey] } } })
      const values = new Map(rows.map(row => [row.key, row.value]))
      const settings = Object.fromEntries(keys.map(key => [
        key,
        key === 'lowStockThreshold' ? String(dashboardStockThreshold(values.get(key))) : values.get(key) ?? '',
      ]))
      if (req.query.backup === 'settings') {
        res.setHeader('Content-Disposition', 'attachment; filename="elettro-settings.json"')
        return res.json({ format: settingsBackupFormat, createdAt: new Date().toISOString(), settings })
      }
      return res.json({ settings, maintenance: values.get(maintenanceKey) === 'true' })
    }

    if (req.method === 'PUT' || req.method === 'POST') {
      const restore = req.method === 'POST'
      if (!restore && typeof req.body?.maintenance === 'boolean') {
        const value = String(req.body.maintenance)
        await prisma.setting.upsert({ where: { key: maintenanceKey }, update: { value }, create: { key: maintenanceKey, value } })
        return res.json({ maintenance: req.body.maintenance })
      }
      const body = req.body?.settings
      if (!body || typeof body !== 'object' || Array.isArray(body) || (restore && req.body.format !== settingsBackupFormat)) {
        return res.status(400).json({ error: 'Choose a valid Elettro settings backup or enter system information.' })
      }
      const settings: Record<string, string> = {}
      for (const { key, label, max, type } of systemFields) {
        if (!restore && !Object.hasOwn(body, key)) continue
        const input = Object.hasOwn(body, key) ? body[key] : undefined
        if (typeof input !== 'string' || input.trim().length > max) return res.status(400).json({ error: `Enter a valid value for ${label.toLowerCase()}.` })
        const value = input.trim()
        if (type === 'email' && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
          return res.status(400).json({ error: `Enter a valid ${label.toLowerCase()}.` })
        }
        if (type === 'number' && !/^\d+$/.test(value)) return res.status(400).json({ error: 'Enter a nonnegative whole number for the low-stock threshold.' })
        settings[key] = value
      }
      if (!Object.keys(settings).length) return res.status(400).json({ error: 'No system information was provided.' })
      await prisma.$transaction(Object.entries(settings).map(([key, value]) => prisma.setting.upsert({
        where: { key }, update: { value }, create: { key, value },
      })))
      return res.json({ settings })
    }

    res.setHeader('Allow', 'GET, PUT, POST')
    return res.status(405).end()
  } catch (error) {
    console.error('System settings operation failed', error)
    return res.status(500).json({ error: 'Could not complete the settings operation.' })
  }
}
