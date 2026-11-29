import Navbar from "@/components/client/Navbar"
import Footer from "@/components/client/Footer"
import { Suspense } from "react"
import { connection } from "next/server"
import { prisma } from "@/lib/prisma"

async function CompanyFooter() {
  await connection()
  const rows = await prisma.setting.findMany({
    where: { key: { in: ["orgName", "supportEmail", "supportPhone", "address"] } },
    select: { key: true, value: true },
  }).catch(() => [])
  return <Footer settings={Object.fromEntries(rows.map(row => [row.key, row.value]))} />
}

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-white flex flex-col">
      <Navbar />
      <main className="flex-1">{children}</main>
      <Suspense fallback={<Footer />}><CompanyFooter /></Suspense>
    </div>
  )
}
