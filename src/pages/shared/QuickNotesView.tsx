import React from 'react';
import { useApp } from '../../contexts/AppContext';
import { SectionHeader } from '../../components/ui/Primitives';
import { QuickNotesWidget } from '../../components/ui/QuickNotesWidget';
import { LiquidReveal } from '../../components/ui/LiquidBento';

export function QuickNotesView() {
  const { currentUser } = useApp();

  return (
    <div className="space-y-6 max-w-5xl">
      <SectionHeader
        title="Quick Notes"
        description="Manage prioritized daily reminders and color-tagged notes saved privately on this device."
      />

      <LiquidReveal delay={0.04}>
        <QuickNotesWidget userId={currentUser?.uid} showSummaryTiles />
      </LiquidReveal>
    </div>
  );
}
