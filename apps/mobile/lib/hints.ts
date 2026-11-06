import AsyncStorage from "@react-native-async-storage/async-storage";

const HINT_KEYS = {
  hormonalNote: "@cycla:hormonal-note-dismissed",
  cycleEstimateNote: "@cycla:cycle-estimate-note-dismissed",
} as const;

export type Hint = keyof typeof HINT_KEYS;

export async function isHintDismissed(hint: Hint): Promise<boolean> {
  return (await AsyncStorage.getItem(HINT_KEYS[hint])) === "1";
}

export async function dismissHint(hint: Hint) {
  await AsyncStorage.setItem(HINT_KEYS[hint], "1");
}

export async function resetHint(hint: Hint) {
  await AsyncStorage.removeItem(HINT_KEYS[hint]);
}

export async function clearHints() {
  for (const key of Object.values(HINT_KEYS)) await AsyncStorage.removeItem(key);
}
