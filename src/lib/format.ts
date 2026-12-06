import type { Category, Tables } from '../api/types';
import { Logic } from './logic';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function fmtDate(d: string, today?: string): string {
  if (!d) return '';
  const day = d.slice(0, 10);
  if (today) {
    const diff = Logic.diffDays(day, today);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Tomorrow';
    if (diff === -1) return 'Yesterday';
  }
  const label = `${MONTHS[+day.slice(5, 7) - 1]} ${+day.slice(8, 10)}`;
  return today && day.slice(0, 4) === today.slice(0, 4) ? label : `${label}, ${day.slice(0, 4)}`;
}
export function fmtDateLong(d: string): string {
  return `${WEEKDAYS[Logic.weekday(d)]}, ${MONTHS_LONG[+d.slice(5, 7) - 1]} ${+d.slice(8, 10)}`;
}
/** Clock time of an ISO timestamp in your time zone, e.g. 8:40 pm. */
export function fmtTime(iso: string, tz?: string): string {
  if (!iso) return '';
  try { return new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: tz || undefined }).format(new Date(iso)); } catch { return ''; }
}
/** When something happened, with the time it was logged: "Today, 8:40 pm", or "Dec 5 · logged Dec 7, 9:10 am" when added later. */
export function fmtWhen(date: string, at: string, today: string, tz?: string): string {
  if (!at) return fmtDate(date, today);
  const loggedOn = Logic.localDate(at, tz);
  return loggedOn === date ? `${fmtDate(date, today)}, ${fmtTime(at, tz)}` : `${fmtDate(date, today)} · logged ${fmtDate(loggedOn, today)}, ${fmtTime(at, tz)}`;
}
export function fmtMonth(m: string): string { return `${MONTHS_LONG[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`; }
export function fmtMoney(n: number): string {
  return '₹' + new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(Math.round(n || 0));
}
export function greeting(tz: string): string {
  const hour = +new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: tz }).format(new Date());
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}
export function daysLabel(days: number[] | null): string {
  if (!days || !days.length || days.length === 7) return 'Every day';
  const sorted = days.slice().sort();
  if (sorted.join() === '1,2,3,4,5') return 'Weekdays';
  if (sorted.join() === '0,6') return 'Weekends';
  return sorted.map((d) => WEEKDAYS[d]).join(', ');
}
export function spendCategories(tables: Tables, domain: Category['domain'] = 'Spend'): Category[] {
  return tables.categories.filter((c) => !c.deletedAt && (c.domain || 'Spend') === domain).sort((a, b) => (+a.sortOrder || 0) - (+b.sortOrder || 0));
}
