import { Dashboard } from 'ossia/dashboard'
import { ossia } from '@/ossia.server'

export default function Admin() {
  return <Dashboard ossia={ossia} />
}
