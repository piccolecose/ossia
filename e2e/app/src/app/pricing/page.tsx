import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = { title: 'Prices' }
export const maxDuration = 10

export default async function Pricing({ params }: { params: Promise<object> }) {
  await params
  return (
    <>
      <h1>Pricing A</h1>
      <Link href="/signup">Sign up</Link>
    </>
  )
}
