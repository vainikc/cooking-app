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
  UPLOAD_LIMITS,
  uploadProblem,
  youtubeClipProblem,
  UploadFile,
  UploadKind,
} from '@/lib/api';
import { profileForAI, useProfile } from '@/lib/profile';
import {
  forgetRecipePhoto,
  recipePhotoFor,
  rememberRecipePhoto,
} from '@/lib/recipePhotoRetry';
import { color, radius, space } from '@/theme';
import { Icon, IconName } from '@/theme/Icon';

type Option = {
  kind: UploadKind;
  icon: IconName;
  title: string;
  sub: string;
  tone: string;
  fg: string;
};

function linkKind(value: string): 'youtube' | 'social' | 'web' {
  try {
    const text = value.trim();
    const { hostname } = new URL(
      /^https?:\/\//i.test(text) ? text : `https://${text}`
    );
    const host = hostname
      .toLowerCase()
      .replace(/^www\./, '')
      .replace(/^m\./, '');
    if (['youtube.com', 'youtu.be', 'music.youtube.com'].includes(host))
      return 'youtube';
    if (
      ['tiktok.com', 'instagram.com'].some(
        (domain) => host === domain || host.endsWith(`.${domain}`)
      )
    )
      return 'social';
  } catch {
    // Incomplete entry; the server validates the submitted URL.
  }
  return 'web';
}

const OPTIONS: Option[] = [
  {
    kind: 'link',
    icon: 'link',
    title: 'Link',
    sub: 'A recipe website or a short YouTube section',
    tone: color.tint,
    fg: color.primary,
  },
  {
    kind: 'photo',
    icon: 'photo_camera',
    title: 'Scan recipe photo',
    sub: 'Cookbook page, recipe card or screenshot',
    tone: color.tint,
    fg: color.primary,
  },
  {
    kind: 'video',
    icon: 'movie',
    title: 'Video',
    sub: 'A saved cooking clip, up to 2 minutes',
    tone: color.tint,
    fg: color.primary,
  },
  {
    kind: 'recreation',
    icon: 'wand_stars',
    title: 'Recreate a dish',
    sub: 'Make something like a finished dish or drink',
    tone: color.tint,
    fg: color.primary,
  },
  {
    kind: 'text',
    icon: 'content_paste',
    title: 'Paste text',
    sub: 'Copy a recipe from anywhere',
    tone: color.tint,
    fg: color.primary,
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
  const [clipStart, setClipStart] = useState('');
  const [clipEnd, setClipEnd] = useState('2:00');
  const source = linkKind(url);
  const clipProblem =
    source === 'youtube' ? youtubeClipProblem(clipStart, clipEnd) : null;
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
      videoMaxDuration: UPLOAD_LIMITS.videoSeconds,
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
        kind === 'video' ? 'Choose a shorter clip' : 'Too big',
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
                  pressed && { backgroundColor: color.tint },
                ]}
              >
                <IconBadge icon={o.icon} bg={o.tone} fg={o.fg} sizePx={48} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Txt v="heading">{o.title}</Txt>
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
                    onChangeText={(next) => {
                      if (next.trim() !== url.trim()) {
                        setClipStart('');
                        setClipEnd('2:00');
                      }
                      setUrl(next);
                    }}
                    placeholder="https://"
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="url"
                    autoFocus
                  />
                  {source === 'youtube' && (
                    <View style={{ gap: space.sm }}>
                      <Txt v="bodyMd" c={color.textMuted}>
                        Pick up to 2 minutes that include the recipe steps and
                        amounts.
                      </Txt>
                      <View style={styles.clipFields}>
                        <View style={{ flex: 1 }}>
                          <TextField
                            label="Start (m:ss)"
                            placeholder="0:00"
                            value={clipStart}
                            onChangeText={setClipStart}
                            autoCorrect={false}
                            maxLength={7}
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <TextField
                            label="End (m:ss)"
                            placeholder="2:00"
                            value={clipEnd}
                            onChangeText={setClipEnd}
                            autoCorrect={false}
                            maxLength={7}
                          />
                        </View>
                      </View>
                      {clipProblem && (
                        <Txt v="bodyMd" c={color.textMuted}>
                          {clipProblem}
                        </Txt>
                      )}
                    </View>
                  )}
                  {source === 'social' ? (
                    <>
                      <Txt v="bodyMd" c={color.textMuted}>
                        Use a saved clip to import a TikTok or Instagram recipe.
                        Videos must be 2 minutes or less.
                      </Txt>
                      <Button
                        title="Choose a video"
                        icon="movie"
                        full
                        disabled={busy}
                        onPress={() => {
                          Keyboard.dismiss();
                          chooseMedia('video');
                        }}
                      />
                      <Button
                        title="Paste recipe text"
                        variant="ghost"
                        full
                        disabled={busy}
                        onPress={() => setOpen('text')}
                      />
                    </>
                  ) : (
                    <Button
                      title={
                        source === 'youtube'
                          ? 'Read selected section'
                          : 'Read recipe'
                      }
                      icon="arrow_forward"
                      full
                      onPress={() => {
                        Keyboard.dismiss();
                        void submit('link', {
                          url: url.trim(),
                          clip:
                            source === 'youtube'
                              ? { start: clipStart.trim(), end: clipEnd.trim() }
                              : undefined,
                        });
                      }}
                      disabled={!url.trim() || !!clipProblem}
                      loading={busy}
                    />
                  )}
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
                    variant="ghost"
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
    gap: space.lg,
    minHeight: 84,
    padding: space.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: color.border,
    backgroundColor: color.surface,
  },
  inline: { marginTop: space.sm, gap: space.md },
  clipFields: { flexDirection: 'row', gap: space.sm },
  photoPreview: { width: '100%', height: 160, borderRadius: radius.lg },
});
