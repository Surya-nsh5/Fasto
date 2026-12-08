import type { BrowserContext } from './types'

export const BRIDGE_PORTS = [19288, 19289, 19290] as const

export const BRIDGE_API = 1

export const BRIDGE_DEADLINE_MS = 8000

export interface BridgePing {
  app: 'fasto'
  version: string
  api: number
}

export interface BridgeAddRequest {
  url: string
  browser?: BrowserContext
  pageUrl?: string
  minBytes?: number
  fileName?: string
}

export interface BridgeHandoff {
  token: string
}
