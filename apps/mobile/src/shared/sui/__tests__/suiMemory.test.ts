import {
  clampMemoryTitle,
  daysBetweenLocalKeys,
  EMPTY_SUI_MEMORY,
  parseSuiMemory,
  rememberCompletion,
  rememberVisit,
  selectMemorySignal,
  SUI_MEMORY_TITLE_LIMIT,
  type SuiMemory,
} from '../suiMemory';

describe('memoria corta de Sui', () => {
  it('recorta el título y no guarda texto vacío', () => {
    expect(clampMemoryTitle('  Leer   diez   páginas ')).toBe('Leer diez páginas');
    expect(clampMemoryTitle('   ')).toBeNull();
    const long = 'a'.repeat(SUI_MEMORY_TITLE_LIMIT + 20);
    const clamped = clampMemoryTitle(long)!;
    expect(clamped).toHaveLength(SUI_MEMORY_TITLE_LIMIT);
    expect(clamped.endsWith('…')).toBe(true);
  });

  it('cuenta días entre claves locales y rechaza fechas inválidas', () => {
    expect(daysBetweenLocalKeys('2026-11-25', '2026-11-27')).toBe(2);
    expect(daysBetweenLocalKeys('2026-11-27', '2026-11-27')).toBe(0);
    expect(daysBetweenLocalKeys('2026-11-27', '2026-11-25')).toBeNull();
    expect(daysBetweenLocalKeys('nope', '2026-11-27')).toBeNull();
  });

  it('descarta memoria corrupta sin romper', () => {
    expect(parseSuiMemory(null, '2026-11-27')).toEqual(EMPTY_SUI_MEMORY);
    expect(parseSuiMemory({ lastKind: 'inventado' }, '2026-11-27')).toEqual(EMPTY_SUI_MEMORY);
    expect(
      parseSuiMemory({ lastKind: 'goal', lastTitle: 'X', lastCompletedOn: 'mal' }, '2026-11-27'),
    ).toEqual(EMPTY_SUI_MEMORY);
  });

  it('olvida lo cerrado cuando pasa el TTL', () => {
    const memory = parseSuiMemory(
      { lastKind: 'goal', lastTitle: 'Demo', lastCompletedOn: '2026-11-01' },
      '2026-11-27',
    );
    expect(memory.lastTitle).toBeNull();
    expect(memory.lastKind).toBeNull();
  });

  it('recuerda el logro de hoy y no lo repite el mismo día', () => {
    const now = new Date(2026, 10, 26, 18, 0);
    const memory = rememberCompletion(EMPTY_SUI_MEMORY, {
      kind: 'habit',
      title: 'Leer',
      now,
      streak: 4,
    });
    expect(memory.lastTitle).toBe('Leer');
    expect(memory.lastCompletedOn).toBe('2026-11-26');
    expect(memory.streak).toBe(4);
    // Hoy mismo no corresponde «ayer cerraste».
    expect(selectMemorySignal(memory, '2026-11-26', 4)).toEqual({ kind: 'streak', streak: 4 });
  });

  it('saluda el regreso y no encima «ayer cerraste»', () => {
    const memory: SuiMemory = {
      lastKind: 'goal',
      lastTitle: 'Demo',
      lastCompletedOn: '2026-11-23',
      lastSeenOn: '2026-11-24',
      streak: 3,
    };
    expect(selectMemorySignal(memory, '2026-11-27', 3)).toEqual({ kind: 'back', days: 3 });
  });

  it('reconoce lo de ayer sin reclamar', () => {
    const memory: SuiMemory = {
      lastKind: 'goal',
      lastTitle: 'Demo',
      lastCompletedOn: '2026-11-26',
      lastSeenOn: '2026-11-26',
      streak: 0,
    };
    expect(selectMemorySignal(memory, '2026-11-27', 0)).toEqual({
      kind: 'yesterday',
      title: 'Demo',
      completedKind: 'goal',
    });
  });

  it('la racha necesita 3 días y la visita no se reescribe el mismo día', () => {
    expect(selectMemorySignal({ ...EMPTY_SUI_MEMORY, streak: 2 }, '2026-11-27', 2)).toBeNull();
    const visited = rememberVisit({ ...EMPTY_SUI_MEMORY, lastSeenOn: '2026-11-27' }, '2026-11-27');
    expect(visited.lastSeenOn).toBe('2026-11-27');
    // Devuelve la misma referencia: quien llama puede evitar escrituras.
    const same = rememberVisit(visited, '2026-11-27');
    expect(same).toBe(visited);
  });
});
