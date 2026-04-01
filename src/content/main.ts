import type {
  AnswerLanguage,
  ChoiceExecutionResult,
  ChoiceRuleConfig,
  ContentToPanelResponse,
  PageLanguageDetection,
  PanelToContentMessage,
  Question,
  QuestionOption,
  QuestionType,
  ScanNotice
} from '../types';

chrome.runtime.onMessage.addListener(
  (
    message: PanelToContentMessage,
    _sender,
    sendResponse: (response: ContentToPanelResponse) => void
  ) => {
    void handleMessage(message).then(sendResponse);
    return true;
  }
);

async function handleMessage(message: PanelToContentMessage): Promise<ContentToPanelResponse> {
  try {
    switch (message.type) {
      case 'scan_page': {
        const questions = scanQuestions();
        const notice = buildScanNotice(questions);
        return {
          ok: true,
          type: 'scan_page',
          data: {
            questions,
            detectedLanguage: detectPageLanguage(questions),
            notice
          }
        };
      }
      case 'execute_choice_rules': {
        const questions = scanQuestions().filter((question) =>
          ['single_choice', 'multiple_choice', 'scale_choice'].includes(question.type)
        );
        const results = await executeChoiceRules(questions, message.payload.ruleConfig);
        return { ok: true, type: 'execute_choice_rules', data: results };
      }
      case 'apply_subjective_answer': {
        const applied = applySubjectiveAnswer(message.payload.questionId, message.payload.answer);
        if (!applied) {
          return {
            ok: false,
            type: 'apply_subjective_answer',
            error: '未找到对应的主观题输入框'
          };
        }
        return { ok: true, type: 'apply_subjective_answer', data: { applied: true } };
      }
      default:
        return assertNever(message);
    }
  } catch (error) {
    return {
      ok: false,
      type: message.type,
      error: error instanceof Error ? error.message : '未知错误'
    };
  }
}

function buildScanNotice(questions: Question[]): ScanNotice | undefined {
  if (questions.length === 0) {
    return {
      level: 'error',
      title: '没有识别到题目',
      detail: '当前页面可能还没完全加载，或者问卷组件没有成功挂载到插件可读取的结构上。',
      actions: [
        '先刷新问卷页面，等题目完全显示后再重新点击“识别当前页面”',
        '如果刚安装、更新或启用插件，请关闭后重新打开插件，再重试一次',
        '确认当前标签页停留在真实的答题页，而不是封面页、结果页或登录页'
      ]
    };
  }

  const supportedCount = questions.filter((question) => question.supportStatus === 'supported').length;
  if (supportedCount === 0) {
    return {
      level: 'warning',
      title: '识别到了题目区域，但暂时无法自动处理',
      detail: '当前题目更像是自定义控件或特殊排版，插件还没有拿到可稳定点击或回填的输入元素。',
      actions: [
        '可以先刷新页面后再识别一次，避免页面脚本尚未加载完整',
        '如果页面来自新版问卷模板，建议保留这个页面结构，后续可以继续补兼容',
        '主观题和特殊题型可能需要先手动填写，或等待插件支持当前模板'
      ]
    };
  }

  const unsupportedCount = questions.filter((question) => question.supportStatus === 'unsupported').length;
  if (unsupportedCount > 0) {
    return {
      level: 'info',
      title: '部分题目需要人工处理',
      detail: `本页共识别到 ${questions.length} 题，其中 ${unsupportedCount} 题暂不支持自动填写。`,
      actions: [
        '选择题可以继续使用自动填写',
        '不支持的题目会在下方“识别调试”里标出来，方便你确认页面结构',
        '如果同一模板经常出现这类题型，可以继续针对该模板做兼容优化'
      ]
    };
  }

  return undefined;
}

function scanQuestions(): Question[] {
  const explicitRoots = Array.from(
    document.querySelectorAll<HTMLElement>(
      '[role="radiogroup"], fieldset, .question, .survey-question, .wj-question, .wjques, .q-item, .question-item, [data-question-id]'
    )
  );
  const inferredRoots = [
    ...Array.from(
      document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
        'input[type="radio"], input[type="checkbox"], textarea, input[type="text"], input:not([type])'
      )
    ),
    ...Array.from(document.querySelectorAll<HTMLElement>('[contenteditable="true"]'))
  ]
    .map((element) => findQuestionRoot(element))
    .filter((element): element is HTMLElement => Boolean(element));

  const uniqueRoots = dedupeRoots([...explicitRoots, ...inferredRoots]);
  return uniqueRoots.flatMap((root, index) => buildQuestions(root, index));
}

function detectPageLanguage(questions: Question[]): PageLanguageDetection {
  const htmlLang = normalizeLanguageCode(
    document.documentElement.lang || document.body?.getAttribute('lang') || ''
  );
  if (htmlLang) {
    return {
      language: htmlLang,
      confidence: 'high',
      source: 'html_lang'
    };
  }

  const metaLang = normalizeLanguageCode(
    document
      .querySelector('meta[http-equiv="content-language"], meta[name="language"]')
      ?.getAttribute('content') || ''
  );
  if (metaLang) {
    return {
      language: metaLang,
      confidence: 'high',
      source: 'meta'
    };
  }

  const sample = buildLanguageSample(questions);
  return scoreLanguageFromText(sample);
}

function normalizeLanguageCode(value: string): AnswerLanguage | null {
  const normalized = value.trim().toLowerCase();
  if (!normalized) {
    return null;
  }

  if (normalized.startsWith('zh')) {
    return 'zh-CN';
  }
  if (normalized.startsWith('en')) {
    return 'en';
  }
  if (normalized.startsWith('fr')) {
    return 'fr';
  }
  if (normalized.startsWith('de')) {
    return 'de';
  }
  if (normalized.startsWith('es')) {
    return 'es';
  }
  if (normalized.startsWith('ja')) {
    return 'ja';
  }
  if (normalized.startsWith('ko')) {
    return 'ko';
  }
  if (normalized.startsWith('ru')) {
    return 'ru';
  }
  if (normalized.startsWith('it')) {
    return 'it';
  }

  return null;
}

function buildLanguageSample(questions: Question[]): string {
  const questionText = questions
    .flatMap((question) => [question.title, ...question.options.map((option) => option.text)])
    .join(' ');
  const pageText = normalizeText(document.body?.innerText)?.slice(0, 4000) ?? '';
  return `${questionText} ${pageText}`.slice(0, 5000);
}

function scoreLanguageFromText(text: string): PageLanguageDetection {
  const sample = text.toLowerCase();
  const hanCount = countMatches(text, /[\u4e00-\u9fff]/g);
  const hiraganaKatakanaCount = countMatches(text, /[\u3040-\u30ff]/g);
  const hangulCount = countMatches(text, /[\uac00-\ud7af]/g);
  const cyrillicCount = countMatches(text, /[\u0400-\u04ff]/g);

  if (hiraganaKatakanaCount >= 3) {
    return { language: 'ja', confidence: 'high', source: 'content' };
  }
  if (hangulCount >= 3) {
    return { language: 'ko', confidence: 'high', source: 'content' };
  }
  if (cyrillicCount >= 3) {
    return { language: 'ru', confidence: 'high', source: 'content' };
  }
  if (hanCount >= 8) {
    return {
      language: hiraganaKatakanaCount > 0 ? 'ja' : 'zh-CN',
      confidence: 'medium',
      source: 'content'
    };
  }

  const latinScores: Record<Exclude<AnswerLanguage, 'zh-CN' | 'ja' | 'ko' | 'ru'>, number> = {
    en: keywordScore(sample, ['the', 'and', 'please', 'strongly', 'agree', 'experience', 'service']),
    fr: keywordScore(sample, ['le', 'la', 'les', 'merci', 'satisfaction', 'service', 'question']),
    de: keywordScore(sample, ['der', 'die', 'das', 'bitte', 'zufriedenheit', 'service', 'frage']),
    es: keywordScore(sample, ['el', 'la', 'gracias', 'satisfaccion', 'servicio', 'pregunta', 'experiencia']),
    it: keywordScore(sample, ['il', 'lo', 'grazie', 'soddisfazione', 'servizio', 'domanda', 'esperienza'])
  };

  const sorted = Object.entries(latinScores).sort((left, right) => right[1] - left[1]);
  const [topLanguage, topScore] = sorted[0] as [AnswerLanguage, number];
  const secondScore = sorted[1]?.[1] ?? 0;

  if (topScore >= 2 && topScore > secondScore) {
    return {
      language: topLanguage,
      confidence: topScore >= 4 ? 'high' : 'medium',
      source: 'content'
    };
  }

  return {
    language: 'en',
    confidence: 'low',
    source: 'content'
  };
}

function keywordScore(text: string, keywords: string[]): number {
  return keywords.reduce((score, keyword) => score + countWord(text, keyword), 0);
}

function countWord(text: string, keyword: string): number {
  const matches = text.match(new RegExp(`\\b${keyword}\\b`, 'g'));
  return matches?.length ?? 0;
}

function countMatches(text: string, pattern: RegExp): number {
  return text.match(pattern)?.length ?? 0;
}

function dedupeRoots(nodes: HTMLElement[]): HTMLElement[] {
  const results: HTMLElement[] = [];
  for (const node of nodes) {
    if (
      !results.some(
        (existing) =>
          existing === node || existing.contains(node) || node.contains(existing)
      )
    ) {
      results.push(node);
    }
  }
  return results;
}

function findQuestionRoot(element: HTMLElement): HTMLElement | null {
  return (
    element.closest<HTMLElement>(
      '.question, .survey-question, .wj-question, .wjques, .q-item, .question-item, .subjective-question, .matrix-question, .el-form-item, .form-item, [data-question-id], li, tr, fieldset, section, article'
    ) ?? element.parentElement
  );
}

function buildQuestions(root: HTMLElement, index: number): Question[] {
  const matrixQuestions = extractMatrixQuestions(root, index);
  if (matrixQuestions.length > 0) {
    return matrixQuestions;
  }

  const inputs = Array.from(root.querySelectorAll<HTMLInputElement>('input'));
  const textareas = Array.from(root.querySelectorAll<HTMLTextAreaElement>('textarea'));
  const textInputs = inputs.filter((input) => isTextLikeInput(input));
  const contentEditables = Array.from(root.querySelectorAll<HTMLElement>('[contenteditable="true"]'));
  const radios = inputs.filter((input) => input.type === 'radio');
  const checkboxes = inputs.filter((input) => input.type === 'checkbox');

  let type: QuestionType = 'unsupported';
  if (radios.length > 0) {
    type = isScaleChoice(radios) ? 'scale_choice' : 'single_choice';
  } else if (checkboxes.length > 0) {
    type = 'multiple_choice';
  } else if (textareas.length > 0 || textInputs.length > 0 || contentEditables.length > 0) {
    type = 'subjective_text';
  }

  const title = extractTitle(root);
  const locator = {
    selector: ensureLocator(root, index),
    textHint: title.slice(0, 40)
  };
  const questionId = root.dataset.surveyAiQuestionId ?? createQuestionId(index);
  root.dataset.surveyAiQuestionId = questionId;

  if (!title && type === 'unsupported') {
    return [];
  }

  const options =
    type === 'subjective_text' || type === 'unsupported'
      ? []
      : extractOptions(root, type === 'multiple_choice' ? checkboxes : radios);

  return [
    {
      id: questionId,
      index,
      type,
      title: title || `未命名题目 ${index + 1}`,
      options,
      required: /必答|必填|\*/.test(root.textContent ?? ''),
      locator,
      supportStatus:
        type === 'unsupported' || (type !== 'subjective_text' && options.length === 0)
          ? 'unsupported'
          : 'supported'
    }
  ];
}

function createQuestionId(index: number): string {
  return `question-${index + 1}`;
}

function extractTitle(root: HTMLElement): string {
  const selectors = [
    '.qtext',
    '.stem',
    '.title-text',
    '.title',
    '.question-title',
    '.question_content',
    '.topic-question',
    '.subject-title',
    '.wjtitle',
    '.q-title',
    '.description',
    'legend',
    '[data-role="question-title"]',
    'label',
    'h1',
    'h2',
    'h3'
  ];

  for (const selector of selectors) {
    const element = root.querySelector<HTMLElement>(selector);
    const text = normalizeText(element?.innerText || element?.textContent);
    if (text) {
      return text;
    }
  }

  const inputAnchor =
    root.querySelector<HTMLElement>('textarea, input[type="text"], input:not([type]), [contenteditable="true"]') ??
    root.firstElementChild;

  const nearbyCandidates = [
    inputAnchor?.previousElementSibling as HTMLElement | null,
    inputAnchor?.parentElement?.previousElementSibling as HTMLElement | null,
    inputAnchor?.closest<HTMLElement>('label, .form-item, .el-form-item')?.previousElementSibling as HTMLElement | null
  ];

  for (const candidate of nearbyCandidates) {
    const text = normalizeText(candidate?.innerText || candidate?.textContent);
    if (text) {
      return text;
    }
  }

  const placeholderSource = root.querySelector<HTMLElement>(
    'textarea, input[type="text"], input:not([type]), [contenteditable="true"]'
  );
  if (placeholderSource instanceof HTMLInputElement || placeholderSource instanceof HTMLTextAreaElement) {
    return normalizeText(
      placeholderSource.getAttribute('aria-label') ||
        placeholderSource.placeholder ||
        placeholderSource.getAttribute('title')
    );
  }

  if (placeholderSource instanceof HTMLElement) {
    return normalizeText(
      placeholderSource.getAttribute('aria-label') ||
        placeholderSource.getAttribute('title') ||
        placeholderSource.textContent
    );
  }

  return normalizeText(root.firstElementChild?.textContent);
}

function extractOptions(root: HTMLElement, inputs: HTMLInputElement[]): QuestionOption[] {
  return inputs
    .map((input, index) => {
      const label = findLabel(root, input);
      const text = normalizeText(label?.innerText || input.value || `选项 ${index + 1}`);
      const optionRoot = label ?? input;
      return {
        id: input.id || `${root.dataset.surveyAiQuestionId ?? 'question'}-option-${index + 1}`,
        text,
        index,
        locator: {
          selector: ensureLocator(optionRoot as HTMLElement, index),
          textHint: text.slice(0, 20)
        }
      };
    })
    .filter((option) => option.text);
}

function extractMatrixQuestions(root: HTMLElement, index: number): Question[] {
  const rows = Array.from(root.querySelectorAll<HTMLTableRowElement>('tr')).filter((row) =>
    row.querySelector('input[type="radio"], input[type="checkbox"]')
  );

  if (rows.length < 2) {
    return [];
  }

  const containerTitle = extractTitle(root);
  const headerLabels = extractMatrixHeaderLabels(root);
  const questions: Question[] = [];

  rows.forEach((row, rowIndex) => {
    const inputs = Array.from(row.querySelectorAll<HTMLInputElement>('input')).filter(
      (input) => input.type === 'radio' || input.type === 'checkbox'
    );

    if (inputs.length < 2) {
      return;
    }

    const rowTitle = extractMatrixRowTitle(row);
    if (!rowTitle) {
      return;
    }

    const type: QuestionType =
      inputs[0].type === 'checkbox'
        ? 'multiple_choice'
        : isScaleChoice(inputs)
          ? 'scale_choice'
          : 'single_choice';
    const questionId = `${root.dataset.surveyAiQuestionId ?? createQuestionId(index)}-row-${rowIndex + 1}`;
    const options = inputs.map((input, optionIndex) => {
      const label = findLabel(root, input);
      const text =
        normalizeText(label?.innerText) ||
        headerLabels[optionIndex] ||
        input.value ||
        `选项 ${optionIndex + 1}`;

      return {
        id: input.id || `${questionId}-option-${optionIndex + 1}`,
        text,
        index: optionIndex,
        locator: {
          selector: ensureLocator((label ?? input) as HTMLElement, optionIndex),
          textHint: text.slice(0, 20)
        }
      };
    });

    questions.push({
      id: questionId,
      index: index + rowIndex,
      type,
      title: containerTitle ? `${rowTitle}` : rowTitle,
      options,
      required: /必答|必填|\*/.test(root.textContent ?? ''),
      locator: {
        selector: ensureLocator(row, rowIndex),
        textHint: rowTitle.slice(0, 40)
      },
      supportStatus: options.length > 0 ? 'supported' : 'unsupported'
    });
  });

  return questions;
}

function extractMatrixHeaderLabels(root: HTMLElement): string[] {
  const table = root.querySelector('table');
  if (!table) {
    return [];
  }

  const headerRow =
    table.querySelector('thead tr') ??
    Array.from(table.querySelectorAll('tr')).find((row) => !row.querySelector('input'));

  if (!headerRow) {
    return [];
  }

  return Array.from(headerRow.querySelectorAll<HTMLElement>('th, td'))
    .map((cell) => normalizeText(cell.innerText))
    .filter(Boolean)
    .slice(1);
}

function extractMatrixRowTitle(row: HTMLTableRowElement): string {
  const titleCell = Array.from(row.querySelectorAll<HTMLElement>('th, td')).find(
    (cell) => !cell.querySelector('input')
  );
  return normalizeText(titleCell?.innerText);
}

function findLabel(root: HTMLElement, input: HTMLInputElement): HTMLElement | null {
  if (input.id) {
    const byFor = root.querySelector<HTMLElement>(`label[for="${CSS.escape(input.id)}"]`);
    if (byFor) {
      return byFor;
    }
  }

  return input.closest('label');
}

function isTextLikeInput(input: HTMLInputElement): boolean {
  const type = (input.getAttribute('type') || 'text').toLowerCase();
  return ['text', 'search', 'email', 'tel', 'url', 'number'].includes(type);
}

function ensureLocator(element: HTMLElement, fallbackIndex: number): string {
  if (element.id) {
    return `#${CSS.escape(element.id)}`;
  }

  if (!element.dataset.surveyAiLocator) {
    element.dataset.surveyAiLocator = `survey-ai-${Date.now()}-${fallbackIndex}-${Math.random()
      .toString(16)
      .slice(2, 8)}`;
  }

  return `[data-survey-ai-locator="${element.dataset.surveyAiLocator}"]`;
}

function isScaleChoice(inputs: HTMLInputElement[]): boolean {
  const values = inputs.map((input) => Number(input.value)).filter((value) => !Number.isNaN(value));
  if (values.length < 3) {
    return false;
  }

  const sorted = [...values].sort((a, b) => a - b);
  return sorted.every((value, index) => index === 0 || value - sorted[index - 1] === 1);
}

async function executeChoiceRules(
  questions: Question[],
  ruleConfig: ChoiceRuleConfig
): Promise<ChoiceExecutionResult[]> {
  const results: ChoiceExecutionResult[] = [];

  for (const question of questions) {
    if (question.supportStatus !== 'supported') {
      results.push({
        questionId: question.id,
        actualSelections: [],
        status: 'skipped',
        reasonTags: ['unsupported']
      });
      continue;
    }

    try {
      await humanDelay(ruleConfig.timingProfile, 'between_questions');
      const selectedOptions = pickOptions(question, ruleConfig);
      const applied = await applyQuestionSelection(selectedOptions, ruleConfig);

      results.push({
        questionId: question.id,
        actualSelections: applied,
        status: 'success',
        reasonTags: buildReasonTags(question, ruleConfig)
      });
    } catch (error) {
      results.push({
        questionId: question.id,
        actualSelections: [],
        status: 'failed',
        reasonTags: buildReasonTags(question, ruleConfig),
        errorMessage: error instanceof Error ? error.message : '执行失败'
      });
    }
  }

  return results;
}

function pickOptions(question: Question, ruleConfig: ChoiceRuleConfig): QuestionOption[] {
  const options = [...question.options];
  if (options.length === 0) {
    return [];
  }

  const weighted = options.map((option) => ({
    option,
    weight: computeOptionWeight(option, options.length, ruleConfig)
  }));

  if (question.type === 'multiple_choice') {
    const max = Math.min(ruleConfig.multiSelectCountRange.max, options.length);
    const min = Math.min(ruleConfig.multiSelectCountRange.min, max);
    const count = randomInt(min, Math.max(min, max));
    return pickMultipleWeighted(weighted, count);
  }

  return [pickSingleWeighted(weighted)];
}

function computeOptionWeight(
  option: QuestionOption,
  optionCount: number,
  ruleConfig: ChoiceRuleConfig
): number {
  const positionRatio = optionCount === 1 ? 0 : option.index / (optionCount - 1);
  let weight = 1;

  switch (ruleConfig.positionBias) {
    case 'front':
      weight += 1 - positionRatio;
      break;
    case 'middle':
      weight += 1 - Math.abs(positionRatio - 0.5) * 2;
      break;
    case 'back':
      weight += positionRatio;
      break;
    case 'uniform':
      weight += 0.5;
      break;
  }

  const text = option.text.toLowerCase();
  if (ruleConfig.semanticPreference === 'positive' && /(满意|非常|同意|愿意|喜欢|高)/.test(text)) {
    weight += 1.2;
  }
  if (ruleConfig.semanticPreference === 'conservative' && /(一般|普通|偶尔|尚可|中等)/.test(text)) {
    weight += 0.9;
  }
  if (ruleConfig.semanticPreference === 'neutral' && /(一般|普通|中立|还行)/.test(text)) {
    weight += 1;
  }

  if (ruleConfig.extremeAvoidance && (option.index === 0 || option.index === optionCount - 1)) {
    weight *= 0.6;
  }

  return Math.max(weight, 0.1);
}

function pickSingleWeighted(weighted: Array<{ option: QuestionOption; weight: number }>): QuestionOption {
  const total = weighted.reduce((sum, item) => sum + item.weight, 0);
  let threshold = Math.random() * total;
  for (const item of weighted) {
    threshold -= item.weight;
    if (threshold <= 0) {
      return item.option;
    }
  }
  return weighted[weighted.length - 1].option;
}

function pickMultipleWeighted(
  weighted: Array<{ option: QuestionOption; weight: number }>,
  count: number
): QuestionOption[] {
  const pool = [...weighted];
  const selected: QuestionOption[] = [];

  while (selected.length < count && pool.length > 0) {
    const option = pickSingleWeighted(pool);
    selected.push(option);
    const index = pool.findIndex((item) => item.option.id === option.id);
    pool.splice(index, 1);
  }

  return selected.sort((a, b) => a.index - b.index);
}

async function applyQuestionSelection(
  selectedOptions: QuestionOption[],
  ruleConfig: ChoiceRuleConfig
): Promise<string[]> {
  if (selectedOptions.length === 0) {
    throw new Error('没有可执行的选项');
  }

  const selectedTexts: string[] = [];
  for (const option of selectedOptions) {
    const inputOrLabel = document.querySelector<HTMLElement>(option.locator.selector);
    const clickable = resolveClickableTarget(inputOrLabel);

    if (!clickable) {
      throw new Error(`未找到选项：${option.text}`);
    }

    clickable.scrollIntoView({ behavior: 'smooth', block: 'center' });
    await humanDelay(ruleConfig.timingProfile, 'between_clicks');
    clickable.click();
    selectedTexts.push(option.text);
  }

  return selectedTexts;
}

function resolveClickableTarget(element: HTMLElement | null): HTMLElement | null {
  if (!element) {
    return null;
  }

  if (element instanceof HTMLInputElement || element instanceof HTMLLabelElement) {
    return element;
  }

  const nestedInput = element.querySelector<HTMLElement>('input, label');
  return nestedInput ?? element;
}

function buildReasonTags(question: Question, ruleConfig: ChoiceRuleConfig): string[] {
  return [question.type, `position:${ruleConfig.positionBias}`, `semantic:${ruleConfig.semanticPreference}`];
}

async function humanDelay(
  timingProfile: ChoiceRuleConfig['timingProfile'],
  phase: 'between_questions' | 'between_clicks'
): Promise<void> {
  const timingMap = {
    slow: { between_questions: [900, 1800], between_clicks: [500, 1000] },
    standard: { between_questions: [500, 1200], between_clicks: [250, 650] },
    fast: { between_questions: [220, 500], between_clicks: [120, 300] }
  } as const;

  const [min, max] = timingMap[timingProfile][phase];
  const duration = randomInt(min, max);
  await new Promise((resolve) => window.setTimeout(resolve, duration));
}

function randomInt(min: number, max: number): number {
  if (max <= min) {
    return min;
  }
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function applySubjectiveAnswer(questionId: string, answer: string): boolean {
  const questions = scanQuestions();
  const question = questions.find((item) => item.id === questionId);

  if (!question) {
    return false;
  }

  const root = document.querySelector(question.locator.selector);
  if (!root) {
    return false;
  }

  const textarea = root.querySelector<HTMLTextAreaElement>('textarea');
  if (textarea) {
    textarea.focus();
    textarea.value = answer;
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    textarea.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  const textInput = root.querySelector<HTMLInputElement>('input[type="text"], input:not([type]), input[type="search"], input[type="email"], input[type="tel"], input[type="url"], input[type="number"]');
  if (textInput) {
    textInput.focus();
    textInput.value = answer;
    textInput.dispatchEvent(new Event('input', { bubbles: true }));
    textInput.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  const contentEditable = root.querySelector<HTMLElement>('[contenteditable="true"]');
  if (contentEditable) {
    contentEditable.focus();
    contentEditable.innerText = answer;
    contentEditable.dispatchEvent(new Event('input', { bubbles: true }));
    contentEditable.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  return false;
}

function normalizeText(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

function assertNever(message: never): never {
  throw new Error(`Unhandled message: ${JSON.stringify(message)}`);
}
