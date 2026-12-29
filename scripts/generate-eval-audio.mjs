import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { createServer } from 'vite';

dotenv.config({ path: '.env.local' });

const VOICE_ID = 'EXAVITQu4vr4xnSDxMaL'; // Sarah (premade, clear US English)
const MODEL_ID = 'eleven_turbo_v2_5';
const OUTPUT_DIR = path.resolve('public/audio/eval-listening');

function collectApiKeys() {
  const pool = (process.env.ELEVENLABS_KEYS_POOL || '')
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);
  const singles = [
    process.env.ELEVENLABS_API_KEY,
    process.env.ELEVENLABS_KEY_1,
    process.env.ELEVENLABS_KEY_2,
    process.env.ELEVENLABS_KEY_3,
    process.env.ELEVENLABS_KEY_4,
    process.env.ELEVENLABS_KEY_5,
  ]
    .map((k) => (k || '').trim())
    .filter(Boolean);

  return Array.from(new Set([...singles, ...pool]));
}

function voiceSettingsForLevel(levelId) {
  if (levelId.includes('basic-zero') || levelId.includes('basic-1')) {
    return { stability: 0.65, similarity_boost: 0.8 };
  }
  if (levelId.includes('advanced') || levelId.includes('elite') || levelId.includes('masters')) {
    return { stability: 0.5, similarity_boost: 0.75 };
  }
  return { stability: 0.55, similarity_boost: 0.75 };
}

function cleanTtsText(text) {
  return String(text || '')
    .replace(/[_*~]/g, '')
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

async function synthesizeWithRotation(text, settings, keys, startKeyIdx) {
  let keyIdx = startKeyIdx;
  let attempts = 0;

  while (attempts < keys.length) {
    const apiKey = keys[keyIdx % keys.length];
    const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE_ID}`, {
      method: 'POST',
      headers: {
        'xi-api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
      },
      body: JSON.stringify({
        text,
        model_id: MODEL_ID,
        voice_settings: settings,
      }),
    });

    if (response.ok) {
      const arrayBuf = await response.arrayBuffer();
      return { buffer: Buffer.from(arrayBuf), nextKeyIdx: keyIdx };
    }

    if ([401, 402, 429].includes(response.status)) {
      console.warn(`Key #${(keyIdx % keys.length) + 1} returned HTTP ${response.status}; rotating...`);
      keyIdx = (keyIdx + 1) % keys.length;
      attempts++;
      continue;
    }

    const errText = await response.text().catch(() => '');
    throw new Error(`HTTP ${response.status}: ${errText.slice(0, 200)}`);
  }

  throw new Error('All ElevenLabs API keys exhausted or unauthorized.');
}

async function main() {
  const keys = collectApiKeys();
  if (!keys.length) {
    console.error('No ElevenLabs API keys found in .env.local.');
    process.exitCode = 1;
    return;
  }

  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  const server = await createServer({
    appType: 'custom',
    logLevel: 'error',
    server: { middlewareMode: true },
  });

  const failedIds = [];
  let generated = 0;
  let skipped = 0;
  let keyIdx = 0;

  try {
    const { studioVirtualEvaluations } = await server.ssrLoadModule('/src/data/studioVirtualEvaluations.ts');

    const tasks = [];
    for (const [levelId, questions] of Object.entries(studioVirtualEvaluations)) {
      for (const q of questions) {
        if (q.type === 'listening' && q.audioUrl && q.audioText) {
          tasks.push({ levelId, q });
        }
      }
    }

    console.log(`Found ${tasks.length} listening items. Using ${keys.length} ElevenLabs key(s).`);

    for (const { levelId, q } of tasks) {
      const fileName = path.basename(q.audioUrl);
      const outPath = path.join(OUTPUT_DIR, fileName);

      if (fs.existsSync(outPath) && fs.statSync(outPath).size > 1024) {
        skipped++;
        console.log(`[SKIP] ${fileName} already exists (${fs.statSync(outPath).size} bytes)`);
        continue;
      }

      const text = cleanTtsText(q.audioText);
      const settings = voiceSettingsForLevel(levelId);

      try {
        const result = await synthesizeWithRotation(text, settings, keys, keyIdx);
        keyIdx = result.nextKeyIdx;
        fs.writeFileSync(outPath, result.buffer);
        generated++;
        console.log(`[OK]   ${fileName} (${result.buffer.length} bytes)`);
      } catch (err) {
        failedIds.push(q.id);
        console.error(`[FAIL] ${fileName}: ${err.message}`);
      }
    }
  } finally {
    await server.close();
  }

  console.log(`\nSummary: generated=${generated}, skipped=${skipped}, failed=${failedIds.length}`);
  if (failedIds.length) {
    console.log('Failed IDs:', failedIds.join(', '));
    process.exitCode = 1;
  }
}

main();
