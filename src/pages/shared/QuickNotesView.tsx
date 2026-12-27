import React from 'react';
import { useApp } from '../../contexts/AppContext';
import { SectionHeader } from '../../components/ui/Primitives';
import { QuickNotesWidget } from '../../components/ui/QuickNotesWidget';
import { LiquidReveal } from '../../components/ui/LiquidBento';

export function QuickNotesView() {
  const { currentUser } = useApp();

  return (
    <div className="space-y-6 max-w-4xl">
      <SectionHeader
        title="Quick Notes"
        description="Your private daily task reminders and auto-saving scratchpad stored on this device."
      />

      <LiquidReveal delay={0.04}>
        <QuickNotesWidget userId={currentUser?.uid} />
      </LiquidReveal>
    </div>
  );
}
