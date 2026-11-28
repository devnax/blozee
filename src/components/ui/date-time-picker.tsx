'use client';

import * as React from 'react';
import { format, setHours, setMinutes, isValid, startOfDay } from 'date-fns';
import { CalendarClock, Clock, X, Check } from 'lucide-react';

import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

interface ScheduleDateTimePickerProps {
  /** ISO-ish value like "2025-06-15T10:30" or "" */
  value: string;
  onChange: (value: string) => void;
  className?: string;
}

/**
 * Shadcn-styled date + time picker for scheduling posts.
 * Displays a CalendarClock icon button when empty, or a formatted pill when set.
 */
export function ScheduleDateTimePicker({ value, onChange, className }: ScheduleDateTimePickerProps) {
  const [open, setOpen] = React.useState(false);

  const selectedDate = React.useMemo(() => {
    if (!value) return undefined;
    const d = new Date(value);
    return isValid(d) ? d : undefined;
  }, [value]);

  const currentHour24 = selectedDate ? selectedDate.getHours() : 12;
  const currentMinute = selectedDate ? selectedDate.getMinutes() : 0;
  const currentPeriod: 'AM' | 'PM' = currentHour24 >= 12 ? 'PM' : 'AM';
  const currentHour12 = (currentHour24 % 12 === 0 ? 12 : currentHour24 % 12).toString();
  const currentMinuteStr = (Math.floor(currentMinute / 5) * 5).toString().padStart(2, '0');

  const to24Hour = (hour12: number, period: 'AM' | 'PM') => {
    if (period === 'AM') return hour12 === 12 ? 0 : hour12;
    return hour12 === 12 ? 12 : hour12 + 12;
  };

  const updateDateTime = React.useCallback(
    (day: Date | undefined, hour24?: number, minute?: number) => {
      if (!day) {
        onChange('');
        return;
      }
      const h = hour24 ?? currentHour24;
      const m = minute ?? currentMinute;
      const result = setMinutes(setHours(day, h), m);
      onChange(format(result, "yyyy-MM-dd'T'HH:mm"));
    },
    [onChange, currentHour24, currentMinute]
  );

  const handleDaySelect = React.useCallback(
    (day: Date | undefined) => {
      if (day) updateDateTime(day);
    },
    [updateDateTime]
  );

  const handleHourChange = React.useCallback(
    (val: string) => {
      const base = selectedDate ?? new Date();
      const h24 = to24Hour(parseInt(val, 10), currentPeriod);
      updateDateTime(base, h24, currentMinute);
    },
    [selectedDate, currentPeriod, currentMinute, updateDateTime]
  );

  const handleMinuteChange = React.useCallback(
    (val: string) => {
      const base = selectedDate ?? new Date();
      updateDateTime(base, currentHour24, parseInt(val, 10));
    },
    [selectedDate, currentHour24, updateDateTime]
  );

  const handlePeriodChange = React.useCallback(
    (val: 'AM' | 'PM') => {
      const base = selectedDate ?? new Date();
      const h24 = to24Hour(parseInt(currentHour12, 10), val);
      updateDateTime(base, h24, currentMinute);
    },
    [selectedDate, currentHour12, currentMinute, updateDateTime]
  );

  const handleClear = React.useCallback(() => {
    onChange('');
    setOpen(false);
  }, [onChange]);

  const displayText = React.useMemo(() => {
    if (!selectedDate) return '';
    return format(selectedDate, 'MMM d, h:mm a');
  }, [selectedDate]);

  const hours12 = React.useMemo(
    () => Array.from({ length: 12 }, (_, i) => (i + 1).toString()),
    []
  );
  const minutes = React.useMemo(
    () => Array.from({ length: 12 }, (_, i) => (i * 5).toString().padStart(2, '0')),
    []
  );

  return (
    <div className={cn('flex items-center gap-1.5 shrink-0', className)}>
      <Popover open={open} onOpenChange={setOpen}>
        {value && selectedDate ? (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55] text-xs font-semibold">
            <PopoverTrigger asChild>
              <button type="button" title="Change scheduled date" className="hover:underline">
                {displayText}
              </button>
            </PopoverTrigger>
            <button
              type="button"
              onClick={handleClear}
              aria-label="Remove schedule"
              title="Remove schedule"
              className="p-0.5 rounded hover:bg-[#9a3412]/15 dark:hover:bg-[#ea8c55]/25"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        ) : (
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Schedule post"
              className="text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800"
            >
              <CalendarClock className="w-5 h-5" />
            </Button>
          </PopoverTrigger>
        )}

        <PopoverContent className="w-auto p-0 shadow-xl rounded-xl" align="end" sideOffset={8}>
          <div className="flex flex-col">
            <Calendar
              mode="single"
              selected={selectedDate}
              onSelect={handleDaySelect}
              disabled={{ before: startOfDay(new Date()) }}
              autoFocus
            />

            {/* Clean single-row time picker */}
            <div className="border-t border-border px-3 py-2.5 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-muted-foreground shrink-0 mr-0.5" />
              <Select value={currentHour12} onValueChange={handleHourChange}>
                <SelectTrigger className="w-[62px] h-8 text-xs" size="sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="max-h-56">
                  {hours12.map((h) => (
                    <SelectItem key={h} value={h} className="text-xs">
                      {h}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <span className="text-xs font-semibold text-muted-foreground">:</span>
              <Select value={currentMinuteStr} onValueChange={handleMinuteChange}>
                <SelectTrigger className="w-[62px] h-8 text-xs" size="sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="max-h-56">
                  {minutes.map((m) => (
                    <SelectItem key={m} value={m} className="text-xs">
                      {m}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={currentPeriod} onValueChange={(v) => handlePeriodChange(v as 'AM' | 'PM')}>
                <SelectTrigger className="w-[64px] h-8 text-xs" size="sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="AM" className="text-xs">AM</SelectItem>
                  <SelectItem value="PM" className="text-xs">PM</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Footer */}
            <div className="border-t border-border px-3 py-2 flex items-center justify-between">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-xs text-muted-foreground h-8 px-2.5"
                onClick={handleClear}
              >
                Clear
              </Button>
              <Button
                type="button"
                size="sm"
                className="text-xs h-8 px-3.5"
                onClick={() => setOpen(false)}
                disabled={!selectedDate}
              >
                <Check className="w-3.5 h-3.5 mr-1" />
                Done
              </Button>
            </div>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
