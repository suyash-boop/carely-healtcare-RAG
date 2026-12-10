import { View } from 'react-native';

import { LoadingScreen } from '@/components/layout/loading-screen';
import { Button } from '@/components/ui/button';
import { MeshBackground } from '@/components/ui/mesh-background';
import { useSession } from '@/features/auth/session-store';
import { HomeScreen } from '@/features/home/home-screen';
import { usePatientHome } from '@/features/visits/api';
import { EmptyNote } from '@/features/visits/components';

export default function PatientHome() {
  const isPatient = useSession((s) => s.user?.role === 'patient');
  const home = usePatientHome(isPatient);

  if (home.isError) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 24 }}>
        <MeshBackground />
        <EmptyNote
          title="Couldn't load your home screen"
          body={home.error.message}
          action={<Button title="Try again" variant="secondary" size="md" onPress={() => void home.refetch()} />}
        />
      </View>
    );
  }
  if (!home.data) return <LoadingScreen />;
  return <HomeScreen home={home.data} refreshing={home.isRefetching} onRefresh={() => void home.refetch()} />;
}
