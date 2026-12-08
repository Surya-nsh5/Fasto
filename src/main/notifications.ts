import { Notification } from 'electron'
import { testKnobs } from './testKnobs'

let notificationsEnabled = true

export function setNotificationsEnabled(enabled: boolean): void {
  notificationsEnabled = enabled
}

export function isNotificationsEnabled(): boolean {
  return notificationsEnabled
}

export function showNotification(options: {
  title: string
  body: string
  onClick?: () => void
}): void {
  if (!notificationsEnabled || testKnobs.userDataDir || !Notification.isSupported()) return
  const note = new Notification({
    title: options.title,
    body: options.body
  })
  if (options.onClick) {
    note.on('click', options.onClick)
  }
  note.show()
}
