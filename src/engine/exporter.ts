import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import type { Lang, VideoSettings } from '../data/types';
import {
  getExportDimensions,
  TimelineVideoRenderer,
} from './renderer';
import { sampleFrameState, type AnimationTrack } from './timelineBuilder';

export type ExportStage = 'rendering' | 'audio' | 'finalizing';

export interface ExportProgress {
  stage: ExportStage;
  percent: number; // 0..100
  frame: number;
  totalFrames: number;
}

export interface ExportResult {
  blob: Blob;
  extension: 'mp4' | 'webm';
  mimeType: string;
}

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function pickSupportedAvcConfig(
  width: number,
  height: number,
  fps: number,
  bitrate: number,
): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return null;
  }
  const hardwarePreferences: HardwareAcceleration[] = ['prefer-hardware', 'no-preference'];
  const candidates = ['avc1.640028', 'avc1.4d0028', 'avc1.42001f'];
  for (const hardwareAcceleration of hardwarePreferences) {
    for (const codec of candidates) {
      const cfg: VideoEncoderConfig = {
        codec,
        width,
        height,
        bitrate,
        framerate: fps,
        hardwareAcceleration,
      };
      try {
        const support = await VideoEncoder.isConfigSupported(cfg);
        if (support.supported) return cfg;
      } catch {
        // Try next codec profile / hardware preference
      }
    }
  }
  return null;
}

async function prepareOptionalAudioBuffer(
  musicFile: File,
  durationSec: number,
  sampleRate = 48000,
): Promise<AudioBuffer | null> {
  try {
    const arrayBuf = await musicFile.arrayBuffer();
    const decodeCtx = new AudioContext();
    const decoded = await decodeCtx.decodeAudioData(arrayBuf.slice(0));
    await decodeCtx.close();

    const channels = Math.min(2, Math.max(1, decoded.numberOfChannels));
    const totalSamples = Math.ceil(durationSec * sampleRate);
    const offline = new OfflineAudioContext(channels, totalSamples, sampleRate);

    const src = offline.createBufferSource();
    src.buffer = decoded;
    // Loop short audio cleanly if shorter than video
    if (decoded.duration < durationSec) {
      src.loop = true;
    }

    const gain = offline.createGain();
    const fadeSec = Math.min(2.0, durationSec * 0.18);
    gain.gain.setValueAtTime(0.88, 0);
    gain.gain.setValueAtTime(0.88, Math.max(0, durationSec - fadeSec));
    gain.gain.linearRampToValueAtTime(0.001, durationSec);

    src.connect(gain);
    gain.connect(offline.destination);
    src.start(0);
    src.stop(durationSec);

    return await offline.startRendering();
  } catch {
    return null;
  }
}

async function encodeAudioToMuxer(
  audioBuffer: AudioBuffer,
  muxer: Muxer<ArrayBufferTarget>,
): Promise<boolean> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') {
    return false;
  }
  const sampleRate = audioBuffer.sampleRate;
  const numberOfChannels = audioBuffer.numberOfChannels;
  const config: AudioEncoderConfig = {
    codec: 'mp4a.40.2',
    sampleRate,
    numberOfChannels,
    bitrate: 128_000,
  };
  try {
    const support = await AudioEncoder.isConfigSupported(config);
    if (!support.supported) return false;
  } catch {
    return false;
  }

  let encodeError: unknown = null;
  const encoder = new AudioEncoder({
    output: (chunk, meta) => {
      muxer.addAudioChunk(chunk, meta);
    },
    error: (e) => {
      encodeError = e;
    },
  });
  encoder.configure(config);

  const chunkFrames = 1024;
  const totalFrames = audioBuffer.length;

  for (let offset = 0; offset < totalFrames; offset += chunkFrames) {
    if (encodeError) throw encodeError;
    const count = Math.min(chunkFrames, totalFrames - offset);
    // Planar float32 buffer: [ch0 samples..., ch1 samples...]
    const planar = new Float32Array(count * numberOfChannels);
    for (let ch = 0; ch < numberOfChannels; ch++) {
      const chData = audioBuffer.getChannelData(ch);
      planar.set(chData.subarray(offset, offset + count), ch * count);
    }

    const audioData = new AudioData({
      format: 'f32-planar',
      sampleRate,
      numberOfFrames: count,
      numberOfChannels,
      timestamp: Math.round((offset / sampleRate) * 1_000_000),
      data: planar,
    });
    encoder.encode(audioData);
    audioData.close();

    if (encoder.encodeQueueSize > 16) {
      await delay(5);
    }
  }

  await encoder.flush();
  encoder.close();
  if (encodeError) throw encodeError;
  return true;
}

export async function exportTimelineVideo(
  track: AnimationTrack,
  settings: VideoSettings,
  lang: Lang,
  onProgress: (p: ExportProgress) => void,
  signal?: AbortSignal,
): Promise<ExportResult> {
  const { width, height } = getExportDimensions(settings.aspectRatio, settings.resolution);
  const fps = settings.fps;
  const totalFrames = Math.max(1, Math.round(track.totalDurationSec * fps));
  const bitrate = settings.resolution === '1080p' ? 8_000_000 : 4_800_000;

  // Create hidden offscreen MapLibre host at half CSS dimensions with pixelRatio=2
  // so @2x colorized raster tiles & labels stay crisp and properly proportioned.
  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-10000px';
  host.style.top = '0';
  host.style.width = `${Math.round(width / 2)}px`;
  host.style.height = `${Math.round(height / 2)}px`;
  host.style.pointerEvents = 'none';
  host.style.opacity = '0.01';
  document.body.appendChild(host);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const firstFrame = sampleFrameState(track, 0);
  const renderer = new TimelineVideoRenderer(
    host,
    settings.style,
    [firstFrame.cameraCenter.lng, firstFrame.cameraCenter.lat],
    firstFrame.cameraZoom,
    2,
    settings.mapMode,
  );

  try {
    await renderer.waitReady();
    renderer.jumpCamera(
      firstFrame.cameraCenter.lat,
      firstFrame.cameraCenter.lng,
      firstFrame.cameraZoom,
      undefined,
      firstFrame.cameraPitch,
    );
    await renderer.waitForTiles(3000);

    const avcConfig = await pickSupportedAvcConfig(width, height, fps, bitrate);

    if (avcConfig) {
      return await exportWithWebCodecs({
        renderer,
        canvas,
        track,
        settings,
        lang,
        width,
        height,
        fps,
        totalFrames,
        avcConfig,
        onProgress,
        signal,
      });
    }

    return await exportWithMediaRecorder({
      renderer,
      canvas,
      track,
      settings,
      lang,
      fps,
      totalFrames,
      onProgress,
      signal,
    });
  } finally {
    renderer.destroy();
    host.remove();
  }
}

async function exportWithWebCodecs(params: {
  renderer: TimelineVideoRenderer;
  canvas: HTMLCanvasElement;
  track: AnimationTrack;
  settings: VideoSettings;
  lang: Lang;
  width: number;
  height: number;
  fps: number;
  totalFrames: number;
  avcConfig: VideoEncoderConfig;
  onProgress: (p: ExportProgress) => void;
  signal?: AbortSignal;
}): Promise<ExportResult> {
  const {
    renderer,
    canvas,
    track,
    settings,
    lang,
    width,
    height,
    fps,
    totalFrames,
    avcConfig,
    onProgress,
    signal,
  } = params;

  // Prepare optional audio upfront so we know whether to declare an audio track in MP4 muxer
  let preparedAudio: AudioBuffer | null = null;
  let canEncodeAac = false;
  if (settings.musicFile && typeof AudioEncoder !== 'undefined') {
    preparedAudio = await prepareOptionalAudioBuffer(settings.musicFile, track.totalDurationSec, 48000);
    if (preparedAudio) {
      try {
        const sup = await AudioEncoder.isConfigSupported({
          codec: 'mp4a.40.2',
          sampleRate: preparedAudio.sampleRate,
          numberOfChannels: preparedAudio.numberOfChannels,
          bitrate: 128_000,
        });
        canEncodeAac = Boolean(sup.supported);
      } catch {
        canEncodeAac = false;
      }
    }
  }

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: 'avc',
      width,
      height,
      frameRate: fps,
    },
    ...(preparedAudio && canEncodeAac
      ? {
          audio: {
            codec: 'aac',
            numberOfChannels: preparedAudio.numberOfChannels,
            sampleRate: preparedAudio.sampleRate,
          },
        }
      : {}),
    fastStart: 'in-memory',
  });

  let videoError: unknown = null;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => {
      muxer.addVideoChunk(chunk, meta);
    },
    error: (err) => {
      videoError = err;
    },
  });
  videoEncoder.configure(avcConfig);

  const frameDurationUs = Math.round(1_000_000 / fps);

  for (let i = 0; i < totalFrames; i++) {
    if (signal?.aborted) {
      videoEncoder.close();
      throw new DOMException('Export cancelled', 'AbortError');
    }
    if (videoError) {
      videoEncoder.close();
      throw videoError;
    }

    const sec = Math.min(track.totalDurationSec, i / fps);
    const state = sampleFrameState(track, sec);
    renderer.jumpCamera(
      state.cameraCenter.lat,
      state.cameraCenter.lng,
      state.cameraZoom,
      renderer.getPaddingForState(state, settings.mapMode),
      state.cameraPitch,
    );

    // Wait for tiles when panning into new map areas
    await renderer.waitForTiles(1400);
    renderer.compositeToCanvas(canvas, track, state, settings, lang);

    const frame = new VideoFrame(canvas, {
      timestamp: i * frameDurationUs,
      duration: frameDurationUs,
    });
    const isKeyFrame = i % (fps * 2) === 0;
    videoEncoder.encode(frame, { keyFrame: isKeyFrame });
    frame.close();

    // Keep encoder queue bounded for low memory usage
    while (videoEncoder.encodeQueueSize > 8) {
      await delay(8);
    }

    if (i % 3 === 0 || i === totalFrames - 1) {
      onProgress({
        stage: 'rendering',
        percent: Math.round(((i + 1) / totalFrames) * (preparedAudio && canEncodeAac ? 88 : 96)),
        frame: i + 1,
        totalFrames,
      });
    }
  }

  await videoEncoder.flush();
  videoEncoder.close();
  if (videoError) throw videoError;

  if (preparedAudio && canEncodeAac) {
    onProgress({
      stage: 'audio',
      percent: 92,
      frame: totalFrames,
      totalFrames,
    });
    await encodeAudioToMuxer(preparedAudio, muxer);
  }

  onProgress({
    stage: 'finalizing',
    percent: 98,
    frame: totalFrames,
    totalFrames,
  });

  muxer.finalize();
  const blob = new Blob([target.buffer], { type: 'video/mp4' });
  onProgress({
    stage: 'finalizing',
    percent: 100,
    frame: totalFrames,
    totalFrames,
  });

  return {
    blob,
    extension: 'mp4',
    mimeType: 'video/mp4',
  };
}

async function exportWithMediaRecorder(params: {
  renderer: TimelineVideoRenderer;
  canvas: HTMLCanvasElement;
  track: AnimationTrack;
  settings: VideoSettings;
  lang: Lang;
  fps: number;
  totalFrames: number;
  onProgress: (p: ExportProgress) => void;
  signal?: AbortSignal;
}): Promise<ExportResult> {
  const {
    renderer,
    canvas,
    track,
    settings,
    lang,
    fps,
    totalFrames,
    onProgress,
    signal,
  } = params;

  if (typeof MediaRecorder === 'undefined') {
    throw new Error(
      'Video recording is not supported in this browser. Please open in Safari or Chrome.',
    );
  }

  const mimeCandidates = [
    'video/mp4;codecs=avc1.42E01E',
    'video/mp4',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  const supportedMime =
    typeof MediaRecorder.isTypeSupported === 'function'
      ? mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m))
      : undefined;

  const stream = canvas.captureStream(fps);
  const chunks: BlobPart[] = [];
  const recorder = new MediaRecorder(stream, {
    ...(supportedMime ? { mimeType: supportedMime } : {}),
    videoBitsPerSecond: settings.resolution === '1080p' ? 7_500_000 : 4_500_000,
  });

  const stoppedPromise = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  recorder.start(250);
  const frameIntervalMs = 1000 / fps;

  for (let i = 0; i < totalFrames; i++) {
    if (signal?.aborted) {
      recorder.stop();
      throw new DOMException('Export cancelled', 'AbortError');
    }
    const t0 = performance.now();
    const sec = Math.min(track.totalDurationSec, i / fps);
    const state = sampleFrameState(track, sec);
    renderer.jumpCamera(
      state.cameraCenter.lat,
      state.cameraCenter.lng,
      state.cameraZoom,
      renderer.getPaddingForState(state, settings.mapMode),
      state.cameraPitch,
    );
    await renderer.waitForTiles(600);
    renderer.compositeToCanvas(canvas, track, state, settings, lang);

    const elapsed = performance.now() - t0;
    if (elapsed < frameIntervalMs) {
      await delay(frameIntervalMs - elapsed);
    }

    if (i % 3 === 0 || i === totalFrames - 1) {
      onProgress({
        stage: 'rendering',
        percent: Math.round(((i + 1) / totalFrames) * 96),
        frame: i + 1,
        totalFrames,
      });
    }
  }

  onProgress({
    stage: 'finalizing',
    percent: 98,
    frame: totalFrames,
    totalFrames,
  });

  recorder.stop();
  await stoppedPromise;

  const finalMime = recorder.mimeType || supportedMime || 'video/mp4';
  const extension: 'mp4' | 'webm' = finalMime.toLowerCase().includes('mp4') ? 'mp4' : 'webm';

  return {
    blob: new Blob(chunks, { type: finalMime }),
    extension,
    mimeType: finalMime,
  };
}
