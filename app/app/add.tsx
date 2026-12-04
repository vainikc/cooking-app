import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import {
  ActionSheetIOS,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackButton, PrimaryButton } from '@/components/ui';
import { startAnalysis, UploadKind } from '@/lib/api';
import { colors, radius, space, type } from '@/lib/theme';

type Option = {
  kind: UploadKind;
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  sub: string;
};

const OPTIONS: Option[] = [
  {
    kind: 'link',
    icon: 'link',
    title: 'Link',
    sub: 'A recipe website, YouTube, TikTok or Instagram',
  },
  {
    kind: 'pdf',
    icon: 'document-text-outline',
    title: 'PDF',
    sub: 'From your Files',
  },
  {
    kind: 'photo',
    icon: 'camera-outline',
    title: 'Photo',
    sub: 'Cookbook page, recipe card or screenshot',
  },
  {
    kind: 'video',
    icon: 'videocam-outline',
    title: 'Video',
    sub: 'A cooking video you saved',
  },
  {
    kind: 'text',
    icon: 'clipboard-outline',
    title: 'Paste text',
    sub: 'Copy a recipe from anywhere',
  },
];

export default function AddRecipe() {
  const [open, setOpen] = useState<UploadKind | null>(null);
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(
    kind: UploadKind,
    input: Parameters<typeof startAnalysis>[1]
  ) {
    setBusy(true);
    try {
      const jobId = await startAnalysis(kind, input);
      router.replace(`/processing/${jobId}`);
    } catch (e) {
      Alert.alert("Couldn't start", e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function pickPdf() {
    const res = await DocumentPicker.getDocumentAsync({
      type: 'application/pdf',
      copyToCacheDirectory: true,
    });
    if (res.canceled) return;
    const a = res.assets[0];
    submit('pdf', {
      file: {
        uri: a.uri,
        name: a.name,
        mimeType: a.mimeType ?? 'application/pdf',
      },
    });
  }

  async function pickMedia(
    kind: 'photo' | 'video',
    source: 'library' | 'camera'
  ) {
    const opts: ImagePicker.ImagePickerOptions = {
      mediaTypes: kind === 'photo' ? ['images'] : ['videos'],
      quality: 0.9,
    };
    let res: ImagePicker.ImagePickerResult;
    if (source === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted)
        return Alert.alert(
          'Camera access needed',
          'Allow camera access in Settings to take a photo.'
        );
      res = await ImagePicker.launchCameraAsync(opts);
    } else {
      res = await ImagePicker.launchImageLibraryAsync(opts);
    }
    if (res.canceled) return;
    const a = res.assets[0];
    const fallbackName = kind === 'photo' ? 'photo.jpg' : 'video.mov';
    submit(kind, {
      file: {
        uri: a.uri,
        name: a.fileName ?? fallbackName,
        mimeType:
          a.mimeType ?? (kind === 'photo' ? 'image/jpeg' : 'video/quicktime'),
      },
    });
  }

  function choose(kind: UploadKind) {
    if (kind === 'pdf') return pickPdf();
    if (kind === 'photo' || kind === 'video') {
      const label = kind === 'photo' ? 'Take a photo' : 'Record a video';
      return ActionSheetIOS.showActionSheetWithOptions(
        {
          options: ['Choose from library', label, 'Cancel'],
          cancelButtonIndex: 2,
        },
        (i) => {
          if (i === 0) pickMedia(kind, 'library');
          if (i === 1) pickMedia(kind, 'camera');
        }
      );
    }
    setOpen(open === kind ? null : kind);
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <BackButton />
          <Text style={[type.largeTitle, { marginTop: space.sm }]}>
            Add a recipe
          </Text>
          <Text
            style={[
              type.callout,
              { marginTop: space.xs, marginBottom: space.lg },
            ]}
          >
            We&apos;ll turn it into steps and check-ins for your cooking
            assistant.
          </Text>

          {OPTIONS.map((o) => (
            <View key={o.kind}>
              <Pressable
                onPress={() => choose(o.kind)}
                disabled={busy}
                style={({ pressed }) => [
                  styles.option,
                  pressed && { opacity: 0.8 },
                ]}
              >
                <Ionicons
                  name={o.icon}
                  size={26}
                  color={colors.accent}
                  style={{ width: 32 }}
                />
                <View style={{ flex: 1 }}>
                  <Text style={type.headline}>{o.title}</Text>
                  <Text style={type.footnote}>{o.sub}</Text>
                </View>
              </Pressable>

              {open === 'link' && o.kind === 'link' && (
                <View style={styles.inputBox}>
                  <TextInput
                    value={url}
                    onChangeText={setUrl}
                    placeholder="https://"
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="url"
                    style={styles.input}
                    autoFocus
                  />
                  <PrimaryButton
                    title="Read recipe"
                    onPress={() => submit('link', { url })}
                    disabled={!url.trim()}
                    loading={busy}
                  />
                </View>
              )}
              {open === 'text' && o.kind === 'text' && (
                <View style={styles.inputBox}>
                  <TextInput
                    value={text}
                    onChangeText={setText}
                    placeholder="Paste the recipe here"
                    multiline
                    style={[
                      styles.input,
                      { minHeight: 160, textAlignVertical: 'top' },
                    ]}
                    autoFocus
                  />
                  <PrimaryButton
                    title="Read recipe"
                    onPress={() => submit('text', { text })}
                    disabled={text.trim().length < 40}
                    loading={busy}
                  />
                </View>
              )}
            </View>
          ))}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, paddingTop: space.sm, paddingBottom: 60 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.separator,
  },
  inputBox: { paddingVertical: space.md, gap: space.md },
  input: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: space.md,
    fontSize: 17,
    color: colors.text,
  },
});
