import { Brain } from 'lucide-react';
import { SettingsSection } from '../SettingsSection';
import {
  AIModelsSubsection,
  LocalModelsSubsection,
  MCPServersSubsection,
  ProposalsSubsection,
} from './ai';

export function AISection() {
  return (
    <SettingsSection
      id="ai"
      title="AI"
      description="Models, tools, and AI configuration"
      icon={<Brain className="h-4 w-4" />}
    >
      <div className="space-y-2">
        <AIModelsSubsection />
        <LocalModelsSubsection />
        <MCPServersSubsection />
        <ProposalsSubsection />
      </div>
    </SettingsSection>
  );
}
