import { OssiaGoals } from '@piccolecose/ossia/goals'
import { ossia } from '@/ossia.server'

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <ossia.Provider>{children}</ossia.Provider>
        <OssiaGoals />
      </body>
    </html>
  )
}
