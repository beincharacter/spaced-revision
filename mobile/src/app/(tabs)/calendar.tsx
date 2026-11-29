import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  isToday as isDateToday,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns';

import { ActionButton, AppScreen, Field, PageHeader, Pill, SectionHeading, Sheet, Surface, TextAction } from '@/components/ui';
import { openGoogleAuth } from '@/lib/auth';
import { syncGoogleCalendar } from '@/lib/calendar-sync';
import {
  createCustomEvent,
  deleteCustomEvent,
  getEventsInRange,
  getMaxScheduledDate,
  getProfile,
  getRevisionsInRange,
  updateCustomEvent,
} from '@/lib/revision-data';
import { useAuth } from '@/providers/auth-provider';
import { colors } from '@/theme';
import type { CustomEvent, Profile, Revision } from '@/types';

const WEEKDAY_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export default function CalendarScreen() {
  const { user, session } = useAuth();
  const [currentMonth, setCurrentMonth] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [revisions, setRevisions] = useState<Revision[]>([]);
  const [events, setEvents] = useState<CustomEvent[]>([]);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [eventSheetOpen, setEventSheetOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CustomEvent | null>(null);
  const [eventTitle, setEventTitle] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [eventNotes, setEventNotes] = useState('');
  const [savingEvent, setSavingEvent] = useState(false);
  const [deletingEventId, setDeletingEventId] = useState<string | null>(null);
  const [maxScheduledDate, setMaxScheduledDate] = useState<string | null>(null);
  const [monthPickerOpen, setMonthPickerOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState(() => new Date().getFullYear());

  useFocusEffect(useCallback(() => {
    if (!user) return;
    getMaxScheduledDate(user.id).then(setMaxScheduledDate).catch(() => undefined);
  }, [user]));

  const now = new Date();
  const accountCreatedAt = profile?.created_at ? new Date(profile.created_at) : null;
  const minMonth = startOfMonth(accountCreatedAt ?? now);
  const latestScheduled = maxScheduledDate ? new Date(`${maxScheduledDate}T12:00:00`) : null;
  const maxMonth = startOfMonth(latestScheduled && latestScheduled > now ? latestScheduled : now);

  function isMonthDisabled(year: number, monthIndex: number) {
    const monthDate = new Date(year, monthIndex, 1);
    return monthDate > maxMonth || monthDate < minMonth;
  }

  const refresh = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const rangeStart = format(startOfMonth(currentMonth), 'yyyy-MM-dd');
      const rangeEnd = format(endOfMonth(currentMonth), 'yyyy-MM-dd');
      const [nextRevisions, nextProfile, nextEvents] = await Promise.all([
        getRevisionsInRange(user.id, rangeStart, rangeEnd),
        getProfile(user.id),
        getEventsInRange(user.id, rangeStart, rangeEnd),
      ]);
      setRevisions(nextRevisions);
      setProfile(nextProfile);
      setEvents(nextEvents);
    } catch (error) {
      Alert.alert('Could not load your calendar', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setLoading(false);
    }
  }, [user, currentMonth]);

  useFocusEffect(useCallback(() => {
    void refresh();
  }, [refresh]));

  const revisionsByDate = useMemo(() => {
    const map = new Map<string, Revision[]>();
    revisions.forEach((revision) => map.set(revision.scheduled_date, [...(map.get(revision.scheduled_date) ?? []), revision]));
    return map;
  }, [revisions]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CustomEvent[]>();
    events.forEach((event) => map.set(event.event_date, [...(map.get(event.event_date) ?? []), event]));
    return map;
  }, [events]);

  const monthDays = useMemo(() => {
    const monthStart = startOfMonth(currentMonth);
    const monthEnd = endOfMonth(currentMonth);
    const gridStart = startOfWeek(monthStart, { weekStartsOn: 1 });
    const gridEnd = endOfWeek(monthEnd, { weekStartsOn: 1 });
    return eachDayOfInterval({ start: gridStart, end: gridEnd });
  }, [currentMonth]);

  const selectedRevisions = revisionsByDate.get(selectedDate) ?? [];
  const selectedEvents = eventsByDate.get(selectedDate) ?? [];

  function openAddEvent() {
    setEditingEvent(null);
    setEventTitle('');
    setEventDate(selectedDate || getTodayStr());
    setEventNotes('');
    setEventSheetOpen(true);
  }

  function goToPreviousMonth() {
    const previous = subMonths(currentMonth, 1);
    if (isMonthDisabled(previous.getFullYear(), previous.getMonth())) return;
    setCurrentMonth(previous);
  }

  function goToNextMonth() {
    const next = addMonths(currentMonth, 1);
    if (isMonthDisabled(next.getFullYear(), next.getMonth())) return;
    setCurrentMonth(next);
  }

  function selectDay(day: Date) {
    setSelectedDate(format(day, 'yyyy-MM-dd'));
  }

  function openMonthPicker() {
    setPickerYear(currentMonth.getFullYear());
    setMonthPickerOpen(true);
  }

  function pickMonth(monthIndex: number) {
    if (isMonthDisabled(pickerYear, monthIndex)) return;
    setCurrentMonth(new Date(pickerYear, monthIndex, 1));
    setMonthPickerOpen(false);
  }

  const pickerYears: number[] = [];
  for (let year = minMonth.getFullYear(); year <= maxMonth.getFullYear(); year += 1) pickerYears.push(year);

  function openEditEvent(event: CustomEvent) {
    setEditingEvent(event);
    setEventTitle(event.title);
    setEventDate(event.event_date);
    setEventNotes(event.notes ?? '');
    setEventSheetOpen(true);
  }

  function getTodayStr() {
    return format(new Date(), 'yyyy-MM-dd');
  }

  async function handleSaveEvent() {
    if (!user || !eventTitle.trim() || !eventDate) {
      Alert.alert('Complete the event details', 'Give this event a title and a date.');
      return;
    }
    setSavingEvent(true);
    try {
      if (editingEvent) {
        await updateCustomEvent(user.id, editingEvent.id, eventTitle, eventDate, eventNotes.trim() || null);
      } else {
        await createCustomEvent(user.id, eventTitle, eventDate, eventNotes.trim() || null);
      }
      setEventSheetOpen(false);
      setEditingEvent(null);
      await refresh();
    } catch (error) {
      Alert.alert('Could not save this event', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setSavingEvent(false);
    }
  }

  async function handleDeleteEvent(event: CustomEvent) {
    if (!user) return;
    setDeletingEventId(event.id);
    try {
      await deleteCustomEvent(user.id, event.id);
      await refresh();
    } catch (error) {
      Alert.alert('Could not delete this event', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setDeletingEventId(null);
    }
  }

  async function handleConnect() {
    setConnecting(true);
    try {
      const result = await openGoogleAuth('calendar-link');
      if (result === 'success') {
        await refresh();
        Alert.alert('Google connected', 'Your next revisions can now sync to Google Calendar.');
      }
    } catch (error) {
      Alert.alert('Could not connect Google Calendar', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setConnecting(false);
    }
  }

  async function handleSync() {
    if (!session?.access_token) return;
    setSyncing(true);
    try {
      const result = await syncGoogleCalendar(session.access_token);
      await refresh();
      Alert.alert('Calendar synced', result.message ?? `${result.synced ?? 0} revisions synced.`);
    } catch (error) {
      Alert.alert('Sync did not finish', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setSyncing(false);
    }
  }

  return (
    <>
    <AppScreen>
      <PageHeader
        eyebrow="Your upcoming plan"
        title="Revision calendar"
        subtitle="A clear look at the next six weeks."
        right={<ActionButton compact label="Add event" icon={<Ionicons name="add" size={17} color="#FFFFFF" />} onPress={openAddEvent} />}
      />

      <Surface style={styles.calendarCard}>
        <View style={styles.monthNav}>
          {(() => {
            const previous = subMonths(currentMonth, 1);
            const prevDisabled = isMonthDisabled(previous.getFullYear(), previous.getMonth());
            const next = addMonths(currentMonth, 1);
            const nextDisabled = isMonthDisabled(next.getFullYear(), next.getMonth());
            return (
              <>
                <Pressable accessibilityRole="button" accessibilityLabel="Previous month" hitSlop={8} disabled={prevDisabled} onPress={goToPreviousMonth}>
                  <Ionicons name="chevron-back" size={20} color={prevDisabled ? colors.faint : colors.ink} />
                </Pressable>
                <Pressable accessibilityRole="button" onPress={openMonthPicker}>
                  <Text style={styles.monthLabel}>{format(currentMonth, 'MMMM yyyy')}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Next month" hitSlop={8} disabled={nextDisabled} onPress={goToNextMonth}>
                  <Ionicons name="chevron-forward" size={20} color={nextDisabled ? colors.faint : colors.ink} />
                </Pressable>
              </>
            );
          })()}
        </View>

        <View style={styles.weekdayRow}>
          {WEEKDAY_LABELS.map((label, index) => (
            <Text key={`${label}-${index}`} style={styles.weekdayLabel}>{label}</Text>
          ))}
        </View>

        <View style={styles.monthGrid}>
          {monthDays.map((day) => {
            const dateKey = format(day, 'yyyy-MM-dd');
            const inMonth = isSameMonth(day, currentMonth);
            const isSelected = dateKey === selectedDate;
            const isToday = isDateToday(day);
            const dayRevisions = revisionsByDate.get(dateKey) ?? [];
            const dayEvents = eventsByDate.get(dateKey) ?? [];
            const hasPending = dayRevisions.some((revision) => revision.status !== 'completed');
            const hasCompleted = dayRevisions.some((revision) => revision.status === 'completed');

            return (
              <Pressable
                key={dateKey}
                accessibilityRole="button"
                accessibilityLabel={format(day, 'EEEE, MMMM d')}
                onPress={() => selectDay(day)}
                style={[styles.dayCell, isSelected && styles.dayCellSelected, isToday && !isSelected && styles.dayCellToday]}
              >
                <Text style={[styles.dayNumber, !inMonth && styles.dayNumberOutside, isSelected && styles.dayNumberSelected]}>
                  {format(day, 'd')}
                </Text>
                <View style={styles.dayDots}>
                  {hasPending ? <View style={[styles.dayDot, { backgroundColor: colors.warning }]} /> : null}
                  {hasCompleted ? <View style={[styles.dayDot, { backgroundColor: colors.success }]} /> : null}
                  {dayEvents.length ? <View style={[styles.dayDot, { backgroundColor: colors.primary }]} /> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      </Surface>

      <View>
        <SectionHeading title={format(new Date(`${selectedDate}T12:00:00`), 'EEEE, MMMM d')} />
        <Surface style={styles.dayDetailCard}>
          {selectedEvents.length === 0 && selectedRevisions.length === 0 ? (
            <Text style={styles.dayDetailEmpty}>Nothing scheduled on this day.</Text>
          ) : null}

          {selectedEvents.map((event) => {
            const isDeleting = deletingEventId === event.id;
            return (
              <Surface key={event.id} style={[styles.eventRow, isDeleting && styles.dimmedRow]}>
                <View style={styles.pinIcon}><Ionicons name="pin" size={14} color={colors.primary} /></View>
                <View style={styles.eventCopy}>
                  <Text style={styles.eventTitle} numberOfLines={1}>{event.title}</Text>
                  {event.notes ? <Text style={styles.eventSubtitle} numberOfLines={1}>{event.notes}</Text> : null}
                </View>
                <TextAction label="Edit" onPress={() => openEditEvent(event)} />
                <Pressable accessibilityRole="button" accessibilityLabel="Delete event" hitSlop={8} disabled={isDeleting} onPress={() => void handleDeleteEvent(event)}>
                  <Ionicons name="trash-outline" size={16} color={colors.danger} />
                </Pressable>
              </Surface>
            );
          })}

          {selectedRevisions.map((revision) => (
            <Surface key={revision.id} style={styles.eventRow}>
              <View style={styles.eventIcon}><Ionicons name={revision.status === 'completed' ? 'checkmark' : 'book-outline'} size={15} color={revision.status === 'completed' ? colors.success : colors.primary} /></View>
              <View style={styles.eventCopy}>
                <Text style={styles.eventTitle} numberOfLines={1}>{revision.topic?.name ?? 'Revision topic'}</Text>
                <Text style={styles.eventSubtitle} numberOfLines={1}>{revision.topic?.subject?.name ?? 'Subject'} · Review {revision.revision_number}</Text>
              </View>
              <Text style={[styles.eventStatus, revision.status === 'completed' && styles.completeStatus]}>{revision.status === 'completed' ? 'Done' : revision.google_event_id ? 'Synced' : 'Planned'}</Text>
            </Surface>
          ))}
        </Surface>
      </View>

      <Surface style={styles.syncCard}>
        <View style={styles.syncTop}>
          <View style={styles.googleIcon}><Ionicons name="logo-google" size={19} color={colors.primary} /></View>
          <View style={styles.syncCopy}>
            <Text style={styles.syncTitle}>Google Calendar</Text>
            <Text style={styles.syncBody}>{profile?.google_access_token ? 'Your account is connected.' : 'Connect once to add reminders for your revisions.'}</Text>
          </View>
          <View style={[styles.connectionDot, profile?.google_access_token ? styles.connectedDot : null]} />
        </View>
        <ActionButton
          label={profile?.google_access_token ? 'Sync upcoming revisions' : 'Connect Google Calendar'}
          onPress={() => void (profile?.google_access_token ? handleSync() : handleConnect())}
          busy={syncing || connecting}
          icon={<Ionicons name={profile?.google_access_token ? 'sync-outline' : 'link-outline'} size={16} color="#FFFFFF" />}
        />
        <Text style={styles.syncFootnote}>Sync creates events for pending reviews with a 9:00 AM reminder.</Text>
      </Surface>

      {loading ? <ActivityIndicator color={colors.primary} style={styles.loader} /> : null}
    </AppScreen>

    <Sheet visible={monthPickerOpen} title="Jump to month" onClose={() => setMonthPickerOpen(false)}>
      <View style={styles.yearRow}>
        {pickerYears.map((year) => (
          <Pill key={year} label={String(year)} selected={pickerYear === year} onPress={() => setPickerYear(year)} />
        ))}
      </View>
      <View style={styles.monthPickerGrid}>
        {MONTH_NAMES.map((name, index) => {
          const disabled = isMonthDisabled(pickerYear, index);
          const active = pickerYear === currentMonth.getFullYear() && index === currentMonth.getMonth();
          return (
            <Pressable
              key={name}
              accessibilityRole="button"
              disabled={disabled}
              onPress={() => pickMonth(index)}
              style={[styles.monthPickerCell, active && styles.monthPickerCellActive, disabled && styles.monthPickerCellDisabled]}
            >
              <Text style={[styles.monthPickerCellText, active && styles.monthPickerCellTextActive, disabled && styles.monthPickerCellTextDisabled]}>{name}</Text>
            </Pressable>
          );
        })}
      </View>
    </Sheet>

    <Sheet visible={eventSheetOpen} title={editingEvent ? 'Edit event' : 'Add an event'} onClose={() => setEventSheetOpen(false)}>
      <Field label="Title" onChangeText={setEventTitle} placeholder="e.g. Mock test" value={eventTitle} maxLength={80} returnKeyType="done" />
      <Field label="Date (YYYY-MM-DD)" onChangeText={setEventDate} placeholder={getTodayStr()} value={eventDate} maxLength={10} />
      <Field label="Notes (optional)" onChangeText={setEventNotes} placeholder="Any extra details" value={eventNotes} multiline numberOfLines={3} />
      <ActionButton label={editingEvent ? 'Save changes' : 'Add event'} onPress={() => void handleSaveEvent()} busy={savingEvent} />
    </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  headerIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: colors.primarySoft },
  syncCard: { gap: 13, padding: 15 },
  syncTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  googleIcon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: colors.primarySoft },
  syncCopy: { flex: 1 },
  syncTitle: { color: colors.ink, fontSize: 13, fontWeight: '800' },
  syncBody: { marginTop: 3, color: colors.muted, fontSize: 10, lineHeight: 15 },
  connectionDot: { width: 9, height: 9, borderRadius: 999, backgroundColor: '#E4A256' },
  connectedDot: { backgroundColor: '#38A56B' },
  syncFootnote: { color: colors.muted, fontSize: 9, lineHeight: 14 },
  loader: { paddingVertical: 20 },
  dayList: { gap: 7 },
  calendarCard: { gap: 11, padding: 14 },
  monthNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  monthLabel: { color: colors.ink, fontSize: 14, fontWeight: '800' },
  weekdayRow: { flexDirection: 'row' },
  weekdayLabel: { flex: 1, textAlign: 'center', color: colors.muted, fontSize: 10, fontWeight: '700' },
  monthGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCell: { width: `${100 / 7}%`, aspectRatio: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 12, gap: 4 },
  dayCellToday: { borderWidth: 1.5, borderColor: colors.primary },
  dayCellSelected: { backgroundColor: colors.primary },
  dayNumber: { color: colors.ink, fontSize: 12, fontWeight: '700' },
  dayNumberOutside: { color: colors.faint },
  dayNumberSelected: { color: '#FFFFFF' },
  dayDots: { flexDirection: 'row', gap: 3, height: 5 },
  dayDot: { width: 5, height: 5, borderRadius: 999 },
  dayDetailCard: { gap: 7 },
  dayDetailEmpty: { color: colors.muted, fontSize: 11, paddingVertical: 6 },
  yearRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  monthPickerGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  monthPickerCell: { width: `${100 / 3 - 2}%`, paddingVertical: 11, alignItems: 'center', borderRadius: 11, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  monthPickerCellActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  monthPickerCellDisabled: { opacity: 0.35 },
  monthPickerCellText: { color: colors.ink, fontSize: 12, fontWeight: '700' },
  monthPickerCellTextActive: { color: '#FFFFFF' },
  monthPickerCellTextDisabled: { color: colors.muted },
  eventRow: { minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 11 },
  eventIcon: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: colors.primarySoft },
  eventCopy: { flex: 1 },
  eventTitle: { color: colors.ink, fontSize: 12, fontWeight: '700' },
  eventSubtitle: { marginTop: 4, color: colors.muted, fontSize: 9 },
  eventStatus: { color: colors.primary, fontSize: 9, fontWeight: '700' },
  completeStatus: { color: colors.success },
  dimmedRow: { opacity: 0.5 },
  pinIcon: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: colors.primarySoft },
});
