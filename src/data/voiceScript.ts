// Every spoken line in the game. The id is also the audio filename:
// public/audio/voice/<id>.mp3
//
// Speakers are characters:
//   navi    - in-game navigator (ElevenLabs "Itsuka", calm female)
//   oyassan - mountain road guide who speaks Kansai-ben (ElevenLabs "Occhan")
//   dj      - "Miyako Road Radio" DJ (ElevenLabs "ROAD")
//
// `tts` is what was sent to the voice engine; `ja` is the subtitle shown on screen.

export type Speaker = 'navi' | 'oyassan' | 'dj' | 'narr' | 'card';

export interface VoiceLine {
  id: string;
  speaker: Speaker;
  tts: string;
  ja: string;
  en: string;
}

export const SPEAKER_LABEL: Record<Speaker, { ja: string; en: string }> = {
  navi: { ja: 'ナビ', en: 'Navi' },
  oyassan: { ja: '峠のおやっさん', en: 'Mountain road guide' },
  dj: { ja: 'ミヤコ・ロード・レディオ', en: 'Miyako Road Radio' },
  narr: { ja: 'ナレーション', en: 'Narrator' },
  card: { ja: '', en: '' },
};

export const VOICE_LINES: VoiceLine[] = [
  {
    id: 'navi_choose',
    speaker: 'navi',
    tts: 'まずは、相棒選びです。気に入った一台を選んでください。',
    ja: 'まずは相棒選びです。気に入った一台を選んでください。',
    en: 'First, pick your partner. Choose the bike you like.',
  },
  {
    id: 'navi_checkpoint',
    speaker: 'navi',
    tts: 'チェックポイント、通過。',
    ja: 'チェックポイント通過。',
    en: 'Checkpoint.',
  },
  {
    id: 'navi_checkpoint2',
    speaker: 'navi',
    tts: 'いいペースです。次のポイントへ。',
    ja: 'いいペースです。次のポイントへ。',
    en: 'Good pace. On to the next one.',
  },
  {
    id: 'navi_collectible',
    speaker: 'navi',
    tts: 'コレクション、ゲット！',
    ja: 'コレクションゲット！',
    en: 'Collectible found!',
  },
  {
    id: 'navi_photo',
    speaker: 'navi',
    tts: 'フォトモードです。いい一枚を。',
    ja: 'フォトモードです。いい一枚を。',
    en: 'Photo mode. Get a good one.',
  },
  {
    id: 'oyassan_intro',
    speaker: 'oyassan',
    tts: 'おっ、ええバイクやなあ。ここから先は山道や。カーブは、ゆっくりな。',
    ja: 'おっ、ええバイクやなあ。ここから先は山道や。カーブはゆっくりな。',
    en: 'Oh, nice bike. Mountain road from here on. Take the curves easy.',
  },
  {
    id: 'oyassan_shrine',
    speaker: 'oyassan',
    tts: 'ほら、鳥居が見えてきたで。ちょっと、手ぇ合わせていこか。',
    ja: 'ほら、鳥居が見えてきたで。ちょっと手ぇ合わせていこか。',
    en: 'Look, there is the torii gate. Let us stop and pay respects.',
  },
  {
    id: 'oyassan_overlook',
    speaker: 'oyassan',
    tts: 'ここからの眺め、最高やろ。夕日が、きれいやなあ。',
    ja: 'ここからの眺め、最高やろ。夕日がきれいやなあ。',
    en: 'The view from here is the best, right? What a sunset.',
  },
  {
    id: 'oyassan_obaku',
    speaker: 'oyassan',
    tts: 'おうばくの空気は、やっぱり、落ち着くなあ。',
    ja: '黄檗の空気は、やっぱり落ち着くなあ。',
    en: 'The air around Obaku always calms you down.',
  },
  {
    id: 'dj_intro',
    speaker: 'dj',
    tts: 'こんばんは！ミヤコ・ロード・レディオ！今夜も、エンジン全開でいきましょう！',
    ja: 'こんばんは！ミヤコ・ロード・レディオ！今夜もエンジン全開でいきましょう！',
    en: 'Good evening! This is Miyako Road Radio! Full throttle again tonight!',
  },
  {
    id: 'dj_sponsor',
    speaker: 'dj',
    tts: 'この番組は、旅の相棒、ミヤコレンタカーの提供で、お送りします。……なんてね！',
    ja: 'この番組は、旅の相棒「ミヤコレンタカー」の提供でお送りします。……なんてね！',
    en: 'This show is brought to you by your travel partner, Miyako Rentacar. ...Just kidding!',
  },
  {
    id: 'dj_next',
    speaker: 'dj',
    tts: '次の曲、いってみよう！ボリューム、上げて！',
    ja: '次の曲いってみよう！ボリューム上げて！',
    en: 'Next track! Turn it up!',
  },
  {
    id: 'dj_tokyo',
    speaker: 'dj',
    tts: '東京の夜は長いぜ！ネオンに乗って、かっ飛ばそう！',
    ja: '東京の夜は長いぜ！ネオンに乗ってかっ飛ばそう！',
    en: 'Tokyo nights run long! Ride the neon!',
  },
];

export const VOICE_BY_ID: Record<string, VoiceLine> = Object.fromEntries(
  VOICE_LINES.map((l) => [l.id, l]),
);
