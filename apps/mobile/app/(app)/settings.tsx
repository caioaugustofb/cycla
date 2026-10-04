import { useEffect, useState, useCallback, useRef } from "react";
import {
  View,
  ScrollView,
  ActivityIndicator,
  Alert,
  Switch,
  Linking,
} from "react-native";
import { Text, TextInput } from "@/components/ui/Text";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { SafeAreaView } from "react-native-safe-area-context";
import { 
  User,
  RefreshCw, 
  Check, 
  AlertTriangle, 
  LogOut,
  Repeat,
  ChevronRight,
  UserCog,
  Info,
  Pencil,
  X,
  Bell,
 } from "lucide-react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useRouter, useFocusEffect } from "expo-router";
import { PressableScale } from "@/components/PressableScale";
import { useToast } from "@/components/Toast";
import { isHintDismissed, dismissHint } from "@/lib/hints";
import {
  getExerciseRemindersEnabled,
  setExerciseRemindersEnabled,
  getPeriodRemindersEnabled,
  setPeriodRemindersEnabled,
} from "@/lib/notification-prefs";
import {
  scheduleExerciseReminders,
  disableExerciseReminders,
  schedulePeriodReminders,
  disablePeriodReminders,
} from "@/lib/notifications";

type UserData = { name: string; email: string; cycleLength: number };

type CycleStats = {
  samples: number;
  required: number;
  average: number | null;
  min: number | null;
  max: number | null;
  estimated: number;
};

export default function SettingsScreen() {
  const { logout } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const [data, setData] = useState<UserData | null>(null);
  const [name, setName] = useState("");
  const [remindersOn, setRemindersOn] = useState(false);
  const [togglingReminders, setTogglingReminders] = useState(false);
  const [periodRemindersOn, setPeriodRemindersOn] = useState(false);
  const [togglingPeriod, setTogglingPeriod] = useState(false);
  useEffect(() => {
    getExerciseRemindersEnabled().then(setRemindersOn);
    getPeriodRemindersEnabled().then(setPeriodRemindersOn);
  }, []);

  const [cycleStats, setCycleStats] = useState<CycleStats | null>(null);
  const [cycleLength, setCycleLength] = useState("28");
  const [editingCycle, setEditingCycle] = useState(false);
  const [savingCycle, setSavingCycle] = useState(false);
  const [estimateNoteDismissed, setEstimateNoteDismissed] = useState(false);
  const [estimateNoteOpen, setEstimateNoteOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [animKey, setAnimKey] = useState(0);
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      setAnimKey((k) => k + 1);
    }, [])
  );

  const isEstimate = cycleStats?.average == null;
  const showWarning = (cycleStats?.average ?? parseInt(cycleLength, 10)) > 35;

  useEffect(() => {
    async function load() {
      const [settingsRes, statusRes] = await Promise.all([
        apiFetch("/api/settings"),
        apiFetch("/api/cycle/status"),
      ]);

      if (settingsRes.ok) {
        const user: UserData = await settingsRes.json();
        setData(user);
        setName(user.name);
        setCycleLength(String(user.cycleLength));
      }

      if (statusRes.ok) {
        const status = await statusRes.json();
        setCycleStats(status.cycleStats);
      }

      setEstimateNoteDismissed(await isHintDismissed("cycleEstimateNote"));

      setLoading(false);
    }
    load();
  }, []);

  async function handleSave() {
    if (!name.trim()) {
      toast.error("Informe seu nome.");
      return;
    }

    setSaving(true);
    const res = await apiFetch("/api/settings", {
      method: "PATCH",
      body: JSON.stringify({ name }),
    });
    if (res.ok) {
      setData((prev) => (prev ? { ...prev, name } : prev));
      setSaved(true);
      toast.success("Alterações salvas.");
      setTimeout(() => setSaved(false), 2500);
    } else {
      toast.error("Não foi possível salvar. Tente novamente.");
    }
    setSaving(false);
  }

  function cancelCycleEdit() {
    setCycleLength(String(data?.cycleLength ?? 28));
    setEditingCycle(false);
  }

  async function saveCycleLength() {
    const length = parseInt(cycleLength, 10);
    if (isNaN(length) || length < 21 || length > 45) {
      toast.error("A duração do ciclo deve ficar entre 21 e 45 dias.");
      return;
    }

    setSavingCycle(true);
    const res = await apiFetch("/api/settings", {
      method: "PATCH",
      body: JSON.stringify({ cycleLength: length }),
    });
    setSavingCycle(false);

    if (!res.ok) {
      toast.error("Não foi possível salvar. Tente novamente.");
      return;
    }
    setData((prev) => (prev ? { ...prev, cycleLength: length } : prev));
    setCycleStats((prev) => (prev ? { ...prev, estimated: length } : prev));
    setEditingCycle(false);
    toast.success("Duração atualizada.");
  }

  function reportScheduleFailure(reason: "permission" | "no-cycle" | "error") {
    if (reason === "permission") {
      Alert.alert(
        "Permissão necessária",
        "Ative as notificações para o Cycla nas configurações do seu aparelho.",
        [
          { text: "Agora não", style: "cancel" },
          { text: "Abrir configurações", onPress: () => Linking.openSettings() },
        ],
      );
    } else if (reason === "no-cycle") {
      Alert.alert(
        "Ciclo não encontrado",
        "Registre a data da sua última menstruação para receber os lembretes.",
      );
    } else {
      Alert.alert("Não foi possível ativar", "Verifique sua conexão e tente novamente.");
    }
  }

  async function handleToggleReminders(value: boolean) {
    setTogglingReminders(true);
    if (value) {
      const result = await scheduleExerciseReminders();
      if (!result.ok) {
        reportScheduleFailure(result.reason);
        setTogglingReminders(false);
        return;
      }
      setRemindersOn(true);
      await setExerciseRemindersEnabled(true);
    } else {
      await disableExerciseReminders();
      setRemindersOn(false);
      await setExerciseRemindersEnabled(false);
    }
    setTogglingReminders(false);
  }

  async function handleTogglePeriodReminders(value: boolean) {
    setTogglingPeriod(true);
    if (value) {
      const result = await schedulePeriodReminders();
      if (!result.ok) {
        reportScheduleFailure(result.reason);
        setTogglingPeriod(false);
        return;
      }
      setPeriodRemindersOn(true);
      await setPeriodRemindersEnabled(true);
    } else {
      await disablePeriodReminders();
      setPeriodRemindersOn(false);
      await setPeriodRemindersEnabled(false);
    }
    setTogglingPeriod(false);
  }

  function handleLogout() {
    Alert.alert("Sair", "Deseja sair da sua conta?", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Sair",
        style: "destructive",
        onPress: async () => {
          await logout();
          router.replace("/");
        },
      },
    ]);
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
      <KeyboardAwareScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 24, gap: 20 }} bottomOffset={20} keyboardShouldPersistTaps="handled">
        <View>
          <Text className="text-title font-serif text-primary">Configurações</Text>
          <Text className="text-base text-muted mt-1">Gerencie seu perfil e ciclo</Text>
        </View>

        <Animated.View
          key={`perfil-${animKey}`}
          entering={FadeInDown.duration(250)}
          className="bg-white rounded-2xl p-4 border border-border gap-4"
        >
          <View className="flex-row items-center gap-2">
            <User size={18} color="#7C6FCD" />
            <Text className="text-lg font-semibold text-foreground">Perfil</Text>
          </View>

          <View className="gap-1.5">
            <Text className="text-base font-medium text-foreground">Nome</Text>
            <TextInput
              className="bg-surface border border-border rounded-xl text-foreground"
              style={{ height: 48, paddingHorizontal: 16, fontSize: 16 }}
              value={name}
              onChangeText={setName}
              placeholder="Seu nome"
              placeholderTextColor="#9ca3af"
            />
          </View>

          <View className="gap-1.5">
            <Text className="text-base font-medium text-foreground">Email</Text>
            <TextInput
              className="bg-surface border border-border rounded-xl"
              value={data?.email ?? ""}
              editable={false}
              style={{ height: 48, paddingHorizontal: 16, fontSize: 16, color: "#9ca3af" }}
            />
            <Text className="text-sm text-muted">O email não pode ser alterado.</Text>
          </View>
        </Animated.View>

        <Animated.View
          key={`ciclo-${animKey}`}
          entering={FadeInDown.delay(50).duration(250)}
          className="bg-white rounded-2xl p-4 border border-border gap-4"
        >
          <View className="flex-row items-center gap-2">
            <RefreshCw size={18} color="#7C6FCD" />
            <Text className="text-lg font-semibold text-foreground">Ciclo menstrual</Text>
          </View>

          <View className="gap-1.5">
            <View className="flex-row items-center gap-2">
              <Text className="text-base font-medium text-foreground">Duração do ciclo</Text>
              {isEstimate && estimateNoteDismissed && (
                <PressableScale onPress={() => setEstimateNoteOpen((open) => !open)} hitSlop={10}>
                  <Info size={16} color="#9CA3AF" />
                </PressableScale>
              )}
            </View>

            {cycleStats?.average != null ? (
              <>
                <Text
                  className="text-2xl font-bold text-primary"
                  style={{ fontVariant: ["tabular-nums"] }}
                >
                  {cycleStats.average} dias
                </Text>
                <Text className="text-sm text-muted">
                  Média dos últimos {cycleStats.samples} ciclos
                  {cycleStats.min !== cycleStats.max
                    ? ` - entre ${cycleStats.min} e ${cycleStats.max} dias`
                    : ""}
                </Text>
              </>
            ) : (
              <>
                {editingCycle ? (
                  <View className="flex-row items-center gap-3">
                    <TextInput
                      className="bg-surface border border-border rounded-xl text-foreground w-16"
                      style={{ height: 40, paddingHorizontal: 8, fontSize: 16, textAlign: "center" }}
                      value={cycleLength}
                      onChangeText={(t) => setCycleLength(t.replace(/[^0-9]/g, ""))}
                      keyboardType="number-pad"
                      maxLength={2}
                      autoFocus
                    />
                    <Text className="text-base text-muted">dias</Text>
                    <PressableScale
                      onPress={saveCycleLength}
                      disabled={savingCycle}
                      haptic
                      className="bg-primary rounded-lg px-3 py-2 ml-auto"
                      style={{ opacity: savingCycle ? 0.6 : 1 }}
                    >
                      <Text className="text-sm font-semibold text-white">Salvar</Text>
                    </PressableScale>
                    <PressableScale onPress={cancelCycleEdit} className="px-1 py-2">
                      <Text className="text-sm font-medium text-muted">Cancelar</Text>
                    </PressableScale>
                  </View>
                ) : (
                  <View className="flex-row items-center gap-2">
                    <Text
                      className="text-2xl font-bold text-foreground"
                      style={{ fontVariant: ["tabular-nums"] }}
                    >
                      {cycleStats?.estimated ?? 28} dias
                    </Text>
                    <PressableScale onPress={() => setEditingCycle(true)} hitSlop={10}>
                      <Pencil size={16} color="#9CA3AF" />
                    </PressableScale>
                  </View>
                )}
                <View className="flex-row items-center gap-3">
                  <View className="flex-row gap-1" style={{ width: 72 }}>
                    {Array.from({ length: cycleStats?.required ?? 3 }, (_, i) => (
                      <View
                        key={i}
                        className="flex-1 rounded-full"
                        style={{
                          height: 6,
                          backgroundColor: i < (cycleStats?.samples ?? 0) ? "#7C6FCD" : "#E5E7EB",
                        }}
                      />
                    ))}
                  </View>
                  <Text className="text-sm font-semibold text-primary">
                    {cycleStats?.samples ?? 0} de {cycleStats?.required ?? 3} ciclos completos
                  </Text>
                </View>
                {(!estimateNoteDismissed || estimateNoteOpen) && (
                  <Animated.View
                    entering={FadeInDown.duration(200)}
                    className="flex-row gap-2.5 rounded-xl p-3 border border-border"
                    style={{ backgroundColor: "#F9FAFB" }}
                  >
                    <Info size={16} color="#6B7280" style={{ marginTop: 2, flexShrink: 0 }} />
                    <Text className="text-sm text-foreground-secondary flex-1">
                      Este valor é só uma estimativa. Ajuste se souber a duração do seu ciclo ou se
                      digitou errado. Depois de {cycleStats?.required ?? 3} ciclos completos, o app
                      calcula a duração real pelos seus registros e passa a usá-la no lugar dela.
                    </Text>
                    <PressableScale
                      onPress={async () => {
                        await dismissHint("cycleEstimateNote");
                        setEstimateNoteDismissed(true);
                        setEstimateNoteOpen(false);
                      }}
                      hitSlop={10}
                      className="self-start"
                    >
                      <X size={16} color="#9CA3AF" />
                    </PressableScale>
                  </Animated.View>
                )}
              </>
            )}

            {showWarning && (
              <View className="flex-row gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 mt-1">
                <AlertTriangle size={16} color="#f59e0b" style={{ marginTop: 2, flexShrink: 0 }} />
                <Text className="text-sm text-amber-800 flex-1">
                  Ciclos acima de 35 dias podem indicar{" "}
                  <Text className="font-semibold">oligomenorreia</Text> - associada a SOP,
                  hipotireoidismo ou alterações hormonais. Considere consultar um ginecologista.
                </Text>
              </View>
            )}
          </View>
        </Animated.View>

        <Animated.View
          key={`profile-${animKey}`}
          entering={FadeInDown.delay(100).duration(250)}
        >
          <PressableScale
            onPress={() => router.push("/profile")}
            className="bg-white rounded-2xl p-4 border border-border"
          >
            <View className="flex-row items-center">
              <View className="bg-accent-light rounded-xl p-2.5">
                <UserCog size={20} color="#7C6FCD" />
              </View>

              <View className="flex-1 ml-3">
                <Text className="text-lg font-semibold text-foreground">Sobre você</Text>
                <Text className="text-sm text-muted mt-0.5">
                  Menstruação, contraceptivo e lembretes
                </Text>
              </View>

              <ChevronRight size={20} color="#9CA3AF" />
            </View>
          </PressableScale>
        </Animated.View>

        <Animated.View
          key={`notif-${animKey}`}
          entering={FadeInDown.delay(150).duration(250)}
          className="bg-white rounded-2xl p-4 border border-border gap-4"
        >
          <View className="flex-row items-center gap-2">
            <Bell size={18} color="#7C6FCD" />
            <Text className="text-lg font-semibold text-foreground">Notificações</Text>
          </View>

          <View className="flex-row items-center">
            <View className="flex-1 mr-3">
              <Text className="text-base font-medium text-foreground">Lembretes de treino</Text>
              <Text className="text-sm text-muted mt-0.5">
                Mensagens que acompanham a fase do seu ciclo.
              </Text>
            </View>
            <Switch
              value={remindersOn}
              onValueChange={handleToggleReminders}
              disabled={togglingReminders}
              trackColor={{ false: "#E5E7EB", true: "#7C6FCD" }}
              thumbColor="#fff"
            />
          </View>

          <View className="h-px bg-border" />

          <View className="flex-row items-center">
            <View className="flex-1 mr-3">
              <Text className="text-base font-medium text-foreground">
                Aviso de menstruação
              </Text>
              <Text className="text-sm text-muted mt-0.5">
                Avisos alguns dias antes e na véspera da data prevista.
              </Text>
            </View>
            <Switch
              value={periodRemindersOn}
              onValueChange={handleTogglePeriodReminders}
              disabled={togglingPeriod}
              trackColor={{ false: "#E5E7EB", true: "#7C6FCD" }}
              thumbColor="#fff"
            />
          </View>
        </Animated.View>

        <Animated.View
          key={`habits-${animKey}`}
          entering={FadeInDown.delay(200).duration(250)}
        >
          <PressableScale
            onPress={() => router.push("/habits")}
            className="bg-white rounded-2xl p-4 border border-border"
          >
            <View className="flex-row items-center">
              <View className="bg-accent-light rounded-xl p-2.5">
                <Repeat size={20} color="#7C6FCD" />
              </View>

              <View className="flex-1 ml-3">
                <Text className="text-lg font-semibold text-foreground">
                  Hábitos
                </Text>
                <Text className="text-sm text-muted mt-0.5">
                  Configure hábitos para cada fase
                </Text>
              </View>

              <ChevronRight size={20} color="#9CA3AF" />
            </View>
          </PressableScale>
        </Animated.View>

        <Animated.View
          key={`save-${animKey}`}
          entering={FadeInDown.delay(250).duration(250)}
        >
          <PressableScale
            onPress={handleSave}
            disabled={saving || saved}
            haptic
            className="rounded-2xl py-4 items-center flex-row justify-center gap-2"
            style={{ backgroundColor: saved ? "#E5E7EB" : "#7C6FCD", opacity: saving ? 0.7 : 1 }}
          >
          {saved ? (
            <>
              <Check size={18} color="#9ca3af" />
              <Text className="font-semibold text-base" style={{ color: "#9ca3af" }}>
                Salvo!
              </Text>
            </>
          ) : (
            <Text className="text-white font-semibold text-base">
              {saving ? "Salvando..." : "Salvar alterações"}
            </Text>
          )}
          </PressableScale>
        </Animated.View>

        <Animated.View
          key={`sair-${animKey}`}
          entering={FadeInDown.delay(300).duration(250)}
        >
          <PressableScale
            onPress={handleLogout}
            haptic
            className="rounded-2xl py-4 items-center flex-row justify-center gap-2 border border-red-200 bg-red-50"
          >
            <LogOut size={18} color="#ef4444" />
            <Text className="text-base font-semibold text-red-500">Sair da conta</Text>
          </PressableScale>
        </Animated.View>
      </KeyboardAwareScrollView>
    </SafeAreaView>
  );
}
