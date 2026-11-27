import { survivesMood, toneForMood } from '../suiMoodTone';
import type { SuiContext } from '../suiContext';

const context = (kind: SuiContext['kind']): SuiContext => ({
  kind,
  messageKey: `home.bubble.${kind}`,
  draftKey: `home.bubble.draft.${kind}`,
  values: {},
});

describe('tono según el ánimo del día', () => {
  it('sin ánimo elegido, todo sigue igual', () => {
    expect(toneForMood(null)).toEqual({
      speak: true,
      maxSteps: 3,
      focusMinutes: 25,
      prefixKey: null,
    });
    expect(survivesMood(context('carga_alta'), null)).toBe(true);
  });

  it('un día bajo acorta: un paso, foco de 10 min y sin empujar pendientes', () => {
    const tone = toneForMood('low');
    expect(tone.maxSteps).toBe(1);
    expect(tone.focusMinutes).toBe(10);
    expect(tone.prefixKey).toBe('sui.mood.low');
    expect(survivesMood(context('carga_alta'), 'low')).toBe(false);
    expect(survivesMood(context('oportunidad'), 'low')).toBe(false);
    // El acompañamiento no desaparece: el recuerdo y la racha siguen.
    expect(survivesMood(context('memoria'), 'low')).toBe(true);
    expect(survivesMood(context('racha'), 'low')).toBe(true);
  });

  it('con energía se mantiene el plan completo y se reconoce', () => {
    const tone = toneForMood('energized');
    expect(tone.maxSteps).toBe(3);
    expect(tone.prefixKey).toBe('sui.mood.energized');
    expect(survivesMood(context('carga_alta'), 'energized')).toBe(true);
  });

  it('nunca apaga el acompañamiento del todo', () => {
    for (const mood of [null, 'energized', 'steady', 'low'] as const) {
      expect(toneForMood(mood).speak).toBe(true);
    }
  });
});
