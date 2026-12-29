import fs from 'fs';
import path from 'path';
import { createServer } from 'vite';

const server = await createServer({
  appType: 'custom',
  logLevel: 'error',
  server: { middlewareMode: true },
});

const errors = [];

try {
  const { getCurriculumForType } = await server.ssrLoadModule('/src/data/curriculumSelector.ts');
  const { getOralQuestionBank } = await server.ssrLoadModule('/src/data/oralQuestionBanks.ts');
  const audiences = ['adulto', 'adolescente', 'niño'];

  for (const audience of audiences) {
    const levels = await getCurriculumForType(audience, 'studio');
    const isStudioStrict = audience === 'adulto' || audience === 'adolescente';

    for (const level of levels) {
      const virtualQuestions = level.virtualEvaluation || [];
      const ids = new Set();
      let listeningCount = 0;
      let fillCount = 0;
      let mcWithOptionsCount = 0;
      let optionACount = 0;

      for (const [index, question] of virtualQuestions.entries()) {
        const label = `${audience}/${level.id}/virtual-${index + 1}`;
        if (!question.id?.trim()) errors.push(`${label}: falta id.`);
        if (ids.has(question.id)) errors.push(`${label}: id duplicado (${question.id}).`);
        ids.add(question.id);
        if (!question.question?.trim()) errors.push(`${label}: falta la pregunta.`);
        if (/which response shows good communication/i.test(question.question)) {
          errors.push(`${label}: la formulación es demasiado genérica.`);
        }

        if (question.type === 'fill-in-the-blanks') {
          fillCount++;
          if (!question.correctAnswer?.trim()) {
            errors.push(`${label}: fill-in-the-blanks no tiene correctAnswer.`);
          }
          if (!question.question.includes('___')) {
            errors.push(`${label}: fill-in-the-blanks debe contener "___" en la pregunta.`);
          }
        } else {
          if (!Array.isArray(question.options) || (question.options.length !== 3 && question.options.length !== 4)) {
            errors.push(`${label}: debe tener 3 o 4 opciones.`);
          } else if (!question.options.includes(question.correctAnswer)) {
            errors.push(`${label}: la respuesta correcta no está entre las opciones.`);
          } else if (question.options.some((option) => /^(option [abc]|wrong option)$/i.test(option.trim()))) {
            errors.push(`${label}: contiene opciones de relleno.`);
          } else {
            mcWithOptionsCount++;
            if (question.options.indexOf(question.correctAnswer) === 0) {
              optionACount++;
            }
          }
        }

        if (question.type === 'reading' && !question.passage?.trim()) {
          errors.push(`${label}: la pregunta de lectura no tiene passage.`);
        }

        if (question.type === 'listening') {
          listeningCount++;
          if (!question.audioText?.trim()) {
            errors.push(`${label}: la pregunta auditiva no tiene audioText.`);
          }
          if (question.audioUrl) {
            const diskPath = path.resolve('public', question.audioUrl.replace(/^\/+/, ''));
            if (!fs.existsSync(diskPath) || fs.statSync(diskPath).size === 0) {
              errors.push(`${label}: audioUrl no existe o está vacío en disco (${question.audioUrl}).`);
            }
          }
        }

        if (question.imageUrl) {
          errors.push(`${label}: conserva una imagen decorativa que puede confundir la respuesta.`);
        }
        if (/look at (the )?(picture|image)|according to (the )?(picture|image)/i.test(question.question)) {
          errors.push(`${label}: depende de una imagen, pero las imágenes decorativas están desactivadas.`);
        }

        if (isStudioStrict) {
          if (!question.explanation?.trim()) errors.push(`${label}: falta explanation.`);
          if (!question.skill?.trim()) errors.push(`${label}: falta skill.`);
          if (!question.classRef?.trim()) errors.push(`${label}: falta classRef.`);
        }
      }

      if (isStudioStrict) {
        if (listeningCount < 2) {
          errors.push(`${audience}/${level.id}: debe tener al menos 2 preguntas listening (tiene ${listeningCount}).`);
        }
        if (fillCount < 2) {
          errors.push(`${audience}/${level.id}: debe tener al menos 2 preguntas fill-in-the-blanks (tiene ${fillCount}).`);
        }
        if (mcWithOptionsCount > 0) {
          const pctA = Math.round((optionACount / mcWithOptionsCount) * 100);
          if (pctA > 50) {
            errors.push(`${audience}/${level.id}: sesgo en Opción A (${optionACount}/${mcWithOptionsCount} = ${pctA}% > 50%).`);
          }
        }
      }

      const oralQuestions = level.oralEvaluation || [];
      if (!oralQuestions.some((question) => question.topic.toUpperCase().includes('FINAL'))) {
        errors.push(`${audience}/${level.id}: falta la tarea oral final integrada.`);
      }
      if (oralQuestions.some((question) => !question.question?.trim() || !question.topic?.trim())) {
        errors.push(`${audience}/${level.id}: hay una pregunta oral incompleta.`);
      }

      const bank = getOralQuestionBank(level.id, audience);
      if (bank.length < 8) {
        errors.push(`${audience}/${level.id}: el banco oral debe tener al menos ocho preguntas.`);
      }
    }
  }

  if (errors.length) {
    console.error(`Auditoría fallida con ${errors.length} problema(s):`);
    errors.forEach((error) => console.error(`- ${error}`));
    process.exitCode = 1;
  } else {
    console.log('Auditoría de evaluaciones superada: adultos, adolescentes y niños.');
  }
} finally {
  await server.close();
}
