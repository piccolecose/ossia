import type { ComponentClass, ReactNode } from 'react'

export type Component<Props> = ((props: Props) => ReactNode | Promise<ReactNode>) | ComponentClass<Props>

/** B has to accept whatever A accepts, so that existing call sites keep working. */
export type Split = <Props>(
  test: { id: string; version: number; unit: 'visitor' | 'account' },
  a: Component<Props>,
  b: Component<NoInfer<Props>>,
) => (props: Props) => ReactNode
