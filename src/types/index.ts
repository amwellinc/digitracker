export type UserRole = 'Super-Admin' | 'Admin' | 'Manager' | 'Staff' | 'Associate'

// A free-form ISO 3166-1 alpha-2 code, not a closed set — any country can
// be selected (see COUNTRY_OPTIONS in lib/constants.ts), so this can't be a
// fixed literal union.
export type UserCountry = string

export interface User {
  id: string
  email: string
  name: string
  role: UserRole
  sub_account: string
  manager_id: string | null
  annual_leave: number
  time_off: number
  profile_image: string | null
  reporting_time_in: string
  reporting_time_out: string
  country: UserCountry
  phone: string | null
  status: 'active' | 'suspended'
  created_at: string
  appointed_as: string | null
  address_line1: string | null
  address_line2: string | null
  address_city: string | null
  address_pin_code: string | null
  last_ip_address: string | null
  last_ip_captured_at: string | null
  emergency_contact_name: string | null
  emergency_contact_phone: string | null
  department_id: string | null
}

export interface Department {
  id: string
  sub_account: string
  name: string
  created_at: string
}

export interface TimeLog {
  id: string
  user_id: string
  date: string
  clock_in: string
  clock_out: string | null
  status: 'working' | 'lunch' | 'clocked_out'
  total_minutes: number
  last_seen_at: string | null
  last_activity_at: string | null
  lunch_minutes?: number
  lunch_started_at?: string | null
}

export interface Screenshot {
  id: string
  user_id: string
  url: string
  timestamp: string
  date: string
}

export interface Task {
  id: string
  title: string
  description: string | null
  creator_id: string
  assignee_id: string | null
  status: 'pending' | 'in_progress' | 'completed' | 'closed' | 'archived'
  due_date: string | null
  recurring: 'Daily' | 'Weekly' | 'Monthly' | null
  attachments: Array<{ url: string; name: string; size: number; type: string }>
  created_at: string
}

export interface TaskAssignee {
  task_id: string
  user_id: string
}

export interface TaskComment {
  id: string
  task_id: string
  user_id: string
  body: string
  attachments: unknown | null
  created_at: string
}

export interface Project {
  id: string
  name: string
  created_by: string
  created_at: string
}

export interface ProjectMember {
  project_id: string
  user_id: string
  added_at: string
}

export interface ProjectTask {
  id: string
  project_id: string
  title: string
  description: string | null
  creator_id: string
  assignee_id: string | null
  status: 'pending' | 'in_progress' | 'completed' | 'closed' | 'archived'
  due_date: string | null
  recurring: 'Daily' | 'Weekly' | 'Monthly' | null
  attachments: StoredAttachment[]
  created_at: string
}

export interface ProjectTaskAssignee {
  project_task_id: string
  user_id: string
}

export interface ProjectTaskComment {
  id: string
  project_task_id: string
  user_id: string
  body: string
  attachments: unknown | null
  created_at: string
}

export type LeaveType = 'Annual' | 'Medical' | 'Time-off' | 'PH/Off-in-Lieu' | 'Other'

export interface LeaveAttachment {
  path: string
  name: string
  size: number
  type: string
}

export interface LeaveRequest {
  id: string
  user_id: string
  type: LeaveType
  start_date: string
  end_date: string
  hours: number | null
  reason: string
  other_type_label: string | null
  status: 'pending' | 'approved' | 'rejected'
  remarks: string | null
  attachments: LeaveAttachment[]
  created_at: string
}

export interface LeaveAdjustment {
  id: string
  user_id: string
  type: LeaveType
  direction: 'credit' | 'debit'
  days: number
  remarks: string
  created_by: string | null
  created_at: string
  updated_at: string
  creator?: { name: string } | null
}

export interface PublicHoliday {
  id: string
  date: string
  name: string
  country: 'SG' | 'MY' | 'PH'
  sub_account: string
}

export type DocumentType = 'Medical' | 'Employment' | 'HR' | 'ID' | 'Certificate' | 'Contract' | 'Performance' | 'Standard' | 'Other'

export interface Document {
  id: string
  user_id: string
  title: string
  type: DocumentType
  description: string | null
  url: string
  size: number
  created_at: string
}

export interface KPIMetric {
  id: string
  name: string
  target: number
  unit: string
  period: 'daily' | 'weekly' | 'monthly'
}

export interface KPI {
  id: string
  user_id: string
  kpi_items: KPIMetric[]
  duties: string[]
  checklists: string[]
  updated_at: string
}

export interface EODRow {
  task: string
  remarks: string
}

export interface KPIDailyLog {
  id: string
  user_id: string
  date: string
  metric_actuals: Record<string, number>
  checklist_done: boolean[]
  checklist_remarks: string[]
  eod_rows: EODRow[]
  notes: string | null
  submitted_at: string
}

export interface PerformancePoints {
  id: string
  user_id: string
  manager_id: string
  date: string
  points: number
  notes: string | null
  created_at: string
}

export interface Subscription {
  id: string
  sub_account: string
  plan: 'free' | 'basic' | 'business' | 'professional'
  seats: number
  status: 'active' | 'cancelled' | 'trialing'
  billing_date: string | null
  billing_cycle: 'monthly' | 'annual'
  company_name: string | null
  notes: string | null
  created_at: string
}

export interface SubAccount {
  code: string
  company_name: string
  logo_url: string | null
  admin_email: string | null
  plan: 'free' | 'basic' | 'business' | 'professional'
  seats: number
  status: 'active' | 'trialing' | 'cancelled' | 'suspended'
  timezone: string
  country: string | null
  notes: string | null
  trial_starts_at: string | null
  trial_ends_at: string | null
  created_at: string
  updated_at: string
}

export interface Notification {
  id: string
  user_id: string
  type: 'task_assigned' | 'task_reply' | 'task_completed' | 'task_closed' | 'leave_request' | 'leave_approved' | 'leave_rejected' | 'holiday_added' | 'new_subscription' | 'screen_capture_missing'
    | 'shift_published' | 'shift_reminder' | 'shift_late' | 'shift_no_show' | 'shift_request' | 'shift_request_decided'
    | 'project_added' | 'project_task_assigned' | 'project_task_comment' | 'project_task_created' | 'project_task_status' | 'data_agent_added'
  message: string
  read: boolean
  created_at: string
  project_id: string | null
}

export interface EodReport {
  id: string
  user_id: string
  date: string
  body: string
  created_at: string
}

export interface ArchivedEmployeeFile {
  id: string
  sub_account: string
  original_user_id: string | null
  original_name: string
  original_email: string
  original_role: string
  title: string
  url: string
  size: number
  archived_by_name: string
  archived_by_email: string
  archived_at: string
}

export interface ProjectFolder {
  id: string
  project_id: string
  task_id: string | null
  parent_id: string | null
  name: string
  is_task_root: boolean
  created_by: string | null
  created_at: string
}

export interface ProjectFile {
  id: string
  project_id: string
  folder_id: string | null
  task_id: string | null
  bucket: 'project-files' | 'task-attachments'
  storage_path: string
  name: string
  size_bytes: number | null
  mime_type: string | null
  uploaded_by: string | null
  source: 'folder' | 'task' | 'comment' | 'import'
  created_at: string
}

// Attachments on project tasks/comments. New entries carry bucket+path and
// are signed on demand; legacy entries only have a (possibly expired) url.
export interface StoredAttachment {
  bucket?: 'project-files' | 'task-attachments'
  path?: string
  url?: string
  name: string
  size: number
  type: string
}
