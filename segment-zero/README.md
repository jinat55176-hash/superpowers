# SEGMENT ZERO

কোড দিয়ে বানানো ৬০ সেকেন্ডের কার্টুন শর্ট: "The Train That Checks If You Are Alive"। ছবি Three.js, টাইমলাইন Remotion, শব্দ ffmpeg।

<img src="pictures/preview.gif" width="270" alt="ভিডিওর ঝলক">

## ভিডিও

| ভিডিও | কী আছে | সাইজ |
|---|---|---|
| [the-train-that-checks-if-you-are-alive_1080p.mp4](https://github.com/jinat55176-hash/superpowers/raw/refs/heads/arena/8e04da44-superpowers/segment-zero/videos/the-train-that-checks-if-you-are-alive_1080p.mp4) | পুরো ভিডিও, 1080×1920, 40 fps, ৬০ সেকেন্ড, কণ্ঠসহ | ৯২ MB |
| [the-train_phone_540p.mp4](https://github.com/jinat55176-hash/superpowers/raw/refs/heads/arena/8e04da44-superpowers/segment-zero/videos/the-train_phone_540p.mp4) | একই ভিডিও, ফোনে দ্রুত দেখার জন্য ছোট কপি | ৯.৭ MB |
| [day-autumn_sample.mp4](https://github.com/jinat55176-hash/superpowers/raw/refs/heads/arena/8e04da44-superpowers/segment-zero/videos/day-autumn_sample.mp4) | দিনের শরৎ লুক (DAY_AUTUMN), ৬.৬ সেকেন্ডের নমুনা | ৯.৫ MB |
| [metal-test.mp4](https://github.com/jinat55176-hash/superpowers/raw/refs/heads/arena/8e04da44-superpowers/segment-zero/videos/metal-test.mp4) | ধাতুর চকচকে ভাব, ৩ সেকেন্ড, শব্দ ছাড়া | ২ MB |
| [crowd-1000-people.mp4](https://github.com/jinat55176-hash/superpowers/raw/refs/heads/arena/8e04da44-superpowers/segment-zero/videos/crowd-1000-people.mp4) | ১০০০ জনের ভিড়, ৩ সেকেন্ড, শব্দ ছাড়া | ৬.৭ MB |

ফাইনাল প্রম্পট: [MASTER_PROMPT.md](MASTER_PROMPT.md) অথবা [PDF](SEGMENT_ZERO_Master_Prompt_V2.3.pdf)

## ছবি

<table>
<tr><td align="center"><a href="pictures/01_driver.jpg"><img src="pictures/01_driver.jpg" width="240" alt="চালক"></a><br>চালক</td><td align="center"><a href="pictures/02_clock.jpg"><img src="pictures/02_clock.jpg" width="240" alt="রাগী ঘড়ি"></a><br>রাগী ঘড়ি</td><td align="center"><a href="pictures/03_alarm.jpg"><img src="pictures/03_alarm.jpg" width="240" alt="অ্যালার্ম"></a><br>অ্যালার্ম</td></tr>
<tr><td align="center"><a href="pictures/04_night-train.jpg"><img src="pictures/04_night-train.jpg" width="240" alt="রাতের ট্রেন"></a><br>রাতের ট্রেন</td><td align="center"><a href="pictures/05_lever.jpg"><img src="pictures/05_lever.jpg" width="240" alt="লিভার"></a><br>লিভার</td><td align="center"><a href="pictures/06_thermometer.jpg"><img src="pictures/06_thermometer.jpg" width="240" alt="মাইনাস চল্লিশ"></a><br>মাইনাস চল্লিশ</td></tr>
<tr><td align="center"><a href="pictures/07_mountain-wakes.jpg"><img src="pictures/07_mountain-wakes.jpg" width="240" alt="পাহাড় জেগে ওঠে"></a><br>পাহাড় জেগে ওঠে</td><td align="center"><a href="pictures/08_one-eye.jpg"><img src="pictures/08_one-eye.jpg" width="240" alt="এক চোখ খোলা"></a><br>এক চোখ খোলা</td><td align="center"><a href="pictures/09_ending.jpg"><img src="pictures/09_ending.jpg" width="240" alt="শেষ দৃশ্য"></a><br>শেষ দৃশ্য</td></tr>
<tr><td align="center"><a href="pictures/10_day-autumn-cab.jpg"><img src="pictures/10_day-autumn-cab.jpg" width="240" alt="দিনের লুক: কেবিন"></a><br>দিনের লুক: কেবিন</td><td align="center"><a href="pictures/11_day-autumn-train.jpg"><img src="pictures/11_day-autumn-train.jpg" width="240" alt="দিনের লুক: ট্রেন"></a><br>দিনের লুক: ট্রেন</td><td align="center"><a href="pictures/12_metal.jpg"><img src="pictures/12_metal.jpg" width="240" alt="ধাতু"></a><br>ধাতু</td></tr>
<tr><td align="center"><a href="pictures/13_crowd-1000-people.jpg"><img src="pictures/13_crowd-1000-people.jpg" width="240" alt="১০০০ জনের ভিড়"></a><br>১০০০ জনের ভিড়</td></tr>
</table>

১ থেকে ৯ নম্বর ছবি ফাইনাল ভিডিও থেকেই নেওয়া। সব সেকেন্ডের ছবি একসঙ্গে: [contact_sheet.jpg](preview/contact_sheet.jpg)

## চালানোর নিয়ম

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
