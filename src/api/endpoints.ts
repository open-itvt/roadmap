import apiClient from './client'
import type { ApiResponse, Project, Stage, ProjectCreatePayload, StageCreatePayload, Link, RoadmapProject, StageNote } from '@/types'

// Projects API
export const projectsApi = {
  getAll: async (): Promise<Project[]> => {
    const { data } = await apiClient.get<ApiResponse<Project[]>>('/api/projects')
    return data.data || []
  },

  getById: async (id: string): Promise<Project> => {
    const { data } = await apiClient.get<ApiResponse<Project>>(`/api/projects/${id}`)
    return data.data!
  },

  create: async (project: Partial<ProjectCreatePayload> & { name: string; description: string; password?: string }): Promise<Project> => {
    const { data } = await apiClient.post<ApiResponse<Project>>('/api/projects', project)
    return data.data!
  },

  update: async (
    id: string,
    project: Partial<Project> & { password?: string; revokeAccess?: boolean },
  ): Promise<Project> => {
    const { data } = await apiClient.put<ApiResponse<Project>>(`/api/projects/${id}`, project)
    return data.data!
  },

  delete: async (id: string): Promise<void> => {
    await apiClient.delete(`/api/projects/${id}`)
  },
}

// Stages API
export const stagesApi = {
  getByProjectId: async (projectId: string): Promise<Stage[]> => {
    const { data } = await apiClient.get<ApiResponse<Stage[]>>(`/api/projects/${projectId}/stages`)
    return data.data || []
  },

  create: async (projectId: string, stage: StageCreatePayload): Promise<Stage> => {
    const { data } = await apiClient.post<ApiResponse<Stage>>(`/api/projects/${projectId}/stages`, stage)
    return data.data!
  },

  update: async (projectId: string, stageId: string, stage: Partial<Stage>): Promise<Stage> => {
    const { data } = await apiClient.put<ApiResponse<Stage>>(`/api/projects/${projectId}/stages/${stageId}`, stage)
    return data.data!
  },

  delete: async (projectId: string, stageId: string): Promise<void> => {
    await apiClient.delete(`/api/projects/${projectId}/stages/${stageId}`)
  },

  reorder: async (projectId: string, stageIds: string[]): Promise<Stage[]> => {
    const { data } = await apiClient.post<ApiResponse<Stage[]>>(`/api/projects/${projectId}/stages/reorder`, { stageIds })
    return data.data!
  },
}

// One request for everything the current visitor may see (public page and admin panel).
export const roadmapApi = {
  get: async (): Promise<RoadmapProject[]> => {
    const { data } = await apiClient.get<ApiResponse<RoadmapProject[]>>('/api/roadmap')
    return data.data || []
  },

  unlock: async (projectId: string, password: string): Promise<{ token: string; expiresInSeconds: number }> => {
    const { data } = await apiClient.post<ApiResponse<{ token: string; expiresInSeconds: number }>>(
      `/api/projects/${projectId}/unlock`,
      { password },
    )
    return data.data!
  },
}

export const notesApi = {
  add: async (projectId: string, stageId: string, text: string, scope: StageNote['scope']): Promise<Stage> => {
    const { data } = await apiClient.post<ApiResponse<Stage>>(`/api/projects/${projectId}/stages/${stageId}/notes`, { text, scope })
    return data.data!
  },

  remove: async (projectId: string, stageId: string, noteId: string): Promise<Stage> => {
    const { data } = await apiClient.delete<ApiResponse<Stage>>(`/api/projects/${projectId}/stages/${stageId}/notes`, {
      params: { noteId },
    })
    return data.data!
  },
}

// Links API
export const linksApi = {
  getByStageId: async (projectId: string, stageId: string): Promise<Link[]> => {
    const { data } = await apiClient.get<ApiResponse<Link[]>>(`/api/projects/${projectId}/stages/${stageId}/links`)
    return data.data || []
  },

  create: async (projectId: string, stageId: string, link: Omit<Link, 'id' | 'stageId' | 'createdAt' | 'updatedAt'>): Promise<Link> => {
    const { data } = await apiClient.post<ApiResponse<Link>>(`/api/projects/${projectId}/stages/${stageId}/links`, link)
    return data.data!
  },

  update: async (projectId: string, stageId: string, linkId: string, link: Partial<Link>): Promise<Link> => {
    const { data } = await apiClient.put<ApiResponse<Link>>(`/api/projects/${projectId}/stages/${stageId}/links/${linkId}`, link)
    return data.data!
  },

  delete: async (projectId: string, stageId: string, linkId: string): Promise<void> => {
    await apiClient.delete(`/api/projects/${projectId}/stages/${stageId}/links/${linkId}`)
  },
}
