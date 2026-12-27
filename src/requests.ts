/** What a request is; the server and the admin panel both read it from here. */
export const KINDS = ['وب‌سایت', 'اپلیکیشن', 'فروشگاه', 'پنل مدیریت', 'بازسازی سایت', 'هنوز مطمئن نیستم']
export const STATUSES = { new: 'جدید', contacted: 'تماس گرفته شد', proposal: 'پیش‌فاکتور', won: 'قرارداد', lost: 'منتفی' }
export type Status = keyof typeof STATUSES

export type Lead = {
  id: string
  kind: string
  name: string
  phone: string
  about: string
  source: 'site' | 'manual'
  status: Status
  value: number | null // toman
  followUp: string | null // YYYY-MM-DD
  createdAt: string
  firstContactAt: string | null
}
export type LeadEvent = { id: number; type: 'created' | 'status' | 'value' | 'followUp' | 'note'; text: string; at: string }
export type Change = Partial<Pick<Lead, 'status' | 'value' | 'followUp'>> & { note?: string }
