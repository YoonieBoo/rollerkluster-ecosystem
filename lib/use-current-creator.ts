'use client';

import { useApp } from './app-context';
import { useUiStore } from './ui-store';
import { buildCurrentCreator } from './current-creator';

/** The signed-in creator plus their engagements, as every creator page needs them. */
export function useCurrentCreator() {
  const app = useApp();
  const { creatorAvatarUrl, creatorProfile, sessionEmail, sessionUser } = useUiStore();
  const demoCreator = app.creators.find(c => c.id === 'creator-1') ?? app.creators.find(c => c.approvalStatus === 'approved') ?? app.creators[0];
  const creator = buildCurrentCreator({ demoCreator, creatorProfile, sessionUser, sessionEmail, avatarUrl: creatorAvatarUrl });
  const creatorEngagements = creator ? app.engagements.filter(engagement => engagement.creatorId === creator.id) : [];
  return { ...app, creator, creatorEngagements };
}
