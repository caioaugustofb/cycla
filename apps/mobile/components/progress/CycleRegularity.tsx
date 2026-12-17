import { View } from "react-native";
import { Text } from "@/components/ui/Text";
import { ChartNoAxesColumn } from "lucide-react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import type { RegularityStats } from "@cycla/core";

export type Regularity = RegularityStats & {
  registered: number;
  required: number;
  regularVariation: number;
  informedPeriodLength: number | null;
};

const CHART_HEIGHT = 112;
const BAR_WIDTH = 20;
const PERIOD_COLOR = "#FFC9D4";

function formatShortDate(isoString: string) {
  return new Date(isoString).toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "UTC",
  });
}

function StatTile({
  label,
  days,
  detail,
  estimate = false,
}: {
  label: string;
  days: number | null;
  detail: string;
  estimate?: boolean;
}) {
  return (
    <View className="flex-1 bg-surface rounded-xl p-3 gap-0.5">
      <Text className="text-sm text-muted">{label}</Text>
      <Text
        className={`text-2xl font-bold ${estimate ? "text-foreground" : "text-primary"}`}
        style={{ fontVariant: ["tabular-nums"] }}
      >
        {days ?? "—"}
        {days !== null && (
          <Text className="text-sm font-normal text-muted">
            {days === 1 ? " dia" : " dias"}
          </Text>
        )}
      </Text>
      <Text className="text-sm text-muted">{detail}</Text>
    </View>
  );
}

function SampleProgress({ samples, required }: { samples: number; required: number }) {
  return (
    <View className="flex-row items-center gap-3">
      <View className="flex-row gap-1" style={{ width: 72 }}>
        {Array.from({ length: required }, (_, i) => (
          <View
            key={i}
            className="flex-1 rounded-full"
            style={{ height: 6, backgroundColor: i < samples ? "#7C6FCD" : "#E5E7EB" }}
          />
        ))}
      </View>
      <Text className="text-sm font-semibold text-primary">
        {samples} de {required} ciclos completos
      </Text>
    </View>
  );
}

function CycleBars({
  cycles,
  average,
}: {
  cycles: Regularity["cycles"];
  average: number | null;
}) {
  // A API manda do mais recente para o mais antigo; no gráfico o tempo corre da esquerda para a direita.
  const ordered = [...cycles].reverse();
  const scaleMax = Math.max(...ordered.map((c) => c.length));
  const toHeight = (days: number) => (days / scaleMax) * CHART_HEIGHT;
  const hasPeriod = ordered.some((c) => c.periodLength !== null);

  return (
    <View className="gap-2">
      <View style={{ height: CHART_HEIGHT + 28, justifyContent: "flex-end" }}>
        {average !== null && (
          <View
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: toHeight(average),
              borderTopWidth: 1,
              borderStyle: "dashed",
              borderColor: "#9CA3AF",
            }}
          />
        )}
        <View className="flex-row items-end">
          {ordered.map((cycle, i) => (
            <Animated.View
              key={cycle.startDate}
              entering={FadeIn.delay(i * 50).duration(200)}
              style={{ flex: 1, alignItems: "center", gap: 4 }}
            >
              <Text
                className="text-sm font-semibold text-foreground-secondary"
                style={{ fontVariant: ["tabular-nums"] }}
              >
                {cycle.length}
              </Text>
              <View style={{ width: BAR_WIDTH, height: toHeight(cycle.length), gap: 2 }}>
                <View
                  style={{
                    flex: 1,
                    backgroundColor: "#7C6FCD",
                    borderTopLeftRadius: 4,
                    borderTopRightRadius: 4,
                  }}
                />
                {cycle.periodLength !== null && (
                  <View
                    style={{
                      height: toHeight(cycle.periodLength),
                      backgroundColor: PERIOD_COLOR,
                    }}
                  />
                )}
              </View>
            </Animated.View>
          ))}
        </View>
      </View>

      <View className="flex-row border-t border-border pt-1.5">
        {ordered.map((cycle) => (
          <View key={cycle.startDate} style={{ flex: 1, alignItems: "center" }}>
            <Text className="text-sm text-muted" style={{ fontVariant: ["tabular-nums"] }}>
              {formatShortDate(cycle.startDate)}
            </Text>
          </View>
        ))}
      </View>

      <View className="flex-row flex-wrap gap-3">
        <View className="flex-row items-center gap-1.5">
          <View className="rounded-sm" style={{ width: 10, height: 10, backgroundColor: "#7C6FCD" }} />
          <Text className="text-sm text-muted">Duração do ciclo</Text>
        </View>
        {hasPeriod && (
          <View className="flex-row items-center gap-1.5">
            <View className="rounded-sm" style={{ width: 10, height: 10, backgroundColor: PERIOD_COLOR }} />
            <Text className="text-sm text-muted">Menstruação</Text>
          </View>
        )}
        {average !== null && (
          <View className="flex-row items-center gap-1.5">
            <View style={{ width: 12, borderTopWidth: 1, borderStyle: "dashed", borderColor: "#9CA3AF" }} />
            <Text className="text-sm text-muted">Média</Text>
          </View>
        )}
      </View>
    </View>
  );
}

export function CycleRegularity({ regularity }: { regularity: Regularity }) {
  const { cycles, cycleLength, periodLength, variation, required } = regularity;
  const hasAverage = cycleLength.average !== null;

  const periodValue = periodLength.average ?? regularity.informedPeriodLength;
  const periodDetail =
    periodLength.average !== null
      ? `Média de ${periodLength.samples} registros`
      : regularity.informedPeriodLength !== null
        ? "Informada no perfil"
        : "Não informada";

  return (
    <View className="bg-white rounded-2xl p-4 border border-border gap-4">
      <View className="flex-row items-center gap-1.5">
        <ChartNoAxesColumn size={16} color="#9ca3af" />
        <Text className="text-lg font-semibold text-foreground">Regularidade</Text>
        {cycles.length > 0 && (
          <Text className="text-sm text-muted ml-auto">
            {cycles.length === 1 ? "Último ciclo" : `Últimos ${cycles.length} ciclos`}
          </Text>
        )}
      </View>

      {regularity.registered === 0 ? (
        <Text className="text-base text-muted">
          Registre o início da sua menstruação na aba Ciclo para acompanhar a regularidade.
        </Text>
      ) : (
        <>
          {hasAverage ? (
            <View className="flex-row gap-2">
              <StatTile
                label="Ciclo"
                days={cycleLength.average}
                detail={
                  cycleLength.min !== cycleLength.max
                    ? `${cycleLength.min} a ${cycleLength.max} dias`
                    : "Sempre igual"
                }
              />
              <StatTile
                label="Menstruação"
                days={periodValue}
                detail={periodDetail}
                estimate={periodLength.average === null}
              />
              <StatTile
                label="Variação"
                days={variation}
                detail={
                  variation !== null && variation <= regularity.regularVariation
                    ? "Regular"
                    : `Acima de ${regularity.regularVariation} dias`
                }
              />
            </View>
          ) : (
            <View className="gap-2">
              <SampleProgress samples={cycleLength.samples} required={required} />
              <Text className="text-base text-muted">
                A média e a variação aparecem depois de {required} ciclos completos. Um ciclo
                se completa quando a menstruação seguinte começa.
              </Text>
            </View>
          )}

          {cycles.length > 0 && (
            <CycleBars cycles={cycles} average={cycleLength.average} />
          )}
        </>
      )}
    </View>
  );
}
