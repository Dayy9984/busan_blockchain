import type { ReactNode } from 'react'

export function Scene({ children }: { children: ReactNode }) {
  return (
    <div className="scene">
      <div className="orb orb-a" />
      <div className="orb orb-b" />
      <div className="orb orb-c" />
      <div className="relative mx-auto flex min-h-screen w-full max-w-[420px] flex-col gap-3 px-4 py-4">{children}</div>
    </div>
  )
}

export function Loading() {
  return (
    <Scene>
      <p className="text-sm text-neutral-700">불러오는 중</p>
    </Scene>
  )
}
