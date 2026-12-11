import { useEffect } from 'react'
import { useAppStore } from '../store/useAppStore'

export function useDownloadEvents(): void {
  const receiveDownloadUpdate = useAppStore((store) => store.receiveDownloadUpdate)
  const receiveDownloadsSnapshot = useAppStore((store) => store.receiveDownloadsSnapshot)
  const receiveHistory = useAppStore((store) => store.receiveHistory)
  const receiveTaskUpdate = useAppStore((store) => store.receiveTaskUpdate)
  const receiveTasksSnapshot = useAppStore((store) => store.receiveTasksSnapshot)
  const receiveTaskHistory = useAppStore((store) => store.receiveTaskHistory)
  const refreshStorageOverview = useAppStore((store) => store.refreshStorageOverview)

  useEffect(() => {
    let disposed = false
    let lastStorageAt = 0
    const refreshStorageThrottled = (force = false): void => {
      if (disposed) return
      if (!force && document.visibilityState === 'hidden') return
      const now = Date.now()
      if (!force && now - lastStorageAt < 5_000) return
      lastStorageAt = now
      void refreshStorageOverview()
    }

    const loadHistory = (): void => {
      void window.fasto
        .listHistory()
        .then((history) => {
          if (!disposed) receiveHistory(history)
        })
        .catch(() => {})
    }
    const loadTaskHistory = (): void => {
      void window.fasto
        .listTaskHistory()
        .then((items) => {
          if (!disposed) receiveTaskHistory(items)
        })
        .catch(() => {})
    }

    const unsubscribe = window.fasto.onDownloadUpdated(receiveDownloadUpdate)
    const unsubscribeTask = window.fasto.onTaskUpdated(receiveTaskUpdate)

    let reload: ReturnType<typeof setTimeout> | undefined
    const unsubscribeHistory = window.fasto.onHistoryChanged(() => {
      clearTimeout(reload)
      reload = setTimeout(loadHistory, 150)
    })

    let taskReload: ReturnType<typeof setTimeout> | undefined
    const unsubscribeTaskHistory = window.fasto.onTaskHistoryChanged(() => {
      clearTimeout(taskReload)
      taskReload = setTimeout(loadTaskHistory, 150)
    })

    const onFocus = (): void => {
      refreshStorageThrottled(false)
    }
    window.addEventListener('focus', onFocus)

    void window.fasto
      .listDownloads()
      .then((snapshots) => {
        if (!disposed && snapshots.length > 0) receiveDownloadsSnapshot(snapshots)
      })
      .catch(() => {})

    void window.fasto
      .listTasks()
      .then((tasks) => {
        if (!disposed) receiveTasksSnapshot(tasks)
      })
      .catch(() => {})

    loadHistory()
    loadTaskHistory()
    refreshStorageThrottled(true)

    const storageInterval = setInterval(() => {
      refreshStorageThrottled(false)
    }, 45_000)

    return () => {
      disposed = true
      clearTimeout(reload)
      clearTimeout(taskReload)
      clearInterval(storageInterval)
      window.removeEventListener('focus', onFocus)
      unsubscribe()
      unsubscribeTask()
      unsubscribeHistory()
      unsubscribeTaskHistory()
    }
  }, [
    receiveDownloadUpdate,
    receiveDownloadsSnapshot,
    receiveHistory,
    receiveTaskUpdate,
    receiveTasksSnapshot,
    receiveTaskHistory,
    refreshStorageOverview
  ])
}
