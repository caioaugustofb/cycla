import { useEffect, useState } from "react";
import { View, Modal, Pressable, useWindowDimensions } from "react-native";
import { Text } from "@/components/ui/Text";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  Easing,
} from "react-native-reanimated";
import { Droplet, Minus, Plus } from "lucide-react-native";
import { PressableScale } from "@/components/PressableScale";

type Props = {
  visible: boolean;
  subtitle: string;
  initialDays: number;
  maxDays: number;
  customized: boolean;
  saving: boolean;
  onSave: (days: number) => void;
  onReset: () => void;
  onClose: () => void;
};

export function PeriodLengthDialog({
  visible,
  subtitle,
  initialDays,
  maxDays,
  customized,
  saving,
  onSave,
  onReset,
  onClose,
}: Props) {
  const { width, height } = useWindowDimensions();
  const [days, setDays] = useState(initialDays);

  const progress = useSharedValue(0);

  useEffect(() => {
    if (visible) setDays(Math.min(initialDays, maxDays));
    progress.value = withTiming(visible ? 1 : 0, {
      duration: visible ? 200 : 140,
      easing: Easing.out(Easing.quad),
    });
  }, [visible]);

  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.value }));

  const cardStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ scale: 0.95 + progress.value * 0.05 }],
  }));

  const canDecrease = days > 1;
  const canIncrease = days < maxDays;

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={onClose}
    >
      <Animated.View
        style={[
          {
            position: "absolute",
            top: 0,
            left: 0,
            width,
            height,
            backgroundColor: "rgba(17,24,39,0.45)",
          },
          backdropStyle,
        ]}
      >
        <Pressable style={{ width, height }} onPress={onClose} />
      </Animated.View>

      <View
        pointerEvents="box-none"
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width,
          height,
          alignItems: "center",
          justifyContent: "center",
          padding: 28,
        }}
      >
        <Animated.View
          style={[
            {
              width: "100%",
              backgroundColor: "#fff",
              borderRadius: 24,
              padding: 22,
              alignItems: "center",
            },
            cardStyle,
          ]}
        >
          <View
            style={{
              width: 52,
              height: 52,
              borderRadius: 26,
              backgroundColor: "#FFE4EA",
              alignItems: "center",
              justifyContent: "center",
              marginBottom: 14,
            }}
          >
            <Droplet size={24} color="#D6456A" />
          </View>

          <Text className="text-lg font-semibold text-foreground text-center">
            Quanto durou a menstruação?
          </Text>
          <Text className="text-base text-muted text-center mt-2">{subtitle}</Text>

          <View className="flex-row items-center gap-6 mt-6">
            <PressableScale
              onPress={() => setDays((d) => d - 1)}
              disabled={!canDecrease}
              haptic
              className="bg-accent-light rounded-full items-center justify-center"
              style={{ width: 44, height: 44, opacity: canDecrease ? 1 : 0.4 }}
            >
              <Minus size={20} color="#7C6FCD" />
            </PressableScale>
            <Text
              className="text-2xl font-bold text-primary text-center"
              style={{ fontVariant: ["tabular-nums"], minWidth: 96 }}
            >
              {days} {days === 1 ? "dia" : "dias"}
            </Text>
            <PressableScale
              onPress={() => setDays((d) => d + 1)}
              disabled={!canIncrease}
              haptic
              className="bg-accent-light rounded-full items-center justify-center"
              style={{ width: 44, height: 44, opacity: canIncrease ? 1 : 0.4 }}
            >
              <Plus size={20} color="#7C6FCD" />
            </PressableScale>
          </View>

          <View className="flex-row gap-3 mt-6 w-full">
            <PressableScale
              onPress={onClose}
              className="flex-1 rounded-2xl py-3.5 items-center border border-border"
            >
              <Text className="text-base font-semibold text-muted">Cancelar</Text>
            </PressableScale>
            <PressableScale
              onPress={() => onSave(days)}
              disabled={saving}
              haptic
              className="flex-1 rounded-2xl py-3.5 items-center bg-primary"
              style={{ opacity: saving ? 0.6 : 1 }}
            >
              <Text className="text-base font-semibold text-white">
                {saving ? "Salvando…" : "Salvar"}
              </Text>
            </PressableScale>
          </View>

          {customized && (
            <PressableScale onPress={onReset} disabled={saving} className="mt-4 py-1">
              <Text className="text-sm font-medium text-muted">
                Usar a duração do perfil
              </Text>
            </PressableScale>
          )}
        </Animated.View>
      </View>
    </Modal>
  );
}
