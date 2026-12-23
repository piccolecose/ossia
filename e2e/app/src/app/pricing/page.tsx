import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Prices' }
export const maxDuration = 10

export default async function Pricing({ params }: { params: Promise<object> }) {
  await params
  return <h1>Pricing A</h1>
}
