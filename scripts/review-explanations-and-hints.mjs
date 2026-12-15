import { createJiti } from 'jiti';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import https from 'node:https';

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const projectDirectory = resolve(scriptDirectory, '..');
const defaultOutput = resolve(projectDirectory, 'review-output/explanations-and-hints-review.json');
const batchSize = 6;

export function rngFrom(seed) {
  let value = seed >>> 0;
  return () => ((value = (Math.imul(value, 1664525) + 1013904223) >>> 0) / 4294967296);
}

function shapeDescription(shape) {
  return {
    shape: shape.kind,
    fill: shape.fill,
    rotationDegreesClockwise: shape.rotation,
    count: shape.count ?? 1,
    corner: shape.slot === undefined ? null : ['top-left', 'top-right', 'bottom-left', 'bottom-right'][shape.slot],
    inside: shape.inside ?? null,
  };
}

function tileDescription(tile) {
  return tile?.map(shapeDescription) ?? null;
}

function generatedReviewInput(puzzle, source, family = undefined) {
  const item = {
    puzzleId: puzzle.id,
    source,
    ...(family ? { family } : {}),
    category: puzzle.category,
    task: puzzle.rule,
    sequence: puzzle.sequence,
    answer: puzzle.answer,
    explanation: puzzle.explanation,
    hints: puzzle.hints,
    pattern: puzzle.pattern,
  };
  if (puzzle.taskFormat) item.taskFormat = puzzle.taskFormat;
  if (puzzle.displaySequence) item.displaySequence = puzzle.displaySequence;
  if (puzzle.oddTermIndex !== undefined) item.oddTermIndex = puzzle.oddTermIndex;
  if (puzzle.visualPattern) {
    const visual = puzzle.visualPattern;
    const letter = String.fromCharCode(65 + visual.answerIndex);
    item.visualPattern = {
      family: visual.family,
      taskFormat: visual.taskFormat,
      rows: visual.rows,
      columns: visual.columns,
      missingIndex: visual.missingIndex,
      correctOption: letter,
      grid: visual.cells.map((tile, index) => index === visual.missingIndex && visual.taskFormat !== 'find-odd-tile'
        ? 'MISSING'
        : tileDescription(tile)),
      answerTile: tileDescription(visual.choices[visual.answerIndex]),
      ruleTypes: visual.ruleTypes,
    };
  }
  return item;
}

export async function collectReviewSamples() {
  const authoredData = JSON.parse(await readFile(resolve(projectDirectory, 'src/data/puzzles.json'), 'utf8'));
  const samples = authoredData.puzzles.map((puzzle) => ({ ...puzzle, source: 'authored' }));
  const jiti = createJiti(import.meta.url);
  const generator = await jiti.import('../src/engine/generator.ts');

  for (const template of generator.templates) {
    if (template.id === 'visual-matrix') continue;
    let sample;
    for (let seed = 1; seed <= 64 && !sample; seed += 1) {
      sample = template.generate(rngFrom(seed * 104729));
    }
    if (!sample) throw new Error(`Could not generate a review sample for ${template.id}.`);
    samples.push(generatedReviewInput(sample, 'generated-template'));
  }

  const letterModule = await jiti.import('../src/engine/letterPuzzles.ts');
  const letterSamples = new Map();
  for (const puzzle of letterModule.makeDailyLetterPuzzles()) {
    const pattern = puzzle.letterPattern;
    const wraps = puzzle.letterPattern.sequence.some((letter, index, sequence) =>
      index > 0 && Math.abs(letter.charCodeAt(0) - sequence[index - 1].charCodeAt(0)) > 13);
    const key = [pattern.family, pattern.firstStep, pattern.secondStep ?? pattern.growth ?? 0, wraps].join(':');
    if (!letterSamples.has(key)) {
      letterSamples.set(key, {
        id: puzzle.id,
        source: 'generated-letter-pattern',
        category: puzzle.category,
        task: puzzle.rule,
        sequence: pattern.sequence,
        answer: pattern.answer,
        explanation: puzzle.explanation,
        hints: puzzle.hints,
        pattern,
        includesAlphabetWrap: wraps,
      });
    }
  }
  samples.push(...letterSamples.values());

  const visualTemplate = generator.templates.find((template) => template.id === 'visual-matrix');
  const visualFamilies = new Map();
  for (let seed = 1; seed <= 4096 && visualFamilies.size < 12; seed += 1) {
    const puzzle = visualTemplate.generate(rngFrom(seed * 104729));
    const family = puzzle.visualPattern?.family;
    if (family && !visualFamilies.has(family)) {
      visualFamilies.set(family, generatedReviewInput(puzzle, 'generated-visual-family', family));
    }
  }
  if (visualFamilies.size !== 12) throw new Error(`Found ${visualFamilies.size} of 12 visual families.`);
  samples.push(...visualFamilies.values());
  if (new Set(samples.map((sample) => sample.id ?? sample.puzzleId)).size !== samples.length) {
    throw new Error('Review sample selection produced duplicate puzzle IDs.');
  }
  return samples;
}

export function validateReviews(result, samples) {
  if (!result || !Array.isArray(result.reviews) || result.reviews.length !== samples.length) {
    throw new Error('AI response must contain exactly one review per puzzle.');
  }
  const expected = new Map(samples.map((sample) => [sample.id ?? sample.puzzleId, sample]));
  const seen = new Set();
  for (const review of result.reviews) {
    const sample = expected.get(review?.puzzleId);
    if (!sample || seen.has(review.puzzleId)) throw new Error('AI response contains a missing or duplicate puzzle review.');
    seen.add(review.puzzleId);
    if (!['ready', 'flag'].includes(review.status) || !Array.isArray(review.issues) || !review.issues.every((issue) => typeof issue === 'string')) {
      throw new Error(`AI response for ${review.puzzleId} has an invalid status or issue list.`);
    }
    if (review.status === 'ready') {
      if (typeof review.improvedExplanation !== 'string' || !review.improvedExplanation.trim() ||
          !Array.isArray(review.improvedHints) || review.improvedHints.length !== 3 ||
          !review.improvedHints.every((hint) => typeof hint === 'string' && hint.trim())) {
        throw new Error(`AI response for ${review.puzzleId} is ready but lacks an explanation or three hints.`);
      }
      const option = sample.visualPattern?.correctOption;
      if (option && !review.improvedExplanation.includes(`Option ${option}`)) {
        throw new Error(`AI response for ${review.puzzleId} does not name the correct option.`);
      }
    } else if (!review.issues.length || review.improvedExplanation !== null || review.improvedHints !== null) {
      throw new Error(`AI response for ${review.puzzleId} must explain its flag and omit rewrites.`);
    }
  }
  return result;
}

function parseReviewText(text) {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try { return JSON.parse(cleaned); } catch { throw new Error('AI review was not valid JSON. No report was written.'); }
}

function postResponse(apiKey, model, instructions, samples) {
  const payload = JSON.stringify({
    model,
    max_output_tokens: 5000,
    input: [
      { role: 'system', content: instructions },
      { role: 'user', content: JSON.stringify({ puzzles: samples }) },
    ],
  });
  return new Promise((resolvePromise, rejectPromise) => {
    const request = https.request('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
    }, (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf8');
        if ((response.statusCode ?? 500) < 200 || (response.statusCode ?? 500) >= 300) {
          rejectPromise(new Error(`OpenAI Responses API returned HTTP ${response.statusCode}: ${body.slice(0, 1000)}`));
          return;
        }
        try { resolvePromise(JSON.parse(body)); } catch { rejectPromise(new Error('OpenAI Responses API returned invalid JSON.')); }
      });
    });
    request.setTimeout(60000, () => request.destroy(new Error('OpenAI request timed out after 60 seconds.')));
    request.on('error', rejectPromise);
    request.end(payload);
  });
}

function getArguments(args) {
  let output = defaultOutput;
  let dryRun = false;
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === '--dry-run') dryRun = true;
    else if (args[index] === '--output' && args[index + 1]) output = resolve(args[++index]);
    else throw new Error(`Unknown or incomplete argument: ${args[index]}`);
  }
  return { output, dryRun };
}

async function main(args = process.argv.slice(2)) {
  const { output, dryRun } = getArguments(args);
  const samples = await collectReviewSamples();
  const instructions = await readFile(new URL('./prompts/explanations-and-hints-review.md', import.meta.url), 'utf8');
  if (dryRun) {
    process.stdout.write(JSON.stringify({ instructions, puzzleCount: samples.length, puzzles: samples }, null, 2) + '\n');
    return;
  }
  const apiKey = process.env.OPENAI_API_KEY;
  const model = process.env.OPENAI_MODEL || 'gpt-6-luna';
  if (!apiKey) throw new Error('Set OPENAI_API_KEY to run the AI review.');
  const allReviews = [];
  for (let start = 0; start < samples.length; start += batchSize) {
    const batch = samples.slice(start, start + batchSize);
    const response = await postResponse(apiKey, model, instructions, batch);
    if (response.status && response.status !== 'completed') throw new Error(`AI response ended with status ${response.status}.`);
    const text = response.output?.flatMap((item) => item.content ?? []).find((item) => item.type === 'output_text')?.text;
    if (typeof text !== 'string') throw new Error('OpenAI response did not contain review text.');
    allReviews.push(...validateReviews(parseReviewText(text), batch).reviews);
    process.stdout.write(`Reviewed ${Math.min(start + batch.length, samples.length)} of ${samples.length} puzzles.\n`);
  }
  const report = {
    provider: 'OpenAI Responses API', model, createdAt: new Date().toISOString(),
    note: 'AI suggestions require human review and are not applied to source files.',
    coverage: { authoredPuzzles: 19, generatedTemplates: 28, generatedVisualFamilies: 12, generatedLetterPatterns: 20 },
    reviews: allReviews,
  };
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(report, null, 2) + '\n', 'utf8');
  process.stdout.write(`Saved ${allReviews.length} puzzle reviews to ${output}\n`);
  process.stdout.write(`${allReviews.filter((review) => review.status === 'flag').length} puzzle(s) flagged for manual review.\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(`Explanation and hint review failed: ${error.message}\n`);
    process.exitCode = 1;
  });
}
