# SEGMENT ZERO: চালানোর নিয়ম

লাগবে: Node 22.18 বা নতুন, Python 3.10 বা নতুন, ffmpeg (না থাকলে `imageio-ffmpeg` প্যাকেজেরটা ব্যবহার হয়)।

```bash
npm install
pip install -r requirements.txt
npm run scratch        # পরীক্ষার রোবট কণ্ঠ + word_timing.json
npm run studio         # ব্রাউজারে দেখা
npm run typecheck && npm test && npm run qa:face
npm run look:metal && npm run look:crowd   # ধাতু আর ভিড়ের ছবি
npm run render:test && npm run audio && npm run mux:test && npm run qa:test && npm run sheet
npm run render:final && npm run mux:final && npm run qa:final
```

GPU না থাকলে render কমান্ডের শেষে `-- --gl=swangle` যোগ করুন। `--concurrency=1`-সহ চালালে কম CPU-তে দ্রুত হয়, তবু অনেক ধীর।

## নিজের কণ্ঠ বসানো

1. `data/script.json`-এর লেখা হুবহু পড়ে রেকর্ড করুন (ইংরেজিতে)।
2. চালান: `npm run voice -- আপনার_রেকর্ডিং.wav`। এটা লম্বা বিরতি ছোট করে, দৈর্ঘ্য মেলায় আর প্রতিটা শব্দের সময় বের করে। ইন্টারনেট লাগে না।
3. চালান: `npm run timing -- --aligned out/audio/aligned.json`। কণ্ঠ আর script না মিললে কোন শব্দে গরমিল, তা জানিয়ে থেমে যাবে।
4. `npm run scratch` আর চালাবেন না, ওটা `voice.wav` মুছে রোবট কণ্ঠ বসায়।

ডেমো ভিডিওর কণ্ঠ `voice/narration.flac`-এ আছে। ওটা দিয়ে শুরু করতে ২ নম্বর ধাপে `npm run voice -- voice/narration.flac` চালান।

নিজের মিউজিক চাইলে `out/audio/music.wav` নামে রাখুন।

## কোথায় কী

| ফাইল | কাজ |
|---|---|
| `MASTER_PROMPT.md` | AI-কে দেওয়ার ফাইনাল প্রম্পট |
| `data/script.json` | গল্প, gag-এর শব্দ, preset, তথ্যের উৎস |
| `data/word_timing.json` | সবকিছুর একমাত্র ঘড়ি (নিজে থেকে তৈরি হয়) |
| `src/engine/story.ts` | অভিনয় ও ঘটনা |
| `src/engine/camera.ts` | শট ও কাট |
| `src/engine/world.ts` | ট্রেন, কেবিন, ঘড়ি, পাহাড়, তুষার |
| `src/engine/rig.ts` | চরিত্রের শরীর, আঙুল, মুখ |
| `src/engine/metal.ts` | সোনা, পিতল, তামা, রুপা, লোহার আসল চকচকে ভাব |
| `src/engine/surface.ts` | কাঠ, রং, পাথর, কাপড়, তুষারের বিস্তারিত টেক্সচার |
| `src/engine/crowd.ts` | ১০০০ জন পর্যন্ত ভিড়, কারও চেহারা এক নয় |
| `src/engine/finish.ts` | ব্যাকগ্রাউন্ড ব্লার, কালির দাগ, রঙের শেষ ধাপ |
| `src/engine/showcase.ts` | ধাতু আর ভিড়ের পরীক্ষার ছবি |
| `src/engine/presets.ts` | NIGHT_SNOW ও DAY_AUTUMN |
| `tools/` | কণ্ঠের সময়, সাউন্ড মিক্স, QA |
| `tests/` | ১৬টি স্বয়ংক্রিয় পরীক্ষা |
