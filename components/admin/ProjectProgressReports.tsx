'use client'

import { useEffect, useRef, useState } from 'react'
import { formatDateTime, type ReportObj } from './types'

function readWorkDetails(value?: string | null) {
  const empty = { summary: value || '', checklist: [] as { text: string; completed: boolean }[] }
  if (!value) return empty
  try {
    const report = JSON.parse(value)
    if (!Array.isArray(report?.checklist)) return empty
    return {
      summary: String(report.summary || ''),
      checklist: report.checklist
        .filter((item: { text?: string }) => typeof item?.text === 'string' && item.text.trim())
        .map((item: { text: string; checked?: boolean; status?: string }) => ({
          text: item.text,
          completed: item.checked === true || item.status === 'COMPLETED',
        })) as typeof empty.checklist,
    }
  } catch {
    return empty
  }
}

export default function ProjectProgressReports({ reports, forPrint = false }: { reports: ReportObj[]; forPrint?: boolean }) {
  const [selection, setSelection] = useState<{ reportId: string; index: number } | null>(null)
  const [failedPhoto, setFailedPhoto] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const selectedReport = reports.find(report => report.id === selection?.reportId)
  const photos = selectedReport?.photoLinks ?? []
  const index = selection?.index ?? 0
  const photo = photos[index]

  useEffect(() => {
    const modal = dialog.current
    if (!modal) return
    if (photo && !modal.open) modal.showModal()
    if (!photo && modal.open) modal.close()
  }, [photo])

  function movePhoto(offset: number) {
    setSelection(current => current && { ...current, index: (current.index + offset + photos.length) % photos.length })
  }

  return (
    <section id={forPrint ? undefined : 'progress-reports'} className="project-reports scroll-mt-24 rounded-2xl border border-slate-200 bg-white">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
        <h2 className="text-lg font-bold text-slate-950">Technician progress reports</h2>
        <span className="shrink-0 rounded-full bg-cyan-50 px-3 py-1 text-xs font-semibold text-cyan-900">{reports.length} {reports.length === 1 ? 'report' : 'reports'}</span>
      </div>
      {!reports.length && <p className="p-5 text-sm text-slate-600 sm:px-6">No progress reports submitted yet.</p>}
      <div className="divide-y divide-slate-100">
        {reports.map(report => {
          const details = readWorkDetails(report.workDone)
          const images = report.photoLinks ?? []
          return (
            <article key={report.id} className="space-y-4 p-5 sm:px-6">
              <header className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Prepared by {report.author?.name || 'Technician'}</h3>
                  <time dateTime={report.createdAt} className="mt-1 block text-xs text-slate-600">{formatDateTime(report.createdAt)}</time>
                </div>
                {report.progress != null && report.progress > 0 && <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">{report.progress}% progress</span>}
              </header>
              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-800">{report.content}</p>
              {!!images.length && (
                <div>
                  <h4 className="mb-2 text-xs font-semibold text-slate-700">Attached photos</h4>
                  <div className={forPrint ? 'project-print-photos' : 'grid max-w-xl grid-cols-2 gap-2 sm:grid-cols-3'}>
                    {images.map((image, photoIndex) => forPrint ? (
                      <figure key={photoIndex}>
                        <img src={image} alt={`Report photo ${photoIndex + 1} unavailable`} loading="eager" referrerPolicy="no-referrer" className="report-print-photo" />
                        <figcaption>Photo {photoIndex + 1}</figcaption>
                      </figure>
                    ) : (
                      <button
                        key={photoIndex}
                        type="button"
                        aria-haspopup="dialog"
                        aria-label={`View photo ${photoIndex + 1} of ${images.length} from ${report.author?.name || 'technician'}’s report`}
                        onClick={() => {
                          setFailedPhoto('')
                          setSelection({ reportId: report.id, index: photoIndex })
                        }}
                        className="group relative aspect-[4/3] cursor-zoom-in overflow-hidden rounded-xl border border-slate-200 bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700"
                      >
                        <img src={image} alt={`Report photo ${photoIndex + 1}`} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="h-full w-full object-cover transition group-hover:scale-105" />
                        <span aria-hidden="true" className="absolute bottom-1.5 right-1.5 rounded-md bg-slate-950/80 px-2 py-1 text-[10px] font-semibold text-white">View</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {(details.summary || report.issues || report.nextWork || details.checklist.length > 0) && (
                <dl className="space-y-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
                  {[[ 'Work completed', details.summary ], [ 'Issues', report.issues ], [ 'Next steps', report.nextWork ]].filter(([, value]) => value).map(([label, value]) => (
                    <div key={label}><dt className="font-bold text-slate-900">{label}</dt><dd className="mt-1 whitespace-pre-wrap break-words">{value}</dd></div>
                  ))}
                  {!!details.checklist.length && <div>
                    <dt className="font-bold text-slate-900">Checklist</dt>
                    <dd><ul className="mt-1 divide-y divide-slate-200">{details.checklist.map((item, itemIndex) => (
                      <li key={itemIndex} className="flex flex-wrap justify-between gap-2 py-1"><span className="break-words">{item.text}</span><span className={item.completed ? 'text-emerald-700' : 'text-amber-800'}>{item.completed ? 'Completed' : 'In progress'}</span></li>
                    ))}</ul></dd>
                  </div>}
                </dl>
              )}
            </article>
          )
        })}
      </div>
      {!forPrint && <dialog
        ref={dialog}
        aria-labelledby="project-photo-title"
        onClose={() => setSelection(null)}
        onKeyDown={event => {
          if (photos.length < 2 || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return
          event.preventDefault()
          movePhoto(event.key === 'ArrowLeft' ? -1 : 1)
        }}
        className="m-auto max-h-[94dvh] w-[calc(100%_-_1rem)] max-w-5xl overflow-y-auto overscroll-contain rounded-2xl bg-slate-950 p-0 text-white shadow-2xl backdrop:bg-slate-950/75"
      >
        {photo && (
          <>
            <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-white/15 bg-slate-950 px-4 py-3">
              <div><h3 id="project-photo-title" className="text-sm font-bold">Report photo {index + 1} of {photos.length}</h3><p className="mt-1 text-xs text-slate-300">{selectedReport?.author?.name || 'Technician'}</p></div>
              <button type="button" onClick={() => dialog.current?.close()} className="rounded-lg border border-white/25 px-3 py-2 text-xs font-bold hover:bg-white/10">Close</button>
            </header>
            {failedPhoto === photo
              ? <p role="status" className="p-6 text-center text-sm text-slate-300">This photo could not be loaded.</p>
              : <img key={photo} src={photo} alt={`Full view of report photo ${index + 1}`} referrerPolicy="no-referrer" onError={() => setFailedPhoto(photo)} className="mx-auto max-h-[72dvh] w-full object-contain" />}
            {photos.length > 1 && <div className="flex justify-between gap-3 border-t border-white/15 p-3">
              <button type="button" onClick={() => movePhoto(-1)} className="rounded-lg border border-white/25 px-3 py-2 text-xs font-bold hover:bg-white/10">Previous</button>
              <button type="button" onClick={() => movePhoto(1)} className="rounded-lg border border-white/25 px-3 py-2 text-xs font-bold hover:bg-white/10">Next</button>
            </div>}
          </>
        )}
      </dialog>}
    </section>
  )
}
