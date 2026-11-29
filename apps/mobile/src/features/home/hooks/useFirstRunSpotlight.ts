import { useIntroStore } from '@/shared/account/useIntroStore';

export const useFirstRunSpotlight = () => {
  const dismissed = useIntroStore((state) => state.firstRunGuideDismissed);
  const dismiss = useIntroStore((state) => state.dismissFirstRunGuide);
  const userIntention = useIntroStore((state) => state.userIntention);

  return { visible: !dismissed, userIntention: userIntention ?? 'explore', dismiss };
};
