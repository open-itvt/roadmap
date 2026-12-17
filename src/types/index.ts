// Type definitions for the application

export interface Project {
  id: string
  name: string
  description: string
  icon: string
  projectLinkUrl?: string
  privateNotes?: string
  isLocked?: boolean
  status: 'active' | 'completed' | 'archived'
  priority: 'high' | 'medium' | 'low'
  progress: number
  startDate: string
  lastUpdate: string
  teamSize: number
  technologies: string[]
  goals: string[]
  /** public (default) | password (stub until unlocked) | hidden (admins only) */
  visibility?: Visibility
  /** Set for password-protected projects the visitor has not unlocked: only id/name/icon/status are sent. */
  locked?: boolean
  /** Admin only: whether a password is stored. The hash never leaves the server. */
  passwordSet?: boolean
  /** Hours a visitor stays unlocked after entering the password. */
  accessTtlHours?: number
  createdAt: string
  updatedAt: string
}

export type Visibility = 'public' | 'password' | 'hidden'

export interface StageNote {
  id: string
  author: string
  text: string
  /** admins = every admin, me = only the author */
  scope: 'admins' | 'me'
  createdAt: string
}

/** Project with its stages and links, as returned by GET /api/roadmap. */
export type RoadmapProject = Project & { stages: Stage[] }

export interface Link {
  id: string
  url: string
  title: string
  description?: string
  type: 'github' | 'demo' | 'docs' | 'other'
  stageId: string
  createdAt: string
  updatedAt: string
}

/** A part of a stage (e.g. "Aplikacja mobilna", "TV") with its own progress and optional public comment. */
export interface Subtask {
  id: string
  name: string
  progress: number
  comment?: string
}

export interface Stage {
  id: string
  projectId: string
  name: string
  description: string
  status: 'pending' | 'in-progress' | 'completed' | 'blocked' | 'rejected'
  icon: string
  order: number
  progress?: number
  subtasks?: Subtask[]
  links?: Link[]
  /** Admin only. */
  notes?: StageNote[]
  createdAt: string
  updatedAt: string
}

// Type aliases for creation payloads (excluding auto-generated fields)
export type ProjectCreatePayload = Omit<Project, 'id' | 'createdAt' | 'updatedAt'> & {
  duplicateFromProjectId?: string
}
export type StageCreatePayload = Omit<Stage, 'id' | 'projectId' | 'createdAt' | 'updatedAt'>

export type Role = 'admin' | 'moderator' | 'viewer'

export interface AuthState {
  isAuthenticated: boolean
  role?: Role
  adminId?: string
  isSetupComplete?: boolean
  adminExists?: boolean
  hasPasskey?: boolean
  hasTotp?: boolean
  recoveryCodesLeft?: number
  setupTokenRequired?: boolean
  loading: boolean
}

export type AuthenticatorTransport = 'usb' | 'nfc' | 'ble' | 'internal' | 'hybrid'

// API Response types
export interface ApiResponse<T = unknown> {
  success: boolean
  data?: T
  error?: string
}
