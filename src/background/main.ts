import { getSettings, saveSettings } from '../shared/storage';
import type {
  AnswerLanguage,
  BackgroundResponse,
  GenerateSubjectiveAnswerPayload,
  PanelToBackgroundMessage,
  SubjectiveChatMessage,
  SubjectiveSuggestion
} from '../types';

const DOUBAO_ENDPOINT =
  'https://ark.cn-beijing.volces.com/api/v3/chat/completions';

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {
    // Ignore unsupported browsers during development.
  });
});

chrome.runtime.onMessage.addListener(
  (
    message: PanelToBackgroundMessage,
    _sender,
    sendResponse: (response: BackgroundResponse) => void
  ) => {
    void handleMessage(message).then(sendResponse);
    return true;
  }
);

async function handleMessage(message: PanelToBackgroundMessage): Promise<BackgroundResponse> {
  try {
    switch (message.type) {
      case 'get_settings': {
        const settings = await getSettings();
        return { ok: true, type: 'get_settings', data: settings };
      }
      case 'save_settings': {
        const settings = await saveSettings(message.payload);
        return { ok: true, type: 'save_settings', data: settings };
      }
      case 'generate_subjective_answer': {
        const suggestion = await generateSubjectiveAnswer(message.payload);
        return { ok: true, type: 'generate_subjective_answer', data: suggestion };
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

async function generateSubjectiveAnswer(
  payload: GenerateSubjectiveAnswerPayload
): Promise<SubjectiveSuggestion> {
  const settings = await getSettings();
  const answerLanguage = payload.answerLanguage ?? settings.answerLanguage;

  if (!settings.doubaoApiKey) {
    throw new Error('请先在设置中填写豆包 API Key');
  }

  const history = payload.history ?? [];
  const instruction = payload.instruction?.trim();
  const promptInput = buildPrompt(payload, answerLanguage);
  const messages = buildMessages(payload, history, promptInput, answerLanguage);

  const response = await fetch(DOUBAO_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${settings.doubaoApiKey}`
    },
    body: JSON.stringify({
      model: settings.doubaoModel,
      messages,
      temperature: 0.8
    })
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`豆包请求失败：${response.status} ${text}`);
  }

  const json = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };

  const content = json.choices?.[0]?.message?.content?.trim();

  if (!content) {
    throw new Error('豆包未返回有效内容');
  }

  return {
    questionId: payload.question.id,
    promptInput,
    suggestedAnswer: content,
    pendingInstruction: '',
    history: [
      ...history,
      ...(instruction
        ? [
            {
              role: 'user' as const,
              content: instruction
            }
          ]
        : []),
      {
        role: 'assistant',
        content
      }
    ],
    generationStatus: 'success'
  };
}

function buildPrompt(payload: GenerateSubjectiveAnswerPayload, answerLanguage: AnswerLanguage): string {
  const instruction = payload.instruction?.trim();
  const currentAnswer = payload.currentAnswer?.trim();
  const languageLabel = getLanguageLabel(answerLanguage);

  if (!instruction) {
    return `请根据下面的问题给出自然、简洁、贴题的${languageLabel}回答，长度控制在1到3句，不要使用项目符号。\n\n问题：${payload.question.title}`;
  }

  if (currentAnswer) {
    return `题目：${payload.question.title}\n\n当前回答：${currentAnswer}\n\n用户希望你这样调整：${instruction}\n\n请直接给出优化后的最终回答，最终输出必须使用${languageLabel}，保持自然、像真人填写问卷，不要解释修改过程，也不要使用项目符号。`;
  }

  return `题目：${payload.question.title}\n\n补充要求：${instruction}\n\n请直接给出最终回答，最终输出必须使用${languageLabel}，保持自然、简洁、符合日常表达，不要使用项目符号。`;
}

function buildMessages(
  payload: GenerateSubjectiveAnswerPayload,
  history: SubjectiveChatMessage[],
  promptInput: string,
  answerLanguage: AnswerLanguage
): Array<{ role: 'system' | 'user' | 'assistant'; content: string }> {
  const languageLabel = getLanguageLabel(answerLanguage);
  return [
    {
      role: 'system',
      content:
        `你是一个帮助用户填写问卷主观题的助手。你的输出必须像真人在填写问卷：自然、简洁、贴题、可直接粘贴。最终回答必须使用${languageLabel}。若用户用中文提出修改要求，也要理解要求，但最终仍输出${languageLabel}内容。若用户要求修改语气、长度、角度或细节，请结合已有回答继续优化，并只输出最终回答内容。`
    },
    {
      role: 'user',
      content: `题目背景：${payload.question.title}`
    },
    ...history.map((item) => ({
      role: item.role,
      content: item.content
    })),
    {
      role: 'user',
      content: promptInput
    }
  ];
}

function getLanguageLabel(language: AnswerLanguage): string {
  switch (language) {
    case 'zh-CN':
      return '简体中文';
    case 'en':
      return '英语';
    case 'fr':
      return '法语';
    case 'de':
      return '德语';
    case 'es':
      return '西班牙语';
    case 'ja':
      return '日语';
    case 'ko':
      return '韩语';
    case 'ru':
      return '俄语';
    case 'it':
      return '意大利语';
  }
}

function assertNever(message: never): BackgroundResponse {
  throw new Error(`Unhandled message: ${JSON.stringify(message)}`);
}
