// Recipe import (extended style): link, PDF, photo, video, pasted text.
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import {
  ActionSheetIOS,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';

import {
  BackButton,
  Button,
  Card,
  IconBadge,
  Screen,
  TextField,
  Txt,
} from '@/components/ds';
import { startAnalysis, uploadProblem, UploadKind } from '@/lib/api';
import { profileForAI, useProfile } from '@/lib/profile';
import { color, radius, shadow, space } from '@/theme';
import { Icon, IconName } from '@/theme/Icon';

type Option = {
  kind: UploadKind;
  icon: IconName;
  title: string;
  sub: string;
  tone: string;
  fg: string;
};

const OPTIONS: Option[] = [
  {
    kind: 'link',
    icon: 'link',
    title: 'Link',
    sub: 'A recipe website, YouTube, TikTok or Instagram',
    tone: color.tagCarb,
    fg: color.text,
  },
  {
    kind: 'photo',
    icon: 'photo_camera',
    title: 'Photo',
    sub: 'Cookbook page, recipe card or screenshot',
    tone: color.tagFat,
    fg: color.text,
  },
  {
    kind: 'video',
    icon: 'movie',
    title: 'Video',
    sub: 'A cooking video you saved',
    tone: color.secondaryContainer,
    fg: color.onSecondaryContainer,
  },
  {
    kind: 'pdf',
    icon: 'picture_as_pdf',
    title: 'PDF',
    sub: 'From your Files',
    tone: color.tagProtein,
    fg: color.text,
  },
  {
    kind: 'text',
    icon: 'content_paste',
    title: 'Paste text',
    sub: 'Copy a recipe from anywhere',
    tone: color.tertiaryContainer,
    fg: color.onTertiaryContainer,
  },
];

export default function AddRecipe() {
  const profile = useProfile();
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
      const jobId = await startAnalysis(kind, {
        ...input,
        profile: profileForAI(profile),
      });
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
    const tooBig = uploadProblem('pdf', a.size);
    if (tooBig) return Alert.alert('Too big', tooBig);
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
      videoMaxDuration: 15 * 60, // recording stops at the upload limit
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
    const problem = uploadProblem(kind, a.fileSize, a.duration);
    if (problem)
      return Alert.alert(
        kind === 'video' ? 'Video too long' : 'Too big',
        problem
      );
    submit(kind, {
      file: {
        uri: a.uri,
        name: a.fileName ?? (kind === 'photo' ? 'photo.jpg' : 'video.mov'),
        mimeType:
          a.mimeType ?? (kind === 'photo' ? 'image/jpeg' : 'video/quicktime'),
      },
    });
  }

  function choose(kind: UploadKind) {
    if (kind === 'pdf') return pickPdf();
    if (kind === 'photo' || kind === 'video') {
      return ActionSheetIOS.showActionSheetWithOptions(
        {
          options: [
            'Choose from library',
            kind === 'photo' ? 'Take a photo' : 'Record a video',
            'Cancel',
          ],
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
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1 }}
    >
      <Screen>
        <BackButton />
        <View style={{ gap: space.xs }}>
          <Txt v="labelMd" c={color.textMuted}>
            Add your own recipe
          </Txt>
          <Txt v="displayLgMobile">Where&apos;s the recipe?</Txt>
          <Txt v="bodyMd" c={color.textMuted}>
            I&apos;ll turn it into steps, check-ins and diagrams for your
            assistant.
          </Txt>
        </View>

        <View style={{ gap: space.md }}>
          {OPTIONS.map((o) => (
            <View key={o.kind}>
              <Pressable
                onPress={() => choose(o.kind)}
                disabled={busy}
                style={({ pressed }) => [
                  styles.option,
                  shadow.sm,
                  pressed && { backgroundColor: color.tile },
                ]}
              >
                <IconBadge icon={o.icon} bg={o.tone} fg={o.fg} sizePx={44} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Txt v="titleMd">{o.title}</Txt>
                  <Txt v="bodyMd" c={color.textMuted}>
                    {o.sub}
                  </Txt>
                </View>
                <Icon
                  name={
                    open === o.kind ? 'keyboard_arrow_down' : 'chevron_right'
                  }
                  size={20}
                  color={color.textMuted}
                />
              </Pressable>

              {open === 'link' && o.kind === 'link' && (
                <Card style={styles.inline}>
                  <TextField
                    value={url}
                    onChangeText={setUrl}
                    placeholder="https://"
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="url"
                    autoFocus
                  />
                  <Button
                    title="Read recipe"
                    icon="arrow_forward"
                    full
                    onPress={() => submit('link', { url })}
                    disabled={!url.trim()}
                    loading={busy}
                  />
                </Card>
              )}
              {open === 'text' && o.kind === 'text' && (
                <Card style={styles.inline}>
                  <Txt v="bodyMd" c={color.textMuted}>
                    Include the ingredients and what to do with them. A short
                    recipe is fine.
                  </Txt>
                  <TextField
                    value={text}
                    onChangeText={setText}
                    placeholder="Paste the recipe here"
                    multiline
                    autoFocus
                  />
                  <Button
                    title="Read recipe"
                    icon="arrow_forward"
                    full
                    onPress={() => {
                      Keyboard.dismiss();
                      void submit('text', { text: text.trim() });
                    }}
                    disabled={!text.trim()}
                    loading={busy}
                  />
                </Card>
              )}
            </View>
          ))}
        </View>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.xl,
    backgroundColor: color.card,
  },
  inline: { marginTop: space.sm, gap: space.md },
});
