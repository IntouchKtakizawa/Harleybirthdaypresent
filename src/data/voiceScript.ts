// Every spoken line in the game. The id is also the audio filename:
// public/audio/voice/<id>.mp3
//
// Speakers are characters, never Kenta or Dad:
//   navi    - in-game navigator (ElevenLabs "Itsuka", calm female)
//   oyassan - Kyoto road guide who speaks Kansai-ben (ElevenLabs "Occhan")
//   dj      - "Miyako Road Radio" DJ (ElevenLabs "ROAD")
//   narr    - narrator for the title and finale (ElevenLabs "Ken")
//   card    - chapter title cards (Higgsfield seed_audio)
//
// `tts` is what was sent to the voice engine; `ja` is the subtitle shown on
// screen. The catchphrase is always displayed exactly as "sabaiii da neeee".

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
  oyassan: { ja: '京都のおやっさん', en: 'Kyoto road guide' },
  dj: { ja: 'ミヤコ・ロード・レディオ', en: 'Miyako Road Radio' },
  narr: { ja: 'ナレーション', en: 'Narrator' },
  card: { ja: '', en: '' },
};

export const VOICE_LINES: VoiceLine[] = [
  // ── Title & menu ───────────────────────────────────────────
  {
    id: 'narr_title',
    speaker: 'narr',
    tts: 'ハーレー・バースデー。四十九年。終わらない道。',
    ja: 'ハーレー・バースデー。四十九年、終わらない道。',
    en: 'Harley Birthday. 49 years. Endless roads.',
  },

  // ── Garage / Chapter 1 ─────────────────────────────────────
  {
    id: 'navi_welcome',
    speaker: 'navi',
    tts: 'ようこそ、ガレージへ。お誕生日、おめでとうございます。次の冒険が、待っています。',
    ja: 'ようこそ、ガレージへ。お誕生日おめでとうございます。次の冒険が待っています。',
    en: 'Welcome to the garage. Happy birthday. Your next adventure is waiting.',
  },
  {
    id: 'navi_choose',
    speaker: 'navi',
    tts: 'まずは、相棒選びです。気に入った一台を選んでください。',
    ja: 'まずは相棒選びです。気に入った一台を選んでください。',
    en: 'First, pick your partner. Choose the bike you like.',
  },
  {
    id: 'navi_engine',
    speaker: 'navi',
    tts: 'Eキーで、エンジンをかけましょう。',
    ja: 'Eキーでエンジンをかけましょう。',
    en: 'Press E to start the engine.',
  },
  {
    id: 'navi_controls',
    speaker: 'navi',
    tts: 'Wでアクセル、Sでブレーキ。AとDで曲がります。シャッターが開いたら、外へ出ましょう。',
    ja: 'Wでアクセル、Sでブレーキ、AとDで曲がります。シャッターが開いたら外へ出ましょう。',
    en: 'W to throttle, S to brake, A and D to steer. When the door opens, ride out.',
  },
  {
    id: 'navi_ch1_done',
    speaker: 'navi',
    tts: 'ナイスライド！チャプター1、クリアです。',
    ja: 'ナイスライド！チャプター1クリアです。',
    en: 'Nice ride! Chapter 1 complete.',
  },

  // ── Chapter starts (navigator) ─────────────────────────────
  {
    id: 'navi_ch2',
    speaker: 'navi',
    tts: '京都の山道です。地図のマーカーを目指して、走ってください。',
    ja: '京都の山道です。地図のマーカーを目指して走ってください。',
    en: 'The Kyoto mountain roads. Follow the markers on the map.',
  },
  {
    id: 'navi_ch3',
    speaker: 'navi',
    tts: '東京の夜へ。ネオンの街を、走り抜けましょう。',
    ja: '東京の夜へ。ネオンの街を走り抜けましょう。',
    en: 'Into the Tokyo night. Ride through the neon.',
  },
  {
    id: 'navi_ch4',
    speaker: 'navi',
    tts: 'オープンロードです。景色のいい場所を探しながら、のんびり行きましょう。',
    ja: 'オープンロードです。景色のいい場所を探しながら、のんびり行きましょう。',
    en: 'The open road. Take it easy and look for the scenic spots.',
  },
  {
    id: 'navi_ch5',
    speaker: 'navi',
    tts: 'いよいよ、最後の目的地です。夕日に向かって、走ってください。',
    ja: 'いよいよ最後の目的地です。夕日に向かって走ってください。',
    en: 'The final destination. Ride toward the sunset.',
  },

  // ── Gameplay callouts ──────────────────────────────────────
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
    id: 'navi_chapter_clear',
    speaker: 'navi',
    tts: 'チャプター、クリア！おつかれさまでした。',
    ja: 'チャプタークリア！おつかれさまでした。',
    en: 'Chapter complete! Well ridden.',
  },
  {
    id: 'navi_arrive',
    speaker: 'navi',
    tts: '目的地に、到着しました。エンジンを止めて、景色を楽しんでください。',
    ja: '目的地に到着しました。エンジンを止めて、景色を楽しんでください。',
    en: 'You have arrived. Switch off the engine and enjoy the view.',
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
    id: 'navi_reward',
    speaker: 'navi',
    tts: 'おめでとうございます！ゴールドの、フォーティーナイン・スペシャルが、ガレージに届きました。',
    ja: 'おめでとうございます！ゴールドの「49スペシャル」がガレージに届きました。',
    en: 'Congratulations! The golden "49 Special" has arrived in your garage.',
  },

  // ── Kyoto road guide (Kansai-ben) ──────────────────────────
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

  // ── Miyako Road Radio (DJ) ─────────────────────────────────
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
  {
    id: 'dj_birthday',
    speaker: 'dj',
    tts: '今日は特別な日！四十九歳のライダーに、ハッピーバースデー！',
    ja: '今日は特別な日！49歳のライダーに、ハッピーバースデー！',
    en: 'Today is a special day! Happy birthday to our 49-year-old rider!',
  },
  {
    id: 'dj_catchphrase',
    speaker: 'dj',
    tts: 'それでは皆さん、ご一緒に！……サバーイ、ダ、ネー！',
    ja: 'それでは皆さんご一緒に！…… sabaiii da neeee！',
    en: 'All together now! ...sabaiii da neeee!',
  },

  // ── Finale (narrator) ──────────────────────────────────────
  {
    id: 'narr_finale',
    speaker: 'narr',
    tts: 'お誕生日、おめでとう。四十九年の道のりに、乾杯。これからも、たくさんの道と、たくさんの思い出を。息子のケンタより、心をこめて。',
    ja: 'お誕生日おめでとう。49年の道のりに乾杯。これからも、たくさんの道と、たくさんの思い出を。息子のケンタより、心をこめて。',
    en: 'Happy birthday. A toast to 49 years on the road. Here is to many more roads and many more memories. With love, from your son Kenta.',
  },

  // ── Chapter title cards (Higgsfield) ───────────────────────
  {
    id: 'card_ch1',
    speaker: 'card',
    tts: 'チャプター1。はじめての走り。',
    ja: 'チャプター1　はじめての走り',
    en: 'Chapter 1 — The First Ride',
  },
  {
    id: 'card_ch2',
    speaker: 'card',
    tts: 'チャプター2。京都の道。',
    ja: 'チャプター2　京都の道',
    en: 'Chapter 2 — Roads of Kyoto',
  },
  {
    id: 'card_ch3',
    speaker: 'card',
    tts: 'チャプター3。東京の思い出。',
    ja: 'チャプター3　東京の思い出',
    en: 'Chapter 3 — Memories of Tokyo',
  },
  {
    id: 'card_ch4',
    speaker: 'card',
    tts: 'チャプター4。オープンロード。',
    ja: 'チャプター4　オープンロード',
    en: 'Chapter 4 — The Open Road',
  },
  {
    id: 'card_ch5',
    speaker: 'card',
    tts: 'チャプター5。バースデー・デスティネーション。',
    ja: 'チャプター5　バースデー・デスティネーション',
    en: 'Chapter 5 — The Birthday Destination',
  },
];

export const VOICE_BY_ID: Record<string, VoiceLine> = Object.fromEntries(
  VOICE_LINES.map((l) => [l.id, l]),
);
