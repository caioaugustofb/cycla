import { useState, useCallback, useRef, useEffect } from "react";
import {
  View,
  Image,
  ScrollView,
  ActivityIndicator,
} from "react-native";
import { Text } from "@/components/ui/Text";
import { SafeAreaView } from "react-native-safe-area-context";
import { CalendarDays, Zap, Timer, Check, Sparkles, Info, X, Droplet } from "lucide-react-native";
import { useRouter, useFocusEffect, useLocalSearchParams } from "expo-router";
import Animated, {
  FadeInDown,
  FadeOut,
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  Easing,
} from "react-native-reanimated";
import { apiFetch } from "@/lib/api";
import { CycleStatus, CyclePhase } from "@cycla/core";
import { PressableScale } from "@/components/PressableScale";
import { useToast } from "@/components/Toast";
import { PeriodDatePicker } from "@/components/PeriodDatePicker";
import { isHintDismissed, dismissHint } from "@/lib/hints";
import { refreshPeriodReminders } from "@/lib/notifications";

const PHASE_IMAGES: Record<CyclePhase, ReturnType<typeof require>> = {
  menstrual: require("../../assets/phases/fase-menstrual.png"),
  follicular: require("../../assets/phases/fase-folicular.png"),
  ovulatory: require("../../assets/phases/fase-ovulatoria.png"),
  luteal: require("../../assets/phases/fase-lutea.png"),
};

const PHASE_ACCENT: Record<CyclePhase, { color: string; tint: string }> = {
  menstrual: { color: "#D6456A", tint: "#FFE4EA" },
  follicular: { color: "#229268", tint: "#DFF3EA" },
  ovulatory: { color: "#A67C00", tint: "#F7EFCF" },
  luteal: { color: "#7C6FCD", tint: "#EAE3FB" },
};

const MOOD_OPTIONS = [
  { value: 1, label: "Péssimo" },
  { value: 2, label: "Ruim" },
  { value: 3, label: "Ok" },
  { value: 4, label: "Bem" },
  { value: 5, label: "Ótimo" },
];

const ENERGY_OPTIONS = [
  { value: 1, label: "Esgotada" },
  { value: 2, label: "Cansada" },
  { value: 3, label: "Estável" },
  { value: 4, label: "Disposta" },
  { value: 5, label: "Ativa" },
];

const SYMPTOM_OPTIONS = [
  "Cólica",
  "Fadiga",
  "Inchaço",
  "Dor de Cabeça",
  "Irritabilidade",
  "Humor instável",
];

type DashboardStatus = CycleStatus & {
  cycleRegularity: "regular" | "irregular" | null;
  usesHormonalContraceptive: boolean;
  currentCycleId: string;
  currentPeriodLength: number;
  askPeriodEnd: "lastDay" | "dayAfter" | null;
  canExtendPeriod: boolean;
};

type PeriodAnswer = "endsToday" | "endedYesterday" | "ongoing";

// toISOString() converteria para UTC e viraria o dia seguinte após as 21h em UTC-3.
function toLocalIsoDate(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

type DailyLog = {
  mood: number | null;
  energy: number | null;
  symptoms: string[];
};

export default function DashboardScreen() {
  const toast = useToast();
  const router = useRouter();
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
  const [status, setStatus] = useState<DashboardStatus | null>(null);
  const [log, setLog] = useState<DailyLog>({
    mood: null,
    energy: null,
    symptoms: [],
  });
  const [saved, setSaved] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [noOnboarding, setNoOnboarding] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [answeringPeriod, setAnsweringPeriod] = useState(false);
  const [hormonalNoteDismissed, setHormonalNoteDismissed] = useState(false);
  const [hormonalNoteOpen, setHormonalNoteOpen] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  // Colapso sincronizado: progress (0=fechado, 1=aberto) dirige altura E opacidade juntas.
  const collapseProgress = useSharedValue(1);
  const contentHeight = useSharedValue(0);
  const collapseStyle = useAnimatedStyle(() => {
    // Antes de medir a altura, não fixa height (auto) para o conteúdo poder ser medido.
    if (contentHeight.value === 0) {
      return { opacity: collapseProgress.value };
    }
    return {
      height: contentHeight.value * collapseProgress.value,
      opacity: collapseProgress.value,
    };
  });
  const collapseTiming = { duration: 450, easing: Easing.inOut(Easing.quad) };

  const loadData = useCallback(async () => {
    const [cycleRes, logRes] = await Promise.all([
      apiFetch("/api/cycle/status"),
      apiFetch("/api/daily-log"),
    ]);

    if (cycleRes.status === 404) {
      setNoOnboarding(true);
      setLoading(false);
      return;
    }

    if (cycleRes.ok) setStatus(await cycleRes.json());
    setHormonalNoteDismissed(await isHintDismissed("hormonalNote"));
    if (logRes.ok) {
      const data = await logRes.json();
      if (data) {
        setLog(data);
        setSaved(true);
        setCollapsed(true);
      }
    }
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData]),
  );

  const { periodEndCheck } = useLocalSearchParams<{ periodEndCheck?: string }>();
  useEffect(() => {
    if (periodEndCheck) loadData();
  }, [periodEndCheck, loadData]);

  async function saveLog() {
    setSaving(true);
    const res = await apiFetch("/api/daily-log", {
      method: "POST",
      body: JSON.stringify(log),
    });
    if (res.ok) {
      setSaved(true);
      setCollapsed(true);
      collapseProgress.value = withTiming(0, collapseTiming);
    }
    setSaving(false);
  }

  function toggleSymptom(symptom: string) {
    setSaved(false);
    setLog((prev) => ({
      ...prev,
      symptoms: prev.symptoms.includes(symptom)
        ? prev.symptoms.filter((s) => s !== symptom)
        : [...prev.symptoms, symptom],
    }));
  }

  async function submitPeriod(date: Date) {
    const res = await apiFetch("/api/cycle", {
      method: "POST",
      body: JSON.stringify({ startDate: toLocalIsoDate(date) }),
    });

    if (res.ok) {
      await loadData();
      refreshPeriodReminders();
      toast.success("Menstruação registrada.");
    } else {
      toast.error("Não foi possível registrar. Tente novamente.");
    }
  }

  function registerPeriod() {
    setPickerOpen(true);
  }

  async function answerPeriodEnd(answer: PeriodAnswer) {
    if (!status) return;
    const today = new Date();
    const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);

    // "Ainda estou" estica até amanhã ser o último dia previsto, mesmo se o fim previsto já passou.
    setAnsweringPeriod(true);
    const res = await apiFetch(`/api/cycle/${status.currentCycleId}`, {
      method: "PATCH",
      body: JSON.stringify(
        answer === "ongoing"
          ? { extendPeriod: status.currentDay + 1 - status.currentPeriodLength }
          : { endDate: toLocalIsoDate(answer === "endsToday" ? today : yesterday) },
      ),
    });
    setAnsweringPeriod(false);

    if (!res.ok) {
      toast.error("Não foi possível salvar. Tente novamente.");
      return;
    }
    const days = answer === "endsToday" ? status.currentDay : status.currentDay - 1;
    toast.success(
      answer === "ongoing"
        ? "Combinado, pergunto de novo amanhã."
        : `Menstruação de ${days} ${days === 1 ? "dia" : "dias"} anotada.`,
    );
    await loadData();
    refreshPeriodReminders();
  }

  if (loading) {
    return (
      <SafeAreaView edges={["top", "left", "right"]} className="flex-1 bg-surface items-center justify-center">
        <ActivityIndicator color="#7C6FCD" size="large" />
      </SafeAreaView>
    );
  }

  if (noOnboarding) {
    return (
      <SafeAreaView edges={["top", "left", "right"]} className="flex-1 bg-surface items-center justify-center px-6">
        <View className="bg-accent-light p-5 rounded-3xl mb-5">
          <Sparkles size={36} color="#7C6FCD" />
        </View>
        <Text className="text-xl font-serif text-primary text-center mb-2">
          Configure seu ciclo
        </Text>
        <Text className="text-base text-muted text-center mb-6">
          Precisamos de algumas informações para calcular sua fase atual e
          personalizar o app para você.
        </Text>
        <PressableScale
          className="bg-primary rounded-2xl py-4 px-8 items-center w-full"
          onPress={() => router.push("/(auth)/onboarding")}
          haptic
        >
          <Text className="text-white font-semibold text-base">
            Configurar agora
          </Text>
        </PressableScale>
      </SafeAreaView>
    );
  }

  const activePhase: CyclePhase = status?.phase ?? "menstrual";
  const accent = PHASE_ACCENT[activePhase];
  const phaseImage = PHASE_IMAGES[activePhase];

  const nextPeriod = status
    ? new Date(status.nextPeriodDate).toLocaleDateString("pt-BR", {
        day: "numeric",
        month: "long",
      })
    : "";

  const hasSelection =
    log.mood !== null || log.energy !== null || log.symptoms.length > 0;

  // O botão em destaque é a resposta que confirma a previsão.
  const expectedPeriodAnswer: PeriodAnswer =
    status?.askPeriodEnd === "dayAfter" ? "endedYesterday" : "endsToday";
  const periodEndOptions: { answer: PeriodAnswer; label: string }[] = [
    ...(status && status.currentDay > 1
      ? [{ answer: "endedYesterday" as const, label: "Já terminou" }]
      : []),
    { answer: "endsToday", label: "Termina hoje" },
    { answer: "ongoing", label: "Ainda estou" },
  ];

  return (
    <SafeAreaView edges={["top", "left", "right"]} className="flex-1 bg-surface">
      <ScrollView
        ref={scrollRef}
        className="flex-1"
        contentContainerStyle={{ padding: 24, gap: 16 }}
      >
        <Text className="text-title font-serif text-foreground">Seu ciclo hoje</Text>

        {status && !status.isLate && (
          <Animated.View
            key={`phase-${animKey}`}
            entering={FadeInDown.duration(250)}
            className="bg-white rounded-2xl p-5 gap-3 border border-border"
          >
            <View className="flex-row items-center justify-between">
              <Image
                source={phaseImage}
                style={{ width: 88, height: 88 }}
                resizeMode="contain"
              />
              <View
                className="px-3 py-1 rounded-full"
                style={{ backgroundColor: accent.tint }}
              >
                <Text
                  className="text-sm font-medium"
                  style={{ color: accent.color }}
                >
                  Dia {status.currentDay} do ciclo
                </Text>
              </View>
            </View>
            <View>
              <View className="flex-row items-center gap-2">
                <Text
                  className="text-2xl font-serif"
                  style={{ color: accent.color }}
                >
                  Fase {status.phaseInfo.name}
                </Text>
                {status.usesHormonalContraceptive && hormonalNoteDismissed && (
                  <PressableScale
                    onPress={() => setHormonalNoteOpen((open) => !open)}
                    hitSlop={10}
                  >
                    <Info size={18} color="#9CA3AF" />
                  </PressableScale>
                )}
              </View>
              <Text className="text-base text-foreground-secondary mt-1">
                {status.phaseInfo.description}
              </Text>
            </View>
            {status.usesHormonalContraceptive && (!hormonalNoteDismissed || hormonalNoteOpen) && (
              <Animated.View
                entering={FadeInDown.duration(200)}
                className="flex-row gap-2.5 rounded-xl p-3 border border-border"
                style={{ backgroundColor: "#F9FAFB" }}
              >
                <Info size={16} color="#6B7280" style={{ marginTop: 2, flexShrink: 0 }} />
                <View className="flex-1 gap-0.5">
                  <Text className="text-sm font-medium text-foreground">Sobre o seu método</Text>
                  <Text className="text-sm text-foreground-secondary">
                    Com anticoncepcional hormonal, seu corpo não passa pelas fases naturais da
                    mesma forma. Use as fases como referência, não como regra.
                  </Text>
                </View>
                <PressableScale
                  onPress={async () => {
                    await dismissHint("hormonalNote");
                    setHormonalNoteDismissed(true);
                    setHormonalNoteOpen(false);
                  }}
                  hitSlop={10}
                  className="self-start"
                >
                  <X size={16} color="#9CA3AF" />
                </PressableScale>
              </Animated.View>
            )}
            <View className="flex-row gap-3 mt-1">
              <View
                className="rounded-xl px-3 py-2 flex-row items-center gap-2"
                style={{ backgroundColor: accent.tint }}
              >
                <Zap size={16} color={accent.color} />
                <View>
                  <Text className="text-sm" style={{ color: accent.color }}>
                    Energia
                  </Text>
                  <Text className="text-base font-semibold text-foreground">
                    {status.phaseInfo.energy}
                  </Text>
                </View>
              </View>
              <View
                className="rounded-xl px-3 py-2 flex-row items-center gap-2"
                style={{ backgroundColor: accent.tint }}
              >
                <Timer size={16} color={accent.color} />
                <View>
                  <Text className="text-sm" style={{ color: accent.color }}>
                    Dias restantes
                  </Text>
                  <Text className="text-base font-semibold text-foreground">
                    {status.daysLeftInPhase === 0
                      ? "Último dia"
                      : `${status.daysLeftInPhase} ${status.daysLeftInPhase === 1 ? "dia" : "dias"}`}
                  </Text>
                </View>
              </View>
            </View>
            {status.canExtendPeriod && (
              <PressableScale
                onPress={() => answerPeriodEnd("ongoing")}
                disabled={answeringPeriod}
                hitSlop={10}
                className="self-start"
              >
                <Text className="text-sm text-muted underline">Ainda estou menstruada</Text>
              </PressableScale>
            )}
          </Animated.View>
        )}

        {status?.askPeriodEnd && (
          <Animated.View
            key={`period-end-${animKey}`}
            entering={FadeInDown.delay(50).duration(250)}
            exiting={FadeOut.duration(150)}
            className="bg-white rounded-2xl p-4 gap-3 border border-border"
          >
            <View className="flex-row items-center gap-3">
              <View
                className="rounded-xl p-2"
                style={{ backgroundColor: PHASE_ACCENT.menstrual.tint }}
              >
                <Droplet size={20} color={PHASE_ACCENT.menstrual.color} />
              </View>
              <View className="flex-1">
                <Text className="text-base font-semibold text-foreground">
                  {status.askPeriodEnd === "dayAfter"
                    ? "Sua menstruação já acabou?"
                    : "Ainda está menstruada?"}
                </Text>
                <Text className="text-sm text-muted mt-0.5">
                  {status.askPeriodEnd === "dayAfter"
                    ? `Pela previsão, ela terminou ontem, no ${status.currentPeriodLength}º dia.`
                    : `Hoje é o ${status.currentDay}º dia da sua menstruação.`}
                </Text>
              </View>
            </View>
            <View className="gap-2">
              {periodEndOptions.map(({ answer, label }) => {
                const expected = answer === expectedPeriodAnswer;
                return (
                  <PressableScale
                    key={answer}
                    onPress={() => answerPeriodEnd(answer)}
                    disabled={answeringPeriod}
                    haptic={expected}
                    className={`rounded-2xl py-3 items-center ${expected ? "bg-primary" : "border border-border"}`}
                  >
                    <Text
                      className={`text-base font-semibold ${expected ? "text-white" : "text-primary"}`}
                    >
                      {label}
                    </Text>
                  </PressableScale>
                );
              })}
            </View>
          </Animated.View>
        )}

        {status?.isLate && (
          <Animated.View
            key={`late-${animKey}`}
            entering={FadeInDown.duration(250)}
            className="bg-white rounded-2xl p-5 gap-3 border"
            style={{ borderColor: "#F0C36D" }}
          >
            <View className="flex-row items-center justify-between">
              <View
                className="rounded-2xl p-3"
                style={{ backgroundColor: "#FDF3DF"}}
              >
                <CalendarDays size={26} color="#B4801A" />
              </View>
              <View
                className="px-3 py-1 rounded-full"
                style={{ backgroundColor: "#FDF3DF" }}
              >
                <Text className="text-sm font-medium" style={{ color: "#B4801A" }}>
                  Dia {status.currentDay} do ciclo
                </Text>
              </View>
            </View>

            <View>
              <Text className="text-2xl font-serif" style={{ color: "#B4801A" }}>
                {status.daysLate === 0
                  ? "Menstruação esperada hoje"
                  : status.cycleRegularity === "irregular"
                    ? `${status.daysLate} ${status.daysLate === 1 ? "dia" : "dias"} após a previsão`
                    : `Atrasada há ${status.daysLate} ${status.daysLate === 1 ? "dia" : "dias"}`}
              </Text>
              <Text className="text-base text-foreground-secondary mt-1">
                {status.cycleRegularity === "irregular"
                  ? "Como seu ciclo costuma ser irregular, alguns dias de diferença podem ser normais para você. Quando a menstruação começar, registre aqui."
                  : "Variações no ciclo são comuns. Assim que sua menstruação começar, registre para o app voltar a acompanhar suas fases."}
              </Text>
            </View>

            <PressableScale
              onPress={registerPeriod}
              haptic
              className="rounded-2xl py-3.5 items-center mt-1"
              style={{ backgroundColor: "#B4801A" }}
            >
              <Text className="text-white font-semibold text-base">
                Registrar menstruação
              </Text>
            </PressableScale>
          </Animated.View>
        )}

        <Animated.View
          key={`next-${animKey}`}
          entering={FadeInDown.delay(50).duration(250)}
          className="bg-white rounded-2xl px-4 py-4 flex-row items-center justify-between border border-border"
        >
          <View>
            <Text className="text-sm text-muted">Próxima menstruação</Text>
            <Text className="text-base font-semibold text-foreground">
              {nextPeriod}
            </Text>
          </View>
          <CalendarDays size={20} color="#7C6FCD" />
        </Animated.View>

        <Animated.View
          key={`reg-${animKey}`}
          entering={FadeInDown.delay(100).duration(250)}
        >
          <PressableScale
            className="bg-surface-card rounded-2xl px-4 py-4 flex-row items-center justify-between border border-border"
            onPress={registerPeriod}
            haptic
          >
            <View>
              <Text className="text-sm text-muted">Menstruação chegou?</Text>
              <Text className="text-base font-semibold text-foreground">
                Registrar novo ciclo
              </Text>
            </View>
            <View className="bg-accent-light p-2 rounded-xl">
              <CalendarDays size={20} color="#7C6FCD" />
            </View>
          </PressableScale>
        </Animated.View>

        <Animated.View
          key={`mood-${animKey}`}
          entering={FadeInDown.delay(150).duration(250)}
          className="bg-white rounded-2xl p-5 border border-border"
        >
          <View className="flex-row items-center justify-between">
            <Text className="text-lg font-semibold text-foreground">
              Como você está hoje?
            </Text>
            {saved && (
              <View className="flex-row items-center gap-1">
                <Check size={16} color="#7C6FCD" />
                <Text className="text-base text-primary">Salvo</Text>
              </View>
            )}
          </View>

          <Animated.View style={[collapseStyle, { overflow: "hidden" }]}>
            <View
              onLayout={(e) => {
                const h = e.nativeEvent.layout.height;
                if (h > 0 && contentHeight.value !== h) {
                  contentHeight.value = h;
                  // Se o card deve iniciar colapsado, colapsa após medir (sem animar).
                  if (collapsed && collapseProgress.value === 1) {
                    collapseProgress.value = 0;
                  }
                }
              }}
            >
              <View className="gap-5 pt-5">
                <View className="gap-2">
                  <Text className="text-base font-medium text-foreground">
                    Humor
                  </Text>
                  <View className="flex-row gap-2">
                    {MOOD_OPTIONS.map((opt) => (
                      <PressableScale
                        key={opt.value}
                        onPress={() => {
                          setLog((prev) => ({
                            ...prev,
                            mood: prev.mood === opt.value ? null : opt.value,
                          }));
                          setSaved(false);
                        }}
                        className="flex-1 py-2 rounded-xl items-center border"
                        style={{
                          backgroundColor:
                            log.mood === opt.value ? "#7C6FCD" : "#F5F0FF",
                          borderColor:
                            log.mood === opt.value
                              ? "#7C6FCD"
                              : "rgba(124,111,205,0.15)",
                        }}
                      >
                        <Text
                          className="text-sm font-medium"
                          style={{
                            color: log.mood === opt.value ? "#fff" : "#9ca3af",
                          }}
                        >
                          {opt.label}
                        </Text>
                      </PressableScale>
                    ))}
                  </View>
                </View>

                <View className="gap-2">
                  <Text className="text-base font-medium text-foreground">
                    Energia
                  </Text>
                  <View className="flex-row gap-2">
                    {ENERGY_OPTIONS.map((opt) => (
                      <PressableScale
                        key={opt.value}
                        onPress={() => {
                          setLog((prev) => ({
                            ...prev,
                            energy:
                              prev.energy === opt.value ? null : opt.value,
                          }));
                          setSaved(false);
                        }}
                        className="flex-1 py-2 rounded-xl items-center border"
                        style={{
                          backgroundColor:
                            log.energy === opt.value ? "#7C6FCD" : "#F5F0FF",
                          borderColor:
                            log.energy === opt.value
                              ? "#7C6FCD"
                              : "rgba(124,111,205,0.15)",
                        }}
                      >
                        <Text
                          className="text-sm font-medium"
                          style={{
                            color:
                              log.energy === opt.value ? "#fff" : "#9ca3af",
                          }}
                        >
                          {opt.label}
                        </Text>
                      </PressableScale>
                    ))}
                  </View>
                </View>

                <View className="gap-2">
                  <Text className="text-base font-medium text-foreground">
                    Sintomas
                  </Text>
                  <View className="flex-row flex-wrap gap-2">
                    {SYMPTOM_OPTIONS.map((symptom) => (
                      <PressableScale
                        key={symptom}
                        onPress={() => toggleSymptom(symptom)}
                        className="px-3 py-1.5 rounded-full border"
                        style={{
                          backgroundColor: log.symptoms.includes(symptom)
                            ? "#7C6FCD"
                            : "#F5F0FF",
                          borderColor: log.symptoms.includes(symptom)
                            ? "#7C6FCD"
                            : "rgba(124,111,205,0.15)",
                        }}
                      >
                        <Text
                          className="text-sm font-medium"
                          style={{
                            color: log.symptoms.includes(symptom)
                              ? "#fff"
                              : "#9ca3af",
                          }}
                        >
                          {symptom}
                        </Text>
                      </PressableScale>
                    ))}
                  </View>
                </View>
              </View>
            </View>
          </Animated.View>

          <View className="mt-5">
            {collapsed ? (
              <PressableScale
                onPress={() => {
                  setCollapsed(false);
                  collapseProgress.value = withTiming(1, collapseTiming);
                  setTimeout(
                    () => scrollRef.current?.scrollToEnd({ animated: true }),
                    450,
                  );
                }}
                haptic
                className="rounded-2xl py-3.5 items-center border border-border"
              >
                <Text className="font-semibold text-base text-primary">
                  Editar
                </Text>
              </PressableScale>
            ) : (
              <PressableScale
                onPress={saveLog}
                disabled={saving || !hasSelection}
                haptic
                className="rounded-2xl py-3.5 items-center"
                style={{
                  backgroundColor:
                    saving || !hasSelection ? "#E5E7EB" : "#7C6FCD",
                }}
              >
                <Text
                  className="font-semibold text-base"
                  style={{
                    color: saving || !hasSelection ? "#9ca3af" : "#fff",
                  }}
                >
                  {saving ? "Salvando..." : "Salvar registro"}
                </Text>
              </PressableScale>
            )}
          </View>
        </Animated.View>
      </ScrollView>

      <PeriodDatePicker
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onConfirm={(date) => {
          setPickerOpen(false);
          submitPeriod(date);
        }}
      />
    </SafeAreaView>
  );
}
