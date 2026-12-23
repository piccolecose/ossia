import Link from 'next/link'
import { ossia, track } from '@/ossia.server'

async function signUp() {
  'use server'
  await track('signup')
}

async function optOut() {
  'use server'
  await ossia.optOut()
}

export default function SignUp() {
  return (
    <form action={signUp}>
      <Link href="/">Home</Link>
      <button type="submit">Create account</button>
      <button type="submit" formAction={optOut}>
        Do not measure me
      </button>
    </form>
  )
}
