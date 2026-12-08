import type { FastoApi } from './index'

declare global {
  interface Window {
    fasto: FastoApi
  }
}
