import { createContext, useContext } from 'react'
import type { FreecordController } from '../app/controller.ts'

export const ControllerContext = createContext<FreecordController | null>(null)

// Components read state and call actions through the controller store; App re-renders on every emit().
export function useController(): FreecordController {
  const c = useContext(ControllerContext)
  if (!c) throw new Error('useController must be used inside <ControllerContext.Provider>')
  return c
}
