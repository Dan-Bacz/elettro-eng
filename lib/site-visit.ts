export function parseManilaVisitTime(date: string, time: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return null
  const day = new Date(date + 'T00:00:00Z')
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== date) return null
  return new Date(date + 'T' + time + ':00+08:00')
}

export function manilaVisitInput(value: Date | string) {
  return new Date(new Date(value).getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 16)
}

const manilaSchedule = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' })

export function formatManilaSchedule(value: Date | string) {
  return manilaSchedule.format(new Date(value)) + ' (PH time)'
}

export function formatBookingDate(value: Date | string) {
  return new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value))
}

export function siteWorkChecklist(tasks: string[], completed: ReadonlySet<string>) {
  return tasks.map((text, index) => {
    const id = 'site-task-' + index
    const checked = completed.has(id)
    return { id, text, checked, status: checked ? 'COMPLETED' : 'IN_PROGRESS' }
  })
}

export function completedSiteTasks(workDone: string | null | undefined) {
  try {
    const parsed = JSON.parse(workDone ?? '{}')
    return new Set<string>(Array.isArray(parsed?.checklist) ? parsed.checklist
      .filter((task: { id?: string; checked?: boolean }) => task?.checked === true && typeof task.id === 'string')
      .map((task: { id: string }) => task.id) : [])
  } catch {
    return new Set<string>()
  }
}

export function checklistProgress(completed: number, total: number) {
  return total > 0 ? Math.floor(100 * completed / total) : 0
}
