import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import { apiBaseUrl } from '@/lib/api/base-url';
import { shadows } from '@/theme/tokens';

import { useHealth } from './use-health';

const LABELS: Record<string, string> = {
  database: 'Database',
  redis: 'Cache and job queue',
  storage: 'File storage',
  worker: 'Background worker',
};

function Dot({ ok }: { ok: boolean }) {
  return <View className={`h-2.5 w-2.5 rounded-full ${ok ? 'bg-mint' : 'bg-emergency'}`} />;
}

export function SystemStatusCard() {
  const { data, error, isPending, refetch, isRefetching } = useHealth();

  return (
    <View className="gap-4 rounded-card bg-surface p-5" style={shadows.card}>
      <View className="flex-row items-center justify-between">
        <Text className="font-semibold text-[17px] text-ink">System status</Text>
        <Pressable
          onPress={() => refetch()}
          accessibilityRole="button"
          accessibilityLabel="Check again"
          accessibilityState={{ busy: isRefetching }}
          hitSlop={{ top: 4, bottom: 4 }}
          className="h-9 justify-center rounded-full bg-tile px-4 active:opacity-70"
        >
          <Text className="font-medium text-[13px] text-ink">
            {isRefetching ? 'Checking…' : 'Check again'}
          </Text>
        </Pressable>
      </View>

      {isPending ? (
        <View className="flex-row items-center gap-3 py-2">
          <ActivityIndicator />
          <Text className="font-sans text-[14px] text-muted">Contacting the API…</Text>
        </View>
      ) : error ? (
        <View className="gap-1 rounded-2xl bg-urgent-soft p-4">
          <Text className="font-semibold text-[14px] text-urgent">Can&apos;t reach the API</Text>
          <Text className="font-sans text-[13px] text-ink-soft">
            Make sure Docker is running (pnpm infra:up) and this device is on the same network.
          </Text>
          <Text className="font-sans text-[13px] text-ink-soft">{error.message}</Text>
        </View>
      ) : (
        <View className="gap-3">
          <View
            className={`self-start rounded-full px-3 py-1 ${data.status === 'ok' ? 'bg-mint-soft' : 'bg-urgent-soft'}`}
          >
            <Text
              className={`font-semibold text-[12px] ${data.status === 'ok' ? 'text-mint-deep' : 'text-urgent'}`}
            >
              {data.status === 'ok' ? 'All systems working' : 'Some systems are down'}
            </Text>
          </View>
          {Object.entries(data.checks).map(([name, check]) => (
            <View key={name} className="flex-row items-center gap-3">
              <Dot ok={check.status === 'ok'} />
              <Text className="flex-1 font-medium text-[15px] text-ink">{LABELS[name] ?? name}</Text>
              <Text className="font-sans text-[13px] text-subtle">
                {check.status === 'ok' ? `${Math.round(check.latency_ms)} ms` : check.detail}
              </Text>
            </View>
          ))}
        </View>
      )}

      <Text className="font-sans text-[12px] text-subtle">API: {apiBaseUrl}</Text>
    </View>
  );
}
