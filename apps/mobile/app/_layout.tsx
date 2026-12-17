import "../global.css";
import { useEffect, useState } from "react";
import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import * as SplashScreen from "expo-splash-screen";
import * as Notifications from "expo-notifications";
import { useFonts } from "expo-font";
import { FONT_ASSETS } from "@/lib/fonts";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { AnimatedSplash } from "@/components/AnimatedSplash";
import { GreetingScreen } from "@/components/GreetingScreen";
import { ToastProvider, useToast } from "@/components/Toast";
import { setUnauthorizedHandler } from "@/lib/api";
import {
  getExerciseRemindersEnabled,
  getPeriodRemindersEnabled,
} from "@/lib/notification-prefs";
import {
  isPeriodEndResponse,
  scheduleExerciseReminders,
  schedulePeriodReminders,
} from "@/lib/notifications";

SplashScreen.preventAutoHideAsync();

function RootNavigation() {
  const { user, isLoading, logout } = useAuth();
  const toast = useToast();
  const segments = useSegments() as string[];
  const router = useRouter();
  const [splashComplete, setSplashComplete] = useState(false);
  const [minElapsed, setMinElapsed] = useState(false);
  const [greetingDone, setGreetingDone] = useState(false);
  const lastResponse = Notifications.useLastNotificationResponse();
  const firstName = user?.name?.split(" ")[0] ?? "";
  const ready = !isLoading && minElapsed;
  const showGreeting = ready && !!user && !greetingDone;

  useEffect(() => {
    const t = setTimeout(() => setMinElapsed(true), 1500);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(async () => {
      await logout({ keepLocalData: true });
      toast.info("Sua sessão expirou. Entre novamente.");
    });
    return () => setUnauthorizedHandler(null);
  }, [logout, toast]);

  useEffect(() => {
    if (!user) return;
    getExerciseRemindersEnabled().then((on) => {
      if (on) scheduleExerciseReminders();
    });
    getPeriodRemindersEnabled().then((on) => {
      if (on) schedulePeriodReminders();
    });
  }, [user]);

  // O parâmetro muda a cada toque para a Home recarregar mesmo se já estiver aberta.
  useEffect(() => {
    if (!user || !lastResponse || !isPeriodEndResponse(lastResponse)) return;
    Notifications.clearLastNotificationResponseAsync();
    router.navigate({
      pathname: "/(app)/dashboard",
      params: { periodEndCheck: String(Date.now()) },
    });
  }, [user, lastResponse]);

  useEffect(() => {
    if (isLoading) return;

    const inAuthGroup = segments[0] === "(auth)";
    const inOnboarding = inAuthGroup && segments[1] === "onboarding";
    const inAppGroup = ["(app)", "habits", "profile"].includes(segments[0]);

    if (!user && inAppGroup) {
      router.replace("/");
    } else if (user && (inAuthGroup || segments.length === 0) && !inOnboarding) {
      router.replace("/(app)/dashboard");
    }
  }, [user, isLoading, segments]);

  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }} />
      {showGreeting && (
        <GreetingScreen name={firstName} onFinish={() => setGreetingDone(true)} />
      )}
      {!splashComplete && (
        <AnimatedSplash
          ready={ready}
          onFinish={() => setSplashComplete(true)}
        />
      )}
    </>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(FONT_ASSETS);

  // A splash nativa segue visível até aqui; se a fonte falhar, abre com a do sistema.
  if (!fontsLoaded && !fontError) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <KeyboardProvider>
          <AuthProvider>
            <ToastProvider>
              <RootNavigation />
            </ToastProvider>
          </AuthProvider>
        </KeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
