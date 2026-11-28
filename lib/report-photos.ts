export const MAX_REPORT_PHOTOS = 3
export const MAX_REPORT_PHOTO_LENGTH = 450_000

export function readReportPhotos(value: string | null | undefined): string[] {
  if (!value) return []
  let photos: unknown
  try {
    photos = JSON.parse(value)
  } catch {
    photos = value
  }
  return (Array.isArray(photos) ? photos : [photos]).filter((photo): photo is string =>
    typeof photo === 'string' && /^(data:image\/(jpeg|png|webp);base64,|https:\/\/)/i.test(photo))
}
