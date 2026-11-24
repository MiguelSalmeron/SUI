import { useEffect, useState } from 'react';
import { AppState, View } from 'react-native';
import { SuiLoader } from '@/shared/ui/SuiLoader';

export const ChatThinking = () => {
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) =>
      setForeground(state === 'active'),
    );
    return () => subscription.remove();
  }, []);
  return (
    <View
      testID="chat-thinking"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {foreground && <SuiLoader size={20} />}
    </View>
  );
};
