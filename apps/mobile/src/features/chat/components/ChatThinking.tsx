import { Text, type TextStyle } from 'react-native';

export const ChatThinking = ({ text, style }: { text: string; style: TextStyle }) => (
  <Text testID="chat-thinking" accessibilityLiveRegion="polite" style={style}>
    {text}
  </Text>
);
