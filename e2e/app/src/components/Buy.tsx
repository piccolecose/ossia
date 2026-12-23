'use client'

import { useState } from 'react'

export default function Buy() {
  const [count, setCount] = useState(0)
  return (
    <button type="button" onClick={() => setCount(count + 1)}>
      Buy A {count}
    </button>
  )
}
