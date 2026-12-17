import { useState, useCallback, useRef } from "react";
import {
  View,
  ScrollView,
  ActivityIndicator,
} from "react-native";
import { Text, TextInput } from "@/components/ui/Text";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import {
  CalendarDays,
  Plus,
  X,
  ChevronLeft,
  ChevronRight,
  Trash2,
} from "lucide-react-native";
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  type SharedValue,
} from "react-native-reanimated";
import Swipeable, {
  type SwipeableMethods,
} from "react-native-gesture-handler/ReanimatedSwipeable";
import {
  cycleLengthStats,
  effectivePeriodLength,
  periodLengthBetween,
  phaseForCycleDay,
  DEFAULT_PERIOD_LENGTH,
  MAX_REASONABLE_PERIOD,
} from "@cycla/core";
import { apiFetch } from "@/lib/api";
import { PressableScale } from "@/components/PressableScale";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { PeriodLengthDialog } from "@/components/PeriodLengthDialog";
import { refreshPeriodReminders } from "@/lib/notifications";
import { useToast } from "@/components/Toast";

type CyclePhase = "menstrual" | "follicular" | "ovulatory" | "luteal";

type Cycle = {
  id: string;
  startDate: string;
  endDate: string | null;
  periodExtension: number;
  cycleLength: number;
};

const PHASE_COLORS: Record<CyclePhase, string> = {
  menstrual: "#FFC9D4",
  follicular: "#C7F0DB",
  ovulatory: "#FEF0B0",
  luteal: "#D4C5F9",
};

const PHASE_NAMES: Record<CyclePhase, string> = {
  menstrual: "Menstrual",
  follicular: "Folicular",
  ovulatory: "Ovulatória",
  luteal: "Lútea",
};

const DAY_NAMES = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

const ACTION_WIDTH = 88;

const MONTH_NAMES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

function getPhaseForDate(
  date: Date,
  lastPeriodDate: Date,
  cycleLength: number,
  periodLength: number,
  currentPeriodLength: number,
): CyclePhase | null {
  const msPerDay = 1000 * 60 * 60 * 24;
  // startDate vem como meia-noite UTC; setHours() usaria o fuso local e perderia um dia em UTC-3.
  const start = new Date(
    lastPeriodDate.getUTCFullYear(),
    lastPeriodDate.getUTCMonth(),
    lastPeriodDate.getUTCDate(),
  );
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  const diff = Math.floor((d.getTime() - start.getTime()) / msPerDay);
  if (diff < 0) return null;
  // O ciclo atual usa a menstruação confirmada ou esticada; os previstos usam a média ou a do perfil.
  return phaseForCycleDay(
    (diff % cycleLength) + 1,
    diff < cycleLength ? currentPeriodLength : periodLength,
    cycleLength,
  );
}

function isToday(date: Date): boolean {
  const today = new Date();
  return (
    date.getDate() === today.getDate() &&
    date.getMonth() === today.getMonth() &&
    date.getFullYear() === today.getFullYear()
  );
}

function formatDate(isoString: string) {
  return new Date(isoString).toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function formatDateInput(text: string) {
  const digits = text.replace(/\D/g, "");
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4, 8)}`;
}

function parseDate(value: string): string | null {
  const parts = value.split("/");
  if (parts.length !== 3) return null;
  const [day, month, year] = parts;
  if (!day || !month || !year || year.length !== 4) return null;
  const d = new Date(`${year}-${month}-${day}`);
  if (isNaN(d.getTime())) return null;
  return `${year}-${month}-${day}`;
}

// A lista vem do mais recente para o mais antigo: o ciclo termina quando o SEGUINTE começa.
function cycleDuration(current: Cycle, newer: Cycle | undefined): string {
  if (!newer) return "Em andamento";
  const start = new Date(current.startDate);
  const end = new Date(newer.startDate);
  const days = Math.round(
    (end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24),
  );
  return `${days} dias`;
}

// A menstruação não pode terminar no futuro nem passar do início do ciclo seguinte.
function maxPeriodLength(current: Cycle, newer: Cycle | undefined): number {
  const start = new Date(current.startDate).getTime();
  const today = new Date();
  const limit = newer
    ? (new Date(newer.startDate).getTime() - start) / 86400000
    : (Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) - start) / 86400000 + 1;
  return Math.max(1, Math.min(MAX_REASONABLE_PERIOD, Math.round(limit)));
}

function periodEndDate(startDate: string, days: number) {
  const start = new Date(startDate);
  return new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() + days - 1),
  )
    .toISOString()
    .slice(0, 10);
}

function DeleteAction({
  translation,
  onPress,
}: {
  translation: SharedValue<number>;
  onPress: () => void;
}) {
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: translation.value + ACTION_WIDTH }],
  }));

  return (
    <Animated.View style={[{ width: ACTION_WIDTH }, style]}>
      <PressableScale
        onPress={onPress}
        haptic
        className="flex-1 items-center justify-center rounded-2xl ml-2"
        style={{ backgroundColor: "#DC2626" }}
      >
        <Trash2 size={20} color="#fff" />
        <Text className="text-white text-sm font-semibold mt-1">Excluir</Text>
      </PressableScale>
    </Animated.View>
  );
}

function CycleHistoryItem({
  cycle,
  duration,
  isCurrent,
  onEdit,
  onDelete,
}: {
  cycle: Cycle;
  duration: string;
  isCurrent: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const swipeRef = useRef<SwipeableMethods>(null);
  const periodDays = cycle.endDate ? periodLengthBetween(cycle.startDate, cycle.endDate) : null;

  return (
    <Swipeable
      ref={swipeRef}
      friction={2}
      rightThreshold={40}
      overshootRight={false}
      renderRightActions={(_progress, translation) => (
        <DeleteAction
          translation={translation}
          onPress={() => {
            swipeRef.current?.close();
            onDelete();
          }}
        />
      )}
      containerStyle={{ borderRadius: 16 }}
    >
      <PressableScale
        onPress={onEdit}
        className="bg-surface-card rounded-2xl px-4 py-4 border border-border flex-row items-center justify-between"
      >
        <View className="flex-row items-center gap-3 flex-1 mr-3">
          <View className="bg-accent-light p-2 rounded-xl">
            <CalendarDays size={20} color="#7C6FCD" />
          </View>
          <View className="flex-1">
            <Text className="text-base font-semibold text-foreground">
              {formatDate(cycle.startDate)}
            </Text>
            <Text className="text-sm text-muted mt-0.5">
              {periodDays !== null
                ? `Menstruação de ${periodDays} ${periodDays === 1 ? "dia" : "dias"}`
                : "Início da menstruação"}
            </Text>
          </View>
        </View>
        <View className="items-end">
          <Text className="text-base font-semibold text-primary">
            {duration}
          </Text>
          {isCurrent && (
            <Text className="text-sm text-muted mt-0.5">Ciclo atual</Text>
          )}
        </View>
      </PressableScale>
    </Swipeable>
  );
}

function getWeekStart(d: Date): Date {
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  const monday = new Date(d);
  monday.setDate(d.getDate() + diff);
  monday.setHours(0, 0, 0, 0);
  return monday;
}

function MonthlyCalendar({
  year,
  month,
  cycles,
  periodLength,
  currentPeriodLength,
  cycleLength,
}: {
  year: number;
  month: number;
  cycles: Cycle[];
  periodLength: number;
  currentPeriodLength: number;
  cycleLength: number;
}) {
  const latest = cycles[0];
  const lastPeriodDate = latest ? new Date(latest.startDate) : null;


  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const startPadding = firstDay.getDay();

  const days: (Date | null)[] = [
    ...Array(startPadding).fill(null),
    ...Array.from(
      { length: lastDay.getDate() },
      (_, i) => new Date(year, month, i + 1),
    ),
  ];
  while (days.length % 7 !== 0) days.push(null);

  return (
    <View>
      <View style={{ flexDirection: "row", marginBottom: 4 }}>
        {DAY_NAMES.map((d) => (
          <View key={d} style={{ flex: 1, alignItems: "center" }}>
            <Text style={{ fontSize: 11, color: "#9CA3AF", fontWeight: "500" }}>
              {d}
            </Text>
          </View>
        ))}
      </View>
      {Array.from({ length: days.length / 7 }, (_, rowIdx) => (
        <View key={rowIdx} style={{ flexDirection: "row", marginBottom: 4 }}>
          {days.slice(rowIdx * 7, rowIdx * 7 + 7).map((day, colIdx) => {
            if (!day) return <View key={colIdx} style={{ flex: 1 }} />;
            const phase = lastPeriodDate
              ? getPhaseForDate(day, lastPeriodDate, cycleLength, periodLength, currentPeriodLength)
              : null;
            const today = isToday(day);
            return (
              <View
                key={colIdx}
                style={{ flex: 1, alignItems: "center", paddingVertical: 2 }}
              >
                <View
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 17,
                    backgroundColor: phase
                      ? PHASE_COLORS[phase]
                      : "transparent",
                    alignItems: "center",
                    justifyContent: "center",
                    borderWidth: today ? 2 : 0,
                    borderColor: "#7C6FCD",
                  }}
                >
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: today ? "700" : "400",
                      color: today ? "#7C6FCD" : "#111827",
                    }}
                  >
                    {day.getDate()}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

function WeeklyCalendar({
  weekStart,
  cycles,
  periodLength,
  currentPeriodLength,
  cycleLength,
}: {
  weekStart: Date;
  cycles: Cycle[];
  periodLength: number;
  currentPeriodLength: number;
  cycleLength: number;
}) {
  const latest = cycles[0];
  const lastPeriodDate = latest ? new Date(latest.startDate) : null;


  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart);
    d.setDate(weekStart.getDate() + i);
    return d;
  });

  return (
    <View style={{ flexDirection: "row", gap: 6 }}>
      {days.map((day, i) => {
        const phase = lastPeriodDate
          ? getPhaseForDate(day, lastPeriodDate, cycleLength, periodLength, currentPeriodLength)
          : null;
        const today = isToday(day);
        return (
          <View key={i} style={{ flex: 1, alignItems: "center", gap: 6 }}>
            <Text style={{ fontSize: 11, color: "#9CA3AF" }}>
              {DAY_NAMES[day.getDay()]}
            </Text>
            <View
              style={{
                width: "100%",
                paddingVertical: 12,
                borderRadius: 14,
                backgroundColor: phase ? PHASE_COLORS[phase] : "#F5F0FF",
                alignItems: "center",
                justifyContent: "center",
                borderWidth: today ? 2 : 0,
                borderColor: "#7C6FCD",
                gap: 4,
              }}
            >
              <Text
                style={{
                  fontSize: 15,
                  fontWeight: today ? "700" : "500",
                  color: today ? "#7C6FCD" : "#111827",
                }}
              >
                {day.getDate()}
              </Text>
              {phase && (
                <Text
                  style={{
                    fontSize: 8,
                    color: "#3D2B8A",
                    textAlign: "center",
                    paddingHorizontal: 2,
                  }}
                  numberOfLines={1}
                >
                  {PHASE_NAMES[phase]}
                </Text>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

export default function TrackingScreen() {
  const toast = useToast();
  const [cycles, setCycles] = useState<Cycle[]>([]);
  const [periodLength, setPeriodLength] = useState(DEFAULT_PERIOD_LENGTH);
  const [currentPeriodLength, setCurrentPeriodLength] = useState(DEFAULT_PERIOD_LENGTH);
  const [calendarCycleLength, setCalendarCycleLength] = useState(28);
  const [cycleToEdit, setCycleToEdit] = useState<{ cycle: Cycle; newer?: Cycle } | null>(null);
  const [savingPeriod, setSavingPeriod] = useState(false);
  const [cycleToDelete, setCycleToDelete] = useState<Cycle | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<"monthly" | "weekly">("monthly");
  const [currentDate, setCurrentDate] = useState(new Date());
  const [showForm, setShowForm] = useState(false);
  const [date, setDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    // Usa a duração e a menstruação que o backend calculou para a Home, para as duas telas nunca divergirem.
    const [res, statusRes] = await Promise.all([
      apiFetch("/api/cycle"),
      apiFetch("/api/cycle/status"),
    ]);
    if (res.ok) setCycles(await res.json());
    if (statusRes.ok) {
      const status = await statusRes.json();
      setCalendarCycleLength(status.cycleLength);
      setPeriodLength(status.periodLength ?? DEFAULT_PERIOD_LENGTH);
      setCurrentPeriodLength(status.currentPeriodLength ?? DEFAULT_PERIOD_LENGTH);
    }
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const [animKey, setAnimKey] = useState(0);
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      setAnimKey((k) => k + 1);
    }, []),
  );

  function navigatePrev() {
    if (view === "monthly") {
      setCurrentDate((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1));
    } else {
      const ws = getWeekStart(currentDate);
      const prev = new Date(ws);
      prev.setDate(ws.getDate() - 7);
      setCurrentDate(prev);
    }
  }

  function navigateNext() {
    if (view === "monthly") {
      setCurrentDate((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1));
    } else {
      const ws = getWeekStart(currentDate);
      const next = new Date(ws);
      next.setDate(ws.getDate() + 7);
      setCurrentDate(next);
    }
  }

  const weekStart = getWeekStart(currentDate);
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekStart.getDate() + 6);

  function headerLabel(): string {
    if (view === "monthly") {
      return `${MONTH_NAMES[currentDate.getMonth()]} ${currentDate.getFullYear()}`;
    }
    const startStr = weekStart.toLocaleDateString("pt-BR", {
      day: "numeric",
      month: "short",
    });
    const endStr = weekEnd.toLocaleDateString("pt-BR", {
      day: "numeric",
      month: "short",
    });
    return `${startStr} – ${endStr}`;
  }

  const avgCycleLength = cycleLengthStats(cycles.map((c) => c.startDate)).average;

  async function handleRegister() {
    setError("");
    const parsed = parseDate(date);

    if (!parsed) {
      setError("Informe a data no formato DD/MM/AAAA");
      return;
    }
    const entered = new Date(parsed);
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    if (entered > today) {
      setError("A data não pode ser no futuro");
      return;
    }
    setSaving(true);
    const res = await apiFetch("/api/cycle", {
      method: "POST",
      body: JSON.stringify({ startDate: parsed }),
    });
    setSaving(false);

    if (!res.ok) {
      setError("Erro ao salvar. Tente novamente.");
      return;
    }
    setDate("");
    setShowForm(false);
    load();
    refreshPeriodReminders();
  }

  async function savePeriodEnd(endDate: string | null) {
    if (!cycleToEdit) return;
    setSavingPeriod(true);
    const res = await apiFetch(`/api/cycle/${cycleToEdit.cycle.id}`, {
      method: "PATCH",
      body: JSON.stringify({ endDate }),
    });
    setSavingPeriod(false);
    setCycleToEdit(null);
    if (res.ok) {
      toast.success(
        endDate ? "Duração da menstruação atualizada." : "Voltou para a duração prevista.",
      );
      load();
      refreshPeriodReminders();
    } else {
      toast.error("Não foi possível salvar. Tente novamente.");
    }
  }

  async function handleDelete() {
    if (!cycleToDelete) return;
    setDeleting(true);
    const res = await apiFetch(`/api/cycle/${cycleToDelete.id}`, {
      method: "DELETE",
    });
    setDeleting(false);
    setCycleToDelete(null);
    if (res.ok) {
      toast.success("Ciclo excluído.");
      load();
      refreshPeriodReminders();
    } else {
      toast.error("Não foi possível excluir. Tente novamente.");
    }
  }

  if (loading) {
    return (
      <SafeAreaView edges={["top", "left", "right"]} className="flex-1 bg-surface items-center justify-center">
        <ActivityIndicator color="#7C6FCD" size="large" />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={["top", "left", "right"]} className="flex-1 bg-surface">
      <KeyboardAwareScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 24, gap: 16 }}
        bottomOffset={20}
        keyboardShouldPersistTaps="handled"
      >
        {/* Header */}
        <View className="flex-row items-center justify-between">
          <View>
            <Text className="text-title font-serif text-primary">Meu ciclo</Text>
            <Text className="text-base text-muted mt-1">Acompanhamento</Text>
          </View>
          <PressableScale
            className="bg-primary rounded-2xl px-4 py-2.5 flex-row items-center gap-2"
            onPress={() => {
              setShowForm((v) => !v);
              setError("");
              setDate("");
            }}
            haptic
          >
            {showForm ? (
              <X size={18} color="#fff" />
            ) : (
              <Plus size={18} color="#fff" />
            )}
            <Text className="text-on-primary font-semibold text-base">
              {showForm ? "Cancelar" : "Registrar"}
            </Text>
          </PressableScale>
        </View>

        {/* Registration form */}
        {showForm && (
          <View className="bg-surface-card rounded-2xl p-5 border border-border gap-4">
            <Text className="text-lg font-semibold text-foreground">
              Quando sua menstruação começou?
            </Text>
            <TextInput
              className="bg-surface border border-border rounded-xl text-foreground"
              style={{ height: 48, paddingHorizontal: 16, fontSize: 16 }}
              placeholder="DD/MM/AAAA"
              placeholderTextColor="#9CA3AF"
              value={date}
              onChangeText={(t) => setDate(formatDateInput(t))}
              keyboardType="numeric"
              maxLength={10}
            />
            {error ? (
              <Text className="text-sm text-danger">{error}</Text>
            ) : null}
            <PressableScale
              className="bg-primary rounded-2xl py-3.5 items-center"
              onPress={handleRegister}
              disabled={saving}
              haptic
            >
              {saving ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text className="text-on-primary font-semibold text-base">
                  Salvar
                </Text>
              )}
            </PressableScale>
          </View>
        )}

        {/* Calendar card */}
        <View className="bg-surface-card rounded-2xl p-5 border border-border gap-4">
          {/* View toggle */}
          <View className="flex-row bg-surface rounded-xl p-1 gap-1">
            {(["monthly", "weekly"] as const).map((v) => (
              <PressableScale
                key={v}
                style={{ flex: 1 }}
                className={`rounded-lg py-2 items-center ${view === v ? "bg-primary" : ""}`}
                onPress={() => setView(v)}
              >
                <Text
                  className="text-base font-medium"
                  style={{ color: view === v ? "#fff" : "#9CA3AF" }}
                >
                  {v === "monthly" ? "Mensal" : "Semanal"}
                </Text>
              </PressableScale>
            ))}
          </View>

          {/* Navigation */}
          <View className="flex-row items-center justify-between">
            <PressableScale onPress={navigatePrev} className="p-1">
              <ChevronLeft size={20} color="#7C6FCD" />
            </PressableScale>
            <Text className="text-base font-semibold text-foreground">
              {headerLabel()}
            </Text>
            <PressableScale onPress={navigateNext} className="p-1">
              <ChevronRight size={20} color="#7C6FCD" />
            </PressableScale>
          </View>

          {/* Grid */}
          {cycles.length === 0 ? (
            <View className="items-center py-6">
              <Text className="text-base text-muted text-center">
                Registre sua menstruação para ver as fases no calendário.
              </Text>
            </View>
          ) : view === "monthly" ? (
            <MonthlyCalendar
              year={currentDate.getFullYear()}
              month={currentDate.getMonth()}
              cycles={cycles}
              periodLength={periodLength}
              currentPeriodLength={currentPeriodLength}
              cycleLength={calendarCycleLength}
            />
          ) : (
            <WeeklyCalendar
              weekStart={weekStart}
              cycles={cycles}
              periodLength={periodLength}
              currentPeriodLength={currentPeriodLength}
              cycleLength={calendarCycleLength}
            />
          )}

          {/* Legend */}
          {cycles.length > 0 && (
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                gap: 12,
                paddingTop: 12,
                borderTopWidth: 1,
                borderTopColor: "rgba(124,111,205,0.15)",
              }}
            >
              {(Object.entries(PHASE_NAMES) as [CyclePhase, string][]).map(
                ([phase, name]) => (
                  <View
                    key={phase}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    <View
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: 5,
                        backgroundColor: PHASE_COLORS[phase],
                        borderWidth: 1,
                        borderColor: "rgba(124,111,205,0.3)",
                      }}
                    />
                    <Text style={{ fontSize: 11, color: "#9CA3AF" }}>
                      {name}
                    </Text>
                  </View>
                ),
              )}
            </View>
          )}
        </View>

        {/* Stats */}
        {cycles.length > 0 && (
          <View className="flex-row gap-3">
            <View className="flex-1 bg-surface-card rounded-2xl p-4 border border-border items-center">
              <Text className="text-2xl font-bold text-primary">{avgCycleLength ?? "—"}</Text>
              <Text className="text-sm text-muted mt-1">
                {avgCycleLength ? "Dias em média" : "Média em cálculo"}
              </Text>
            </View>
            <View className="flex-1 bg-surface-card rounded-2xl p-4 border border-border items-center">
              <Text className="text-2xl font-bold text-primary">{cycles.length}</Text>
              <Text className="text-sm text-muted mt-1">Ciclos registrados</Text>
            </View>
          </View>
        )}

        {/* History */}
        {cycles.length === 0 ? (
          <View className="items-center py-12 gap-3">
            <CalendarDays size={40} color="#A78BFA" />
            <Text className="text-lg font-semibold text-foreground">
              Nenhum ciclo registrado
            </Text>
            <Text className="text-base text-muted text-center">
              Registre o início da sua menstruação para começar o histórico.
            </Text>
          </View>
        ) : (
          <View className="gap-3">
            <View className="flex-row items-baseline justify-between">
              <Text className="text-lg font-semibold text-foreground">
                Histórico
              </Text>
              <Text className="text-sm text-muted">
                Toque para ajustar, arraste para excluir
              </Text>
            </View>
            {cycles.map((cycle, i) => (
              <Animated.View
                key={`${animKey}-${cycle.id}`}
                entering={FadeInDown.delay(Math.min(i, 6) * 50).duration(250)}
              >
                <CycleHistoryItem
                  cycle={cycle}
                  duration={cycleDuration(cycle, cycles[i - 1])}
                  isCurrent={i === 0}
                  onEdit={() => setCycleToEdit({ cycle, newer: cycles[i - 1] })}
                  onDelete={() => setCycleToDelete(cycle)}
                />
              </Animated.View>
            ))}
          </View>
        )}
      </KeyboardAwareScrollView>

      <ConfirmDialog
        visible={cycleToDelete !== null}
        destructive
        title="Excluir este ciclo?"
        message={
          cycleToDelete
            ? `O registro de ${formatDate(cycleToDelete.startDate)} sairá do histórico e deixará de ser usado no acompanhamento das suas fases.`
            : ""
        }
        confirmLabel={deleting ? "Excluindo..." : "Excluir"}
        onConfirm={handleDelete}
        onCancel={() => setCycleToDelete(null)}
      />

      <PeriodLengthDialog
        visible={cycleToEdit !== null}
        subtitle={cycleToEdit ? `Ciclo iniciado em ${formatDate(cycleToEdit.cycle.startDate)}.` : ""}
        initialDays={cycleToEdit ? effectivePeriodLength(cycleToEdit.cycle, periodLength) : periodLength}
        maxDays={cycleToEdit ? maxPeriodLength(cycleToEdit.cycle, cycleToEdit.newer) : MAX_REASONABLE_PERIOD}
        customized={
          cycleToEdit != null &&
          (cycleToEdit.cycle.endDate != null || cycleToEdit.cycle.periodExtension > 0)
        }
        saving={savingPeriod}
        onSave={(days) =>
          cycleToEdit && savePeriodEnd(periodEndDate(cycleToEdit.cycle.startDate, days))
        }
        onReset={() => savePeriodEnd(null)}
        onClose={() => setCycleToEdit(null)}
      />
    </SafeAreaView>
  );
}
