import Link from 'next/link'
import { Badge } from '@/components/Badge'
import Buy from '@/components/Buy'
import { Hero } from '@/components/Hero'
import { Menu } from '@/components/Menu'

export default function Page() {
  return (
    <main>
      <Hero name="Ada" />
      <Buy />
      <Menu />
      <Badge />
      <button type="button" data-goal="demo.opened">
        Open the demo
      </button>
      <Link href="/pricing">Pricing</Link>
      <Link href="/signup">Sign up</Link>
    </main>
  )
}
