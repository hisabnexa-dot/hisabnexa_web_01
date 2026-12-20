import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { Language } from '../types';
import { getTodayISO, shiftISODate, toBnDigits } from '../data/translations';

interface CalendarDatePickerProps {
  lang: Language;
  value: string; // YYYY-MM-DD
  label: string;
  onChange: (date: string) => void;
  buttonClassName?: string;
  showChevron?: boolean;
  align?: 'left' | 'center' | 'right';
}

const BN_MONTHS_FULL = [
  'জানুয়ারি',
  'ফেব্রুয়ারি',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টেম্বর',
  'অক্টোবর',
  'নভেম্বর',
  'ডিসেম্বর',
];

const EN_MONTHS_FULL = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const BN_WEEKDAYS = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহ', 'শুক্র', 'শনি'];
const EN_WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function parseISO(iso: string): { year: number; month: number; day: number } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  if (m) {
    return { year: Number(m[1]), month: Number(m[2]) - 1, day: Number(m[3]) };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth(), day: now.getDate() };
}

function toISO(year: number, month: number, day: number): string {
  const mm = String(month + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

export const CalendarDatePicker: React.FC<CalendarDatePickerProps> = ({
  lang,
  value,
  label,
  onChange,
  buttonClassName,
  showChevron = true,
  align = 'center',
}) => {
  const [open, setOpen] = useState(false);
  const parsedValue = parseISO(value);
  const [viewYear, setViewYear] = useState(parsedValue.year);
  const [viewMonth, setViewMonth] = useState(parsedValue.month);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const todayISO = getTodayISO();
  const yesterdayISO = shiftISODate(todayISO, -1);

  useEffect(() => {
    if (!open) return;
    const next = parseISO(value);
    setViewYear(next.year);
    setViewMonth(next.month);
  }, [open, value]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const calendarCells = useMemo(() => {
    const firstDayWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

    const cells: { iso: string; day: number; inMonth: boolean }[] = [];

    for (let i = firstDayWeekday - 1; i >= 0; i -= 1) {
      const d = daysInPrevMonth - i;
      const pm = viewMonth === 0 ? 11 : viewMonth - 1;
      const py = viewMonth === 0 ? viewYear - 1 : viewYear;
      cells.push({ iso: toISO(py, pm, d), day: d, inMonth: false });
    }

    for (let d = 1; d <= daysInMonth; d += 1) {
      cells.push({ iso: toISO(viewYear, viewMonth, d), day: d, inMonth: true });
    }

    const remainder = cells.length % 7;
    if (remainder !== 0) {
      const needed = 7 - remainder;
      const nm = viewMonth === 11 ? 0 : viewMonth + 1;
      const ny = viewMonth === 11 ? viewYear + 1 : viewYear;
      for (let d = 1; d <= needed; d += 1) {
        cells.push({ iso: toISO(ny, nm, d), day: d, inMonth: false });
      }
    }

    return cells;
  }, [viewYear, viewMonth]);

  const shiftMonth = (delta: number) => {
    let nextMonth = viewMonth + delta;
    let nextYear = viewYear;
    if (nextMonth < 0) {
      nextMonth = 11;
      nextYear -= 1;
    } else if (nextMonth > 11) {
      nextMonth = 0;
      nextYear += 1;
    }
    setViewMonth(nextMonth);
    setViewYear(nextYear);
  };

  const handleSelectDate = (iso: string) => {
    onChange(iso);
    setOpen(false);
  };

  const monthTitle =
    lang === 'bn'
      ? `${BN_MONTHS_FULL[viewMonth]} ${toBnDigits(viewYear)}`
      : `${EN_MONTHS_FULL[viewMonth]} ${viewYear}`;

  const weekdays = lang === 'bn' ? BN_WEEKDAYS : EN_WEEKDAYS;

  const alignClass =
    align === 'left'
      ? 'left-0'
      : align === 'right'
      ? 'right-0'
      : 'left-1/2 -translate-x-1/2';

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={
          buttonClassName ||
          'inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] hover:border-[#8C0D18] text-sm font-bold text-[#1F1214] cursor-pointer transition-colors'
        }
        aria-expanded={open}
        aria-haspopup="dialog"
        title={lang === 'bn' ? 'তারিখ নির্বাচন করুন' : 'Select date'}
      >
        <Calendar className="w-4 h-4 text-[#8C0D18] shrink-0" />
        <span className="whitespace-nowrap">{label}</span>
        {showChevron && (
          <ChevronDown
            className={`w-3.5 h-3.5 text-[#7D6669] shrink-0 transition-transform ${
              open ? 'rotate-180' : ''
            }`}
          />
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={lang === 'bn' ? 'ক্যালেন্ডার তারিখ নির্বাচন' : 'Calendar date picker'}
          className={`absolute top-full mt-2 ${alignClass} z-50 w-[290px] max-w-[calc(100vw-2rem)] bg-white border border-[#E5D8D9] rounded-2xl shadow-2xl p-3.5 space-y-3`}
        >
          {/* Month & Year Navigation */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="w-8 h-8 rounded-lg hover:bg-[#FDF0F1] text-[#3D2C2E] hover:text-[#8C0D18] flex items-center justify-center cursor-pointer transition-colors"
              aria-label="Previous month"
            >
              <ChevronLeft className="w-4.5 h-4.5" />
            </button>
            <div className="text-sm font-extrabold text-[#1F1214] select-none">{monthTitle}</div>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className="w-8 h-8 rounded-lg hover:bg-[#FDF0F1] text-[#3D2C2E] hover:text-[#8C0D18] flex items-center justify-center cursor-pointer transition-colors"
              aria-label="Next month"
            >
              <ChevronRight className="w-4.5 h-4.5" />
            </button>
          </div>

          {/* Weekday Labels */}
          <div className="grid grid-cols-7 gap-1 text-center">
            {weekdays.map((wd) => (
              <div
                key={wd}
                className="text-[11px] font-bold text-[#7D6669] py-1 select-none"
              >
                {wd}
              </div>
            ))}
          </div>

          {/* Calendar Day Grid */}
          <div className="grid grid-cols-7 gap-1 text-center">
            {calendarCells.map((cell) => {
              const isSelected = cell.iso === value;
              const isToday = cell.iso === todayISO;
              const dayText = lang === 'bn' ? toBnDigits(cell.day) : String(cell.day);
              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => handleSelectDate(cell.iso)}
                  className={`h-8.5 w-full rounded-lg text-xs font-bold tabular-nums flex items-center justify-center cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-[#8C0D18] text-white shadow-xs'
                      : isToday
                      ? 'border border-[#8C0D18] text-[#8C0D18] bg-[#FDF0F1]/60 hover:bg-[#FDF0F1]'
                      : cell.inMonth
                      ? 'text-[#1F1214] hover:bg-[#FDF0F1] hover:text-[#8C0D18]'
                      : 'text-[#B8A5A7] hover:bg-[#FAF5F5]'
                  }`}
                >
                  {dayText}
                </button>
              );
            })}
          </div>

          {/* Quick Actions Footer */}
          <div className="pt-2 border-t border-[#F3E9EA] flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleSelectDate(todayISO)}
                className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer border transition-colors ${
                  value === todayISO
                    ? 'bg-[#8C0D18] text-white border-[#8C0D18]'
                    : 'bg-[#FCF9F9] text-[#4B393B] border-[#E7D7D8] hover:border-[#8C0D18] hover:text-[#8C0D18]'
                }`}
              >
                {lang === 'bn' ? 'আজকে' : 'Today'}
              </button>
              <button
                type="button"
                onClick={() => handleSelectDate(yesterdayISO)}
                className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer border transition-colors ${
                  value === yesterdayISO
                    ? 'bg-[#8C0D18] text-white border-[#8C0D18]'
                    : 'bg-[#FCF9F9] text-[#4B393B] border-[#E7D7D8] hover:border-[#8C0D18] hover:text-[#8C0D18]'
                }`}
              >
                {lang === 'bn' ? 'গতকাল' : 'Yesterday'}
              </button>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="px-2 py-1 font-semibold text-[#7D6669] hover:text-[#1F1214] cursor-pointer"
            >
              {lang === 'bn' ? 'বন্ধ' : 'Close'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
