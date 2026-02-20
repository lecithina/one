import { Cpu } from 'lucide-react';
import { SettingsSection } from '../../SettingsSection';
import { LocalModelsSection } from '../../LocalModelsSection';

export function LocalModelsSubsection() {
  return (
    <SettingsSection
      id="local-models"
      title="Local Models"
      description="On-device TTS, speech recognition, embeddings"
      icon={<Cpu className="h-4 w-4" />}
      level={1}
    >
      <LocalModelsSection />
    </SettingsSection>
  );
}
