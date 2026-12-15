// Import a recipe or recreate a finished dish.
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  ActionSheetIOS,
  Alert,
  Image,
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
import {
  startAnalysis,
  uploadProblem,
  UploadFile,
  UploadKind,
} from '@/lib/api';
import { profileForAI, useProfile } from '@/lib/profile';
import {
  forgetRecipePhoto,
  recipePhotoFor,
  rememberRecipePhoto,
} from '@/lib/recipePhotoRetry';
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
    title: 'Scan recipe photo',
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
    kind: 'recreation',
    icon: 'wand_stars',
    title: 'Recreate a dish',
    sub: 'Make something like a finished dish or drink',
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
  const { recreateFrom, mode } = useLocalSearchParams<{
    recreateFrom?: string;
    mode?: string;
  }>();
  const showRecreation = !!recreateFrom || mode === 'recreation';
  const [open, setOpen] = useState<UploadKind | null>(
    showRecreation ? 'recreation' : null
  );
  const [recreationPhoto, setRecreationPhoto] = useState<UploadFile | null>(
    () => recipePhotoFor(recreateFrom)
  );
  const [dishNotes, setDishNotes] = useState('');
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const options = showRecreation
    ? [
        ...OPTIONS.filter((option) => option.kind === 'recreation'),
        ...OPTIONS.filter((option) => option.kind !== 'recreation'),
      ]
    : OPTIONS;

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
      if (kind === 'photo' && input.file)
        rememberRecipePhoto(jobId, input.file);
      if (kind === 'recreation' && recreateFrom)
        forgetRecipePhoto(recreateFrom);
      router.replace(`/processing/${jobId}`);
    } catch (e) {
      Alert.alert("Couldn't start", e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function pickMedia(
    kind: 'photo' | 'video' | 'recreation',
    source: 'library' | 'camera'
  ) {
    const opts: ImagePicker.ImagePickerOptions = {
      mediaTypes: kind === 'video' ? ['videos'] : ['images'],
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
    const problem = uploadProblem(
      kind === 'video' ? 'video' : 'photo',
      a.fileSize,
      a.duration
    );
    if (problem)
      return Alert.alert(
        kind === 'video' ? 'Video too long' : 'Too big',
        problem
      );
    const file = {
      uri: a.uri,
      name: a.fileName ?? (kind === 'video' ? 'video.mov' : 'photo.jpg'),
      mimeType:
        a.mimeType ?? (kind === 'video' ? 'video/quicktime' : 'image/jpeg'),
      blob: a.file,
    };
    if (kind === 'recreation') setRecreationPhoto(file);
    else void submit(kind, { file });
  }

  function chooseMedia(kind: 'photo' | 'video' | 'recreation') {
    const fromLibrary = 'Choose from library';
    const fromCamera = kind === 'video' ? 'Record a video' : 'Take a photo';
    const pick = (source: 'library' | 'camera') => {
      void pickMedia(kind, source).catch(() =>
        Alert.alert(
          "Couldn't open the media picker",
          'Try choosing from your library again.'
        )
      );
    };
    if (Platform.OS === 'web') {
      pick('library');
      return;
    }
    if (Platform.OS !== 'ios') {
      Alert.alert('Add media', undefined, [
        { text: fromLibrary, onPress: () => pick('library') },
        { text: fromCamera, onPress: () => pick('camera') },
        { text: 'Cancel', style: 'cancel' },
      ]);
      return;
    }
    ActionSheetIOS.showActionSheetWithOptions(
      { options: [fromLibrary, fromCamera, 'Cancel'], cancelButtonIndex: 2 },
      (i) => {
        if (i === 0) pick('library');
        if (i === 1) pick('camera');
      }
    );
  }

  function choose(kind: UploadKind) {
    if (kind === 'photo' || kind === 'video') {
      chooseMedia(kind);
      return;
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
          {options.map((o) => (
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
              {open === 'recreation' && o.kind === 'recreation' && (
                <Card style={styles.inline}>
                  <Txt v="bodyMd" c={color.textMuted}>
                    Use a photo of the finished dish. We&apos;ll suggest a
                    recipe to get close, not claim it&apos;s the original.
                  </Txt>
                  {recreationPhoto && (
                    <Image
                      source={{ uri: recreationPhoto.uri }}
                      resizeMode="cover"
                      style={styles.photoPreview}
                      accessibilityLabel="Selected finished dish"
                    />
                  )}
                  <Button
                    title={
                      recreationPhoto
                        ? 'Change photo'
                        : 'Choose or take a photo'
                    }
                    variant="secondary"
                    icon="photo_camera"
                    full
                    disabled={busy}
                    onPress={() => chooseMedia('recreation')}
                  />
                  {recreationPhoto && (
                    <>
                      <TextField
                        label="What do you remember? (Optional)"
                        value={dishNotes}
                        onChangeText={setDishNotes}
                        placeholder="Floral and creamy, with a little rose syrup…"
                        maxLength={500}
                      />
                      <Button
                        title="Make something like this"
                        icon="wand_stars"
                        full
                        loading={busy}
                        onPress={() => {
                          Keyboard.dismiss();
                          void submit('recreation', {
                            file: recreationPhoto,
                            text: dishNotes.trim(),
                          });
                        }}
                      />
                    </>
                  )}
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
  photoPreview: { width: '100%', height: 160, borderRadius: radius.lg },
});
