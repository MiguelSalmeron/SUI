import { renderHook, act } from '@testing-library/react-native';
import { useFirstRunSpotlight } from '../useFirstRunSpotlight';
import { useIntroStore } from '@/shared/account/useIntroStore';

describe('useFirstRunSpotlight', () => {
  beforeEach(() => {
    useIntroStore.getState().resetIntro();
  });

  it('ofrece ayuda para explorar cuando no hay intención previa', async () => {
    const { result } = await renderHook(() => useFirstRunSpotlight());
    expect(result.current).toMatchObject({ visible: true, userIntention: 'explore' });
  });

  it('conserva el descarte y la intención al volver a montar', async () => {
    useIntroStore.getState().setUserIntention('agenda');
    const { result, unmount } = await renderHook(() => useFirstRunSpotlight());
    await act(async () => result.current.dismiss());
    await unmount();

    const next = await renderHook(() => useFirstRunSpotlight());
    expect(next.result.current).toMatchObject({ visible: false, userIntention: 'agenda' });
  });
});
