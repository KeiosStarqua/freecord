import { createFileRoute } from '@tanstack/react-router'
import { FreecordApp } from '../app/App'

export const Route = createFileRoute('/$')({
  component: FreecordApp,
})
