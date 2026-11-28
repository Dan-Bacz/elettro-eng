import RiderOverview from '../RiderOverview'
import WorkerRatings from '@/components/departments/WorkerRatings'

export default function RiderAccountSettingsPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <RiderOverview accountSettings />
      <WorkerRatings />
    </div>
  )
}
