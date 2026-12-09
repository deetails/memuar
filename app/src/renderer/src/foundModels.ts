import { useEffect, useState } from 'react'
import type { FoundModels } from '../../shared/models'

/**
 * The question about the models that are already on this computer. Molva looks for them while it starts, so the
 * question may have been asked before this page was up: the pending one is taken when the page mounts, and newer ones
 * follow as they come.
 */
export function useFoundModels(): [FoundModels | undefined, (found: FoundModels | undefined) => void] {
  const [found, setFound] = useState<FoundModels>()
  useEffect(() => {
    let stopped = false
    let newer = false
    const off = window.yogurt.models.onFound(next => { newer = true; if (!stopped) setFound(next) })
    void window.yogurt.models.takeFound().then(pending => { if (!stopped && pending && !newer) setFound(pending) }).catch(() => {})
    return () => { stopped = true; off() }
  }, [])
  return [found, setFound]
}
