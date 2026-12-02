import type { NextApiRequest, NextApiResponse } from 'next'
import { requireVerifiedClient } from '@/lib/client-auth'
import { reconcileSiteVisitCheckouts, startSiteVisitPayment } from '@/lib/sikatpay-site-visit'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed.' })
  }

  try {
    const client = await requireVerifiedClient(req, res)
    if (!client) return
    if (req.body?.action === 'reconcile') {
      const checkoutId = req.body.checkoutId
      if (checkoutId !== undefined && (typeof checkoutId !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(checkoutId))) {
        return res.status(400).json({ error: 'Invalid site visit checkout reference.' })
      }
      const pending = await reconcileSiteVisitCheckouts(client.id, checkoutId)
      return res.json({ pending })
    }
    const bookingId = req.body?.bookingId
    if (typeof bookingId !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(bookingId)) {
      return res.status(400).json({ error: 'Select a site visit booking.' })
    }
    const result = await startSiteVisitPayment(bookingId, client.id)
    if (result.status !== undefined) return res.status(result.status).json({ error: result.error })
    return res.json({ checkoutUrl: result.checkoutUrl })
  } catch (error) {
    console.error('Site visit SikatPay checkout failed', error instanceof Error ? error.message : 'Unknown error')
    return res.status(502).json({ error: 'Could not open SikatPay. Try again from My Bookings.' })
  }
}
