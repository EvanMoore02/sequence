import { expect, test, type Page } from '@playwright/test';

async function openFreshGame(page: Page) {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  const guide = page.getByRole('dialog', { name: 'How to play' });
  if (await guide.isVisible().catch(() => false)) await guide.getByRole('button', { name: /got it/i }).click();
}

async function openVisualPractice(page: Page, taskFormat: 'complete-matrix' | 'analogy' | 'find-odd-tile') {
  await openFreshGame(page);
  const optionIndex = await page.evaluate(async (wantedFormat) => {
    const { templates } = await import('/src/engine/generator.ts');
    const visual = templates.find((template) => template.id === 'visual-matrix');
    if (!visual) throw new Error('Visual puzzle template is unavailable');
    function rngFrom(seed: number) {
      let state = seed >>> 0;
      return () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 4294967296;
      };
    }
    let puzzle: ReturnType<typeof visual.generate> | undefined;
    for (let seed = 1; seed <= 2048; seed += 1) {
      const candidate = visual.generate(rngFrom(seed * 104729));
      if (candidate.visualPattern?.taskFormat === wantedFormat) {
        puzzle = candidate;
        break;
      }
    }
    if (!puzzle?.visualPattern) throw new Error('Could not generate a ' + wantedFormat + ' puzzle');
    localStorage.setItem('sequence.practice.v1', JSON.stringify({
      difficulty: 'Hard', category: 'Visual reasoning', puzzle, recent: [],
      attempts: 0, hintLevel: 0, input: '', solved: false, skipped: false,
      adjustment: 0, rated: false,
    }));
    return puzzle.visualPattern.answerIndex;
  }, taskFormat);
  await page.getByRole('button', { name: /practice/i }).click();
  await expect(page.locator('.practice-prompt .visual-question')).toBeVisible();
  return optionIndex;
}

async function getTodayAnswers(page: Page) {
  return page.evaluate(async () => {
    const now = new Date();
    const date = String(now.getFullYear()) + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
    const [{ dailyPuzzles }, { missingTerms }] = await Promise.all([
      import('/src/engine/dailyGenerator.ts'),
      import('/src/engine/missingTerms.ts'),
    ]);
    const puzzles = dailyPuzzles(date);
    if (!puzzles) throw new Error(`Daily puzzles unavailable for ${date}`);
    return puzzles.map((puzzle) => ({
      answers: missingTerms(puzzle),
      difficulty: puzzle.difficulty,
      isLetter: Boolean(puzzle.letterPattern),
      visualAnswerIndex: puzzle.visualPattern?.answerIndex ?? null,
    }));
  });
}

async function submitDailyAnswer(page: Page, numericAnswers?: number[]) {
  const current = await page.evaluate(async () => {
    const state = JSON.parse(localStorage.getItem('sequence.prototype.v1') || 'null');
    const now = new Date();
    const date = String(now.getFullYear()) + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
    const [{ dailyPuzzles }, { missingTerms }] = await Promise.all([
      import('/src/engine/dailyGenerator.ts'),
      import('/src/engine/missingTerms.ts'),
    ]);
    const puzzle = dailyPuzzles(date)?.[state.run.index];
    if (!puzzle) throw new Error('Current Daily puzzle is unavailable');
    return {
      visualOption: puzzle.visualPattern ? String.fromCharCode(65 + puzzle.visualPattern.answerIndex) : null,
      letterAnswer: puzzle.letterPattern?.answer ?? null,
      answers: missingTerms(puzzle),
    };
  });

  if (current.visualOption) {
    await page.getByRole('button', { name: new RegExp('^Option ' + current.visualOption + ':') }).click();
  } else {
    await page.getByLabel('Your answer').fill(current.letterAnswer ?? (numericAnswers ?? current.answers).join(', '));
  }
  await page.getByRole('button', { name: /submit (answer|selected figure)/i }).click();
}

test('first visit shows the guide and Help can reopen it', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  const guide = page.getByRole('dialog', { name: 'How to play' });
  await expect(guide).toBeVisible();
  await expect(guide).toContainText('Skipping gives 0');
  await guide.getByRole('button', { name: /got it/i }).click();
  const mobileMenu = page.getByRole('button', { name: 'Open navigation menu' });
  if (await mobileMenu.isVisible()) await mobileMenu.click();
  await page.getByRole('button', { name: 'How to play' }).click();
  await expect(guide).toBeVisible();
});

test('Daily skip gives zero points and continues through the challenge', async ({ page }) => {
  await openFreshGame(page);
  await page.getByRole('button', { name: /play today.s challenge/i }).click();
  await page.getByRole('button', { name: /skip puzzle.*0 points/i }).click();
  await page.getByRole('dialog', { name: 'Skip this puzzle?' }).getByRole('button', { name: 'Skip puzzle' }).click();
  await expect(page.getByRole('dialog')).toContainText('0 pts');
  await page.getByRole('button', { name: /next puzzle/i }).click();
  for (let index = 1; index < 5; index += 1) {
    await submitDailyAnswer(page);
    if (index < 4) await page.getByRole('button', { name: /next puzzle/i }).click();
  }
  await page.getByRole('button', { name: 'View results' }).click();
  await expect(page.getByText('DAILY CHALLENGE COMPLETE')).toBeVisible();
  await expect(page.locator('.resultrow').first()).toContainText('0 pts');
  await expect(page.locator('.score')).not.toHaveText('500 / 500');
});

test('Daily Challenge resumes, follows the difficulty order, and shows results', async ({ page }) => {
  await openFreshGame(page);
  const puzzles = await getTodayAnswers(page);
  expect(puzzles.map((puzzle) => puzzle.difficulty)).toEqual(['Medium', 'Hard', 'Hard', 'Expert', 'Expert']);

  await page.getByRole('button', { name: /play today.s challenge/i }).click();
  await expect(page.locator('.difficulty')).toHaveCount(0);

  // Make one incorrect attempt, reload, and confirm the saved run resumes in place.
  if (puzzles[0].visualAnswerIndex !== null) {
    const wrongOption = String.fromCharCode(65 + ((puzzles[0].visualAnswerIndex + 1) % 8));
    await page.getByRole('button', { name: new RegExp('^Option ' + wrongOption + ':') }).click();
  } else if (puzzles[0].isLetter) {
    await page.getByLabel('Your answer').fill(puzzles[0].answers[0] === 'Z' ? 'A' : 'Z');
  } else {
    const wrongAnswers = [...puzzles[0].answers] as number[];
    wrongAnswers[0] += 1;
    await page.getByLabel('Your answer').fill(wrongAnswers.join(', '));
  }
  await page.getByRole('button', { name: /submit (answer|selected figure)/i }).click();
  await expect(page.locator('.notice[role="status"]')).toContainText('Not quite');
  await expect(page.locator('.attempts .spent')).toHaveCount(1);
  await page.reload();
  await page.getByRole('button', { name: /continue challenge/i }).click();
  await expect(page.getByRole('heading', { name: 'Puzzle 1' })).toBeVisible();
  await expect(page.locator('.attempts .spent')).toHaveCount(1);

  for (let index = 0; index < puzzles.length; index += 1) {
    await expect(page.locator('.difficulty')).toHaveCount(0);
    await submitDailyAnswer(page, puzzles[index].answers);
    if (index < puzzles.length - 1) {
      await expect(page.locator('.explain')).toBeVisible();
      await page.getByRole('button', { name: /next puzzle/i }).click();
    }
  }

  await page.getByRole('button', { name: 'View results' }).click();
  await expect(page.getByText('DAILY CHALLENGE COMPLETE')).toBeVisible();
  await expect(page.locator('.resultrow')).toHaveCount(5);
  await expect(page.getByText('5/5', { exact: true })).toBeVisible();
  const rowTotal = await page.locator('.resultrow > strong').evaluateAll((nodes) =>
    nodes.reduce((total, node) => total + Number(node.textContent?.replace(/[^0-9]/g, '')), 0),
  );
  await expect(page.locator('.score')).toHaveText(rowTotal + ' / 500');
});

test('skipping the fifth Daily puzzle completes the challenge for 0 points', async ({ page }) => {
  await openFreshGame(page);
  await page.getByRole('button', { name: /play today.s challenge/i }).click();
  for (let index = 0; index < 4; index += 1) {
    await submitDailyAnswer(page);
    await page.getByRole('button', { name: /next puzzle/i }).click();
  }
  await page.getByRole('button', { name: /skip puzzle.*0 points/i }).click();
  await page.getByRole('dialog', { name: 'Skip this puzzle?' }).getByRole('button', { name: 'Skip puzzle' }).click();
  await page.getByRole('button', { name: 'View results' }).click();
  await expect(page.getByText('DAILY CHALLENGE COMPLETE')).toBeVisible();
  await expect(page.locator('.resultrow').last()).toContainText('0 pts');
});

test('local preview shows 50 upcoming challenges and their five puzzles', async ({ page }) => {
  await openFreshGame(page);
  await page.getByRole('button', { name: /preview upcoming challenges/i }).click();
  await expect(page.getByRole('heading', { name: 'Upcoming Daily Challenges' })).toBeVisible();
  const days = page.locator('.daily-preview-day');
  await expect(days).toHaveCount(50);

  await days.first().locator(':scope > summary').click();
  await expect(days.first().locator('.daily-preview-puzzle')).toHaveCount(5);
  await days.first().locator('.daily-preview-hints > summary').first().click();
  await expect(days.first().locator('.daily-preview-hints[open]')).toHaveCount(1);

  await page.getByRole('button', { name: 'Expand all' }).click();
  await expect(page.locator('.daily-preview-day[open]')).toHaveCount(50);
  await page.getByRole('button', { name: 'Collapse all' }).click();
  await expect(page.locator('.daily-preview-day[open]')).toHaveCount(0);
});

test('Practice skip reveals the answer and advances without touching Daily stats', async ({ page }) => {
  await openFreshGame(page);
  await page.getByRole('button', { name: /practice/i }).click();
  await page.getByRole('button', { name: /^Easy\b/ }).click();
  await page.getByRole('button', { name: 'All categories' }).click();
  const dailyBefore = await page.evaluate(() => localStorage.getItem('sequence.prototype.v1'));
  await page.getByRole('button', { name: 'Skip puzzle' }).click();
  await expect(page.getByRole('dialog')).toContainText('Puzzle skipped');
  await expect(page.getByRole('dialog')).toContainText('Answer:');
  await page.getByRole('button', { name: /next puzzle/i }).click();
  expect(await page.evaluate(() => localStorage.getItem('sequence.prototype.v1'))).toBe(dailyBefore);
});

test('Hard Practice hides and accepts the next number', async ({ page }) => {
  await openFreshGame(page);
  await page.getByRole('button', { name: /practice/i }).click();
  await page.getByRole('button', { name: /^Hard\b/ }).click();
  await page.getByRole('button', { name: 'All categories' }).click();

  const answers = await page.evaluate(async () => {
    const saved = JSON.parse(localStorage.getItem('sequence.practice.v1') || 'null');
    const { missingTerms } = await import('/src/engine/missingTerms.ts');
    return saved?.puzzle ? missingTerms(saved.puzzle) as number[] : null;
  });
  expect(answers).toHaveLength(1);

  await page.getByLabel('Your answer').fill(answers!.join(', '));
  await page.getByRole('button', { name: /^Submit/ }).click();
  await expect(page.locator('.practice-answer')).toBeVisible();
  await expect(page.locator('.practice-prompt .success')).toHaveCount(1);
});

async function submitEndlessAnswer(page: Page, correct: boolean) {
  const answer = await page.evaluate(async (isCorrect) => {
    const saved = JSON.parse(localStorage.getItem('sequence.endless.v2') || 'null');
    const puzzle = saved?.run?.puzzle;
    if (!puzzle) throw new Error('Endless puzzle is unavailable');
    if (puzzle.visualPattern) {
      const index = isCorrect ? puzzle.visualPattern.answerIndex : (puzzle.visualPattern.answerIndex + 1) % puzzle.visualPattern.choices.length;
      return { kind: 'visual' as const, value: String.fromCharCode(65 + index) };
    }
    if (puzzle.shapePattern) {
      const value = isCorrect ? puzzle.shapePattern.answer : puzzle.shapePattern.choices.find((shape: string) => shape !== puzzle.shapePattern.answer);
      return { kind: 'shape' as const, value };
    }
    if (puzzle.letterPattern) {
      const value = isCorrect ? puzzle.letterPattern.answer : puzzle.letterPattern.answer === 'Z' ? 'A' : 'Z';
      return { kind: 'text' as const, value };
    }
    const { missingTerms } = await import('/src/engine/missingTerms.ts');
    const values = missingTerms(puzzle) as number[];
    return { kind: 'text' as const, value: isCorrect ? values.join(', ') : values.map((item, index) => String(item + (index === 0 ? 1 : 0))).join(', ') };
  }, correct);

  if (answer.kind === 'visual') {
    await page.getByRole('button', { name: new RegExp('^Option ' + answer.value + ':') }).click();
    await page.getByRole('button', { name: /submit selected figure/i }).click();
  } else if (answer.kind === 'shape') {
    await page.locator('.shape-choices').getByRole('button', { name: answer.value }).click();
    await page.locator('.shape-choices').getByRole('button', { name: /submit answer/i }).click();
  } else {
    await page.getByLabel('Your answer').fill(answer.value);
    await page.getByRole('button', { name: /submit answer/i }).click();
  }
}

test('Endless can be solved and automatically advances to the next puzzle', async ({ page }) => {
  await openFreshGame(page);
  await page.getByRole('button', { name: /endless/i }).click();
  await page.getByRole('button', { name: /start survival/i }).click();

  await submitEndlessAnswer(page, true);
  await expect(page.getByRole('heading', { name: 'Puzzle 2' })).toBeVisible({ timeout: 5000 });
  const run = await page.evaluate(() => JSON.parse(localStorage.getItem('sequence.endless.v2') || 'null')?.run);
  expect(run.solved).toBe(1);
  expect(run.score).toBe(1);
  expect(run.lives).toBe(3);
});

for (const scenario of [
  { taskFormat: 'complete-matrix', name: 'missing tile', rowCount: 3, cellCount: 9 },
  { taskFormat: 'analogy', name: 'analogy', rowCount: 2, cellCount: 4 },
  { taskFormat: 'find-odd-tile', name: 'odd tile out', rowCount: 3, cellCount: 9 },
] as const) {
  test('visual ' + scenario.name + ' works with screen readers, mobile layout, and keyboard', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    const answerIndex = await openVisualPractice(page, scenario.taskFormat);
    const matrix = page.getByRole('table', { name: scenario.taskFormat === 'analogy' ? 'Visual analogy' : scenario.taskFormat === 'find-odd-tile' ? 'Shape pattern with one tile that breaks the rule' : 'Shape pattern' });
    await expect(matrix).toBeVisible();
    await expect(matrix.getByRole('row')).toHaveCount(scenario.rowCount);
    await expect(matrix.getByRole('cell')).toHaveCount(scenario.cellCount);
    await expect(page.getByText(scenario.taskFormat === 'analogy' ? /completes the analogy/ : scenario.taskFormat === 'find-odd-tile' ? /tile that breaks the pattern/ : /completes the pattern/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

    const options = page.getByRole('group', { name: scenario.taskFormat === 'analogy' ? 'Choose the answer to the analogy' : scenario.taskFormat === 'find-odd-tile' ? 'Choose the tile that breaks the pattern' : 'Choose the missing figure' }).getByRole('button');
    await expect(options).toHaveCount(8);
    const answer = options.nth(answerIndex);
    await options.first().focus();
    for (let index = 0; index < 8; index += 1) {
      await expect(options.nth(index)).toBeFocused();
      if (index === answerIndex) await page.keyboard.press('Enter');
      if (index < 7) await page.keyboard.press('Tab');
    }
    await expect(answer).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('status')).toContainText('selected. Activate Submit answer');

    await page.keyboard.press('Tab');
    const submit = page.getByRole('button', { name: /^Submit\b/ });
    await expect(submit).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toContainText('Nice job!');
  });
}
