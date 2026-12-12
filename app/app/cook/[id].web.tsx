import { Redirect } from 'expo-router';

// For browser review, use the sample cooking flow instead of native LiveKit.
export default function CookWebPreview() {
  return <Redirect href="/preview/prep" />;
}
