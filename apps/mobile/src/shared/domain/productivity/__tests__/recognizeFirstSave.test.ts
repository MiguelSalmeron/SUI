import { useIntroStore } from '@/shared/account/useIntroStore';
import { useSettingsStore } from '@/shared/preferences/useSettingsStore';
import { recognizeFirstSave, useCelebrationStore } from '../store/useCelebrationStore';

describe('recognizeFirstSave', () => {
  beforeEach(() => {
    useIntroStore.getState().resetIntro();
    useSettingsStore.getState().setSuiPersonalityEnabled(true);
  });

  afterEach(() => {
    useCelebrationStore.getState().hide();
    useIntroStore.getState().resetIntro();
    useSettingsStore.getState().setSuiPersonalityEnabled(true);
  });

  it('reconoce el primer guardado una vez, sin XP', () => {
    useIntroStore.getState().completeIntro('local', false);
    recognizeFirstSave();
    expect(useCelebrationStore.getState()).toMatchObject({
      visible: true,
      kind: 'first_step',
      xp: 0,
    });
    expect(useIntroStore.getState().firstRunGuideDismissed).toBe(true);
    useCelebrationStore.getState().hide();

    recognizeFirstSave();
    expect(useCelebrationStore.getState().visible).toBe(false);
  });

  it('cierra la guía sin reaccionar si la personalidad está apagada', () => {
    useIntroStore.getState().completeIntro('local', false);
    useSettingsStore.getState().setSuiPersonalityEnabled(false);

    recognizeFirstSave();
    expect(useIntroStore.getState().firstRunGuideDismissed).toBe(true);
    expect(useCelebrationStore.getState().visible).toBe(false);
  });
});
