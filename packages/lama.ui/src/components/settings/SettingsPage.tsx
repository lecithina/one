import { useEffect } from 'react';
import { ScrollArea } from '../ui/scroll-area';
import { AppHeader } from '../layout/AppHeader';
import { DarkModeSwitch } from './DarkModeSwitch';
import {
  ProfileSection,
  AISection,
  DevicesSection,
  NetworkSection,
  WhatsAppSection,
  MoltSection,
  RssSection,
  GlueSection,
  PrivacySection,
  StorageSection,
  MemorySection,
  AccountSection,
  DiagnosticsSection,
} from './sections';
import { type RecoveryBundle } from '../../utils/recovery-url';

export interface SettingsPageProps {
  onLogout?: () => void;
  onDataDeleted?: () => void;
  onNavigate?: (path: string) => void;
  /** Add space for macOS traffic lights */
  trafficLightSpace?: boolean;
  /** Menu items for navigation */
  menuItems?: Array<{
    label: string;
    onClick: () => void;
    icon?: React.ReactNode;
    active?: boolean;
  }>;
  /** Custom devices content to replace the default DevicesSection */
  devicesContent?: React.ReactNode;
  /** Custom YouTube content section */
  youtubeContent?: React.ReactNode;
  /** Callback to retrieve recovery bundle (keys + identity) */
  onGetRecoveryBundle?: () => Promise<RecoveryBundle>;
  /** App branding for recovery document */
  appBranding?: {
    appName: string;
    logoUrl: string;
    webUrl: string;
  };
}

export function SettingsPage({ onLogout, onDataDeleted, trafficLightSpace, menuItems, devicesContent, youtubeContent, onGetRecoveryBundle, appBranding }: SettingsPageProps) {
  // Scroll to section after mount when navigated from StatusBar
  useEffect(() => {
    const sectionId = sessionStorage.getItem('settings-scroll-to');
    if (!sectionId) return;
    sessionStorage.removeItem('settings-scroll-to');

    requestAnimationFrame(() => {
      const el = document.getElementById(`settings-section-${sectionId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });

  return (
    <div className="flex flex-col h-full">
      <AppHeader
        title="Settings"
        trafficLightSpace={trafficLightSpace}
        menuItems={menuItems}
        actions={<DarkModeSwitch />}
      />
      <ScrollArea className="flex-1">
        <div className="space-y-2 p-4 max-w-4xl mx-auto">
          <ProfileSection />
          <GlueSection />
          <AISection />
          {devicesContent ?? <DevicesSection />}
          <NetworkSection />
          <RssSection />
          <WhatsAppSection />
          <MoltSection />
          {youtubeContent}
          <PrivacySection />
          <StorageSection />
          <MemorySection />
          <DiagnosticsSection />
          <AccountSection onLogout={onLogout} onDataDeleted={onDataDeleted} onGetRecoveryBundle={onGetRecoveryBundle} appBranding={appBranding} />
        </div>
      </ScrollArea>
    </div>
  );
}
