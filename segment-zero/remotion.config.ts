import { Config } from '@remotion/cli/config';
Config.setEntryPoint('src/index.ts');
Config.setChromiumOpenGlRenderer('angle'); // no GPU? run with --gl=swangle
Config.setVideoImageFormat('jpeg');
Config.setJpegQuality(95);
Config.setPixelFormat('yuv420p');
Config.setColorSpace('bt709');
Config.setDelayRenderTimeoutInMilliseconds(180000);
