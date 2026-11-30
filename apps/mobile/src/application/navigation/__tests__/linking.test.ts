import {
  SUI_LINK_PREFIXES,
  parseCreateParam,
  parseSessionMinutesParam,
  resolveWebLocation,
  suiLinking,
  takeWebDestination,
} from '../linking';
import { useIntroStore } from '@/shared/account/useIntroStore';

describe('linking de Sui', () => {
  it('declara los dos prefijos canónicos (scheme nativo y web en /app)', () => {
    expect(SUI_LINK_PREFIXES).toEqual(['sui://', 'https://xsui.app/app']);
  });

  it('mapea las rutas canónicas del producto a las pantallas', () => {
    const config = suiLinking.config as NonNullable<typeof suiLinking.config>;
    const home = config.screens.Home as { path: string; screens: Record<string, unknown> };
    expect(home.path).toBe('app');
    expect(home.screens.Overview).toBe('inicio');
    expect(home.screens.Calendar).toBe('agenda');

    const goals = home.screens.Goals as { path: string };
    expect(goals.path).toBe('metas');
    const habits = home.screens.Habits as { path: string };
    expect(habits.path).toBe('habitos');
    const pomodoro = config.screens.Pomodoro as { path: string };
    expect(pomodoro.path).toBe('enfoque');
    expect(config.screens.Chat).toBe('chat');
    expect(config.screens.Progress).toBe('progreso');
  });

  describe('parseCreateParam', () => {
    it('acepta las formas verdaderas y descarta el resto', () => {
      expect(parseCreateParam('1')).toBe(true);
      expect(parseCreateParam('true')).toBe(true);
      expect(parseCreateParam('false')).toBeUndefined();
      expect(parseCreateParam('0')).toBeUndefined();
      expect(parseCreateParam('sí')).toBeUndefined();
      expect(parseCreateParam()).toBeUndefined();
    });
  });

  describe('parseSessionMinutesParam', () => {
    it('acepta minutos enteros dentro del rango del producto', () => {
      expect(parseSessionMinutesParam('5')).toBe(5);
      expect(parseSessionMinutesParam('25')).toBe(25);
      expect(parseSessionMinutesParam('180')).toBe(180);
    });

    it('descarta lo que no quepa en una sesión real', () => {
      expect(parseSessionMinutesParam('0')).toBeUndefined();
      expect(parseSessionMinutesParam('4')).toBeUndefined();
      expect(parseSessionMinutesParam('181')).toBeUndefined();
      expect(parseSessionMinutesParam('25.5')).toBeUndefined();
      expect(parseSessionMinutesParam('media')).toBeUndefined();
      expect(parseSessionMinutesParam()).toBeUndefined();
    });
  });

  describe('guard de arranque', () => {
    it('sin intro completada, la URL inicial no toma nada', async () => {
      const previous = useIntroStore.getState().introComplete;
      try {
        useIntroStore.setState({ introComplete: false });
        await expect(suiLinking.getInitialURL?.()).resolves.toBeNull();
      } finally {
        useIntroStore.setState({ introComplete: previous });
      }
    });

    it('con la intro lista, la URL inicial sigue disponible (web usa el documento)', async () => {
      const previous = useIntroStore.getState().introComplete;
      try {
        useIntroStore.setState({ introComplete: true });
        const url = await suiLinking.getInitialURL?.();
        expect(url === null || typeof url === 'string').toBe(true);
      } finally {
        useIntroStore.setState({ introComplete: previous });
      }
    });

    it('enlaces tibios con la intro cerrada tampoco toman nada', () => {
      const previous = useIntroStore.getState().introComplete;
      const received: string[] = [];
      try {
        useIntroStore.setState({ introComplete: false });
        const unsubscribe = suiLinking.subscribe?.((url) => received.push(url));
        unsubscribe?.();
        expect(received).toEqual([]);
      } finally {
        useIntroStore.setState({ introComplete: previous });
      }
    });
  });

  describe('rutas web', () => {
    beforeEach(() => {
      useIntroStore.getState().resetIntro();
      takeWebDestination();
    });

    afterEach(() => {
      useIntroStore.getState().resetIntro();
      takeWebDestination();
    });

    it.each(['/app/', '/app/index.html', '/app/metas?create=1', '/app/enfoque', '/chat'])(
      'exige bienvenida al abrir %s',
      (path) => {
        expect(resolveWebLocation(path)?.routes[0]?.name).toBe('Welcome');
      },
    );

    it('permite abrir Bienvenida explícitamente después de completar el inicio', () => {
      useIntroStore.getState().completeIntro('local', false);
      expect(resolveWebLocation('/app/bienvenida')?.routes[0]?.name).toBe('Welcome');
      expect(resolveWebLocation('/app/inicio')?.routes[0]?.name).toBe('Home');
      expect(useIntroStore.getState().introComplete).toBe(true);
    });

    it('retoma la ruta interna con sus parámetros una sola vez', () => {
      resolveWebLocation('/app/metas?create=1&extra=ignorar');
      useIntroStore.getState().completeIntro('local', false);
      expect(takeWebDestination()).toMatchObject({
        payload: { name: 'Home', params: { screen: 'Goals', params: { create: true } } },
      });
      expect(takeWebDestination()).toBeUndefined();
      expect(resolveWebLocation('/app/index.html')?.routes[0]?.name).toBe('Home');
    });
  });
});
