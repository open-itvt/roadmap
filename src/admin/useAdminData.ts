import { useCallback, useEffect, useMemo, useState } from 'react'
import { roadmapApi } from '@/api/endpoints'
import { apiErrorMessage } from '@/api/auth'
import { useUi } from '@/components/ui'
import type { RoadmapProject } from '@/types'

const SELECTED_KEY = 'roadmap-admin-project'

export function useAdminData() {
  const { toast } = useUi()
  const [projects, setProjects] = useState<RoadmapProject[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedId, setSelectedId] = useState<string | null>(() => localStorage.getItem(SELECTED_KEY))

  const reload = useCallback(async () => {
    try {
      setProjects(await roadmapApi.get())
    } catch (err) {
      toast(apiErrorMessage(err, 'Nie udało się pobrać danych'), 'error')
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    void reload()
  }, [reload])

  const project = useMemo(() => projects.find((p) => p.id === selectedId) ?? projects[0] ?? null, [projects, selectedId])

  const select = useCallback((id: string) => {
    setSelectedId(id)
    localStorage.setItem(SELECTED_KEY, id)
  }, [])

  /** Runs a mutation, shows API errors as a toast and refreshes the snapshot. Returns true on success. */
  const mutate = useCallback(
    async (action: () => Promise<unknown>, success?: string): Promise<boolean> => {
      try {
        await action()
        await reload()
        if (success) toast(success)
        return true
      } catch (err) {
        toast(apiErrorMessage(err, 'Operacja nie powiodła się'), 'error')
        return false
      }
    },
    [reload, toast],
  )

  return { projects, project, loading, select, reload, mutate, setProjects }
}

export type AdminData = ReturnType<typeof useAdminData>
