import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config({ path: '.env.local' });

// Premade voices validated for ElevenLabs free tier
const VOICES = {
  SARAH: 'EXAVITQu4vr4xnSDxMaL',   // female, clear American
  JESSICA: 'cgSgspJ2msm6clMCkdW9', // female, warm/young
  BELLA: 'hpp4J3VqNfWAUOO0d1Us',   // female, professional
  WILL: 'bIHbv24MWmeRgasZH58o',    // male, casual/optimistic
  LIAM: 'TX3LPaxmHKxFdv7VOQHJ',    // male, energetic
  ROGER: 'CwhRBWXzGAHq8TQ4Fs17',   // male, mature/conversational
};

const MODEL_ID = 'eleven_turbo_v2_5';

function loadApiKeys() {
  const keys = [];
  const pushUnique = (k) => {
    const t = (k || '').trim();
    if (t && t.startsWith('sk_') && !keys.includes(t)) keys.push(t);
  };
  if (process.env.ELEVENLABS_KEYS_POOL) {
    process.env.ELEVENLABS_KEYS_POOL.split(',').forEach(pushUnique);
  }
  for (let i = 1; i <= 10; i++) {
    pushUnique(process.env[`ELEVENLABS_KEY_${i}`]);
  }
  pushUnique(process.env.ELEVENLABS_API_KEY);
  return keys;
}

const API_KEYS = loadApiKeys();
let keyIdx = 0;

function voiceSettingsForLevel(levelId) {
  if (levelId === 'teens-basic-zero' || levelId === 'teens-basic-1' || levelId === 'adults-basic-zero') {
    return { stability: 0.65, similarity_boost: 0.80 };
  }
  if (levelId === 'teens-advanced' || levelId === 'teens-elite' || levelId === 'teens-masters') {
    return { stability: 0.50, similarity_boost: 0.75 };
  }
  return { stability: 0.55, similarity_boost: 0.75 };
}

async function synthesizeAudio(text, voiceId, levelId, label) {
  if (API_KEYS.length === 0) {
    throw new Error('No ElevenLabs API keys found in .env.local');
  }
  const voice_settings = voiceSettingsForLevel(levelId);
  let attempts = 0;
  const maxAttempts = API_KEYS.length * 2;
  while (attempts < maxAttempts) {
    const apiKey = API_KEYS[keyIdx % API_KEYS.length];
    try {
      const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
        method: 'POST',
        headers: {
          'xi-api-key': apiKey,
          'Content-Type': 'application/json',
          Accept: 'audio/mpeg',
        },
        body: JSON.stringify({
          text,
          model_id: MODEL_ID,
          voice_settings,
        }),
      });
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length < 10000) {
          throw new Error(`Audio too small (${buf.length} bytes) for ${label}`);
        }
        return buf;
      }
      const errTxt = (await res.text()).slice(0, 140);
      console.warn(`⚠️ [${label}] Key #${(keyIdx % API_KEYS.length) + 1} HTTP ${res.status}: ${errTxt}`);
      if (res.status === 401 || res.status === 402 || res.status === 429 || res.status >= 500) {
        keyIdx++;
        attempts++;
        await new Promise((r) => setTimeout(r, 500));
        continue;
      }
      throw new Error(`Non-retryable HTTP ${res.status} for ${label}: ${errTxt}`);
    } catch (err) {
      if (err.message.startsWith('Non-retryable')) throw err;
      console.warn(`⚠️ [${label}] Key #${(keyIdx % API_KEYS.length) + 1} error: ${err.message}`);
      keyIdx++;
      attempts++;
      await new Promise((r) => setTimeout(r, 700));
    }
  }
  throw new Error(`Exhausted all ElevenLabs keys while generating ${label}`);
}

/**
 * Curated upgrades for ALL 99 teens-studio classes.
 * - regen: true => rewrite/regenerate MP3 using `voice`
 * - regen: false => keep existing MP3, only upgrade schema/Q/options/correctOptionIndex
 * - If `text` is provided with regen: true, it replaces transcription & audioTeacherText.
 * - If `text` is omitted with regen: true, existing transcription is kept (only voice changes).
 */
const UPGRADES = {
  // =========================================================================
  // LEVEL 0: teens-basic-zero (16 classes, Pre-A1, ALL Q&A in SPANISH)
  // =========================================================================
  'c-teens-basic-zero-1': {
    regen: true,
    voice: VOICES.WILL,
    question: '¿Cómo saluda el profesor y cómo se siente hoy?',
    options: [
      'Dice Good morning y está muy emocionado de conocerlos.',
      'Dice Good afternoon y se siente un poco nervioso.',
      'Dice Good morning y dice que está cansado hoy.',
    ],
    correctOptionIndex: 0,
  },
  'c-teens-basic-zero-2': {
    regen: true,
    voice: VOICES.SARAH,
    text: 'Hi friends! My name is Sofia. I am sixteen years old, and my birthday is on October twelfth. My party is on Saturday at six in the evening!',
    question: '¿Cuántos años tiene Sofia y cuándo es su fiesta?',
    options: [
      'Tiene 15 años y su fiesta es el sábado a las 7 PM.',
      'Tiene 16 años y su fiesta es el sábado a las 6 PM.',
      'Tiene 16 años y su fiesta es el domingo a las 6 PM.',
    ],
    correctOptionIndex: 1,
  },
  'c-teens-basic-zero-3': {
    regen: false,
    question: '¿Cómo está conformada la familia de la hablante?',
    options: [
      'Un hermano mayor, dos hermanas menores y un gato.',
      'Dos hermanos mayores, una hermana menor y un perro.',
      'Dos hermanos mayores, una hermana menor y un gato.',
    ],
    correctOptionIndex: 2,
  },
  'c-teens-basic-zero-4': {
    regen: true,
    voice: VOICES.SARAH,
    text: "Hi! I love pepperoni pizza and cold lemonade, and I like garlic bread too. I don't like spicy food or hot coffee, so I always order pizza with my friends.",
    question: '¿Qué comida y bebida NO le gustan a la hablante?',
    options: [
      'La comida picante y el café caliente.',
      'La pizza de pepperoni y el pan de ajo.',
      'La limonada fría y el pan de ajo.',
    ],
    correctOptionIndex: 0,
  },
  'c-teens-basic-zero-5': {
    regen: false,
    question: '¿A qué hora suena su alarma entre semana y qué hace después?',
    options: [
      'A las 5:15 AM; se baña y toma jugo de naranja.',
      'A las 5:45 AM; se estira, tiende la cama y toma café.',
      'A las 6:45 AM; tiende la cama y toma café frío.',
    ],
    correctOptionIndex: 1,
  },
  'c-teens-basic-zero-6': {
    regen: false,
    question: '¿Qué ropa lleva puesta la hablante esta noche?',
    options: [
      'Chaqueta azul, jeans negros y tenis blancos.',
      'Chaqueta negra, jeans grises y zapatos negros.',
      'Chaqueta de cuero negra, jeans azules y tenis blancos.',
    ],
    correctOptionIndex: 2,
  },
  'c-teens-basic-zero-7': {
    regen: false,
    question: '¿Qué hace la hablante siempre mientras camina a clase?',
    options: [
      'A veces escucha música pop en español.',
      'Siempre escucha podcasts en inglés para mejorar su oído.',
      'Siempre ve videos en inglés antes de entrar al salón.',
    ],
    correctOptionIndex: 1,
  },
  'c-teens-basic-zero-8': {
    regen: false,
    question: '¿Qué habilidades busca la entrenadora para el equipo de fútbol?',
    options: [
      'Correr, pasar el balón con precisión y comunicarse bien.',
      'Correr rápido, hacer goles de cabeza y entrenar solo.',
      'Tener fuerza física, patear fuerte y jugar en defensa.',
    ],
    correctOptionIndex: 0,
  },
  'c-teens-basic-zero-9': {
    regen: false,
    question: '¿Qué ama hacer la hablante en su tiempo libre?',
    options: [
      'Tocar piano acústico y ver partidas en Discord.',
      'Tocar guitarra eléctrica y transmitir videojuegos en Discord.',
      'Cantar en una banda y grabar videos de cocina.',
    ],
    correctOptionIndex: 1,
  },
  'c-teens-basic-zero-10': {
    regen: false,
    question: '¿Dónde están los audífonos gamer de la hablante?',
    options: [
      'Sobre el escritorio junto al portátil.',
      'Dentro del estante detrás de la cama.',
      'Debajo de la cama en su habitación.',
    ],
    correctOptionIndex: 2,
  },
  'c-teens-basic-zero-11': {
    regen: true,
    voice: VOICES.WILL,
    text: 'Hi, my name is Camilo Vargas. My email address is camilo underscore vargas at gmail dot com. Let me spell that: C - A - M - I - L - O, underscore, V - A - R - G - A - S, at gmail dot com.',
    question: '¿Cuál es el correo electrónico exacto que deletrea Camilo?',
    options: [
      'camilo_vargas@gmail.com',
      'camilo.vargas@gmail.com',
      'camila_vargas@gmail.com',
    ],
    correctOptionIndex: 0,
  },
  'c-teens-basic-zero-12': {
    regen: true,
    voice: VOICES.WILL,
    question: '¿Dónde vive Carlos y cuál es su mayor pasión?',
    options: [
      'Vive en Medellín y su pasión es programar videojuegos.',
      'Vive en Bogotá y su pasión es diseñar páginas web.',
      'Vive en Bogotá y su pasión es programar videojuegos.',
    ],
    correctOptionIndex: 2,
  },
  'c-teens-basic-zero-13': {
    regen: false,
    question: '¿Cómo estará el clima en la tarde y qué deben llevar al colegio?',
    options: [
      'Soleado y caluroso; gafas de sol y botella de agua.',
      'Nublado y lluvioso; chaqueta impermeable y sombrilla.',
      'Ventoso y frío; bufanda y chaqueta de lana.',
    ],
    correctOptionIndex: 1,
  },
  'c-teens-basic-zero-14': {
    regen: true,
    voice: VOICES.SARAH,
    text: 'Good morning class! This notebook is for Math, and these markers are for Art. That door leads to the Science lab, and those tablets on the shelf are for our English project.',
    question: '¿Para qué materia son las tabletas que están en el estante?',
    options: [
      'Para la clase de Matemáticas.',
      'Para la clase de Arte.',
      'Para el proyecto de Inglés.',
    ],
    correctOptionIndex: 2,
  },
  'c-teens-basic-zero-15': {
    regen: false,
    question: '¿Cómo describe la hablante el cabello y los accesorios de Daniel?',
    options: [
      'Cabello corto y rizado negro, y usa gafas negras.',
      'Cabello largo y liso negro, y usa gafas azules.',
      'Cabello corto y rizado café, y usa gorra negra.',
    ],
    correctOptionIndex: 0,
  },
  'c-teens-basic-zero-16': {
    regen: true,
    voice: VOICES.SARAH,
    text: 'Hi everyone! I am Valentina, I am fourteen, and I live in Cali. Today it is sunny, so I am wearing a white t-shirt. In my free time, I love drawing and playing volleyball with my sister!',
    question: '¿Qué ciudad menciona Valentina y qué le gusta hacer con su hermana?',
    options: [
      'Vive en Cali y le gusta dibujar y jugar fútbol.',
      'Vive en Cali y le gusta dibujar y jugar voleibol.',
      'Vive en Medellín y le gusta pintar y jugar voleibol.',
    ],
    correctOptionIndex: 1,
  },

  // =========================================================================
  // LEVEL 1: teens-basic-1 (10 classes, Pre-A1+/A1, keep ALL MP3s, EN Q&A)
  // =========================================================================
  'c-teens-basic-1-1': {
    regen: false,
    question: 'Which personality traits describe Leo, the speaker’s best friend?',
    options: [
      'Creative, friendly, loyal, and loves meeting people.',
      'Quiet, serious, organized, and prefers working alone.',
      'Funny, sporty, shy, and dislikes school projects.',
    ],
    correctOptionIndex: 0,
  },
  'c-teens-basic-1-2': {
    regen: false,
    question: 'Why does the speaker choose a grilled chicken wrap and cold water today?',
    options: [
      'She wants to save money before the weekend match.',
      'The cafeteria ran out of pasta and hot soup.',
      'She has intense soccer training and wants steady energy.',
    ],
    correctOptionIndex: 2,
  },
  'c-teens-basic-1-3': {
    regen: false,
    question: 'How did Valentina feel earlier, and why does the speaker feel proud now?',
    options: [
      'Valentina was excited, and they won first place.',
      'Valentina was nervous, and they finished the science project on time.',
      'Valentina was tired, and the teacher moved the deadline.',
    ],
    correctOptionIndex: 1,
  },
  'c-teens-basic-1-4': {
    regen: false,
    question: 'Why do so many students love Friday afternoon at school?',
    options: [
      'Because school ends right after the morning bell.',
      'Because they eat lunch in the main courtyard.',
      'Because they have robotics and art workshops.',
    ],
    correctOptionIndex: 2,
  },
  'c-teens-basic-1-5': {
    regen: false,
    question: 'According to the speaker, how do successful students review for exams?',
    options: [
      'They review flashcards patiently and practice problems hard.',
      'They memorize pages quickly right before the test.',
      'They ask friends for notes instead of practicing.',
    ],
    correctOptionIndex: 0,
  },
  'c-teens-basic-1-6': {
    regen: false,
    question: 'What does the speaker need to do before the picnic by the lake?',
    options: [
      'Ride her bike around the park twice.',
      'Finish her science assignment before noon.',
      'Meet her friends at school early on Saturday.',
    ],
    correctOptionIndex: 1,
  },
  'c-teens-basic-1-7': {
    regen: false,
    question: 'Which items are missing from the fridge for the afternoon recipe?',
    options: [
      'Fresh strawberries and artisan cheese.',
      'An avocado and a bag of flour.',
      'Some eggs and milk.',
    ],
    correctOptionIndex: 2,
  },
  'c-teens-basic-1-8': {
    regen: false,
    question: 'Where do you turn to reach the main library?',
    options: [
      'Turn right at the traffic lights after two blocks.',
      'Turn left at the bookstore before the green park.',
      'Go straight for four blocks past the park.',
    ],
    correctOptionIndex: 0,
  },
  'c-teens-basic-1-9': {
    regen: false,
    question: 'According to the directions, why should you avoid the subway station?',
    options: [
      'It is closed for repairs this afternoon.',
      'It is too crowded, so go past the coffee shop.',
      'Scooters are banned on the pedestrian bridge.',
    ],
    correctOptionIndex: 1,
  },
  'c-teens-basic-1-10': {
    regen: false,
    question: 'What does the speaker ask to confirm during the phone call?',
    options: [
      'Whether student tickets include lunch in the package.',
      'Whether the park opens on Sunday morning instead.',
      'Whether there is a discount for six adult tickets.',
    ],
    correctOptionIndex: 0,
  },

  // =========================================================================
  // LEVEL 2: teens-basic-2 (10 classes, A2.1, regen 3 MP3s)
  // =========================================================================
  'c-teens-basic-2-1': {
    regen: false,
    question: 'According to the speaker, what does a wild jaguar usually do if it spots people?',
    options: [
      'It follows the trail back toward the deep river.',
      'It avoids them and disappears into the trees.',
      'It stays near the rangers to look for food.',
    ],
    correctOptionIndex: 1,
  },
  'c-teens-basic-2-2': {
    regen: false,
    question: 'What is located right above the adjustable desk?',
    options: [
      'Two wooden shelves for books and plants.',
      'A large window facing the dark street.',
      'A wide closet with organized cable boxes.',
    ],
    correctOptionIndex: 0,
  },
  'c-teens-basic-2-3': {
    regen: false,
    question: 'How long does the subway take to reach Plaza Station, and what should you avoid?',
    options: [
      'Forty minutes; avoid the green feeder bus.',
      'Ten minutes; avoid walking the four blocks.',
      'Fifteen minutes; avoid taxis during rush hour.',
    ],
    correctOptionIndex: 2,
  },
  'c-teens-basic-2-4': {
    regen: true,
    voice: VOICES.SARAH,
    text: 'When I graduate, I want to be a software developer because I love solving problems and building apps. My cousin wants to be a marine biologist and work near the coast, while my best friend wants to be a chef in a modern restaurant.',
    question: 'What career does the speaker want, and why?',
    options: [
      'Software developer, because she loves solving problems and building apps.',
      'Marine biologist, because she wants to work near the coast.',
      'Chef, because she enjoys designing menus in modern restaurants.',
    ],
    correctOptionIndex: 0,
  },
  'c-teens-basic-2-5': {
    regen: false,
    question: 'What changed for Lucas between age twelve and today?',
    options: [
      'He used to sing on stage, but now prefers writing lyrics.',
      'He couldn’t play complex chords, but now performs confidently.',
      'He learned piano quickly, but still avoids large crowds.',
    ],
    correctOptionIndex: 1,
  },
  'c-teens-basic-2-6': {
    regen: false,
    question: 'Which rule is optional advice rather than a strict school requirement?',
    options: [
      'Arriving at school before 7:00 AM.',
      'Submitting weekly homework on the online portal.',
      'Forming study groups to explain concepts aloud.',
    ],
    correctOptionIndex: 2,
  },
  'c-teens-basic-2-7': {
    regen: true,
    voice: VOICES.WILL,
    text: "Maintaining peak athletic performance is all about daily balance. First, make sure you drink enough water every day, because dehydration causes fatigue. Second, don't eat too much junk food or drink too many sugary energy drinks before training, because they cause an energy crash halfway through practice. Finally, get enough sleep every night to recover your muscles.",
    question: 'According to Coach Martinez, why should athletes avoid sugary energy drinks before training?',
    options: [
      'Because they prevent proper muscle recovery at night.',
      'Because they cause an energy crash halfway through practice.',
      'Because they immediately cause severe dehydration.',
    ],
    correctOptionIndex: 1,
  },
  'c-teens-basic-2-8': {
    regen: false,
    question: 'What activity is suggested right after the escape room challenge?',
    options: [
      'Meeting at the fountain before buying transit cards.',
      'Heading home before rush hour starts at the mall.',
      'Getting bubble tea and hanging out at the skatepark.',
    ],
    correctOptionIndex: 2,
  },
  'c-teens-basic-2-9': {
    regen: false,
    question: 'What slight criticism did the host mention about the sci-fi movie?',
    options: [
      'Some plot twists felt a bit predictable.',
      'The soundtrack sounded too quiet during action scenes.',
      'The CGI visual effects looked rushed on big screens.',
    ],
    correctOptionIndex: 0,
  },
  'c-teens-basic-2-10': {
    regen: true,
    voice: VOICES.SARAH,
    text: "Welcome to our final Level Two podcast! Last year I couldn't describe my city routes in English, and I felt shy speaking aloud. Now I can explain how to take the subway, review my favorite sci-fi series, and organize plans with friends. How about grabbing smoothies this Saturday after the cinema? Let's celebrate together!",
    question: 'What progress does the host highlight, and what does she suggest for Saturday?',
    options: [
      'She learned to code; she suggests visiting the subway museum.',
      'She stopped watching sci-fi; she suggests staying home to read.',
      'She can now give directions and plans; she suggests smoothies after cinema.',
    ],
    correctOptionIndex: 2,
  },

  // =========================================================================
  // LEVEL 3: teens-basic-3 (10 classes, A2.1–A2.2, regen 1 MP3)
  // =========================================================================
  'c-teens-basic-3-1': {
    regen: false,
    question: 'Which advantage does the standard phone have over the Pro model?',
    options: [
      'It is lighter and takes sharper nighttime photos.',
      'It is cheaper and matches the Pro’s battery life.',
      'It charges twice as fast and runs heavier games.',
    ],
    correctOptionIndex: 1,
  },
  'c-teens-basic-3-2': {
    regen: false,
    question: 'How deep is the deepest underwater trench mentioned in the showcase?',
    options: [
      'Forty-four kilometers below the ocean surface.',
      'Eleven hundred meters below sea level.',
      'Eleven thousand meters underwater.',
    ],
    correctOptionIndex: 2,
  },
  'c-teens-basic-3-3': {
    regen: false,
    question: 'What happens at midnight on December 31st according to the tradition?',
    options: [
      'People eat twelve grapes and run around the block with suitcases.',
      'Families light candles on the balcony for good travel luck.',
      'Friends trade twelve small gifts inside the living room.',
    ],
    correctOptionIndex: 0,
  },
  'c-teens-basic-3-4': {
    regen: false,
    question: 'What is the speaker going to do during the upcoming school break?',
    options: [
      'Coach a youth team for the regional soccer match.',
      'Enroll in a digital animation workshop.',
      'Cancel the trip because of heavy afternoon storms.',
    ],
    correctOptionIndex: 1,
  },
  'c-teens-basic-3-5': {
    regen: false,
    question: 'What was Sofia doing at 7:00 PM when the blackout began?',
    options: [
      'Studying for her history exam in her room.',
      'Cooking dinner with her parents in the kitchen.',
      'Chatting with her friends.',
    ],
    correctOptionIndex: 2,
  },
  'c-teens-basic-3-6': {
    regen: false,
    question: 'What happened right before the jogger returned the fallen phone?',
    options: [
      'A friendly dog was sniffing the phone on the grass.',
      'A cyclist picked it up near the electric scooter.',
      'The speaker stopped riding to check her backpack.',
    ],
    correctOptionIndex: 0,
  },
  'c-teens-basic-3-7': {
    regen: false,
    question: 'At what age did Shakira compose her very first song?',
    options: [
      'At four years old.',
      'At eight years old.',
      'At twelve years old.',
    ],
    correctOptionIndex: 1,
  },
  'c-teens-basic-3-8': {
    regen: false,
    question: 'How did the speaker find out where her missing backpack was?',
    options: [
      'The mall security desk called to return it.',
      'She walked back to the parking lot and saw it.',
      'Her brother called to say it was inside his car.',
    ],
    correctOptionIndex: 2,
  },
  'c-teens-basic-3-9': {
    regen: false,
    question: 'Why does the student ask for two extra minutes during the presentation?',
    options: [
      'Her laptop screen froze and she needs to restart it.',
      'Her slides disappeared and she has to email them again.',
      'Her projector cable broke during the teacher’s demo.',
    ],
    correctOptionIndex: 0,
  },
  'c-teens-basic-3-10': {
    regen: true,
    voice: VOICES.SARAH,
    text: 'Last weekend was amazing! On Saturday morning, I walked to the neighborhood park and played basketball with my cousins. In the afternoon, we visited my grandparents and watched an old comedy movie together.',
    question: 'Listen carefully to the past verbs. Which verb adds an extra /ɪd/ syllable?',
    options: ['walked', 'played', 'visited'],
    correctOptionIndex: 2,
  },

  // =========================================================================
  // LEVEL 4: teens-basic-4 (10 classes, B1 Threshold, regen 4 MP3s)
  // =========================================================================
  'c-teens-basic-4-1': {
    regen: true,
    voice: VOICES.SARAH,
    text: 'Many people assume multiple-choice grammar exams are the fairest way to evaluate English. While written tests measure basic accuracy, from my perspective they rarely show if a student can actually communicate under pressure. That is why practical presentations and team debates reveal true fluency much more effectively than memorizing answer sheets.',
    question: 'What is the speaker’s nuanced view on written grammar exams?',
    options: [
      'They accurately measure fluency better than live presentations.',
      'They check basic accuracy but fail to show real communication.',
      'They should be eliminated because accuracy is never useful.',
    ],
    correctOptionIndex: 1,
  },
  'c-teens-basic-4-2': {
    regen: false,
    question: 'Which two habits does the doctor recommend for waking up energized?',
    options: [
      'Stop using screens 30 min before bed and skip late coffee.',
      'Drink coffee before 7:00 PM and dim screen brightness.',
      'Sleep 30 min earlier and check messages only at 5:00 PM.',
    ],
    correctOptionIndex: 0,
  },
  'c-teens-basic-4-3': {
    regen: true,
    voice: VOICES.WILL,
    text: "Before you start the quest, remember how the game mechanics work. If your energy bar drops below twenty percent, your character moves half as fast. When you combine copper ore with a blue crystal, the workshop instantly crafts a protective shield. Finally, if your connection drops mid-level, the system saves your score automatically.",
    question: 'In the game briefing, what happens when you combine copper ore and a blue crystal?',
    options: [
      'Your character immediately doubles its running speed.',
      'The game pauses and backs up your current level score.',
      'The workshop automatically builds a protective shield.',
    ],
    correctOptionIndex: 2,
  },
  'c-teens-basic-4-4': {
    regen: false,
    question: 'Why does the speaker say "BRB" in the voice note?',
    options: [
      'She wants to reboot her wifi router to fix heavy lag.',
      'She needs five minutes to update the tournament server.',
      'She lost audio and has to reconnect her headset.',
    ],
    correctOptionIndex: 0,
  },
  'c-teens-basic-4-5': {
    regen: true,
    voice: VOICES.WILL,
    text: 'Listen closely, team! If we skip our warm-up drills today, we will risk injuries before Saturday’s semifinal. On the other hand, if everyone communicates early on defense, we will cut off their fast breaks. And if we keep playing with discipline and trust each other, we will lift that championship trophy together!',
    question: 'What specific risk does the coach warn about if the team skips warm-up drills?',
    options: [
      'The other team will dominate every fast break.',
      'Players could get injured before Saturday’s semifinal.',
      'The coach will cancel their spot in the final.',
    ],
    correctOptionIndex: 1,
  },
  'c-teens-basic-4-6': {
    regen: false,
    question: 'What would the speaker definitely do if she won a million dollars?',
    options: [
      'Save it all and learn to fly over her city.',
      'Open a modern studio and travel alone for a year.',
      'Buy a modern house for her family and travel with friends.',
    ],
    correctOptionIndex: 2,
  },
  'c-teens-basic-4-7': {
    regen: false,
    question: 'Where is everyone waiting according to the speaker?',
    options: [
      'Outside in the courtyard for the festival.',
      'Inside the empty classroom down the hall.',
      'Walking near the lockers looking for clues.',
    ],
    correctOptionIndex: 0,
  },
  'c-teens-basic-4-8': {
    regen: false,
    question: 'According to the tournament rules, which item is optional to bring?',
    options: [
      'Official team jerseys.',
      'Your own game controllers.',
      'Respectful behavior in the match chat.',
    ],
    correctOptionIndex: 1,
  },
  'c-teens-basic-4-9': {
    regen: false,
    question: 'What must applicants send before Friday at 5:00 PM?',
    options: [
      'Their passport copy and tuition payment receipt.',
      'Their personal essay and contact phone number.',
      'Their high school transcript and recommendation letter.',
    ],
    correctOptionIndex: 2,
  },
  'c-teens-basic-4-10': {
    regen: true,
    voice: VOICES.SARAH,
    text: 'Welcome to our student leadership briefing! If we coordinate properly this semester, our community recycling project will double its impact. In my view, strong leaders listen carefully before proposing solutions. Could everyone please send your team budget summary by Thursday afternoon? If we finalize it early, we will present confidently to the school board.',
    question: 'What should teams submit by Thursday afternoon, and why?',
    options: [
      'Their budget summary, so they can present early to the board.',
      'Their final recycling data, to double the semester goals.',
      'Their signed permission slips, to join the leadership team.',
    ],
    correctOptionIndex: 0,
  },

  // =========================================================================
  // LEVELS 5-7: teens-inter (12 classes, B1-B2, regen 11 MP3s; keep inter-4)
  // =========================================================================
  'c-teens-inter-1': {
    regen: true,
    voice: VOICES.WILL,
    text: "Over the past two years, I have already visited three South American countries to document local wildlife. I have climbed trails in Peru and photographed birds in Ecuador, which taught me so much about conservation. However, I haven't seen the Amazon rainforest yet. Have you ever slept inside a jungle reserve? That expedition is definitely next on my list!",
    question: 'Which experience is still on the speaker’s bucket list?',
    options: [
      'Photographing rare birds in the mountains of Ecuador.',
      'Camping overnight in a remote Peruvian trail.',
      'Seeing the Amazon rainforest in person.',
    ],
    correctOptionIndex: 2,
  },
  'c-teens-inter-2': {
    regen: true,
    voice: VOICES.JESSICA,
    text: "Hey everyone! Crazy update: I just ran into Felipe near the coffee shop, and we started catching up about the science fair. Turns out he's totally burned out from studying, so we decided to call it a day and hang out at my place to play co-op games. If you're down to swing by after six, bring snacks and let me know!",
    question: 'Why did the speaker and Felipe change their evening plans?',
    options: [
      'Felipe felt exhausted from studying and needed to unwind.',
      'The coffee shop closed early before they could meet.',
      'Their science fair presentation got moved to next week.',
    ],
    correctOptionIndex: 0,
  },
  'c-teens-inter-3': {
    regen: true,
    voice: VOICES.ROGER,
    text: "Hold on before we knock on the chemistry lab door. The lights are still bright at eight in the evening, and I can hear quiet jazz playing inside. Mr. Gomez can't have gone home already because his briefcase is right by the sink. He must be wrapping up tomorrow's fair demo, though he might just be waiting for the janitor.",
    question: 'Which clue makes the speaker certain Mr. Gomez has NOT left yet?',
    options: [
      'The hallway cameras recorded him entering at seven.',
      'His briefcase is still sitting beside the lab sink.',
      'The janitor explicitly told them he was staying late.',
    ],
    correctOptionIndex: 1,
  },
  'c-teens-inter-4': {
    regen: false,
    question: 'What alternative transport would the speaker have taken to avoid the traffic?',
    options: [
      'The metro instead of taking the highway bus.',
      'A taxi along the faster side avenue.',
      'Her bike to arrive earlier for the match.',
    ],
    correctOptionIndex: 0,
  },
  'c-teens-inter-5': {
    regen: true,
    voice: VOICES.SARAH,
    text: 'Before announcing the judges’ score, I want to commend both teams for keeping the discussion respectful. While Team A made a persuasive case for faster AI adoption in classrooms, they overlooked privacy risks. On the other hand, Team B raised valid ethical concerns about student focus, even though their alternative proposal lacked concrete timelines. Balancing both perspectives is key.',
    question: 'What weakness did the moderator point out in Team B’s argument?',
    options: [
      'They failed to discuss student privacy or ethics.',
      'Their counter-proposal lacked clear implementation timelines.',
      'They sounded disrespectful toward Team A’s evidence.',
    ],
    correctOptionIndex: 1,
  },
  'c-teens-inter-6': {
    regen: true,
    voice: VOICES.JESSICA,
    text: "Welcome back to Global Teen Spotlight, the podcast where young innovators share real solutions. Today we're talking to Mateo from Barranquilla, who built a solar water filter for his neighborhood school. Later in the show, we'll reveal how you can apply for our summer maker grant. Don't forget to hit subscribe and stay tuned right after this short break!",
    question: 'What topic will the podcast cover right after the break?',
    options: [
      'How listeners can apply for a summer maker grant.',
      'A tutorial on installing solar panels on rooftops.',
      'An interview with the school principal in Barranquilla.',
    ],
    correctOptionIndex: 0,
  },
  'c-teens-inter-7': {
    regen: true,
    voice: VOICES.WILL,
    text: "Music has been part of my routine for almost my whole life. I've been playing the electric guitar since I was ten, and lately I've been practicing jazz chords every evening. Our band has been writing original songs for three years now, and we've already recorded two live demos this semester, though we haven't released the full album yet.",
    question: 'What distinguishes what the band HAS finished from what is still ongoing?',
    options: [
      'They finished the album but haven’t played live yet.',
      'They recorded two demos, while writing songs for three years.',
      'They began learning guitar three years ago and finished jazz.',
    ],
    correctOptionIndex: 1,
  },
  'c-teens-inter-8': {
    regen: true,
    voice: VOICES.ROGER,
    text: "I rarely recommend indie films without a warning, yet last night I stumbled across a sci-fi thriller that completely caught me off guard. The opening drags a bit while the crew sets up the mission, so don't give up early. Once the power fails, the lead actor carries the tension, and the director pulls off an ending nobody sees coming.",
    question: 'Why does the reviewer warn listeners not to stop watching early?',
    options: [
      'The first scenes drag slightly before the twist kicks in.',
      'The soundtrack starts quiet until the credits roll.',
      'The main actor doesn’t appear until the final ten minutes.',
    ],
    correctOptionIndex: 0,
  },
  'c-teens-inter-9': {
    regen: true,
    voice: VOICES.SARAH,
    text: "Look closely at the front hallway before we jump to conclusions. The deadbolt shows zero scratches, so nobody could have forced the lock open. A spare key wasn't missing either, because the backup copy is still taped inside the garage. Therefore, the courier must have slipped the envelope through the narrow mail slot just before noon.",
    question: 'Why does the investigator rule out someone using the spare key?',
    options: [
      'The delivery courier didn’t know where the garage was.',
      'The backup key is still untouched inside the garage.',
      'The lock had scratches showing forced entry instead.',
    ],
    correctOptionIndex: 1,
  },
  'c-teens-inter-10': {
    regen: true,
    voice: VOICES.WILL,
    text: "Here's our contingency plan for tomorrow's robotics heat. As soon as the green signal flashes, our rover will enter the autonomous maze. However, it won't turn right at the ramp unless the infrared distance sensor detects the wall cleanly. In case the arena spotlights blind the camera, switch to the manual backup controller immediately to save the run.",
    question: 'When should the team switch to manual backup control?',
    options: [
      'Right before the green starting signal flashes.',
      'Whenever the robot fails to climb the side ramp.',
      'If bright arena lights interfere with the camera.',
    ],
    correctOptionIndex: 2,
  },
  'c-teens-inter-11': {
    regen: true,
    voice: VOICES.ROGER,
    text: "While it is understandable that delegations want immediate victories, real diplomacy rarely happens through absolute demands. Nevertheless, delaying compromise carries its own steep price for coastal towns facing rising tides. Our shared goal is not scoring debating points, but building durable accords where smaller nations retain a voice alongside major economies.",
    question: 'What core warning does the envoy deliver about delaying compromise?',
    options: [
      'Smaller nations will leave the summit before voting begins.',
      'Coastal communities face serious consequences while talks stall.',
      'Major economies will stop funding debate programs altogether.',
    ],
    correctOptionIndex: 1,
  },
  'c-teens-inter-12': {
    regen: true,
    voice: VOICES.SARAH,
    text: "When the committee reviewed over four hundred scholarship interviews, one candidate stood out for how clearly he framed his impact. Rather than listing grades, he described a concrete shortage of coding clubs in his town, the budget hurdles he faced, and how he eventually mentored sixty peers. That blend of humility, measurable results, and poise sealed the award.",
    question: 'What specifically impressed the committee most during the candidate’s interview?',
    options: [
      'He shared a concrete problem, obstacles, and measurable mentoring results.',
      'He ranked first in math across four hundred national applicants.',
      'He had already studied coding abroad at two universities.',
    ],
    correctOptionIndex: 0,
  },

  // =========================================================================
  // LEVEL 8: teens-advanced (10 classes, C1, regen ALL 10 MP3s)
  // =========================================================================
  'c-teens-advanced-1': {
    regen: true,
    voice: VOICES.BELLA,
    text: "Good evening, listeners. Earlier today, the student council announced that the annual cultural gala would move from the courtyard to the main auditorium due to heavy rain forecasts. Organizers also explained that students who had already bought tickets wouldn't need to exchange them. Meanwhile, the choir director warned attendees not to arrive after six thirty because doors will shut promptly for recording.",
    question: 'What change did the council announce, and what must ticket holders do?',
    options: [
      'The gala was canceled; ticket holders must request refunds.',
      'The venue moved indoors; existing tickets stay valid as issued.',
      'The start time shifted to 6:30; students must swap tickets.',
    ],
    correctOptionIndex: 1,
  },
  'c-teens-advanced-2': {
    regen: true,
    voice: VOICES.LIAM,
    text: "The interview panel was way more probing than I expected. First, they asked me why I had pivoted from robotics to environmental engineering after tenth grade. Then the chairwoman inquired whether my recycling app had actually lowered waste at my school. Before letting me go, she advised me not to gloss over failed prototypes when presenting future proposals.",
    question: 'What key piece of advice did the chairwoman give the candidate at the end?',
    options: [
      'Avoid mentioning setbacks when pitching to donors.',
      'Switch back to robotics if environmental grants shrink.',
      'Be honest about prototypes that failed during testing.',
    ],
    correctOptionIndex: 2,
  },
  'c-teens-advanced-3': {
    regen: true,
    voice: VOICES.ROGER,
    text: "On today's tech briefing, we spotlight Dr. Elena Rodriguez, whose latest paper appeared in Nature last spring. Her team designed a portable quantum sensor which detects underground aquifers in drought-prone regions without invasive drilling. What really excites geologists is the small farm town in Boyaca where early field trials cut water-mapping expenses by nearly forty percent.",
    question: 'Why did the field trials in Boyaca draw so much attention from geologists?',
    options: [
      'Mapping underground water became much cheaper without drilling.',
      'The sensor created clean drinking water directly from soil.',
      'They were the first tests funded exclusively by Nature.',
    ],
    correctOptionIndex: 0,
  },
  'c-teens-advanced-4': {
    regen: true,
    voice: VOICES.SARAH,
    text: "This compact search-and-rescue drone was engineered by university students in Bogota specifically for foggy Andean peaks. The frame is printed from lightweight recycled carbon, while its thermal optics are calibrated to spot body heat through dense canopy. Unlike conventional quadcopters, the batteries are recharged via foldable solar sleeves, which extends field missions from twenty minutes to nearly two hours.",
    question: 'How does the solar sleeve feature change the drone’s rescue capability?',
    options: [
      'It enables night vision through thick mountain fog.',
      'It prevents the recycled carbon frame from overheating.',
      'It extends mission time from twenty minutes to almost two hours.',
    ],
    correctOptionIndex: 2,
  },
  'c-teens-advanced-5': {
    regen: true,
    voice: VOICES.BELLA,
    text: "In this morning's briefing, agency engineers confirmed that the lunar research outpost will be assembled in phases before twenty twenty-eight. Crucially, oxygen-extraction chambers have already been validated under simulated regolith conditions, cutting cargo weight requirements dramatically. However, full crewed deployment cannot be greenlit until radiation shielding trials are completed aboard next year's uncrewed orbiter.",
    question: 'What milestone must still be completed before astronauts can stay at the base?',
    options: [
      'Testing oxygen extraction under simulated lunar soil.',
      'Validating radiation shielding on an uncrewed orbiter.',
      'Delivering all construction phases simultaneously in 2028.',
    ],
    correctOptionIndex: 1,
  },
  'c-teens-advanced-6': {
    regen: true,
    voice: VOICES.SARAH,
    text: "When I got rejected from the regional art competition, I felt completely crushed and almost threw in the towel. Looking back, though, that setback turned out to be a blessing in disguise. Instead of chasing judges' approval, I started learning three-D illustration from scratch, which eventually landed me my first freelance gig before graduation. Sometimes losing keeps you on the right track.",
    question: 'What does the speaker mean by calling the rejection "a blessing in disguise"?',
    options: [
      'It pushed her to develop skills that opened better opportunities.',
      'It proved the competition judges were biased against beginners.',
      'It convinced her to stop pursuing art until after college.',
    ],
    correctOptionIndex: 0,
  },
  'c-teens-advanced-7': {
    regen: true,
    voice: VOICES.LIAM,
    text: "At two in the morning, our primary cloud host crashed right before a major client launch. Panic could have derailed everything, yet our engineers stepped up immediately. While Sofia ironed out corrupted cache tokens, Mateo hammered out a manual failover routing script with the vendor. By sunrise, traffic ran smoothly again—and the client never noticed a single dropped request.",
    question: 'What best summarizes the outcome of the engineering team’s emergency response?',
    options: [
      'They delayed the launch until the vendor replaced the servers.',
      'They solved the outage quietly so clients experienced no disruption.',
      'They shut down caching permanently to keep traffic flowing.',
    ],
    correctOptionIndex: 1,
  },
  'c-teens-advanced-8': {
    regen: true,
    voice: VOICES.ROGER,
    text: "Adjudicating this AI ethics final was exceptionally tight. Granted that the opposition delivered sharper rhetorical polish and kept the audience engaged, persuasive style alone cannot outweigh flawed premises. The proposition team carried the decision because they backed their warnings about hiring bias with replicated datasets, whereas their rivals leaned heavily on hypothetical worst-case scenarios without comparable evidence.",
    question: 'Why did strong speaking style NOT secure victory for the opposition?',
    options: [
      'They exceeded their speaking time during the final rebuttal.',
      'They ignored the judges’ questions about hiring automation.',
      'Their polish lacked the replicated evidence presented by the rivals.',
    ],
    correctOptionIndex: 2,
  },
  'c-teens-advanced-9': {
    regen: true,
    voice: VOICES.BELLA,
    text: "Had governments poured serious capital into solar and geothermal grids three decades ago, today's energy transition would feel far less disruptive. Instead, short-term electoral cycles rewarded fossil-fuel subsidies while storage research stalled. We cannot rewind the clock, yet if regional coalitions align industrial policy right now, emerging economies will still leapfrog legacy coal infrastructure over the next decade.",
    question: 'According to the speaker, what past factor delayed clean energy storage research?',
    options: [
      'Short-term political cycles favoring fossil-fuel subsidies.',
      'Lack of engineering interest in geothermal turbines.',
      'Global coalitions rejecting regional industrial policy.',
    ],
    correctOptionIndex: 0,
  },
  'c-teens-advanced-10': {
    regen: true,
    voice: VOICES.ROGER,
    text: "Before voting on the half-million-dollar grant, our board scrutinized every applicant's books. While several startups pitched flashier apps, EcoTech Colombia stood apart for disciplined fiscal audits and honest retention metrics from rural clinics. Even more compelling, when questioned on scaling bottlenecks, their youth director openly admitted supply risks and laid out a realistic phased rollout instead of empty promises.",
    question: 'What quality most set EcoTech’s youth director apart during Q&A?',
    options: [
      'Offering the flashiest app interface among all finalists.',
      'Acknowledging real supply risks with a phased rollout plan.',
      'Guaranteeing immediate nationwide clinic coverage without hurdles.',
    ],
    correctOptionIndex: 1,
  },

  // =========================================================================
  // LEVEL 9: teens-elite (11 classes, C1+, regen ALL 11 MP3s)
  // =========================================================================
  'c-teens-elite-1': {
    regen: true,
    voice: VOICES.ROGER,
    text: "Investors often overestimate next quarter while underestimating a decade. By twenty thirty-two, hybrid quantum solvers will likely have cracked protein-folding bottlenecks that paralyze today's drug pipelines. Around the same horizon, autonomous submersibles will be mapping deep-ocean thermal vents beneath Europa's icy crust. The founders winning that era won't be chasing hype cycles; they'll be patiently engineering reliable hardware tolerances today.",
    question: 'What mindset separates winning founders in the speaker’s forecast?',
    options: [
      'Prioritizing quarterly hype to attract early speculation.',
      'Ignoring biology to focus exclusively on space probes.',
      'Building durable engineering patiently for a decade-long horizon.',
    ],
    correctOptionIndex: 2,
  },
  'c-teens-elite-2': {
    regen: true,
    voice: VOICES.BELLA,
    text: "In our post-mortem review, one decision dwarfs every other variable. Had we kept manufacturing custom tablets when chip lead times tripled, we would have burned our runway before shipping unit five hundred. Pivoting to cloud diagnostic software felt bruising to the hardware team, yet had we hesitated six more weeks, we wouldn't be serving clinics across four countries today.",
    question: 'What does the speaker imply would have happened without the pivot?',
    options: [
      'The company would have run out of cash before scaling.',
      'Chip lead times would have improved after six weeks.',
      'Clinics abroad would still have purchased custom tablets.',
    ],
    correctOptionIndex: 0,
  },
  'c-teens-elite-3': {
    regen: true,
    voice: VOICES.LIAM,
    text: "People remember sleek laptops and dramatic launch stages, yet those headlines miss what actually endured. It wasn't sheer engineering horsepower that reshaped personal computing—plenty of rivals built faster chips first. What truly shifted the market was an obsessive refusal to ship cluttered tools that intimidated ordinary people. Great leaders rarely leave behind mere gadgets; they leave behind higher standards for craft.",
    question: 'Why did faster competitors fail to achieve the same market shift?',
    options: [
      'They spent too little on dramatic launch events.',
      'They lacked the focus on simple, approachable design craft.',
      'They refused to partner with consumer laptop brands.',
    ],
    correctOptionIndex: 1,
  },
  'c-teens-elite-4': {
    regen: true,
    voice: VOICES.ROGER,
    text: "In fifteen years adjudicating parliamentary finals, seldom have I heard a bench pivot under pressure with such surgical calm. When challenged on enforcement gaps, the speaker didn't retreat into slogans. Not only did she acknowledge legitimate skepticism from civil-liberties groups, she reframed the entire motion around independent auditing—leaving the opposition scrambling to answer a standard they had previously praised.",
    question: 'How did the speaker neutralize the opposition’s criticism on enforcement?',
    options: [
      'By dismissing civil-liberties groups as overly skeptical.',
      'By repeating her opening slogan more forcefully.',
      'By shifting the focus to independent auditing standards.',
    ],
    correctOptionIndex: 2,
  },
  'c-teens-elite-5': {
    regen: true,
    voice: VOICES.BELLA,
    text: "Reporters keep pressing for a dramatic deadline, yet diplomacy rarely yields to ultimatums. It is widely believed among mediators that both delegations welcome a phased framework. Still, I would venture to suggest that trust remains fragile over border verification timelines. If we move cautiously and preserve discreet backchannels, an interim accord looks achievable before the end of the quarter.",
    question: 'What issue does the envoy identify as still delicate despite optimism?',
    options: [
      'Disagreements surrounding border verification timelines.',
      'Public pressure to release an ultimatum right away.',
      'Complete refusal from both sides to meet discreetly.',
    ],
    correctOptionIndex: 0,
  },
  'c-teens-elite-6': {
    regen: true,
    voice: VOICES.SARAH,
    text: "Automated tutors undoubtedly compress the time required to drill syntax or synthesize dense readings. Nevertheless, universities mistake speed for education when they treat algorithms as substitutes for mentors. Although machine feedback scales effortlessly, intellectual courage and ethical judgment only emerge through dialogue with teachers who challenge our assumptions. Efficiency should clear space for mentorship, never quietly replace it.",
    question: 'What proper role should AI tools play in universities according to the speaker?',
    options: [
      'Replacing faculty feedback on syntax and ethics alike.',
      'Freeing time for deeper human mentorship and dialogue.',
      'Slowing down reading assignments to build student patience.',
    ],
    correctOptionIndex: 1,
  },
  'c-teens-elite-7': {
    regen: true,
    voice: VOICES.ROGER,
    text: "Many promising science posters collapse under scrutiny once sample controls are examined. What distinguished this project wasn't merely the headline ninety-eight percent reduction in plastic residue. Rather, the students ran a double-blind protocol across three water sources, disclosed two inconclusive early trials, and cited rival studies accurately. That methodological candor convinced the panel their findings could withstand replication.",
    question: 'What convinced the panel that the findings were scientifically reliable?',
    options: [
      'Reporting a flawless 98% drop without mentioning failed trials.',
      'Testing one controlled water source with exclusive new citations.',
      'Running double-blind controls and honestly disclosing early setbacks.',
    ],
    correctOptionIndex: 2,
  },
  'c-teens-elite-8': {
    regen: true,
    voice: VOICES.BELLA,
    text: "Order, please. The motion to amend our environmental procurement bylaws has been properly moved and seconded. Before voting, note that the treasurer moved an amendment requiring third-party carbon disclosures only on contracts exceeding fifty thousand dollars, easing compliance for local suppliers. Those in favor of the amended motion, signify by saying Aye; opposed, Nay. The Ayes have it unanimously.",
    question: 'What practical effect does the treasurer’s amendment have?',
    options: [
      'It eases reporting burdens for smaller local suppliers.',
      'It blocks local suppliers from bidding on large contracts.',
      'It cancels carbon disclosures across the entire organization.',
    ],
    correctOptionIndex: 0,
  },
  'c-teens-elite-9': {
    regen: true,
    voice: VOICES.LIAM,
    text: "Reporter: Critics say your breach exposed millions of accounts. Spokesperson: I completely understand why customers are anxious whenever security headlines appear. However, let's separate speculation from verified forensics. What an independent audit unequivocally confirmed yesterday is that our zero-trust encryption repelled the intrusion attempt before any core database was accessed. Our immediate priority is publishing the full technical report tomorrow morning.",
    question: 'How does the spokesperson handle the hostile question about leaked accounts?',
    options: [
      'Admits a partial leak while blaming an external cloud vendor.',
      'Acknowledges concern, then cites the audit showing data stayed safe.',
      'Declines to comment until next quarter’s security review.',
    ],
    correctOptionIndex: 1,
  },
  'c-teens-elite-10': {
    regen: true,
    voice: VOICES.SARAH,
    text: "Top-line growth alone stopped impressing seed investors two years ago. We are backing this team's one point five million dollar round because their unit economics hold up under stress. Their customer lifetime value sits at four point two to one against acquisition cost, gross margins hover near eighty percent, and monthly churn stayed flat even after they trimmed marketing discounts.",
    question: 'What proved the startup’s business model did NOT rely solely on heavy discounts?',
    options: [
      'Customer acquisition costs doubled during peak growth.',
      'Investors agreed to increase marketing subsidies immediately.',
      'Churn stayed flat even after promotional discounts were cut.',
    ],
    correctOptionIndex: 2,
  },
  'c-teens-elite-11': {
    regen: true,
    voice: VOICES.ROGER,
    text: "Founders often imagine venture syndicates sign term sheets because a slide deck feels visionary. In reality, conviction happens when story and skepticism align. This two million dollar check reflects months of quiet diligence: customer renewals remained rock-solid, proprietary training data created a moat bigger rivals couldn't clone quickly, and the founders answered hard governance questions without defensiveness.",
    question: 'What specific barrier made it hard for larger competitors to copy this startup?',
    options: [
      'Its proprietary training data moat.',
      'Its lower pricing strategy during fundraising.',
      'Its flashy visionary keynote deck.',
    ],
    correctOptionIndex: 0,
  },

  // =========================================================================
  // LEVEL 10: teens-masters (10 classes, C2, regen ALL 10 MP3s — diverse genres!)
  // =========================================================================
  'c-teens-masters-1': {
    regen: true,
    voice: VOICES.LIAM,
    text: "Madam Speaker, the opposition traps this chamber in a false dichotomy, insisting we must choose between breakneck innovation and basic civic safety. History flatly contradicts that premise. Aviation thrived only once standardized black boxes and air-traffic mandates earned public trust. When we weigh uncertain short-term delays against irreversible systemic harms, prudent guardrails don't stifle progress—they are the very architecture that makes enduring progress possible.",
    question: 'Why does the speaker bring up aviation history during the debate?',
    options: [
      'To prove safety rules actually enable lasting public adoption.',
      'To argue aviation grew faster before federal mandates existed.',
      'To suggest tech startups need physical flight-data recorders.',
    ],
    correctOptionIndex: 0,
  },
  'c-teens-masters-2': {
    regen: true,
    voice: VOICES.JESSICA,
    text: "We like to think social-media filters merely polish photos, like touching up a magazine cover. Yet through a Baudrillardian lens, something far subtler occurs: the edited avatar begins preceding the physical self. Teens walk into mirrors comparing flesh-and-bone faces against algorithmic composites that never existed offline. At that tipping point, simulation doesn't imitate reality—it quietly becomes the benchmark reality is judged against.",
    question: 'What distinguishes modern filters from older magazine retouching, per the critic?',
    options: [
      'They cost less and reach smaller niche communities.',
      'The synthetic image becomes the standard real faces are measured against.',
      'They preserve physical imperfections to appear authentic.',
    ],
    correctOptionIndex: 1,
  },
  'c-teens-masters-3': {
    regen: true,
    voice: VOICES.ROGER,
    text: "Your chapter reads eloquently, Sofia, yet before we advance to defense I must press one epistemological flaw. Every time an anomalous data point contradicts your predictive model, you reclassify it as an unmeasured boundary condition. Under Popper's criterion, a framework elastic enough to absorb every conceivable outcome explains very little. What observable result next spring would genuinely force you to abandon this hypothesis?",
    question: 'What core criticism does the professor raise about Sofia’s model?',
    options: [
      'It lacks enough historical literature citations.',
      'It dismisses all anomalies without collecting extra samples.',
      'It explains away contradictions, making it nearly unfalsifiable.',
    ],
    correctOptionIndex: 2,
  },
  'c-teens-masters-4': {
    regen: true,
    voice: VOICES.SARAH,
    text: "For years I kept my stutter hidden behind bullet-pointed slides, mistaking silence for competence. Imagine standing on stage with a brilliant idea locked inside a glass vault—everyone sees the outline, nobody hears the voice. Only after I stopped rehearsing perfection and started speaking plainly did audiences lean in. Data persuades the mind, yet shared vulnerability is what convinces a room to care enough to act.",
    question: 'What does the speaker’s "glass vault" metaphor illustrate?',
    options: [
      'How perfectionism keeps ideas visible yet emotionally disconnected.',
      'How confidential slides protect research from early leaks.',
      'How audiences ignore data whenever speakers tell stories.',
    ],
    correctOptionIndex: 0,
  },
  'c-teens-masters-5': {
    regen: true,
    voice: VOICES.BELLA,
    text: "Draft Resolution twenty thirty-five nearly collapsed forty-eight hours before the vote. Two permanent members threatened a veto, objecting to rigid coal phase-out penalties for developing grids. Rather than gutting the treaty, drafters decoupled binding biodiversity corridors from staggered financing milestones tied to clean-grid grants. That calibrated compromise softened confrontation without abandoning ambition—securing fifteen affirmative votes and keeping the enforcement mechanism intact.",
    question: 'How did negotiators prevent a Security Council veto without scrapping the treaty?',
    options: [
      'They removed enforcement penalties across all countries.',
      'They linked energy transitions to staggered financing grants.',
      'They postponed biodiversity corridors until the next decade.',
    ],
    correctOptionIndex: 1,
  },
  'c-teens-masters-6': {
    regen: true,
    voice: VOICES.ROGER,
    text: "Most thrillers crank up orchestral swells to manufacture dread. This director does the exact opposite. Notice how the detective's interrogation unfolds in stark chiaroscuro—half the room carved in shadow, no score at all, only the rhythmic tick of a radiator and muffled footsteps above. By stripping away musical cues, the film forces viewers into the detective's paranoia, turning mundane diegetic noise into pure suspense.",
    question: 'How does the director build tension without using a traditional musical score?',
    options: [
      'By relying on rapid jump cuts and loud dialogue bursts.',
      'By showing bright overhead shots of empty hallways.',
      'By amplifying everyday background sounds alongside harsh shadows.',
    ],
    correctOptionIndex: 2,
  },
  'c-teens-masters-7': {
    regen: true,
    voice: VOICES.WILL,
    text: "Midway through our rural literacy drive, attendance plunged by nearly half—and honestly, I blamed the bus schedule first. Sitting down with parents humbled me fast: teenagers weren't disengaged; they were skipping sessions because our evening slot clashed with family harvest shifts. Shifting workshops to early Sundays and pairing reading circles with seed-exchange meetups restored participation. That failure taught me leadership begins with listening past convenient excuses.",
    question: 'Why did attendance initially collapse during the speaker’s literacy project?',
    options: [
      'Evening sessions conflicted with teenagers’ family harvest shifts.',
      'Local buses stopped servicing the rural community entirely.',
      'Parents objected to the books chosen for the reading circles.',
    ],
    correctOptionIndex: 0,
  },
  'c-teens-masters-8': {
    regen: true,
    voice: VOICES.BELLA,
    text: "People assume investigative desks rush to publish the moment a whistleblower hands over a leaked folder. In truth, we sat on this story for eleven agonizing weeks. Our legal team flagged two claims resting solely on an anonymous memo, which risked defamation liability and public blowback. Only after matching satellite timestamps with customs manifests—corroboration strong enough to stand in court—did our editor finally authorize release.",
    question: 'Why did the newsroom hold back the leaked story for eleven weeks?',
    options: [
      'The whistleblower requested anonymity until the election ended.',
      'Two key claims lacked independent corroboration to clear legal risk.',
      'Satellite imagery was delayed by severe seasonal cloud cover.',
    ],
    correctOptionIndex: 1,
  },
  'c-teens-masters-9': {
    regen: true,
    voice: VOICES.SARAH,
    text: "What unsettles me most about emerging planetary technologies isn't malice—it's asymmetry. One well-funded lab could theoretically inject reflective aerosols into the stratosphere, altering monsoon rainfall for billions without their consent. Unlike carbon treaties or germline editing bans that depend on collective restraint, unilateral geoengineering hands immense leverage to a single actor. Governance frameworks must therefore prioritize transparency and veto thresholds before deployment becomes technically trivial.",
    question: 'Why does the panelist view unilateral geoengineering as uniquely dangerous?',
    options: [
      'It requires unanimous agreement among every coastal nation.',
      'It carries higher financial costs than germline research.',
      'A single actor could alter global weather without consent.',
    ],
    correctOptionIndex: 2,
  },
  'c-teens-masters-10': {
    regen: true,
    voice: VOICES.ROGER,
    text: "Fluency at this level is rarely about reciting obscure vocabulary to dazzle a room. Anyone can memorize jargon; far fewer can translate complex uncertainty into plain, humane language across cultures. As you leave this summit, measure your mastery not by how effortlessly you win arguments, but by whether your clarity helps opposing voices hear one another. Eloquence without empathy is merely noise disguised as authority.",
    question: 'What is the central thesis of the commencement address?',
    options: [
      'True mastery bridges cultures with clear, empathetic communication.',
      'Advanced fluency depends primarily on mastering rare vocabulary.',
      'Persuasive speakers should avoid expressing uncertainty publicly.',
    ],
    correctOptionIndex: 0,
  },
};

function checkTtsHygiene(text, id) {
  const bad = text.match(/[%$_*~]|\/[^/\s]+\/|\d+\.\d+:\d+/g);
  if (bad) {
    throw new Error(`TTS hygiene violation in ${id}: ${JSON.stringify(bad)} -> "${text}"`);
  }
}

async function main() {
  console.log(`🔑 Loaded ${API_KEYS.length} ElevenLabs API key(s) from .env.local`);
  if (API_KEYS.length === 0) process.exit(1);

  const tsPath = path.resolve('src/data/curriculumTeensStudio.ts');
  const raw = fs.readFileSync(tsPath, 'utf8');
  const marker = '= [';
  const startIdx = raw.indexOf(marker);
  if (startIdx === -1) throw new Error('Could not find "= [" in curriculumTeensStudio.ts');
  const endIdx = raw.lastIndexOf(']');
  const prefix = raw.slice(0, startIdx + 2);
  const suffix = raw.slice(endIdx + 1);
  const levels = JSON.parse(raw.slice(startIdx + 2, endIdx + 1));

  // Verify all 99 class IDs exist in UPGRADES
  const allClassIds = levels.flatMap((l) => l.classes.map((c) => c.id));
  const missing = allClassIds.filter((id) => !UPGRADES[id]);
  if (missing.length > 0) {
    throw new Error(`Missing UPGRADES entries for: ${missing.join(', ')}`);
  }

  // Build regen queue
  const teensDir = path.resolve('public/audio/teens-listening');
  const adultsDir = path.resolve('public/audio/adults-listening');
  fs.mkdirSync(teensDir, { recursive: true });
  fs.mkdirSync(adultsDir, { recursive: true });

  let regenCount = 0;
  let keptCount = 0;
  let totalChars = 0;
  const jobs = [];

  for (const lvl of levels) {
    for (const cls of lvl.classes) {
      const up = UPGRADES[cls.id];
      let slide = null;
      for (const sec of cls.sections || []) {
        for (const sl of sec.slides || []) {
          if (sl.type === 'listening-audio-teacher' || sl.listeningData) {
            slide = sl;
          }
        }
      }
      if (!slide || !slide.listeningData) {
        throw new Error(`No listening slide found for ${cls.id}`);
      }

      const oldText = slide.listeningData.transcription || slide.listeningData.audioTeacherText || slide.listeningData.transcript || '';
      const finalText = (up.text || oldText).trim();
      if (!finalText) throw new Error(`Empty text for ${cls.id}`);
      checkTtsHygiene(finalText, cls.id);

      // Canonical clean listeningData object
      slide.listeningData = {
        audioUrl: `/audio/teens-listening/${cls.id}.mp3`,
        transcription: finalText,
        audioTeacherText: finalText,
        question: up.question,
        options: up.options,
        correctOptionIndex: up.correctOptionIndex,
      };

      if (up.regen) {
        jobs.push({
          id: cls.id,
          levelId: lvl.id,
          voice: up.voice,
          text: finalText,
          dest: path.join(teensDir, `${cls.id}.mp3`),
        });
        totalChars += finalText.length;
        regenCount++;
      } else {
        keptCount++;
      }
    }
  }

  // Add Classic Adults Class 1 audio job
  const adultsText = "In the morning, I always drink hot coffee and read the news. I don't eat a heavy breakfast.";
  jobs.push({
    id: 'c-adults-basic-zero-1',
    levelId: 'adults-basic-zero',
    voice: VOICES.SARAH,
    text: adultsText,
    dest: path.join(adultsDir, 'c-adults-basic-zero-1.mp3'),
  });
  totalChars += adultsText.length;

  console.log(`📋 Plan: ${keptCount} MP3 kept | ${regenCount} Teens MP3 regen + 1 Adults MP3 gen = ${jobs.length} total (~${totalChars} chars)`);

  // Save updated curriculumTeensStudio.ts first? Better after audio generation succeeds,
  // or write after each batch — let's generate all audio first, then write TS atomically.
  let done = 0;
  for (const job of jobs) {
    done++;
    console.log(`🎙️ [${done}/${jobs.length}] ${job.id} (${job.text.length} chars, voice=${job.voice.slice(0, 6)}...)`);
    const buf = await synthesizeAudio(job.text, job.voice, job.levelId, job.id);
    fs.writeFileSync(job.dest, buf);
    console.log(`   ✅ Saved ${path.relative(process.cwd(), job.dest)} (${buf.length} bytes)`);
    await new Promise((r) => setTimeout(r, 350));
  }

  const out = `${prefix}${JSON.stringify(levels, null, 2)}${suffix}`;
  fs.writeFileSync(tsPath, out, 'utf8');
  console.log(`\n✅ Updated src/data/curriculumTeensStudio.ts (${levels.length} levels, ${allClassIds.length} classes)`);
  console.log(`🎉 Completed all ${jobs.length} MP3 generations!`);
}

main().catch((err) => {
  console.error('❌ Fatal error:', err);
  process.exit(1);
});
